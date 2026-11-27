package co.trycore.preventa.conectores

import groovy.json.JsonSlurper
import org.bonitasoft.engine.connector.ConnectorException
import org.bonitasoft.engine.connector.ConnectorValidationException
import spock.lang.Specification

import java.util.function.Supplier

/** conn_hubspotActualizar: stage y/o propietario, con stageId opcional desde la versión 1.6. */
class HubspotTicketActualizarSpec extends Specification {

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
        def c = new HubspotTicketActualizar()
        c.setInputParameters(entradas)
        c.validateInputParameters()
        return c.execute()
    }

    private Map base(String urlBase) { [urlBase: urlBase, rutaTickets: '/crm/v3/objects/tickets', ticketId: '90000000001'] }

    def "6_actualizarTicket (1.6): sin stageId solo envía el propietario y el stage no cambia"() {
        given:
        hubspot.responder('PATCH /hubspot/crm/v3/objects/tickets/90000000001', 200, '{"id":"90000000001"}')
        String url = hubspot.iniciar()

        when:
        ejecutar(base(url) + [stageId: '', ownerId: '89450377'])

        then:
        hubspot.peticiones.size() == 1
        new JsonSlurper().parseText(hubspot.peticiones[0].texto()) == [properties: [hubspot_owner_id: '89450377']]
    }

    def "con stageId y sin propietario envía solo el stage (pasar a diseño, entregar, cerrar)"() {
        given:
        hubspot.responder('PATCH /hubspot/crm/v3/objects/tickets/90000000001', 200, '{"id":"90000000001"}')
        String url = hubspot.iniciar()

        when:
        ejecutar(base(url) + [stageId: '3', ownerId: ''])

        then:
        new JsonSlurper().parseText(hubspot.peticiones[0].texto()) == [properties: [hs_pipeline_stage: '3']]
        hubspot.peticiones[0].cabecera('Authorization') == 'Bearer token-de-prueba'
    }

    def "con los dos envía stage y propietario"() {
        given:
        hubspot.responder('PATCH /hubspot/crm/v3/objects/tickets/90000000001', 200, '{"id":"90000000001"}')
        String url = hubspot.iniciar()

        when:
        ejecutar(base(url) + [stageId: '2', ownerId: '89450376'])

        then:
        new JsonSlurper().parseText(hubspot.peticiones[0].texto()) ==
                [properties: [hs_pipeline_stage: '2', hubspot_owner_id: '89450376']]
    }

    def "sin stage ni propietario se rechaza al validar y no llama a HubSpot"() {
        given:
        String url = hubspot.iniciar()

        when:
        ejecutar(base(url) + [stageId: ' ', ownerId: null])

        then:
        thrown(ConnectorValidationException)
        hubspot.peticiones.isEmpty()
    }

    def "sin ticketId se rechaza al validar"() {
        when:
        ejecutar([urlBase: 'http://x', rutaTickets: '/t', ticketId: '', stageId: '2'])

        then:
        thrown(ConnectorValidationException)
    }

    def "HubSpot responde error: ConnectorException sin el token"() {
        given:
        hubspot.responder('PATCH /hubspot/crm/v3/objects/tickets/90000000001', 500, '{"message":"x"}')
        String url = hubspot.iniciar()

        when:
        ejecutar(base(url) + [stageId: '', ownerId: '89450377'])

        then:
        def e = thrown(ConnectorException)
        !e.message.contains('token-de-prueba')
    }
}
