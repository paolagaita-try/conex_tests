//! Tests de integración del webhook `ticket.creation` con Bonita y HubSpot falsos (wiremock):
//! cola secuencial, espera de la tarea de asignación, tickets sin Negocio e idempotencia.

use preventa_middleware::{
    bonita::Bonita,
    cola::{self, Cola, NOTA_SIN_NEGOCIO},
    config::{ColaConfig, Config, SmtpConfig},
    handlers,
    hubspot::Hubspot,
    recuperacion::Recuperacion,
    store::{EstadoTicket, Store},
    AppState, Shared,
};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use wiremock::matchers::{method, path, path_regex};
use wiremock::{Mock, MockServer, Request, Respond, ResponseTemplate};

const TAREA: &str = "Validar la solicitud";

/// Espera activa (máx. 5 s) a que una condición (que puede usar `.await`) sea cierta.
macro_rules! esperar {
    ($cond:expr) => {{
        let t0 = Instant::now();
        loop {
            if $cond {
                break;
            }
            if t0.elapsed() > Duration::from_secs(5) {
                panic!("tiempo agotado esperando: {}", stringify!($cond));
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    }};
}

/// Estado de los dobles de Bonita y HubSpot, manipulable desde el test.
#[derive(Default)]
struct Doble {
    /// Instanciaciones recibidas, en orden: (ticketId, caseId asignado).
    casos: Mutex<Vec<(String, i64)>>,
    /// Si es true, todo caso tiene su tarea humana desde el primer sondeo.
    tarea_automatica: AtomicBool,
    /// Casos cuya tarea humana ya existe (cuando no es automática).
    tareas_listas: Mutex<HashSet<i64>>,
    /// Casos con un elemento en estado failed.
    fallidos: Mutex<HashSet<i64>>,
    /// Tickets sin Negocio asociado en HubSpot.
    sin_negocio: Mutex<HashSet<String>>,
}

impl Doble {
    fn casos(&self) -> Vec<(String, i64)> {
        self.casos.lock().unwrap().clone()
    }
    fn caso_de(&self, ticket: &str) -> i64 {
        self.casos()
            .into_iter()
            .find(|(t, _)| t == ticket)
            .map(|(_, c)| c)
            .expect("ticket sin instanciar")
    }
    fn tarea_lista(&self, case: i64) {
        self.tareas_listas.lock().unwrap().insert(case);
    }
}

fn case_id_de(req: &Request) -> i64 {
    req.url
        .query_pairs()
        .find_map(|(k, v)| {
            (k == "f")
                .then(|| v.strip_prefix("caseId=").and_then(|n| n.parse().ok()))
                .flatten()
        })
        .unwrap_or(-1)
}

struct Instanciar(Arc<Doble>);
impl Respond for Instanciar {
    fn respond(&self, req: &Request) -> ResponseTemplate {
        let body: Value = serde_json::from_slice(&req.body).unwrap_or_default();
        let ticket = body["ticketId"].as_str().unwrap_or("").to_string();
        let mut casos = self.0.casos.lock().unwrap();
        let case = 500 + casos.len() as i64;
        casos.push((ticket, case));
        ResponseTemplate::new(200).set_body_json(json!({ "caseId": case }))
    }
}

struct TareasHumanas(Arc<Doble>);
impl Respond for TareasHumanas {
    fn respond(&self, req: &Request) -> ResponseTemplate {
        let case = case_id_de(req);
        let lista = self.0.tarea_automatica.load(Ordering::SeqCst)
            || self.0.tareas_listas.lock().unwrap().contains(&case);
        let cuerpo = if lista {
            json!([{ "id": "1", "name": TAREA, "caseId": case.to_string() }])
        } else {
            json!([])
        };
        ResponseTemplate::new(200).set_body_json(cuerpo)
    }
}

struct NodosFallidos(Arc<Doble>);
impl Respond for NodosFallidos {
    fn respond(&self, req: &Request) -> ResponseTemplate {
        let case = case_id_de(req);
        let cuerpo = if self.0.fallidos.lock().unwrap().contains(&case) {
            json!([{ "id": "9", "state": "failed" }])
        } else {
            json!([])
        };
        ResponseTemplate::new(200).set_body_json(cuerpo)
    }
}

struct Ticket;
impl Respond for Ticket {
    fn respond(&self, req: &Request) -> ResponseTemplate {
        let id = req.url.path().rsplit('/').next().unwrap_or("").to_string();
        // los tickets T-COM* son de otro pipeline («Comercio»)
        let pipeline = if id.starts_with("T-COM") { "5" } else { "0" };
        ResponseTemplate::new(200)
            .set_body_json(json!({ "id": id, "properties": { "hs_pipeline": pipeline } }))
    }
}

struct Negocios(Arc<Doble>);
impl Respond for Negocios {
    fn respond(&self, req: &Request) -> ResponseTemplate {
        // /crm/v4/objects/tickets/{id}/associations/deals
        let id = req.url.path().split('/').nth(5).unwrap_or("").to_string();
        let cuerpo = if self.0.sin_negocio.lock().unwrap().contains(&id) {
            json!({ "results": [] })
        } else {
            json!({ "results": [{ "toObjectId": 7001, "associationTypes": [
                { "category": "HUBSPOT_DEFINED", "typeId": 27, "label": null }
            ] }] })
        };
        ResponseTemplate::new(200).set_body_json(cuerpo)
    }
}

async fn bonita_mock(d: Arc<Doble>) -> MockServer {
    let s = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/loginservice"))
        .respond_with(
            ResponseTemplate::new(204)
                .append_header("set-cookie", "JSESSIONID=sess; Path=/")
                .append_header("set-cookie", "X-Bonita-API-Token=tok123; Path=/"),
        )
        .mount(&s)
        .await;
    Mock::given(method("GET"))
        .and(path("/API/system/session/unusedId"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(json!({ "user_id": "1", "user_name": "ofelia.bot" })),
        )
        .mount(&s)
        .await;
    Mock::given(method("GET"))
        .and(path("/API/bpm/process"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!([{ "id": "999" }])))
        .mount(&s)
        .await;
    Mock::given(method("POST"))
        .and(path("/API/bpm/process/999/instantiation"))
        .respond_with(Instanciar(d.clone()))
        .mount(&s)
        .await;
    Mock::given(method("GET"))
        .and(path("/API/bpm/humanTask"))
        .respond_with(TareasHumanas(d.clone()))
        .mount(&s)
        .await;
    Mock::given(method("GET"))
        .and(path("/API/bpm/flowNode"))
        .respond_with(NodosFallidos(d))
        .mount(&s)
        .await;
    s
}

async fn hubspot_mock(d: Arc<Doble>) -> MockServer {
    let s = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path_regex(r"^/crm/v3/objects/tickets/[^/]+$"))
        .respond_with(Ticket)
        .mount(&s)
        .await;
    Mock::given(method("GET"))
        .and(path_regex(
            r"^/crm/v4/objects/tickets/[^/]+/associations/deals$",
        ))
        .respond_with(Negocios(d))
        .mount(&s)
        .await;
    Mock::given(method("POST"))
        .and(path("/crm/v3/objects/notes"))
        .respond_with(ResponseTemplate::new(201).set_body_json(json!({ "id": "N-1" })))
        .mount(&s)
        .await;
    s
}

fn cfg(bonita_url: String, hs_base: String, store_path: String, cola: ColaConfig) -> Config {
    Config {
        port: 0,
        bonita_url,
        bonita_user: "ofelia.bot".into(),
        bonita_password: "bpm".into(),
        process_name: "GestionPreventa".into(),
        process_version: "1.0".into(),
        hs_base,
        hs_token: "tok".into(),
        app_secret: "".into(),
        pipeline: "0".into(),
        reset_store_path: format!("{store_path}.resets"),
        store_path,
        reconcile_ms: 86_400_000,
        portal_origenes: vec![],
        middleware_url_publica: "http://mw".into(),
        bonita_url_publica: "http://bonita".into(),
        bonita_admin_user: "".into(),
        bonita_admin_password: "".into(),
        reset_minutos: 30,
        confiar_proxy: false,
        smtp: SmtpConfig::default(),
        cola,
    }
}

/// Tiempos cortos para los tests (en producción: 120 s, 2 s, 15 min y 24 h).
fn cola_rapida() -> ColaConfig {
    ColaConfig {
        espera_asignacion: Duration::from_secs(10),
        sondeo_asignacion: Duration::from_millis(20),
        tarea_asignacion: TAREA.into(),
        reintento_sin_negocio: Duration::from_millis(50),
        plazo_sin_negocio: Duration::from_secs(24 * 3600),
    }
}

struct Entorno {
    bonita: MockServer,
    hubspot: MockServer,
    d: Arc<Doble>,
    st: Shared,
    store_path: String,
}

fn estado(c: Config) -> (Shared, cola::Receptor) {
    let (cola_tickets, receptor) = Cola::nueva();
    let st: Shared = Arc::new(AppState {
        store: Store::new(c.store_path.clone()),
        bonita: Bonita::new(
            c.bonita_url.clone(),
            c.bonita_user.clone(),
            c.bonita_password.clone(),
            c.process_name.clone(),
            c.process_version.clone(),
        ),
        hubspot: Hubspot::new(c.hs_base.clone(), c.hs_token.clone()),
        cola: cola_tickets,
        // sin admin ni SMTP: el webhook debe seguir funcionando igual
        recuperacion: Recuperacion::desde_config(&c),
        cfg: c,
    });
    (st, receptor)
}

async fn entorno_con(cola_cfg: ColaConfig, tarea_automatica: bool) -> Entorno {
    let d = Arc::new(Doble::default());
    d.tarea_automatica.store(tarea_automatica, Ordering::SeqCst);
    let bonita = bonita_mock(d.clone()).await;
    let hubspot = hubspot_mock(d.clone()).await;
    let store_path = std::env::temp_dir()
        .join(format!("mw-test-{}.json", uuid()))
        .to_string_lossy()
        .to_string();
    let _ = std::fs::remove_file(&store_path);
    let (st, receptor) = estado(cfg(
        bonita.uri(),
        hubspot.uri(),
        store_path.clone(),
        cola_cfg,
    ));
    cola::lanzar_worker(st.clone(), receptor);
    Entorno {
        bonita,
        hubspot,
        d,
        st,
        store_path,
    }
}

async fn entorno() -> Entorno {
    entorno_con(cola_rapida(), true).await
}

fn uuid() -> String {
    use std::sync::atomic::AtomicU64;
    static SEQ: AtomicU64 = AtomicU64::new(0);
    format!(
        "{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::SeqCst)
    )
}

impl Drop for Entorno {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.store_path);
        let _ = std::fs::remove_file(self.st.store.ruta_seguimiento());
    }
}

