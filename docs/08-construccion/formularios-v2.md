# Formularios v2 (Bonita-first) — diseño, componentes y pruebas

Premisa (`plan-v2-bonita-first.md`): el equipo de Preventa trabaja 100 % en Bonita; HubSpot solo se alimenta desde
Bonita. Los formularios muestran toda la información de HubSpot (solo lectura) y capturan lo editable de cada etapa.

## Pantallas

| Pantalla | Contrato | Editable | Solo lectura |
|---|---|---|---|
| `frm10ValidarSolicitud` | `ctr_10_validarSolicitud` | resultado (viable / bloqueado / no viable, con lo que pasa en cada caso), concepto de viabilidad (solo con viable: «Aprobado (Viable)» o «Aprobado con Condiciones»; con bloqueado / no viable lo fija el proceso y se muestra de solo lectura), nota (con barra de formato), supuestos (se titulan «Condiciones» y son obligatorios con «Aprobado con Condiciones») | encabezado del ticket + paneles Ticket, Negocio, Empresa, Contactos, Comercial |
| `frm20DisenarPropuesta` | `ctr_20_disenarPropuesta` | valoración de operaciones, URL de la presentación y enlace al repositorio (URL http/https validada, contador «N de 3 enlaces»), nota opcional, adjuntos múltiples (arrastrar-y-soltar o «elija archivos», lista con quitar) | cabecera propia (migas, asunto, etapa y 4 tarjetas: ticket, prioridad, consultora, estado), resultado de la validación previa + «Información del caso» (`InformacionDelCaso`) |
| `frm30RegistrarCierre` (1.7) | `ctr_30_registrarCierre` | «Link de video» y «Link de documentación» (al menos uno; cada uno, URL http/https sin espacios; contador «N de 2 enlaces»; valores iniciales desde el Negocio, `documentacion_adicional` y `documentacion_tecnica`) | el mismo cuerpo que frm20: cabecera del caso (fase «Cierre»), «Propuesta entregada» (los tres artefactos del caso, enlaces que abren aparte) + «Información del caso»; si el ticket ya está «Closed», aviso «El ticket ya está cerrado en HubSpot; puedes registrar los enlaces igual» y deja enviar |
| `frmOverview` | — | — | línea de tiempo del caso (creación, asignación, validación, diseño y, desde la 1.7, entrega a ventas y registro del cierre con sus enlaces) + paneles |

Estados en todas: carga (esqueleto animado), error de lectura (no deja enviar), enviando (spinner), éxito (aviso
flotante con el foco, desde 1.5.1), error del motor, **sin tarea** (abierta sin `id`) y **tarea ya completada** (desde
1.5.1, ver abajo).

## Diseño (tema Trycore)

- Azul marino `#000C4C` (encabezado, títulos, botón primario) y turquesa `#00CCC0` (acentos, selección, focus, línea de
  tiempo). El turquesa nunca es texto sobre blanco; para texto se usa `#006B65` (AA).
- Fondo `#F4F6F9` (1.6.1, diseño definitivo; antes `#F4F6FB`), tarjetas blancas con sombra suave y radio 14 px, Inter (con caída
  a la fuente del sistema) en frmOverview; frm10 y frm20 siguen el diseño definitivo (ver «Diseño definitivo de las pantallas»).
- Logo `frontend/src/lib/preventa/trycore-logo.png` (copia de `docs/08-construccion/marca/`).
- Dos columnas desde 64 rem; una columna en móvil. Focus visible con anillo marino + halo turquesa.
- Barra superior de la aplicación (layout de Bonita `custompage_layoutBonita`): tema propio `custompage_temaTrycore`,
  declarado en `docs/07-bonita/matriz-formularios.md` › Aplicación › «Layout / tema» y generado por el arnés
  (`theme` del descriptor y entrada `tipo: tema` del manifiesto). Fuente: `frontend/src/forms/temaTrycore/tema.css`
  (solo cabecera y menú del layout; no toca `body` ni las variables de los formularios) y `images/logo.png` (desde
  1.6.1 el logo Trycore original, que va en una caja blanca; el layout lo lee de `../theme/images/logo.png`).
  Cómo queda desde 1.6.1: ver «Barra superior del portal (1.6.1)» más abajo.

## Componentes (`frontend/src/lib/preventa/`)

- `tema.css`: tokens y clases `tc-*`; se importa en el `main.ts` de cada pantalla, después de los tokens del arnés.
- `contexto.ts`: tipos de `preventa/contexto`, `cargarContexto(ticketId)` (`GET ../API/extension/preventa/contexto`),
  `leerPreventa` (objeto `Preventa` por la extensión de lecturas del caso, nunca por la API del BDM), `precargar`, `esUrl`.
