# preventa-middleware (Rust)

Puente entre HubSpot y Bonita para la integración de preventa. Servicio **Rust** (axum + tokio + reqwest), **dockerizado**. Reemplaza al middleware Node anterior (queda en el historial de git).

## Qué hace

1. **Entrada** — `POST /webhooks/ticket-created`: webhook de app `ticket.creation` → instancia el caso en Bonita (`POST /API/bpm/process/{id}/instantiation`). **Idempotente** por `ticketId` (store en `data/store.json`). **Blindaje de pipeline:** solo actúa sobre el pipeline de Preventa (`HUBSPOT_PIPELINE`); ignora otros (p. ej. «Comercio»).
2. **«¿Olvidaste tu contraseña?»** (Bonita Community no lo trae) — ver la sección [Recuperación de contraseña](#recuperación-de-contraseña).
3. **Reconciliación** — barrido periódico (`RECONCILE_MS`) que compara casos activos de Bonita con tickets del pipeline y lo deja en el log; no actúa. `GET /health` → `{ok:true}`.

La entrada es lo **único** que el middleware hace sobre el caso: con la premisa v2 «Bonita-first» (`docs/08-construccion/plan-v2-bonita-first.md`) el caso avanza dentro de Bonita. La consultora valida la solicitud y diseña la propuesta en **formularios de Bonita**, y son los conectores de Bonita los que mueven el ticket de stage y escriben en el Negocio. Por eso no hay en el middleware avance a diseño, webhook de artefactos (`/webhooks/artifacts-loaded`), suscripción `deal.propertyChange` ni detector periódico: se retiraron.

El middleware **no escribe** en HubSpot: solo lee el ticket (blindaje de pipeline y reconciliación). El aviso a la consultora de cada tarea nueva (desde la versión 1.5 del proceso) lo envía Bonita con su conector `correo-tarea-asignada`; el único correo del middleware es el de restablecer contraseña.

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

Variables de entorno: ver [`.env.example`](.env.example). El caso se instancia en `GestionPreventa` versión `PROCESS_VERSION` (por defecto **1.7**, la del pool vigente; súbela con cada versión nueva del pool). Secretos (`HUBSPOT_PRIVATE_APP_TOKEN`, `HUBSPOT_APP_SECRET`, `BONITA_ADMIN_PASSWORD`, `PREVENTA_SMTP_CONTRASENA`) solo por entorno, nunca en el repo.

## Configurar en HubSpot (Free/Starter — sin costo)

Una sola **suscripción de webhook** de la app → al host del middleware:
- `ticket.creation` → `/webhooks/ticket-created`

Si la app tenía la suscripción `deal.propertyChange` (versión anterior), hay que **quitarla** en HubSpot: el endpoint ya no existe.

## Despliegue

Imagen a GHCR por CI (`.github/workflows/ci.yml`); el middleware va detrás de un reverse proxy TLS; Bonita/PostgreSQL son externos (`BONITA_URL` apunta fuera). Ver el README raíz y `docs/arquitectura-eventos.md`.

## Seguridad

- Blindaje de pipeline (solo Preventa). Firma de webhook `X-HubSpot-Signature-v3` validada con `HUBSPOT_APP_SECRET`.
- Pruebas de escritura solo contra tickets de prueba desechables; nunca tickets reales sin autorización.
