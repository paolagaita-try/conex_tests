# Inicio de sesión (diseño «Bonita Login»)

La página de inicio de sesión de Bonita (`server/webapps/bonita/login.jsp`) se sustituye por la del diseño de Trycore
(«Bonita Login», segunda versión del 2026-11-30): tarjeta blanca de esquinas redondeadas (22 px) sobre un fondo con
formas (círculos, cuadrados, un triángulo y puntos) que flotan despacio, logo Ofelia, Poppins y Karla, campos con icono
(usuario y candado), ojo para mostrar la contraseña, botón en degradado y tres vistas: `login`, `forgot` («¿Olvidaste
tu contraseña?») y `sent` («Revisa tu correo»). Cada forma completa su vaivén en 5,5 a 11 s; con «reducir movimiento»
activado en el sistema (`prefers-reduced-motion: reduce`) se quedan quietas.

## Ficheros

| Fuente | Destino en el servidor |
|---|---|
| `bonita-project/app/login/login.jsp` | `server/webapps/bonita/login.jsp` |
| `bonita-project/app/login/index.html` | `server/webapps/bonita/index.html` (raíz `/bonita/`: lleva al portal `apps/hubspotBonita/` en vez del catálogo de aplicaciones `apps/appDirectoryBonita`; decisión de la usuaria del 2026-12-01) |
| `bonita-project/app/login/login-preventa/` (`login.css`, `login.js`, `logo-ofelia.png`) | `server/webapps/bonita/login-preventa/` |
| `frontend/src/lib/preventa/fuentes/` (`*.woff2`, `OFL-*.txt`) | `server/webapps/bonita/login-preventa/fuentes/` |

`login-preventa/` está fuera de `/portal`, `/apps` y `/services`, así que el `AuthenticationFilter` de Bonita no la
protege: se sirve sin sesión (comprobado con `curl` sin cookie: css, js, logo y fuentes responden 200). Sin CDN.

**Caché del navegador.** El `CacheFilter` del `web.xml` de Bonita manda `/login.jsp` con `Cache-Control:
max-age=36000` (10 h). Con eso, tras un cambio de diseño el navegador mezclaba el HTML viejo guardado con el css nuevo
(sin figuras ni iconos, el ojo fuera del campo; visto el 2026-11-30). El `login.jsp` sobrescribe la cabecera con
`no-cache, no-store, must-revalidate` y pide `login.css` y `login.js` con `?v=<fecha de modificación del fichero>`,
así que un css o js nuevo nunca se junta con uno viejo. Quien ya tenía la página antigua guardada necesita recargarla
una vez (F5).

## Contrato con Bonita (igual que el `login.jsp` original de 2026.2)

- `POST loginservice?redirect=true&redirectUrl=<destino>` con `username`, `password` y el oculto `_l` (idioma).
- Si la petición no trae `redirectUrl`, el destino es la aplicación del proyecto `apps/hubspotBonita/` (sin este
  cambio Bonita enviaría a `apps/appDirectoryBonita`).
- El hash de la URL se añade a la acción del formulario y, si la página se carga dentro del iframe `bonitaframe`,
  recarga la página padre (los dos comportamientos del original).
- Fallos: el `LoginServlet` reenvía a `login.jsp` con el atributo `loginFailMessage`. Se muestran en la alerta roja:
  `loginFailMessage` → «Usuario o contraseña incorrectos.» (conservando el usuario escrito); `noProfileForUser`,
  `accountLockedMessage` y los problemas técnicos (`isPlatformCreated`/`isTenantCreated`, tenant sin activar), estos
  últimos con el formulario deshabilitado, como el original.
- Validación en el navegador: campos vacíos → «Ingresa tu usuario y contraseña.» y bordes rojos; al enviar, el botón
  pasa a «Ingresando…».

## Recuperación de contraseña (middleware)

