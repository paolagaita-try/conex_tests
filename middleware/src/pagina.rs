//! Página «Crea una nueva contraseña» (`GET /password/restablecer`). Autocontenida: CSS y JS en línea, logo como
//! data URI, sin CDNs ni fuentes externas. Copia la tarjeta del login de Bonita (diseño «Bonita Login»: fondo #F4F6F9
//! con formas que flotan despacio, tarjeta blanca de 410px y esquinas de 22px, campos con icono y botón en degradado).
//!
//! El servidor solo decide la vista inicial (formulario o enlace inválido) y no interpola el token: el script lo
//! lee de la URL y la limpia con `history.replaceState`.

use crate::correo::{escapar, LOGO_TRYCORE};
use base64::Engine;

/// Favicon de la página (símbolo de Trycore, el mismo del login de Bonita).
const ICONO_TRYCORE: &[u8] = include_bytes!("../assets/favicon.ico");

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Vista {
    Formulario,
    Invalido,
}

/// HTML de la página. `login_url` = `${BONITA_URL_PUBLICA}/login.jsp`; `nonce` = nonce del script (CSP).
pub fn html(vista: Vista, login_url: &str, nonce: &str) -> String {
    let logo = format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(LOGO_TRYCORE)
    );
    // Icono de la pestaña con el símbolo de Trycore (2026-12-02), en línea como el logo (CSP: img-src data:).
    let icono = format!(
        "data:image/x-icon;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(ICONO_TRYCORE)
    );
    let vista = match vista {
        Vista::Formulario => "form",
        Vista::Invalido => "invalido",
    };
    PLANTILLA
        .replace("{{logo}}", &logo)
        .replace("{{icono}}", &icono)
        .replace("{{login}}", &escapar(login_url))
        .replace("{{vista}}", vista)
        .replace("{{nonce}}", nonce)
}

