package co.trycore.preventa.conectores

import org.slf4j.Logger
import org.slf4j.LoggerFactory

import java.net.http.HttpConnectTimeoutException

/**
 * Reintento automático de las llamadas a HubSpot (decisión de la usuaria del 2026-12-10): un fallo temporal se
 * reintenta solo, hasta 3 veces, esperando 1 s, 2 s y 4 s (con tope de 10 s; un 429 respeta «Retry-After»). Si sigue
 * fallando, la excepción sale como antes y la tarea queda en fallo (reintento manual: despliegue-servidor.md).
 *
 * Temporal = sin conexión, tiempo agotado, 429 (límite de peticiones) y 500/502/503/504. Un 4xx distinto de 429 no se
 * reintenta: repetirlo no lo arregla.
 * Una creación (POST que no es lectura) solo se repite aquí cuando es seguro que HubSpot no la procesó (no hubo
 * conexión o respondió 429). Tras un 5xx o un tiempo agotado podría estar creada: la nota lo resuelve buscando su
 * referencia antes de repetir (HubspotNotaCrear.crearSinDuplicar); un archivo no se repite.
 *
 * Configuración (mismas variables que el middleware): HUBSPOT_REINTENTOS (3; 0 lo desactiva) y
 * HUBSPOT_REINTENTO_ESPERA_MS (1000). Las pruebas fijan la espera con la propiedad de sistema
 * «preventa.hubspot.reintento.esperaMs» para no dormir de verdad.
 */
class Reintentos {

    private static final Logger LOG = LoggerFactory.getLogger(Reintentos)

    static final int MAXIMO_DEFECTO = 3
    static final long ESPERA_BASE_DEFECTO_MS = 1000L
    static final long ESPERA_MAXIMA_MS = 10000L
    static final List<Integer> STATUS_TEMPORALES = [500, 502, 503, 504]

    /** Cómo se duerme entre intentos (las pruebas lo sustituyen para medir sin esperar). */
    static Closure dormir = { long ms -> Thread.sleep(ms) }

    static int maximo() {
        String v = System.getenv('HUBSPOT_REINTENTOS')
        if (v != null && v.trim().isInteger()) {
            return Math.max(0, Math.min(10, v.trim().toInteger()))
        }
        return MAXIMO_DEFECTO
    }

    static long esperaBaseMs() {
        for (String v : [System.getProperty('preventa.hubspot.reintento.esperaMs'), System.getenv('HUBSPOT_REINTENTO_ESPERA_MS')]) {
            if (v != null && v.trim().isLong() && v.trim().toLong() > 0) {
                return v.trim().toLong()
            }
        }
        return ESPERA_BASE_DEFECTO_MS
    }

    /** Espera antes del reintento n (1, 2, 3…): Retry-After si vino; si no, base·2^(n-1). Con tope. */
    static long espera(int n, Throwable e) {
        Long retryAfter = (e instanceof HubspotHttpException) ? ((HubspotHttpException) e).retryAfterMs : null
        long calculada = esperaBaseMs() * (1L << Math.min(n - 1, 20))
        return Math.min(retryAfter != null ? retryAfter : calculada, ESPERA_MAXIMA_MS)
    }

    /** ¿La petición seguro no llegó a HubSpot? Sin conexión (no se abrió) o 429 (la rechazó sin procesarla). */
    static boolean noProcesada(Throwable e) {
        if (e instanceof HubspotHttpException) return ((HubspotHttpException) e).status == 429
        return e instanceof ConnectException || e instanceof HttpConnectTimeoutException ||
                e instanceof UnknownHostException
    }

    /** ¿Fallo temporal? Con idempotente=false, solo los que seguro no se procesaron. */
    static boolean temporal(Throwable e, boolean idempotente) {
        if (noProcesada(e)) return true
        if (!idempotente) return false
        if (e instanceof HubspotHttpException) return ((HubspotHttpException) e).status in STATUS_TEMPORALES
        return e instanceof IOException   // tiempo agotado de la respuesta, conexión cortada
    }

    /** Ejecuta la acción reintentando los fallos temporales. que: «MÉTODO url» para el log (sin token). */
    static <T> T ejecutar(String que, boolean idempotente, Closure<T> accion) {
        int n = 0
        while (true) {
            try {
                return accion.call()
            } catch (Exception e) {
                int max = maximo()
                if (!temporal(e, idempotente) || n >= max) {
                    if (n > 0 && temporal(e, idempotente)) {
                        LOG.error("HubSpot sigue fallando tras ${n} reintentos en ${que}: ${resumen(e)}")
                    }
                    throw e
                }
                n++
                long ms = espera(n, e)
                LOG.warn("Fallo temporal de HubSpot en ${que} (${resumen(e)}); reintento ${n} de ${max} en ${ms} ms")
                dormir.call(ms)
            }
        }
    }

    static String resumen(Throwable e) {
        (e instanceof HubspotHttpException) ? "HTTP ${((HubspotHttpException) e).status}" : e.getClass().simpleName
    }
}
