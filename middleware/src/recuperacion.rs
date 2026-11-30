//! «¿Olvidaste tu contraseña?» self-service (Bonita Community no lo trae).
//!
//! Contrato con la página de login de Bonita:
//! - `POST /password/olvido` `{"usuario": "<usuario o correo>"}` -> SIEMPRE `202 {"ok":true}` (sin enumeración de
//!   usuarios; el trabajo se hace en segundo plano para que el tiempo de respuesta tampoco delate nada). CORS para
//!   los orígenes de `PORTAL_ORIGEN`, preflight incluida.
//! - `GET /password/restablecer?token=...` -> página para crear la contraseña nueva.
//! - `POST /password/restablecer` `{"token","contrasena"}` -> 200 `{"ok":true}`; 400 `{"error"}` (enlace inválido
//!   o contraseña corta); 429 (demasiados intentos); 503/502 `{"error"}` si el servicio no está configurado o Bonita
//!   falla (el token no se consume).
//!
//! Nunca se registran contraseñas, tokens ni la contraseña SMTP; el correo destino va enmascarado.

use crate::bonita::{Bonita, UsuarioBonita};
use crate::config::Config;
use crate::correo::{self, enmascarar, Enviador, Smtp};
use crate::limite::Limitador;
use crate::pagina::{self, Vista};
use crate::tokens::Tokens;
use crate::Shared;
use axum::{
    body::Bytes,
    extract::{ConnectInfo, Query, State},
    http::{header, HeaderMap, HeaderName, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::post,
    Json, Router,
};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::Arc;
use tracing::{info, warn};

/// Política mínima de contraseña.
pub const MIN_CONTRASENA: usize = 8;
pub const MAX_CONTRASENA: usize = 128;

pub const MSG_ENLACE_INVALIDO: &str =
    "El enlace no es válido o ya caducó. Pide uno nuevo con «¿Olvidaste tu contraseña?».";
pub const MSG_CORTA: &str = "La contraseña debe tener al menos 8 caracteres.";
pub const MSG_LARGA: &str = "La contraseña no puede tener más de 128 caracteres.";
pub const MSG_LIMITE: &str = "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.";
pub const MSG_NO_DISPONIBLE: &str =
    "No se pudo cambiar la contraseña en este momento. Inténtalo de nuevo más tarde.";

/// Piezas de la recuperación de contraseña dentro del estado compartido.
pub struct Recuperacion {
    /// Sesión de Bonita con permisos de administración de identidades (None: no configurada).
    pub admin: Option<Bonita>,
    /// Transporte de correo (None: SMTP no configurado).
    pub correo: Option<Arc<dyn Enviador>>,
    pub tokens: Tokens,
    pub limites: Limitador,
}

impl Recuperacion {
    /// Desde la configuración. Sin admin o sin SMTP el middleware arranca igual (el webhook sigue funcionando)
    /// y `olvido` responde 202 dejando un aviso en el log.
    pub fn desde_config(cfg: &Config) -> Self {
        let admin = (!cfg.bonita_admin_user.is_empty() && !cfg.bonita_admin_password.is_empty())
            .then(|| {
                Bonita::new(
                    cfg.bonita_url.clone(),
                    cfg.bonita_admin_user.clone(),
                    cfg.bonita_admin_password.clone(),
                    String::new(),
                    String::new(),
                )
            });
        let correo: Option<Arc<dyn Enviador>> = cfg
            .smtp
            .configurado()
            .then(|| Arc::new(Smtp::new(cfg.smtp.clone())) as Arc<dyn Enviador>);
        if admin.is_none() {
            warn!("recuperación de contraseña: falta BONITA_ADMIN_USER/BONITA_ADMIN_PASSWORD; no se podrá restablecer");
        }
        if correo.is_none() {
            warn!("recuperación de contraseña: falta PREVENTA_SMTP_USUARIO/PREVENTA_SMTP_CONTRASENA; no se enviarán correos");
        }
        Recuperacion {
            admin,
            correo,
            tokens: Tokens::new(cfg.reset_store_path.clone()),
            limites: Limitador::por_defecto(),
        }
    }
}

/// Usuarios de Bonita que coinciden con lo escrito: `userName` exacto o correo profesional (sin distinguir
/// mayúsculas). Varios usuarios pueden compartir correo: se devuelven todos. Solo usuarios activos con correo.
pub fn coincidencias(usuarios: &[UsuarioBonita], entrada: &str) -> Vec<UsuarioBonita> {
    let e = entrada.trim();
    if e.is_empty() {
        return Vec::new();
    }
    usuarios
        .iter()
        .filter(|u| u.activo && !u.email.is_empty())
        .filter(|u| u.user_name == e || u.email.eq_ignore_ascii_case(e))
        .cloned()
        .collect()
}

/// Trabajo de `POST /password/olvido` (ya pasado el límite de intentos). Devuelve cuántos correos se enviaron.
/// Nunca falla hacia fuera: todo se registra en el log.
pub async fn procesar_olvido(st: &Shared, entrada: &str) -> usize {
    let rec = &st.recuperacion;
    let (Some(admin), Some(enviador)) = (rec.admin.as_ref(), rec.correo.clone()) else {
        warn!("olvido de contraseña recibido, pero la recuperación no está configurada (admin de Bonita o SMTP); no se envía nada");
        return 0;
    };
    let usuarios = match admin.usuarios().await {
        Ok(u) => u,
        Err(e) => {
            warn!(error = %e, "olvido de contraseña: no se pudieron leer los usuarios de Bonita");
            return 0;
        }
    };
    let elegidos = coincidencias(&usuarios, entrada);
    if elegidos.is_empty() {
        info!("olvido de contraseña: sin usuario coincidente (respuesta 202 igual)");
        return 0;
    }
    let mut enviados = 0;
    for u in elegidos {
        let token = match rec
            .tokens
            .emitir(&u.id, &u.user_name, st.cfg.reset_minutos)
            .await
        {
            Ok(t) => t,
            Err(e) => {
                warn!(error = %e, usuario = %u.user_name, "olvido de contraseña: no se pudo emitir el token");
                continue;
            }
        };
        let enlace = format!(
            "{}/password/restablecer?token={token}",
            st.cfg.middleware_url_publica
        );
        let c = correo::correo_restablecer(
            &u.email,
            &u.nombre,
            &u.user_name,
            &enlace,
            st.cfg.reset_minutos,
        );
        let env = enviador.clone();
        match tokio::task::spawn_blocking(move || env.enviar(&c)).await {
            Ok(Ok(())) => {
                enviados += 1;
                info!(usuario = %u.user_name, para = %enmascarar(&u.email), "correo de restablecimiento enviado");
            }
            Ok(Err(e)) => {
                warn!(usuario = %u.user_name, para = %enmascarar(&u.email), error = %e, "correo de restablecimiento NO enviado")
            }
            Err(e) => {
                warn!(usuario = %u.user_name, error = %e, "correo de restablecimiento: tarea de envío abortada")
            }
        }
    }
    enviados
}

/// Error de `restablecer`: código HTTP + mensaje para la usuaria.
#[derive(Debug, PartialEq)]
pub struct ErrorReset {
    pub status: StatusCode,
    pub mensaje: &'static str,
}

fn error(status: StatusCode, mensaje: &'static str) -> ErrorReset {
    ErrorReset { status, mensaje }
}

/// `POST /password/restablecer`: límite por IP, token vigente, límite por usuario, política, cambio en Bonita
/// y token consumido (si Bonita falla, el token se libera para reintentar).
pub async fn restablecer(
    st: &Shared,
    ip: &str,
    token: &str,
    contrasena: &str,
) -> Result<(), ErrorReset> {
    let rec = &st.recuperacion;
    if !rec.limites.permitir(&format!("reset:ip:{ip}")).await {
        warn!(%ip, "restablecer contraseña: límite de intentos por IP superado");
        return Err(error(StatusCode::TOO_MANY_REQUESTS, MSG_LIMITE));
    }
    let Some(reg) = rec.tokens.vigente(token).await else {
        info!("restablecer contraseña: enlace inválido, caducado o usado");
        return Err(error(StatusCode::BAD_REQUEST, MSG_ENLACE_INVALIDO));
    };
    if !rec
        .limites
        .permitir(&format!("reset:usr:{}", reg.usuario_id))
        .await
    {
        warn!(usuario = %reg.usuario, "restablecer contraseña: límite de intentos por usuario superado");
        return Err(error(StatusCode::TOO_MANY_REQUESTS, MSG_LIMITE));
    }
    let largo = contrasena.chars().count();
    if largo < MIN_CONTRASENA {
        return Err(error(StatusCode::BAD_REQUEST, MSG_CORTA));
    }
    if largo > MAX_CONTRASENA {
        return Err(error(StatusCode::BAD_REQUEST, MSG_LARGA));
    }
    let Some(admin) = rec.admin.as_ref() else {
        warn!("restablecer contraseña: falta BONITA_ADMIN_USER/BONITA_ADMIN_PASSWORD");
        return Err(error(StatusCode::SERVICE_UNAVAILABLE, MSG_NO_DISPONIBLE));
    };
    // reclamar es atómico: dos envíos simultáneos con el mismo enlace no cambian la contraseña dos veces
    let Some(reg) = rec.tokens.reclamar(token).await else {
        return Err(error(StatusCode::BAD_REQUEST, MSG_ENLACE_INVALIDO));
    };
    if let Err(e) = admin.cambiar_contrasena(&reg.usuario_id, contrasena).await {
        rec.tokens.liberar(token).await;
        warn!(usuario = %reg.usuario, error = %e, "restablecer contraseña: Bonita rechazó el cambio");
        return Err(error(StatusCode::BAD_GATEWAY, MSG_NO_DISPONIBLE));
    }
    info!(usuario = %reg.usuario, "contraseña restablecida");
    Ok(())
}

// ------------------------------------------------------------------------------------------------ HTTP

/// Rutas de la recuperación de contraseña (se fusionan en el router del binario).
pub fn rutas() -> Router<Shared> {
    Router::new()
        .route(
            "/password/olvido",
            post(post_olvido).options(preflight_olvido),
        )
        .route(
            "/password/restablecer",
            post(post_restablecer).get(get_restablecer),
        )
}

/// IP del cliente: la del socket o, solo con `CONFIAR_PROXY=true` (detrás del reverse proxy propio), la última
/// de `X-Forwarded-For` (la que añadió ese proxy).
fn ip_cliente(st: &Shared, headers: &HeaderMap, ci: &Option<ConnectInfo<SocketAddr>>) -> String {
    if st.cfg.confiar_proxy {
        if let Some(ip) = headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.rsplit(',').next())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
        {
            return ip;
        }
    }
    ci.as_ref()
        .map(|c| c.0.ip().to_string())
        .unwrap_or_else(|| "desconocida".to_string())
}

