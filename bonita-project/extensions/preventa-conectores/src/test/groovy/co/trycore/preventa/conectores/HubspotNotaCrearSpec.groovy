package co.trycore.preventa.conectores

import groovy.json.JsonSlurper
import org.bonitasoft.engine.connector.ConnectorException
import org.bonitasoft.engine.connector.ConnectorValidationException
import spock.lang.Specification
import spock.lang.Unroll

import java.time.Instant
import java.util.function.Supplier

class HubspotNotaCrearSpec extends Specification {

    ServidorSimulado hubspot = new ServidorSimulado()
    Supplier<String> fuenteOriginal

    def setup() {
        fuenteOriginal = Http.fuenteToken
        Http.fuenteToken = { 'token-de-prueba' } as Supplier<String>
    }

    def cleanup() {
        hubspot.detener()
        Http.fuenteToken = fuenteOriginal
    }

    private Map ejecutar(Map entradas) {
        def c = new HubspotNotaCrear()
        c.setInputParameters(entradas)
        c.validateInputParameters()
        return c.execute()
    }

    def "camino feliz: POST notes con cuerpo, timestamp, adjuntos y asociaciones a ticket (228) y Negocio (214)"() {
        given:
        hubspot.responder('POST /hubspot/crm/v3/objects/notes', 201, '{"id":"N-001"}')
        def urlBase = hubspot.iniciar()

        when:
        def out = ejecutar([urlBase: urlBase, cuerpo: '<p>Validación: viable</p>', ticketId: 'T-001',
                            dealId: 'D-001', adjuntos: ' F-1 ; F-2 ;'])

        then:
        out.noteId == 'N-001'
        def p = hubspot.peticiones[0]
        p.metodo == 'POST'
        p.ruta == '/hubspot/crm/v3/objects/notes'
        p.cabecera('Authorization') == 'Bearer token-de-prueba'
        def json = new JsonSlurper().parseText(p.texto())
        json.properties.hs_note_body == '<p>Validación: viable</p>'
        Instant.parse(json.properties.hs_timestamp) != null
        json.properties.hs_attachment_ids == 'F-1;F-2'
        json.associations == [
            [to: [id: 'T-001'], types: [[associationCategory: 'HUBSPOT_DEFINED', associationTypeId: 228]]],
            [to: [id: 'D-001'], types: [[associationCategory: 'HUBSPOT_DEFINED', associationTypeId: 214]]]
        ]
    }

    def "sin dealId ni adjuntos: solo se asocia al ticket y no se envía hs_attachment_ids"() {
        given:
        hubspot.responder('POST /hubspot/crm/v3/objects/notes', 201, '{"id":"N-002"}')
        def urlBase = hubspot.iniciar()

        when:
        def out = ejecutar([urlBase: urlBase, cuerpo: 'texto', ticketId: 'T-002'])

        then:
        out.noteId == 'N-002'
        def json = new JsonSlurper().parseText(hubspot.peticiones[0].texto())
        !json.properties.containsKey('hs_attachment_ids')
        json.associations*.to.id == ['T-002']
    }

    @Unroll
    def "error HTTP #status -> ConnectorException con status y sin token"() {
        given:
        hubspot.responder('POST /hubspot/crm/v3/objects/notes', status, '{"message":"fallo"}')
        def urlBase = hubspot.iniciar()

        when:
        ejecutar([urlBase: urlBase, cuerpo: 'x', ticketId: 'T-001'])

        then:
        def e = thrown(ConnectorException)
        e.message.contains("HTTP ${status}")
        e.message.contains('fallo')
        !e.message.contains('token-de-prueba')

        where:
        status << [403, 500]
    }

    @Unroll
    def "validación: #caso"() {
        when:
        def c = new HubspotNotaCrear()
        c.setInputParameters(entradas)
        c.validateInputParameters()

        then:
        thrown(ConnectorValidationException)

        where:
        caso               | entradas
        'sin urlBase'      | [cuerpo: 'x', ticketId: 'T-001']
        'sin cuerpo'       | [urlBase: 'http://x', ticketId: 'T-001']
        'sin ticketId'     | [urlBase: 'http://x', cuerpo: 'x']
        'cuerpo muy largo' | [urlBase: 'http://x', cuerpo: 'a' * 65537, ticketId: 'T-001']
    }