- `contexto.ts` (1.5.1): `comprobarEntrada` (antes de leer HubSpot: sin `id` → `SinTarea`; `humanTask` 404 o estado
  terminado → `TareaCompletada`) y `URL_LISTA_DE_TAREAS` (`/bonita/apps/userAppBonita/task-list/`).
- `Encabezado.svelte`, `PanelesContexto.svelte` (secciones `<details>` plegables), `NotaRica.svelte`.
- `AcuseFlotante.svelte` (1.5.1): aviso flotante de envío correcto (`role="status"`, toma el foco, enlace a la lista de
  tareas, se cierra con ✕). `EstadoDeEntrada.svelte` (1.5.1): pantalla de «sin tarea» y «tarea ya completada».
- `ejemplo.ts` (datos simulados) y `demo.ts` (`?demo=1`, solo en `vite` dev).

Lo generado por el arnés (`src/forms/*/generado/`, `forms.manifest.json`) no se editó.

## Cómo correr

```bash
cd frontend
npm install
FORM_ID=frm10ValidarSolicitud npx vite        # abre http://localhost:5173/?demo=1
npx vitest run src/forms/frm10ValidarSolicitud src/forms/frm20DisenarPropuesta src/forms/frm30RegistrarCierre src/forms/frmOverview
npm run build:all                              # ZIPs en dist-zips/ (usar npm run: en Windows el script directo no encuentra npm)
node scripts/capturas.mjs                      # PNG en capturas-formularios/ (ignorado por git)
PYTHONUTF8=1 PYTHONPATH=../tools/arnes python -m custodios.check_formularios ..
```

## Pruebas (2026-11-24)

- Vitest + axe (WCAG 2.1 A/AA, sin la regla de contraste que jsdom no calcula): 16/16 verdes en 3 ficheros.
- `svelte-check`: 0 errores. `npm run build:all`: 3 recursos en `dist-zips/`. `check_formularios`: verde.

## Capturas (datos simulados)

`node scripts/capturas.mjs` las genera en `capturas-formularios/` (raíz del repo, ignorada por git): `<pantalla>-escritorio.png`,
`<pantalla>-movil.png` y, para las dos tareas, `<pantalla>-errores.png`. Las capturas no se suben al repositorio.

## Correcciones 1.5.1 (demo en local, 2026-11-27)

Salieron al recorrer el proceso en local con HubSpot real y una consultora real abriendo el correo.

| Defecto observado | Causa medida | Corrección | Prueba |
|---|---|---|---|
| Tras enviar no sale ningún aviso, y al rato «Sin los datos del caso no se puede enviar» | El layout de la aplicación viva (`layout-bonita`, `layout.js`) responde al mensaje `Submit task / success` con `window.location.reload()`: borraba el acuse y reabría la tarea ya terminada | `avisarAlContenedor` (`marco.ts`) no envía el `success` cuando el contenedor directo es `/bonita/apps/…` (`contenedorEsLayoutDeAplicacion`, `config.ts`); la bandeja propia sigue recibiéndolo. Aviso flotante `AcuseFlotante` con el foco | `marco.test.ts` (3 casos), `pantalla.test.ts` de las dos tareas |
| «No se pudo enviar», 401 | El navegador guardaba una cookie `X-Bonita-API-Token` vieja (otra sesión, ruta más específica) y la pantalla tomaba la primera | Con dos o más cookies del token se pide el de la sesión (`/system/session/unusedId`); ante un 401 en una escritura, token fresco y **un** reintento (`cliente.ts`, `archivos.ts`) | `token.test.ts` (4 casos) |
| La dirección general de la aplicación abre el formulario vacío con «No se pudo cargar la información de HubSpot» | La página de inicio de la aplicación es `frm10ValidarSolicitud` y sin `id` no hay tarea | `EstadoDeEntrada` «Abre la tarea desde el correo o desde tu lista de tareas» con enlace a la lista de tareas | `entrada.test.ts`, `pantalla.test.ts` |
| Al reabrir una tarea enviada: «Sin los datos del caso no se puede enviar» | `humanTask/{id}` responde 404 con la tarea archivada | `EstadoDeEntrada` «Esta tarea ya se completó», sin formulario | `entrada.test.ts`, `pantalla.test.ts` |
| El segundo correo («Diseñar la propuesta») es igual al primero | Un solo párrafo para toda tarea | `PlantillaCorreoTarea.segunTarea`: párrafo y fila «Estado» por tarea («Solicitud recibida» desde 1.6 / «Asignado / En diseño»), también en el texto plano | `PlantillaCorreoTareaSpec` (2 casos) |
| Primera apertura tras arrancar Bonita: «Sin respuesta de la API de Bonita en /extension/consultas/caso» | En el arranque en frío las extensiones REST tardan en cargarse y la lectura agota su tiempo máximo | `precargar` reintenta **una vez**, tras 1,5 s, una lectura de carga (`consultas/caso`, `preventa/contexto`) que falló sin respuesta o con 5xx; un 4xx no se reintenta (`conReintento`, `lib/preventa/contexto.ts`) | `entrada.test.ts` (4 casos) |
| En esa misma carga, «no se pudo aplicar la semilla de «GestionPreventa» versión 1.5; se reintentará» | Las 7 lecturas paralelas de `marca_*` llamaban a la vez a `ServicioDeSemillas.asegurar()`, que no estaba serializado: las 8 aplicaban la semilla en paralelo y chocaban | Cerrojo con doble comprobación en `asegurar()` y en el `aplicar` de la superadministración (`parametros-core`) | `ServicioDeSemillasCasos` › «concurrencia» (8 hilos a la vez: una sola aplicación, una sola conexión) |

