# preventa-contexto-api-extension

REST API extension de Bonita (Groovy) que lee de HubSpot, **del lado servidor**, todo lo que un formulario de
preventa necesita precargar: el ticket, su primer Negocio, la empresa, los contactos y el owner. El navegador nunca
ve el token.

## Endpoint

`GET /bonita/API/extension/preventa/contexto?ticketId=<id del ticket de HubSpot>`

Permiso: `preventa_contexto_lectura` (page.properties).

| Código | Cuándo | Cuerpo |
|---|---|---|
| 200 | ticket leído | `{ticket, deal, company, contacts, owner}` |
| 400 | falta `ticketId`, viene repetido o no es `[A-Za-z0-9-]{1,40}`, o llegan otros parámetros | `{motivo: "ticketId-requerido"}` |
| 404 | HubSpot no tiene ese ticket | `{motivo: "ticket-no-encontrado"}` |
| 500 | falta `HUBSPOT_PRIVATE_APP_TOKEN` en el servidor (o error inesperado) | `{motivo: "configuracion-incompleta"}` / `{motivo: "error-de-lectura"}` |
| 502 | HubSpot responde con otro código no 2xx, o no responde | `{motivo: "hubspot-no-disponible", estadoHubspot?}`; nunca el cuerpo de HubSpot ni el token |

## Respuesta 200

```json
{
  "ticket":   {"id": "...", "properties": {...},
               "estado": {"id": "<stage>", "etiqueta": "<nombre del stage>" | null} | null,
               "comercialCreadorNombre": "Nombre Apellido" | null,
               "etiquetas": {"<propiedad>": "<etiqueta en HubSpot>"}, "legibles": {"<propiedad>": "<valor legible>"}},
  "deal":     {"id": "...", "properties": {...}, "etiquetas": {...}, "legibles": {...}} | null,
  "company":  {"id": "...", "properties": {...}, "etiquetas": {...}, "legibles": {...}} | null,
  "contacts": [{"id": "...", "properties": {...}, "etiquetas": {...}, "legibles": {...}}],
  "owner":    {"id", "email", "firstName", "lastName", "userId"} | null
}
```

Cargas parciales: sin Negocio → `deal: null`; sin empresa → `company: null`; sin contactos → `[]`; owner vacío,
inexistente o bot (88449388, Trynion: no es consultor) → `owner: null`. La empresa y los contactos salen del Negocio si
lo hay; si no, de las asociaciones directas del ticket. Con varias asociaciones se toma la primaria (etiqueta no
`unlabeled`) y, si no, la primera.

Desde la versión 1.6 el ticket trae además `estado` (el stage y su etiqueta, leída de
`/crm/v3/pipelines/tickets/{hs_pipeline}`) y `comercialCreadorNombre` (nombre del owner cuyo id está en
`comercial_creador`, por `/crm/v3/owners/{id}`). Son de apoyo: si HubSpot no los da o falla al leerlos, salen como
`etiqueta: null` / `null` y el contexto se responde igual (sin 502).

Desde la versión 1.6.1 cada objeto trae `etiquetas` y `legibles` (`NombresLegibles.groovy`), solo de las propiedades con
valor: la etiqueta real de la propiedad (`/crm/v3/properties/{tipo}`) y el valor legible cuando difiere del crudo: el
nombre del owner (`hubspot_owner_id`, `comercial_creador` y las de `referencedObjectType: OWNER`, por
`/crm/v3/owners/{id}`, para cualquier owner), el nombre del pipeline y de la etapa (tickets: `/crm/v3/pipelines/tickets/{id}`;
Negocios: `/crm/v3/pipelines/deals/{id}`) y la etiqueta de la opción en las propiedades de lista. Lo que no se resuelve
(404, error, opción que no está en el esquema) **no aparece**: el formulario muestra entonces el valor crudo, nunca uno
inventado. Cada owner, pipeline y esquema se lee una vez por petición.

## `POST preventa/enValidacion` (versión 1.6)

`POST /bonita/API/extension/preventa/enValidacion` con cuerpo `{"ticketId": "<id>"}`. Permiso:
`preventa_en_validacion`. Lo llama `frm10ValidarSolicitud` cuando la consultora pulsa «Iniciar validación» (abrir la tarea no lo llama): el
ticket pasa de «Solicitud recibida» (`stage.recibido`) a «En validación» (`stage.enValidacion`) — decisión de la
usuaria del 2026-11-27, ajustada el 2026-11-30.

| Código | Cuándo | Cuerpo |
|---|---|---|
| 200 | stage leído; cambiado solo si era `stage.recibido` | `{stage: "<stage resultante>", cambiado: true\|false}` |
| 400 | cuerpo sin `ticketId` válido (`[A-Za-z0-9-]{1,40}`) | `{motivo: "ticketId-requerido"}` |
| 403 | la persona de la sesión no tiene pendiente (asignada o por tomar) la tarea `tarea.validacion` de un caso cuyo objeto `caso.variable` lleva ese `ticketId`; también si el motor falla al comprobarlo (fallo cerrado) | `{motivo: "sin-tarea-de-validacion"}` |
| 404 | HubSpot no tiene ese ticket | `{motivo: "ticket-no-encontrado"}` |
| 500 | falta el token en el servidor, o error inesperado | `{motivo: ...}` |
| 502 | HubSpot falla al leer o al hacer el PATCH | `{motivo: "hubspot-no-disponible", estadoHubspot?}` |

Idempotente: en cualquier stage distinto de «Solicitud recibida» (ya en validación, en diseño, en espera del lead,
entregado, cerrado) no toca nada. El PATCH envía solo `hs_pipeline_stage`.

