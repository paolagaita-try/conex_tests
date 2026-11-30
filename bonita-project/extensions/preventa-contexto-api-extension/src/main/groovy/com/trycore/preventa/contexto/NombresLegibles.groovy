package com.trycore.preventa.contexto

import org.slf4j.Logger
import org.slf4j.LoggerFactory

/**
 * Nombres reales de HubSpot para lo que los objetos traen como ids o códigos (versión 1.6.1): la usuaria pidió que los
 * formularios muestren solo información real y legible, nada inventado.
 *
 * Por objeto devuelve dos mapas, solo con las propiedades que tienen valor:
 *  - `etiquetas`: la etiqueta de la propiedad en HubSpot (GET /crm/v3/properties/{tipo});
 *  - `legibles`: el valor legible cuando difiere del crudo: el nombre del owner para las propiedades de owner
 *    (`hubspot_owner_id`, `comercial_creador` y las que HubSpot marca con `referencedObjectType: OWNER`), el nombre del
 *    pipeline y de la etapa (tickets: `hs_pipeline`/`hs_pipeline_stage`; Negocios: `pipeline`/`dealstage`) y la
 *    etiqueta de la opción en las propiedades de lista (varias opciones separadas por «;» se unen con «, »).
 *
 * Lo que no se puede resolver (404, error de HubSpot, id que no existe) NO entra en `legibles`: el formulario muestra
 * entonces el valor crudo, nunca uno inventado. Cada pipeline, owner y esquema se lee una sola vez por petición.
 */
class NombresLegibles {

    private static final Logger LOG = LoggerFactory.getLogger(NombresLegibles)
    static final Set<String> PROPIEDADES_DE_OWNER = ["hubspot_owner_id", "comercial_creador"].asImmutable() as Set

    private final ClienteHubspot hs
    private final Map<String, List<Map>> esquemas = [:]
    private final Map<String, Map> pipelines = [:]
    private final Map<String, String> owners = [:]

    NombresLegibles(ClienteHubspot hs) { this.hs = hs }

    /** `[etiquetas: [prop: etiqueta], legibles: [prop: valor legible]]` del objeto de ese tipo (`tickets`, `deals`…). */
    Map<String, Map<String, String>> deObjeto(String tipo, Map propiedades) {
        Map<String, String> etiquetas = [:]
        Map<String, String> legibles = [:]
        Map<String, Map> definiciones = (esquema(tipo) ?: []).collectEntries { [(it.name as String): it] }
        (propiedades ?: [:]).each { k, v ->
            String clave = k as String
            String valor = v == null ? null : (v as String).trim()
            if (!valor) return
            Map definicion = definiciones[clave]
            String etiqueta = definicion?.label as String
            if (etiqueta) etiquetas[clave] = etiqueta
            String legible = legible(tipo, clave, valor, definicion, propiedades)
            if (legible && legible != valor) legibles[clave] = legible
        }
        [etiquetas: etiquetas, legibles: legibles]
    }

    private String legible(String tipo, String clave, String valor, Map definicion, Map propiedades) {
        if (clave in PROPIEDADES_DE_OWNER || definicion?.referencedObjectType == "OWNER") return owner(valor)
        if (tipo == "tickets" && clave == "hs_pipeline") return pipeline("tickets", valor)?.label as String
        if (tipo == "tickets" && clave == "hs_pipeline_stage") return etapa("tickets", propiedades?.hs_pipeline as String, valor)
        if (tipo == "deals" && clave == "pipeline") return pipeline("deals", valor)?.label as String
        if (tipo == "deals" && clave == "dealstage") return etapa("deals", propiedades?.pipeline as String, valor)
        List<Map> opciones = (definicion?.options ?: []) as List<Map>
        if (!opciones) return null
        Map<String, String> porValor = opciones.collectEntries { [(it.value as String): it.label as String] }
        List<String> partes = valor.split(";").collect { it.trim() }.findAll { it }
        if (!partes.every { porValor[it] }) return null // alguna opción no está en el esquema: el crudo
        partes.collect { porValor[it] }.join(", ")
    }

    /** «Nombre Apellido» del owner; `null` si el id no es de owner, no existe o HubSpot falla. */
    String owner(String id) {
        if (id == null || !(id ==~ /[0-9]{1,20}/)) return null
        if (owners.containsKey(id)) return owners[id]
        String nombre = null
        try {
            Map o = hs.leer("/crm/v3/owners/" + id)
            nombre = [o?.firstName, o?.lastName].findAll { it }.join(" ").trim() ?: null
        } catch (FalloHubspot f) {
            LOG.warn("preventa/contexto: sin nombre del owner: {}", f.message)
        }
        owners[id] = nombre
        nombre
    }

    /** El pipeline (con sus etapas) del tipo de objeto; `null` si no existe o HubSpot falla. */
    Map pipeline(String tipo, String id) {
        if (id == null || !(id ==~ /[A-Za-z0-9-]{1,40}/)) return null
        String clave = tipo + "/" + id
        if (pipelines.containsKey(clave)) return pipelines[clave]
        Map p = null
        try {
            p = hs.leer("/crm/v3/pipelines/" + tipo + "/" + id)
        } catch (FalloHubspot f) {
            LOG.warn("preventa/contexto: sin el pipeline {}: {}", clave, f.message)
        }
        pipelines[clave] = p
        p
    }

    private String etapa(String tipo, String idPipeline, String idEtapa) {
        ((pipeline(tipo, idPipeline)?.stages ?: []) as List<Map>).find { (it.id as String) == idEtapa }?.label as String
    }

    private List<Map> esquema(String tipo) {
        if (esquemas.containsKey(tipo)) return esquemas[tipo]
        List<Map> r = null
        try {
            r = (hs.leer("/crm/v3/properties/" + tipo)?.results ?: []) as List<Map>
        } catch (FalloHubspot f) {
            LOG.warn("preventa/contexto: sin el esquema de {}: {}", tipo, f.message)
        }
        esquemas[tipo] = r
        r
    }
}
