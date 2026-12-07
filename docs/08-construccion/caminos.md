# Caminos del journey — Gestión de Preventa

Tres caminos por la compuerta `gwXor_1` (v2 «Bonita-first», pool 1.8). El middleware (usuario técnico `ofelia.bot`) instancia el caso; las tareas de servicio (3, 4, 6, 11, 12, 13, 21, 40 y 31) y los conectores de salida corren solos contra el **mock** (`mock.json`, puerto 8099). Las tareas humanas las hace la consultora que eligió el reparto (con la carga del mock, `linda.lozano`); el actor filter `filtroConsultoraDelCaso` no se las ofrece a `viviana.velasquez`. Nunca se toca HubSpot real. Desde la versión 1.7 los caminos que llegan a «Entregado a ventas» siguen con la tercera tarea humana, «Registrar el cierre» (`30_registrarCierre`), de la misma consultora: un camino la envía solo con el link de video y el otro solo con el de documentación, y los dos terminan en `fin_cerrada` con el caso `cerrada` (Bonita escribe el enlace en el Negocio y pasa el ticket a «Closed», `4`). Los rechazos del contrato de esa tarea (los dos enlaces vacíos, un enlace que no es URL) no se expresan como paso del journey: se prueban aparte contra el runtime. Desde la versión 1.5 cada tarea humana nueva avisa por correo a la consultora asignada (`conn_correoTarea`); el journey lo comprueba con el SMTP de prueba (`localhost:2525`, `param_smtpPuerto` de Local) en **Correos esperados**.

## Camino `entregada`

La consultora valida «viable», Bonita pasa el ticket a «Asignado/En diseño», la consultora diseña la propuesta con un adjunto (Bonita lo sube al Negocio) y Bonita lo pasa a «Entregado a ventas». La misma consultora registra el cierre **solo con el link de video** (el de documentación va vacío): Bonita lo escribe en el Negocio (`documentacion_adicional`) y pasa el ticket a «Closed».

- **Fin esperado**: `fin_cerrada`
- **Salidas cubiertas**: `gwXor_1→11_pasarADiseno`; `gwXor_2→21_subirAdjuntos`

| Paso | Tarea | Usuario | Payload |
|---|---|---|---|
| 1 | (instanciación) | ofelia.bot | `{"ticketId": "T-001"}` |
| 2 | (no ve `10_validarSolicitud`) | viviana.velasquez | — |
| 3 | `10_validarSolicitud` | linda.lozano | `{"resultado": "viable", "conceptoViabilidad": "Aprobado (Viable)", "notaValidacion": "Requerimiento claro; se valida.", "supuestos": "Cliente entrega muestras"}` |
| 4 | `20_disenarPropuesta` | linda.lozano | `{"valoracionOperaciones": "https://example.com/valoracion", "urlPptaPreventa": "https://example.com/ppta", "linkRepoPreventa": "https://example.com/repo", "notaPropuesta": "Propuesta lista", "adjuntos": [{"$archivo": "propuesta.pdf"}]}` |
| 5 | (no ve `30_registrarCierre`) | viviana.velasquez | — |
| 6 | `30_registrarCierre` | linda.lozano | `{"linkVideo": "https://example.com/video-cierre", "linkDocumentacion": null}` |

| Atributo | Valor esperado |
|---|---|
| `preventa.estado` | `cerrada` |
| `preventa.linkVideo` | `https://example.com/video-cierre` |
| `preventa.consultorOwnerId` | `89450376` |
| `preventa.consultor` | `Linda` |
| `preventa.asunto` | `Preventa cliente ACME` |
| `preventa.resultadoValidacion` | `viable` |
| `preventa.urlPptaPreventa` | `https://example.com/ppta` |
| `preventa.conceptoViabilidad` | `Aprobado (Viable)` |
| `preventa.valoracionOperaciones` | `https://example.com/valoracion` |
| `preventa.cantidadAdjuntos` | `1` |

**Correos esperados**:

| Asunto contiene | Para | CC |
|---|---|---|
| `Nueva tarea de Preventa: Validar la solicitud` | `linda.lozano@trycore.com` | — |
| `Nueva tarea de Preventa: Diseñar la propuesta` | `linda.lozano@trycore.com` | — |
| `Nueva tarea de Preventa: Registrar el cierre` | `linda.lozano@trycore.com` | — |

