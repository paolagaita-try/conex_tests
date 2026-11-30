package com.trycore.preventa.contexto

import groovy.json.JsonOutput
import spock.lang.Specification
import spock.lang.Unroll

/**
 * preventa/enValidacion (versión 1.6, ajustada el 2026-11-30): al pulsar «Iniciar validación», el ticket pasa de «Solicitud recibida» (1) a
 * «En validación» (2); solo desde 1, solo para quien tiene la tarea pendiente, y sin romper si HubSpot falla.
 */
class PasoAEnValidacionSpec extends Specification {

    static final long LINDA = 3L
    static final Configuracion CFG = Configuracion.de(new Properties(), [:])

    /** HubSpot en memoria con un ticket cuyo stage se puede fijar. */
    static class HubspotConStage implements ClienteHubspot {
        Map<String, String> stages = [:]
        List<String> lecturas = []
        List<Map> parches = []
        Integer fallaLectura
        Integer fallaParche
        boolean sinRed

        @Override
        Map leer(String ruta) {
            lecturas << ruta
            if (sinRed) throw new FalloHubspot(null, "HubSpot no respondió")
            if (fallaLectura) throw new FalloHubspot(fallaLectura, "HubSpot respondió " + fallaLectura)
            String id = ruta.split("[?]")[0].tokenize("/").last()
            stages.containsKey(id) ? [id: id, properties: [hs_pipeline_stage: stages[id]]] : null
        }

        @Override
        Map actualizar(String ruta, Map cuerpo) {
            if (fallaParche) throw new FalloHubspot(fallaParche, "HubSpot respondió " + fallaParche)
            parches << [ruta: ruta, cuerpo: cuerpo]
            stages[ruta.tokenize("/").last()] = cuerpo.properties.hs_pipeline_stage as String
            [:]
        }
    }

    /** Motor de Bonita en memoria: usuario → tickets con la tarea pendiente. */
    static MotorTareas motor(Map<Long, Set<String>> pendientes, List<String> nombresPedidos = []) {
        { long u, String nombre -> nombresPedidos << nombre; pendientes[u] ?: ([] as Set) } as MotorTareas
    }

    HubspotConStage hubspot = new HubspotConStage(stages: ["90000000001": "1"])
    String tokenRecibido

    Respuesta pide(Map cuerpo, long usuario = LINDA, MotorTareas m = motor([(LINDA): ["90000000001"] as Set]),
                   String token = Dobles.TOKEN) {
        PasoAEnValidacion.responder(cuerpo, usuario, m, token, CFG, { String t -> tokenRecibido = t; hubspot })
    }

    def "Solicitud recibida (1) → En validación (2): un PATCH con solo el stage"() {
        when:
        Respuesta r = pide([ticketId: "90000000001"])

        then:
        r.estado == 200
        r.cuerpo == [stage: "2", cambiado: true]
        hubspot.parches == [[ruta: "/crm/v3/objects/tickets/90000000001", cuerpo: [properties: [hs_pipeline_stage: "2"]]]]
        tokenRecibido == Dobles.TOKEN
        !JsonOutput.toJson(r.cuerpo).contains(Dobles.TOKEN)
    }

    def "abrirla dos veces es idempotente: la segunda no toca nada"() {
        when:
        pide([ticketId: "90000000001"])
        Respuesta segunda = pide([ticketId: "90000000001"])

        then:
        segunda.cuerpo == [stage: "2", cambiado: false]
        hubspot.parches.size() == 1
    }

    @Unroll
    def "en el stage #stage (no es Solicitud recibida) no lo mueve"() {
        given:
        hubspot.stages["90000000001"] = stage

        when:
        Respuesta r = pide([ticketId: "90000000001"])

        then:
        r.estado == 200
        r.cuerpo == [stage: stage, cambiado: false]
        hubspot.parches.isEmpty()

        where:
        stage << ["2", "3", "1425810257", "1425810258", "4"]
    }

    def "sin la tarea de validación pendiente de ese ticket: 403 y no llama a HubSpot"() {
        when:
        Respuesta otraPersona = pide([ticketId: "90000000001"], 4L)
        Respuesta otroTicket = pide([ticketId: "90000000002"])

        then:
        otraPersona.estado == 403
        otroTicket.estado == 403
        otraPersona.cuerpo == [motivo: "sin-tarea-de-validacion"]
        hubspot.lecturas.isEmpty()
        hubspot.parches.isEmpty()
    }

    def "pregunta al motor por la tarea configurada («Validar la solicitud» por defecto)"() {
        given:
        List<String> pedidos = []

        when:
        pide([ticketId: "90000000001"], LINDA, motor([(LINDA): ["90000000001"] as Set], pedidos))

        then:
        pedidos == ["Validar la solicitud"]
    }

    def "si el motor falla al comprobar la tarea: 403 (fallo cerrado)"() {
        given:
        MotorTareas roto = { long u, String n -> throw new IllegalStateException("motor caído") } as MotorTareas

        when:
        Respuesta r = pide([ticketId: "90000000001"], LINDA, roto)

        then:
        r.estado == 403
        hubspot.parches.isEmpty()
    }

    def "HubSpot caído al leer: 502 controlado, sin cambios"() {
        given:
        hubspot.sinRed = true

        when:
        Respuesta r = pide([ticketId: "90000000001"])

        then:
        r.estado == 502
        r.cuerpo == [motivo: "hubspot-no-disponible"]
        hubspot.parches.isEmpty()
    }

    def "HubSpot rechaza el PATCH: 502 con su código, sin su cuerpo"() {
        given:
        hubspot.fallaParche = 429

        when:
        Respuesta r = pide([ticketId: "90000000001"])

        then:
        r.estado == 502
        r.cuerpo == [motivo: "hubspot-no-disponible", estadoHubspot: 429]
    }

    def "ticket que no existe en HubSpot: 404"() {
        given:
        hubspot.stages.clear()

        when:
        Respuesta r = pide([ticketId: "90000000001"])

        then:
        r.estado == 404
    }

    @Unroll
    def "cuerpo inválido #cuerpo → 400 sin llamar a nadie"() {
        given:
        List<String> pedidos = []

        when:
        Respuesta r = pide(cuerpo, LINDA, motor([:], pedidos))

        then:
        r.estado == 400
        pedidos.isEmpty()
        hubspot.lecturas.isEmpty()

        where:
        cuerpo << [[:], [ticketId: ""], [ticketId: "../owners"], [ticketId: 90000000001L], null]
    }

    def "sin token de HubSpot en el servidor: 500 configuración incompleta"() {
        when:
        Respuesta r = pide([ticketId: "90000000001"], LINDA, motor([(LINDA): ["90000000001"] as Set]), "  ")

        then:
        r.estado == 500
        r.cuerpo == [motivo: "configuracion-incompleta"]
    }

    def "la configuración lee los stages y la tarea del fichero"() {
        given:
        Properties p = new Properties()
        p.putAll(["stage.recibido": "10", "stage.enValidacion": "20", "tarea.validacion": "Otra", "caso.variable": "x"])

        when:
        Configuracion c = Configuracion.de(p, [:])

        then:
        c.stageRecibido == "10"
        c.stageEnValidacion == "20"
        c.tareaValidacion == "Otra"
        c.variableCaso == "x"
        CFG.stageRecibido == "1"
        CFG.stageEnValidacion == "2"
        CFG.variableCaso == "preventa"
    }
}
