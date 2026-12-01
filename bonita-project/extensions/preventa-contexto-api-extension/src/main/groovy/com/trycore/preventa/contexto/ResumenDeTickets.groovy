package com.trycore.preventa.contexto

import org.slf4j.Logger
import org.slf4j.LoggerFactory

/**
 * preventa/resumen?ticketIds=a,b,c (versión 1.7, el portal de tareas): lo poco que la lista de tareas necesita de cada
 * ticket, de varios tickets en una sola petición, sin el contexto completo (ese lee además contactos, owner y nombres
 * legibles: demasiadas llamadas a HubSpot para una lista).
 *
 * Por ticket: `asunto` (subject), `prioridad` (`hs_ticket_priority`, el valor interno de HubSpot: HIGH, MEDIUM, LOW…),
 * `fechaVencimiento` (la propiedad propia `fecha_de_vencimiento`, tal como la da HubSpot; `null` si está vacía) y
 * `cliente`: el nombre de la empresa asociada (la del Negocio y, sin ella, la del ticket, igual que preventa/contexto);
 * sin empresa, el nombre del Negocio; sin Negocio, el asunto del ticket. `clienteOrigen` dice de dónde salió
 * (`empresa`, `negocio`, `ticket` o `null` si no hay nada). Nada se inventa: lo que HubSpot no tiene sale `null`.
 *
 * Un ticket que no existe sale como `null` en el mapa (los demás se responden igual). Cualquier otro fallo de HubSpot
 * es 502 para toda la petición, sin su cuerpo. Como máximo {@link #MAXIMO} tickets por petición; ids alfanuméricos.
 */
class ResumenDeTickets {

    private static final Logger LOG = LoggerFactory.getLogger(ResumenDeTickets)
    static final String PARAMETRO = "ticketIds"
    static final int MAXIMO = 50
    static final List<String> PROPIEDADES = ["subject", "hs_ticket_priority", "fecha_de_vencimiento"].asImmutable()

    static Respuesta responder(Map<String, String[]> parametros, String token, Closure<ClienteHubspot> fabrica) {
        List<String> ids = ticketIds(parametros)
        if (ids == null) return new Respuesta(400, [motivo: "ticketIds-invalidos"])
        if (!token?.trim()) return Respuesta.sinToken()
        try {
            ClienteHubspot hs = fabrica.call(token.trim())
            Map<String, String> empresas = [:]   // id de empresa -> nombre: una empresa se lee una vez por petición
            Map<String, Map> resumenes = ids.collectEntries { String id -> [(id): resumen(hs, id, empresas)] }
            Respuesta.ok([tickets: resumenes])
        } catch (FalloHubspot f) {
            LOG.warn("preventa/resumen: {}", f.message) // solo código y ruta, nunca el token
            Respuesta.falloHubspot(f.estado)
        }
    }

    private static Map resumen(ClienteHubspot hs, String id, Map<String, String> empresas) {
        Map ticket = hs.leer("/crm/v3/objects/tickets/" + id + "?properties=" + PROPIEDADES.join(",") +
                "&associations=deals,companies")
        if (ticket == null) return null
        Map p = (ticket.properties ?: [:]) as Map
        String asunto = texto(p.subject)

        Map deal = null
        String dealId = primero(ticket, "deals")
        if (dealId) deal = hs.leer("/crm/v3/objects/deals/" + dealId + "?properties=dealname&associations=companies")
        String companyId = (deal ? primero(deal, "companies") : null) ?: primero(ticket, "companies")
        String empresa = null
        if (companyId) {
            if (!empresas.containsKey(companyId)) {
                Map c = hs.leer("/crm/v3/objects/companies/" + companyId + "?properties=name")
                empresas[companyId] = texto((c?.properties as Map)?.name)
            }
            empresa = empresas[companyId]
        }
        String negocio = texto((deal?.properties as Map)?.dealname)

        String cliente = empresa ?: negocio ?: asunto
        String origen = empresa ? "empresa" : negocio ? "negocio" : asunto ? "ticket" : null
        [id: ticket.id as String ?: id, asunto: asunto, prioridad: texto(p.hs_ticket_priority),
         fechaVencimiento: texto(p.fecha_de_vencimiento), cliente: cliente, clienteOrigen: origen]
    }

    /** `ticketIds=a,b,c`: el único parámetro, de 1 a {@link #MAXIMO} ids alfanuméricos (con guiones), sin repetir. */
    static List<String> ticketIds(Map<String, String[]> p) {
        if (p == null || p.keySet() != ([PARAMETRO] as Set)) return null
        String[] v = p[PARAMETRO]
        if (v == null || v.length != 1 || v[0] == null) return null
        List<String> ids = v[0].split(",")*.trim().findAll { it }.unique()
        if (!ids || ids.size() > MAXIMO || !ids.every { it ==~ /[A-Za-z0-9-]{1,40}/ }) return null
        ids
    }

    private static String texto(Object v) {
        String s = v == null ? null : v.toString().trim()
        s ? s : null
    }

    private static String primero(Map o, String tipo) {
        List<Map> r = (((o.associations as Map)?.get(tipo) as Map)?.get("results") ?: []) as List<Map>
        List<Map> ordenadas = r.findAll { !(it.type as String)?.contains("unlabeled") } + r
        ordenadas.collect { it.id as String }.find { it }
    }
}
