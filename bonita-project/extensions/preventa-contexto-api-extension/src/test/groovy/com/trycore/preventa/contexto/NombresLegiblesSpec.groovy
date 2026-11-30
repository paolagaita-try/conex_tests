package com.trycore.preventa.contexto

import spock.lang.Specification

/**
 * Versión 1.6.1: el contexto trae los nombres reales de HubSpot (owner, pipeline, etapa, opción) y la etiqueta de cada
 * propiedad; lo que no se resuelve no se inventa. Datos ficticios con la misma forma que el portal real.
 */
class NombresLegiblesSpec extends Specification {

    static final Map<String, Map> HS = [
            "/crm/v3/objects/tickets/601"        : [id: "601", properties: [
                    subject: "Ticket de prueba", hs_pipeline: "0", hs_pipeline_stage: "1", hubspot_owner_id: "702",
                    comercial_creador: "701", complejidad_estimada: "compleja", sistemas_involucrados: "sap;crm",
                    alcance_preliminar: "otra_cosa", createdate: "2026-11-18T15:40:00Z"],
                                                   associations: [deals: [results: [[id: "801", type: "ticket_to_deal"]]]]],
            "/crm/v3/objects/deals/801"          : [id: "801", properties: [
                    dealname: "Negocio de prueba", pipeline: "900000001", dealstage: "900000002", hubspot_owner_id: "701",
                    dealtype: "newbusiness"]],
            "/crm/v3/pipelines/tickets/0"        : [id: "0", label: "Mesa de preventa",
                                                   stages: [[id: "1", label: "Solicitud recibida"], [id: "2", label: "En validación"]]],
            "/crm/v3/pipelines/deals/900000001"  : [id: "900000001", label: "Comercial (Pipeline de prueba)",
                                                   stages: [[id: "900000002", label: "Preventa / Etapa de prueba"]]],
            "/crm/v3/owners/701"                 : [id: "701", firstName: "Ana María", lastName: "Pérez Gómez"],
            "/crm/v3/owners/702"                 : [id: "702", firstName: "Laura Sofía", lastName: "Ramírez Díaz"],
            "/crm/v3/properties/tickets"         : [results: [
                    [name: "hs_pipeline", label: "Pipeline", type: "enumeration", options: []],
                    [name: "hubspot_owner_id", label: "Ticket owner", type: "enumeration", referencedObjectType: "OWNER", options: []],
                    [name: "comercial_creador", label: "Comercial creador", type: "enumeration", options: []],
                    [name: "complejidad_estimada", label: "Complejidad estimada", type: "enumeration",
                     options: [[value: "compleja", label: "Compleja"], [value: "media", label: "Media"]]],
                    [name: "sistemas_involucrados", label: "Sistemas involucrados", type: "enumeration",
                     options: [[value: "sap", label: "SAP S/4HANA"], [value: "crm", label: "CRM"]]],
                    [name: "alcance_preliminar", label: "Alcance preliminar", type: "enumeration",
                     options: [[value: "solucion", label: "Solución"]]],
                    [name: "fecha_probable_siguiente_reunion_con_prospecto", label: "Fecha probable de la siguiente reunión con el prospecto"],
            ]],
            "/crm/v3/properties/deals"           : [results: [
                    [name: "dealtype", label: "Deal Type", type: "enumeration",
                     options: [[value: "newbusiness", label: "Nuevo negocio"], [value: "existingbusiness", label: "Negocio existente"]]],
            ]],
    ]

    static class EnMemoria implements ClienteHubspot {
        List<String> llamadas = []
        Map<String, Integer> falla = [:]
        Map leer(String ruta) {
            llamadas << ruta
            String r = ruta.split("[?]")[0]
            if (falla.containsKey(r)) throw new FalloHubspot(falla[r], "HubSpot respondió " + falla[r])
            HS[r]
        }
        Map actualizar(String ruta, Map cuerpo) { [:] }
    }

    EnMemoria hubspot = new EnMemoria()

    Respuesta consulta(String ticketId) {
        ContextoPreventa.responder(Dobles.pide([ticketId: ticketId]), Dobles.TOKEN, Dobles.CONFIG, { String t -> hubspot })
    }

    def "ticket: pipeline, etapa, propietario y comercial creador con su nombre real; opciones con su etiqueta"() {
        when:
        Map t = consulta("601").cuerpo.ticket

        then:
        t.legibles.hs_pipeline == "Mesa de preventa"
        t.legibles.hs_pipeline_stage == "Solicitud recibida"
        t.legibles.hubspot_owner_id == "Laura Sofía Ramírez Díaz"
        t.legibles.comercial_creador == "Ana María Pérez Gómez"
        t.legibles.complejidad_estimada == "Compleja"
        t.legibles.sistemas_involucrados == "SAP S/4HANA, CRM"
        t.comercialCreadorNombre == "Ana María Pérez Gómez"
        t.properties.hubspot_owner_id == "702"            // la propiedad original no cambia

        and: "las etiquetas reales de HubSpot de las propiedades con valor"
        t.etiquetas.comercial_creador == "Comercial creador"
        t.etiquetas.complejidad_estimada == "Complejidad estimada"
        !t.etiquetas.containsKey("fecha_probable_siguiente_reunion_con_prospecto") // sin valor en el ticket
    }

    def "Negocio: pipeline y etapa por su nombre, propietario con nombre y tipo con la etiqueta del portal"() {
        when:
        Map d = consulta("601").cuerpo.deal

        then:
        d.legibles.pipeline == "Comercial (Pipeline de prueba)"
        d.legibles.dealstage == "Preventa / Etapa de prueba"
        d.legibles.hubspot_owner_id == "Ana María Pérez Gómez"
        d.legibles.dealtype == "Nuevo negocio"
    }

    def "nada inventado: una opción que no está en el esquema, una fecha o un texto no entran en `legibles`"() {
        when:
        Map t = consulta("601").cuerpo.ticket

        then:
        !t.legibles.containsKey("alcance_preliminar")   // «otra_cosa» no es una opción del esquema: se ve el crudo
        !t.legibles.containsKey("createdate")
        !t.legibles.containsKey("subject")
    }

    def "si HubSpot falla al leer owners, pipelines o esquemas, el contexto sale igual y sin nombres inventados"() {
        given:
        hubspot.falla["/crm/v3/owners/701"] = 503
        hubspot.falla["/crm/v3/pipelines/deals/900000001"] = 500
        hubspot.falla["/crm/v3/properties/tickets"] = 500

        when:
        Respuesta r = consulta("601")

        then:
        r.estado == 200
        !r.cuerpo.ticket.legibles.containsKey("comercial_creador")
        r.cuerpo.ticket.comercialCreadorNombre == null
        !r.cuerpo.deal.legibles.containsKey("pipeline")
        !r.cuerpo.deal.legibles.containsKey("dealstage")
        r.cuerpo.ticket.etiquetas == [:]
        r.cuerpo.ticket.legibles.hubspot_owner_id == "Laura Sofía Ramírez Díaz" // lo que sí se pudo leer
    }

    def "cada owner y pipeline se lee una sola vez por petición"() {
        when:
        consulta("601")

        then:
        hubspot.llamadas.count { it == "/crm/v3/owners/701" } == 1
        hubspot.llamadas.count { it == "/crm/v3/pipelines/tickets/0" } == 1
    }

    def "un id que no es de owner no se usa en la ruta de HubSpot"() {
        expect:
        new NombresLegibles(hubspot).owner("../owners/1") == null
        new NombresLegibles(hubspot).owner(null) == null
        hubspot.llamadas.isEmpty()
    }
}