impl Entorno {
    async fn webhook(&self, ticket: &str) -> Value {
        handlers::on_ticket_created(&self.st, &json!([{ "objectId": ticket }]))
            .await
            .unwrap()
    }
    async fn estado_de(&self, ticket: &str) -> Option<EstadoTicket> {
        self.st.store.seguimiento_de(ticket).await.map(|s| s.estado)
    }
    async fn notas(&self) -> Vec<Value> {
        self.hubspot
            .received_requests()
            .await
            .unwrap()
            .into_iter()
            .filter(|r| r.method.as_str() == "POST" && r.url.path() == "/crm/v3/objects/notes")
            .map(|r| serde_json::from_slice(&r.body).unwrap())
            .collect()
    }
}

#[tokio::test]
async fn encola_instancia_y_guarda_mapeo() {
    let e = entorno().await;
    let r = e.webhook("T-1").await;
    assert_eq!(r["encolado"], true);
    assert_eq!(r["ticketId"], "T-1");
    assert!(r.get("idempotente").is_none());
    esperar!(e.st.store.caso_de("T-1").await == Some(500));
    assert_eq!(
        e.estado_de("T-1").await,
        None,
        "sale del seguimiento al tener caso"
    );
}

#[tokio::test]
async fn idempotencia_de_duplicados() {
    let e = entorno().await;
    // tres entregas simultáneas del mismo evento
    let (a, b, c) = tokio::join!(e.webhook("T-1"), e.webhook("T-1"), e.webhook("T-1"));
    let nuevos = [&a, &b, &c]
        .iter()
        .filter(|r| r.get("idempotente").is_none())
        .count();
    assert_eq!(nuevos, 1, "solo una entrega encola: {a} {b} {c}");
    assert!([&a, &b, &c].iter().all(|r| r["encolado"] == true));
    esperar!(e.st.store.caso_de("T-1").await.is_some());
    let r = e.webhook("T-1").await;
    assert_eq!(r["idempotente"], true);
    assert_eq!(r["caseId"], 500);
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert_eq!(e.d.casos().len(), 1, "una sola instanciación");
}

