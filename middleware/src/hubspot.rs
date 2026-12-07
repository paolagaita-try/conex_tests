//! Cliente HubSpot (REST). Token por Bearer; nunca en el repo.

use crate::AppResult;
use serde_json::{json, Value};

/// Tipo de asociación HUBSPOT_DEFINED «Note to ticket».
pub const NOTA_A_TICKET: u32 = 228;

pub struct Hubspot {
    client: reqwest::Client,
    base: String,
    token: String,
}

impl Hubspot {
    pub fn new(base: String, token: String) -> Self {
        Hubspot {
            client: reqwest::Client::new(),
            base,
            token,
        }
    }

    async fn req(
        &self,
        method: reqwest::Method,
        path: &str,
        body: Option<Value>,
    ) -> AppResult<Value> {
        let mut rb = self
            .client
            .request(method, format!("{}{}", self.base, path))
            .bearer_auth(&self.token);
        if let Some(b) = body {
            rb = rb.json(&b);
        }
        let res = rb.send().await.map_err(|e| e.to_string())?;
        let status = res.status();
        let txt = res.text().await.map_err(|e| e.to_string())?;
        if !status.is_success() {
            return Err(format!("HubSpot {} {}: {}", status.as_u16(), path, txt));
        }
        if txt.is_empty() {
            Ok(Value::Null)
        } else {
            serde_json::from_str(&txt).map_err(|e| e.to_string())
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

/// Lee properties.<key> de un objeto HubSpot como String (si no vacío).
pub fn prop(obj: &Value, key: &str) -> Option<String> {
    obj.get("properties")
        .and_then(|p| p.get(key))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty())
}
