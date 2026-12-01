<%-- Página de inicio de sesión de Gestión de Preventa (diseño «Bonita Login», Trycore).
     Sustituye a server/webapps/bonita/login.jsp del bundle y conserva el contrato del login.jsp de Bonita 2026.2:
     campos username/password, POST a loginservice?redirect=true[&redirectUrl=...], campo oculto _l, el atributo de
     petición loginFailMessage que deja el LoginServlet al reenviar aquí tras un fallo, y los parámetros
     isPlatformCreated/isTenantCreated. Fuente: bonita-project/app/login/ (la copia al bundle la hace el perfil
     -Pbundle de bonita-project/app/pom.xml). Recursos estáticos en login-preventa/ (fuera de /portal y /apps:
     Bonita los sirve sin sesión). --%>
<%@page language="java"%>
<%@page contentType="text/html; charset=UTF-8"%>
<%@page import="java.net.URLEncoder"%>
<%@page import="org.apache.commons.lang3.StringEscapeUtils"%>
<%@page import="org.bonitasoft.console.common.server.jsp.JSPUtils"%>
<%@page import="org.bonitasoft.console.common.server.jsp.JSPI18n"%>
<%
    JSPUtils JSP = new JSPUtils(request, session);
    JSPI18n i18n = new JSPI18n(JSP);

    // El CacheFilter del web.xml de Bonita deja /login.jsp 10 h en el navegador (max-age=36000). Esta página cambia
    // con el diseño y muestra los errores de inicio de sesión: el navegador no debe guardarla (si no, junta un HTML
    // viejo con el css nuevo). Se sobrescribe la cabecera que puso el filtro.
    response.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    response.setHeader("Pragma", "no-cache");
    response.setDateHeader("Expires", 0);

    // Versión del css y el js en su URL (fecha de modificación del fichero): un css o js nuevo nunca se mezcla con
    // uno viejo que el navegador tenga guardado.
    String rutaCss = application.getRealPath("/login-preventa/login.css");
    String rutaJs = application.getRealPath("/login-preventa/login.js");
    long versionCss = rutaCss == null ? 0L : new java.io.File(rutaCss).lastModified();
    long versionJs = rutaJs == null ? 0L : new java.io.File(rutaJs).lastModified();

    // Destino tras iniciar sesión: el redirectUrl que trae Bonita o, si no viene, la aplicación del proyecto. Si pide
    // el catálogo de aplicaciones (apps/appDirectoryBonita: lo que manda Bonita al cerrar sesión y su página raíz) o la
    // raíz, se va al portal: las consultoras nunca ven el catálogo (decisión de la usuaria, 2026-12-01). Quien
    // administra lo abre después por su dirección completa.
    String redirectUrl = JSP.getParameter("redirectUrl");
    if (redirectUrl == null || redirectUrl.trim().isEmpty()
            || redirectUrl.matches("(?i).*apps/appDirectoryBonita.*")
            || redirectUrl.trim().matches("^(/bonita)?/?(index[.]html)?$")) {
        redirectUrl = "apps/hubspotBonita/";
    }
    String actionUrl = "loginservice?redirect=true&redirectUrl=" + URLEncoder.encode(redirectUrl, "UTF-8");

    // URL pública del middleware (recuperación de contraseña): variable de entorno PREVENTA_MIDDLEWARE_URL,
    // o la propiedad de sistema preventa.middleware.url; por defecto http://localhost:3000. Solo http(s).
    String middlewareUrl = System.getenv("PREVENTA_MIDDLEWARE_URL");
    if (middlewareUrl == null || middlewareUrl.trim().isEmpty()) {
        middlewareUrl = System.getProperty("preventa.middleware.url");
    }
    if (middlewareUrl == null || !middlewareUrl.trim().matches("(?i)^https?://[^\\s\"'<>`]+$")) {
        middlewareUrl = "http://localhost:3000";
    }
    middlewareUrl = middlewareUrl.trim().replaceAll("/+$", "");

    // Mensajes de error (mismos casos que el login.jsp de Bonita)
    String errorMessage = "";
    boolean disableLogin = false;
    String noBonitaHomeMessage = request.getAttribute("noBonitaHomeMessage") + "";
    String noBonitaClientFileMessage = request.getAttribute("noBonitaClientFileMessage") + "";
    String loginFailMessage = request.getAttribute("loginFailMessage") + "";

    if (
        !JSP.getParameter("isPlatformCreated", true) ||
        !JSP.getParameter("isTenantCreated", true) ||
        "tenantNotActivated".equals(loginFailMessage) ||
        "noBonitaHomeMessage".equals(noBonitaHomeMessage) ||
        "noBonitaClientFileMessage".equals(noBonitaClientFileMessage)
    ) {
        errorMessage = "El servidor no está disponible. Contacta al administrador.";
        disableLogin = true;
    } else if ("noProfileForUser".equals(loginFailMessage)) {
        errorMessage = "Tu usuario no tiene un perfil asignado. Contacta al administrador.";
    } else if ("accountLockedMessage".equals(loginFailMessage)) {
        errorMessage = "Demasiados intentos fallidos. Inténtalo de nuevo más tarde.";
    } else if ("loginFailMessage".equals(loginFailMessage)) {
        errorMessage = "Usuario o contraseña incorrectos.";
    }

    // Tras un fallo, el LoginServlet reenvía aquí la misma petición: se conserva el usuario escrito.
    String username = request.getAttribute("loginFailMessage") != null ? request.getParameter("username") : null;
    if (username == null || username.isEmpty()) {
        username = JSP.getSessionOrCookie("username", "");
    }
    String disabled = disableLogin ? " disabled=\"disabled\"" : "";