**Propuesta, sin hacer** (toca `docs/07-bonita/matriz-formularios.md`, fuente aprobada): que la página de inicio de la
aplicación `hubspotBonita` sea una bandeja de tareas de la consultora y no `frm10ValidarSolicitud`.

## Rediseño de «Diseñar la propuesta» (1.5.1)

> Sustituido por «Diseño definitivo de las pantallas (1.6.1)»: se conserva como historia del cambio.

Diseño de la usuaria (capturas fuera del repositorio). Solo cambia la presentación de `frm20DisenarPropuesta`; el
contrato y sus entradas son los mismos.

- **Tipografía y color**: Poppins (con caída a Inter y la del sistema), marino `#0C1652`, turquesa `#00CCC0` (para
  texto sobre blanco, `#00756E`, AA), fondo `#F4F6F9`, tarjetas blancas de radio 6 px. Variables `--d-*`
  locales a la pantalla: `frm10` y el resto no cambian.
- **Cabecera**: migas «Preventa / Diseñar la propuesta», asunto del ticket como título y la etapa «Diseño de la
  propuesta»; cuatro tarjetas: ticket (`#id`), prioridad con punto de color (urgente y alta en rojo, media en ámbar,
  baja en gris), consultora y estado «Validada».
- **Columna izquierda**: «Resultado de la validación» (sello «✓ Viable»; concepto, nota y supuestos, que se titulan
  «Condiciones» con «Aprobado con Condiciones») e «Información del caso» (`lib/preventa/InformacionDelCaso.svelte`):
  secciones plegables con icono (Ticket y Negocio abiertas; Empresa, Contactos y Comercial cerradas), rejilla de dos
  columnas con las propiedades estándar de HubSpot en español (`ETIQUETAS_HUBSPOT`, `valorDe`), enlaces cortos que
  abren en otra pestaña y, en el Negocio, la banda marino con el nombre y el monto.
- **Columna derecha**: «Artefactos de la propuesta» con el contador «N de 3 enlaces» válidos, los tres enlaces con
  icono, la nota «· Opcional» (`NotaRica` admite ahora `placeholder` y `opcional`), los adjuntos (zona punteada,
  «elija archivos» y arrastrar-y-soltar) y el pie gris con «Enviar propuesta».
- Una columna por debajo de 52 rem; las tarjetas de resumen pasan a 2 y luego a 1.
- Las iniciales de la barra superior se resolvieron en 1.6.1 (ver «Barra superior del portal (1.6.1)»).

## Estado real del ticket y «En validación» al abrir (frontend 1.6)

Contrato con el backend (rama `feature/v1.6-estados`, encima de esta; implementado en la REST API extension
`preventaContexto`, clases `ContextoPreventa` y `PasoAEnValidacion`, con sus pruebas Spock): `GET preventa/contexto` añade
`ticket.estado` = `{id, etiqueta}` (el nombre real del stage en HubSpot) y `ticket.comercialCreadorNombre`; el nuevo
`POST preventa/enValidacion` con `{ticketId}` responde `{stage, cambiado}` (403 si la sesión no tiene la tarea).

- **ESTADO** (frm10 en el encabezado, frm20 en su tarjeta) muestra `ticket.estado.etiqueta`; si no llega, el texto de
  antes (frm10: el estado del caso o la etapa; frm20: «Validada») (`estadoMostrado`).
- **Comercial creador** muestra `comercialCreadorNombre`; si es `null`, el id del owner como hasta ahora
  (`ticketParaMostrar`, en `PanelesContexto` y en `InformacionDelCaso`).
