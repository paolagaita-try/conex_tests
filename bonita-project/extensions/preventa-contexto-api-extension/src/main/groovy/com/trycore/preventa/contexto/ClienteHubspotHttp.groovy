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

    @Override
    Map leer(String ruta) {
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

    @Override
    Map actualizar(String ruta, Map cuerpo) {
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
