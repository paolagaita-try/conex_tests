package co.trycore.preventa.conectores

import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import org.bonitasoft.engine.connector.AbstractConnector
import org.bonitasoft.engine.connector.ConnectorException
import org.bonitasoft.engine.connector.ConnectorValidationException
import org.slf4j.Logger
import org.slf4j.LoggerFactory

import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * hubspot-nota-crear — crea una nota en HubSpot asociada al ticket y, si viene, al Negocio.
 * POST {urlBase}{rutaObjetos}/notes con properties hs_note_body, hs_timestamp [, hs_attachment_ids] y associations.
 * Fuentes:
 *  - https://developers.hubspot.com/docs/api-reference/crm-notes-v3/guide (POST /crm/v3/objects/notes; hs_timestamp
 *    obligatorio; hs_note_body hasta 65 536 caracteres; hs_attachment_ids separados por «;»; associations en el create;
 *    lectura por lote POST /crm/v3/objects/notes/batch/read).
 *  - https://developers.hubspot.com/docs/api-reference/crm-associations-v4/guide (HUBSPOT_DEFINED: note→ticket = 228,
 *    note→deal = 214; GET /crm/v4/objects/{tipo}/{id}/associations/{tipoDestino}, la misma ruta que ya usa la REST API
 *    extension preventaContexto contra HubSpot real).
 *
 * Sin duplicados al reintentar (versión 1.8, decisión de la usuaria del 2026-12-07): la nota lleva al final la
 * referencia «Ref. Bonita: caso <caso raíz>, tarea <instancia de la tarea>, despliegue <id de la definición del proceso>»
 * (el despliegue desde el 2026-12-10: los ids de caso y tarea vuelven a empezar si se reinstala o migra Bonita, y sin él
 * una nota de otra instalación sobre el mismo ticket pasaba por la de esta tarea y la nota se perdía). Antes de crearla se buscan las notas del
 * ticket; si ya hay una con esa referencia (la creó un intento anterior que falló después), se devuelve su id y no se
 * crea otra. Un reintento de la misma tarea tiene la misma instancia, así que no duplica; una tarea nueva (p. ej. la
 * validación que vuelve tras «bloqueado») tiene otra instancia y sí deja su nota. Si la búsqueda falla, se crea la nota
 * igual (el comportamiento de antes) y queda un WARN en el log.
 * Scope: [no verificado] el exacto para notas (ver docs/08-construccion/permisos-token-hubspot.md).
 * Salida: noteId (String).
 */
class HubspotNotaCrear extends AbstractConnector {

    private static final Logger LOG = LoggerFactory.getLogger(HubspotNotaCrear)

    static final int ASOC_NOTA_TICKET = 228
    static final int ASOC_NOTA_NEGOCIO = 214
    static final int MAX_CUERPO = 65536
    static final String PREFIJO_REFERENCIA = 'Ref. Bonita: '
    static final String RUTA_ASOCIACIONES = '/crm/v4/objects/tickets/'
    static final int LOTE_LECTURA = 100
    static final int MAX_PAGINAS = 50

    @Override
    void validateInputParameters() throws ConnectorValidationException {
        ['urlBase', 'cuerpo', 'ticketId'].each { String n ->
            def v = getInputParameter(n)
            if (v == null || v.toString().trim().isEmpty()) {
                throw new ConnectorValidationException(this, "La entrada «${n}» es obligatoria")
            }
        }
        if (getInputParameter('cuerpo').toString().length() > MAX_CUERPO) {
            throw new ConnectorValidationException(this, "La entrada «cuerpo» supera ${MAX_CUERPO} caracteres")
        }
    }

    /** Cuerpo JSON del create de la nota (lo reutiliza HubspotArchivoSubir). */
    static Map cuerpoNota(String cuerpo, String ticketId, String dealId, String adjuntos, Instant ahora) {
        Map props = [
            hs_note_body: cuerpo,
            hs_timestamp: ahora.truncatedTo(ChronoUnit.MILLIS).toString()
        ]
        String adj = normalizarAdjuntos(adjuntos)
        if (!adj.isEmpty()) {
            props.hs_attachment_ids = adj
        }
        List asociaciones = []
        if (ticketId != null && !ticketId.trim().isEmpty()) {
            asociaciones << asociacion(ticketId.trim(), ASOC_NOTA_TICKET)
        }
        if (dealId != null && !dealId.trim().isEmpty()) {
            asociaciones << asociacion(dealId.trim(), ASOC_NOTA_NEGOCIO)
        }
        return [properties: props, associations: asociaciones]
    }

