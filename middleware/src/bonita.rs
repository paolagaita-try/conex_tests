//! Cliente Bonita (REST). La sesión usa el cookie jar de reqwest (JSESSIONID + X-Bonita-API-Token
//! se auto-envían, como hace newman); además se manda el token como header X-Bonita-API-Token (CSRF).

use crate::AppResult;
use serde_json::{json, Value};
use tokio::sync::Mutex;

pub struct Bonita {
    client: reqwest::Client,
    base: String,
    user: String,
    pass: String,
    process_name: String,
    process_version: String,
    token: Mutex<Option<String>>,
    user_id: Mutex<Option<String>>,
    process_id: Mutex<Option<String>>,
}

impl Bonita {
    pub fn new(
        base: String,
        user: String,
        pass: String,
        process_name: String,
        process_version: String,
    ) -> Self {
        let client = reqwest::Client::builder()
            .cookie_store(true)
            .build()
            .expect("reqwest client");
        Bonita {
            client,
            base,
            user,
            pass,
            process_name,
            process_version,
            token: Mutex::new(None),
            user_id: Mutex::new(None),
            process_id: Mutex::new(None),
        }
    }

    async fn login(&self) -> AppResult<()> {
        let res = self
            .client
            .post(format!("{}/loginservice", self.base))
            .form(&[
                ("username", &self.user),
                ("password", &self.pass),
                ("redirect", &"false".to_string()),
            ])
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !res.status().is_success() {
            return Err(format!("Bonita login HTTP {}", res.status().as_u16()));
        }
        // extraer X-Bonita-API-Token de las cabeceras Set-Cookie
        let mut tok: Option<String> = None;
        for c in res.headers().get_all(reqwest::header::SET_COOKIE).iter() {
            if let Ok(s) = c.to_str() {
                if let Some(v) = cookie_val(s, "X-Bonita-API-Token") {
                    tok = Some(v);
                }
            }
        }
        let tok = tok.ok_or_else(|| "Bonita login: falta X-Bonita-API-Token".to_string())?;
        *self.token.lock().await = Some(tok);
        // userId de la sesión. Se usa `enviar` (hoja), NO `api`, para no recursar login->api->login.
        if let Ok(Some(s)) = self
            .enviar(reqwest::Method::GET, "/system/session/unusedId", None)
            .await
        {
            let uid = s
                .get("user_id")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            *self.user_id.lock().await = uid;
        }
        Ok(())
    }

    async fn api(
        &self,
        method: reqwest::Method,
        path: &str,
        body: Option<Value>,
    ) -> AppResult<Value> {
        // asegurar sesión
        if self.token.lock().await.is_none() {
            self.login().await?;
        }
        let r = self.enviar(method.clone(), path, body.clone()).await?;
        if let Some(v) = r {
            return Ok(v);
        }
        // 401 -> re-login y reintento
        self.login().await?;
        self.enviar(method, path, body)
            .await?
            .ok_or_else(|| "Bonita: 401 tras re-login".to_string())
    }

    /// Devuelve Ok(Some(valor)) si ok; Ok(None) si 401 (para reintento); Err en otros fallos.
    async fn enviar(
        &self,
        method: reqwest::Method,
        path: &str,
        body: Option<Value>,
    ) -> AppResult<Option<Value>> {
        let token = self.token.lock().await.clone().unwrap_or_default();
        let mut rb = self
            .client
            .request(method, format!("{}/API{}", self.base, path))
            .header("X-Bonita-API-Token", token);
        if let Some(b) = body {
            rb = rb.json(&b);
        }
        let res = rb.send().await.map_err(|e| e.to_string())?;
        let status = res.status();
        if status.as_u16() == 401 {
            return Ok(None);
        }
        let txt = res.text().await.map_err(|e| e.to_string())?;
        if !status.is_success() {
            return Err(format!("Bonita {} {}: {}", status.as_u16(), path, txt));
        }
        if txt.is_empty() {
            Ok(Some(Value::Null))
        } else {
            Ok(Some(serde_json::from_str(&txt).map_err(|e| e.to_string())?))
        }
    }

    async fn user_id(&self) -> Option<String> {
        self.user_id.lock().await.clone()
    }

    pub async fn get_process_id(&self) -> AppResult<String> {
        if let Some(p) = self.process_id.lock().await.clone() {
            return Ok(p);
        }
        let uid = self.user_id().await;
        let filtro_uid = uid.map(|u| format!("&f=user_id={u}")).unwrap_or_default();
        let path = format!(
            "/bpm/process?p=0&c=1&f=name={}&f=version={}{}",
            self.process_name, self.process_version, filtro_uid
        );
        let r = self.api(reqwest::Method::GET, &path, None).await?;
        let id = r
            .as_array()
            .and_then(|a| a.first())
            .and_then(|o| o.get("id"))
            .and_then(|v| v.as_str())
            .ok_or_else(|| {
                format!(
                    "No existe el proceso {} {}",
                    self.process_name, self.process_version
                )
            })?
            .to_string();
        *self.process_id.lock().await = Some(id.clone());
        Ok(id)
    }

