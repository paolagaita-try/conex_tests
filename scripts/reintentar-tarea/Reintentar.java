import org.bonitasoft.engine.api.APIClient;
import org.bonitasoft.engine.api.ApiAccessType;
import org.bonitasoft.engine.api.ProcessAPI;
import org.bonitasoft.engine.bpm.flownode.FlowNodeInstance;
import org.bonitasoft.engine.bpm.flownode.FlowNodeInstanceNotFoundException;
import org.bonitasoft.engine.bpm.flownode.FlowNodeInstanceSearchDescriptor;
import org.bonitasoft.engine.search.SearchOptionsBuilder;
import org.bonitasoft.engine.util.APITypeManager;

import java.util.HashMap;
import java.util.Map;

/**
 * Reintenta tareas en fallo de Bonita Community (ProcessAPI.retryTask por la API HTTP del motor), porque ni el portal
 * ni la REST API lo ofrecen en esta edición. Sin argumentos, lista las tareas en fallo; con ids, reintenta cada una.
 *
 * Todo por variables de entorno (nunca contraseñas en la línea de comandos):
 *   BONITA_URL          servidor, sin /bonita (por defecto http://localhost:8080)
 *   HTTP_API_USUARIO    usuario de Tomcat con el rol bonita-http-api (por defecto http-api)
 *   HTTP_API_PASSWORD   su contraseña (obligatoria)
 *   BONITA_USUARIO      usuario de Bonita con perfil Administrador (obligatorio)
 *   BONITA_CONTRASENA   su contraseña (obligatoria)
 * Procedimiento: docs/08-construccion/despliegue-servidor.md, «Reintentar una tarea en fallo».
 */
public class Reintentar {

    public static void main(String[] args) throws Exception {
        Map<String, String> p = new HashMap<>();
        p.put("server.url", entorno("BONITA_URL", "http://localhost:8080"));
        p.put("application.name", "bonita");
        p.put("basicAuthentication.active", "true");
        p.put("basicAuthentication.username", entorno("HTTP_API_USUARIO", "http-api"));
        p.put("basicAuthentication.password", obligatoria("HTTP_API_PASSWORD"));
        APITypeManager.setAPITypeAndParams(ApiAccessType.HTTP, p);

        APIClient cliente = new APIClient();
        cliente.login(obligatoria("BONITA_USUARIO"), obligatoria("BONITA_CONTRASENA"));
        try {
            ProcessAPI api = cliente.getProcessAPI();
            if (args.length == 0) {
                listarEnFallo(api);
                return;
            }
            for (String a : args) {
                long id = Long.parseLong(a.trim());
                FlowNodeInstance t;
                try {
                    t = api.getFlowNodeInstance(id);
                } catch (FlowNodeInstanceNotFoundException e) {
                    System.out.println("tarea " + id + ": no existe o ya terminó; no se toca");
                    continue;
                }
                if (!"failed".equals(t.getState())) {
                    System.out.println("tarea " + id + " («" + t.getName() + "») no está en fallo (" + t.getState() + "); no se toca");
                    continue;
                }
                api.retryTask(id);
                System.out.println("tarea " + id + " («" + t.getName() + "», caso " + t.getRootContainerId() + ") reintentada");
            }
        } finally {
            cliente.logout();
        }
    }

    private static void listarEnFallo(ProcessAPI api) throws Exception {
        var opciones = new SearchOptionsBuilder(0, 100)
                .filter(FlowNodeInstanceSearchDescriptor.STATE_NAME, "failed").done();
        var r = api.searchFlowNodeInstances(opciones);
        if (r.getCount() == 0) {
            System.out.println("no hay tareas en fallo");
        }
        for (FlowNodeInstance t : r.getResult()) {
            System.out.println("tarea " + t.getId() + " | caso " + t.getRootContainerId() + " | " + t.getName()
                    + " | desde " + t.getLastUpdateDate());
        }
    }

    private static String entorno(String nombre, String defecto) {
        String v = System.getenv(nombre);
        return (v == null || v.isBlank()) ? defecto : v.trim();
    }

    private static String obligatoria(String nombre) {
        String v = System.getenv(nombre);
        if (v == null || v.isBlank()) {
            System.err.println("Falta la variable de entorno " + nombre);
            System.exit(2);
        }
        return v;
    }
}