- **frm10, «Iniciar validación»** (ajuste de la usuaria del 2026-11-30): abrir la tarea no toca HubSpot. Con el
  ticket en «Solicitud recibida» (`1`) la tarjeta de validación muestra el aviso «Aún no has iniciado la validación»
  con el botón «Iniciar validación», y los campos y «Enviar validación» quedan desactivados (`<fieldset disabled>`).
  Al pulsarlo se llama una sola vez a `POST enValidacion` (`marcarEnValidacion`: token CSRF y recuperación de un token
  viejo como toda escritura), se refresca ESTADO con la respuesta, se habilitan los campos y queda la marca «Validación
  iniciada hoy a las HH:MM». Con el ticket en otro stage (ya iniciada, o de vuelta tras «bloqueado») no hay botón. Si
  la llamada falla, se avisa, se deja trabajar y se reintenta justo antes de enviar. Con la tarea ya completada o sin
  tarea no se llama.
- **Correo**: en «Validar la solicitud» la fila Estado dice «Solicitud recibida» (el ticket ya no pasa a «En
  validación» al asignarse); en «Diseñar la propuesta», «Asignado / En diseño».
- Pruebas del frontend (con dobles del endpoint): `pantalla.test.ts` de frm10 (6 casos) y frm20 (1),
  `PlantillaCorreoTareaSpec`.

## Ajustes de la prueba en vivo de la 1.6

- **frm20 sin cabecera dentro de la aplicación**: `tokens.css` (arnés) oculta `[data-en-marco] header.cabecera` para que una
  pantalla embebida en una bandeja no repita su cabecera; la del rediseño se llamaba justo `header.cabecera`. Ahora es
  `header.encabezado-diseno` (no se tocó el arnés): se ven las migas, el asunto y la etapa también en `/bonita/apps/…`.
- **frm10 tras enviar**: ESTADO pasa al stage al que el proceso lleva el ticket según el resultado (viable → «Asignado / En
  diseño», bloqueado → «En espera información del lead», no viable → «Cerrado»), en vez de quedarse en «En validación».
- **Valores traducidos en «Información del caso»** (también en `PanelesContexto` de frm10): «Etapa del ticket» con el
  nombre del stage (`ticket.estado.etiqueta` si es el mismo id; si no, `ETAPAS_TICKET`), prioridades (HIGH → Alta,
  low → Baja) y tipo de negocio (newbusiness → Negocio nuevo).

## Diseño definitivo de las pantallas (1.6.1)

Fuente: los tres HTML de la usuaria «Gestion de Preventa - Validacion / Diseno de propuesta / Tarea completada», hechos
con el Trycore Design System (no se copian al repositorio: llevan datos de negocio). Se replicaron con los datos reales
del caso y de HubSpot y con el contrato de siempre; la lógica (token y 401, `enValidacion`, estado real, comercial
creador, reintento, sin tarea, tarea completada, traducciones) no cambia.

- **Hoja `lib/preventa/disenio.css`** (solo frm10 y frm20): tokens del sistema de diseño (navy `#1D2751`, teal
  `#00A19A` y `#007F7A` para texto, grises `#E5E7EB`/`#D1D5DB`, fondo `#F4F6F9`), página a 1240 px, tarjetas, campos,
  botón navy (Poppins 500 14 px, 9 x 16 px, medido en el render del diseño) y pie gris.
- **Fuentes empaquetadas, sin CDN**: Poppins 400–700 y Karla (variable), subconjunto latino, en
  `lib/preventa/fuentes/` (formularios, Vite las copia al paquete) y en `forms/temaTrycore/images/fuentes/` (tema del
  portal), con sus licencias SIL OFL 1.1.
- **Componentes**: `CabeceraCaso` (migas, asunto, píldora de etapa y las cuatro tarjetas con el color de prioridad y de
  estado), `InformacionDelCaso` (secciones plegables con icono; enlaces cortos «dominio + ruta…»), `NotaRica` (barra de
  iconos Lucide, separador, placeholder, «N / 4000»), `EstadoDeEntrada` (la tarjeta «Tarea completada» con los anillos;
  también el acuse tras enviar y la pantalla sin tarea) y `AcuseFlotante` (aviso navy abajo a la derecha).
- **Tras enviar**: el aviso flotante con el texto del diseño («Solicitud validada · pasa a Diseño de la propuesta»,
  «Ticket en espera de información del lead», «Ticket cerrado por viabilidad», «Propuesta enviada al comercial») y la
  tarjeta «Tarea completada» con lo que pasó y el estado nuevo del ticket.
- **Verificación visual** (MCP de navegador, diseño servido en local contra la pantalla con datos de prueba, 1280 px y
  390 px): mismas medidas por componente (columnas 507/665 px, tarjetas de resumen 289 x 74, opciones 616 x 72, editor
  130 px, cabecera del formulario 82 px, pie 66 px, botón 154 x 34, campo de enlace 42 px, zona de adjuntos 128 px,
  tarjeta de cierre 520 px).

