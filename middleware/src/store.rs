//! Store JSON en disco.
//!
//! - `store.json`: ticketId -> { caseId } (tickets que ya tienen caso en Bonita). Formato sin cambios.
//!   Lectura tolerante: un store.json antiguo con campos retirados (validacionDesde, disenoHecho,
//!   entregado) se sigue leyendo; serde ignora los campos desconocidos.
//! - `<store>.pendientes.json` (fichero hermano, p. ej. `store.pendientes.json`): seguimiento de los
//!   tickets que aún no tienen caso: en cola, sin Negocio asociado, a reintentar o descartados. Va
//!   aparte para que un `store.json` siga siendo legible por versiones anteriores del middleware.
//!
//! Escritura atómica (tmp + rename), protegido con un único Mutex para read-modify-write seguro
//! sobre los dos ficheros.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use tokio::sync::Mutex;

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Entry {
    #[serde(rename = "caseId")]
    pub case_id: i64,
}

pub type Mapa = BTreeMap<String, Entry>;

/// Estado de un ticket que todavía no tiene caso en Bonita.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum EstadoTicket {
    /// Aceptado por el webhook y esperando turno en la cola secuencial.
    Encolado,
    /// Sin Negocio asociado: no se abre el caso; el job periódico lo vuelve a revisar.
    SinNegocio,
    /// Falló un paso (HubSpot o Bonita): el job periódico lo vuelve a encolar.
    Reintentar,
    /// Venció el plazo sin Negocio: se dejó la nota en el ticket y no se vuelve a revisar.
    Descartado,
}

/// Seguimiento persistente de un ticket sin caso.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Seguimiento {
    pub estado: EstadoTicket,
    /// Primera vez que el middleware vio el ticket (epoch en milisegundos).
    #[serde(rename = "vistoDesde")]
    pub visto_desde: u64,
    /// Cuándo se descartó (epoch en milisegundos).
    #[serde(
        rename = "descartadoEn",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub descartado_en: Option<u64>,
}

pub type Seguimientos = BTreeMap<String, Seguimiento>;

/// Resultado de registrar la llegada de un webhook (decisión atómica bajo el lock del store).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Llegada {
    /// Primera vez (o reintento pedido de nuevo): quedó marcado como encolado; hay que enviarlo a la cola.
    Nuevo,
    /// Ya tiene caso.
    ConCaso(i64),
    /// Ya está en la cola (o procesándose).
    YaEncolado,
    /// Ya está pendiente por no tener Negocio.
    SinNegocio,
    /// Ya se descartó.
    Descartado,
}

pub struct Store {
    path: String,
    path_seguimiento: String,
    lock: Mutex<()>,
}

/// `store.json` -> `store.pendientes.json` (mismo directorio y mismo volumen persistente).
fn ruta_seguimiento(path: &str) -> String {
    match path.strip_suffix(".json") {
        Some(base) => format!("{base}.pendientes.json"),
        None => format!("{path}.pendientes.json"),
    }
}

fn leer_json<T: serde::de::DeserializeOwned + Default>(path: &str) -> T {
    match std::fs::read_to_string(path) {
        Ok(txt) => serde_json::from_str(&txt).unwrap_or_default(),
        Err(_) => T::default(),
    }
}

fn escribir_json<T: Serialize>(path: &str, valor: &T) {
    if let Some(dir) = std::path::Path::new(path).parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let tmp = format!("{path}.tmp");
    if let Ok(txt) = serde_json::to_string_pretty(valor) {
        if std::fs::write(&tmp, txt).is_ok() {
            let _ = std::fs::rename(&tmp, path);
        }
    }
}

impl Store {
    pub fn new(path: String) -> Self {
        Store {
            path_seguimiento: ruta_seguimiento(&path),
            path,
            lock: Mutex::new(()),
        }
    }

    /// Ruta del fichero de seguimiento (tickets sin caso).
    pub fn ruta_seguimiento(&self) -> &str {
        &self.path_seguimiento
    }

    fn leer_sync(&self) -> Mapa {
        leer_json(&self.path)
    }

    fn escribir_sync(&self, mapa: &Mapa) {
        escribir_json(&self.path, mapa)
    }

    fn leer_seg(&self) -> Seguimientos {
        leer_json(&self.path_seguimiento)
    }

    fn escribir_seg(&self, s: &Seguimientos) {
        escribir_json(&self.path_seguimiento, s)
    }

    pub async fn snapshot(&self) -> Mapa {
        let _g = self.lock.lock().await;
        self.leer_sync()
    }

    pub async fn caso_de(&self, ticket: &str) -> Option<i64> {
        let _g = self.lock.lock().await;
        self.leer_sync().get(ticket).map(|e| e.case_id)
    }

