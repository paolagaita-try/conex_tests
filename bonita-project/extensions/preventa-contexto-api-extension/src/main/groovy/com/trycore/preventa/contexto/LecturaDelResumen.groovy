package com.trycore.preventa.contexto

import org.bonitasoft.web.extension.rest.RestAPIContext
import org.bonitasoft.web.extension.rest.RestApiController
import org.bonitasoft.web.extension.rest.RestApiResponse
import org.bonitasoft.web.extension.rest.RestApiResponseBuilder
import org.slf4j.Logger
import org.slf4j.LoggerFactory

import javax.servlet.http.HttpServletRequest

/** GET preventa/resumen (versión 1.7). Toda la decisión vive en `ResumenDeTickets`; aquí solo se cablean el cliente real y el token. */
class LecturaDelResumen implements RestApiController {

    private static final Logger LOG = LoggerFactory.getLogger(LecturaDelResumen)

    @Override
    RestApiResponse doHandle(HttpServletRequest request, RestApiResponseBuilder rb, RestAPIContext ctx) {
        try {
            Configuracion cfg = Http.configuracion(ctx)
            Http.json(rb, ResumenDeTickets.responder(request.parameterMap, System.getenv("HUBSPOT_PRIVATE_APP_TOKEN"),
                    { String token -> new ClienteHubspotHttp(cfg.urlBase, token, cfg.timeoutMs) }))
        } catch (Throwable t) {
            LOG.error("preventa/resumen: falló la consulta ({})", t.class.simpleName)
            Http.json(rb, Respuesta.fallo())
        }
    }
}