/// Origen permitido (de `PORTAL_ORIGEN`) de la petición, si lo hay.
fn origen_permitido(st: &Shared, headers: &HeaderMap) -> Option<HeaderValue> {
    let o = headers.get(header::ORIGIN)?;
    let s = o.to_str().ok()?.trim_end_matches('/');
    st.cfg
        .portal_origenes
        .iter()
        .any(|p| p == s)
        .then(|| o.clone())
}

fn cabeceras_cors(origen: Option<HeaderValue>, preflight: bool) -> HeaderMap {
    let mut h = HeaderMap::new();
    h.insert(header::VARY, HeaderValue::from_static("Origin"));
    if let Some(o) = origen {
        h.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, o);
        if preflight {
            h.insert(
                header::ACCESS_CONTROL_ALLOW_METHODS,
                HeaderValue::from_static("POST, OPTIONS"),
            );
            h.insert(
                header::ACCESS_CONTROL_ALLOW_HEADERS,
                HeaderValue::from_static("Content-Type"),
            );
            h.insert(
                header::ACCESS_CONTROL_MAX_AGE,
                HeaderValue::from_static("600"),
            );
        }
    }
    h
}

async fn preflight_olvido(State(st): State<Shared>, headers: HeaderMap) -> Response {
    (
        StatusCode::NO_CONTENT,
        cabeceras_cors(origen_permitido(&st, &headers), true),
    )
        .into_response()
}