**Ajustes tras revisarlo en Bonita real** (layout 11.1.0, `/bonita/apps/hubspotBonita/`):

- Dentro de la aplicación la página enlaza también el tema del portal (Bootstrap 3) después de sus estilos: su
  `body { background-color: #fff }` dejaba el fondo blanco y `label { font-weight: 700 }` ponía en seminegrita las
  descripciones de las opciones. `disenio.css` les gana por especificidad (`html body`, `.ds-pagina label`), sin
  `!important`, y las etiquetas siguen en 600 (`.ds-pagina .ds-etiqueta`).
- `tokens.css` (arnés) recorta el relleno superior de `main` dentro de un marco; el diseño pide 28 px
  (`html .ds-pagina.ds-pagina`).
- Barra: el contenedor del layout es una columna de Bootstrap flotada, así que el margen automático no la centraba
  (logo pegado al borde). Ahora `float: none`, 1240 px y 24 px de relleno; la columna del logo se ajusta al logo y el
  nombre queda a 10 px del círculo. Medido en vivo a 1280 px: logo a 45 px (diseño 44), título a 201 px (diseño 201).
  Con la barra de desplazamiento del marco, el contenido del formulario queda unos 5 px a la izquierda de la barra.
- Bloque de usuario: a ~1530 px quedaba en el centro de la barra. El título absorbe el espacio libre (`flex: 1 1 auto`)
  y el usuario y las aplicaciones no se estiran: medido en vivo a 1282, 1442, 1532 y 1536 px, el logo arranca en el
  borde izquierdo del contenido y el botón de aplicaciones termina en el derecho (p. ej. 45 / 1237 a 1282 px).
- Margen bajo la barra: 28 px entre la línea teal y las migas, como el diseño (60 + 2 px de barra y 28 px de relleno).
- `disenio.test.ts` comprueba la especificidad de esas reglas (jsdom no ordena la cascada por especificidad).
- **frmOverview** (vista del caso): el portal la abre con `?id=<caseId>` y se tomaba por id de tarea, así que decía «Esta
  tarea ya se completó». `contextoDeResumen` lee ese `id` como el del caso (regresión de 1.5.1, vista en vivo).

**Información real y legible de HubSpot** (prueba real de la usuaria, 1.6.1): nada inventado, nada de ids crudos.

- `preventa/contexto` trae por objeto `etiquetas` y `legibles` (ver el README de la extensión). «Información del caso»
  usa la etiqueta española para las propiedades estándar y la real de HubSpot para las del portal (`etiquetaPara`), y el
  valor legible real si lo hay; si no, el crudo con formato (`valorPara`).
- Pipeline y etapa del ticket y del Negocio por su nombre («Mesa de preventa», «Comercial (People y Tecnología)»,
  «Preventa / Solución GH»); «Propietario» con el nombre del owner (antes «ID del propietario en HubSpot»).
- Comercial creador: el nombre de su owner, para cualquier owner; sin valor en HubSpot, «Sin dato en HubSpot».
- Empresa y Contactos: sin asociaciones en el ticket ni en el Negocio, «Sin empresa asociada en HubSpot» / «Sin
  contactos asociados en HubSpot», sin el «0». La sección «Comercial (owner)» pasa a «Propietario del ticket» (es la
  consultora dueña del ticket, no el comercial).
- frm10: la «Etapa del ticket» sigue a la tarjeta ESTADO tras `enValidacion` (antes quedaba en «Solicitud recibida»).

**Lo que no se igualó, y por qué**

- **La barra superior** del diseño no va dentro de los formularios: en Bonita la pinta el layout de la aplicación y se
  igualó en el tema (ver la sección siguiente). En el diseño el nombre sale «Viviana.velasquez»; se mantiene «Viviana
  Velasquez», como se pidió antes.
- **frm10 sin «Adjuntos»**: el diseño trae una zona de adjuntos, pero el contrato de «Validar la solicitud» no tiene ese
  input (cambiarlo es cambiar el contrato). Se dejó fuera.
- **frm10 con «Concepto de viabilidad» y «Supuestos / Condiciones»**: el diseño no los trae, pero son del contrato y de
  las reglas 1.4; van con el mismo estilo de campo del diseño.
- **«Información del caso»**: el diseño muestra solo Ticket y Negocio; Empresa, Contactos y Comercial (también vienen de
  HubSpot) van debajo, cerradas, con el mismo estilo. La descripción del ticket se muestra si existe.