    // --- Sin duplicados al reintentar (versión 1.8) ---

    private Map ejecutarEnTarea(Map entradas, long caso, long tarea) {
        def c = new HubspotNotaCrear()
        c.setExecutionContext(new org.bonitasoft.engine.connector.EngineExecutionContext(
                rootProcessInstanceId: caso, processInstanceId: caso, activityInstanceId: tarea, processDefinitionId: 555L))
        c.setInputParameters(entradas)
        c.validateInputParameters()
        return c.execute()
    }

    def "la referencia sale del contexto: caso raíz, tarea y despliegue"() {
        expect:
        HubspotNotaCrear.referencia(new org.bonitasoft.engine.connector.EngineExecutionContext(
                rootProcessInstanceId: 7, processInstanceId: 8, activityInstanceId: 9,
                processDefinitionId: 8322896265030330820L)) == 'caso 7, tarea 9, despliegue 8322896265030330820'
        HubspotNotaCrear.referencia(null) == null
        HubspotNotaCrear.referencia(new org.bonitasoft.engine.connector.EngineExecutionContext()) == null
        HubspotNotaCrear.referencia(new org.bonitasoft.engine.connector.EngineExecutionContext(
                rootProcessInstanceId: 7, activityInstanceId: 9)) == null
    }

    def "otra instalación de Bonita (mismo caso y tarea, otro despliegue) no cuenta como la nota de esta tarea"() {
        given: 'el ticket tiene la nota «caso 1, tarea 6» de otra instalación (formato anterior y formato nuevo)'
        hubspot.responder('GET /hubspot/crm/v4/objects/tickets/T-001/associations/notes', 200,
                '{"results":[{"toObjectId":"N-1"},{"toObjectId":"N-2"},{"toObjectId":"N-3"}]}')
        hubspot.responder('POST /hubspot/crm/v3/objects/notes/batch/read', 200, '''{"results":[
            {"id":"N-1","properties":{"hs_note_body":"vieja<p>Ref. Bonita: caso 1, tarea 6</p>"}},
            {"id":"N-2","properties":{"hs_note_body":"otra<p>Ref. Bonita: caso 1, tarea 6, despliegue 111</p>"}},
            {"id":"N-3","properties":{"hs_note_body":"prefijo<p>Ref. Bonita: caso 1, tarea 6, despliegue 2220</p>"}}]}''')
        def urlBase = hubspot.iniciar()

        expect:
        HubspotNotaCrear.notaConReferencia(urlBase, '/crm/v3/objects', 'T-001', 'caso 1, tarea 6, despliegue 222') == null
        HubspotNotaCrear.notaConReferencia(urlBase, '/crm/v3/objects', 'T-001', 'caso 1, tarea 6, despliegue 111') == 'N-2'
    }

    def "reintento: si el ticket ya tiene la nota con la referencia de la tarea, no se crea otra"() {
        given:
        hubspot.responder('GET /hubspot/crm/v4/objects/tickets/T-001/associations/notes', 200,
                '{"results":[{"toObjectId":"N-7"},{"toObjectId":"N-9"}]}')
        hubspot.responder('POST /hubspot/crm/v3/objects/notes/batch/read', 200,
                '{"results":[{"id":"N-7","properties":{"hs_note_body":"<p>otra</p><p>Ref. Bonita: caso 1001, tarea 1, despliegue 555</p>"}},' +
                '{"id":"N-9","properties":{"hs_note_body":"<p>Validación</p><p>Ref. Bonita: caso 1001, tarea 2002, despliegue 555</p>"}}]}')
        hubspot.responder('POST /hubspot/crm/v3/objects/notes', 201, '{"id":"N-NUEVA"}')
        def urlBase = hubspot.iniciar()

        when:
        def out = ejecutarEnTarea([urlBase: urlBase, cuerpo: '<p>Validación</p>', ticketId: 'T-001', dealId: 'D-001'], 1001, 2002)

        then:
        out.noteId == 'N-9'
        !hubspot.peticiones.any { it.metodo == 'POST' && it.ruta == '/hubspot/crm/v3/objects/notes' }
        new JsonSlurper().parseText(hubspot.peticiones.find { it.ruta.endsWith('/batch/read') }.texto()).inputs == [[id: 'N-7'], [id: 'N-9']]
    }

