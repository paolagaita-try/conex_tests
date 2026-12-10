package com.trycore.preventa.contexto

import groovy.json.JsonOutput
import groovy.json.JsonSlurper

import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/**
 * El cliente real: el token va en la cabecera `Authorization` (nunca en la URL ni en los logs). Las lecturas usan
 * HttpURLConnection; el PATCH, `java.net.http.HttpClient` (JDK 17), porque HttpURLConnection no admite PATCH.
 *
 * Reintento automático (decisión de la usuaria del 2026-12-10): las dos operaciones son repetibles sin efecto doble
 * (leer; PATCH que fija un stage), así que un fallo temporal (sin respuesta, 429, 500, 502, 503, 504) se reintenta
 * solo, hasta 3 veces (`HUBSPOT_REINTENTOS`). Aquí espera la persona del formulario, por eso las esperas son más
 * cortas que en los conectores: 0,5 s, 1 s y 2 s. Un 4xx (salvo 429) sale al primer intento.
 */
class ClienteHubspotHttp implements ClienteHubspot {

    private final String urlBase
    private final String token
    private final int timeoutMs

    ClienteHubspotHttp(String urlBase, String token, int timeoutMs) {
        this.urlBase = urlBase
        this.token = token
        this.timeoutMs = timeoutMs
    }

    static final List<Integer> ESTADOS_TEMPORALES = [429, 500, 502, 503, 504]
    static final long ESPERA_BASE_MS = 500L

    /** Cómo se duerme entre intentos (las pruebas lo sustituyen). */
    static Closure dormir = { long ms -> Thread.sleep(ms) }

    static boolean temporal(FalloHubspot f) { f.estado == null || f.estado in ESTADOS_TEMPORALES }

    static int maximo() {
        String v = System.getenv("HUBSPOT_REINTENTOS")
        (v != null && v.trim().isInteger()) ? Math.max(0, Math.min(10, v.trim().toInteger())) : 3
    }

    static long esperaBaseMs() {
        String v = System.getProperty("preventa.hubspot.reintento.esperaMs")
        (v != null && v.trim().isLong() && v.trim().toLong() > 0) ? v.trim().toLong() : ESPERA_BASE_MS
    }

    private static <T> T conReintentos(Closure<T> accion) {
        int n = 0
        while (true) {
            try {
                return accion.call()
            } catch (FalloHubspot f) {
                if (!temporal(f) || n >= maximo()) throw f
                n++
                dormir.call(esperaBaseMs() * (1L << (n - 1)))
            }
        }
    }

    @Override
    Map leer(String ruta) {
        conReintentos { leerUnaVez(ruta) }
    }

    @Override
    Map actualizar(String ruta, Map cuerpo) {
        conReintentos { actualizarUnaVez(ruta, cuerpo) }
    }

    private Map leerUnaVez(String ruta) {
        HttpURLConnection c
        try {
            c = (HttpURLConnection) new URL(urlBase + ruta).openConnection()
            c.requestMethod = "GET"
            c.connectTimeout = timeoutMs
            c.readTimeout = timeoutMs
            c.setRequestProperty("Authorization", "Bearer " + token)
            c.setRequestProperty("Accept", "application/json")
            int estado = c.responseCode
            if (estado == 404) return null
            if (estado < 200 || estado >= 300) throw new FalloHubspot(estado, "HubSpot respondió " + estado + " en " + sinConsulta(ruta))
            (Map) new JsonSlurper().parse(c.inputStream, "UTF-8")
        } catch (FalloHubspot f) {
            throw f
        } catch (Exception e) {
            throw new FalloHubspot(null, "HubSpot no respondió en " + sinConsulta(ruta) + ": " + e.class.simpleName, e)
        } finally {
            c?.disconnect()
        }
    }

    private Map actualizarUnaVez(String ruta, Map cuerpo) {
        try {
            HttpClient cliente = HttpClient.newBuilder().connectTimeout(Duration.ofMillis(timeoutMs)).build()
            HttpRequest peticion = HttpRequest.newBuilder(URI.create(urlBase + ruta))
                    .timeout(Duration.ofMillis(timeoutMs))
                    .header("Authorization", "Bearer " + token)
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json")
                    .method("PATCH", HttpRequest.BodyPublishers.ofString(JsonOutput.toJson(cuerpo)))
                    .build()
            HttpResponse<String> r = cliente.send(peticion, HttpResponse.BodyHandlers.ofString())
            if (r.statusCode() < 200 || r.statusCode() >= 300) {
                throw new FalloHubspot(r.statusCode(), "HubSpot respondió " + r.statusCode() + " en " + sinConsulta(ruta))
            }
            r.body() ? (Map) new JsonSlurper().parseText(r.body()) : [:]
        } catch (FalloHubspot f) {
            throw f
        } catch (Exception e) {
            throw new FalloHubspot(null, "HubSpot no respondió en " + sinConsulta(ruta) + ": " + e.class.simpleName, e)
        }
    }

    private static String sinConsulta(String ruta) { ruta.split("[?]")[0] }
}