## Camino `bloqueada`

La consultora valida «bloqueado» (falta información del lead): Bonita fija el concepto «Requiere más información», lo escribe en el Negocio con la nota de lo que falta, pasa el ticket a «En espera información del lead» y la validación vuelve a la misma consultora, que la concluye «viable» con «Aprobado con Condiciones» (las condiciones van en los supuestos) y sigue hasta la entrega sin adjuntos. La misma consultora registra el cierre **solo con el link de documentación** (el de video va vacío): Bonita lo escribe en el Negocio (`documentacion_tecnica`) y pasa el ticket a «Closed».

- **Fin esperado**: `fin_cerrada`
- **Salidas cubiertas**: `gwXor_1→12_pasarAEnEspera`; `gwXor_1→11_pasarADiseno`; `gwXor_2→40_entregarAVentas`

| Paso | Tarea | Usuario | Payload |
|---|---|---|---|
| 1 | (instanciación) | ofelia.bot | `{"ticketId": "T-003"}` |
| 2 | `10_validarSolicitud` | linda.lozano | `{"resultado": "bloqueado", "conceptoViabilidad": "", "notaValidacion": "Falta el volumen de documentos.", "supuestos": ""}` |
| 3 | `10_validarSolicitud` | linda.lozano | `{"resultado": "viable", "conceptoViabilidad": "Aprobado con Condiciones", "notaValidacion": "El lead completó la información.", "supuestos": "El cliente entrega el volumen real antes del diseño"}` |
| 4 | `20_disenarPropuesta` | linda.lozano | `{"valoracionOperaciones": "https://example.com/valoracion2", "urlPptaPreventa": "https://example.com/ppta2", "linkRepoPreventa": "https://example.com/repo2", "notaPropuesta": "", "adjuntos": []}` |
| 5 | `30_registrarCierre` | linda.lozano | `{"linkVideo": "", "linkDocumentacion": "https://example.com/documentacion-cierre"}` |

| Atributo | Valor esperado |
|---|---|
| `preventa.estado` | `cerrada` |
| `preventa.linkDocumentacion` | `https://example.com/documentacion-cierre` |
| `preventa.resultadoValidacion` | `viable` |
| `preventa.notaValidacion` | `El lead completó la información.` |
| `preventa.conceptoViabilidad` | `Aprobado con Condiciones` |
| `preventa.supuestos` | `El cliente entrega el volumen real antes del diseño` |

**Correos esperados**:

| Asunto contiene | Para | CC |
|---|---|---|
| `Nueva tarea de Preventa: Validar la solicitud` | `linda.lozano@trycore.com` | — |
| `Nueva tarea de Preventa: Validar la solicitud` | `linda.lozano@trycore.com` | — |
| `Nueva tarea de Preventa: Diseñar la propuesta` | `linda.lozano@trycore.com` | — |
| `Nueva tarea de Preventa: Registrar el cierre` | `linda.lozano@trycore.com` | — |

## Camino `noViable`

La consultora valida «no viable» sin elegir concepto: queda la nota en HubSpot, Bonita fija y escribe «No Viable (Rechazado)» en el Negocio y pasa el ticket a «Closed» (`4`): cerrado por viabilidad (decisión de la usuaria, 2026-11-24); la nota empieza por «Cerrado por viabilidad:».

- **Fin esperado**: `fin_noViable`
- **Salidas cubiertas**: `gwXor_1→13_registrarNoViable`

| Paso | Tarea | Usuario | Payload |
|---|---|---|---|
| 1 | (instanciación) | ofelia.bot | `{"ticketId": "T-002"}` |
| 2 | `10_validarSolicitud` | linda.lozano | `{"resultado": "no_viable", "conceptoViabilidad": "", "notaValidacion": "No aplica a DocFly ni Oriuno.", "supuestos": ""}` |

| Atributo | Valor esperado |
|---|---|
| `preventa.estado` | `noViable` |
| `preventa.consultorOwnerId` | `89450376` |
| `preventa.consultor` | `Linda` |
| `preventa.resultadoValidacion` | `no_viable` |
| `preventa.conceptoViabilidad` | `No Viable (Rechazado)` |

**Correos esperados**:

| Asunto contiene | Para | CC |
|---|---|---|
| `Nueva tarea de Preventa: Validar la solicitud` | `linda.lozano@trycore.com` | — |