    static String normalizarAdjuntos(String adjuntos) {
        if (adjuntos == null) return ''
        adjuntos.split(';').collect { it.trim() }.findAll { !it.isEmpty() }.join(';')
    }

    private static Map asociacion(String id, int tipo) {
        // [no verificado] HubSpot muestra «to.id» numérico en sus ejemplos; se envía como texto (ids de prueba T-001).
        [to: [id: id], types: [[associationCategory: 'HUBSPOT_DEFINED', associationTypeId: tipo]]]
    }

    /**
     * Referencia de la tarea que crea la nota: «caso <caso raíz>, tarea <instancia de la tarea>, despliegue <id de la
     * definición del proceso>», desde el contexto de ejecución del conector. El id de la definición lo genera Bonita en
     * cada despliegue y no se repite entre instalaciones; un reintento de la misma tarea tiene el mismo. Null si no hay
     * contexto completo (fuera del motor, p. ej. en pruebas): entonces no se deduplica.
     */
    static String referencia(Object contexto) {
        if (contexto == null) return null
        try {
            def caso = contexto.rootProcessInstanceId ?: contexto.processInstanceId
            def tarea = contexto.activityInstanceId
            def despliegue = contexto.processDefinitionId
            if ([caso, tarea, despliegue].any { it == null || it.toString() == '0' || it.toString() == '-1' }) return null
            return "caso ${caso}, tarea ${tarea}, despliegue ${despliegue}".toString()
        } catch (MissingPropertyException ignored) {
            return null
        }
    }

    /** El cuerpo con la referencia al final, en su propio párrafo (sin referencia: el cuerpo tal cual). */
    static String conReferencia(String cuerpo, String referencia) {
        if (referencia == null || referencia.isEmpty()) return cuerpo
        return cuerpo + '<p>' + PREFIJO_REFERENCIA + referencia + '</p>'
    }

    /** Ids de las notas asociadas al ticket (GET associations v4, siguiendo «paging.next.after»). */
    static List<String> notasDelTicket(String urlBase, String ticketId) {
        List<String> ids = []
        String despues = null
        for (int pagina = 0; pagina < MAX_PAGINAS; pagina++) {
            String url = urlBase + RUTA_ASOCIACIONES + ticketId.trim() + '/associations/notes?limit=500' +
                    (despues == null ? '' : '&after=' + URLEncoder.encode(despues, 'UTF-8'))
            def json = new JsonSlurper().parseText(Http.get(url))
            (json?.results ?: []).each { r ->
                def id = r?.toObjectId ?: r?.id
                if (id != null) ids << id.toString()
            }
            def siguiente = json?.paging?.next?.after
            if (siguiente == null || siguiente.toString().isEmpty() || siguiente.toString() == despues) {
                return ids
            }
            despues = siguiente.toString()
        }
        return ids
    }

    /** Id de la nota del ticket que ya lleva esta referencia, o null si no hay ninguna. */
    static String notaConReferencia(String urlBase, String rutaObjetos, String ticketId, String referencia) {
        List<String> ids = notasDelTicket(urlBase, ticketId)
        // con el «<» de cierre del párrafo: «tarea 6, …» no debe casar con «tarea 61, …» ni con un despliegue más largo
        String buscada = PREFIJO_REFERENCIA + referencia + '<'
        for (List<String> lote : ids.collate(LOTE_LECTURA)) {
            String cuerpo = JsonOutput.toJson([properties: ['hs_note_body'], inputs: lote.collect { [id: it] }])
            def json = new JsonSlurper().parseText(Http.post(urlBase + rutaObjetos + '/notes/batch/read', cuerpo))
            def encontrada = (json?.results ?: []).find { n -> (n?.properties?.hs_note_body ?: '').toString().contains(buscada) }
            if (encontrada != null) {
                return encontrada.id.toString()
            }
        }
        return null
    }

    /** Crea la nota y devuelve su id. La excepción HTTP sale tal cual; el llamante la envuelve. */
    static String crear(String urlBase, String rutaObjetos, String cuerpo, String ticketId, String dealId,
                        String adjuntos) {
        def json = JsonOutput.toJson(cuerpoNota(cuerpo, ticketId, dealId, adjuntos, Instant.now()))
        def resp = new JsonSlurper().parseText(Http.post(urlBase + rutaObjetos + '/notes', json))
        def id = resp?.id
        if (id == null) {
            throw new IllegalStateException('HubSpot no devolvió el id de la nota')
        }
        return id.toString()
    }

