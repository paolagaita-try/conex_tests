---
actualizado: 2026-12-07
capa: 2
motor: Bonita
deriva_de: docs/07-bonita/bpmn.md, docs/07-bonita/bdm.md, docs/07-bonita/insumo-preventa/reunion-socializacion.md, docs/08-construccion/plan-v2-bonita-first.md
total_contratos: 4
---

# Capa 2 — Contratos y operaciones — Gestión de Preventa

> Fuente: `bpmn.md`, la reunión de socialización y la decisión «Bonita-first» del 2026-11-24. Cuatro contratos: el de instanciación (lo cumple el middleware por la API al crearse un ticket) y los de las tres tareas humanas de la consultora asignada (`10_validarSolicitud`, `20_disenarPropuesta` y, desde la versión 1.7, `30_registrarCierre`), que se cumplen desde formularios de Bonita.

## Convenciones

- **ID de contrato**: `ctr_instanciacion` y `ctr_<id-tarea>` (reservados en `bpmn.md`).
- **Tipo de input**: `TEXT` o `FILE` (tipos de contrato de Bonita 2026.2).
- **Destino**: el atributo del objeto de negocio (`Objeto.atributo`), la process variable (`pv <variable>`) o el documento (`doc. <documento>`) que la operación escribe con ese input.
- **Constraint**: expresión sobre los inputs, con nombre y mensaje; su Groovy va en `docs/08-construccion/expresiones.md` (`ctr_<contrato>.<constraint>`).
- **Operación**: igual a la plantilla de persistencia `asignacion-directa` de `bdm.md` salvo los literales indicados. Un destino escrito por un script lleva su marca (`op_<tarea>.<atributo>`).
- **Datos de solo lectura de los formularios**: no son inputs. Lo del caso sale de `Preventa`; lo del CRM (ticket, Negocio, empresa, contactos, owner) de la REST API extension `preventaContexto` (`matriz-formularios.md`).

## Contrato de instanciación — `ctr_instanciacion`

### `GestionPreventa` 1.8

Formulario asociado (capa 3): `frm_instanciacion` (`No form`). Fuente: el middleware instancia el caso por la API REST al recibir el webhook `ticket.creation` de HubSpot.

| Input | Tipo | Múltiple | Obligatorio | Hijos (si COMPLEX) | Destino | Fuente (Tarea de Proceso → Entradas) |
|---|---|---|---|---|---|---|
| `ticketId` | TEXT | no | sí | — | `Preventa.ticketId` | webhook `ticket.creation` → identificador del ticket |

| Constraint | Expresión (lenguaje natural o Groovy) | Mensaje de error | AC que la origina |
|---|---|---|---|
| `ticketId_presente` | ticketId no está vacío | El identificador del ticket es obligatorio | insumo `A02` (ticket de preventa creado) |

Operaciones al instanciar: según plantilla `asignacion-directa` con literales: `Preventa.estado` = `recibida`; por script, `Preventa.fechaRecepcion` ← `la fecha y hora actuales` (`op_instanciacion.fechaRecepcion`); crea `Preventa` con el `ticketId` del input. La idempotencia por ticket se apoya en la unique constraint de `Preventa.ticketId`: se espera que un segundo caso del mismo ticket falle al instanciar. `[no verificado]` en ejecución; el middleware recibiría un error genérico, así que además debe evitar reenviar un ticket ya instanciado.

## Contratos de tarea humana

### `ctr_10_validarSolicitud` — Validar la solicitud

- **Tarea** (`bpmn.md`): `10_validarSolicitud`, actor Consultora (solo la consultora asignada, actor filter `filtroConsultoraDelCaso`).
- **Formulario asociado** (capa 3): `frm_10_validarSolicitud` (Svelte).
- **Tarea de Proceso**: plan v2 paso 3; insumo `A07` (analizar requerimiento) y `A38` (validar viabilidad).
- **Δestado**: `asignada` o `bloqueada` → `validada`, `bloqueada` o `noViable`.

