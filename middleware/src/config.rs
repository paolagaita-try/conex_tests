//! Configuración desde variables de entorno (mismos nombres que el middleware Node).

use std::time::Duration;

fn env_or(key: &str, default: &str) -> String {
    std::env::var(key).unwrap_or_else(|_| default.to_string())
}

#[derive(Clone)]
pub struct Config {
    pub port: u16,
    pub bonita_url: String,
    pub bonita_user: String,
    pub bonita_password: String,
    pub process_name: String,
    pub process_version: String,
    pub hs_base: String,
    pub hs_token: String,
    pub app_secret: String,
    pub pipeline: String,
    pub store_path: String,
    pub reconcile_ms: u64,
    // --- recuperación de contraseña («¿Olvidaste tu contraseña?») ---
    /// Orígenes del portal (página de login de Bonita) que pueden llamar a `POST /password/olvido` (CORS).
    pub portal_origenes: Vec<String>,
    /// URL pública del middleware: base del enlace del correo (`/password/restablecer?token=...`).
    pub middleware_url_publica: String,
    /// URL pública de Bonita: destino del botón «Iniciar sesión» tras cambiar la contraseña.
    pub bonita_url_publica: String,
    /// Usuario técnico con permisos de administración de identidades (vacío: recuperación desactivada).
    pub bonita_admin_user: String,
    pub bonita_admin_password: String,
    /// Vigencia del enlace de restablecimiento, en minutos.
    pub reset_minutos: u64,
    /// Fichero de los tokens de restablecimiento (solo hashes SHA-256).
    pub reset_store_path: String,
    /// Confiar en `X-Forwarded-For` (solo detrás del reverse proxy propio) para el límite por IP.
    pub confiar_proxy: bool,
    pub smtp: SmtpConfig,
    /// Cola secuencial de tickets y tickets sin Negocio.
    pub cola: ColaConfig,
}

/// Cola secuencial de `ticket.creation` y revisión de tickets sin Negocio asociado.
#[derive(Clone, Debug)]
pub struct ColaConfig {
    /// Espera máxima a que el caso recién instanciado tenga su tarea humana (`ESPERA_ASIGNACION_SEG`).
    pub espera_asignacion: Duration,
    /// Cada cuánto se consulta Bonita mientras se espera la tarea (`SONDEO_ASIGNACION_MS`).
    pub sondeo_asignacion: Duration,
    /// Nombre de la tarea humana que marca «propietario ya escrito en HubSpot» (`TAREA_ASIGNACION`).
    pub tarea_asignacion: String,
    /// Periodo del job que revisa los tickets sin Negocio (`REINTENTO_SIN_NEGOCIO_MIN`).
    pub reintento_sin_negocio: Duration,
    /// Plazo para asociar un Negocio antes de descartar el ticket (`PLAZO_SIN_NEGOCIO_HORAS`).
    pub plazo_sin_negocio: Duration,
}

impl Default for ColaConfig {
    fn default() -> Self {
        ColaConfig {
            espera_asignacion: Duration::from_secs(120),
            sondeo_asignacion: Duration::from_secs(2),
            tarea_asignacion: "Validar la solicitud".to_string(),
            reintento_sin_negocio: Duration::from_secs(15 * 60),
            plazo_sin_negocio: Duration::from_secs(24 * 3600),
        }
    }
}

impl ColaConfig {
    pub fn from_env() -> Self {
        let d = ColaConfig::default();
        let num = |k: &str| -> Option<u64> {
            std::env::var(k)
                .ok()?
                .trim()
                .parse()
                .ok()
                .filter(|n| *n > 0)
        };
        ColaConfig {
            espera_asignacion: num("ESPERA_ASIGNACION_SEG")
                .map(Duration::from_secs)
                .unwrap_or(d.espera_asignacion),
            sondeo_asignacion: num("SONDEO_ASIGNACION_MS")
                .map(Duration::from_millis)
                .unwrap_or(d.sondeo_asignacion),
            tarea_asignacion: env_or("TAREA_ASIGNACION", &d.tarea_asignacion),
            reintento_sin_negocio: num("REINTENTO_SIN_NEGOCIO_MIN")
                .map(|m| Duration::from_secs(m * 60))
                .unwrap_or(d.reintento_sin_negocio),
            plazo_sin_negocio: num("PLAZO_SIN_NEGOCIO_HORAS")
                .map(|h| Duration::from_secs(h * 3600))
                .unwrap_or(d.plazo_sin_negocio),
        }
    }
}

/// SMTP del correo de restablecimiento (mismas variables que el conector `correo-tarea-asignada`).
#[derive(Clone, Default)]
pub struct SmtpConfig {
    pub host: String,
    pub puerto: u16,
    pub usuario: String,
    pub contrasena: String,
    pub remitente: String,
}

