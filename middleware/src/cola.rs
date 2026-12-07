//! Cola secuencial de tickets nuevos y revisión de los tickets sin Negocio.
//!
//! Por qué una cola: el proceso de Bonita reparte por carga (cuenta en HubSpot los tickets de cada
//! consultora y elige la de menor carga). Si dos casos se instancian a la vez, los dos leen la misma
//! carga antes de que ninguno escriba el propietario y van a la misma consultora. Por eso el webhook
//! solo encola, y un único worker procesa los tickets de uno en uno: instancia el caso y **espera a
//! que tenga creada la tarea humana «Validar la solicitud»** (en ese punto el propietario ya está
//! escrito en HubSpot) antes de pasar al siguiente.
//!
//! El estado de cada ticket sin caso se persiste en el store (`<store>.pendientes.json`), así que un
//! reinicio no pierde tickets ya aceptados: `reanudar` los vuelve a encolar al arrancar.

use crate::hubspot::prop;
use crate::store::EstadoTicket;
use crate::Shared;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tokio::sync::mpsc;
use tracing::{info, warn};

/// Texto exacto de la nota que se deja en el ticket cuando vence el plazo sin Negocio.
pub const NOTA_SIN_NEGOCIO: &str =
    "No se procesó: el ticket no tiene un Negocio asociado. Asocia un Negocio y crea un ticket nuevo.";

/// Extremo de envío de la cola (vive en el estado compartido).
pub struct Cola {
    tx: mpsc::UnboundedSender<String>,
}

/// Extremo de recepción: lo consume el único worker.
pub struct Receptor(mpsc::UnboundedReceiver<String>);

impl Cola {
    pub fn nueva() -> (Cola, Receptor) {
        let (tx, rx) = mpsc::unbounded_channel();
        (Cola { tx }, Receptor(rx))
    }

    /// Pone el ticket al final de la cola. `false` si el worker ya no existe.
    pub fn enviar(&self, ticket: &str) -> bool {
        self.tx.send(ticket.to_string()).is_ok()
    }
}

/// Ahora, en milisegundos desde epoch.
pub fn ahora_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Lanza el único worker: procesa los tickets de uno en uno, en orden de llegada.
pub fn lanzar_worker(st: Shared, rx: Receptor) -> tokio::task::JoinHandle<()> {
    let Receptor(mut rx) = rx;
    tokio::spawn(async move {
        while let Some(ticket) = rx.recv().await {
            procesar_ticket(&st, &ticket).await;
        }
    })
}

/// Al arrancar: vuelve a encolar lo que quedó encolado o a reintentar antes del reinicio.
pub async fn reanudar(st: &Shared) {
    let ahora = ahora_ms();
    for (ticket, seg) in st.store.seguimientos().await {
        let encolar = match seg.estado {
            EstadoTicket::Encolado => true,
            EstadoTicket::Reintentar => {
                st.store
                    .cambiar_si(
                        &ticket,
                        EstadoTicket::Reintentar,
                        EstadoTicket::Encolado,
                        ahora,
                    )
                    .await
            }
            EstadoTicket::SinNegocio | EstadoTicket::Descartado => false,
        };
        if encolar {
            info!(%ticket, "reanudado: vuelve a la cola");
            st.cola.enviar(&ticket);
        }
    }
}

/// Un ticket de la cola: idempotencia, pipeline, Negocio asociado, instanciar y esperar la tarea.
pub async fn procesar_ticket(st: &Shared, ticket: &str) {
    if let Some(case) = st.store.caso_de(ticket).await {
        info!(%ticket, case, "ya tiene caso (idempotente)");
        st.store.olvidar_seguimiento(ticket).await;
        return;
    }
    let estado = st.store.seguimiento_de(ticket).await.map(|s| s.estado);
    if estado != Some(EstadoTicket::Encolado) {
        info!(%ticket, ?estado, "no está encolado; se omite");
        return;
    }
    let reintentar = |motivo: String| async move {
        warn!(%ticket, error = %motivo, "fallo al procesar; se reintentará en la próxima revisión");
        st.store
            .marcar(ticket, EstadoTicket::Reintentar, ahora_ms())
            .await;
    };

    // blindaje pipeline: solo Preventa
    let datos = match st.hubspot.get_ticket(ticket).await {
        Ok(v) => v,
        Err(e) => return reintentar(e).await,
    };
    let pipeline = prop(&datos, "hs_pipeline").unwrap_or_default();
    if pipeline != st.cfg.pipeline {
        info!(%ticket, %pipeline, "pipeline != Preventa; ignorado");
        st.store.olvidar_seguimiento(ticket).await;
        return;
    }

    // todo ticket debe tener un Negocio asociado
    match st.hubspot.negocios_asociados(ticket).await {
        Ok(negocios) if negocios.is_empty() => {
            info!(%ticket, "sin Negocio asociado: queda pendiente, no se abre caso");
            st.store
                .marcar(ticket, EstadoTicket::SinNegocio, ahora_ms())
                .await;
            return;
        }
        Ok(_) => {}
        Err(e) => return reintentar(e).await,
    }

    let case_id = match st.bonita.instanciar_caso(ticket).await {
        Ok(c) => c,
        Err(e) => return reintentar(e).await,
    };
    st.store.recordar(ticket, case_id).await;
    info!(%ticket, case_id, "-> caso Bonita; esperando la tarea de asignación");
    esperar_asignacion(st, ticket, case_id).await;
}