    def "primer intento: sin nota con la referencia, la crea con la referencia al final"() {
        given:
        hubspot.responder('GET /hubspot/crm/v4/objects/tickets/T-001/associations/notes', 200,
                '{"results":[{"toObjectId":"N-7"}]}')
        hubspot.responder('POST /hubspot/crm/v3/objects/notes/batch/read', 200,
                '{"results":[{"id":"N-7","properties":{"hs_note_body":"<p>Ref. Bonita: caso 1001, tarea 1, despliegue 555</p>"}}]}')
        hubspot.responder('POST /hubspot/crm/v3/objects/notes', 201, '{"id":"N-NUEVA"}')
        def urlBase = hubspot.iniciar()

        when:
        def out = ejecutarEnTarea([urlBase: urlBase, cuerpo: '<p>Validación</p>', ticketId: 'T-001'], 1001, 2002)

        then:
        out.noteId == 'N-NUEVA'
        def crear = hubspot.peticiones.find { it.metodo == 'POST' && it.ruta == '/hubspot/crm/v3/objects/notes' }
        new JsonSlurper().parseText(crear.texto()).properties.hs_note_body ==
                '<p>Validación</p><p>Ref. Bonita: caso 1001, tarea 2002, despliegue 555</p>'
    }

    def "ticket sin notas: no hace la lectura por lote y crea la nota"() {
        given:
        hubspot.responder('GET /hubspot/crm/v4/objects/tickets/T-001/associations/notes', 200, '{"results":[]}')
        hubspot.responder('POST /hubspot/crm/v3/objects/notes', 201, '{"id":"N-1"}')
        def urlBase = hubspot.iniciar()

        when:
        def out = ejecutarEnTarea([urlBase: urlBase, cuerpo: '<p>x</p>', ticketId: 'T-001'], 5, 6)

        then:
        out.noteId == 'N-1'
        !hubspot.peticiones.any { it.ruta.endsWith('/batch/read') }
    }

    def "las notas del ticket se leen en todas las páginas de asociaciones"() {
        given: "HubSpot devuelve siempre el mismo «after»: pide la segunda página y para al repetirse"
        hubspot.responderCon('GET /hubspot/crm/v4/objects/tickets/T-001/associations/notes') { ServidorSimulado.Peticion p ->
            return [200, '{"results":[{"toObjectId":"N-1"}],"paging":{"next":{"after":"abc"}}}']
        }
        def urlBase = hubspot.iniciar()

        when:
        def ids = HubspotNotaCrear.notasDelTicket(urlBase, 'T-001')

        then:
        hubspot.peticiones.size() == 2
        ids == ['N-1', 'N-1']
    }

    def "si falla la búsqueda de notas, crea la nota igual (comportamiento de antes)"() {
        given:
        hubspot.responder('GET /hubspot/crm/v4/objects/tickets/T-001/associations/notes', 500, '{"message":"caído"}')
        hubspot.responder('POST /hubspot/crm/v3/objects/notes', 201, '{"id":"N-1"}')
        def urlBase = hubspot.iniciar()

        when:
        def out = ejecutarEnTarea([urlBase: urlBase, cuerpo: '<p>x</p>', ticketId: 'T-001'], 5, 6)

        then:
        out.noteId == 'N-1'
    }

    def "fuera del motor (sin contexto) no busca notas y crea como antes"() {
        given:
        hubspot.responder('POST /hubspot/crm/v3/objects/notes', 201, '{"id":"N-1"}')
        def urlBase = hubspot.iniciar()

        when:
        def out = ejecutar([urlBase: urlBase, cuerpo: '<p>x</p>', ticketId: 'T-001'])

        then:
        out.noteId == 'N-1'
        hubspot.peticiones.size() == 1
        new JsonSlurper().parseText(hubspot.peticiones[0].texto()).properties.hs_note_body == '<p>x</p>'
    }
}
