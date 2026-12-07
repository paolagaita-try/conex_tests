---
actualizado: 2026-12-07
capa: 1
motor: Bonita
deriva_de: docs/07-bonita/insumo-preventa/reunion-socializacion.md, docs/07-bonita/insumo-preventa/Proceso_Preventa_Bonita.bpmn, docs/07-bonita/bdm.md, docs/08-construccion/plan-v2-bonita-first.md
pool: GestionPreventa
version: 1.8
---

# Capa 1 — Proceso BPMN para Bonita — Gestión de Preventa

> Fuente: la reunión de socialización (`insumo-preventa/reunion-socializacion.md`) y la decisión del 2026-11-24 «Bonita-first» (`docs/08-construccion/plan-v2-bonita-first.md`), que reemplaza el alcance «solo carril del orquestador» del 12-nov. El equipo de Preventa **no vuelve a entrar a HubSpot**: la consultora asignada encuentra su tarea en Bonita, valida la solicitud, diseña la propuesta y registra el cierre en formularios, y Bonita escribe todo en el CRM (stage, notas, propiedades del Negocio, adjuntos). Desde la versión 1.7 (decisión de la usuaria del 2026-12-01) el caso no termina en «Entregado a ventas»: la misma consultora registra el cierre (enlaces de video y de documentación) y Bonita cierra el ticket. La versión 1.8 (decisiones de la usuaria del 2026-12-07) cambia el desempate del reparto, evita notas y adjuntos duplicados al reintentar una tarea y lee toda la carga de HubSpot (más de 100 tickets). El borrador del proceso completo (40 tareas) sigue archivado en `insumo-preventa/borrador-proceso-completo/`.

## Convenciones

- **IDs**: tareas `<N>_<accion>`, donde `N` es el número de la actividad del insumo (`A03` → `3_consultarTicket`); las tareas nuevas de la v2 usan `10_` (validar), `11_`/`12_` (cambios de stage tras validar) y `20_` (diseñar); las de la versión 1.7, `30_` (registrar el cierre) y `31_` (cerrar el ticket tras el registro); compuertas `gwXor_<n>`; eventos `inicio` y `fin_*`.
- **Antes del caso**: `A01` (registrar el negocio con su MEDDPICC) y `A02` (crear el ticket) ocurren en HubSpot. El caso se instancia cuando se crea el ticket: el webhook de app `ticket.creation` llega al middleware externo, que instancia el proceso.
- **Tipo de tarea** (nombres de Bonita): `human`, `service`, `script`, `call activity`.
- **Compuertas**: `exclusive (XOR)`. Toda exclusiva declara una **salida por defecto**.
- **Salidas de compuerta**: «condición → destino» (destino entre backticks) separadas por «; », en orden de evaluación; la salida por defecto va al final con la condición «(por defecto)». La condición es el mismo texto que la columna «Condición» de la transición; su Groovy está en `docs/08-construccion/expresiones.md`.
- **Ticket y Negocio son objetos distintos de HubSpot**: Bonita mueve de stage solo el **ticket** (pipeline «Mesa de preventa»). Del **Negocio** escribe propiedades (`concepto_viabilidad`, `valoracion_operaciones`, `url_ppta_preventa`, `link_repo_preventa` y, al registrar el cierre, `documentacion_adicional` y `documentacion_tecnica`), notas y adjuntos, pero no su etapa.

## Pool y lanes

### `GestionPreventa` 1.8

| Lane | Actor (actores-proceso.md) | Grupo/rol (bdm.md → Organización) | Actor Bonita | Actor filter |
|---|---|---|---|---|
| Orquestador | Orquestador | `/trycore/integracion`; rol `integracion` | `orquestador` | — |
| Consultoras | Consultora | `/trycore/preventa`; rol `consultora` | `consultora` | `filtroConsultoraDelCaso` |

**Iniciador**: `Orquestador`.

El carril Orquestador es el usuario técnico del middleware y las tareas automáticas. El carril Consultoras tiene las tres tareas humanas (validar, diseñar y registrar el cierre); el actor filter `filtroConsultoraDelCaso` hace que cada una llegue **solo** a la consultora que eligió el reparto (owner de HubSpot `ownerElegido` → usuario de Bonita, por `param_consultores`).

## Diagrama

### `GestionPreventa` 1.8

```mermaid
flowchart LR
  inicio([inicio])
  n3["3_consultarTicket\n(service)"]
  n4["4_verificarDisponibilidad\n(service)"]
  n5["5_asignarConsultor\n(script)"]
  n6["6_actualizarTicket\n(service)"]
  n10["10_validarSolicitud\n(human, consultora)"]
  g1{"gwXor_1"}
  n11["11_pasarADiseno\n(service)"]
  n12["12_pasarAEnEspera\n(service)"]
  n13["13_registrarNoViable\n(service)"]
  n20["20_disenarPropuesta\n(human, consultora)"]
  g2{"gwXor_2"}
  n21["21_subirAdjuntos\n(service)"]
  n40["40_entregarAVentas\n(service)"]
  n30["30_registrarCierre\n(human, consultora)"]
  n31["31_cerrarTicket\n(service)"]
  f1(((fin_cerrada)))
  f2(((fin_noViable)))
  inicio --> n3 --> n4 --> n5 --> n6 --> n10 --> g1
  g1 -- "resultadoValidacion = viable" --> n11 --> n20 --> g2
  g2 -- "cantidadAdjuntos > 0" --> n21 --> n40
  g2 -- "default" --> n40
  n40 --> n30 --> n31 --> f1
  g1 -- "resultadoValidacion = bloqueado" --> n12 --> n10
  g1 -- "default (no_viable)" --> n13 --> f2
```

## Inventario de tareas

### `GestionPreventa` 1.8