| Input | Tipo | Múltiple | Obligatorio | Hijos (si COMPLEX) | Destino | Fuente (T-… → Entradas / Salidas) |
|---|---|---|---|---|---|---|
| `resultado` | TEXT | no | sí | — | `Preventa.resultadoValidacion` | consultora → `viable`, `bloqueado` (falta información del lead) o `no_viable` |
| `conceptoViabilidad` | TEXT | no | no | — | — (solo lectura: lo lee `op_10_validarSolicitud.conceptoViabilidad`, que escribe `Preventa.conceptoViabilidad`) | consultora → con «viable», «Aprobado (Viable)» o «Aprobado con Condiciones» (opciones de la propiedad `concepto_viabilidad` del Negocio, enumeración de HubSpot; valor interno = etiqueta); con «bloqueado» o «no viable» va vacío y lo fija el proceso |
| `notaValidacion` | TEXT | no | sí | — | `Preventa.notaValidacion` | consultora → nota (texto largo) que queda en el ticket y el Negocio |
| `supuestos` | TEXT | no | no | — | `Preventa.supuestos` | consultora → supuestos de la validación; con «Aprobado con Condiciones» son las condiciones y son obligatorios |

| Constraint | Expresión | Mensaje de error | AC que la origina |
|---|---|---|---|
| `resultado_valido` | resultado es viable, bloqueado o no_viable | El resultado debe ser viable, bloqueado o no viable | plan v2 paso 3 (compuerta de validación) |
| `notaValidacion_presente` | notaValidacion no está vacía | La nota de validación es obligatoria | plan v2 paso 3 (nota de validación en ticket y Negocio) |
| `conceptoViabilidad_viable` | si resultado es viable, conceptoViabilidad es Aprobado (Viable) o Aprobado con Condiciones | Si la solicitud es viable, el concepto debe ser Aprobado (Viable) o Aprobado con Condiciones | versión 1.4 (reglas del concepto de viabilidad, aprobadas por la usuaria el 2026-11-25) |
| `conceptoViabilidad_bloqueado` | si resultado es bloqueado, conceptoViabilidad está vacío o es Requiere más información | Si la solicitud está bloqueada, el concepto lo fija el proceso (Requiere más información) | versión 1.4; camino «bloqueado» |
| `conceptoViabilidad_noViable` | si resultado es no_viable, conceptoViabilidad está vacío o es No Viable (Rechazado) | Si la solicitud no es viable, el concepto lo fija el proceso (No Viable (Rechazado)) | versión 1.4; camino «no viable» (cerrado por viabilidad) |
| `supuestos_siCondiciones` | si conceptoViabilidad es Aprobado con Condiciones, supuestos no está vacío | Si el concepto es Aprobado con Condiciones, escriba las condiciones en los supuestos | versión 1.4 (las condiciones quedan en la nota de HubSpot) |

**Datos de solo lectura que el formulario consulta** (no son inputs): `Preventa` (ticket, asunto, consultor, validación anterior si hubo bloqueo) y, por `preventaContexto`, el ticket, el Negocio, la empresa, los contactos y el owner.

**Operaciones**: plantilla `asignacion-directa`; literales: ninguno; escribe `Preventa.resultadoValidacion`, `Preventa.notaValidacion`, `Preventa.supuestos`; por script, `Preventa.conceptoViabilidad` ← `Requiere más información si resultado es bloqueado, No Viable (Rechazado) si es no_viable, si no el input conceptoViabilidad` (`op_10_validarSolicitud.conceptoViabilidad`); por script, `Preventa.estado` ← `validada si resultado es viable, bloqueada si es bloqueado, si no noViable` (`op_10_validarSolicitud.estado`); por script, `Preventa.fechaValidacion` ← `la fecha y hora actuales` (`op_10_validarSolicitud.fechaValidacion`); no actualiza process variables (`gwXor_1` lee `Preventa.resultadoValidacion`). Desviación de la plantilla: ninguna.