- **Nota con formato**: el diseño usa un editor enriquecido (HTML); aquí es texto con la misma barra (escribe Markdown
  sencillo), porque el contrato recibe texto.
- **Contador «N de 3 enlaces»**: el diseño cuenta campos con texto; aquí cuenta enlaces válidos.

## Barra superior del portal (1.6.1)

Diseño de la usuaria (primero una captura y después la cabecera de los HTML definitivos, ambos fuera del repositorio). Todo en el tema `custompage_temaTrycore` (CSS), medido contra el
DOM del layout-bonita 11.1.0 de 2026.2 (`resources/index.html`, `assets/css/layout.css`):

- **Barra** de 60 px con el degradado navy del sistema de diseño (`#1D2751` → `#0D1835`), línea teal `#00A19A` de 2 px y
  contenido centrado a 1240 px (HTML definitivos). Antes medía ~128 px porque debajo de la
  cabecera iba la barra de menú del layout, vacía en esta aplicación (`<applicationMenus />`): se oculta en escritorio
  (≥ 768 px) y se conserva en móvil, donde lleva el botón de menú, el nombre y el usuario.
- **Logo** original en una caja blanca redondeada (24 px de alto), separador vertical tenue pegado al logo y «Gestión de
  Preventa» en Poppins 500 15 px (fuentes empaquetadas en el tema). Icono de aplicaciones: la cuadrícula 2 x 2 de línea
  del diseño (SVG en CSS) en lugar de la glyphicon.
- **Usuario**: el layout escribe `firstName + " " + lastName`; la organización generada da «Viviana.velasquez
  Consultora» porque el generador del arnés pone `firstName` = usuario de Bonita y `lastName` = rol, y no admite otros
  nombres (`tools/arnes/generadores/escribir/organizacion.py`, no se edita). El tema sustituye ese texto exacto (atributo
  `title`, que el layout rellena con el nombre) por «Viviana Velasquez» / «Linda Lozano» en negrita y añade «Consultora»
  como segunda línea (para todo `title` que acaba en « Consultora»).
- **Iniciales**: el icono genérico (`i.fa-user-circle`) pasa a círculo teal `#00A19A` de 34 px con texto blanco y, por el mismo `title`,
  muestra «VV» o «LL». Una consultora nueva necesita su par de reglas (nombre e iniciales) en el tema; para cualquier
  otra persona se queda el icono, dentro del mismo círculo.
- **Avatar PNG en el perfil (evaluado, no viable desde el proyecto)**: el layout sí muestra la imagen del usuario si
  `loggedUser.icon` no es el icono por defecto (`userIconHtmlContent` del layout 11.1.0), y el XSD de la organización
  acepta `iconName`/`iconPath`, pero el importador de 2026.2 (`UserImporter` de `bonita-server-11.1.0`) no los lee: solo
  la API de identidad (`IdentityAPI.updateUser` con `setIcon`) asigna iconos. Sería un paso de puesta en marcha por API
  tras cada despliegue, fuera de la organización generada; con las iniciales en CSS no hace falta. `[no verificado]` en la
  documentación de Bonita (sin el MCP `bonita-doc-index`); comprobado en las clases del bundle.
- **Pendiente para el arnés** (otro equipo): que `bdm.md` › Organización admita nombre y apellido reales por usuario;
  con eso sobra la sustitución del nombre en el tema.
- **Fondo** del contenido `#F4F6F9` (el del diseño definitivo): área de contenido del layout y `--tc-fondo`.
- Espaciado del bloque de usuario (nombre, círculo, cuadrícula): depende del ancho de columnas del layout de Bonita;
  puede variar unos píxeles respecto del diseño.

## Excepción: permiso `extension/preventa/contexto` (opción B, temporal)

- **Qué**: las entradas `frm10ValidarSolicitud`, `frm20DisenarPropuesta`, `frm30RegistrarCierre` (desde la 1.7 del pool) y
  `frmOverview` de `frontend/forms.manifest.json` llevan además el permiso `GET|extension/preventa/contexto`, y desde la 1.6
  `frm10ValidarSolicitud` también `POST|extension/preventa/enValidacion` (el paso a «En validación» al pulsar «Iniciar validación»;
  su permiso de perfil es `preventa_en_validacion`, en la línea `profile|User` de `custom-permissions-mapping.properties`).
  Desde la 1.7 la página propia `portalTareas` (el portal de tareas, página de inicio de la aplicación) lleva además
  `GET|extension/preventa/resumen` (mismo permiso de perfil `preventa_contexto_lectura`), `GET|extension/consultas/caso`
  y las APIs de Bonita que el generador no pone a una página propia: `GET|bpm/archivedHumanTask`, `GET|bpm/comment`,
  `GET|bpm/archivedComment`, `POST|bpm/comment` (publicar un comentario desde el panel) y `GET|bpm/process`. Con el
  rediseño «Panel de Ofelia» (2026-11-30) el portal dejó de tomar y liberar tareas y de cambiar el idioma: el script
  quita `PUT|bpm/humanTask` y `GET|system/i18nlocale` del manifiesto.