| ID | Nombre | Tipo Bonita | Lane / actor | Fuente en §12 | Contrato (capa 2) | Conector / comunicación | Operaciones previstas | Notas |
|---|---|---|---|---|---|---|---|---|
| `3_consultarTicket` | Consultar el ticket de preventa en HubSpot | service | Orquestador | insumo `A03` | — | `conn_hubspotLeer` (síncrono) | según plantilla | Comprueba que el ticket existe y lee su asunto y el Negocio asociado |
| `4_verificarDisponibilidad` | Verificar la carga de los consultores | service | Orquestador | insumo `A04`; reunión 04:49 | — | `conn_hubspotCarga` (síncrono) | según plantilla | Suma en HubSpot la carga **ponderada por prioridad** de cada consultor de `param_consultores` en los stages «Solicitud recibida», «En validación» y «Asignado/En diseño» y devuelve el de menor carga (regla y pesos completos bajo la tabla de conectores) |
| `5_asignarConsultor` | Asignar consultor preventa | script | Orquestador | insumo `A05`; reunión 03:45 | — | — | según plantilla | Guarda en el caso al consultor que eligió `4_verificarDisponibilidad` |
| `6_actualizarTicket` | Asignar el propietario del ticket en HubSpot | service | Orquestador | insumo `A06`; reunión 11:01 | — | `conn_hubspotActualizar` (síncrono) | según plantilla | Fija el propietario; el ticket **sigue en «Solicitud recibida»** (pasa a «En validación» solo cuando la consultora pulsa «Iniciar validación» en el formulario, ver «Paso a En validación al iniciar la validación») |
| `10_validarSolicitud` | Validar la solicitud | human | Consultoras | plan v2 paso 3; insumo `A07`, `A38` | `ctr_10_validarSolicitud` | `conn_correoTarea` (síncrono, a la entrada, `IGNORE`), `conn_hubspotNota` (síncrono, a la salida) | según plantilla | Avisa por correo al crearse (1.5). La consultora asignada revisa el CRM precargado y concluye viable, bloqueado o no viable; deja una nota en ticket y Negocio. El concepto de viabilidad depende del resultado (ver «Concepto de viabilidad» bajo Eventos) |
| `11_pasarADiseno` | Pasar el ticket a «Asignado/En diseño» | service | Orquestador | plan v2 paso 3; reunión 10:15 | — | `conn_hubspotActualizar`, `conn_hubspotNegocio` (síncronos) | según plantilla | Antes la movía a mano la consultora; ahora Bonita al validar viable. Escribe también `concepto_viabilidad` en el Negocio |
| `12_pasarAEnEspera` | Pasar el ticket a «En espera información del lead» | service | Orquestador | plan v2 paso 3; versión 1.4 | — | `conn_hubspotActualizar`, `conn_hubspotNegocio` (síncronos) | según plantilla | Validación bloqueada por falta de información del lead; escribe `concepto_viabilidad` = «Requiere más información» en el Negocio; el caso vuelve a `10_validarSolicitud` |
| `13_registrarNoViable` | Cerrar por viabilidad | service | Orquestador | plan v2 paso 3; insumo `EE4`; decisión de la usuaria, 2026-11-24 | — | `conn_hubspotNegocio`, `conn_hubspotActualizar` (síncronos) | según plantilla | Escribe `concepto_viabilidad` = «No Viable (Rechazado)» en el Negocio y pasa el ticket a «Closed» (`4`), «cerrado por viabilidad» |
| `20_disenarPropuesta` | Diseñar la propuesta | human | Consultoras | plan v2 paso 4; insumo `A15`–`A18` | `ctr_20_disenarPropuesta` | `conn_correoTarea` (síncrono, a la entrada, `IGNORE`), `conn_hubspotNegocio`, `conn_hubspotNota` (síncronos, a la salida) | según plantilla | Al crearse la tarea, la consultora recibe un correo con el enlace (versión 1.5). La consultora carga los cuatro artefactos del Negocio, los adjuntos y la nota de propuesta |
| `21_subirAdjuntos` | Subir los adjuntos de la propuesta al Negocio | service | Orquestador | plan v2 paso 4 | — | `conn_hubspotArchivos` (síncrono) | según plantilla | Solo si la consultora adjuntó documentos (`gwXor_2`): el conector exige una lista no vacía |
| `40_entregarAVentas` | Cambiar estado del ticket a «Entregado a ventas» | service | Orquestador | insumo `A40`; reunión 28:22 | — | `conn_hubspotActualizar` (síncrono) | según plantilla | No cambia el propietario. Desde la versión 1.7 el caso no termina aquí: sigue en `30_registrarCierre` |
| `30_registrarCierre` | Registrar el cierre | human | Consultoras | versión 1.7, decisión de la usuaria del 2026-12-01 | `ctr_30_registrarCierre` | `conn_correoTarea` (síncrono, a la entrada, `IGNORE`), `conn_hubspotNegocio` (síncrono, a la salida) | según plantilla | La misma consultora del caso recibe el correo y registra el link de video y el de documentación (al menos uno); a la salida, Bonita los escribe en el Negocio. Mientras no lo envía, el ticket sigue en «Entregado a ventas» |
| `31_cerrarTicket` | Cerrar el ticket en HubSpot | service | Orquestador | versión 1.7, decisión de la usuaria del 2026-12-01 | — | `conn_hubspotActualizar` (síncrono) | según plantilla | Pasa el ticket a «Closed» (`param_stageCerrado`, `4`) sin cambiar el propietario y, después, deja el caso en `cerrada` con su fecha de cierre. Sin nota en HubSpot (decisión de la usuaria) |

## Compuertas

### `GestionPreventa` 1.8

| ID | Tipo | Después de | Variable o atributo que decide | Salidas (condición → destino) | Salida por defecto |
|---|---|---|---|---|---|
| `gwXor_1` | exclusive (XOR) | `10_validarSolicitud` | `Preventa.resultadoValidacion` (de `ctr_10_validarSolicitud`) | resultadoValidacion = viable → `11_pasarADiseno`; resultadoValidacion = bloqueado → `12_pasarAEnEspera`; (por defecto) → `13_registrarNoViable` | `13_registrarNoViable` |
| `gwXor_2` | exclusive (XOR) | `20_disenarPropuesta` | `Preventa.cantidadAdjuntos` (de `ctr_20_disenarPropuesta`) | cantidadAdjuntos > 0 → `21_subirAdjuntos`; (por defecto) → `40_entregarAVentas` | `40_entregarAVentas` |

## Eventos

### `GestionPreventa` 1.8

| ID | Tipo | Posición (inicio / intermedio / borde de `<tarea>` / fin) | Disparador o duración | Fuente en §12 | Destino |
|---|---|---|---|---|---|
| `inicio` | none | inicio | instanciación por el actor `Orquestador` al crearse el ticket en HubSpot (`ctr_instanciacion`) | insumo `SE1`, `A01`, `A02`; reunión 08:12 | `3_consultarTicket` |
| `fin_cerrada` | none | fin | — | versión 1.7, decisión de la usuaria del 2026-12-01 (enlaces del cierre en el Negocio y ticket «Closed»); sustituye a `fin_entregada` | — |
| `fin_noViable` | none | fin | — | insumo `EE4` (requerimiento no viable) | — |

**Camino «no viable»** (decisión de la usuaria, 2026-11-24): **cerrado por viabilidad**. La nota de validación, que empieza por «Cerrado por viabilidad:», la deja `conn_hubspotNota` a la salida de `10_validarSolicitud` en el ticket y el Negocio; `13_registrarNoViable` escribe `concepto_viabilidad` (siempre «No Viable (Rechazado)», lo fija el proceso) en el Negocio y pasa el ticket a «Closed» (`param_stageCerrado` = `4`); el caso termina en `fin_noViable`.

**Registrar el cierre** (versión 1.7, decisión de la usuaria del 2026-12-01): con la propuesta entregada (`40_entregarAVentas`, ticket en «Entregado a ventas»), Bonita crea la tercera tarea humana, `30_registrarCierre`, para **la misma consultora** del caso (actor filter `filtroConsultoraDelCaso`), con su correo de tarea asignada como las de validar y diseñar. Tiene dos campos, «Link de video» y «Link de documentación»: no se puede enviar con los dos vacíos (constraint `alMenosUnEnlace`) y cada uno, si se escribe, debe ser un enlace `http(s)://` (constraints `linkVideo_valido` y `linkDocumentacion_valido`). Mientras no se envía, el ticket sigue en «Entregado a ventas». Al enviar, `conn_hubspotNegocio` escribe en el Negocio solo los enlaces no vacíos y `31_cerrarTicket` pasa el ticket a «Closed» (`param_stageCerrado`); el caso termina en `fin_cerrada`. **Sin nota adicional** en HubSpot (decisión de la usuaria: «lo único que pasa es que el ticket cambia de estado a cierre», además de los enlaces). Si el ticket ya está «Closed» en HubSpot cuando la consultora abre la tarea, el formulario lo avisa («El ticket ya está cerrado en HubSpot; puedes registrar los enlaces igual») y deja enviar: volver a escribir el stage `4` no cambia nada.

