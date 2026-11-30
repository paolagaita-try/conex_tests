//! Middleware HubSpot <-> Bonita (preventa). Librería: lógica reutilizable y testeable.
//! El binario (`main.rs`) monta el servidor y los jobs periódicos sobre estos módulos.

pub mod config;
pub mod store;
pub mod hubspot;
pub mod bonita;
pub mod signature;
pub mod handlers;
pub mod tokens;
pub mod limite;
pub mod correo;
pub mod pagina;
pub mod recuperacion;

use std::sync::Arc;

/// Error de aplicación simple (se registra y se traduce a HTTP 500 / 401).
pub type AppError = String;
pub type AppResult<T> = Result<T, AppError>;

/// Estado compartido por el servidor y los jobs.
pub struct AppState {
    pub cfg: config::Config,
    pub store: store::Store,
    pub bonita: bonita::Bonita,
    pub hubspot: hubspot::Hubspot,
    /// «¿Olvidaste tu contraseña?» (admin de Bonita, SMTP, tokens y límite de intentos).
    pub recuperacion: recuperacion::Recuperacion,
}

pub type Shared = Arc<AppState>;