- **Por qué**: las tres pantallas precargan el contexto del caso con la REST API extension propia `preventaContexto`
  (`/API/extension/preventa/contexto`). El generador del arnés solo escribe los permisos de sus extensiones
  (`consultas`, `parametros`).
- **Identificador (1.4.1)**: el recurso de una REST API extension en `page.properties` es `extension/<pathTemplate>`
  completo. Hasta la 1.4 el parche escribía `GET|extension/preventa` y Bonita avisaba al arrancar «Unknown resource:
  GET|extension/preventa defined in page.properties» (la página no recibía ese permiso; la lectura funcionaba solo por
  la línea `profile|User` de `custom-permissions-mapping.properties`). El script ahora escribe el identificador
  completo y quita el antiguo. El mismo aviso sale para `GET|extension/consultas`, que escribe el generador del arnés
  (debería ser `extension/consultas/caso` y `extension/consultas/validacion`): hueco del arnés, no se parchea aquí.
- **Cómo re-aplicar**: el manifiesto es generado y `tools/arnes.sh generar` lo reescribe. Después de cada `generar`:
  `PYTHONUTF8=1 python scripts/parche-manifest-preventa.py` (idempotente: si el permiso ya está, no cambia nada)
  y luego el build.
- **Retirada**: cuando el arnés soporte permisos de APIs propias en el manifiesto, se declara
  «Lee de» en la matriz de formularios, se borra el script y esta sección.

## «Registrar el cierre» (pool 1.7, 2026-12-01)

Tercera tarea de la consultora (`30_registrarCierre`, decisión de la usuaria del 2026-12-01; fuente en
`docs/07-bonita/bpmn.md` › «Registrar el cierre»):

- **`frm30RegistrarCierre`**: exactamente el diseño de frm10/frm20 (`CabeceraCaso`, `InformacionDelCaso`, `EstadoDeEntrada`,
  `AcuseFlotante`, `AvisoEnviado`, `disenio.css`, columna de 1040 px). Dos enlaces; no se envía con los dos vacíos (error de
  grupo, el foco va al primer campo) y cada uno escrito debe ser una URL http(s) sin espacios (`validacion.ts`, espejo de
  `alMenosUnEnlace`, `linkVideo_valido` y `linkDocumentacion_valido`). Un enlace vacío viaja como `null`. Al enviar, la
  cabecera y el formulario se van y queda «Enviado · Cierre registrado» con «Ir a mi lista de tareas». Pruebas:
  `pantalla.test.ts` (15 casos, axe incluido).
- **Mapeo provisional** de los enlaces al Negocio: `PROPIEDADES_DEL_NEGOCIO` de `frm30RegistrarCierre/textos.ts` (valores
  iniciales) y el mapa `propiedades` del Groovy de `conn_hubspotNegocio.30_registrarCierre.propiedadesJson`
  (`docs/08-construccion/expresiones.md`, lo que Bonita escribe): «Link de video» → `documentacion_adicional`, «Link de
  documentación» → `documentacion_tecnica`. Se cambian juntos.
- **frm20**: la vista «Enviado» dice que ahora llega la tarea «Registrar el cierre».
- **Portal** (`portalTareas`): «Mis tareas por etapa» con las tres tareas; resultado «Cerrado» de la tarea de cierre
  realizada; «Vista global» … → Diseñar la propuesta → Registrar el cierre → Cerrado. `entregadaAVentas` ya no es un estado
  final para los casos de la 1.7 (les queda el cierre y admiten comentarios); un caso de la 1.6 que terminó ahí se sigue
  viendo terminado y con su recorrido de entonces (hasta «Entregado a ventas»). Lo distingue la versión del proceso de la
  tarea (`processId.version`, que el portal ya pedía desplegado): `versionSinCierre` en `datos.ts`.
- **Vista del caso** (`frmOverview`): hitos «Entrega a ventas» y «Registro del cierre» (con los enlaces de video y de
  documentación). Con el caso en «Entregado a ventas» pregunta al motor si el caso sigue abierto (`GET bpm/case/{id}`;
  404 = terminado): uno terminado es de la 1.6 y no se le pinta un cierre pendiente.

## Excepción: semilla de la marca Trycore (1.4.1)

