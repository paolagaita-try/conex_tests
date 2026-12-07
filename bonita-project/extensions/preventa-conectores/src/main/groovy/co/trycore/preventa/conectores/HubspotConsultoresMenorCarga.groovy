package co.trycore.preventa.conectores

import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import org.bonitasoft.engine.connector.AbstractConnector
import org.bonitasoft.engine.connector.ConnectorException
import org.bonitasoft.engine.connector.ConnectorValidationException

/**
 * conn_hubspotCarga — toda la decisión de a quién asignar vive aquí (regla de 4 puntos, bpmn.md).
 * Candidatos: los owners de ownerIds, en ese orden. Carga de cada uno: la SUMA DEL PESO POR PRIORIDAD de sus tickets
 * del pipeline que estén en alguno de los stages de trabajo (no el conteo simple). Así el reparto mide capacidad
 * (más tickets = más suma) y prioridad (un ticket alto pesa más que uno bajo) a la vez. Gana el de menor carga.
 * Desempate (versión 1.8, decisión de la usuaria del 2026-12-07): primero el que tiene menos tickets (conteo sin
 * ponderar); si siguen empatados, el que lleva más tiempo sin recibir un caso según ownersRecientes (owners por orden
 * de asignación, el más reciente primero; quien no aparece nunca recibió uno y va antes). Lee todas las páginas de la
 * búsqueda de HubSpot (antes solo la primera, 100 tickets). Salida: ownerElegido.
 */
class HubspotConsultoresMenorCarga extends AbstractConnector {

    /** Peso de cada prioridad de HubSpot (hs_ticket_priority). Sin prioridad / desconocida → MEDIUM. */
    static final Map<String, Integer> PESO_PRIORIDAD = [
        'URGENT': 4,
        'HIGH'  : 3,
        'MEDIUM': 2,
        'LOW'   : 1
    ]
    static final int PESO_POR_DEFECTO = 2

    /** Tope de páginas de la búsqueda (100 tickets cada una), para no quedar en bucle si HubSpot repitiera «after». */
    static final int MAX_PAGINAS = 100

    static int pesoDe(Object prioridad) {
        String p = (prioridad == null) ? '' : prioridad.toString().trim().toUpperCase()
        return PESO_PRIORIDAD.containsKey(p) ? PESO_PRIORIDAD[p] : PESO_POR_DEFECTO
    }

    @Override
    void validateInputParameters() throws ConnectorValidationException {
        ['urlBase', 'rutaTickets', 'pipelineId', 'ownerIds', 'stages'].each { String n ->
            def v = getInputParameter(n)
            if (v == null || v.toString().trim().isEmpty()) {
                throw new ConnectorValidationException(this, "La entrada «${n}» es obligatoria")
            }
        }
    }

    @Override
    protected void executeBusinessLogic() throws ConnectorException {
        String urlBase = getInputParameter('urlBase').toString().trim()
        String rutaTickets = getInputParameter('rutaTickets').toString().trim()
        String pipelineId = getInputParameter('pipelineId').toString().trim()
        List<String> recientes = lista(getInputParameter('ownersRecientes'))

        List<String> candidatos = lista(getInputParameter('ownerIds'))
        if (candidatos.isEmpty()) {
            throw new ConnectorException('no hay consultores en el reparto')
        }
        List<String> stages = lista(getInputParameter('stages'))

        def excluidoRaw = getInputParameter('ticketId')
        String ticketExcluido = (excluidoRaw == null) ? '' : excluidoRaw.toString().trim()
        List resultados
        try {
            resultados = ticketsActivos(urlBase + rutaTickets + '/search', pipelineId, stages)
        } catch (Exception e) {
            throw new ConnectorException('No se pudo consultar la carga en HubSpot: ' + e.message, e)
        }
        Map<String, Integer> carga = cargaPonderada(resultados, candidatos, ticketExcluido)
        Map<String, Integer> tickets = conteo(resultados, candidatos, ticketExcluido)
        setOutputParameter('ownerElegido', elegir(carga, tickets, candidatos, recientes))
    }

    /** Lista separada por comas, sin espacios ni elementos vacíos (null o vacío: lista vacía). */
    static List<String> lista(Object v) {
        if (v == null) return []
        return v.toString().split(',').collect { it.trim() }.findAll { !it.isEmpty() }
    }

