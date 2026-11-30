package com.trycore.preventa.contexto

import org.slf4j.Logger
import org.slf4j.LoggerFactory

/**
 * preventa/contexto: validar → token → ticket (con sus asociaciones) → primer Negocio → empresa → contactos → owner.
 * Solo el ticket es obligatorio: si no existe, 404; lo demás que falte (sin Negocio, sin empresa, owner bot o borrado)
 * sale como `null` (o lista vacía en contactos), no como error. Cualquier otro fallo de HubSpot → 502 sin su cuerpo.
 * La empresa y los contactos salen del Negocio si lo hay; si no, de las asociaciones directas del ticket.
 *
 * Versión 1.6: el ticket trae además `estado` ({id, etiqueta}: el stage y su nombre en el pipeline del ticket) y
 * `comercialCreadorNombre` («Nombre Apellido» del owner cuyo id está en `comercial_creador`). Los dos son de apoyo:
 * si HubSpot no los da (pipeline u owner inexistente, o error al leerlos), salen como `etiqueta: null` / `null` y el
 * contexto se responde igual.
 *
 * Versión 1.6.1: cada objeto (ticket, Negocio, empresa, contactos) trae `etiquetas` y `legibles` ({@link NombresLegibles}):
 * la etiqueta real de cada propiedad y su valor legible (nombre del owner, del pipeline y de la etapa, etiqueta de la
 * opción). Lo que no se resuelve no aparece: el formulario muestra el valor crudo, nunca uno inventado.
 */
class ContextoPreventa {

    private static final Logger LOG = LoggerFactory.getLogger(ContextoPreventa)
    static final String PARAMETRO = "ticketId"

    /** @param fabrica crea el cliente con el token; solo se llama tras validar la petición y tener token. */
    static Respuesta responder(Map<String, String[]> parametros, String token, Configuracion cfg,
                               Closure<ClienteHubspot> fabrica) {
        String ticketId = ticketId(parametros)
        if (ticketId == null) return Respuesta.peticionInvalida()
        if (!token?.trim()) return Respuesta.sinToken()
        try {
            ClienteHubspot hs = fabrica.call(token.trim())
            Map ticket = hs.leer("/crm/v3/objects/tickets/" + ticketId + "?properties=" + Propiedades.TICKET.join(",") +
                    "&associations=deals,companies,contacts")
            if (ticket == null) return Respuesta.noEncontrado()

            Map deal = null
            String dealId = primero(ticket, "deals")
            if (dealId) deal = hs.leer("/crm/v3/objects/deals/" + dealId + "?properties=" + Propiedades.DEAL.join(",") +
                    "&associations=companies,contacts")

            String companyId = (deal ? primero(deal, "companies") : null) ?: primero(ticket, "companies")
            Map company = companyId ? hs.leer("/crm/v3/objects/companies/" + companyId + "?properties=" +
                    Propiedades.COMPANY.join(",")) : null

            List<String> idsContactos = (deal ? ids(deal, "contacts") : [])
            if (!idsContactos) idsContactos = ids(ticket, "contacts")
            NombresLegibles nombres = new NombresLegibles(hs)
            List<Map> contactos = idsContactos.take(cfg.maximoContactos).collect { String id ->
                hs.leer("/crm/v3/objects/contacts/" + id + "?properties=" + Propiedades.CONTACT.join(","))
            }.findAll { it != null }.collect { objeto(it) + nombres.deObjeto("contacts", it.properties as Map) }

            Map owner = null
            String ownerId = (ticket.properties as Map)?.get("hubspot_owner_id") as String
            if (ownerId ==~ /[0-9]{1,20}/ && !(ownerId in cfg.ownersExcluidos)) {
                Map o = hs.leer("/crm/v3/owners/" + ownerId)
                owner = o ? Propiedades.OWNER.collectEntries { [(it): o[it]] } : null
            }

            Map ticketOut = objeto(ticket) + nombres.deObjeto("tickets", ticket.properties as Map) +
                    [estado: estado(nombres, ticket.properties as Map),
                     comercialCreadorNombre: comercialCreador(nombres, ticket.properties as Map)]
            Map dealOut = deal ? objeto(deal) + nombres.deObjeto("deals", deal.properties as Map) : null
            Map companyOut = company ? objeto(company) + nombres.deObjeto("companies", company.properties as Map) : null
            Respuesta.ok([ticket : ticketOut, deal: dealOut, company: companyOut, contacts: contactos, owner: owner])
        } catch (FalloHubspot f) {
            LOG.warn("preventa/contexto: {}", f.message) // el mensaje solo lleva código y ruta, nunca el token
            Respuesta.falloHubspot(f.estado)
        }
    }

    /** El stage del ticket y su etiqueta en el pipeline; la etiqueta es `null` si no se puede leer. */
    static Map estado(ClienteHubspot hs, Map propiedades) { estado(new NombresLegibles(hs), propiedades) }

    static Map estado(NombresLegibles nombres, Map propiedades) {
        String stage = propiedades?.get("hs_pipeline_stage") as String
        String pipeline = propiedades?.get("hs_pipeline") as String
        if (!stage) return null
        String etiqueta = ((nombres.pipeline("tickets", pipeline)?.stages ?: []) as List<Map>)
                .find { (it.id as String) == stage }?.label as String
        [id: stage, etiqueta: etiqueta]
    }

    /** «Nombre Apellido» del owner de `comercial_creador`; `null` si no es un id de owner o no se puede leer. */
    static String comercialCreador(ClienteHubspot hs, Map propiedades) { comercialCreador(new NombresLegibles(hs), propiedades) }

    static String comercialCreador(NombresLegibles nombres, Map propiedades) {
        String id = (propiedades?.get("comercial_creador") as String)?.trim()
        nombres.owner(id)
    }

    /** Un único `ticketId` alfanumérico (con guiones), sin otros parámetros: nada que pueda alterar la ruta de HubSpot. */
    static String ticketId(Map<String, String[]> p) {
        if (p == null || p.keySet() != ([PARAMETRO] as Set)) return null
        String[] v = p[PARAMETRO]
        v != null && v.length == 1 && v[0] ==~ /[A-Za-z0-9-]{1,40}/ ? v[0] : null
    }

    /** id + propiedades; fuera las asociaciones y metadatos de HubSpot. */
    private static Map objeto(Map o) { [id: o.id as String, properties: (o.properties ?: [:])] }

    private static List<String> ids(Map o, String tipo) {
        List<Map> r = (((o.associations as Map)?.get(tipo) as Map)?.get("results") ?: []) as List<Map>
        // la etiqueta primaria (sin «unlabeled») primero; HubSpot repite el id con cada etiqueta
        List<Map> ordenadas = r.findAll { !(it.type as String)?.contains("unlabeled") } + r
        ordenadas.collect { it.id as String }.findAll { it }.unique()
    }

    private static String primero(Map o, String tipo) { ids(o, tipo) ? ids(o, tipo)[0] : null }
}