/// Content-Security-Policy de la página (script solo con el nonce; nada externo).
pub fn csp(nonce: &str) -> String {
    format!(
        "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-{nonce}'; \
         connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    )
}

const PLANTILLA: &str = r##"<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<title>Trycore</title>
<link rel="icon" type="image/x-icon" href="{{icono}}">
<style>
  html,body{margin:0;min-height:100%;background:#F4F6F9;font-family:Karla,'Segoe UI',Roboto,Arial,sans-serif;color:#141A33;-webkit-font-smoothing:antialiased}
  *{box-sizing:border-box}
  a{color:#000C4C;text-decoration:none}
  a:hover{color:#00062E;text-decoration:underline}
  .fondo{min-height:100vh;position:relative;overflow:hidden;background:#F4F6F9;display:flex;align-items:center;justify-content:center;padding:32px 20px}
  .formas{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0}
  .forma{position:absolute;will-change:transform}
  .forma svg{display:block}
  .f1{left:-170px;top:-150px;width:430px;height:430px;border-radius:999px;border:1.5px solid #C9EEEB;animation:drift1 9s ease-in-out infinite}
  .f2{right:-150px;bottom:-170px;width:430px;height:430px;border-radius:999px;background:#E3FAF8;animation:drift2 11s ease-in-out infinite}
  .f3{right:-110px;top:28%;width:300px;height:300px;border-radius:999px;border:1.5px solid #C9EEEB;animation:flotar 10s ease-in-out infinite}
  .f4{left:5%;top:44%;width:200px;height:200px;border-radius:999px;border:1.5px dashed #B7EBE7;animation:drift3 8.5s ease-in-out infinite}
  .f5{right:12%;top:13%;width:130px;height:130px;border-radius:30px;background:#E3FAF8;animation:cuadrado1 7.5s ease-in-out infinite}
  .f6{left:11%;bottom:12%;width:104px;height:104px;border-radius:24px;border:1.5px solid #C9EEEB;animation:cuadrado2 9.5s ease-in-out infinite}
  .f7{right:17%;bottom:15%;width:120px;height:120px;animation:triangulo 8s ease-in-out infinite}
  .f8{left:29%;top:16%;width:12px;height:12px;border-radius:999px;background:#4FCFC6;animation:flotar 5.5s ease-in-out infinite}
  .f9{right:33%;bottom:21%;width:9px;height:9px;border-radius:999px;background:#00A19A;animation:drift1 6.5s ease-in-out infinite}
  .f10{left:19%;bottom:29%;width:14px;height:14px;border-radius:5px;background:#C9EEEB;animation:cuadrado1 7s ease-in-out infinite}
  @keyframes drift1{0%,100%{transform:translate(0,0) rotate(0deg)}50%{transform:translate(52px,-60px) rotate(20deg)}}
  @keyframes drift2{0%,100%{transform:translate(0,0) rotate(0deg)}50%{transform:translate(-58px,48px) rotate(-18deg)}}
  @keyframes drift3{0%,100%{transform:translate(0,0) rotate(0deg)}50%{transform:translate(44px,52px) rotate(16deg)}}
  @keyframes cuadrado1{0%,100%{transform:translate(0,0) rotate(16deg)}50%{transform:translate(-40px,42px) rotate(42deg)}}
  @keyframes cuadrado2{0%,100%{transform:translate(0,0) rotate(-12deg)}50%{transform:translate(46px,-32px) rotate(-38deg)}}
  @keyframes triangulo{0%,100%{transform:translate(0,0) rotate(-8deg)}50%{transform:translate(-42px,-46px) rotate(18deg)}}
  @keyframes flotar{0%,100%{transform:translateY(0)}50%{transform:translateY(-58px)}}
  @media (prefers-reduced-motion:reduce){.forma{animation:none!important}.boton{transition:none}}
  @media (max-width:480px){.fondo{padding:32px 16px}}
  .tarjeta{position:relative;z-index:1;width:100%;max-width:410px;background:#fff;border:1px solid rgba(255,255,255,.8);border-radius:22px;box-shadow:0 2px 6px rgba(0,12,76,.05),0 30px 70px rgba(0,12,76,.16);padding:40px 38px 32px;display:flex;flex-direction:column;gap:20px}
  .logo{height:40px;align-self:center;display:block}
  .vista{display:flex;flex-direction:column;gap:18px;margin:0}
  .vista[hidden]{display:none}
  .cabeza{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}
  h1{margin:0;font-family:Poppins,'Segoe UI',Arial,sans-serif;font-size:21px;font-weight:700;color:#0D1835;letter-spacing:-.01em}
  .sub{font-size:14px;line-height:1.5;color:#4A5272}
  .alerta{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:4px;background:#FEF2F2;border:1px solid #FECACA;color:#B91C1C;font-size:13.5px}
  .alerta[hidden]{display:none}
  .campo{display:flex;flex-direction:column;gap:6px}
  label{font-family:Poppins,'Segoe UI',Arial,sans-serif;font-size:12.5px;font-weight:600;color:#0D1835}
  .caja{position:relative;display:flex;align-items:center}
  .icono-campo{position:absolute;left:15px;color:#6B7299;pointer-events:none}
  input{width:100%;height:50px;padding:0 48px 0 44px;font-family:Karla,'Segoe UI',Arial,sans-serif;font-size:15px;color:#0D1835;background:#F1F4FA;border:1px solid #C3CAE0;border-radius:12px;outline:none;transition:background .15s,border-color .15s,box-shadow .15s}
  input:focus{background:#fff;border-color:#000C4C;box-shadow:0 0 0 4px rgba(0,12,76,.12)}
  input.mal{border-color:#DC2626}
  .ojo{position:absolute;right:5px;width:34px;height:34px;border:0;border-radius:4px;background:transparent;color:#4A5272;cursor:pointer;display:flex;align-items:center;justify-content:center}
  .ojo:hover{background:#E3FAF8;color:#00062E}
  .ojo .cerrado{display:none}
  .ojo.visible .abierto{display:none}
  .ojo.visible .cerrado{display:block}
  .ayuda{font-size:12.5px;color:#4A5272}
  .boton{display:flex;align-items:center;justify-content:center;width:100%;height:52px;border:0;border-radius:12px;background:linear-gradient(135deg,#000C4C 0%,#00062E 100%);color:#fff;font-family:Poppins,'Segoe UI',Arial,sans-serif;font-size:14.5px;font-weight:600;cursor:pointer;text-decoration:none;box-shadow:0 10px 24px rgba(0,12,76,.28);transition:transform .15s cubic-bezier(.4,0,.2,1),box-shadow .15s}
  .boton:hover:not([disabled]){color:#fff;text-decoration:none;transform:translateY(-1px);box-shadow:0 14px 30px rgba(0,12,76,.38)}
  .boton[disabled]{opacity:.75;cursor:default}
  .volver{align-self:center;display:inline-flex;align-items:center;gap:6px;padding:4px 6px;color:#000C4C;font-size:13.5px;font-weight:500}
  .icono{width:56px;height:56px;border-radius:999px;background:#E3FAF8;color:#000C4C;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 6px #F0FCFB;align-self:center}
  .centro{align-items:center;text-align:center}
</style>
</head>
<body>
<div class="fondo">
  <div class="formas" aria-hidden="true">
    <div class="forma f1"></div><div class="forma f2"></div><div class="forma f3"></div><div class="forma f4"></div>
    <div class="forma f5"></div><div class="forma f6"></div>
    <div class="forma f7"><svg width="120" height="120" viewBox="0 0 120 120" fill="none"><path d="M60 12 L108 104 L12 104 Z" stroke="#B7EBE7" stroke-width="2" stroke-linejoin="round"></path></svg></div>
    <div class="forma f8"></div><div class="forma f9"></div><div class="forma f10"></div>
  </div>
  <main class="tarjeta">
    <img class="logo" src="{{logo}}" alt="Trycore">

    <form id="v-form" class="vista" novalidate hidden>
      <div class="cabeza">
        <h1>Crea una nueva contraseña</h1>
        <span class="sub">Debe tener al menos 8 caracteres.</span>
      </div>
      <div id="error" class="alerta" role="alert" hidden>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M12 8v4"></path><path d="M12 16h.01"></path></svg><span id="error-txt"></span>
      </div>
      <div class="campo">
        <label for="pwd">Nueva contraseña</label>
        <div class="caja">
          <svg class="icono-campo" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
          <input id="pwd" type="password" autocomplete="new-password" placeholder="••••••••" minlength="8" required>
          <button type="button" class="ojo" data-para="pwd" title="Mostrar contraseña" aria-label="Mostrar contraseña">
            <svg class="abierto" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path><circle cx="12" cy="12" r="3"></circle></svg>
            <svg class="cerrado" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.9 4.2A10 10 0 0 1 12 4c7 0 10 8 10 8a13 13 0 0 1-1.7 2.7"></path><path d="M6.6 6.6A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.4-1.6"></path><path d="m2 2 20 20"></path><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"></path></svg>
          </button>
        </div>
      </div>
      <div class="campo">
        <label for="pwd2">Confirmar contraseña</label>
        <div class="caja">
          <svg class="icono-campo" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
          <input id="pwd2" type="password" autocomplete="new-password" placeholder="••••••••" required>
          <button type="button" class="ojo" data-para="pwd2" title="Mostrar contraseña" aria-label="Mostrar contraseña">
            <svg class="abierto" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path><circle cx="12" cy="12" r="3"></circle></svg>
            <svg class="cerrado" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.9 4.2A10 10 0 0 1 12 4c7 0 10 8 10 8a13 13 0 0 1-1.7 2.7"></path><path d="M6.6 6.6A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.4-1.6"></path><path d="m2 2 20 20"></path><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"></path></svg>
          </button>
        </div>
      </div>
      <button id="guardar" type="submit" class="boton">Guardar contraseña</button>
      <a class="volver" href="{{login}}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"></path><path d="m12 19-7-7 7-7"></path></svg>Volver a iniciar sesión
      </a>
    </form>

    <section id="v-invalido" class="vista centro" hidden>
      <div class="icono">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M12 8v4"></path><path d="M12 16h.01"></path></svg>
      </div>
      <div class="cabeza">
        <h1>El enlace no es válido</h1>
        <span class="sub">Caducó o ya se usó. Pide uno nuevo con «¿Olvidaste tu contraseña?» en la página de inicio de sesión.</span>
      </div>
      <a class="boton" href="{{login}}">Volver a iniciar sesión</a>
    </section>

    <section id="v-exito" class="vista centro" hidden>
      <div class="icono">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>
      </div>
      <div class="cabeza">
        <h1>Contraseña actualizada</h1>
        <span class="sub">Ya puedes iniciar sesión con tu nueva contraseña.</span>
      </div>
      <a class="boton" href="{{login}}">Iniciar sesión</a>
    </section>
  </main>
</div>
<script nonce="{{nonce}}">
(function () {
  var ruta = location.pathname;
  var token = new URLSearchParams(location.search).get('token') || '';
  // el token no se queda en la barra de direcciones ni en el historial
  try { history.replaceState(null, '', ruta); } catch (e) {}

  function mostrar(v) {
    ['form', 'invalido', 'exito'].forEach(function (n) {
      document.getElementById('v-' + n).hidden = (n !== v);
    });
  }
  mostrar(token ? '{{vista}}' : 'invalido');

  var pwd = document.getElementById('pwd'), pwd2 = document.getElementById('pwd2');
  var error = document.getElementById('error'), errorTxt = document.getElementById('error-txt');
  var guardar = document.getElementById('guardar');

  function fallo(msg, campo) {
    errorTxt.textContent = msg;
    error.hidden = false;
    pwd.classList.toggle('mal', campo === pwd);
    pwd2.classList.toggle('mal', campo === pwd2);
    if (campo) { campo.focus(); }
  }

  Array.prototype.forEach.call(document.querySelectorAll('.ojo'), function (b) {
    b.addEventListener('click', function () {
      var input = document.getElementById(b.getAttribute('data-para'));
      var ver = input.type === 'password';
      input.type = ver ? 'text' : 'password';
      b.classList.toggle('visible', ver);
      var t = ver ? 'Ocultar contraseña' : 'Mostrar contraseña';
      b.title = t; b.setAttribute('aria-label', t);
    });
  });
  [pwd, pwd2].forEach(function (i) {
    i.addEventListener('input', function () { error.hidden = true; i.classList.remove('mal'); });
  });

  document.getElementById('v-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (pwd.value.length < 8) { return fallo('La contraseña debe tener al menos 8 caracteres.', pwd); }
    if (pwd.value !== pwd2.value) { return fallo('Las contraseñas no coinciden.', pwd2); }
    guardar.disabled = true;
    guardar.textContent = 'Guardando…';
    fetch(ruta, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token, contrasena: pwd.value })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
    }).then(function (res) {
      if (res.ok) { pwd.value = ''; pwd2.value = ''; return mostrar('exito'); }
      fallo(res.d.error || 'No se pudo cambiar la contraseña. Inténtalo de nuevo.', null);
    }).catch(function () {
      fallo('No hay conexión con el servidor. Inténtalo de nuevo.', null);
    }).then(function () {
      guardar.disabled = false;
      guardar.textContent = 'Guardar contraseña';
    });
  });
})();
</script>
</body>
</html>
"##;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pagina_autocontenida_sin_cdn() {
        let h = html(Vista::Formulario, "http://b/bonita/login.jsp", "n0nce");
        assert!(h.contains("data:image/png;base64,"));
        assert!(h.contains("<title>Trycore</title>"));
        assert!(h.contains("data:image/x-icon;base64,"));
        assert!(h.contains("http://b/bonita/login.jsp"));
        assert!(h.contains("nonce=\"n0nce\""));
        assert!(!h.contains("https://fonts"));
        assert!(!h.contains("<script src"));
        assert!(!h.contains("{{"));
        // diseño «Bonita Login»: formas que flotan, quietas si la persona pide menos movimiento
        assert_eq!(h.matches("class=\"forma f").count(), 10);
        assert!(h.contains("prefers-reduced-motion:reduce"));
    }
}
