//! Lógica de negocio (paridad con el middleware Node). Operan sobre el estado compartido.

use crate::cola::ahora_ms;
use crate::store::Llegada;
use crate::{AppResult, Shared};
use serde_json::{json, Value};
use tracing::info;

/// id del objeto del evento (array de eventos de app, u objeto suelto).
fn extraer_object_id(payload: &Value) -> Option<String> {
    let ev = payload
        .as_array()
        .and_then(|a| a.first())
        .unwrap_or(payload);
    for k in ["objectId", "ticketId"] {
        if let Some(v) = ev.get(k) {
            return Some(match v {
                Value::String(s) => s.clone(),
                other => other.to_string().trim_matches('"').to_string(),
            });
        }
    }
    ev.get("properties")
        .and_then(|p| p.get("hs_object_id"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
}

/// ticket.creation -> encolar (idempotente). El trabajo real (pipeline, Negocio, instanciar y esperar la
/// tarea de asignación) lo hace el worker secuencial de `cola.rs`.
///
/// Se responde sin llamar a HubSpot ni a Bonita porque HubSpot considera fallida la entrega si el servicio
/// «takes longer than 5 seconds to send back a response to a batch of notifications» y la reintenta hasta
/// 10 veces en las 24 horas siguientes:
/// <https://developers.hubspot.com/docs/api-reference/legacy/error-handling> (apartado de webhooks).
pub async fn on_ticket_created(st: &Shared, payload: &Value) -> AppResult<Value> {
    let ticket_id =
        extraer_object_id(payload).ok_or_else(|| "ticket-created: sin objectId".to_string())?;
    Ok(
        match st.store.registrar_llegada(&ticket_id, ahora_ms()).await {
            Llegada::ConCaso(case) => {
                info!(%ticket_id, case, "ya tiene caso (idempotente)");
                json!({ "ticketId": ticket_id, "caseId": case, "idempotente": true })
            }
            Llegada::YaEncolado => {
                info!(%ticket_id, "ya está en la cola (idempotente)");
                json!({ "ticketId": ticket_id, "encolado": true, "idempotente": true })
            }
            Llegada::SinNegocio => {
                info!(%ticket_id, "pendiente por falta de Negocio (idempotente)");
                json!({ "ticketId": ticket_id, "pendiente": true, "motivo": "sin Negocio asociado", "idempotente": true })
            }
            Llegada::Descartado => {
                info!(%ticket_id, "descartado por falta de Negocio (idempotente)");
                json!({ "ticketId": ticket_id, "descartado": true, "motivo": "sin Negocio asociado", "idempotente": true })
            }
            Llegada::Nuevo => {
                if !st.cola.enviar(&ticket_id) {
                    // queda persistido como encolado: `reanudar` lo recupera al arrancar
                    return Err("cola de tickets detenida".to_string());
                }
                info!(%ticket_id, "encolado");
                json!({ "ticketId": ticket_id, "encolado": true })
            }
        },
    )
}

// El paso «En validación» -> «Asignado/En diseño» no es del middleware: lo hace Bonita
// (11_pasarADiseno) cuando la consultora valida «viable» en su formulario (premisa v2 «Bonita-first»).

/// Reconciliación: cuenta casos activos vs tickets del pipeline (log).
pub async fn reconciliar(st: &Shared) {
    match (
        st.bonita.casos_activos().await,
        st.hubspot.tickets_del_pipeline(&st.cfg.pipeline).await,
    ) {
        (Ok(casos), Ok(tickets)) => info!(casos, tickets = tickets.len(), "reconciliación"),
        (a, b) => info!(?a, ?b, "reconciliación: fallo parcial"),
    }
}
