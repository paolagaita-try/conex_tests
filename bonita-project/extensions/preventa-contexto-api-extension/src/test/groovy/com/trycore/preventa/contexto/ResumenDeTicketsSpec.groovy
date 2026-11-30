package com.trycore.preventa.contexto

import groovy.json.JsonOutput
import spock.lang.Specification
import spock.lang.Unroll

/**
 * preventa/resumen (versión 1.7): asunto, prioridad, cliente y vencimiento de varios tickets en una petición. Datos de
 * prueba anónimos: ninguno es un ticket, Negocio ni empresa real.
 */
class ResumenDeTicketsSpec extends Specification {

    static Map asoc(String tipo, String... ids) { Dobles.asociacion(tipo, ids) }

    /** HubSpot en memoria propio de este spec (por ruta sin consulta). */
    static final Map<String, Map> DATOS = [
            // empresa del Negocio (gana sobre la directa del ticket), con fecha de vencimiento
            "/crm/v3/objects/tickets/701"  : [id: "701", properties: [subject: "Asunto uno", hs_ticket_priority: "HIGH",
                                                                      fecha_de_vencimiento: "2026-12-01T17:00:00Z"],
                                              associations: asoc("deals", "801") + asoc("companies", "902")],
            "/crm/v3/objects/deals/801"    : [id: "801", properties: [dealname: "Negocio uno"], associations: asoc("companies", "901")],
            "/crm/v3/objects/companies/901": [id: "901", properties: [name: "Empresa Uno S.A."]],
            "/crm/v3/objects/companies/902": [id: "902", properties: [name: "Empresa Dos"]],
            // Negocio sin empresa y ticket sin empresa: cliente = nombre del Negocio; sin fecha
            "/crm/v3/objects/tickets/702"  : [id: "702", properties: [subject: "Asunto dos", hs_ticket_priority: "LOW",
                                                                      fecha_de_vencimiento: ""],
                                              associations: asoc("deals", "802")],
            "/crm/v3/objects/deals/802"    : [id: "802", properties: [dealname: "Negocio dos"]],
            // sin Negocio pero con empresa directa
            "/crm/v3/objects/tickets/703"  : [id: "703", properties: [subject: "Asunto tres"], associations: asoc("companies", "902")],
            // nada asociado: cliente = asunto
            "/crm/v3/objects/tickets/704"  : [id: "704", properties: [subject: "Asunto cuatro", hs_ticket_priority: "MEDIUM"]],
            // ni asunto: todo null
            "/crm/v3/objects/tickets/705"  : [id: "705", properties: [:]],
            // empresa sin nombre: cae al Negocio
            "/crm/v3/objects/tickets/706"  : [id: "706", properties: [subject: "Asunto seis"], associations: asoc("deals", "806")],
            "/crm/v3/objects/deals/806"    : [id: "806", properties: [dealname: "Negocio seis"], associations: asoc("companies", "906")],
            "/crm/v3/objects/companies/906": [id: "906", properties: [name: "  "]],
            // dos tickets con la misma empresa directa
            "/crm/v3/objects/tickets/707"  : [id: "707", properties: [subject: "Asunto siete"], associations: asoc("companies", "902")],
    ]

    List<String> llamadas = []
    Map<String, Integer> falla = [:]
    String tokenRecibido

    ClienteHubspot hubspot = new ClienteHubspot() {
        @Override
        Map leer(String ruta) {
            llamadas << ruta
            String r = ruta.split("[?]")[0]
            if (falla.containsKey(r)) throw new FalloHubspot(falla[r], "HubSpot respondió " + falla[r])
            DATOS[r]
        }

        @Override
        Map actualizar(String ruta, Map cuerpo) { throw new AssertionError("el resumen nunca escribe en HubSpot") }
    }

    Respuesta consulta(String ids, String token = Dobles.TOKEN) {
        ResumenDeTickets.responder(Dobles.pide([ticketIds: ids]), token, { String t -> tokenRecibido = t; hubspot })
    }