impl SmtpConfig {
    /// Sin usuario o contraseña no se envía (nunca se intenta SMTP sin autenticación ni sin STARTTLS).
    pub fn configurado(&self) -> bool {
        !self.host.is_empty() && !self.usuario.is_empty() && !self.contrasena.is_empty()
    }
}

/// Lista separada por comas, sin vacíos ni barra final.
pub fn lista(valor: &str) -> Vec<String> {
    valor
        .split(',')
        .map(|s| s.trim().trim_end_matches('/').to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// `RESET_STORE_PATH` por defecto: `resets.json` junto a `STORE_PATH` (mismo volumen persistente).
fn reset_store_por_defecto(store_path: &str) -> String {
    match std::path::Path::new(store_path).parent() {
        Some(dir) if !dir.as_os_str().is_empty() => {
            dir.join("resets.json").to_string_lossy().to_string()
        }
        _ => "resets.json".to_string(),
    }
}

impl Config {
    pub fn from_env() -> Self {
        let trim_slash = |s: String| s.trim_end_matches('/').to_string();
        let store_path = env_or("STORE_PATH", "./data/store.json");
        let bonita_url = trim_slash(env_or("BONITA_URL", "http://localhost:8080/bonita"));
        let port: u16 = env_or("PORT", "3000").parse().unwrap_or(3000);
        Config {
            port,
            bonita_url: bonita_url.clone(),
            bonita_user: env_or("BONITA_USER", "ofelia.bot"),
            bonita_password: env_or("BONITA_PASSWORD", ""),
            process_name: env_or("PROCESS_NAME", "GestionPreventa"),
            process_version: env_or("PROCESS_VERSION", "1.8"),
            hs_base: trim_slash(env_or("HUBSPOT_BASE", "https://api.hubapi.com")),
            hs_token: env_or("HUBSPOT_PRIVATE_APP_TOKEN", ""),
            app_secret: env_or("HUBSPOT_APP_SECRET", ""),
            pipeline: env_or("HUBSPOT_PIPELINE", "0"),
            reset_store_path: std::env::var("RESET_STORE_PATH")
                .unwrap_or_else(|_| reset_store_por_defecto(&store_path)),
            store_path,
            reconcile_ms: env_or("RECONCILE_MS", "86400000")
                .parse()
                .unwrap_or(86_400_000),
            portal_origenes: lista(&env_or("PORTAL_ORIGEN", "")),
            middleware_url_publica: trim_slash(env_or(
                "MIDDLEWARE_URL_PUBLICA",
                &format!("http://localhost:{port}"),
            )),
            bonita_url_publica: trim_slash(env_or("BONITA_URL_PUBLICA", &bonita_url)),
            bonita_admin_user: env_or("BONITA_ADMIN_USER", ""),
            bonita_admin_password: env_or("BONITA_ADMIN_PASSWORD", ""),
            reset_minutos: env_or("RESET_MINUTOS", "30")
                .parse()
                .ok()
                .filter(|m| *m > 0)
                .unwrap_or(30),
            confiar_proxy: env_or("CONFIAR_PROXY", "false").eq_ignore_ascii_case("true"),
            smtp: SmtpConfig {
                host: env_or("PREVENTA_SMTP_HOST", "smtp.gmail.com"),
                puerto: env_or("PREVENTA_SMTP_PUERTO", "587").parse().unwrap_or(587),
                usuario: env_or("PREVENTA_SMTP_USUARIO", ""),
                contrasena: env_or("PREVENTA_SMTP_CONTRASENA", ""),
                remitente: env_or("PREVENTA_SMTP_REMITENTE", "Preventa Trycore"),
            },
            cola: ColaConfig::from_env(),
        }
    }
}

/// Reintento automático de las llamadas a HubSpot: `HUBSPOT_REINTENTOS` (3; 0 lo desactiva) y
/// `HUBSPOT_REINTENTO_ESPERA_MS` (1000; se duplica en cada reintento, con tope de 10 s).
pub fn reintentos_hubspot() -> crate::hubspot::Reintentos {
    let d = crate::hubspot::Reintentos::default();
    let leer = |k: &str| -> Option<u64> { std::env::var(k).ok()?.trim().parse().ok() };
    crate::hubspot::Reintentos {
        maximo: leer("HUBSPOT_REINTENTOS")
            .map(|n| n.min(10) as u32)
            .unwrap_or(d.maximo),
        espera_base: leer("HUBSPOT_REINTENTO_ESPERA_MS")
            .filter(|ms| *ms > 0)
            .map(Duration::from_millis)
            .unwrap_or(d.espera_base),
        espera_maxima: d.espera_maxima,
    }
}