#[tokio::test]
async fn blindaje_pipeline_ignora_comercio() {
    let e = entorno().await;
    let r = e.webhook("T-COM").await;
    assert_eq!(r["encolado"], true);
    esperar!(e.estado_de("T-COM").await.is_none());
    assert_eq!(e.st.store.caso_de("T-COM").await, None);
    assert!(e.d.casos().is_empty());
}

/// Dos tickets que llegan a la vez: se instancian en orden de llegada y el segundo no se instancia
/// hasta que el caso del primero tiene su tarea «Validar la solicitud».
#[tokio::test]
async fn dos_tickets_simultaneos_se_instancian_en_orden() {
    let e = entorno_con(cola_rapida(), false).await;
    let ra = e.webhook("T-A").await;
    let rb = e.webhook("T-B").await;
    assert_eq!(ra["encolado"], true);
    assert_eq!(
        rb["encolado"], true,
        "el segundo se acepta sin esperar al primero"
    );
    esperar!(e.d.casos().len() == 1);
    assert_eq!(e.d.casos()[0].0, "T-A");
    // muchos sondeos (20 ms) después, el segundo sigue sin instanciarse
    tokio::time::sleep(Duration::from_millis(400)).await;
    assert_eq!(
        e.d.casos().len(),
        1,
        "T-B no se instancia antes de la tarea de T-A"
    );
    assert_eq!(e.estado_de("T-B").await, Some(EstadoTicket::Encolado));
    e.d.tarea_lista(e.d.caso_de("T-A"));
    esperar!(e.d.casos().len() == 2);
    assert_eq!(e.d.casos()[1].0, "T-B");
    e.d.tarea_lista(e.d.caso_de("T-B"));
    esperar!(e.st.store.caso_de("T-B").await.is_some());
}