%>
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Aplicaciones Bonita</title>
<link rel="icon" type="image/png" href="portal-theme/images/favicon2.ico">
<link rel="stylesheet" href="login-preventa/login.css?v=<%= versionCss %>">
<script src="login-preventa/login.js?v=<%= versionJs %>" defer></script>
</head>
<body>
<div class="lp-fondo">
  <div class="lp-formas" aria-hidden="true">
    <div class="lp-forma lp-forma--1"></div>
    <div class="lp-forma lp-forma--2"></div>
    <div class="lp-forma lp-forma--3"></div>
    <div class="lp-forma lp-forma--4"></div>
    <div class="lp-forma lp-forma--5"></div>
    <div class="lp-forma lp-forma--6"></div>
    <div class="lp-forma lp-forma--7"><svg width="120" height="120" viewBox="0 0 120 120" fill="none"><path d="M60 12 L108 104 L12 104 Z" stroke="#B7EBE7" stroke-width="2" stroke-linejoin="round"></path></svg></div>
    <div class="lp-forma lp-forma--8"></div>
    <div class="lp-forma lp-forma--9"></div>
    <div class="lp-forma lp-forma--10"></div>
  </div>

  <main class="lp-tarjeta" id="lp" data-mw="<%= StringEscapeUtils.escapeHtml4(middlewareUrl) %>">
    <img class="lp-logo" src="login-preventa/logo-trycore.png" alt="Trycore">

    <%-- Vista login --%>
    <form id="LoginForm" class="lp-vista" data-vista="login" action="<%= StringEscapeUtils.escapeHtml4(actionUrl) %>" method="post" novalidate>
      <div class="lp-cabecera">
        <h1 class="lp-titulo">Bienvenido a Bonita</h1>
        <span class="lp-sub">Ingresa con tu usuario corporativo</span>
      </div>
      <div class="lp-alerta" role="alert" id="lp-error"<%= errorMessage.isEmpty() ? " hidden" : "" %>>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M12 8v4"></path><path d="M12 16h.01"></path></svg><span class="lp-alerta-texto"><%= StringEscapeUtils.escapeHtml4(errorMessage) %></span>
      </div>
      <div class="lp-campo lp-campo--usuario">
        <label class="lp-etiqueta" for="username">Usuario</label>
        <div class="lp-caja">
          <svg class="lp-icono" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
          <input class="lp-input lp-input--icono" id="username" name="username" type="text" autocomplete="username" maxlength="255" placeholder="nombre.apellido" value="<%= StringEscapeUtils.escapeHtml4(username) %>"<%= disabled %>>
        </div>
      </div>
      <div class="lp-campo">
        <div class="lp-fila">
          <label class="lp-etiqueta" for="password">Contraseña</label>
          <button type="button" class="lp-enlace lp-enlace--olvido" id="lp-ir-olvido">¿Olvidaste tu contraseña?</button>
        </div>
        <div class="lp-caja">
          <svg class="lp-icono" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
          <input class="lp-input lp-input--icono lp-input--clave" id="password" name="password" type="password" autocomplete="current-password" maxlength="50" placeholder="••••••••"<%= disabled %>>
          <button type="button" class="lp-ojo" id="lp-ojo" title="Mostrar contraseña" aria-label="Mostrar contraseña">
            <svg class="lp-ojo-ver" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path><circle cx="12" cy="12" r="3"></circle></svg>
            <svg class="lp-ojo-ocultar" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" hidden><path d="M9.9 4.2A10 10 0 0 1 12 4c7 0 10 8 10 8a13 13 0 0 1-1.7 2.7"></path><path d="M6.6 6.6A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.4-1.6"></path><path d="m2 2 20 20"></path><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"></path></svg>
          </button>
        </div>
        <input name="_l" type="hidden" value="<%= StringEscapeUtils.escapeHtml4(String.valueOf(i18n.getLocale())) %>">
      </div>
      <button type="submit" class="lp-boton lp-boton--ingresar" id="lp-ingresar"<%= disabled %>>Ingresar</button>
    </form>

    <%-- Vista forgot --%>
    <form class="lp-vista" data-vista="forgot" id="lp-form-olvido" novalidate hidden>
      <div class="lp-cabecera lp-cabecera--amplia">
        <h1 class="lp-titulo">Recupera tu contraseña</h1>
        <span class="lp-sub lp-sub--parrafo">Escribe tu correo y te enviaremos un enlace para crear una nueva.</span>
      </div>
      <div class="lp-alerta" role="alert" id="lp-error-olvido" hidden>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M12 8v4"></path><path d="M12 16h.01"></path></svg><span class="lp-alerta-texto"></span>
      </div>
      <div class="lp-campo">
        <label class="lp-etiqueta" for="mail">Correo</label>
        <input class="lp-input" id="mail" type="email" inputmode="email" autocomplete="email" maxlength="255" placeholder="nombre.apellido@empresa.com" aria-describedby="lp-mail-error">
        <span class="lp-error-campo" id="lp-mail-error" hidden></span>
      </div>
      <button type="submit" class="lp-boton" id="lp-enviar">Enviar enlace</button>
      <button type="button" class="lp-enlace lp-volver" data-accion="volver">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"></path><path d="m12 19-7-7 7-7"></path></svg>Volver a iniciar sesión
      </button>
    </form>

    <%-- Vista sent --%>
    <div class="lp-vista lp-enviado" data-vista="sent" hidden>
      <div class="lp-sobre" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="m22 7-10 6L2 7"></path></svg>
      </div>
      <div class="lp-cabecera lp-cabecera--amplia">
        <h1 class="lp-titulo">Revisa tu correo</h1>
        <span class="lp-sub lp-sub--parrafo">Si <strong class="lp-destacado" id="lp-mail-enviado"></strong> está registrado, recibirás un enlace para restablecer tu contraseña en unos minutos.</span>
      </div>
      <div class="lp-alerta lp-alerta--ancha" role="alert" id="lp-error-reenvio" hidden>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M12 8v4"></path><path d="M12 16h.01"></path></svg><span class="lp-alerta-texto"></span>
      </div>
      <button type="button" class="lp-boton lp-boton--ancho" data-accion="volver">Volver a iniciar sesión</button>
      <button type="button" class="lp-enlace lp-reenviar" id="lp-reenviar">¿No llegó? Reenviar enlace</button>
    </div>
  </main>
</div>
</body>
</html>
