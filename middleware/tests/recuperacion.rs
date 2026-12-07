//! Tests de «¿Olvidaste tu contraseña?» con Bonita falsa (wiremock) y un enviador de correo en memoria.
//! Usuarios ficticios: ana.uno y bea.dos comparten correo; carla.tres no tiene correo; dora.off está inactiva.

use preventa_middleware::{
    bonita::Bonita,
    cola::Cola,
    config::{ColaConfig, Config, SmtpConfig},
    correo::{Correo, Enviador},
    hubspot::Hubspot,
    limite::Limitador,
    recuperacion::{self, Recuperacion, MSG_CORTA, MSG_ENLACE_INVALIDO},
    store::Store,
    tokens::{self, Tokens},
    AppResult, AppState, Shared,
};
use serde_json::{json, Value};
use std::net::SocketAddr;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use wiremock::matchers::{body_json, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

const CORREO_COMPARTIDO: &str = "compartido@ejemplo.test";
const PORTAL: &str = "http://localhost:8080";

/// Enviador en memoria (sin red).
#[derive(Default)]
struct Buzon {
    enviados: Mutex<Vec<Correo>>,
}

impl Enviador for Buzon {
    fn enviar(&self, c: &Correo) -> AppResult<()> {
        self.enviados.lock().unwrap().push(c.clone());
        Ok(())
    }
}

impl Buzon {
    fn todos(&self) -> Vec<Correo> {
        self.enviados.lock().unwrap().clone()
    }
}

struct Entorno {
    bonita: MockServer,
    buzon: Arc<Buzon>,
    st: Shared,
    rutas: Vec<String>,
}

impl Drop for Entorno {
    fn drop(&mut self) {
        for r in &self.rutas {
            let _ = std::fs::remove_file(r);
        }
    }
}

fn uuid() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQ: AtomicU64 = AtomicU64::new(0);
    format!(
        "{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::SeqCst)
    )
}

fn cfg(bonita_url: String, store_path: String, reset_store_path: String) -> Config {
    Config {
        port: 0,
        bonita_url,
        bonita_user: "ofelia.bot".into(),
        bonita_password: "bpm".into(),
        process_name: "GestionPreventa".into(),
        process_version: "1.0".into(),
        hs_base: "http://127.0.0.1:9".into(),
        hs_token: "tok".into(),
        app_secret: "".into(),
        pipeline: "0".into(),
        store_path,
        reconcile_ms: 86_400_000,
        portal_origenes: vec![PORTAL.into()],
        middleware_url_publica: "https://mw.ejemplo.test".into(),
        bonita_url_publica: "https://bonita.ejemplo.test/bonita".into(),
        bonita_admin_user: "admin.prueba".into(),
        bonita_admin_password: "x".into(),
        reset_minutos: 30,
        reset_store_path,
        confiar_proxy: false,
        smtp: SmtpConfig::default(),
        cola: ColaConfig::default(),
    }
}

fn usuario(id: &str, user_name: &str, nombre: &str, email: &str, activo: bool) -> Value {
    json!({
        "id": id, "userName": user_name, "firstname": nombre, "lastname": "Prueba",
        "enabled": if activo { "true" } else { "false" },
        "professional_data": { "email": email, "id": id }
    })
}

async fn bonita_mock() -> MockServer {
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
                .set_body_json(json!({ "user_id": "-1", "user_name": "admin.prueba" })),
        )
        .mount(&s)
        .await;
    Mock::given(method("GET"))
        .and(path("/API/identity/user"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!([
            usuario("10", "ana.uno", "Ana", CORREO_COMPARTIDO, true),
            usuario("11", "bea.dos", "Bea", CORREO_COMPARTIDO, true),
            usuario("12", "carla.tres", "Carla", "", true),
            usuario("13", "dora.off", "Dora", "dora@ejemplo.test", false),
        ])))
        .mount(&s)
        .await;
    s
}