## `GET preventa/resumen` (versión 1.7, portal de tareas)

`GET /bonita/API/extension/preventa/resumen?ticketIds=<id>,<id>,…` (1 a 50 ids alfanuméricos). Permiso:
`preventa_contexto_lectura` (el mismo que `preventa/contexto`; solo lectura). Responde
`{"tickets": {"<id>": {id, asunto, prioridad, fechaVencimiento, cliente, clienteOrigen} | null}}`:

- `asunto` = `subject`; `prioridad` = `hs_ticket_priority` tal cual (HIGH, MEDIUM, LOW…; el portal lo traduce);
  `fechaVencimiento` = la propiedad propia `fecha_de_vencimiento` tal cual (o `null` si está vacía).
- `cliente`: el nombre de la empresa asociada (la del Negocio y, sin ella, la del ticket), si no el nombre del Negocio,
  si no el asunto; `clienteOrigen` dice cuál (`empresa`, `negocio`, `ticket` o `null`).
- Un ticket inexistente sale `null`; cualquier otro fallo de HubSpot, 502 para toda la petición; petición inválida, 400.
- Hasta 3 lecturas por ticket (ticket con asociaciones, Negocio, empresa; una empresa repetida se lee una vez).
  Lógica en `ResumenDeTickets.groovy`, pruebas en `ResumenDeTicketsSpec.groovy` (datos anónimos).

## Configuración

- `HUBSPOT_PRIVATE_APP_TOKEN` (variable de entorno del servidor Bonita): obligatoria. Nunca en el repo ni en la respuesta.
- Raíz de HubSpot: `hubspot.urlBase` en `configuration.properties` (por defecto `https://api.hubapi.com`); la variable
  de entorno `HUBSPOT_BASE_URL`, si existe, gana. Para el journey se apunta al mock del arnés, que sirve bajo
  `/hubspot` (p. ej. `http://localhost:<puerto>/hubspot`).
- `hubspot.timeoutMs` (10000), `owners.excluidos` (`88449388`), `contactos.maximo` (20).
- Versión 1.6: `stage.recibido` (1), `stage.enValidacion` (2), `tarea.validacion` («Validar la solicitud»),
  `caso.variable` (`preventa`). Los stages tienen los mismos valores que `param_stageRecibido` y
  `param_stageEnValidacion` del proceso.

## Versión de la API de HubSpot

Se usa **`/crm/v3/...`** (objetos con `?associations=` y `/crm/v3/owners/{id}`), la misma convención que los conectores
del proyecto (`/crm/v3` y `/crm/v4` para asociaciones), que ya funcionaron en vivo. El 2026-11-24 se comprobó con GETs
de solo lectura que `/crm/v3/objects/tickets`, `/crm/v3/owners` y la ruta por fecha `/crm/objects/2026-09/tickets`
responden 200, sin cabeceras `Deprecation` ni `Sunset` en v3. La ruta base es configurable, pero las rutas `/crm/v3/...`
están en el código (`ContextoPreventa`): migrar a la versión por fecha es cambiar esas rutas. **[no verificado]**: el
calendario oficial de HubSpot de soporte/retirada de v3 frente a la versión por fecha (no se consultó la documentación
oficial en esta sesión).

## Propiedades pedidas (`Propiedades.groovy`) y por qué

Sin `properties=` HubSpot devuelve solo unas pocas por defecto; con todas (247 en tickets, 429 en deals, 251 en
companies, 439 en contacts en este portal) la respuesta se llena de propiedades internas. Se eligieron, a partir del
esquema real (`GET /crm/v3/properties/{objeto}`, 2026-11-24):

- **Ticket**: estándar (asunto, contenido, pipeline y etapa, prioridad, categoría, owner, origen, fechas) + todas las
  personalizadas de preventa (alcance, complejidad, entregable, línea de negocio, MEDPICC, SLA, tipo de requerimiento,
  etc.), salvo `aux_paso_por_validacion` (auxiliar del flujo).
- **Deal**: estándar (nombre, importe y moneda, etapa, pipeline, tipo, descripción, fechas, owner, prioridad, siguiente
  paso) + personalizadas de preventa (viabilidad, estimación de costos, dolor principal, documentación, URLs de
  propuesta/cotizador/repositorio, preventa asignado, sector, soluciones ofrecidas...). Fuera las `migrated_*`.
- **Company**: identificación, sector, contacto, ubicación, tamaño, ingresos, ciclo de vida, owner + las 4
  personalizadas de madurez/objetivo en automatización.
- **Contact**: nombre, correo, teléfonos, cargo, empresa, ubicación, ciclo de vida, estado del lead, owner + área,
  temperatura del lead y reto operativo. Fuera `migrated_*`, `zoom_*`, opt-ins de marketing y cumpleaños (dato
  personal sin uso en preventa).

## Scopes de HubSpot

`tickets`, `crm.objects.deals.read`, `crm.objects.companies.read`, `crm.objects.contacts.read`,
`crm.objects.owners.read`. El scope `tickets` cubre también la lectura del pipeline de tickets y el PATCH del stage
(versión 1.6). Desde la 1.6.1 se lee también el esquema de propiedades (`/crm/v3/properties/{tipo}`) para las
etiquetas y las opciones: con el token actual responde 200 (comprobado el 2026-11-26 en Negocios); si un portal no lo
permite, el contexto sale igual, sin etiquetas ni opciones legibles (los nombres de owner y de pipeline no dependen de
él).

## Despliegue (pendiente)

El zip debe viajar en el application archive y el permiso fusionarse en el perfil User, como `consultas-api-extension`
(fuera del alcance de este módulo; ver informe).