async fn post_olvido(
    State(st): State<Shared>,
    headers: HeaderMap,
    ci: Option<ConnectInfo<SocketAddr>>,
    body: Bytes,
) -> Response {
    let permitido = origen_permitido(&st, &headers);
    let con_origen_ajeno = headers.contains_key(header::ORIGIN) && permitido.is_none();
    let respuesta = (
        StatusCode::ACCEPTED,
        cabeceras_cors(permitido, false),
        Json(json!({ "ok": true })),
    )
        .into_response();
    if con_origen_ajeno {
        warn!("olvido de contraseña desde un origen no permitido (PORTAL_ORIGEN); ignorado");
        return respuesta;
    }
    let entrada = serde_json::from_slice::<Value>(&body)
        .ok()
        .and_then(|v| {
            v.get("usuario")
                .and_then(|u| u.as_str())
                .map(|s| s.trim().to_string())
        })
        .unwrap_or_default();
    if entrada.is_empty() || entrada.len() > 254 {
        return respuesta;
    }
    let ip = ip_cliente(&st, &headers, &ci);
    let rec = &st.recuperacion;
    if !rec.limites.permitir(&format!("olvido:ip:{ip}")).await
        || !rec
            .limites
            .permitir(&format!("olvido:usr:{}", entrada.to_lowercase()))
            .await
    {
        warn!(%ip, "olvido de contraseña: límite de intentos superado; no se envía nada");
        return respuesta;
    }
    // en segundo plano: el tiempo de respuesta no delata si el usuario existe
    let st2 = st.clone();
    tokio::spawn(async move {
        procesar_olvido(&st2, &entrada).await;
    });
    respuesta
}