async fn entorno() -> Entorno {
    let bonita = bonita_mock().await;
    let base = std::env::temp_dir().join(format!("mw-reset-{}", uuid()));
    let store_path = format!("{}.json", base.to_string_lossy());
    let reset_path = format!("{}.resets.json", base.to_string_lossy());
    let c = cfg(bonita.uri(), store_path.clone(), reset_path.clone());
    let buzon = Arc::new(Buzon::default());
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
        cola: Cola::nueva().0,
        recuperacion: Recuperacion {
            admin: Some(Bonita::new(
                c.bonita_url.clone(),
                "admin.prueba".into(),
                "x".into(),
                String::new(),
                String::new(),
            )),
            correo: Some(buzon.clone() as Arc<dyn Enviador>),
            tokens: Tokens::new(c.reset_store_path.clone()),
            limites: Limitador::por_defecto(),
        },
        cfg: c,
    });
    Entorno {
        bonita,
        buzon,
        st,
        rutas: vec![store_path, reset_path],
    }
}

/// Levanta el router de /password/* en un puerto libre (con ConnectInfo, como el binario).
async fn servidor(st: Shared) -> String {
    let app = recuperacion::rutas().with_state(st);
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        axum::serve(
            listener,
            app.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await
        .unwrap();
    });
    format!("http://{addr}")
}

/// Token en claro sacado del enlace del correo.
fn token_de(c: &Correo) -> String {
    let i = c.texto.find("token=").expect("enlace con token") + "token=".len();
    c.texto[i..].split_whitespace().next().unwrap().to_string()
}

