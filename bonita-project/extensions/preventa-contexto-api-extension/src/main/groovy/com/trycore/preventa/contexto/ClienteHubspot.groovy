package com.trycore.preventa.contexto

/**
 * Lecturas GET y una escritura PATCH contra HubSpot. `ruta` es relativa a la raíz (empieza por `/crm/...`).
 * `leer` devuelve el JSON como mapa, o `null` si HubSpot responde 404. Las dos lanzan {@link FalloHubspot} ante
 * cualquier otro código no 2xx o fallo de red.
 */
interface ClienteHubspot {
    Map leer(String ruta)

    /** PATCH con cuerpo JSON (versión 1.6: el paso a «En validación»). Devuelve el JSON de la respuesta. */
    Map actualizar(String ruta, Map cuerpo)
}