/// Si vence la espera de la tarea, se registra un WARN y la cola sigue con el siguiente.
#[tokio::test]
async fn timeout_de_espera_no_bloquea_la_cola() {
    let mut c = cola_rapida();
    c.espera_asignacion = Duration::from_millis(300);
    let e = entorno_con(c, false).await;
    let t0 = Instant::now();
    e.webhook("T-A").await;
    e.webhook("T-B").await;
    esperar!(e.d.casos().len() == 2);
    assert!(
        t0.elapsed() >= Duration::from_millis(300),
        "T-B esperó la ventana de T-A"
    );
    assert_eq!(e.d.casos()[0].0, "T-A");
    assert_eq!(e.d.casos()[1].0, "T-B");
}

/// Si el caso queda en error antes de crear la tarea, la cola no espera el plazo completo.
#[tokio::test]
async fn caso_en_error_no_bloquea_la_cola() {
    let e = entorno_con(cola_rapida(), false).await; // espera de 10 s
    e.d.fallidos.lock().unwrap().insert(500); // el primer caso instanciado
    let t0 = Instant::now();
    e.webhook("T-A").await;
    e.webhook("T-B").await;
    esperar!(e.d.casos().len() == 2);
    assert!(t0.elapsed() < Duration::from_secs(5));
}