**Mapeo provisional de los enlaces del cierre a propiedades del Negocio** (decisión de la usuaria del 2026-12-01, hasta que creen propiedades propias): «Link de video» → `documentacion_adicional`; «Link de documentación» → `documentacion_tecnica`. Las dos existen en el Negocio como `string`/`text` con formato URL (HubSpot responde 400 `INVALID_URL` si el valor no es una URL). El mapeo vive en dos constantes, una por lado, y se cambia en esos dos sitios: el Groovy de `conn_hubspotNegocio.30_registrarCierre.propiedadesJson` (`docs/08-construccion/expresiones.md`, el mapa `propiedades` del principio) y `PROPIEDADES_DEL_NEGOCIO` de `frontend/src/forms/frm30RegistrarCierre/textos.ts` (de dónde precarga el formulario los valores iniciales); cambiarlo es un cambio de proceso (subir la versión del pool, regla 6).

**Casos de versiones anteriores**: los casos que ya corren en la 1.6 no reciben la tarea de cierre (terminan en `fin_entregada` con el ticket en «Entregado a ventas» y se cierran a mano en HubSpot); no hay cierre retroactivo.

**Concepto de viabilidad** (versión 1.4, reglas aprobadas por la usuaria el 2026-11-25): `concepto_viabilidad` es en HubSpot una enumeración (select) cuyo valor interno es igual a la etiqueta, con cuatro opciones: «Aprobado (Viable)», «Aprobado con Condiciones», «No Viable (Rechazado)» y «Requiere más información». Quien decide el camino es `resultado` (viable / bloqueado / no viable), y cada resultado fija qué concepto vale (`ctr_10_validarSolicitud`):

| Resultado | Concepto que llega al Negocio | Quién lo elige | Stage del ticket |
|---|---|---|---|
| viable | «Aprobado (Viable)» o «Aprobado con Condiciones» (el contrato rechaza las otras dos: constraint `conceptoViabilidad_viable`) | la consultora, en el formulario | «Asignado/En diseño» (`11_pasarADiseno`) |
| bloqueado | «Requiere más información» | el proceso (`op_10_validarSolicitud.conceptoViabilidad`); el formulario no muestra el selector | «En espera información del lead» (`12_pasarAEnEspera`) |
| no viable | «No Viable (Rechazado)» | el proceso (`op_10_validarSolicitud.conceptoViabilidad`); el formulario no muestra el selector | «Closed», cerrado por viabilidad (`13_registrarNoViable`) |

«Aprobado con Condiciones» exige los supuestos, que son las condiciones (constraint `supuestos_siCondiciones`); quedan en la nota de validación que `conn_hubspotNota` escribe en el ticket y el Negocio, bajo «Condiciones:». Con «bloqueado», la nota de validación dice lo que falta del lead y llega a HubSpot junto con el concepto «Requiere más información».

Las tareas humanas no llevan temporizador de borde: HubSpot ya vigila los ANS del ticket.

## Transiciones

### `GestionPreventa` 1.8

| Desde | Hacia | Condición (si aplica) | Variable que la evalúa | Δestado (catalogo-estados.md) |
|---|---|---|---|---|
| `inicio` | `3_consultarTicket` | — | — | (nueva) → `recibida` |
| `3_consultarTicket` | `4_verificarDisponibilidad` | — | — | — |
| `4_verificarDisponibilidad` | `5_asignarConsultor` | — | — | — |
| `5_asignarConsultor` | `6_actualizarTicket` | — | — | `recibida` → `asignada` |
| `6_actualizarTicket` | `10_validarSolicitud` | — | — | — |
| `10_validarSolicitud` | `gwXor_1` | — | — | `asignada` o `bloqueada` → `validada`, `bloqueada` o `noViable` |
| `gwXor_1` | `11_pasarADiseno` | resultadoValidacion = viable | `Preventa.resultadoValidacion` | — |
| `gwXor_1` | `12_pasarAEnEspera` | resultadoValidacion = bloqueado | `Preventa.resultadoValidacion` | — |
| `gwXor_1` | `13_registrarNoViable` | (por defecto) | `Preventa.resultadoValidacion` | — |
| `13_registrarNoViable` | `fin_noViable` | — | — | — |
| `11_pasarADiseno` | `20_disenarPropuesta` | — | — | — |
| `12_pasarAEnEspera` | `10_validarSolicitud` | — | — | — |
| `20_disenarPropuesta` | `gwXor_2` | — | — | `validada` → `propuestaDisenada` |
| `gwXor_2` | `21_subirAdjuntos` | cantidadAdjuntos > 0 | `Preventa.cantidadAdjuntos` | — |
| `gwXor_2` | `40_entregarAVentas` | (por defecto) | `Preventa.cantidadAdjuntos` | — |
| `21_subirAdjuntos` | `40_entregarAVentas` | — | — | — |
| `40_entregarAVentas` | `30_registrarCierre` | — | — | `propuestaDisenada` → `entregadaAVentas` |
| `30_registrarCierre` | `31_cerrarTicket` | — | — | — |
| `31_cerrarTicket` | `fin_cerrada` | — | — | `entregadaAVentas` → `cerrada` |

## Conectores por tarea

### `GestionPreventa` 1.8