**Conectores a la salida** (`bpmn.md`): `conn_hubspotNota` (nota en ticket y Negocio, con el concepto y, si es «Aprobado con Condiciones», las condiciones). El `concepto_viabilidad` en el Negocio y el cambio de stage los hacen `11_pasarADiseno`, `12_pasarAEnEspera` o `13_registrarNoViable` según la compuerta.

### `ctr_20_disenarPropuesta` — Diseñar la propuesta

- **Tarea** (`bpmn.md`): `20_disenarPropuesta`, actor Consultora (solo la consultora asignada, actor filter `filtroConsultoraDelCaso`).
- **Formulario asociado** (capa 3): `frm_20_disenarPropuesta` (Svelte).
- **Tarea de Proceso**: plan v2 paso 4; insumo `A15`–`A18` (artefactos de la propuesta).
- **Δestado**: `validada` → `propuestaDisenada`.

| Input | Tipo | Múltiple | Obligatorio | Hijos (si COMPLEX) | Destino | Fuente (T-… → Entradas / Salidas) |
|---|---|---|---|---|---|---|
| `valoracionOperaciones` | TEXT | no | sí | — | `Preventa.valoracionOperaciones` | consultora → propiedad `valoracion_operaciones` del Negocio (enlace al documento de la valoración; HubSpot responde 400 `INVALID_URL` si no es una URL) |
| `urlPptaPreventa` | TEXT | no | sí | — | `Preventa.urlPptaPreventa` | consultora → propiedad `url_ppta_preventa` del Negocio (URL de la presentación) |
| `linkRepoPreventa` | TEXT | no | sí | — | `Preventa.linkRepoPreventa` | consultora → propiedad `link_repo_preventa` del Negocio (URL del repositorio) |
| `notaPropuesta` | TEXT | no | no | — | `Preventa.notaPropuesta` | consultora → nota de la propuesta |
| `adjuntos` | FILE | sí | no | — | doc. `adjuntosPropuesta` | consultora → documentos de la propuesta (varios) que se suben al Negocio |

| Constraint | Expresión | Mensaje de error | AC que la origina |
|---|---|---|---|
| `valoracionOperaciones_valida` | valoracionOperaciones empieza por http:// o https:// | La valoración de operaciones debe ser un enlace que empiece por http:// o https:// | plan v2 paso 4 (cuatro artefactos del Negocio); versión 1.3 (`valoracion_operaciones` es una URL en HubSpot) |
| `urlPptaPreventa_valida` | urlPptaPreventa empieza por http:// o https:// | La URL de la propuesta debe empezar por http:// o https:// | plan v2 paso 4 |
| `linkRepoPreventa_valido` | linkRepoPreventa empieza por http:// o https:// | El enlace al repositorio debe empezar por http:// o https:// | plan v2 paso 4 |

**Datos de solo lectura que el formulario consulta** (no son inputs): `Preventa` (incluida la validación: resultado, concepto, nota y supuestos) y, por `preventaContexto`, el ticket, el Negocio, la empresa, los contactos y el owner.

**Operaciones**: plantilla `asignacion-directa`; literales: `Preventa.estado` = `propuestaDisenada`; escribe `Preventa.valoracionOperaciones`, `Preventa.urlPptaPreventa`, `Preventa.linkRepoPreventa`, `Preventa.notaPropuesta` y el documento `adjuntosPropuesta`; por script, `Preventa.fechaPropuesta` ← `la fecha y hora actuales` (`op_20_disenarPropuesta.fechaPropuesta`); por script, `Preventa.cantidadAdjuntos` ← `el número de adjuntos del input adjuntos, 0 si no hay` (`op_20_disenarPropuesta.cantidadAdjuntos`); no actualiza process variables. Desviación de la plantilla: ninguna.