    /**
     * Crea la nota una sola vez por referencia: si el ticket ya tiene una nota con la referencia, devuelve su id. Sin
     * referencia, crea siempre (como antes). Si la búsqueda falla, crea igual y lo deja en el log.
     */
    static String crearUnaVez(String urlBase, String rutaObjetos, String cuerpo, String ticketId, String dealId,
                              String adjuntos, String referencia) {
        if (referencia != null && ticketId != null && !ticketId.trim().isEmpty()) {
            try {
                String existente = notaConReferencia(urlBase, rutaObjetos, ticketId, referencia)
                if (existente != null) {
                    LOG.info("hubspot-nota-crear: la nota de «${referencia}» ya existe (id ${existente}); no se crea otra")
                    return existente
                }
            } catch (Exception e) {
                LOG.warn("hubspot-nota-crear: no se pudieron revisar las notas del ticket ${ticketId} (${e.message}); " +
                        'se crea la nota igual')
            }
        }
        return crearSinDuplicar(urlBase, rutaObjetos, conReferencia(cuerpo, referencia), ticketId, dealId, adjuntos,
                referencia)
    }

    /**
     * Crea la nota (cuerpo ya con su referencia) y, si falla por un error temporal tras el que HubSpot pudo haberla
     * creado (5xx o tiempo agotado), no la repite a ciegas: espera, busca la referencia en las notas del ticket y solo
     * si no está la vuelve a crear; hasta 3 veces (Reintentos). Sin referencia o sin ticket no hay cómo comprobarlo y
     * el error sale tal cual. Si la búsqueda también falla, sale el error original (la tarea queda en fallo y el
     * reintento manual vuelve a deduplicar). Los fallos «seguro no procesados» (sin conexión, 429) ya los repite Http.
     */
    static String crearSinDuplicar(String urlBase, String rutaObjetos, String cuerpoConReferencia, String ticketId,
                                   String dealId, String adjuntos, String referencia) {
        int n = 0
        while (true) {
            try {
                return crear(urlBase, rutaObjetos, cuerpoConReferencia, ticketId, dealId, adjuntos)
            } catch (Exception e) {
                boolean comprobable = referencia != null && ticketId != null && !ticketId.trim().isEmpty()
                boolean dudoso = Reintentos.temporal(e, true) && !Reintentos.noProcesada(e)
                if (!comprobable || !dudoso || n >= Reintentos.maximo()) {
                    throw e
                }
                n++
                long ms = Reintentos.espera(n, e)
                LOG.warn("hubspot-nota-crear: la nota de «${referencia}» falló (${Reintentos.resumen(e)}); se comprueba " +
                        "si se creó y se reintenta (${n} de ${Reintentos.maximo()}) en ${ms} ms")
                Reintentos.dormir.call(ms)
                String existente
                try {
                    existente = notaConReferencia(urlBase, rutaObjetos, ticketId, referencia)
                } catch (Exception ignored) {
                    throw e
                }
                if (existente != null) {
                    LOG.info("hubspot-nota-crear: la nota de «${referencia}» sí se creó (id ${existente}); no se crea otra")
                    return existente
                }
            }
        }
    }

    static String texto(Object v) { v == null ? null : v.toString().trim() }

    /** Contexto de ejecución del motor, o null fuera de él. */
    Object contexto() {
        try {
            return this.respondsTo('getExecutionContext') ? this.getExecutionContext() : null
        } catch (Exception ignored) {
            return null
        }
    }

    @Override
    protected void executeBusinessLogic() throws ConnectorException {
        String rutaObjetos = HubspotNegocioActualizar.ruta(getInputParameter('rutaObjetos'),
                HubspotNegocioActualizar.RUTA_OBJETOS_DEFECTO)
        try {
            String id = crearUnaVez(texto(getInputParameter('urlBase')), rutaObjetos, getInputParameter('cuerpo').toString(),
                    texto(getInputParameter('ticketId')), texto(getInputParameter('dealId')),
                    texto(getInputParameter('adjuntos')), referencia(contexto()))
            setOutputParameter('noteId', id)
        } catch (Exception e) {
            throw new ConnectorException('No se pudo crear la nota en HubSpot: ' + e.message, e)
        }
    }
}
