//! Tokens de restablecimiento de contraseña (un solo uso, con caducidad).
//!
//! El token en claro solo existe en el correo: en disco se guarda su hash SHA-256 (hex) con el usuario de
//! Bonita, la caducidad y si ya se usó. Store JSON propio (`RESET_STORE_PATH`, por defecto `resets.json` junto
//! a `STORE_PATH`), con la misma escritura atómica (tmp + rename) y el mismo Mutex que `store.rs`.
//! Emitir un token invalida los anteriores del mismo usuario; los caducados se purgan en cada escritura.

use base64::Engine;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::sync::Mutex;

/// Bytes aleatorios del token (256 bits).
pub const BYTES_TOKEN: usize = 32;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Registro {
    #[serde(rename = "usuarioId")]
    pub usuario_id: String,
    pub usuario: String,
    /// Caducidad en segundos Unix.
    pub expira: u64,
    pub usado: bool,
}

/// hash SHA-256 (hex) del token -> registro.
type Mapa = BTreeMap<String, Registro>;

pub struct Tokens {
    path: String,
    lock: Mutex<()>,
}

pub fn ahora() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// SHA-256 en hex.
pub fn hash(token: &str) -> String {
    Sha256::digest(token.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// Token nuevo: 32 bytes del generador del sistema operativo, en base64 url-safe sin relleno (43 caracteres).
pub fn generar() -> Result<String, String> {
    let mut buf = [0u8; BYTES_TOKEN];
    getrandom::fill(&mut buf).map_err(|e| format!("sin aleatoriedad del sistema: {e}"))?;
    Ok(base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(buf))
}

/// Forma válida de un token (evita leer el store con basura).
fn forma_valida(token: &str) -> bool {
    token.len() >= 43
        && token.len() <= 128
        && token
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

impl Tokens {
    pub fn new(path: String) -> Self {
        Tokens {
            path,
            lock: Mutex::new(()),
        }
    }

    fn leer_sync(&self) -> Mapa {
        match std::fs::read_to_string(&self.path) {
            Ok(txt) => serde_json::from_str(&txt).unwrap_or_default(),
            Err(_) => Mapa::new(),
        }
    }

    fn escribir_sync(&self, mapa: &Mapa) {
        if let Some(dir) = std::path::Path::new(&self.path).parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let tmp = format!("{}.tmp", self.path);
        if let Ok(txt) = serde_json::to_string_pretty(mapa) {
            if std::fs::write(&tmp, txt).is_ok() {
                let _ = std::fs::rename(&tmp, &self.path);
            }
        }
    }

    /// Emite un token para el usuario (invalida los anteriores suyos) y devuelve el token EN CLARO
    /// (solo para el enlace del correo; no se guarda ni se registra).
    pub async fn emitir(
        &self,
        usuario_id: &str,
        usuario: &str,
        minutos: u64,
    ) -> Result<String, String> {
        let token = generar()?;
        let _g = self.lock.lock().await;
        let ahora = ahora();
        let mut m = self.leer_sync();
        m.retain(|_, r| r.expira > ahora && r.usuario_id != usuario_id);
        m.insert(
            hash(&token),
            Registro {
                usuario_id: usuario_id.to_string(),
                usuario: usuario.to_string(),
                expira: ahora + minutos * 60,
                usado: false,
            },
        );
        self.escribir_sync(&m);
        Ok(token)
    }

    /// Registro del token si está vigente y sin usar.
    pub async fn vigente(&self, token: &str) -> Option<Registro> {
        if !forma_valida(token) {
            return None;
        }
        let _g = self.lock.lock().await;
        self.leer_sync()
            .get(&hash(token))
            .filter(|r| !r.usado && r.expira > ahora())
            .cloned()
    }

    /// Marca el token como usado si está vigente (atómico: dos peticiones simultáneas no lo usan dos veces).
    pub async fn reclamar(&self, token: &str) -> Option<Registro> {
        if !forma_valida(token) {
            return None;
        }
        let _g = self.lock.lock().await;
        let mut m = self.leer_sync();
        let r = m
            .get_mut(&hash(token))
            .filter(|r| !r.usado && r.expira > ahora())?;
        r.usado = true;
        let out = r.clone();
        self.escribir_sync(&m);
        Some(out)
    }

    /// Devuelve a «sin usar» un token reclamado cuando el cambio en Bonita falló (la usuaria puede reintentar).
    pub async fn liberar(&self, token: &str) {
        let _g = self.lock.lock().await;
        let mut m = self.leer_sync();
        if let Some(r) = m.get_mut(&hash(token)) {
            r.usado = false;
            self.escribir_sync(&m);
        }
    }

    /// Todos los registros (para pruebas y diagnóstico; solo contiene hashes).
    pub async fn snapshot(&self) -> BTreeMap<String, Registro> {
        let _g = self.lock.lock().await;
        self.leer_sync()
    }

    /// Fuerza la caducidad de los tokens de un usuario (solo pruebas).
    pub async fn caducar_de(&self, usuario_id: &str) {
        let _g = self.lock.lock().await;
        let mut m = self.leer_sync();
        for r in m.values_mut().filter(|r| r.usuario_id == usuario_id) {
            r.expira = 0;
        }
        self.escribir_sync(&m);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_tiene_32_bytes_url_safe() {
        let t = generar().unwrap();
        assert_eq!(t.len(), 43);
        assert!(forma_valida(&t));
        let bytes = base64::engine::general_purpose::URL_SAFE_NO_PAD
            .decode(&t)
            .unwrap();
        assert_eq!(bytes.len(), BYTES_TOKEN);
        assert_ne!(t, generar().unwrap());
    }

    #[test]
    fn hash_es_sha256_hex() {
        assert_eq!(
            hash("abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}
