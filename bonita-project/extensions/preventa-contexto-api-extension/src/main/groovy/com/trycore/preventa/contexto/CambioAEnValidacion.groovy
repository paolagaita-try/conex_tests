package com.trycore.preventa.contexto

import groovy.json.JsonSlurper
import org.bonitasoft.web.extension.rest.RestAPIContext
import org.bonitasoft.web.extension.rest.RestApiController
import org.bonitasoft.web.extension.rest.RestApiResponse
import org.bonitasoft.web.extension.rest.RestApiResponseBuilder
import org.slf4j.Logger
import org.slf4j.LoggerFactory

import javax.servlet.http.HttpServletRequest

/** POST preventa/enValidacion. Toda la decisión vive en `PasoAEnValidacion`; aquí solo se cablean el motor, el cliente real y la configuración. */
class CambioAEnValidacion implements RestApiController {

    private static final Logger LOG = LoggerFactory.getLogger(CambioAEnValidacion)

    @Override
    RestApiResponse doHandle(HttpServletRequest request, RestApiResponseBuilder rb, RestAPIContext ctx) {
        try {
            Configuracion cfg = Http.configuracion(ctx)
            Http.json(rb, PasoAEnValidacion.responder(cuerpo(request), ctx.apiSession.userId,
                    new MotorTareasBonita(ctx.apiClient, cfg.variableCaso), System.getenv("HUBSPOT_PRIVATE_APP_TOKEN"), cfg,
                    { String token -> new ClienteHubspotHttp(cfg.urlBase, token, cfg.timeoutMs) }))
        } catch (Throwable t) {
            LOG.error("preventa/enValidacion: falló ({})", t.class.simpleName)
            Http.json(rb, Respuesta.fallo())
        }
    }

    /** El cuerpo JSON como mapa; vacío si no hay cuerpo o no es un objeto JSON (y entonces la petición es inválida). */
    static Map cuerpo(HttpServletRequest request) {
        String texto = request.reader?.text
        if (!texto?.trim()) return [:]
        try {
            def j = new JsonSlurper().parseText(texto)
            j instanceof Map ? (Map) j : [:]
        } catch (Exception ignorada) {
            [:]
        }
    }
}