    /// Guarda el caso del ticket y lo saca del seguimiento (ya no está pendiente de nada).
    pub async fn recordar(&self, ticket: &str, case_id: i64) {
        let _g = self.lock.lock().await;
        let mut m = self.leer_sync();
        m.insert(ticket.to_string(), Entry { case_id });
        self.escribir_sync(&m);
        let mut s = self.leer_seg();
        if s.remove(ticket).is_some() {
            self.escribir_seg(&s);
        }
    }

    /// Llegada de un webhook: decide, de forma atómica, si el ticket es nuevo (y lo marca encolado)
    /// o si ya se conoce. Un ticket marcado `Reintentar` vuelve a la cola.
    pub async fn registrar_llegada(&self, ticket: &str, ahora_ms: u64) -> Llegada {
        let _g = self.lock.lock().await;
        if let Some(e) = self.leer_sync().get(ticket) {
            return Llegada::ConCaso(e.case_id);
        }
        let mut s = self.leer_seg();
        match s.get(ticket).map(|x| x.estado) {
            Some(EstadoTicket::Encolado) => Llegada::YaEncolado,
            Some(EstadoTicket::SinNegocio) => Llegada::SinNegocio,
            Some(EstadoTicket::Descartado) => Llegada::Descartado,
            Some(EstadoTicket::Reintentar) | None => {
                let visto_desde = s.get(ticket).map(|x| x.visto_desde).unwrap_or(ahora_ms);
                s.insert(
                    ticket.to_string(),
                    Seguimiento {
                        estado: EstadoTicket::Encolado,
                        visto_desde,
                        descartado_en: None,
                    },
                );
                self.escribir_seg(&s);
                Llegada::Nuevo
            }
        }
    }

    pub async fn seguimiento_de(&self, ticket: &str) -> Option<Seguimiento> {
        let _g = self.lock.lock().await;
        self.leer_seg().get(ticket).cloned()
    }

    pub async fn seguimientos(&self) -> Seguimientos {
        let _g = self.lock.lock().await;
        self.leer_seg()
    }

    /// Cambia el estado de un ticket en seguimiento conservando la fecha en que se vio por primera vez.
    pub async fn marcar(&self, ticket: &str, estado: EstadoTicket, ahora_ms: u64) {
        let _g = self.lock.lock().await;
        let mut s = self.leer_seg();
        let visto_desde = s.get(ticket).map(|x| x.visto_desde).unwrap_or(ahora_ms);
        let descartado_en = (estado == EstadoTicket::Descartado).then_some(ahora_ms);
        s.insert(
            ticket.to_string(),
            Seguimiento {
                estado,
                visto_desde,
                descartado_en,
            },
        );
        self.escribir_seg(&s);
    }

    /// Cambia el estado solo si sigue siendo `desde` (comparar y cambiar, bajo el lock). Devuelve si cambió.
    pub async fn cambiar_si(
        &self,
        ticket: &str,
        desde: EstadoTicket,
        hacia: EstadoTicket,
        ahora_ms: u64,
    ) -> bool {
        let _g = self.lock.lock().await;
        let mut s = self.leer_seg();
        match s.get_mut(ticket) {
            Some(x) if x.estado == desde => {
                x.estado = hacia;
                x.descartado_en = (hacia == EstadoTicket::Descartado).then_some(ahora_ms);
                self.escribir_seg(&s);
                true
            }
            _ => false,
        }
    }

    /// Saca un ticket del seguimiento (p. ej. de otro pipeline: no se abre caso y no se recuerda).
    pub async fn olvidar_seguimiento(&self, ticket: &str) {
        let _g = self.lock.lock().await;
        let mut s = self.leer_seg();
        if s.remove(ticket).is_some() {
            self.escribir_seg(&s);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ruta_de_seguimiento_junto_al_store() {
        assert_eq!(
            ruta_seguimiento("/app/data/store.json"),
            "/app/data/store.pendientes.json"
        );
        assert_eq!(ruta_seguimiento("store"), "store.pendientes.json");
    }

    #[test]
    fn store_antiguo_sin_seguimiento_se_sigue_leyendo() {
        let m: Mapa = serde_json::from_str(r#"{"T-1":{"caseId":5,"disenoHecho":true}}"#).unwrap();
        assert_eq!(m["T-1"].case_id, 5);
        let s: Seguimientos =
            serde_json::from_str(r#"{"T-2":{"estado":"sinNegocio","vistoDesde":10}}"#).unwrap();
        assert_eq!(s["T-2"].estado, EstadoTicket::SinNegocio);
        assert_eq!(s["T-2"].descartado_en, None);
    }
}