    /**
     * Todos los tickets del pipeline en los stages de trabajo, siguiendo «paging.next.after» de la búsqueda de HubSpot
     * (100 por página). Sin paginar, con más de 100 tickets activos la carga quedaría incompleta.
     */
    static List ticketsActivos(String urlBusqueda, String pipelineId, List<String> stages) {
        List todos = []
        String despues = null
        for (int pagina = 0; pagina < MAX_PAGINAS; pagina++) {
            Map cuerpo = [
                filterGroups: [[filters: [
                    [propertyName: 'hs_pipeline', operator: 'EQ', value: pipelineId],
                    [propertyName: 'hs_pipeline_stage', operator: 'IN', values: stages]
                ]]],
                properties: ['hubspot_owner_id', 'hs_ticket_priority'],
                limit: 100
            ]
            if (despues != null) {
                cuerpo.after = despues
            }
            def json = new JsonSlurper().parseText(Http.post(urlBusqueda, JsonOutput.toJson(cuerpo)))
            todos.addAll(json?.results ?: [])
            def siguiente = json?.paging?.next?.after
            if (siguiente == null || siguiente.toString().isEmpty() || siguiente.toString() == despues) {
                return todos
            }
            despues = siguiente.toString()
        }
        throw new IllegalStateException("la búsqueda de tickets superó ${MAX_PAGINAS} páginas")
    }

    /**
     * Suma ponderada por prioridad de los tickets activos de cada candidato. El ticket que se está asignando
     * (ticketExcluido) no cuenta: si no, su dueño anterior (p. ej. de una corrida fallida o de un reintento) cargaría
     * con él y el reparto dependería de cómo quedó ese ticket, no de la carga real.
     */
    static Map<String, Integer> cargaPonderada(List resultados, List<String> candidatos, String ticketExcluido) {
        return sumar(resultados, candidatos, ticketExcluido) { t -> pesoDe(t?.properties?.hs_ticket_priority) }
    }

    /** Número de tickets activos (sin ponderar) de cada candidato, con la misma exclusión que la carga. */
    static Map<String, Integer> conteo(List resultados, List<String> candidatos, String ticketExcluido) {
        return sumar(resultados, candidatos, ticketExcluido) { t -> 1 }
    }

    private static Map<String, Integer> sumar(List resultados, List<String> candidatos, String ticketExcluido,
                                              Closure<Integer> valor) {
        Map<String, Integer> total = [:]
        candidatos.each { total[it] = 0 }
        String excluido = (ticketExcluido == null) ? '' : ticketExcluido.trim()
        resultados.each { t ->
            if (!excluido.isEmpty() && t?.id != null && t.id.toString() == excluido) {
                return
            }
            def owner = t?.properties?.hubspot_owner_id
            if (owner != null && total.containsKey(owner.toString())) {
                total[owner.toString()] = total[owner.toString()] + valor(t)
            }
        }
        return total
    }

    /**
     * 1. Menor carga ponderada. 2. Si empatan: menos tickets (sin ponderar). 3. Si siguen empatados: el que lleva más
     * tiempo sin recibir un caso. Primero los que no aparecen en «recientes» (nunca recibieron uno), en el orden de
     * candidatos; si todos aparecen, el que aparece más tarde en «recientes» (su último caso es el más antiguo).
     */
    static String elegir(Map<String, Integer> carga, Map<String, Integer> tickets, List<String> candidatos,
                         List<String> recientes) {
        int minima = candidatos.collect { carga[it] }.min()
        List<String> empatados = candidatos.findAll { carga[it] == minima }
        if (empatados.size() > 1) {
            int menosTickets = empatados.collect { tickets[it] ?: 0 }.min()
            empatados = empatados.findAll { (tickets[it] ?: 0) == menosTickets }
        }
        if (empatados.size() == 1) {
            return empatados[0]
        }
        List<String> orden = (recientes ?: []).unique(false)
        String sinCaso = empatados.find { !orden.contains(it) }
        if (sinCaso != null) {
            return sinCaso
        }
        return empatados.max { orden.indexOf(it) }
    }
}