/// Espera (con límite) a que el caso tenga creada la tarea humana configurada. No falla: si vence el
/// plazo o el caso queda en error, deja un WARN y la cola sigue con el siguiente ticket.
async fn esperar_asignacion(st: &Shared, ticket: &str, case_id: i64) {
    let cfg = &st.cfg.cola;
    let limite = Instant::now() + cfg.espera_asignacion;
    loop {
        match st.bonita.tareas_humanas_del_caso(case_id).await {
            Ok(tareas) if tareas.iter().any(|t| t == &cfg.tarea_asignacion) => {
                info!(%ticket, case_id, tarea = %cfg.tarea_asignacion, "tarea creada: propietario asignado");
                return;
            }
            Ok(_) => {}
            Err(e) => {
                info!(%ticket, case_id, error = %e, "consulta de tareas fallida; se reintenta")
            }
        }
        if let Ok(true) = st.bonita.caso_con_fallo(case_id).await {
            warn!(%ticket, case_id, "el caso quedó en error antes de crear la tarea; la cola sigue");
            return;
        }
        let ahora = Instant::now();
        if ahora >= limite {
            warn!(
                %ticket,
                case_id,
                espera_seg = cfg.espera_asignacion.as_secs(),
                "venció la espera de la tarea de asignación; la cola sigue"
            );
            return;
        }
        tokio::time::sleep(cfg.sondeo_asignacion.min(limite - ahora)).await;
    }
}

/// Job periódico: revisa los tickets pendientes.
/// - `Reintentar`: vuelve a la cola.
/// - `SinNegocio` que ya tiene Negocio: vuelve a la cola (y sale de pendientes al tener caso).
/// - `SinNegocio` con el plazo vencido: deja la nota en el ticket y lo marca descartado (una sola vez).
pub async fn revisar_pendientes(st: &Shared) {
    let plazo_ms = st.cfg.cola.plazo_sin_negocio.as_millis() as u64;
    for (ticket, seg) in st.store.seguimientos().await {
        let ahora = ahora_ms();
        match seg.estado {
            EstadoTicket::Reintentar => {
                if st
                    .store
                    .cambiar_si(
                        &ticket,
                        EstadoTicket::Reintentar,
                        EstadoTicket::Encolado,
                        ahora,
                    )
                    .await
                {
                    info!(%ticket, "reintento: vuelve a la cola");
                    st.cola.enviar(&ticket);
                }
            }
            EstadoTicket::SinNegocio => match st.hubspot.negocios_asociados(&ticket).await {
                Ok(n) if !n.is_empty() => {
                    if st
                        .store
                        .cambiar_si(
                            &ticket,
                            EstadoTicket::SinNegocio,
                            EstadoTicket::Encolado,
                            ahora,
                        )
                        .await
                    {
                        info!(%ticket, "ya tiene Negocio: vuelve a la cola");
                        st.cola.enviar(&ticket);
                    }
                }
                Ok(_) if ahora.saturating_sub(seg.visto_desde) >= plazo_ms => {
                    match st
                        .hubspot
                        .crear_nota_en_ticket(&ticket, NOTA_SIN_NEGOCIO, ahora)
                        .await
                    {
                        Ok(_) => {
                            st.store
                                .cambiar_si(
                                    &ticket,
                                    EstadoTicket::SinNegocio,
                                    EstadoTicket::Descartado,
                                    ahora,
                                )
                                .await;
                            warn!(%ticket, "plazo vencido sin Negocio: nota dejada y ticket descartado");
                        }
                        Err(e) => {
                            warn!(%ticket, error = %e, "no se pudo dejar la nota; se reintenta en la próxima revisión")
                        }
                    }
                }
                Ok(_) => {}
                Err(e) => {
                    warn!(%ticket, error = %e, "no se pudo consultar el Negocio; se reintenta")
                }
            },
            EstadoTicket::Encolado | EstadoTicket::Descartado => {}
        }
    }
}
