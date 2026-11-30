package com.trycore.preventa.contexto

import org.slf4j.Logger
import org.slf4j.LoggerFactory

/**
 * preventa/enValidacion (versión 1.6, decisión de la usuaria del 2026-11-27): al pulsar la consultora «Iniciar validación» en la tarea
 * «Validar la solicitud», el ticket pasa de «Solicitud recibida» a «En validación».
 *
 * validar el cuerpo → token → ¿la persona tiene pendiente esa tarea en un caso de ese ticket? (si no, 403; si el motor
 * falla, también 403: fallo cerrado) → stage actual en HubSpot → solo si es `stageRecibido`, PATCH a
 * `stageEnValidacion`. Idempotente: en cualquier otro stage no toca nada y responde `cambiado: false`.
 * Respuesta: `{stage, cambiado}`. Ticket inexistente en HubSpot → 404; HubSpot caído → 502 (el formulario sigue).
 */
class PasoAEnValidacion {

    private static final Logger LOG = LoggerFactory.getLogger(PasoAEnValidacion)

    static Respuesta responder(Map cuerpo, long usuario, MotorTareas motor, String token, Configuracion cfg,
                               Closure<ClienteHubspot> fabrica) {
        String ticketId = ticketId(cuerpo)
        if (ticketId == null) return Respuesta.peticionInvalida()
        if (!token?.trim()) return Respuesta.sinToken()
        if (!tieneLaTarea(motor, usuario, ticketId, cfg.tareaValidacion)) return Respuesta.prohibido()
        try {
            ClienteHubspot hs = fabrica.call(token.trim())
            Map ticket = hs.leer("/crm/v3/objects/tickets/" + ticketId + "?properties=hs_pipeline_stage")
            if (ticket == null) return Respuesta.noEncontrado()
            String stage = (ticket.properties as Map)?.get("hs_pipeline_stage") as String
            if (stage != cfg.stageRecibido) return Respuesta.ok([stage: stage, cambiado: false])
            hs.actualizar("/crm/v3/objects/tickets/" + ticketId, [properties: [hs_pipeline_stage: cfg.stageEnValidacion]])
            LOG.info("preventa/enValidacion: ticket {} de {} a {}", ticketId, cfg.stageRecibido, cfg.stageEnValidacion)
            Respuesta.ok([stage: cfg.stageEnValidacion, cambiado: true])
        } catch (FalloHubspot f) {
            LOG.warn("preventa/enValidacion: {}", f.message) // sin token ni cuerpo de HubSpot
            Respuesta.falloHubspot(f.estado)
        }
    }

    /** `{"ticketId": "<alfanumérico con guiones>"}`: nada que pueda alterar la ruta de HubSpot. */
    static String ticketId(Map cuerpo) {
        def v = cuerpo?.get("ticketId")
        v instanceof String && v ==~ /[A-Za-z0-9-]{1,40}/ ? (String) v : null
    }

    private static boolean tieneLaTarea(MotorTareas motor, long usuario, String ticketId, String tarea) {
        try {
            ticketId in motor.ticketsConTareaPendiente(usuario, tarea)
        } catch (Exception e) {
            LOG.warn("preventa/enValidacion: no se pudo comprobar la tarea ({})", e.class.simpleName)
            false
        }
    }
}