#[tokio::test]
async fn ticket_sin_negocio_queda_pendiente_y_no_se_instancia() {
    let e = entorno().await;
    e.d.sin_negocio.lock().unwrap().insert("T-SN".into());
    let r = e.webhook("T-SN").await;
    assert_eq!(r["encolado"], true);
    esperar!(e.estado_de("T-SN").await == Some(EstadoTicket::SinNegocio));
    let seg = e.st.store.seguimiento_de("T-SN").await.unwrap();
    assert!(seg.visto_desde > 0, "guarda cuándo se vio por primera vez");
    assert!(e.d.casos().is_empty());
    assert_eq!(e.st.store.caso_de("T-SN").await, None);
    // persistente en disco
    let txt = std::fs::read_to_string(e.st.store.ruta_seguimiento()).unwrap();
    assert!(txt.contains("\"sinNegocio\""), "{txt}");
    // un webhook repetido no duplica nada
    let r = e.webhook("T-SN").await;
    assert_eq!(r["pendiente"], true);
    assert_eq!(r["idempotente"], true);
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert_eq!(
        e.st.store.seguimiento_de("T-SN").await.unwrap().visto_desde,
        seg.visto_desde
    );
    assert!(e.d.casos().is_empty());
}

#[tokio::test]
async fn pendiente_que_gana_negocio_se_procesa() {
    let e = entorno().await;
    e.d.sin_negocio.lock().unwrap().insert("T-SN".into());
    e.webhook("T-SN").await;
    esperar!(e.estado_de("T-SN").await == Some(EstadoTicket::SinNegocio));
    // revisión sin cambios: sigue pendiente
    cola::revisar_pendientes(&e.st).await;
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert_eq!(e.estado_de("T-SN").await, Some(EstadoTicket::SinNegocio));
    // asocian un Negocio en HubSpot
    e.d.sin_negocio.lock().unwrap().remove("T-SN");
    cola::revisar_pendientes(&e.st).await;
    esperar!(e.st.store.caso_de("T-SN").await == Some(500));
    assert_eq!(e.estado_de("T-SN").await, None, "sale de pendientes");
    assert!(e.notas().await.is_empty());
}

#[tokio::test]
async fn pendiente_vencido_deja_la_nota_una_sola_vez() {
    let mut c = cola_rapida();
    c.plazo_sin_negocio = Duration::ZERO;
    let e = entorno_con(c, true).await;
    e.d.sin_negocio.lock().unwrap().insert("T-SN".into());
    e.webhook("T-SN").await;
    esperar!(e.estado_de("T-SN").await == Some(EstadoTicket::SinNegocio));
    cola::revisar_pendientes(&e.st).await;
    assert_eq!(e.estado_de("T-SN").await, Some(EstadoTicket::Descartado));
    let seg = e.st.store.seguimiento_de("T-SN").await.unwrap();
    assert!(seg.descartado_en.is_some());
    // más revisiones y un webhook repetido: ni otra nota ni caso
    cola::revisar_pendientes(&e.st).await;
    let r = e.webhook("T-SN").await;
    assert_eq!(r["descartado"], true);
    assert_eq!(r["idempotente"], true);
    cola::revisar_pendientes(&e.st).await;
    tokio::time::sleep(Duration::from_millis(100)).await;
    let notas = e.notas().await;
    assert_eq!(notas.len(), 1, "exactamente una nota");
    let n = &notas[0];
    assert_eq!(n["properties"]["hs_note_body"], NOTA_SIN_NEGOCIO);
    assert_eq!(
        NOTA_SIN_NEGOCIO,
        "No se procesó: el ticket no tiene un Negocio asociado. Asocia un Negocio y crea un ticket nuevo."
    );
    assert!(n["properties"]["hs_timestamp"]
        .as_str()
        .unwrap()
        .parse::<u64>()
        .is_ok());
    assert_eq!(n["associations"][0]["to"]["id"], "T-SN");
    assert_eq!(
        n["associations"][0]["types"][0],
        json!({ "associationCategory": "HUBSPOT_DEFINED", "associationTypeId": 228 })
    );
    assert!(e.d.casos().is_empty());
}

