//! Reintento automático de las llamadas a HubSpot (decisión de la usuaria del 2026-12-10): un fallo temporal se
//! reintenta solo; un error definitivo no; una creación solo cuando es seguro que HubSpot no la procesó.

use preventa_middleware::hubspot::{Hubspot, Reintentos};
use serde_json::json;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use wiremock::matchers::{method, path_regex};
use wiremock::{Mock, MockServer, Request, Respond, ResponseTemplate};

/// Responde `fallos` veces con `status_fallo` y después con `exito`; cuenta las llamadas.
struct FallaYLuego {
    llamadas: Arc<AtomicUsize>,
    fallos: usize,
    fallo: ResponseTemplate,
    exito: ResponseTemplate,
}

impl Respond for FallaYLuego {
    fn respond(&self, _: &Request) -> ResponseTemplate {
        let n = self.llamadas.fetch_add(1, Ordering::SeqCst);
        if n < self.fallos {
            self.fallo.clone()
        } else {
            self.exito.clone()
        }
    }
}

fn rapidos() -> Reintentos {
    Reintentos {
        maximo: 3,
        espera_base: Duration::from_millis(10),
        espera_maxima: Duration::from_millis(50),
    }
}

async fn montar(
    s: &MockServer,
    metodo: &str,
    ruta: &str,
    fallos: usize,
    fallo: ResponseTemplate,
    exito: ResponseTemplate,
) -> Arc<AtomicUsize> {
    let llamadas = Arc::new(AtomicUsize::new(0));
    Mock::given(method(metodo))
        .and(path_regex(ruta))
        .respond_with(FallaYLuego {
            llamadas: llamadas.clone(),
            fallos,
            fallo,
            exito,
        })
        .mount(s)
        .await;
    llamadas
}

fn ticket() -> ResponseTemplate {
    ResponseTemplate::new(200)
        .set_body_json(json!({ "id": "T-1", "properties": { "hs_pipeline": "0" } }))
}

#[tokio::test]
async fn lectura_con_fallos_temporales_se_recupera_sola() {
    let s = MockServer::start().await;
    let n = montar(
        &s,
        "GET",
        r"^/crm/v3/objects/tickets/T-1$",
        2,
        ResponseTemplate::new(503),
        ticket(),
    )
    .await;
    let hs = Hubspot::con_reintentos(s.uri(), "tok".into(), rapidos());
    let v = hs.get_ticket("T-1").await.expect("debió recuperarse");
    assert_eq!(v["id"], "T-1");
    assert_eq!(n.load(Ordering::SeqCst), 3, "1 intento + 2 reintentos");
}

#[tokio::test]
async fn tras_tres_reintentos_se_rinde() {
    let s = MockServer::start().await;
    let n = montar(
        &s,
        "GET",
        r"^/crm/v3/objects/tickets/T-1$",
        99,
        ResponseTemplate::new(502),
        ticket(),
    )
    .await;
    let hs = Hubspot::con_reintentos(s.uri(), "tok".into(), rapidos());
    let e = hs.get_ticket("T-1").await.unwrap_err();
    assert!(e.contains("502"), "{e}");
    assert_eq!(n.load(Ordering::SeqCst), 4, "1 intento + 3 reintentos");
}

#[tokio::test]
async fn error_definitivo_no_se_reintenta() {
    let s = MockServer::start().await;
    let n = montar(
        &s,
        "GET",
        r"^/crm/v3/objects/tickets/T-1$",
        99,
        ResponseTemplate::new(400),
        ticket(),
    )
    .await;
    let hs = Hubspot::con_reintentos(s.uri(), "tok".into(), rapidos());
    assert!(hs.get_ticket("T-1").await.is_err());
    assert_eq!(n.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn limite_de_peticiones_429_se_reintenta_incluso_al_crear() {
    let s = MockServer::start().await;
    let n = montar(
        &s,
        "POST",
        r"^/crm/v3/objects/notes$",
        1,
        ResponseTemplate::new(429).insert_header("Retry-After", "0"),
        ResponseTemplate::new(201).set_body_json(json!({ "id": "N-1" })),
    )
    .await;
    let hs = Hubspot::con_reintentos(s.uri(), "tok".into(), rapidos());
    let v = hs.crear_nota_en_ticket("T-1", "texto", 0).await.unwrap();
    assert_eq!(v["id"], "N-1");
    assert_eq!(n.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn creacion_con_500_no_se_repite_para_no_duplicar() {
    let s = MockServer::start().await;
    let n = montar(
        &s,
        "POST",
        r"^/crm/v3/objects/notes$",
        1,
        ResponseTemplate::new(500),
        ResponseTemplate::new(201).set_body_json(json!({ "id": "N-1" })),
    )
    .await;
    let hs = Hubspot::con_reintentos(s.uri(), "tok".into(), rapidos());
    assert!(hs.crear_nota_en_ticket("T-1", "texto", 0).await.is_err());
    assert_eq!(
        n.load(Ordering::SeqCst),
        1,
        "HubSpot pudo crearla: no se repite"
    );
}

#[tokio::test]
async fn busqueda_es_lectura_y_se_reintenta() {
    let s = MockServer::start().await;
    let n = montar(
        &s,
        "POST",
        r"^/crm/v3/objects/tickets/search$",
        1,
        ResponseTemplate::new(504),
        ResponseTemplate::new(200).set_body_json(json!({ "results": [{ "id": "T-1" }] })),
    )
    .await;
    let hs = Hubspot::con_reintentos(s.uri(), "tok".into(), rapidos());
    let r = hs.tickets_del_pipeline("0").await.unwrap();
    assert_eq!(r.len(), 1);
    assert_eq!(n.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn sin_conexion_se_reintenta_y_luego_falla() {
    // puerto cerrado: se reserva uno libre y se suelta
    let puerto = std::net::TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port();
    let hs = Hubspot::con_reintentos(
        format!("http://127.0.0.1:{puerto}"),
        "tok".into(),
        rapidos(),
    );
    let t0 = Instant::now();
    assert!(hs.crear_nota_en_ticket("T-1", "texto", 0).await.is_err());
    // esperas 10 + 20 + 40 ms: hubo tres reintentos
    assert!(
        t0.elapsed() >= Duration::from_millis(70),
        "{:?}",
        t0.elapsed()
    );
}

#[tokio::test]
async fn sin_reintentos_configurados_falla_al_primero() {
    let s = MockServer::start().await;
    let n = montar(
        &s,
        "GET",
        r"^/crm/v3/objects/tickets/T-1$",
        1,
        ResponseTemplate::new(503),
        ticket(),
    )
    .await;
    let r = Reintentos {
        maximo: 0,
        ..rapidos()
    };
    let hs = Hubspot::con_reintentos(s.uri(), "tok".into(), r);
    assert!(hs.get_ticket("T-1").await.is_err());
    assert_eq!(n.load(Ordering::SeqCst), 1);
}