| Tarea | Conector (catalogo-conectores.md) | Modo | Momento (entrada / salida de la tarea) | Entrada (process variable o atributo) | Salida (destino) | Manejo de fallo |
|---|---|---|---|---|---|---|
| `3_consultarTicket` | `conn_hubspotLeer` (propio `hubspot-ticket-leer`) | síncrono | entrada | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotLeer.3_consultarTicket.urlBase`); `rutaTickets` ← `la ruta de tickets de la API de HubSpot del entorno` (`conn_hubspotLeer.3_consultarTicket.rutaTickets`); `ticketId` ← `el identificador del ticket del caso` (`conn_hubspotLeer.3_consultarTicket.ticketId`) | `Preventa.asunto` ← `asunto`; `Preventa.dealId` ← `dealId` | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `4_verificarDisponibilidad` | `conn_hubspotCarga` (propio `hubspot-consultores-menor-carga`) | síncrono | entrada | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotCarga.4_verificarDisponibilidad.urlBase`); `rutaTickets` ← `la ruta de tickets de la API de HubSpot del entorno` (`conn_hubspotCarga.4_verificarDisponibilidad.rutaTickets`); `pipelineId` ← `el pipeline de tickets del entorno` (`conn_hubspotCarga.4_verificarDisponibilidad.pipelineId`); `ownerIds` ← `los owners de param_consultores, en su orden, separados por coma` (`conn_hubspotCarga.4_verificarDisponibilidad.ownerIds`); `stages` ← `los stages Solicitud recibida, En validación y Asignado/En diseño del entorno, separados por coma` (`conn_hubspotCarga.4_verificarDisponibilidad.stages`); `ownersRecientes` ← `los owners de los consultores de los casos ya asignados según la consulta findAsignadasRecientes, del más reciente al más antiguo, sin repetir, separados por coma, o vacío si no hay ninguno` (`conn_hubspotCarga.4_verificarDisponibilidad.ownersRecientes`); `ticketId` ← `el identificador del ticket del caso` (`conn_hubspotCarga.4_verificarDisponibilidad.ticketId`) | `pv ownerElegido` ← `ownerElegido` | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `6_actualizarTicket` | `conn_hubspotActualizar` (propio `hubspot-ticket-actualizar`) | síncrono | entrada | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotActualizar.6_actualizarTicket.urlBase`); `rutaTickets` ← `la ruta de tickets de la API de HubSpot del entorno` (`conn_hubspotActualizar.6_actualizarTicket.rutaTickets`); `ticketId` ← `el identificador del ticket del caso` (`conn_hubspotActualizar.6_actualizarTicket.ticketId`); `stageId` ← `vacío, no cambia el stage: el ticket sigue en Solicitud recibida` (`conn_hubspotActualizar.6_actualizarTicket.stageId`); `ownerId` ← `el owner de HubSpot del consultor asignado` (`conn_hubspotActualizar.6_actualizarTicket.ownerId`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `10_validarSolicitud` | `conn_correoTarea` (propio `correo-tarea-asignada`) | síncrono | entrada | `host` ← `el servidor SMTP del entorno` (`conn_correoTarea.10_validarSolicitud.host`); `puerto` ← `el puerto SMTP del entorno` (`conn_correoTarea.10_validarSolicitud.puerto`); `starttls` ← `si el entorno cifra la conexión SMTP con STARTTLS` (`conn_correoTarea.10_validarSolicitud.starttls`); `usuario` ← `la cuenta remitente del entorno, que también autentica` (`conn_correoTarea.10_validarSolicitud.usuario`); `contrasena` ← `la contraseña de aplicación de la cuenta remitente (marcador sin-configurar en el repositorio: el conector usa entonces la variable de entorno PREVENTA_SMTP_CONTRASENA del servidor)` (`conn_correoTarea.10_validarSolicitud.contrasena`); `remitenteNombre` ← `el nombre visible del remitente` (`conn_correoTarea.10_validarSolicitud.remitenteNombre`); `para` ← `el correo profesional en Bonita de la consultora a la que se asignó la tarea (o, si todavía no está asignada, de la que param_consultores da al consultor del caso)` (`conn_correoTarea.10_validarSolicitud.para`); `nombre` ← `el nombre del consultor del caso` (`conn_correoTarea.10_validarSolicitud.nombre`); `tarea` ← `el nombre de la tarea` (`conn_correoTarea.10_validarSolicitud.tarea`); `enlace` ← `la dirección de la tarea en la aplicación de Bonita del entorno` (`conn_correoTarea.10_validarSolicitud.enlace`); `ticketId` ← `el identificador del ticket del caso` (`conn_correoTarea.10_validarSolicitud.ticketId`); `ticketAsunto` ← `el asunto del ticket del caso` (`conn_correoTarea.10_validarSolicitud.ticketAsunto`); `dealId` ← `el Negocio asociado al ticket del caso` (`conn_correoTarea.10_validarSolicitud.dealId`); `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_correoTarea.10_validarSolicitud.urlBase`); `rutaTickets` ← `la ruta de tickets de la API de HubSpot del entorno` (`conn_correoTarea.10_validarSolicitud.rutaTickets`) | — | `IGNORE`: si el correo no sale, la tarea se asigna igual, el caso sigue y el fallo queda en el log del servidor |
| `10_validarSolicitud` | `conn_hubspotNota` (propio `hubspot-nota-crear`) | síncrono | salida | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotNota.10_validarSolicitud.urlBase`); `cuerpo` ← `el resultado, el concepto, la nota y los supuestos de la validación (con el título Condiciones si el concepto es Aprobado con Condiciones); si es no viable empieza por Cerrado por viabilidad:` (`conn_hubspotNota.10_validarSolicitud.cuerpo`); `ticketId` ← `el identificador del ticket del caso` (`conn_hubspotNota.10_validarSolicitud.ticketId`); `dealId` ← `el Negocio asociado al ticket del caso` (`conn_hubspotNota.10_validarSolicitud.dealId`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `11_pasarADiseno` | `conn_hubspotActualizar` (propio `hubspot-ticket-actualizar`) | síncrono | entrada | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotActualizar.11_pasarADiseno.urlBase`); `rutaTickets` ← `la ruta de tickets de la API de HubSpot del entorno` (`conn_hubspotActualizar.11_pasarADiseno.rutaTickets`); `ticketId` ← `el identificador del ticket del caso` (`conn_hubspotActualizar.11_pasarADiseno.ticketId`); `stageId` ← `el stage Asignado/En diseño del entorno` (`conn_hubspotActualizar.11_pasarADiseno.stageId`); `ownerId` ← `vacío, no cambia el propietario` (`conn_hubspotActualizar.11_pasarADiseno.ownerId`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `11_pasarADiseno` | `conn_hubspotNegocio` (propio `hubspot-negocio-actualizar`) | síncrono | salida | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotNegocio.11_pasarADiseno.urlBase`); `dealId` ← `el Negocio asociado al ticket del caso` (`conn_hubspotNegocio.11_pasarADiseno.dealId`); `propiedadesJson` ← `el concepto de viabilidad como propiedad concepto_viabilidad, en JSON` (`conn_hubspotNegocio.11_pasarADiseno.propiedadesJson`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `12_pasarAEnEspera` | `conn_hubspotActualizar` (propio `hubspot-ticket-actualizar`) | síncrono | entrada | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotActualizar.12_pasarAEnEspera.urlBase`); `rutaTickets` ← `la ruta de tickets de la API de HubSpot del entorno` (`conn_hubspotActualizar.12_pasarAEnEspera.rutaTickets`); `ticketId` ← `el identificador del ticket del caso` (`conn_hubspotActualizar.12_pasarAEnEspera.ticketId`); `stageId` ← `el stage En espera información del lead del entorno` (`conn_hubspotActualizar.12_pasarAEnEspera.stageId`); `ownerId` ← `vacío, no cambia el propietario` (`conn_hubspotActualizar.12_pasarAEnEspera.ownerId`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `12_pasarAEnEspera` | `conn_hubspotNegocio` (propio `hubspot-negocio-actualizar`) | síncrono | salida | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotNegocio.12_pasarAEnEspera.urlBase`); `dealId` ← `el Negocio asociado al ticket del caso` (`conn_hubspotNegocio.12_pasarAEnEspera.dealId`); `propiedadesJson` ← `el concepto de viabilidad como propiedad concepto_viabilidad, en JSON` (`conn_hubspotNegocio.12_pasarAEnEspera.propiedadesJson`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `13_registrarNoViable` | `conn_hubspotNegocio` (propio `hubspot-negocio-actualizar`) | síncrono | salida | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotNegocio.13_registrarNoViable.urlBase`); `dealId` ← `el Negocio asociado al ticket del caso` (`conn_hubspotNegocio.13_registrarNoViable.dealId`); `propiedadesJson` ← `el concepto de viabilidad como propiedad concepto_viabilidad, en JSON` (`conn_hubspotNegocio.13_registrarNoViable.propiedadesJson`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `13_registrarNoViable` | `conn_hubspotActualizar` (propio `hubspot-ticket-actualizar`) | síncrono | entrada | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotActualizar.13_registrarNoViable.urlBase`); `rutaTickets` ← `la ruta de tickets de la API de HubSpot del entorno` (`conn_hubspotActualizar.13_registrarNoViable.rutaTickets`); `ticketId` ← `el identificador del ticket del caso` (`conn_hubspotActualizar.13_registrarNoViable.ticketId`); `stageId` ← `el stage Closed del entorno` (`conn_hubspotActualizar.13_registrarNoViable.stageId`); `ownerId` ← `vacío, no cambia el propietario` (`conn_hubspotActualizar.13_registrarNoViable.ownerId`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `20_disenarPropuesta` | `conn_correoTarea` (propio `correo-tarea-asignada`) | síncrono | entrada | `host` ← `el servidor SMTP del entorno` (`conn_correoTarea.20_disenarPropuesta.host`); `puerto` ← `el puerto SMTP del entorno` (`conn_correoTarea.20_disenarPropuesta.puerto`); `starttls` ← `si el entorno cifra la conexión SMTP con STARTTLS` (`conn_correoTarea.20_disenarPropuesta.starttls`); `usuario` ← `la cuenta remitente del entorno, que también autentica` (`conn_correoTarea.20_disenarPropuesta.usuario`); `contrasena` ← `la contraseña de aplicación de la cuenta remitente (marcador sin-configurar en el repositorio: el conector usa entonces la variable de entorno PREVENTA_SMTP_CONTRASENA del servidor)` (`conn_correoTarea.20_disenarPropuesta.contrasena`); `remitenteNombre` ← `el nombre visible del remitente` (`conn_correoTarea.20_disenarPropuesta.remitenteNombre`); `para` ← `el correo profesional en Bonita de la consultora a la que se asignó la tarea (o, si todavía no está asignada, de la que param_consultores da al consultor del caso)` (`conn_correoTarea.20_disenarPropuesta.para`); `nombre` ← `el nombre del consultor del caso` (`conn_correoTarea.20_disenarPropuesta.nombre`); `tarea` ← `el nombre de la tarea` (`conn_correoTarea.20_disenarPropuesta.tarea`); `enlace` ← `la dirección de la tarea en la aplicación de Bonita del entorno` (`conn_correoTarea.20_disenarPropuesta.enlace`); `ticketId` ← `el identificador del ticket del caso` (`conn_correoTarea.20_disenarPropuesta.ticketId`); `ticketAsunto` ← `el asunto del ticket del caso` (`conn_correoTarea.20_disenarPropuesta.ticketAsunto`); `dealId` ← `el Negocio asociado al ticket del caso` (`conn_correoTarea.20_disenarPropuesta.dealId`); `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_correoTarea.20_disenarPropuesta.urlBase`); `rutaTickets` ← `la ruta de tickets de la API de HubSpot del entorno` (`conn_correoTarea.20_disenarPropuesta.rutaTickets`) | — | `IGNORE`: si el correo no sale, la tarea se asigna igual, el caso sigue y el fallo queda en el log del servidor |
| `20_disenarPropuesta` | `conn_hubspotNegocio` (propio `hubspot-negocio-actualizar`) | síncrono | salida | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotNegocio.20_disenarPropuesta.urlBase`); `dealId` ← `el Negocio asociado al ticket del caso` (`conn_hubspotNegocio.20_disenarPropuesta.dealId`); `propiedadesJson` ← `las cuatro propiedades de artefactos del Negocio, en JSON` (`conn_hubspotNegocio.20_disenarPropuesta.propiedadesJson`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `20_disenarPropuesta` | `conn_hubspotNota` (propio `hubspot-nota-crear`) | síncrono | salida | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotNota.20_disenarPropuesta.urlBase`); `cuerpo` ← `la nota de la propuesta con los enlaces de los artefactos` (`conn_hubspotNota.20_disenarPropuesta.cuerpo`); `ticketId` ← `el identificador del ticket del caso` (`conn_hubspotNota.20_disenarPropuesta.ticketId`); `dealId` ← `el Negocio asociado al ticket del caso` (`conn_hubspotNota.20_disenarPropuesta.dealId`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `21_subirAdjuntos` | `conn_hubspotArchivos` (propio `hubspot-archivo-subir`) | síncrono | entrada | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotArchivos.21_subirAdjuntos.urlBase`); `documentos` ← `los adjuntos de la propuesta del caso` (`conn_hubspotArchivos.21_subirAdjuntos.documentos`); `dealId` ← `el Negocio asociado al ticket del caso` (`conn_hubspotArchivos.21_subirAdjuntos.dealId`); `ticketId` ← `el identificador del ticket del caso` (`conn_hubspotArchivos.21_subirAdjuntos.ticketId`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `40_entregarAVentas` | `conn_hubspotActualizar` (propio `hubspot-ticket-actualizar`) | síncrono | entrada | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotActualizar.40_entregarAVentas.urlBase`); `rutaTickets` ← `la ruta de tickets de la API de HubSpot del entorno` (`conn_hubspotActualizar.40_entregarAVentas.rutaTickets`); `ticketId` ← `el identificador del ticket del caso` (`conn_hubspotActualizar.40_entregarAVentas.ticketId`); `stageId` ← `el stage Entregado a ventas del entorno` (`conn_hubspotActualizar.40_entregarAVentas.stageId`); `ownerId` ← `vacío, no cambia el propietario` (`conn_hubspotActualizar.40_entregarAVentas.ownerId`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `30_registrarCierre` | `conn_correoTarea` (propio `correo-tarea-asignada`) | síncrono | entrada | `host` ← `el servidor SMTP del entorno` (`conn_correoTarea.30_registrarCierre.host`); `puerto` ← `el puerto SMTP del entorno` (`conn_correoTarea.30_registrarCierre.puerto`); `starttls` ← `si el entorno cifra la conexión SMTP con STARTTLS` (`conn_correoTarea.30_registrarCierre.starttls`); `usuario` ← `la cuenta remitente del entorno, que también autentica` (`conn_correoTarea.30_registrarCierre.usuario`); `contrasena` ← `la contraseña de aplicación de la cuenta remitente (marcador sin-configurar en el repositorio: el conector usa entonces la variable de entorno PREVENTA_SMTP_CONTRASENA del servidor)` (`conn_correoTarea.30_registrarCierre.contrasena`); `remitenteNombre` ← `el nombre visible del remitente` (`conn_correoTarea.30_registrarCierre.remitenteNombre`); `para` ← `el correo profesional en Bonita de la consultora a la que se asignó la tarea (o, si todavía no está asignada, de la que param_consultores da al consultor del caso)` (`conn_correoTarea.30_registrarCierre.para`); `nombre` ← `el nombre del consultor del caso` (`conn_correoTarea.30_registrarCierre.nombre`); `tarea` ← `el nombre de la tarea` (`conn_correoTarea.30_registrarCierre.tarea`); `enlace` ← `la dirección de la tarea en la aplicación de Bonita del entorno` (`conn_correoTarea.30_registrarCierre.enlace`); `ticketId` ← `el identificador del ticket del caso` (`conn_correoTarea.30_registrarCierre.ticketId`); `ticketAsunto` ← `el asunto del ticket del caso` (`conn_correoTarea.30_registrarCierre.ticketAsunto`); `dealId` ← `el Negocio asociado al ticket del caso` (`conn_correoTarea.30_registrarCierre.dealId`); `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_correoTarea.30_registrarCierre.urlBase`); `rutaTickets` ← `la ruta de tickets de la API de HubSpot del entorno` (`conn_correoTarea.30_registrarCierre.rutaTickets`) | — | `IGNORE`: si el correo no sale, la tarea se asigna igual, el caso sigue y el fallo queda en el log del servidor |
| `30_registrarCierre` | `conn_hubspotNegocio` (propio `hubspot-negocio-actualizar`) | síncrono | salida | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotNegocio.30_registrarCierre.urlBase`); `dealId` ← `el Negocio asociado al ticket del caso` (`conn_hubspotNegocio.30_registrarCierre.dealId`); `propiedadesJson` ← `los enlaces del cierre que no estén vacíos (el link de video y el de documentación), cada uno en la propiedad del Negocio que le da el mapeo provisional, en JSON` (`conn_hubspotNegocio.30_registrarCierre.propiedadesJson`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |
| `31_cerrarTicket` | `conn_hubspotActualizar` (propio `hubspot-ticket-actualizar`) | síncrono | entrada | `urlBase` ← `la dirección base de la API de HubSpot del entorno` (`conn_hubspotActualizar.31_cerrarTicket.urlBase`); `rutaTickets` ← `la ruta de tickets de la API de HubSpot del entorno` (`conn_hubspotActualizar.31_cerrarTicket.rutaTickets`); `ticketId` ← `el identificador del ticket del caso` (`conn_hubspotActualizar.31_cerrarTicket.ticketId`); `stageId` ← `el stage Closed del entorno` (`conn_hubspotActualizar.31_cerrarTicket.stageId`); `ownerId` ← `vacío, no cambia el propietario` (`conn_hubspotActualizar.31_cerrarTicket.ownerId`) | — | la tarea queda en fallo (comportamiento por defecto de Bonita) y se reintenta desde la administración |

**Aviso por correo de cada tarea nueva** (versión 1.5, aprobado por la usuaria el 2026-11-26): `conn_correoTarea` corre **a la entrada** de `10_validarSolicitud`, `20_disenarPropuesta` y, desde la versión 1.7, `30_registrarCierre` (con el ticket en «Entregado a ventas»), después del actor filter (que ya asignó la tarea), así que avisa también cuando la validación vuelve tras «bloqueado» (`12_pasarAEnEspera` → `10_validarSolicitud` crea una tarea nueva). Envía un correo HTML (plantilla aprobada, con el logo de Trycore incrustado por CID) más su versión de texto plano al correo profesional de la consultora asignada (columna «Correo» de los usuarios, `bdm.md`), por SMTP con STARTTLS (Gmail / Google Workspace: `smtp.gmail.com`, puerto 587, contraseña de aplicación). Asunto: «Nueva tarea de Preventa: <tarea> · <asunto del ticket>». La ficha del correo lleva la tarea, la prioridad del ticket (`hs_ticket_priority`) y el nombre del Negocio (`dealname`), que el conector lee de HubSpot en ese momento (si la lectura falla, el correo sale igual con «—» y «Prioridad sin definir»), el asunto y el id del ticket y la fecha de asignación (hora de Bogotá). El botón abre la tarea en la aplicación `hubspotBonita` (`param_bonitaUrlBase`). Con `IGNORE`, si el correo no sale (SMTP caído, credenciales mal), la tarea queda asignada igual, el caso sigue y el conector deja el motivo en el log del servidor (WARN «correo-tarea-asignada: NO se envió…»). El diseño vive en un solo fichero del módulo, `preventa-conectores/src/main/resources/correo/correo-tarea-asignada.html`.

Los seis conectores son **propios** del proyecto (`bonita-project/extensions/preventa-conectores`): REST nativo de Bonita hacia HubSpot; no se usa el conector oficial Bonita–HubSpot (Beta, sin tickets). `hubspot-negocio-actualizar`, `hubspot-nota-crear` y `hubspot-archivo-subir` (y la salida `dealId` de `hubspot-ticket-leer`) los implementa otra unidad de trabajo (ver `docs/08-construccion/conectores-escritura-hubspot.md`). El token de la Private App **no es una entrada**: la implementación lo lee de la variable de entorno `HUBSPOT_PRIVATE_APP_TOKEN`. En «Salida (destino)», la parte derecha de cada `←` es la salida del conector.

**Conectores condicionales**: `hubspot-negocio-actualizar` exige propiedades no vacías y `hubspot-archivo-subir` una lista de documentos no vacía, y un conector de Bonita no se salta por condición; por eso el concepto de viabilidad se escribe en las ramas `11_pasarADiseno` / `12_pasarAEnEspera` / `13_registrarNoViable` (siempre lleva valor: lo elige la consultora con «viable» y lo fija el proceso con «bloqueado» y «no viable») y los adjuntos en `21_subirAdjuntos` solo si los hay (`gwXor_2`). En `30_registrarCierre`, `conn_hubspotNegocio` va a la salida de la tarea humana sin compuerta: el contrato garantiza al menos un enlace (`alMenosUnEnlace`), así que sus propiedades nunca llegan vacías.

**Conectores a la salida de una tarea humana**: corren al terminar la tarea, con los inputs del contrato y las operaciones ya aplicadas `[no verificado]` (orden contrato → operaciones → conectores de salida); por eso sus entradas leen los atributos de `preventa` que la tarea acaba de escribir. Si un conector falla, la tarea queda en fallo y lo ya enviado a HubSpot por los anteriores **no se deshace** (p. ej. adjuntos subidos sin nota): reintentar desde la administración vuelve a ejecutar todos los conectores de salida.

**Sin duplicados al reintentar** (versión 1.8, decisión de la usuaria del 2026-12-07): cada nota que crea Bonita lleva al final la referencia «Ref. Bonita: caso <caso>, tarea <instancia de la tarea>». Antes de crear una nota, `hubspot-nota-crear` lee las notas del ticket (asociaciones v4 y lectura por lote) y, si ya hay una con la misma referencia, devuelve su id y no crea otra. Un reintento de la misma tarea tiene la misma instancia, así que no duplica; una tarea nueva (la validación que vuelve tras «bloqueado») tiene otra instancia y deja su propia nota. `hubspot-archivo-subir` hace lo mismo con la nota de adjuntos: si ya existe, no vuelve a subir los archivos. Si la lectura de notas falla, se crea la nota igual (comportamiento anterior) y queda un WARN en el log. Límite conocido: si un intento subió archivos y falló antes de crear su nota, el reintento los sube otra vez y las copias del primer intento quedan en la carpeta privada `/preventa` de archivos de HubSpot, sin adjuntarse a ningún registro (no se ven en el ticket ni en el Negocio). Las propiedades del Negocio y el stage no duplican: reescribirlas deja el mismo valor.

**Regla de `conn_hubspotCarga`** (toda la decisión de a quién asignar vive en este conector, para que se pruebe en un solo sitio):

1. Candidatos: los owners de `ownerIds`, en ese orden. Si la lista está vacía, el conector falla con el mensaje «no hay consultores en el reparto» y la tarea queda en fallo. `param_consultores` se lee quitando espacios; una entrada sin «:», con owner vacío o con un owner repetido hace fallar la tarea con el mensaje «param_consultores mal formado».
2. Carga de cada candidato: **suma ponderada por prioridad** de los tickets del pipeline `pipelineId` («Mesa de preventa») cuyo propietario es ese owner y cuyo stage es uno de `stages` (búsqueda de tickets de HubSpot). No es el conteo simple: así la carga mide **capacidad** (más tickets suman más) **y prioridad** (un ticket de mayor prioridad pesa más) a la vez. El peso se lee de `hs_ticket_priority`:

   | `hs_ticket_priority` | Peso |
   |---|---|
   | `URGENT` | 4 |
   | `HIGH` | 3 |
   | `MEDIUM` | 2 |
   | `LOW` | 1 |
   | vacío / desconocido | 2 (como `MEDIUM`) |

   **El ticket que se está asignando no cuenta**: el ticket con id `ticketId` (el del caso) se excluye de la suma aunque la búsqueda lo devuelva (p. ej. si quedó a nombre de una consultora en «Solicitud recibida», «En validación» o «Asignado/En diseño» tras una corrida fallida o un reintento); si no, su dueño anterior cargaría con él y el reparto dependería de cómo quedó ese ticket y no de la carga real. Con `ticketId` vacío no se excluye nada.

   La búsqueda de HubSpot devuelve 100 tickets por página: el conector lee **todas** las páginas (siguiendo `paging.next.after`, versión 1.8; antes solo leía la primera, y con más de 100 tickets activos la carga quedaba incompleta).

   Cuando todos los tickets tienen la misma prioridad, la suma equivale al conteo (reparte por capacidad). Verificado: conteo en vivo el 2026-11-12; ponderación en vivo el 2026-11-19 (Linda HIGH+URGENT = 7 vs Viviana HIGH+LOW+LOW = 5 → el nuevo ticket va a Viviana, aunque tenga más tickets, porque su carga ponderada es menor; contar habría elegido a Linda).
3. Si un solo candidato tiene la carga mínima, ese es `ownerElegido`.
4. Si varios empatan en la mínima (versión 1.8, decisión de la usuaria del 2026-12-07: «menos tickets, luego antigüedad»): gana el que tiene **menos tickets** en esos stages (el conteo sin ponderar, con la misma exclusión del ticket que se asigna). Si siguen empatados, gana el que lleva **más tiempo sin recibir un caso** según `ownersRecientes`: primero el que no aparece (nunca recibió uno; entre varios así, el primero en el orden de `ownerIds`) y, si todos aparecen, el que aparece más atrás (su último caso es el más antiguo). Antes de la 1.8 se alternaba de forma circular a partir del último asignado.
5. **La asignación manual en HubSpot no se respeta** (decidido por la usuaria el 2026-12-07): si alguien pone propietario al ticket en HubSpot antes de que corra el caso, Bonita aplica igual esta regla y `6_actualizarTicket` lo reasigna a la consultora elegida.

**`conn_hubspotActualizar`**: un `ownerId` vacío significa «no enviar `hubspot_owner_id`» (no se borra el propietario) y, desde la versión 1.6, un `stageId` vacío significa «no enviar `hs_pipeline_stage`» (el stage no cambia); al menos uno de los dos debe venir. En `6_actualizarTicket` solo va el propietario, y es obligatorio: si el caso no tiene consultor, la expresión de `ownerId` falla y la tarea queda en fallo, en lugar de dejar el ticket sin propietario. Que `6_actualizarTicket` no escriba el stage (en lugar de escribir «Solicitud recibida» de forma explícita) es a propósito: el ticket nace en ese stage, así que no hace falta, y nunca se pisa un stage que el comercial o HubSpot hayan cambiado entre la creación y la asignación.

**Paso a «En validación» al iniciar la validación** (versión 1.6, decisión de la usuaria del 2026-11-27, ajustada el 2026-11-30): el ticket pasa de «Solicitud recibida» a «En validación» **cuando la consultora pulsa «Iniciar validación»** en el formulario de la tarea `10_validarSolicitud`, no al asignarse ni al abrir la tarea: abrirla (desde el enlace del correo o desde el portal) solo sirve para mirar; mientras el ticket siga en «Solicitud recibida» el formulario muestra el aviso «Aún no has iniciado la validación» con el botón y los campos desactivados, para que el tiempo en «En validación» empiece a contar cuando de verdad se gestiona. Lo hace el formulario `frm10ValidarSolicitud` al pulsar el botón, con `POST /API/extension/preventa/enValidacion` (`{"ticketId": …}`) de la REST API extension `preventaContexto`, del lado servidor y con el token de la Private App (nunca en el navegador). La extensión comprueba que la persona de la sesión tiene pendiente una tarea «Validar la solicitud» de un caso cuyo `preventa.ticketId` es ese ticket (si no, 403) y **solo si el stage actual es «Solicitud recibida»** (`1`) lo cambia a «En validación» (`2`); en cualquier otro stage no toca nada (idempotente: con el ticket ya en «En validación», o de vuelta tras «bloqueado» en «En espera información del lead», el formulario no muestra el botón y se trabaja directamente). Si HubSpot no responde al pulsar el botón, el formulario lo avisa, deja trabajar y reintenta el cambio justo antes de enviar. No es una tarea del pool: abrir un formulario no es un evento del motor de Bonita.

**Tickets simultáneos** (versión 1.8, decisión de la usuaria del 2026-12-07: asignar siempre según la carga real): el proceso sigue sin bloqueo transaccional; quien ordena es el **middleware**, que instancia los casos de uno en uno (cola) y no instancia el siguiente hasta que el anterior llegó a «Validar la solicitud» (ya asignado, con el propietario escrito en HubSpot) o se agotó la espera (`ESPERA_ASIGNACION_SEG`). Así cada caso lee una carga que ya incluye al anterior. Si alguien instancia casos por otra vía (desde el portal o la API, sin el middleware), dos casos a la vez pueden leer la misma carga, como antes. El historial de asignaciones no se guarda en un contador: se lee de los casos que ya tienen consultor (`findAsignadasRecientes`).

**Ticket sin Negocio** (versión 1.8, decisión de la usuaria del 2026-12-07: todo ticket debe tener Negocio): el middleware no instancia el caso de un ticket sin Negocio asociado. Lo revisa cada 15 minutos (`REINTENTO_SIN_NEGOCIO_MIN`) durante 24 horas (`PLAZO_SIN_NEGOCIO_HORAS`); si en ese tiempo le asocian un Negocio, instancia el caso; si no, deja en el ticket la nota «No se procesó: el ticket no tiene un Negocio asociado. Asocia un Negocio y crea un ticket nuevo.» y no lo vuelve a intentar.

### Mapa estado del ticket (pipeline «Mesa de preventa», id `0`)

| Stage del ticket | `stageId` | Quién lo pone | Cómo |
|---|---|---|---|
| Solicitud recibida | `1` | HubSpot, al crear el comercial el ticket | — (dispara el caso). Sigue aquí tras la asignación (`6_actualizarTicket` solo pone el propietario) |
| En validación | `2` | **Bonita**, REST API extension `preventaContexto` (`POST preventa/enValidacion`) | al pulsar la consultora «Iniciar validación» en la tarea `10_validarSolicitud`, solo desde «Solicitud recibida» (versión 1.6, ajustada el 2026-11-30; configuración propia de la extensión, `stage.recibido` y `stage.enValidacion`, con los mismos valores que `param_stageRecibido` y `param_stageEnValidacion`) |
| Asignado/En diseño | `3` | **Bonita**, `11_pasarADiseno` | al validar «viable» (`param_stageEnDiseno`) |
| En espera información del lead | `1425810257` | **Bonita**, `12_pasarAEnEspera` | al validar «bloqueado» (`param_stageEnEspera`); el Negocio queda con `concepto_viabilidad` = «Requiere más información» |
| Entregado a ventas | `1425810258` | **Bonita**, `40_entregarAVentas` | al terminar `20_disenarPropuesta` (`param_stageEntregado`); sigue aquí mientras la consultora no envía «Registrar el cierre» (`30_registrarCierre`, versión 1.7) |
| Closed | `4` | **Bonita**, `13_registrarNoViable` y `31_cerrarTicket` | automático al validar «no viable» (`param_stageCerrado`, decisión de la usuaria, 2026-11-24) y al registrar el cierre (versión 1.7, decisión de la usuaria del 2026-12-01). Antes de la 1.7 lo cerraba a mano el comercial (reunión 39:22); los casos que ya corrían en la 1.6 se siguen cerrando así |

«No viable» cierra el ticket (decisión de la usuaria, 2026-11-24), y desde la versión 1.7 también el registro del cierre: lo que muestra Bonita (el caso en `cerrada`) y lo que muestra HubSpot (el ticket en «Closed», los enlaces en el Negocio) quedan iguales. «Entregado a ventas» no cuenta en la carga del reparto: la tarea «Registrar el cierre» no pesa al asignar tickets nuevos (decisión de la usuaria del 2026-12-01). Los stages 1, 2 y 3 son además la medida de carga de `4_verificarDisponibilidad` («En espera información del lead» no cuenta, está bloqueado por el lead). «Solicitud recibida» entra en la carga desde la versión 1.6 (decisión aprobada por la usuaria el 2026-11-29; cuentan los stages 1, 2 y 3, excluidos el ticket que se asigna y el bot `88449388`): como el ticket ya no pasa a «En validación» al asignarse, un ticket asignado y todavía sin abrir sigue en el stage 1 a nombre de la consultora, y sin contarlo una consultora con diez tickets sin abrir pesaría cero. Solo cuentan los tickets cuyo propietario es una consultora del reparto (los recién creados sin asignar no tienen ese propietario).

## Process variables (insumo de construcción)

### `GestionPreventa` 1.8

| Variable | Tipo | Valor por defecto | Transitoria | Justificación (compuerta, conector o transición que la necesita) |
|---|---|---|---|---|
| `ownerElegido` | TEXT | — | no | salida de `conn_hubspotCarga`; la leen `5_asignarConsultor` y el actor filter `filtroConsultoraDelCaso` |

## Documentos del proceso

### `GestionPreventa` 1.8

| Documento | Múltiple | Tarea que lo aporta | Tareas que lo leen | Fuente en §12 |
|---|---|---|---|---|
| `adjuntosPropuesta` | sí | `20_disenarPropuesta` | `21_subirAdjuntos` (`conn_hubspotArchivos`, que los sube al Negocio en HubSpot) | plan v2 paso 4 (adjuntos) |

## Verificaciones de diseño (las revisa el gate)

- [x] Toda actividad del carril del orquestador del insumo tiene fila en el inventario (`A03`, `A04`, `A05`, `A06`, `A40`), más las tareas de la v2 (`10`, `11`, `12`, `13`, `20`, `21`) y las de la versión 1.7 (`30`, `31`).
- [x] Ninguna lane con dos tareas humanas consecutivas (`10` y `20` están separadas por `gwXor_1` y `11_pasarADiseno`; `20` y `30`, por `gwXor_2` y `40_entregarAVentas`).
- [x] Toda compuerta con todas sus salidas y una por defecto.
- [x] Toda transición condicional nombra la variable que la evalúa.
- [x] Toda tarea humana tiene su `ctr_*` reservado.
- [x] Toda tarea de servicio cita un conector con su modo.

## Pendientes de definición

- ~~**Empate de carga**~~: resuelto en la versión 1.8 (decisión de la usuaria del 2026-12-07): menos tickets y, después, quien lleva más tiempo sin recibir un caso (punto 4 de `conn_hubspotCarga`).
- ~~**Ticket ya asignado a mano**~~: decidido el 2026-12-07: no se respeta; Bonita aplica la regla de carga y lo reasigna (punto 5 de `conn_hubspotCarga`).
- **Ticket con varios Negocios**: `hubspot-ticket-leer` toma el primero asociado; si no hay ninguno, `dealId` queda vacío y los conectores del Negocio dejan la tarea en fallo `[no verificado]`.
- ~~**Ticket sin Negocio asociado**~~: decidido el 2026-12-07: todo ticket debe tener Negocio; el middleware espera el Negocio 24 horas y, si no llega, deja una nota en el ticket sin abrir el caso (ver «Ticket sin Negocio»). Un caso abierto a mano sin el middleware puede seguir llegando con `dealId` vacío.
- ~~**Reintentos de conectores de salida**~~: resuelto en la versión 1.8 (ver «Sin duplicados al reintentar»), con el límite de los archivos huérfanos de un intento que falló antes de crear su nota.
- **Ticket cerrado en HubSpot con el caso abierto**: si el comercial cierra el ticket mientras la tarea está en Bonita, nada lo detecta (antes lo avisaba el middleware a la tarea de espera, retirada en la v2). Lo detectaría la reconciliación, que todavía no existe. **Se implementa al desplegar en el servidor** (decisión de la usuaria del 2026-12-07: no se olvida; queda en la lista de despliegue, `docs/08-construccion/despliegue-servidor.md`). Desde la versión 1.7 hay un caso cubierto: si al abrir «Registrar el cierre» el ticket ya está «Closed», el formulario lo avisa y deja registrar los enlaces.
- **Versión de la API de HubSpot**: `/crm/v3/objects/tickets` y `/crm/objects/2026-09/tickets` respondieron 200 el 2026-11-12. Se usa la primera; la ruta es parámetro.
- **URL pública de Bonita para el enlace del correo** (versión 1.5): `param_bonitaUrlBase` vale `http://localhost:8080/bonita` en los tres entornos hasta que exista la dirección pública del servidor; el botón del correo solo abre la tarea desde la máquina del servidor. Cuando exista, se cambia el parámetro y se vuelve a poner en la plantilla el bloque «Si el botón no abre, copia este enlace: …», retirado por ahora (decisión de la usuaria, 2026-11-26).
- **Job de reconciliación diaria** Bonita vs HubSpot (arquitectura acordada el 2026-11-11): sigue sin decidirse dónde vive.
