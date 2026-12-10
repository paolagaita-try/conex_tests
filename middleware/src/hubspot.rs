//! Cliente HubSpot (REST). Token por Bearer; nunca en el repo.
//!
//! Reintento automático (decisión de la usuaria del 2026-12-10): un fallo temporal de HubSpot se reintenta solo,
//! hasta `HUBSPOT_REINTENTOS` veces (3) con espera creciente (`HUBSPOT_REINTENTO_ESPERA_MS`: 1 s, 2 s, 4 s; tope
//! 10 s). Es temporal: sin conexión, tiempo agotado, 429 (límite de peticiones; se respeta `Retry-After`) y
//! 500/502/503/504. Un 4xx distinto de 429 no se reintenta: repetir no lo arregla.
//! Una creación (POST que no es lectura) solo se reintenta cuando es seguro que HubSpot no la procesó (no hubo
//! conexión o respondió 429); tras un 5xx o un tiempo agotado podría estar creada y repetirla duplicaría.

use crate::AppResult;
use serde_json::{json, Value};
use std::time::Duration;

/// Tipo de asociación HUBSPOT_DEFINED «Note to ticket».
pub const NOTA_A_TICKET: u32 = 228;

/// Política de reintento de las llamadas a HubSpot.
#[derive(Clone, Debug)]
pub struct Reintentos {
    /// Reintentos tras el primer intento (0 = sin reintento).
    pub maximo: u32,
    /// Espera antes del primer reintento; se duplica en cada uno.
    pub espera_base: Duration,
    /// Tope de cada espera (también para `Retry-After`).
    pub espera_maxima: Duration,
}

impl Default for Reintentos {
    fn default() -> Self {
        Reintentos {
            maximo: 3,
            espera_base: Duration::from_secs(1),
            espera_maxima: Duration::from_secs(10),
        }
    }
}

impl Reintentos {
    /// Espera antes del reintento número `n` (1, 2, 3…): la de `Retry-After` si vino, si no base·2^(n-1); con tope.
    pub fn espera(&self, n: u32, retry_after: Option<Duration>) -> Duration {
        let calculada = self
            .espera_base
            .saturating_mul(2u32.saturating_pow(n.saturating_sub(1)));
        retry_after.unwrap_or(calculada).min(self.espera_maxima)
    }
}

/// ¿Se puede repetir sin riesgo de duplicar? Lecturas (GET, búsquedas) y PATCH de propiedades: sí.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Tipo {
    Idempotente,
    Creacion,
}

/// Qué hacer con un fallo: reintentarlo o devolverlo ya.
pub fn es_temporal_status(status: u16, idempotente: bool) -> bool {
    status == 429 || (idempotente && matches!(status, 500 | 502 | 503 | 504))
}

pub struct Hubspot {
    client: reqwest::Client,
    base: String,
    token: String,
    reintentos: Reintentos,
}

impl Hubspot {
    pub fn new(base: String, token: String) -> Self {
        Self::con_reintentos(base, token, Reintentos::default())
    }

