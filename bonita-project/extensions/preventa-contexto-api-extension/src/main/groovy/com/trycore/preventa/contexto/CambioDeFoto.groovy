package com.trycore.preventa.contexto

import org.bonitasoft.engine.identity.UserUpdater
import org.bonitasoft.web.extension.rest.RestAPIContext
import org.bonitasoft.web.extension.rest.RestApiController
import org.bonitasoft.web.extension.rest.RestApiResponse
import org.bonitasoft.web.extension.rest.RestApiResponseBuilder
import org.slf4j.Logger
import org.slf4j.LoggerFactory

import javax.servlet.http.HttpServletRequest

/** POST preventa/fotoDePerfil. La decisión vive en `FotoDePerfil`; aquí solo se cablea la IdentityAPI del motor. */
class CambioDeFoto implements RestApiController {

    private static final Logger LOG = LoggerFactory.getLogger(CambioDeFoto)

    @Override
    RestApiResponse doHandle(HttpServletRequest request, RestApiResponseBuilder rb, RestAPIContext ctx) {
        try {
            def identidad = ctx.apiClient.identityAPI
            FotoDePerfil.Guardado motor = { long id, FotoDePerfil.Icono icono ->
                identidad.updateUser(id, new UserUpdater().setIcon(icono.nombre, icono.contenido))
            } as FotoDePerfil.Guardado
            Http.json(rb, FotoDePerfil.responder(CambioAEnValidacion.cuerpo(request), ctx.apiSession.userId, motor))
        } catch (Throwable t) {
            LOG.error("preventa/fotoDePerfil: falló ({})", t.class.simpleName)
            Http.json(rb, new Respuesta(500, [motivo: 'error-al-guardar']))
        }
    }
}