- **Qué**: `bonita-project/extensions/parametros-api-extension/src/main/resources/semillas/marca-trycore.json` siembra
  en el módulo de parámetros las siete definiciones `marca_*` (nombre «Trycore», logo `none`, primario `#000c4c`,
  primario fuerte `#00062e`, primario suave `#e8ebf7`, acento `#00ccc0`, superficie `#ffffff`), clase `PARAMETRO`,
  visibilidad `CLIENTE`, ámbito global. Viaja en la raíz del zip de la API junto a la semilla generada y la API la
  aplica en su primera invocación tras el despliegue (solo inserta lo que falta: no pisa un valor cambiado después).
- **Por qué**: `marcaEnVivo` (importado por las tres pantallas) lee las siete `marca_*` SIN tarea
  (`GET /API/extension/parametros/valores?definicion=marca_*`). Sin tarea el módulo solo sirve parámetros `CLIENTE`
  y responde a una definición inexistente con el mismo 403 `{"motivo":"SIN_PERMISO"}` que a una interna. En la 1.4
  no existían (la semilla generada está vacía y el generador siembra los parámetros sueltos siempre como `INTERNA`),
  así que cada carga daba 7 × 403 y dejaba 7 rechazos en el registro de intentos del módulo. No era un permiso REST:
  el filtro de autorización dejaba pasar (la línea `profile|User` ya da `parametros_lectura`).
- **Efecto visible**: los colores de las pantallas no cambian (ya los fijaba `tema.css` con el tema Trycore); cambian
  `--marca-nombre` («Empresa Demo» → «Trycore») y desaparecen los 403. La barra superior del portal (layout y tema de
  Bonita de la aplicación) no lee estos parámetros: sigue con el tema por defecto.
- **Prueba**: `SemillaMarcaTrycoreSpec` (valida la semilla con las reglas del core, incluidas las de la marca).
- **Retirada**: cuando el generador permita declarar parámetros de visibilidad `CLIENTE` en el catálogo, se pasan
  a `docs/00-parametros/catalogo-parametros.md`, se regenera y se borra este fichero.

## Foto de perfil, pantalla de carga y pestaña Trycore (2026-12-02)

- **Foto de perfil.** En «Detalles del usuario» del portal cada consultora sube su foto (JPEG, PNG o WebP, hasta
  512 KB) con `POST …/API/extension/preventa/fotoDePerfil` (clase `CambioDeFoto` de `preventa-contexto-api-extension`).
  Se guarda en Bonita como icono de **su** usuario (la extensión ignora cualquier otro id: solo el de la sesión); vacía
  la quita. Permiso propio `preventa_foto_perfil`, dado al perfil `User` en
  `bonita-project/app/permisos/custom-permissions-mapping.properties` (antes reutilizaba `preventa_en_validacion`, el
  de la validación: quitar uno no debe apagar el otro). El mapeo se aplica en el **primer arranque** del bundle: en un
  bundle ya arrancado hace falta `setup pull/push` o arrancar uno nuevo.
- **Pantalla de carga.** `lib/preventa/PantallaDeCarga.svelte`: los cuatro formularios no se pintan hasta tener los datos
  de Bonita y HubSpot; mientras, logo y anillo de carga. El tema reserva la barra del layout mientras no hay iframe de
  página (antes se veía ~1,1 s la barra vacía antes del portal) y muestra el mismo anillo.
- **Pestaña del navegador.** Título «Trycore» e icono con el símbolo de Trycore en el login (`login.jsp`,
  `login-preventa/favicon.ico`), en la aplicación (`lib/preventa/pestana.ts`, que cada pantalla llama al cargar, y el
  favicon del tema en `temaTrycore/icons/default/favicon.ico`, que `build-form.js` empaqueta) y en «Crea una nueva
  contraseña» del middleware. El layout pone primero «hubspot-bonita» (el nombre del proyecto, que es también el token
  de la aplicación y de sus URLs, por eso no se cambia en el descriptor) hasta que carga la primera pantalla.

## Pendiente / no verificado

- Envío al contrato real y lectura real: sin Bonita corriendo; solo con dobles (`enviar`, `cargar`, `subir`).
- Permiso de la extensión: el manifiesto generado no incluye `GET|extension/preventa`; hay que añadirlo en la fuente
  (`docs/07-bonita/`) y regenerar, o la página recibirá 403 al leer la precarga.
- La forma del objeto del caso (`ticketId`, `consultor`, `estado`, `fecha*`) que devuelve `extension/consultas/caso`
  se asumió; confirmar contra el runtime. `fechaPropuesta` se usa en la línea de tiempo si existe.
- El brief habla de «4 artefactos»; el contrato tiene 3 campos (valoración + 2 URLs) más nota y adjuntos.
- Contraste revisado en capturas, no medido con axe en navegador real; e2e Playwright contra el bundle sin hacer.