    pub async fn instanciar_caso(&self, ticket_id: &str) -> AppResult<i64> {
        let cuerpo = json!({ "ticketId": ticket_id });
        let pid = self.get_process_id().await?;
        let r = match self
            .api(
                reqwest::Method::POST,
                &format!("/bpm/process/{pid}/instantiation"),
                Some(cuerpo.clone()),
            )
            .await
        {
            Ok(r) => r,
            // Bonita se redesplegó (p. ej. un reinicio con H2 limpio): el id guardado ya no existe. Se olvida, se
            // vuelve a buscar el proceso por nombre y versión y se reintenta UNA vez.
            Err(e) if e.starts_with("Bonita 404 ") => {
                *self.process_id.lock().await = None;
                let pid = self.get_process_id().await?;
                self.api(
                    reqwest::Method::POST,
                    &format!("/bpm/process/{pid}/instantiation"),
                    Some(cuerpo),
                )
                .await?
            }
            Err(e) => return Err(e),
        };
        r.get("caseId")
            .or_else(|| r.get("id"))
            .and_then(|v| {
                v.as_i64()
                    .or_else(|| v.as_str().and_then(|s| s.parse().ok()))
            })
            .ok_or_else(|| "instanciación sin caseId".to_string())
    }

    /// Nombres de las tareas humanas pendientes del caso.
    ///
    /// `GET /API/bpm/humanTask?p=0&c=50&f=caseId={id}` con la sesión del usuario técnico. El filtro `caseId`
    /// de `humanTask` aparece en ejemplos de la comunidad de Bonitasoft y no en la lista oficial de filtros
    /// de esa página: [no verificado] contra Bonita 2026.2 real (solo probado contra el doble de wiremock).
    pub async fn tareas_humanas_del_caso(&self, case_id: i64) -> AppResult<Vec<String>> {
        let path = format!("/bpm/humanTask?p=0&c=50&f=caseId={case_id}");
        let r = self.api(reqwest::Method::GET, &path, None).await?;
        Ok(r.as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|t| t.get("name").and_then(|n| n.as_str()))
                    .map(|n| n.to_string())
                    .collect()
            })
            .unwrap_or_default())
    }

    /// `true` si el caso tiene algún elemento en estado `failed` (conector o script que falló).
    ///
    /// `GET /API/bpm/flowNode?p=0&c=1&f=caseId={id}&f=state=failed`. [no verificado] contra Bonita 2026.2 real.
    pub async fn caso_con_fallo(&self, case_id: i64) -> AppResult<bool> {
        let path = format!("/bpm/flowNode?p=0&c=1&f=caseId={case_id}&f=state=failed");
        let r = self.api(reqwest::Method::GET, &path, None).await?;
        Ok(r.as_array().map(|a| !a.is_empty()).unwrap_or(false))
    }

    pub async fn casos_activos(&self) -> AppResult<usize> {
        let pid = self.get_process_id().await?;
        let r = self
            .api(
                reqwest::Method::GET,
                &format!("/bpm/case?p=0&c=200&f=processDefinitionId={pid}"),
                None,
            )
            .await?;
        Ok(r.as_array().map(|a| a.len()).unwrap_or(0))
    }
}

/// Usuario de la organización de Bonita (lo que necesita la recuperación de contraseña).
#[derive(Clone, Debug, PartialEq)]
pub struct UsuarioBonita {
    pub id: String,
    pub user_name: String,
    pub nombre: String,
    pub email: String,
    pub activo: bool,
}

impl UsuarioBonita {
    fn desde(v: &Value) -> Option<Self> {
        let txt = |o: &Value, k: &str| {
            o.get(k)
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .trim()
                .to_string()
        };
        let id = txt(v, "id");
        if id.is_empty() {
            return None;
        }
        // con d=professional_data llega como objeto; sin datos profesionales, como "" o id
        let email = v
            .get("professional_data")
            .map(|p| txt(p, "email"))
            .unwrap_or_default();
        Some(UsuarioBonita {
            user_name: txt(v, "userName"),
            nombre: txt(v, "firstname"),
            email,
            activo: txt(v, "enabled") != "false",
            id,
        })
    }
}

impl Bonita {
    /// Todos los usuarios con su correo profesional (`GET /API/identity/user?d=professional_data`, paginado).
    pub async fn usuarios(&self) -> AppResult<Vec<UsuarioBonita>> {
        const PAGINA: usize = 100;
        let mut out = Vec::new();
        for p in 0..100 {
            let path = format!("/identity/user?p={p}&c={PAGINA}&d=professional_data");
            let r = self.api(reqwest::Method::GET, &path, None).await?;
            let lote = r.as_array().cloned().unwrap_or_default();
            out.extend(lote.iter().filter_map(UsuarioBonita::desde));
            if lote.len() < PAGINA {
                break;
            }
        }
        Ok(out)
    }

    /// Cambia la contraseña de un usuario: `PUT /API/identity/user/{id}` con `{"password": ...}`.
    /// Requiere una sesión con permisos de administración de identidades (p. ej. el usuario técnico).
    pub async fn cambiar_contrasena(&self, user_id: &str, contrasena: &str) -> AppResult<()> {
        if user_id.is_empty() || !user_id.bytes().all(|b| b.is_ascii_digit()) {
            return Err("id de usuario de Bonita inválido".to_string());
        }
        // El error de `api` incluye el cuerpo de la respuesta de Bonita, nunca el de la petición (la contraseña).
        self.api(
            reqwest::Method::PUT,
            &format!("/identity/user/{user_id}"),
            Some(json!({ "password": contrasena })),
        )
        .await
        .map(|_| ())
    }
}

/// Extrae el valor de una cookie de una cabecera Set-Cookie.
fn cookie_val(set_cookie: &str, name: &str) -> Option<String> {
    let first = set_cookie.split(';').next()?;
    let (k, v) = first.split_once('=')?;
    if k.trim() == name {
        Some(v.trim().to_string())
    } else {
        None
    }
}