    def "cliente = empresa del Negocio (no la directa); prioridad y fecha tal como las da HubSpot"() {
        when:
        Respuesta r = consulta("701")

        then:
        r.estado == 200
        r.cuerpo.tickets["701"] == [id: "701", asunto: "Asunto uno", prioridad: "HIGH",
                                    fechaVencimiento: "2026-12-01T17:00:00Z", cliente: "Empresa Uno S.A.", clienteOrigen: "empresa"]
        tokenRecibido == Dobles.TOKEN
        !JsonOutput.toJson(r.cuerpo).contains(Dobles.TOKEN)
    }

    def "pide solo las propiedades del resumen y las asociaciones de Negocio y empresa"() {
        when:
        consulta("701")

        then:
        llamadas == ["/crm/v3/objects/tickets/701?properties=subject,hs_ticket_priority,fecha_de_vencimiento&associations=deals,companies",
                     "/crm/v3/objects/deals/801?properties=dealname&associations=companies",
                     "/crm/v3/objects/companies/901?properties=name"]
    }

    @Unroll
    def "cliente de #id: #esperado (#origen)"() {
        expect:
        Map t = consulta(id).cuerpo.tickets[id]
        t.cliente == esperado
        t.clienteOrigen == origen

        where:
        id    | esperado        | origen
        "702" | "Negocio dos"   | "negocio"
        "703" | "Empresa Dos"   | "empresa"
        "704" | "Asunto cuatro" | "ticket"
        "705" | null            | null
        "706" | "Negocio seis"  | "negocio"
    }

    def "una fecha de vencimiento vacía sale null, no cadena vacía"() {
        expect:
        consulta("702").cuerpo.tickets["702"].fechaVencimiento == null
        consulta("705").cuerpo.tickets["705"] == [id: "705", asunto: null, prioridad: null, fechaVencimiento: null,
                                                   cliente: null, clienteOrigen: null]
    }

    def "varios tickets en una petición, sin repetir; un ticket inexistente sale null y los demás se responden"() {
        when:
        Respuesta r = consulta("701, 999,704,701")

        then:
        r.estado == 200
        r.cuerpo.tickets.keySet() as List == ["701", "999", "704"]
        r.cuerpo.tickets["999"] == null
        r.cuerpo.tickets["704"].cliente == "Asunto cuatro"
    }

    def "una empresa compartida se lee una sola vez por petición"() {
        when:
        Respuesta r = consulta("703,707")

        then:
        r.cuerpo.tickets["707"].cliente == "Empresa Dos"
        llamadas.count { it.startsWith("/crm/v3/objects/companies/902") } == 1
    }

    def "un fallo de HubSpot que no es 404 es 502 para toda la petición, sin cuerpo de HubSpot"() {
        given:
        falla["/crm/v3/objects/deals/801"] = 500

        when:
        Respuesta r = consulta("704,701")

        then:
        r.estado == 502
        r.cuerpo == [motivo: "hubspot-no-disponible", estadoHubspot: 500]
    }

    def "sin token: 500 de configuración, sin llamar a HubSpot"() {
        when:
        Respuesta r = consulta("701", "  ")

        then:
        r.estado == 500
        r.cuerpo == [motivo: "configuracion-incompleta"]
        llamadas.isEmpty()
    }

    @Unroll
    def "petición inválida (#caso): 400 sin llamar a HubSpot"() {
        when:
        Respuesta r = ResumenDeTickets.responder(parametros, Dobles.TOKEN, { hubspot })

        then:
        r.estado == 400
        r.cuerpo == [motivo: "ticketIds-invalidos"]
        llamadas.isEmpty()

        where:
        caso              | parametros
        "sin parámetro"   | [:]
        "vacío"           | Dobles.pide([ticketIds: " , "])
        "id con barra"    | Dobles.pide([ticketIds: "701,../owners"])
        "id con consulta" | Dobles.pide([ticketIds: "701?x=1"])
        "otro parámetro"  | Dobles.pide([ticketIds: "701", otro: "1"])
        "más de 50"       | Dobles.pide([ticketIds: (1..51).join(",")])
        "dos valores"     | [ticketIds: ["701", "702"] as String[]]
    }
}
