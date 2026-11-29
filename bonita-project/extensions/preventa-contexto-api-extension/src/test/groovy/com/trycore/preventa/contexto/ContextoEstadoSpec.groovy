package com.trycore.preventa.contexto

import spock.lang.Specification

/** Versión 1.6: el contexto trae el estado real del ticket y el nombre del comercial creador, sin romper lo demás. */
class ContextoEstadoSpec extends Specification {

    Dobles.HubspotEnMemoria hubspot = new Dobles.HubspotEnMemoria()

    Respuesta consulta(String ticketId) {
        ContextoPreventa.responder(Dobles.pide([ticketId: ticketId]), Dobles.TOKEN, Dobles.CONFIG, { String t -> hubspot })
    }

    def "estado: id del stage y su etiqueta leída del pipeline del ticket"() {
        when:
        Respuesta r = consulta("104")

        then:
        r.estado == 200
        r.cuerpo.ticket.estado == [id: "1", etiqueta: "Solicitud recibida"]
        hubspot.llamadas.contains("/crm/v3/pipelines/tickets/0")
    }

    def "comercialCreadorNombre: «Nombre Apellido» del owner de comercial_creador"() {
        when:
        Respuesta r = consulta("104")

        then:
        r.cuerpo.ticket.comercialCreadorNombre == "Andrés Gómez"
        hubspot.llamadas.contains("/crm/v3/owners/502")
        r.cuerpo.ticket.properties.comercial_creador == "502"   // la propiedad original sigue igual
    }

    def "stage que no está en el pipeline y comercial que no es un owner: etiqueta null y nombre null, sin error"() {
        when:
        Respuesta r = consulta("105")

        then:
        r.estado == 200
        r.cuerpo.ticket.estado == [id: "7", etiqueta: null]
        r.cuerpo.ticket.comercialCreadorNombre == null
    }

    def "si HubSpot falla al leer el pipeline o el owner del creador, el contexto sale igual"() {
        given:
        hubspot.falla["/crm/v3/pipelines/tickets/0"] = 500
        hubspot.falla["/crm/v3/owners/502"] = 503

        when:
        Respuesta r = consulta("104")

        then:
        r.estado == 200
        r.cuerpo.ticket.estado == [id: "1", etiqueta: null]
        r.cuerpo.ticket.comercialCreadorNombre == null
        r.cuerpo.ticket.properties.subject == "Con estado"
    }

    def "sin stage ni comercial creador: estado y nombre null, sin llamadas de más"() {
        when:
        Respuesta r = consulta("103")

        then:
        r.cuerpo.ticket.estado == null
        r.cuerpo.ticket.comercialCreadorNombre == null
        !hubspot.llamadas.any { it.contains("/pipelines/") || it.contains("/owners/") }
    }

    def "un comercial_creador que no es numérico no se usa en la ruta de HubSpot"() {
        expect:
        ContextoPreventa.comercialCreador(hubspot, [comercial_creador: "../owners/1"]) == null
        hubspot.llamadas.isEmpty()
    }
}