**Conectores a la salida** (`bpmn.md`): `conn_hubspotNegocio` (las cuatro propiedades: `concepto_viabilidad`, `valoracion_operaciones`, `url_ppta_preventa`, `link_repo_preventa`) y `conn_hubspotNota`. Los adjuntos los sube `21_subirAdjuntos` si los hay (`gwXor_2`); el stage «Entregado a ventas» lo pone `40_entregarAVentas`, y después llega a la misma consultora `30_registrarCierre` (versión 1.7).

### `ctr_30_registrarCierre` — Registrar el cierre

- **Tarea** (`bpmn.md`): `30_registrarCierre`, actor Consultora (solo la consultora asignada, actor filter `filtroConsultoraDelCaso`: la misma que validó y diseñó).
- **Formulario asociado** (capa 3): `frm_30_registrarCierre` (Svelte).
- **Tarea de Proceso**: versión 1.7, decisión de la usuaria del 2026-12-01 (registrar el cierre con los enlaces de video y de documentación).
- **Δestado**: ninguno en la tarea (`entregadaAVentas` sigue); `31_cerrarTicket` lo pasa a `cerrada` después de cerrar el ticket.

| Input | Tipo | Múltiple | Obligatorio | Hijos (si COMPLEX) | Destino | Fuente (T-… → Entradas / Salidas) |
|---|---|---|---|---|---|---|
| `linkVideo` | TEXT | no | no | — | `Preventa.linkVideo` | consultora → enlace al video del cierre; va al Negocio en `documentacion_adicional` (mapeo provisional, `bpmn.md` › Registrar el cierre) |
| `linkDocumentacion` | TEXT | no | no | — | `Preventa.linkDocumentacion` | consultora → enlace a la documentación del cierre; va al Negocio en `documentacion_tecnica` (mapeo provisional) |

| Constraint | Expresión | Mensaje de error | AC que la origina |
|---|---|---|---|
| `alMenosUnEnlace` | linkVideo o linkDocumentacion no está vacío (sin contar los espacios) | Registre al menos un enlace: el de video o el de documentación | versión 1.7 (no se puede enviar con los dos vacíos; decisión de la usuaria, 2026-12-01) |
| `linkVideo_valido` | linkVideo está vacío o es un enlace que empieza por http:// o https:// y no tiene espacios | El link de video debe ser un enlace que empiece por http:// o https:// | versión 1.7; `documentacion_adicional` es una URL en HubSpot (400 `INVALID_URL` si no lo es) |
| `linkDocumentacion_valido` | linkDocumentacion está vacío o es un enlace que empieza por http:// o https:// y no tiene espacios | El link de documentación debe ser un enlace que empiece por http:// o https:// | versión 1.7; `documentacion_tecnica` es una URL en HubSpot |

**Datos de solo lectura que el formulario consulta** (no son inputs): `Preventa` (incluidos los artefactos de la propuesta) y, por `preventaContexto`, el ticket (con su estado real: si ya está «Closed», el formulario lo avisa y deja enviar), el Negocio (los valores iniciales de los dos enlaces salen de `documentacion_adicional` y `documentacion_tecnica`), la empresa, los contactos y el owner.

**Operaciones**: plantilla `asignacion-directa`; literales: ninguno; escribe `Preventa.linkVideo` y `Preventa.linkDocumentacion`; no actualiza process variables. El estado y la fecha de cierre los escribe `31_cerrarTicket`, después de cerrar el ticket. Desviación de la plantilla: ninguna.

**Conectores a la salida** (`bpmn.md`): `conn_hubspotNegocio` (solo los enlaces no vacíos, en `documentacion_adicional` y `documentacion_tecnica`). Sin nota en HubSpot (decisión de la usuaria). El stage «Closed» lo pone `31_cerrarTicket`.

## Operaciones de tareas de servicio y script

