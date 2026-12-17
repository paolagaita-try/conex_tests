package co.trycore.preventa.conectores

import org.bonitasoft.engine.connector.ConnectorException
import spock.lang.Specification

import java.util.function.Supplier

/**
 * Reintento automático de las llamadas a HubSpot (decisión de la usuaria del 2026-12-10). Las esperas no se duermen:
 * Reintentos.dormir las anota. La base de espera en las pruebas es 1 ms (propiedad de sistema del pom).
 */
class ReintentosSpec extends Specification {

    static final String TICKET = 'GET /hubspot/crm/v3/objects/tickets/90000000001'
    static final String NOTAS = 'POST /hubspot/crm/v3/objects/notes'
    static final String ASOC_NOTAS = 'GET /hubspot/crm/v4/objects/tickets/T-001/associations/notes'
    static final String LOTE = 'POST /hubspot/crm/v3/objects/notes/batch/read'

    ServidorSimulado hubspot = new ServidorSimulado()
    Supplier<String> fuenteOriginal
    Closure dormirOriginal
    List<Long> esperas = []

    def setup() {
        fuenteOriginal = Http.fuenteToken
        Http.fuenteToken = { 'token-de-prueba' } as Supplier<String>
        dormirOriginal = Reintentos.dormir
        Reintentos.dormir = { long ms -> esperas << ms }
    }

    def cleanup() {
        hubspot.detener()
        Http.fuenteToken = fuenteOriginal
        Reintentos.dormir = dormirOriginal
    }

    /** Falla con `status` las primeras `fallos` veces y después responde 200 con `cuerpo`. */
    Closure<List> fallaYLuego(int fallos, int status, String cuerpo, Map cabeceras = [:]) {
        int n = 0
        return { p -> (n++ < fallos) ? [status, '{"message":"temporal"}', cabeceras] : [200, cuerpo] }
    }

    int llamadas(String metodoRuta) {
        hubspot.peticiones.count { "${it.metodo} ${it.ruta}".toString() == metodoRuta }
    }

    def "una lectura con dos 503 se recupera sola, esperando 1 y 2 veces la base"() {
        given:
        hubspot.responderCon(TICKET, fallaYLuego(2, 503, '{"id":"90000000001"}'))
        def url = hubspot.iniciar() + '/crm/v3/objects/tickets/90000000001'

        expect:
        Http.get(url).contains('90000000001')
        llamadas(TICKET) == 3
        esperas == [1L, 2L]
    }

    def "tras tres reintentos se rinde y sale el error (la tarea quedaría en fallo)"() {
        given:
        hubspot.responder(TICKET, 502, '{"message":"x"}')
        def url = hubspot.iniciar() + '/crm/v3/objects/tickets/90000000001'

        when:
        Http.get(url)

        then:
        HubspotHttpException e = thrown()
        e.status == 502
        llamadas(TICKET) == 4
        esperas == [1L, 2L, 4L]
    }

    def "un error definitivo (#status) no se reintenta"() {
        given:
        hubspot.responder(TICKET, status, '{"message":"x"}')
        def url = hubspot.iniciar() + '/crm/v3/objects/tickets/90000000001'

        when:
        Http.get(url)

        then:
        thrown(HubspotHttpException)
        llamadas(TICKET) == 1
        esperas.isEmpty()

        where:
        status << [400, 401, 403, 404]
    }

    def "un 429 respeta Retry-After (con tope de 10 s), también al crear"() {
        given:
        hubspot.responderCon(NOTAS, fallaYLuego(1, 429, '{"id":"N-1"}', ['Retry-After': '30']))
        def urlBase = hubspot.iniciar()

        expect:
        HubspotNotaCrear.crear(urlBase, '/crm/v3/objects', 'texto', 'T-001', null, null) == 'N-1'
        llamadas(NOTAS) == 2
        esperas == [10000L]
    }

    def "PATCH del ticket con 500 se repite: fijar el stage dos veces deja lo mismo"() {
        given:
        hubspot.responderCon('PATCH /hubspot/crm/v3/objects/tickets/90000000001', fallaYLuego(1, 500, '{}'))
        def url = hubspot.iniciar() + '/crm/v3/objects/tickets/90000000001'

        expect:
        Http.patch(url, '{"properties":{"hs_pipeline_stage":"2"}}') == '{}'
        esperas == [1L]
    }

    def "la búsqueda (POST de lectura) se reintenta"() {
        given:
        hubspot.responderCon('POST /hubspot/crm/v3/objects/tickets/search', fallaYLuego(1, 504, '{"results":[]}'))
        def url = hubspot.iniciar() + '/crm/v3/objects/tickets/search'

        expect:
        Http.post(url, '{}') == '{"results":[]}'
        llamadas('POST /hubspot/crm/v3/objects/tickets/search') == 2
    }

