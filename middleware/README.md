# preventa-middleware (Rust)

Puente entre HubSpot y Bonita para la integración de preventa. Servicio **Rust** (axum + tokio + reqwest), **dockerizado**. Reemplaza al middleware Node anterior (queda en el historial de git).

## Qué hace

1. **Entrada** — `POST /webhooks/ticket-created`: webhook de app `ticket.creation` → **encola** el ticket y responde enseguida (`200 {"ok":true,"encolado":true,"ticketId":…}`); un único worker lo procesa después (ver [Cola secuencial](#cola-secuencial-y-tickets-sin-negocio)). **Idempotente** por `ticketId`. **Blindaje de pipeline:** solo abre casos del pipeline de Preventa (`HUBSPOT_PIPELINE`); ignora otros (p. ej. «Comercio»). **Todo ticket necesita un Negocio asociado** para abrir caso.
2. **«¿Olvidaste tu contraseña?»** (Bonita Community no lo trae) — ver la sección [Recuperación de contraseña](#recuperación-de-contraseña).
3. **Tickets sin Negocio** — job periódico (`REINTENTO_SIN_NEGOCIO_MIN`) que revisa los pendientes y, al vencer el plazo, deja una nota en el ticket.
4. **Reconciliación** — barrido periódico (`RECONCILE_MS`) que compara casos activos de Bonita con tickets del pipeline y lo deja en el log; no actúa. `GET /health` → `{ok:true}`.

La entrada es lo **único** que el middleware hace sobre el caso: con la premisa v2 «Bonita-first» (`docs/08-construccion/plan-v2-bonita-first.md`) el caso avanza dentro de Bonita. La consultora valida la solicitud y diseña la propuesta en **formularios de Bonita**, y son los conectores de Bonita los que mueven el ticket de stage y escriben en el Negocio. Por eso no hay en el middleware avance a diseño, webhook de artefactos (`/webhooks/artifacts-loaded`), suscripción `deal.propertyChange` ni detector periódico: se retiraron.

En HubSpot el middleware lee el ticket y sus Negocios asociados, y **solo escribe** la nota de «ticket sin Negocio» al vencer el plazo. El aviso a la consultora de cada tarea nueva (desde la versión 1.5 del proceso) lo envía Bonita con su conector `correo-tarea-asignada`; el único correo del middleware es el de restablecer contraseña.

## Cola secuencial y tickets sin Negocio

**Por qué una cola.** El proceso de Bonita reparte por carga: cuenta en HubSpot los tickets de cada consultora y elige la de menor carga. Si dos casos se instanciaran a la vez, los dos leerían la misma carga antes de que ninguno escribiera el propietario y ambos irían a la misma consultora. Por eso:

1. El webhook no llama ni a HubSpot ni a Bonita: guarda el ticket como encolado y responde en el acto. HubSpot da **5 segundos** para responder un lote de notificaciones y, si no, reintenta hasta 10 veces en 24 horas ([manejo de errores, apartado webhooks](https://developers.hubspot.com/docs/api-reference/legacy/error-handling)).
2. Un **único worker** procesa los tickets de uno en uno, en orden de llegada: idempotencia → pipeline de Preventa → Negocio asociado → instanciar el caso → **esperar a que el caso tenga creada su tarea humana «Validar la solicitud»** (`TAREA_ASIGNACION`): en ese punto el propietario ya está escrito en HubSpot. Solo entonces pasa al siguiente.
3. La espera consulta `GET /API/bpm/humanTask?f=caseId=<id>` cada `SONDEO_ASIGNACION_MS` con la sesión del usuario técnico, con un límite de `ESPERA_ASIGNACION_SEG` (120 por defecto). Si vence, o si el caso tiene un elemento en estado `failed` (`GET /API/bpm/flowNode?f=caseId=<id>&f=state=failed`), deja un **WARN** en el log y la cola sigue: nunca se queda bloqueada.

**Negocio obligatorio.** Antes de instanciar, el worker comprueba en HubSpot que el ticket tiene al menos un Negocio (`GET /crm/v4/objects/tickets/{id}/associations/deals`, [API de asociaciones v4](https://developers.hubspot.com/docs/api-reference/legacy/crm/associations/associate-records/get-associations)). Si no lo tiene, **no se abre el caso** y el ticket queda pendiente, con la fecha en que se vio por primera vez. Cada `REINTENTO_SIN_NEGOCIO_MIN` (15 por defecto) un job revisa los pendientes:
- si ya tiene Negocio, vuelve a la cola y sale de pendientes al abrirse el caso;
- si pasaron `PLAZO_SIN_NEGOCIO_HORAS` (24 por defecto) sin Negocio, crea **una** nota en el ticket con el texto «No se procesó: el ticket no tiene un Negocio asociado. Asocia un Negocio y crea un ticket nuevo.» (`POST /crm/v3/objects/notes` con `hs_note_body`, `hs_timestamp` y la asociación `HUBSPOT_DEFINED` 228 nota→ticket, [API de notas](https://developers.hubspot.com/docs/api-reference/legacy/crm/activities/notes/guide)) y lo marca **descartado**: no se vuelve a revisar.

**Idempotencia.** Un webhook repetido no duplica nada: con caso responde `{"caseId":…,"idempotente":true}`; en cola, `{"encolado":true,"idempotente":true}`; pendiente, `{"pendiente":true,"idempotente":true}`; descartado, `{"descartado":true,"idempotente":true}`.

**Persistencia.** El seguimiento de los tickets sin caso (encolado, sin Negocio, a reintentar, descartado) vive en `<STORE_PATH sin .json>.pendientes.json` (por defecto `data/store.pendientes.json`, mismo volumen), con escritura atómica; `store.json` no cambia de formato. Al arrancar, lo que quedó encolado vuelve a la cola. Si falla HubSpot o Bonita al procesar un ticket, queda «a reintentar» y el job siguiente lo vuelve a encolar.

**Permisos de la app privada de HubSpot.** Además de leer tickets, hace falta leer Negocios (asociaciones ticket→deal) y crear notas. Los nombres exactos de los scopes están **[no verificado]**: compruébalos en la app al configurarla.

## Recuperación de contraseña

Contrato con la página de login de Bonita:

| Petición | Respuesta |
|---|---|
| `POST /password/olvido` `{"usuario": "<usuario o correo>"}` | **siempre** `202 {"ok":true}` (exista o no: sin enumeración de usuarios; el trabajo va en segundo plano). CORS para los orígenes de `PORTAL_ORIGEN` (lista separada por comas), preflight `OPTIONS` incluida. |
| `GET /password/restablecer?token=...` | página autocontenida (diseño de la tarjeta del login, logo embebido) con nueva contraseña + confirmar; enlace inválido o caducado: mensaje y «Volver a iniciar sesión». |
| `POST /password/restablecer` `{"token","contrasena"}` | `200 {"ok":true}`; `400 {"error"}` (enlace inválido/caducado/usado o contraseña de menos de 8 caracteres); `429` demasiados intentos; `503`/`502 {"error"}` si falta el admin o Bonita rechaza el cambio (el enlace no se consume). |

- Coincidencia por `userName` exacto o por correo profesional (sin mayúsculas). Si varios usuarios comparten correo, se envía **un correo por usuario**, nombrándolo. Solo usuarios activos con correo.
- Token de un solo uso: 32 bytes aleatorios del SO, base64 url-safe. En disco (`RESET_STORE_PATH`, por defecto `resets.json` junto a `STORE_PATH`) solo su **hash SHA-256** con la caducidad (`RESET_MINUTOS`, 30 por defecto). Un enlace nuevo invalida los anteriores del mismo usuario.
- Cambio en Bonita con el usuario técnico (`BONITA_ADMIN_USER`/`BONITA_ADMIN_PASSWORD`): `PUT /API/identity/user/{id}` con `{"password": ...}` (verificado contra Bonita 2026.2 local con `install`; `ofelia.bot` recibe 403).
- Límite en memoria: 5 intentos por IP y 5 por usuario cada 15 minutos en ambos POST (en `olvido`, superado responde 202 sin enviar). Detrás del reverse proxy propio, `CONFIAR_PROXY=true` toma la IP de `X-Forwarded-For`.
- Correo por SMTP con **STARTTLS obligatorio** (lettre + rustls), mismas variables que el conector de Bonita: `PREVENTA_SMTP_HOST`, `PREVENTA_SMTP_PUERTO`, `PREVENTA_SMTP_USUARIO`, `PREVENTA_SMTP_CONTRASENA`, `PREVENTA_SMTP_REMITENTE`. HTML (paleta vino del login) + texto.
- Nunca se registran contraseñas, tokens ni la contraseña SMTP; el correo destino va enmascarado (`pa***@dominio`).
- Sin admin o sin SMTP el middleware arranca igual y el webhook funciona; `olvido` responde 202 y deja un aviso en el log.

Prueba en vivo opcional (ignorada por defecto), solo con un usuario **desechable** con correo profesional creado para ello:
`VIVO_BONITA_URL=... VIVO_ADMIN_USER=install VIVO_ADMIN_PASSWORD=... VIVO_USUARIO=prueba.reset cargo test --test recuperacion vivo -- --ignored`.

## Correr

```bash
# con Docker (recomendado; no requiere toolchain Rust en el host)
docker build -t preventa-middleware middleware/
docker compose up          # usa middleware/.env

# o con Cargo (si hay Rust instalado)
cd middleware
cargo run
cargo test                 # tests de integración (wiremock) + unit (firma)
```

**Reintento automático** (decisión de la usuaria del 2026-12-10): cada llamada a HubSpot reintenta sola los fallos temporales (sin conexión, tiempo agotado, 429 con su `Retry-After`, 500/502/503/504) hasta `HUBSPOT_REINTENTOS` veces (3), esperando 1 s, 2 s y 4 s (`HUBSPOT_REINTENTO_ESPERA_MS`, tope 10 s); un 4xx distinto de 429 sale al primer intento. Las lecturas (GET, búsquedas) se repiten siempre; la creación de la nota «sin Negocio» solo si HubSpot seguro no la recibió (sin conexión o 429), para no duplicarla. Cada reintento deja un WARN con la ruta y el motivo (nunca el token). Pruebas: `tests/reintentos.rs`.

Variables de entorno: ver [`.env.example`](.env.example). El caso se instancia en `GestionPreventa` versión `PROCESS_VERSION` (por defecto **1.8**, la del pool vigente; súbela con cada versión nueva del pool). Secretos (`HUBSPOT_PRIVATE_APP_TOKEN`, `HUBSPOT_APP_SECRET`, `BONITA_ADMIN_PASSWORD`, `PREVENTA_SMTP_CONTRASENA`) solo por entorno, nunca en el repo.

## Configurar en HubSpot (Free/Starter — sin costo)

Una sola **suscripción de webhook** de la app → al host del middleware:
- `ticket.creation` → `/webhooks/ticket-created`

Si la app tenía la suscripción `deal.propertyChange` (versión anterior), hay que **quitarla** en HubSpot: el endpoint ya no existe.

## Despliegue

Imagen a GHCR por CI (`.github/workflows/ci.yml`); el middleware va detrás de un reverse proxy TLS; Bonita/PostgreSQL son externos (`BONITA_URL` apunta fuera). Ver el README raíz y `docs/arquitectura-eventos.md`.

## Seguridad

- Blindaje de pipeline (solo Preventa). Firma de webhook `X-HubSpot-Signature-v3` validada con `HUBSPOT_APP_SECRET`.
- Pruebas de escritura solo contra tickets de prueba desechables; nunca tickets reales sin autorización.