    pub fn con_reintentos(base: String, token: String, reintentos: Reintentos) -> Self {
        let client = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(30))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Hubspot {
            client,
            base,
            token,
            reintentos,
        }
    }

    async fn req(
        &self,
        method: reqwest::Method,
        path: &str,
        body: Option<Value>,
    ) -> AppResult<Value> {
        let tipo = if method == reqwest::Method::POST && !es_lectura(path) {
            Tipo::Creacion
        } else {
            Tipo::Idempotente
        };
        let idempotente = tipo == Tipo::Idempotente;
        let ruta = path.split('?').next().unwrap_or(path);
        let mut n = 0u32;
        loop {
            match self.intento(method.clone(), path, body.as_ref()).await {
                Ok(v) => return Ok(v),
                Err(f) => {
                    let temporal = match f.status {
                        Some(s) => es_temporal_status(s, idempotente),
                        // sin conexión: la petición no llegó, siempre se puede repetir
                        None => f.sin_conexion || idempotente,
                    };
                    if !temporal || n >= self.reintentos.maximo {
                        if temporal && n > 0 {
                            tracing::error!(%method, ruta, intentos = n + 1, "HubSpot sigue fallando tras los reintentos");
                        }
                        return Err(f.mensaje);
                    }
                    n += 1;
                    let espera = self.reintentos.espera(n, f.retry_after);
                    tracing::warn!(%method, ruta, reintento = n, de = self.reintentos.maximo, espera_ms = espera.as_millis() as u64, motivo = %f.resumen, "fallo temporal de HubSpot; se reintenta");
                    tokio::time::sleep(espera).await;
                }
            }
        }
    }

    async fn intento(
        &self,
        method: reqwest::Method,
        path: &str,
        body: Option<&Value>,
    ) -> Result<Value, Fallo> {
        let mut rb = self
            .client
            .request(method, format!("{}{}", self.base, path))
            .bearer_auth(&self.token);
        if let Some(b) = body {
            rb = rb.json(b);
        }
        let res = rb.send().await.map_err(|e| Fallo {
            status: None,
            sin_conexion: e.is_connect(),
            retry_after: None,
            resumen: if e.is_timeout() {
                "tiempo agotado".into()
            } else if e.is_connect() {
                "sin conexión".into()
            } else {
                "error de red".into()
            },
            mensaje: e.to_string(),
        })?;
        let status = res.status();
        let retry_after = res
            .headers()
            .get(reqwest::header::RETRY_AFTER)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.trim().parse::<u64>().ok())
            .map(Duration::from_secs);
        let txt = res.text().await.map_err(|e| Fallo {
            status: None,
            sin_conexion: false,
            retry_after: None,
            resumen: "respuesta cortada".into(),
            mensaje: e.to_string(),
        })?;
        if !status.is_success() {
            return Err(Fallo {
                status: Some(status.as_u16()),
                sin_conexion: false,
                retry_after,
                resumen: format!("HTTP {}", status.as_u16()),
                mensaje: format!("HubSpot {} {}: {}", status.as_u16(), path, txt),
            });
        }
        if txt.is_empty() {
            Ok(Value::Null)
        } else {
            // una respuesta 2xx ilegible no es un fallo temporal: se devuelve sin reintentar (status 2xx)
            serde_json::from_str(&txt).map_err(|e| Fallo {
                status: Some(status.as_u16()),
                sin_conexion: false,
                retry_after: None,
                resumen: "JSON inválido".into(),
                mensaje: e.to_string(),
            })
        }
    }

    pub async fn get_ticket(&self, id: &str) -> AppResult<Value> {
        let path = format!(
            "/crm/v3/objects/tickets/{id}?properties=hs_pipeline,hs_pipeline_stage,subject"
        );
        self.req(reqwest::Method::GET, &path, None).await
    }

    /// Ids de los Negocios (deals) asociados al ticket.
    ///
    /// `GET /crm/v4/objects/tickets/{id}/associations/deals` (API de asociaciones v4; `limit` hasta 500,
    /// paginado con `after`; cada resultado trae `toObjectId` y `associationTypes`):
    /// <https://developers.hubspot.com/docs/api-reference/legacy/crm/associations/associate-records/get-associations>
    /// Basta saber si hay al menos uno, así que se lee solo la primera página.
    pub async fn negocios_asociados(&self, ticket_id: &str) -> AppResult<Vec<String>> {
        let path = format!("/crm/v4/objects/tickets/{ticket_id}/associations/deals?limit=500");
        let v = self.req(reqwest::Method::GET, &path, None).await?;
        Ok(v.get("results")
            .and_then(|r| r.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|r| r.get("toObjectId"))
                    .map(|id| match id {
                        Value::String(s) => s.clone(),
                        otro => otro.to_string(),
                    })
                    .collect()
            })
            .unwrap_or_default())
    }

    /// Crea una nota asociada al ticket.
    ///
    /// `POST /crm/v3/objects/notes` con `hs_note_body` y `hs_timestamp` (Unix en milisegundos o UTC) y la
    /// asociación `HUBSPOT_DEFINED` 228 (nota -> ticket):
    /// <https://developers.hubspot.com/docs/api-reference/legacy/crm/activities/notes/guide>
    /// (ids de tipo de asociación: <https://developers.hubspot.com/docs/api-reference/crm-associations-v4/guide>).
    pub async fn crear_nota_en_ticket(
        &self,
        ticket_id: &str,
        texto: &str,
        ahora_ms: u64,
    ) -> AppResult<Value> {
        let body = json!({
            "properties": {
                "hs_note_body": texto,
                "hs_timestamp": ahora_ms.to_string(),
            },
            "associations": [{
                "to": { "id": ticket_id },
                "types": [{ "associationCategory": "HUBSPOT_DEFINED", "associationTypeId": NOTA_A_TICKET }],
            }],
        });
        self.req(reqwest::Method::POST, "/crm/v3/objects/notes", Some(body))
            .await
    }

    pub async fn tickets_del_pipeline(&self, pipeline: &str) -> AppResult<Vec<Value>> {
        let body = json!({
            "filterGroups": [{ "filters": [{ "propertyName": "hs_pipeline", "operator": "EQ", "value": pipeline }] }],
            "properties": ["hs_pipeline_stage"],
            "limit": 100
        });
        let v = self
            .req(
                reqwest::Method::POST,
                "/crm/v3/objects/tickets/search",
                Some(body),
            )
            .await?;
        Ok(v.get("results")
            .and_then(|r| r.as_array())
            .cloned()
            .unwrap_or_default())
    }
}

/// Fallo de un intento: lo justo para decidir si se reintenta.
struct Fallo {
    status: Option<u16>,
    sin_conexion: bool,
    retry_after: Option<Duration>,
    resumen: String,
    mensaje: String,
}

/// POST que solo lee (búsquedas y lecturas por lote): se puede repetir.
fn es_lectura(path: &str) -> bool {
    let ruta = path.split('?').next().unwrap_or(path);
    ruta.ends_with("/search") || ruta.ends_with("/batch/read")
}

/// Lee properties.<key> de un objeto HubSpot como String (si no vacío).
pub fn prop(obj: &Value, key: &str) -> Option<String> {
    obj.get("properties")
        .and_then(|p| p.get(key))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn esperas_crecen_y_tienen_tope() {
        let r = Reintentos::default();
        assert_eq!(r.espera(1, None), Duration::from_secs(1));
        assert_eq!(r.espera(2, None), Duration::from_secs(2));
        assert_eq!(r.espera(3, None), Duration::from_secs(4));
        assert_eq!(r.espera(9, None), Duration::from_secs(10));
        assert_eq!(
            r.espera(1, Some(Duration::from_secs(5))),
            Duration::from_secs(5)
        );
        assert_eq!(
            r.espera(1, Some(Duration::from_secs(60))),
            Duration::from_secs(10)
        );
    }

    #[test]
    fn que_es_temporal() {
        assert!(es_temporal_status(429, false));
        assert!(es_temporal_status(503, true));
        assert!(!es_temporal_status(503, false));
        assert!(!es_temporal_status(400, true));
        assert!(!es_temporal_status(404, true));
        assert!(es_lectura("/crm/v3/objects/tickets/search"));
        assert!(es_lectura("/crm/v3/objects/notes/batch/read"));
        assert!(!es_lectura("/crm/v3/objects/notes"));
    }
}