La vista `forgot` pide **solo el correo** (decisión de la usuaria del 2026-11-30; el diseño decía «Usuario o
correo»): campo «Correo» de tipo `email`; vacío → «Escribe tu correo.»; sin forma de correo (`algo@algo.algo`) →
«Escribe un correo válido.». Al abrirla se copia lo escrito en «Usuario» solo si ya es un correo. Llama a
`POST {MW}/password/olvido` con `Content-Type: application/json` y cuerpo `{"usuario": "<correo>"}` (el middleware
también acepta un nombre de usuario en ese campo, pero la página ya no lo ofrece). Una respuesta 2xx (el contrato es 202) lleva a `sent`; «¿No llegó? Reenviar enlace»
repite la llamada y muestra «Enlace reenviado». Error de red, tiempo agotado (15 s) o respuesta no 2xx → «No se pudo
enviar el enlace. Inténtalo de nuevo en unos minutos.» en la alerta roja. El middleware debe responder con CORS para
el origen de Bonita (incluido el preflight `OPTIONS`, porque el cuerpo es JSON).

`{MW}` es la URL pública del middleware y la resuelve el JSP en cada petición, en este orden:

1. variable de entorno `PREVENTA_MIDDLEWARE_URL` del proceso de Tomcat;
2. propiedad de sistema `preventa.middleware.url` (`-Dpreventa.middleware.url=...`);
3. por defecto `http://localhost:3000`.

Solo se acepta `http://` o `https://` sin espacios ni comillas (otro valor cae al por defecto); la barra final se
quita y el valor se escribe escapado en el atributo `data-mw` de la página. No es un secreto: el navegador la ve.

## Empaquetado

`mvn clean install -Pbundle` (en `bonita-project/`): el perfil `bundle` de `bonita-project/app/pom.xml` copia, en
`prepare-package` y después del unpack, el login (`login-del-bundle`) y las fuentes (`fuentes-del-login`) dentro del
bundle desempaquetado, antes del assembly. El enforcer `carpeta-del-bundle` falla si el bundle no trae
`server/webapps/bonita/login.jsp` en la ruta esperada.

## Despliegue en producción (fuera del bundle)

En un Tomcat de Bonita ya instalado:

1. Copia de seguridad de `<tomcat>/server/webapps/bonita/login.jsp` y de `index.html`.
2. Copiar `login.jsp`, `index.html` y la carpeta `login-preventa/` (con `fuentes/`) a `<tomcat>/server/webapps/bonita/`. Lo más
   sencillo es tomarlos de un bundle construido con `-Pbundle` (`server/webapps/bonita/`), que ya los reúne.
3. Definir `PREVENTA_MIDDLEWARE_URL` con la URL pública del middleware, p. ej. en `<tomcat>/server/bin/setenv.sh`
   (`export PREVENTA_MIDDLEWARE_URL=https://middleware.ejemplo.com`) o `setenv.bat`
   (`set PREVENTA_MIDDLEWARE_URL=https://middleware.ejemplo.com`), o con `-Dpreventa.middleware.url=...` en
   `CATALINA_OPTS`. Requiere reiniciar Tomcat (la variable se lee del proceso).
4. Tomcat recompila el JSP al detectar el cambio; si no, borrar `<tomcat>/server/work/Catalina/localhost/bonita/`.

Una actualización de Bonita que reemplace `webapps/bonita` borra el login: hay que repetir el paso 2. Para volver al
login original basta con restaurar la copia del paso 1 (la carpeta `login-preventa/` puede quedarse).

## Diferencias con el diseño

- En móvil (≤ 480 px) el margen lateral es 16 px (el diseño usa 20 px en todos los anchos).
- La vista `forgot` pide «Correo» y no «Usuario o correo» (ver «Recuperación de contraseña»).
- El título es «Bienvenido a Bonita» (el diseño dice «Bienvenido a Aplicaciones Bonita»; decisión de la usuaria del
  2026-12-01).
- Las vistas `forgot` y `sent` tienen la misma alerta roja de la vista `login` para los fallos del middleware (el
  diseño no trae alerta en esas vistas porque no tiene llamadas reales).
- Durante el reenvío el enlace queda deshabilitado (sin texto intermedio); el diseño no tiene ese estado.