async fn esperar_correos(b: &Buzon, n: usize) {
    for _ in 0..100 {
        if b.todos().len() >= n {
            return;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

// ------------------------------------------------------------------------------------------- olvido

#[tokio::test]
async fn olvido_usuario_inexistente_responde_202_y_no_envia() {
    let e = entorno().await;
    let url = servidor(e.st.clone()).await;
    let r = reqwest::Client::new()
        .post(format!("{url}/password/olvido"))
        .json(&json!({ "usuario": "no.existe" }))
        .send()
        .await
        .unwrap();
    assert_eq!(r.status().as_u16(), 202);
    assert_eq!(r.json::<Value>().await.unwrap(), json!({ "ok": true }));
    tokio::time::sleep(Duration::from_millis(300)).await;
    assert!(e.buzon.todos().is_empty());
    assert!(e.st.recuperacion.tokens.snapshot().await.is_empty());
    // también sin correo, inactivo o vacío: misma respuesta y nada enviado
    for u in ["carla.tres", "dora.off", "dora@ejemplo.test", ""] {
        assert_eq!(recuperacion::procesar_olvido(&e.st, u).await, 0, "{u}");
    }
    assert!(e.buzon.todos().is_empty());
}

#[tokio::test]
async fn olvido_por_usuario_guarda_solo_el_hash_con_caducidad() {
    let e = entorno().await;
    assert_eq!(recuperacion::procesar_olvido(&e.st, "ana.uno").await, 1);
    let correos = e.buzon.todos();
    let c = &correos[0];
    assert_eq!(c.para, CORREO_COMPARTIDO);
    assert!(c.asunto.contains("ana.uno"));
    assert!(c
        .texto
        .contains("https://mw.ejemplo.test/password/restablecer?token="));
    let token = token_de(c);
    assert_eq!(token.len(), 43, "32 bytes en base64 url-safe");
    let snap = e.st.recuperacion.tokens.snapshot().await;
    assert_eq!(snap.len(), 1);
    let (h, reg) = snap.iter().next().unwrap();
    assert_eq!(h, &tokens::hash(&token));
    assert_eq!(reg.usuario_id, "10");
    assert!(!reg.usado);
    let ahora = tokens::ahora();
    assert!(reg.expira > ahora + 29 * 60 && reg.expira <= ahora + 30 * 60);
    // en disco no está el token en claro
    let disco = std::fs::read_to_string(&e.st.cfg.reset_store_path).unwrap();
    assert!(!disco.contains(&token));
}

#[tokio::test]
async fn olvido_por_correo_compartido_envia_uno_por_usuario() {
    let e = entorno().await;
    assert_eq!(
        recuperacion::procesar_olvido(&e.st, "COMPARTIDO@ejemplo.test").await,
        2
    );
    let correos = e.buzon.todos();
    let asuntos: Vec<_> = correos.iter().map(|c| c.asunto.clone()).collect();
    assert!(asuntos.iter().any(|a| a.contains("ana.uno")));
    assert!(asuntos.iter().any(|a| a.contains("bea.dos")));
    assert_ne!(token_de(&correos[0]), token_de(&correos[1]));
    assert_eq!(e.st.recuperacion.tokens.snapshot().await.len(), 2);
}

#[tokio::test]
async fn nuevo_enlace_invalida_el_anterior() {
    let e = entorno().await;
    recuperacion::procesar_olvido(&e.st, "ana.uno").await;
    recuperacion::procesar_olvido(&e.st, "ana.uno").await;
    let correos = e.buzon.todos();
    let (viejo, nuevo) = (token_de(&correos[0]), token_de(&correos[1]));
    assert!(e.st.recuperacion.tokens.vigente(&viejo).await.is_none());
    assert!(e.st.recuperacion.tokens.vigente(&nuevo).await.is_some());
}

#[tokio::test]
async fn olvido_sin_configuracion_responde_202_sin_enviar() {
    let bonita = bonita_mock().await;
    let base = std::env::temp_dir()
        .join(format!("mw-reset-{}", uuid()))
        .to_string_lossy()
        .to_string();
    let mut c = cfg(
        bonita.uri(),
        format!("{base}.json"),
        format!("{base}.resets.json"),
    );
    c.bonita_admin_user = String::new();
    let st: Shared = Arc::new(AppState {
        store: Store::new(c.store_path.clone()),
        bonita: Bonita::new(
            c.bonita_url.clone(),
            "u".into(),
            "p".into(),
            "P".into(),
            "1".into(),
        ),
        hubspot: Hubspot::new(c.hs_base.clone(), c.hs_token.clone()),
        cola: Cola::nueva().0,
        recuperacion: Recuperacion::desde_config(&c),
        cfg: c,
    });
    assert!(st.recuperacion.admin.is_none() && st.recuperacion.correo.is_none());
    assert_eq!(recuperacion::procesar_olvido(&st, "ana.uno").await, 0);
    let url = servidor(st.clone()).await;
    let r = reqwest::Client::new()
        .post(format!("{url}/password/olvido"))
        .json(&json!({ "usuario": "ana.uno" }))
        .send()
        .await
        .unwrap();
    assert_eq!(r.status().as_u16(), 202);
}

#[tokio::test]
async fn limite_de_olvido_responde_202_pero_no_envia_el_sexto() {
    let e = entorno().await;
    let url = servidor(e.st.clone()).await;
    let cli = reqwest::Client::new();
    for i in 0..6 {
        let r = cli
            .post(format!("{url}/password/olvido"))
            .json(&json!({ "usuario": "ana.uno" }))
            .send()
            .await
            .unwrap();
        assert_eq!(r.status().as_u16(), 202);
        // en serie: cada envío termina antes del siguiente
        esperar_correos(&e.buzon, (i + 1).min(5)).await;
    }
    tokio::time::sleep(Duration::from_millis(200)).await;
    assert_eq!(e.buzon.todos().len(), 5);
}

// ------------------------------------------------------------------------------------------- CORS

#[tokio::test]
async fn cors_preflight_y_post_solo_para_portal_origen() {
    let e = entorno().await;
    let url = servidor(e.st.clone()).await;
    let cli = reqwest::Client::new();
    let pre = |origen: &'static str| {
        cli.request(reqwest::Method::OPTIONS, format!("{url}/password/olvido"))
            .header("Origin", origen)
            .header("Access-Control-Request-Method", "POST")
            .header("Access-Control-Request-Headers", "content-type")
            .send()
    };
    let ok = pre(PORTAL).await.unwrap();
    assert_eq!(ok.status().as_u16(), 204);
    assert_eq!(ok.headers()["access-control-allow-origin"], PORTAL);
    assert!(ok.headers()["access-control-allow-methods"]
        .to_str()
        .unwrap()
        .contains("POST"));
    assert!(ok.headers()["access-control-allow-headers"]
        .to_str()
        .unwrap()
        .to_lowercase()
        .contains("content-type"));

    let ajeno = pre("http://malo.ejemplo.test").await.unwrap();
    assert!(ajeno.headers().get("access-control-allow-origin").is_none());

    let post = cli
        .post(format!("{url}/password/olvido"))
        .header("Origin", PORTAL)
        .json(&json!({ "usuario": "x" }))
        .send()
        .await
        .unwrap();
    assert_eq!(post.status().as_u16(), 202);
    assert_eq!(post.headers()["access-control-allow-origin"], PORTAL);

    // origen ajeno: 202 igual, sin CORS y sin enviar
    let post_ajeno = cli
        .post(format!("{url}/password/olvido"))
        .header("Origin", "http://malo.ejemplo.test")
        .json(&json!({ "usuario": "ana.uno" }))
        .send()
        .await
        .unwrap();
    assert_eq!(post_ajeno.status().as_u16(), 202);
    assert!(post_ajeno
        .headers()
        .get("access-control-allow-origin")
        .is_none());
    tokio::time::sleep(Duration::from_millis(300)).await;
    assert!(e.buzon.todos().is_empty());
}

// ------------------------------------------------------------------------------------------- restablecer

#[tokio::test]
async fn restablecer_cambia_en_bonita_y_el_enlace_es_de_un_solo_uso() {
    let e = entorno().await;
    Mock::given(method("PUT"))
        .and(path("/API/identity/user/10"))
        .and(body_json(json!({ "password": "NuevaClave-1" })))
        .respond_with(ResponseTemplate::new(200))
        .expect(1)
        .mount(&e.bonita)
        .await;
    recuperacion::procesar_olvido(&e.st, "ana.uno").await;
    let token = token_de(&e.buzon.todos()[0]);
    let url = servidor(e.st.clone()).await;
    let cli = reqwest::Client::new();

    let pagina = cli
        .get(format!("{url}/password/restablecer?token={token}"))
        .send()
        .await
        .unwrap();
    assert_eq!(pagina.status().as_u16(), 200);
    assert!(pagina.headers()["content-security-policy"]
        .to_str()
        .unwrap()
        .contains("default-src 'none'"));
    assert_eq!(pagina.headers()["referrer-policy"], "no-referrer");
    let html = pagina.text().await.unwrap();
    assert!(html.contains("Crea una nueva contraseña"));
    assert!(html.contains("https://bonita.ejemplo.test/bonita/login.jsp"));
    assert!(!html.contains(&token), "el servidor no interpola el token");

    let r = cli
        .post(format!("{url}/password/restablecer"))
        .json(&json!({ "token": token, "contrasena": "NuevaClave-1" }))
        .send()
        .await
        .unwrap();
    assert_eq!(r.status().as_u16(), 200);
    assert_eq!(r.json::<Value>().await.unwrap(), json!({ "ok": true }));

    // segundo uso: rechazado y Bonita no recibe otro PUT (expect(1))
    let r2 = cli
        .post(format!("{url}/password/restablecer"))
        .json(&json!({ "token": token, "contrasena": "OtraClave-22" }))
        .send()
        .await
        .unwrap();
    assert_eq!(r2.status().as_u16(), 400);
    assert_eq!(
        r2.json::<Value>().await.unwrap()["error"],
        MSG_ENLACE_INVALIDO
    );
    let pagina2 = cli
        .get(format!("{url}/password/restablecer?token={token}"))
        .send()
        .await
        .unwrap();
    assert_eq!(pagina2.status().as_u16(), 400);
    assert!(pagina2
        .text()
        .await
        .unwrap()
        .contains("mostrar(token ? 'invalido'"));
}

#[tokio::test]
async fn token_caducado_o_inventado_se_rechaza() {
    let e = entorno().await;
    recuperacion::procesar_olvido(&e.st, "ana.uno").await;
    let token = token_de(&e.buzon.todos()[0]);
    e.st.recuperacion.tokens.caducar_de("10").await;
    let r = recuperacion::restablecer(&e.st, "1.1.1.1", &token, "NuevaClave-1")
        .await
        .unwrap_err();
    assert_eq!((r.status.as_u16(), r.mensaje), (400, MSG_ENLACE_INVALIDO));
    let inventado = tokens::generar().unwrap();
    let r = recuperacion::restablecer(&e.st, "1.1.1.2", &inventado, "NuevaClave-1")
        .await
        .unwrap_err();
    assert_eq!(r.status.as_u16(), 400);
    let r = recuperacion::restablecer(&e.st, "1.1.1.3", "", "NuevaClave-1")
        .await
        .unwrap_err();
    assert_eq!(r.status.as_u16(), 400);
}

#[tokio::test]
async fn contrasena_corta_da_400_y_no_consume_el_enlace() {
    let e = entorno().await;
    recuperacion::procesar_olvido(&e.st, "ana.uno").await;
    let token = token_de(&e.buzon.todos()[0]);
    let r = recuperacion::restablecer(&e.st, "1.1.1.1", &token, "corta12")
        .await
        .unwrap_err();
    assert_eq!((r.status.as_u16(), r.mensaje), (400, MSG_CORTA));
    assert!(e.st.recuperacion.tokens.vigente(&token).await.is_some());
}

#[tokio::test]
async fn fallo_de_bonita_no_consume_el_enlace() {
    let e = entorno().await;
    Mock::given(method("PUT"))
        .and(path("/API/identity/user/10"))
        .respond_with(ResponseTemplate::new(500).set_body_string("error interno"))
        .mount(&e.bonita)
        .await;
    recuperacion::procesar_olvido(&e.st, "ana.uno").await;
    let token = token_de(&e.buzon.todos()[0]);
    let r = recuperacion::restablecer(&e.st, "1.1.1.1", &token, "NuevaClave-1")
        .await
        .unwrap_err();
    assert_eq!(r.status.as_u16(), 502);
    assert!(e.st.recuperacion.tokens.vigente(&token).await.is_some());
}

#[tokio::test]
async fn limite_de_restablecer_da_429() {
    let e = entorno().await;
    let url = servidor(e.st.clone()).await;
    let cli = reqwest::Client::new();
    let inventado = tokens::generar().unwrap();
    for _ in 0..5 {
        let r = cli
            .post(format!("{url}/password/restablecer"))
            .json(&json!({ "token": inventado, "contrasena": "NuevaClave-1" }))
            .send()
            .await
            .unwrap();
        assert_eq!(r.status().as_u16(), 400);
    }
    let r = cli
        .post(format!("{url}/password/restablecer"))
        .json(&json!({ "token": inventado, "contrasena": "NuevaClave-1" }))
        .send()
        .await
        .unwrap();
    assert_eq!(r.status().as_u16(), 429);
    assert!(r.json::<Value>().await.unwrap()["error"]
        .as_str()
        .unwrap()
        .contains("Demasiados intentos"));
}

#[tokio::test]
async fn limite_por_usuario_aunque_cambie_la_ip() {
    let e = entorno().await;
    recuperacion::procesar_olvido(&e.st, "ana.uno").await;
    let token = token_de(&e.buzon.todos()[0]);
    for i in 0..5 {
        let r = recuperacion::restablecer(&e.st, &format!("10.0.0.{i}"), &token, "corta")
            .await
            .unwrap_err();
        assert_eq!(r.status.as_u16(), 400);
    }
    let r = recuperacion::restablecer(&e.st, "10.0.0.99", &token, "NuevaClave-1")
        .await
        .unwrap_err();
    assert_eq!(r.status.as_u16(), 429);
}

// ------------------------------------------------------------------------------------------- en vivo

/// Contra una Bonita real (ignorado por defecto). Solo con un usuario DESECHABLE creado para la prueba:
/// `VIVO_BONITA_URL=http://host.docker.internal:8080/bonita VIVO_ADMIN_USER=install VIVO_ADMIN_PASSWORD=install
/// VIVO_USUARIO=prueba.reset cargo test --test recuperacion vivo -- --ignored`
/// El correo no sale (buzón en memoria); comprueba la búsqueda real de usuarios y el PUT real de la contraseña
/// iniciando sesión después con la contraseña nueva.
#[tokio::test]
#[ignore]
async fn vivo_contra_bonita_local() {
    let var = |k: &str| std::env::var(k).unwrap_or_else(|_| panic!("falta {k}"));
    let (url_b, usuario) = (var("VIVO_BONITA_URL"), var("VIVO_USUARIO"));
    for prohibido in [
        "linda.lozano",
        "viviana.velasquez",
        "ofelia.bot",
        "walter.bates",
    ] {
        assert_ne!(usuario, prohibido, "solo usuarios desechables");
    }
    let base = std::env::temp_dir()
        .join(format!("mw-vivo-{}", uuid()))
        .to_string_lossy()
        .to_string();
    let mut c = cfg(
        url_b.clone(),
        format!("{base}.json"),
        format!("{base}.resets.json"),
    );
    c.bonita_admin_user = var("VIVO_ADMIN_USER");
    c.bonita_admin_password = var("VIVO_ADMIN_PASSWORD");
    let buzon = Arc::new(Buzon::default());
    let st: Shared = Arc::new(AppState {
        store: Store::new(c.store_path.clone()),
        bonita: Bonita::new(
            url_b.clone(),
            "u".into(),
            "p".into(),
            "P".into(),
            "1".into(),
        ),
        hubspot: Hubspot::new(c.hs_base.clone(), c.hs_token.clone()),
        cola: Cola::nueva().0,
        recuperacion: Recuperacion {
            admin: Some(Bonita::new(
                url_b.clone(),
                c.bonita_admin_user.clone(),
                c.bonita_admin_password.clone(),
                String::new(),
                String::new(),
            )),
            correo: Some(buzon.clone() as Arc<dyn Enviador>),
            tokens: Tokens::new(c.reset_store_path.clone()),
            limites: Limitador::por_defecto(),
        },
        cfg: c,
    });
    assert_eq!(recuperacion::procesar_olvido(&st, &usuario).await, 1);
    let token = token_de(&buzon.todos()[0]);
    let nueva = format!("Vivo-{}", &tokens::generar().unwrap()[..12]);
    recuperacion::restablecer(&st, "127.0.0.1", &token, &nueva)
        .await
        .expect("restablecer en vivo");
    let login = reqwest::Client::new()
        .post(format!("{url_b}/loginservice"))
        .form(&[
            ("username", usuario.as_str()),
            ("password", nueva.as_str()),
            ("redirect", "false"),
        ])
        .send()
        .await
        .unwrap();
    assert_eq!(
        login.status().as_u16(),
        204,
        "login con la contraseña nueva"
    );
    assert!(
        recuperacion::restablecer(&st, "127.0.0.1", &token, &nueva)
            .await
            .is_err(),
        "un solo uso"
    );
    let _ = std::fs::remove_file(format!("{base}.resets.json"));
}