/// Cabeceras de seguridad de la página (el token va en la URL: sin caché ni Referer).
fn cabeceras_pagina(nonce: &str) -> [(HeaderName, String); 6] {
    [
        (header::CONTENT_TYPE, "text/html; charset=utf-8".to_string()),
        (header::CACHE_CONTROL, "no-store".to_string()),
        (header::REFERRER_POLICY, "no-referrer".to_string()),
        (header::X_FRAME_OPTIONS, "DENY".to_string()),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff".to_string()),
        (header::CONTENT_SECURITY_POLICY, pagina::csp(nonce)),
    ]
}

async fn get_restablecer(
    State(st): State<Shared>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let token = q.get("token").map(String::as_str).unwrap_or("");
    let vista = match st.recuperacion.tokens.vigente(token).await {
        Some(_) => Vista::Formulario,
        None => Vista::Invalido,
    };
    let nonce = crate::tokens::generar().unwrap_or_else(|_| "sin-nonce".to_string());
    let login = format!("{}/login.jsp", st.cfg.bonita_url_publica);
    let status = if vista == Vista::Formulario {
        StatusCode::OK
    } else {
        StatusCode::BAD_REQUEST
    };
    (
        status,
        cabeceras_pagina(&nonce),
        pagina::html(vista, &login, &nonce),
    )
        .into_response()
}

async fn post_restablecer(
    State(st): State<Shared>,
    headers: HeaderMap,
    ci: Option<ConnectInfo<SocketAddr>>,
    body: Bytes,
) -> Response {
    let sin_cache = [(header::CACHE_CONTROL, "no-store")];
    let v: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    let campo = |k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
    let (token, contrasena) = (campo("token"), campo("contrasena"));
    let ip = ip_cliente(&st, &headers, &ci);
    match restablecer(&st, &ip, &token, &contrasena).await {
        Ok(()) => (StatusCode::OK, sin_cache, Json(json!({ "ok": true }))).into_response(),
        Err(e) => (e.status, sin_cache, Json(json!({ "error": e.mensaje }))).into_response(),
    }
}