    def "crear una nota con 500 y sin referencia no se repite (HubSpot pudo crearla)"() {
        given:
        hubspot.responderCon(NOTAS, fallaYLuego(1, 500, '{"id":"N-1"}'))
        def urlBase = hubspot.iniciar()

        when:
        HubspotNotaCrear.crearSinDuplicar(urlBase, '/crm/v3/objects', 'texto', 'T-001', null, null, null)

        then:
        thrown(HubspotHttpException)
        llamadas(NOTAS) == 1
    }

    def "500 al crear la nota pero sí se creó: la encuentra por su referencia y no crea otra"() {
        given:
        hubspot.responder(NOTAS, 500, '{"message":"timeout interno"}')
        hubspot.responder(ASOC_NOTAS, 200, '{"results":[{"toObjectId":"N-77"}]}')
        hubspot.responder(LOTE, 200,
                '{"results":[{"id":"N-77","properties":{"hs_note_body":"texto<p>Ref. Bonita: caso 1, tarea 6, despliegue 222</p>"}}]}')
        def urlBase = hubspot.iniciar()

        expect:
        HubspotNotaCrear.crearSinDuplicar(urlBase, '/crm/v3/objects', 'texto<p>Ref. Bonita: caso 1, tarea 6, despliegue 222</p>',
                'T-001', null, null, 'caso 1, tarea 6, despliegue 222') == 'N-77'
        llamadas(NOTAS) == 1
    }

    def "500 al crear la nota y no se creó: la vuelve a crear"() {
        given:
        hubspot.responderCon(NOTAS, fallaYLuego(1, 500, '{"id":"N-2"}'))
        hubspot.responder(ASOC_NOTAS, 200, '{"results":[]}')
        def urlBase = hubspot.iniciar()

        expect:
        HubspotNotaCrear.crearSinDuplicar(urlBase, '/crm/v3/objects', 'texto', 'T-001', null, null,
                'caso 1, tarea 6, despliegue 222') == 'N-2'
        llamadas(NOTAS) == 2
        esperas == [1L]
    }

    def "500 al crear la nota y la comprobación también falla: sale el error original, sin crear a ciegas"() {
        given:
        hubspot.responder(NOTAS, 500, '{"message":"x"}')
        hubspot.responder(ASOC_NOTAS, 400, '{"message":"sin permiso"}')
        def urlBase = hubspot.iniciar()

        when:
        HubspotNotaCrear.crearSinDuplicar(urlBase, '/crm/v3/objects', 'texto', 'T-001', null, null, 'caso 1, tarea 6, despliegue 222')

        then:
        HubspotHttpException e = thrown()
        e.status == 500
        llamadas(NOTAS) == 1
    }

    def "subir un archivo con 500 no se repite (no hay cómo saber si quedó subido)"() {
        given:
        hubspot.responder('POST /hubspot/files/v3/files', 500, '{"message":"x"}')
        def urlBase = hubspot.iniciar()

        when:
        HubspotArchivoSubir.subir(urlBase + '/files/v3/files', [nombre: 'a.txt', mime: 'text/plain', contenido: 'x'.bytes], '/preventa')

        then:
        thrown(HubspotHttpException)
        llamadas('POST /hubspot/files/v3/files') == 1
    }

    def "sin conexión se reintenta incluso al crear, y luego falla"() {
        given:
        def s = new ServerSocket(0)
        int puerto = s.localPort
        s.close()

        when:
        HubspotNotaCrear.crear("http://127.0.0.1:${puerto}/hubspot", '/crm/v3/objects', 'texto', 'T-001', null, null)

        then:
        thrown(ConnectException)
        esperas == [1L, 2L, 4L]
    }

    def "el conector completo: un 503 en la lectura del ticket ya no deja la tarea en fallo"() {
        given:
        hubspot.responderCon(TICKET, fallaYLuego(1, 503,
                '{"id":"90000000001","properties":{"subject":"Asunto"}}'))
        hubspot.responder('GET /hubspot/crm/v4/objects/tickets/90000000001/associations/deals', 200,
                '{"results":[{"toObjectId":51234567890}]}')
        def c = new HubspotTicketLeer()
        c.setInputParameters([urlBase: hubspot.iniciar(), rutaTickets: '/crm/v3/objects/tickets', ticketId: '90000000001'])
        c.validateInputParameters()

        when:
        def out = c.execute()

        then:
        noExceptionThrown()
        out.asunto == 'Asunto'
        llamadas(TICKET) == 2
    }
}
