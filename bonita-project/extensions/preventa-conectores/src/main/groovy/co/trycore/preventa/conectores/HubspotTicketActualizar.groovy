package co.trycore.preventa.conectores

import groovy.json.JsonOutput
import org.bonitasoft.engine.connector.AbstractConnector
import org.bonitasoft.engine.connector.ConnectorException
import org.bonitasoft.engine.connector.ConnectorValidationException

/**
 * conn_hubspotActualizar — fija el stage del ticket y/o su propietario.
 * PATCH {urlBase}{rutaTickets}/{ticketId} con {properties:{[hs_pipeline_stage], [hubspot_owner_id]}}.
 * Un stageId vacío significa «no enviar hs_pipeline_stage» (el stage no cambia): así lo usa 6_actualizarTicket desde la
 * versión 1.6, que solo pone el propietario y deja el ticket en «Solicitud recibida» hasta que la consultora abre la
 * tarea (decisión de la usuaria, 2026-11-27). Un ownerId vacío significa «no enviar hubspot_owner_id» (no se borra el
 * propietario). Al menos uno de los dos debe venir: un PATCH vacío no tiene sentido y se rechaza al validar.
 * En 6_actualizarTicket el propietario es obligatorio: la expresión de ownerId falla antes si el caso no tiene consultor.
 */
class HubspotTicketActualizar extends AbstractConnector {

    @Override
    void validateInputParameters() throws ConnectorValidationException {
        ['urlBase', 'rutaTickets', 'ticketId'].each { String n ->
            if (texto(n).isEmpty()) {
                throw new ConnectorValidationException(this, "La entrada «${n}» es obligatoria")
            }
        }
        if (texto('stageId').isEmpty() && texto('ownerId').isEmpty()) {
            throw new ConnectorValidationException(this, 'Hace falta «stageId» u «ownerId»: no hay nada que actualizar')
        }
    }

    @Override
    protected void executeBusinessLogic() throws ConnectorException {
        String stageId = texto('stageId')
        String ownerId = texto('ownerId')
        Map<String, String> propiedades = [:]
        if (!stageId.isEmpty()) propiedades['hs_pipeline_stage'] = stageId
        if (!ownerId.isEmpty()) propiedades['hubspot_owner_id'] = ownerId
        try {
            def cuerpo = JsonOutput.toJson([properties: propiedades])
            Http.patch(texto('urlBase') + texto('rutaTickets') + '/' + texto('ticketId'), cuerpo)
        } catch (Exception e) {
            throw new ConnectorException('No se pudo actualizar el ticket en HubSpot: ' + e.message, e)
        }
    }

    private String texto(String nombre) {
        def v = getInputParameter(nombre)
        v == null ? '' : v.toString().trim()
    }
}