| Tarea | Conector | Operaciones (plantilla / literales) | Escribe | Process variables |
|---|---|---|---|---|
| `3_consultarTicket` | `conn_hubspotLeer` | `asignacion-directa` / ninguno; las salidas del conector escriben los datos del ticket (`bpmn.md` → Conectores por tarea) | `Preventa.asunto`, `Preventa.dealId` | — |
| `4_verificarDisponibilidad` | `conn_hubspotCarga` | `asignacion-directa` / ninguno; la salida del conector escribe la process variable (`bpmn.md` → Conectores por tarea) | — | `ownerElegido` |
| `5_asignarConsultor` | — | `asignacion-directa` / `Preventa.estado` = `asignada`; script `Preventa.consultorOwnerId` ← `el valor de la process variable ownerElegido` (`op_5_asignarConsultor.consultorOwnerId`); script `Preventa.consultor` ← `el nombre que param_consultores da al owner de la process variable ownerElegido` (`op_5_asignarConsultor.consultor`); script `Preventa.fechaAsignacion` ← `la fecha y hora actuales` (`op_5_asignarConsultor.fechaAsignacion`) | `Preventa.estado`, `Preventa.consultorOwnerId`, `Preventa.consultor`, `Preventa.fechaAsignacion` | — |
| `6_actualizarTicket` | `conn_hubspotActualizar` | — (sin escritura) | — | — |
| `11_pasarADiseno` | `conn_hubspotActualizar`, `conn_hubspotNegocio` | — (sin escritura) | — | — |
| `12_pasarAEnEspera` | `conn_hubspotActualizar`, `conn_hubspotNegocio` | — (sin escritura) | — | — |
| `13_registrarNoViable` | `conn_hubspotNegocio`, `conn_hubspotActualizar` | — (sin escritura) | — | — |
| `21_subirAdjuntos` | `conn_hubspotArchivos` | — (sin escritura) | — | — |
| `40_entregarAVentas` | `conn_hubspotActualizar` | `asignacion-directa` / `Preventa.estado` = `entregadaAVentas`; script `Preventa.fechaEntrega` ← `la fecha y hora actuales` (`op_40_entregarAVentas.fechaEntrega`) | `Preventa.estado`, `Preventa.fechaEntrega` | — |
| `31_cerrarTicket` | `conn_hubspotActualizar` | `asignacion-directa` / `Preventa.estado` = `cerrada`; script `Preventa.fechaCierre` ← `la fecha y hora actuales` (`op_31_cerrarTicket.fechaCierre`). El conector va a la entrada: las operaciones corren después de cerrar el ticket, así que el caso solo queda `cerrada` si HubSpot aceptó el cambio | `Preventa.estado`, `Preventa.fechaCierre` | — |

Los scripts de `5_asignarConsultor` leen solo la process variable `ownerElegido` y el reloj: ninguno depende de lo que escribe otro.

## Matriz tarea ↔ contrato ↔ formulario (la revisa el gate)

| Tarea humana | Contrato | Formulario (capa 3) | Inputs | Constraints |
|---|---|---|---|---|
| (instanciación) | `ctr_instanciacion` | `frm_instanciacion` | 1 | 1 |
| `10_validarSolicitud` | `ctr_10_validarSolicitud` | `frm_10_validarSolicitud` | 4 | 6 |
| `20_disenarPropuesta` | `ctr_20_disenarPropuesta` | `frm_20_disenarPropuesta` | 5 | 3 |
| `30_registrarCierre` | `ctr_30_registrarCierre` | `frm_30_registrarCierre` | 2 | 3 |

## Cobertura de las reglas de validación de los AC

