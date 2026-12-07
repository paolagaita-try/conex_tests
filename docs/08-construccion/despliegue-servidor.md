# Lista de despliegue en el servidor

Lo que hay que hacer (o comprobar) al desplegar Gestión de Preventa en el servidor de la empresa, además de instalar el
bundle o la aplicación. Nada de esto se ve en el entorno local de pruebas; por eso está escrito aquí.

## 1. Caché del tema (decisión de la usuaria del 2026-12-07)

**Problema.** Bonita sirve las aplicaciones (`/bonita/apps/*`) con su filtro `CustomPageCacheFilter`, que manda
`Cache-Control: max-age=36000` (10 horas) y ningún `ETag`. Tras desplegar un tema nuevo, el navegador de cada persona
siguió mostrando el estilo viejo hasta 10 horas. Los formularios no tienen el problema: Vite les pone un hash en el
nombre de cada fichero.

**Solución.** Activar el `excludePattern` del filtro (viene comentado en el `web.xml` de Bonita) con su valor por
defecto más el tema por sus dos rutas: `apps/<app>/theme/…` (el marco de la aplicación) y
`portal/resource/app/<app>/<página>/theme/…` (lo que carga cada página dentro de su marco):

```xml
<init-param>
    <param-name>excludePattern</param-name>
    <param-value>^/(bonita/)?(?:(apps/.+/$)|(portal/resource/.+/content/$)|(portal/custom-page/.+/$)|(portal/custom-page/API/)|(apps/[^/]+/theme/.*)|(portal/resource/app/[^/]+/[^/]+/theme/.*))</param-value>
</init-param>
```

- **Con el bundle del proyecto** (`mvn clean install -Pbundle`): ya va aplicado. Lo hace la ejecución `cache-del-tema`
  de `bonita-project/app/pom.xml`; si una versión nueva de Bonita cambia el `web.xml` y no encuentra el bloque, el
  build falla en lugar de empaquetar sin el parche.
- **En un Bonita ya instalado**: editar `server/webapps/bonita/WEB-INF/web.xml`, en el `<filter>` de
  `CustomPageCacheFilter` (no en el de `CacheFilter`, que va antes), quitar el comentario del `init-param`
  `excludePattern` y poner el valor de arriba. Reiniciar Bonita.
- **Comprobar**: con sesión iniciada, `GET /bonita/apps/hubspotBonita/theme/theme.css` y
  `GET /bonita/portal/resource/app/hubspotBonita/portalTareas/theme/theme.css` ya no deben traer
  `Cache-Control: max-age=36000`; un fichero con hash de una página (p. ej. `…/portalTareas/content/js/index-*.js`)
  sí, y está bien: cambia de nombre en cada versión.
- **Ojo al actualizar Bonita**: una actualización reemplaza el `web.xml`; hay que volver a aplicar el parche.

## 2. Reconciliación del cierre manual en HubSpot (pendiente, se implementa aquí)

Decisión de la usuaria del 2026-12-07: **se implementa al desplegar en el servidor, no se olvida.** Si un comercial
cierra el ticket en HubSpot mientras el caso sigue abierto en Bonita, hoy nada lo detecta (`bpmn.md` › Pendientes de
definición). Falta decidir dónde vive el job (middleware o Bonita) y qué hace con el caso; se trata al preparar el
despliegue.

## 3. Middleware

- `PROCESS_VERSION=1.8` (o la versión del pool desplegado).
- Variables nuevas de la versión 1.8 (cola y Negocio obligatorio): `ESPERA_ASIGNACION_SEG` (120),
  `SONDEO_ASIGNACION_MS` (2000), `TAREA_ASIGNACION` («Validar la solicitud»), `REINTENTO_SIN_NEGOCIO_MIN` (15),
  `PLAZO_SIN_NEGOCIO_HORAS` (24). Detalle en `middleware/README.md`.
- El volumen de datos guarda `store.json` y, desde la 1.8, `store.pendientes.json` (tickets sin caso): los dos deben
  persistir entre reinicios.
- `[no verificado]` contra un Bonita real: los filtros `caseId` de `GET /API/bpm/humanTask` y `state=failed` de
  `GET /API/bpm/flowNode` con los que el middleware espera la tarea de asignación. Si no funcionaran, la cola no se
  rompe: espera `ESPERA_ASIGNACION_SEG` por ticket y sigue con un WARN.

## 4. Permisos de la Private App de HubSpot

Además de los de tickets, desde la 1.8 se leen las notas del ticket (asociaciones y lectura por lote) para no duplicarlas,
y el middleware lee los Negocios asociados y crea notas en el ticket. Los nombres exactos de los scopes están
`[no verificado]`; ver `permisos-token-hubspot.md`.