/// Un ticket aceptado (encolado en disco) antes de un reinicio se procesa al arrancar.
#[tokio::test]
async fn reinicio_reanuda_lo_encolado() {
    let e = entorno().await;
    // simula un ticket aceptado por una instancia anterior que no llegó a procesarlo
    let otro = Store::new(e.store_path.clone());
    assert_eq!(
        otro.registrar_llegada("T-R", cola::ahora_ms()).await,
        preventa_middleware::store::Llegada::Nuevo
    );
    cola::reanudar(&e.st).await;
    esperar!(e.st.store.caso_de("T-R").await.is_some());
}

/// Bonita se redesplegó (reinicio con H2 limpio): el id de proceso guardado da 404. El middleware lo olvida, vuelve a
/// buscar el proceso por nombre y versión e instancia con el id nuevo, sin necesidad de reiniciarlo.
#[tokio::test]
async fn redespliegue_de_bonita_renueva_el_id_de_proceso() {
    let s = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/loginservice"))
        .respond_with(
            ResponseTemplate::new(204)
                .append_header("set-cookie", "X-Bonita-API-Token=tok123; Path=/"),
        )
        .mount(&s)
        .await;
    Mock::given(method("GET"))
        .and(path("/API/system/session/unusedId"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "user_id": "1" })))
        .mount(&s)
        .await;
    // la primera búsqueda devuelve el id viejo; las siguientes, el del despliegue nuevo
    Mock::given(method("GET"))
        .and(path("/API/bpm/process"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!([{ "id": "111" }])))
        .up_to_n_times(1)
        .with_priority(1)
        .mount(&s)
        .await;
    Mock::given(method("GET"))
        .and(path("/API/bpm/process"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!([{ "id": "999" }])))
        .mount(&s)
        .await;
    Mock::given(method("POST"))
        .and(path("/API/bpm/process/111/instantiation"))
        .respond_with(
            ResponseTemplate::new(404).set_body_string("ProcessDefinitionNotFoundException"),
        )
        .mount(&s)
        .await;
    Mock::given(method("POST"))
        .and(path("/API/bpm/process/999/instantiation"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "caseId": 7 })))
        .expect(1)
        .mount(&s)
        .await;
    let b = Bonita::new(
        s.uri(),
        "ofelia.bot".into(),
        "bpm".into(),
        "GestionPreventa".into(),
        "1.6".into(),
    );
    assert_eq!(b.instanciar_caso("T-9").await.unwrap(), 7);
}

/// La consulta de tareas usa la sesión del cliente Bonita y filtra por caso.
#[tokio::test]
async fn consulta_de_tareas_filtra_por_caso() {
    let e = entorno().await;
    e.webhook("T-1").await;
    // el caso se guarda antes de la primera consulta de tareas: se espera a la consulta misma
    esperar!(e
        .bonita
        .received_requests()
        .await
        .unwrap()
        .iter()
        .any(|r| r.url.path() == "/API/bpm/humanTask"));
    let reqs = e.bonita.received_requests().await.unwrap();
    let consulta = reqs
        .iter()
        .find(|r| r.url.path() == "/API/bpm/humanTask")
        .expect("consulta de tareas");
    assert_eq!(case_id_de(consulta), 500);
    assert_eq!(
        consulta.headers.get("x-bonita-api-token").unwrap(),
        "tok123"
    );
}