| Tarea de Proceso | Regla del AC | Cubierta por | Tipo |
|---|---|---|---|
| `A02` | Un ticket genera un solo caso | unique constraint `Preventa.ticketId` (rechazo del duplicado `[no verificado]` en ejecución) | BDM |
| `A04`, `A05` | El ticket se asigna a quien tiene menor carga ponderada en «Solicitud recibida», «En validación» y «Asignado/En diseño» (los tres desde la versión 1.6; aprobado por la usuaria el 2026-11-29; sin contar el ticket que se asigna ni el bot `88449388`) | `conn_hubspotCarga` (regla completa en `bpmn.md` → Conectores por tarea) | tarea de servicio |
| `A06` | Al asignar, el ticket queda con propietario y **sigue en «Solicitud recibida»** (versión 1.6, decisión de la usuaria del 2026-11-27) | `conn_hubspotActualizar` en `6_actualizarTicket` (sin `stageId`) | tarea de servicio |
| decisión de la usuaria, 2026-11-27 (ajustada el 2026-11-30) | El ticket pasa a «En validación» solo cuando la consultora pulsa «Iniciar validación» en «Validar la solicitud» (abrir la tarea no lo cambia), y solo desde «Solicitud recibida» | REST API extension `preventaContexto`, `POST preventa/enValidacion` (lo llama `frm10ValidarSolicitud` al pulsar el botón) | REST API extension |
| plan v2 paso 3 | La validación solo concluye viable, bloqueado o no viable, siempre con nota | `resultado_valido`, `notaValidacion_presente` | constraint de contrato |
| versión 1.4 | Viable admite solo «Aprobado (Viable)» o «Aprobado con Condiciones»; «Aprobado con Condiciones» exige las condiciones (supuestos) | `conceptoViabilidad_viable`, `supuestos_siCondiciones` | constraint de contrato |
| versión 1.4 | Bloqueado escribe «Requiere más información» y no viable «No Viable (Rechazado)» en el Negocio, sin que la consultora los elija | `conceptoViabilidad_bloqueado`, `conceptoViabilidad_noViable`, `op_10_validarSolicitud.conceptoViabilidad`, `12_pasarAEnEspera` y `13_registrarNoViable` (`conn_hubspotNegocio`) | constraint de contrato, operación y tarea de servicio |
| plan v2 paso 3; versión 1.7 | Solo la consultora asignada ve y hace la validación, el diseño y el registro del cierre | actor filter `filtroConsultoraDelCaso` | asignación |
| plan v2 paso 3 | Viable → «Asignado/En diseño»; bloqueado → «En espera información del lead» y vuelve a validar | `gwXor_1`, `11_pasarADiseno`, `12_pasarAEnEspera` | flujo y tarea de servicio |
| plan v2 paso 3 (decisión de la usuaria, 2026-11-24) | No viable → nota «Cerrado por viabilidad: …» y ticket a «Closed» | `conn_hubspotNota` en `10_validarSolicitud` y `13_registrarNoViable` | tarea de servicio |
| plan v2 paso 4; versión 1.3 | La valoración de operaciones y las URLs de los artefactos son enlaces | `valoracionOperaciones_valida`, `urlPptaPreventa_valida`, `linkRepoPreventa_valido` | constraint de contrato |
| `A40` | Con la propuesta diseñada, el ticket pasa a «Entregado a ventas» y la misma consultora recibe «Registrar el cierre» | `conn_hubspotActualizar` en `40_entregarAVentas`; `30_registrarCierre` | tarea de servicio y tarea humana |
| versión 1.7 (decisión de la usuaria, 2026-12-01) | No se registra el cierre con los dos enlaces vacíos; cada enlace escrito es una URL http(s) | `alMenosUnEnlace`, `linkVideo_valido`, `linkDocumentacion_valido` | constraint de contrato |
| versión 1.7 (decisión de la usuaria, 2026-12-01) | Al registrar el cierre, los enlaces no vacíos van al Negocio (`documentacion_adicional`, `documentacion_tecnica`) y el ticket pasa a «Closed»; sin nota | `conn_hubspotNegocio` en `30_registrarCierre`; `conn_hubspotActualizar` en `31_cerrarTicket` | tarea humana y tarea de servicio |

## Pendientes de definición

- **Tamaño y tipo de los adjuntos**: sin límite en el contrato; el límite de subida de Bonita y el de la API de archivos de HubSpot aplican `[no verificado]`.
