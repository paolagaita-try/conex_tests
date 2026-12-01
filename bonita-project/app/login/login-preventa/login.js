/* Inicio de sesión de Gestión de Preventa: vistas login / forgot / sent del diseño «Bonita Login».
   El login es el POST nativo del formulario a loginservice (contrato de Bonita); la recuperación de contraseña
   llama al middleware: POST {MW}/password/olvido con {"usuario": "<correo>"} y espera 202. La vista forgot pide
   solo el correo (decisión de la usuaria, 2026-11-30), aunque el middleware también acepte el usuario. */
(function () {
  'use strict';

  var MSG_VACIO = 'Ingresa tu usuario y contraseña.';
  var MSG_MAIL_VACIO = 'Escribe tu correo.';
  var MSG_MAIL_INVALIDO = 'Escribe un correo válido.';
  // Formato mínimo: algo@algo.algo, sin espacios.
  var FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var MSG_ENVIO_FALLO = 'No se pudo enviar el enlace. Inténtalo de nuevo en unos minutos.';
  var TIEMPO_MAXIMO_MS = 15000;

  function iniciar() {
    // Si el login se muestra dentro del iframe «bonitaframe», la sesión caducó: recarga la página entera
    // (mismo comportamiento que el login.jsp de Bonita).
    if (window !== window.top) {
      try {
        if (window.frameElement && window.frameElement.id === 'bonitaframe') {
          window.parent.location.reload();
          return;
        }
      } catch (e) { /* iframe de otro dominio: nada que hacer */ }
    }

    var raiz = document.getElementById('lp');
    var vistas = raiz.querySelectorAll('.lp-vista');

    var formLogin = document.getElementById('LoginForm');
    var usuario = document.getElementById('username');
    var clave = document.getElementById('password');
    var error = document.getElementById('lp-error');
    var botonIngresar = document.getElementById('lp-ingresar');
    var ojo = document.getElementById('lp-ojo');

    var formOlvido = document.getElementById('lp-form-olvido');
    var mail = document.getElementById('mail');
    var mailError = document.getElementById('lp-mail-error');
    var errorOlvido = document.getElementById('lp-error-olvido');
    var botonEnviar = document.getElementById('lp-enviar');

    var mailEnviado = document.getElementById('lp-mail-enviado');
    var reenviar = document.getElementById('lp-reenviar');
    var errorReenvio = document.getElementById('lp-error-reenvio');

    var tocado = false;
    var enviando = false;

    // Añade el hash de la URL a la acción del formulario (como el login.jsp de Bonita).
    formLogin.setAttribute('action', formLogin.getAttribute('action') + window.location.hash);

    function mostrarVista(nombre) {
      for (var i = 0; i < vistas.length; i++) {
        vistas[i].hidden = vistas[i].getAttribute('data-vista') !== nombre;
      }
    }

    function alerta(el, texto) {
      el.querySelector('.lp-alerta-texto').textContent = texto || '';
      el.hidden = !texto;
    }

    function pintarBordes() {
      usuario.classList.toggle('lp-invalido', tocado && !usuario.value.trim());
      clave.classList.toggle('lp-invalido', tocado && !clave.value);
    }

    function cargando(boton, activo, texto) {
      boton.classList.toggle('lp-cargando', activo);
      boton.disabled = activo;
      boton.textContent = texto;
    }

    // ---- login ----
    usuario.addEventListener('input', function () { alerta(error, ''); pintarBordes(); });
    clave.addEventListener('input', function () { alerta(error, ''); pintarBordes(); });

    ojo.addEventListener('click', function () {
      var mostrar = clave.type === 'password';
      clave.type = mostrar ? 'text' : 'password';
      var titulo = mostrar ? 'Ocultar contraseña' : 'Mostrar contraseña';
      ojo.title = titulo;
      ojo.setAttribute('aria-label', titulo);
      ojo.querySelector('.lp-ojo-ver').toggleAttribute('hidden', mostrar);
      ojo.querySelector('.lp-ojo-ocultar').toggleAttribute('hidden', !mostrar);
    });

    formLogin.addEventListener('submit', function (e) {
      if (enviando) { e.preventDefault(); return; }
      if (!usuario.value.trim() || !clave.value) {
        e.preventDefault();
        tocado = true;
        pintarBordes();
        alerta(error, MSG_VACIO);
        return;
      }
      alerta(error, '');
      enviando = true;
      // El submit nativo sigue su curso (POST a loginservice); solo se muestra el estado «Ingresando…».
      botonIngresar.classList.add('lp-cargando');
      botonIngresar.textContent = 'Ingresando…';
    });

    // Al volver con el botón «atrás» desde la aplicación, la página puede salir de la caché con el botón
    // en «Ingresando…»: se restablece.
    window.addEventListener('pageshow', function (e) {
      if (e.persisted) {
        enviando = false;
        botonIngresar.classList.remove('lp-cargando');
        botonIngresar.textContent = 'Ingresar';
      }
    });

    document.getElementById('lp-ir-olvido').addEventListener('click', function () {
      // Solo se copia lo escrito en «Usuario» si ya es un correo.
      mail.value = FORMATO_CORREO.test(usuario.value.trim()) ? usuario.value.trim() : '';
      mailError.hidden = true;
      mail.classList.remove('lp-invalido');
      mail.removeAttribute('aria-invalid');
      alerta(error, '');
      alerta(errorOlvido, '');
      mostrarVista('forgot');
      mail.focus();
    });

    var volver = raiz.querySelectorAll('[data-accion="volver"]');
    for (var i = 0; i < volver.length; i++) {
      volver[i].addEventListener('click', function () {
        cargando(botonEnviar, false, 'Enviar enlace');
        mostrarVista('login');
        usuario.focus();
      });
    }

    // ---- forgot / sent ----
    function pedirEnlace(valor) {
      var controlador = typeof AbortController === 'function' ? new AbortController() : null;
      var temporizador = controlador ? setTimeout(function () { controlador.abort(); }, TIEMPO_MAXIMO_MS) : null;
      var mw = (raiz.getAttribute('data-mw') || 'http://localhost:3000').replace(/\/+$/, '');
      return fetch(mw + '/password/olvido', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: valor }),
        credentials: 'omit',
        signal: controlador ? controlador.signal : undefined
      }).then(function (r) {
        if (temporizador) clearTimeout(temporizador);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r;
      }, function (err) {
        if (temporizador) clearTimeout(temporizador);
        throw err;
      });
    }

    mail.addEventListener('input', function () {
      mailError.hidden = true;
      mail.classList.remove('lp-invalido');
      mail.removeAttribute('aria-invalid');
      alerta(errorOlvido, '');
    });

    formOlvido.addEventListener('submit', function (e) {
      e.preventDefault();
      if (botonEnviar.disabled) return;
      var valor = mail.value.trim();
      if (!valor || !FORMATO_CORREO.test(valor)) {
        mailError.textContent = valor ? MSG_MAIL_INVALIDO : MSG_MAIL_VACIO;
        mailError.hidden = false;
        mail.classList.add('lp-invalido');
        mail.setAttribute('aria-invalid', 'true');
        mail.focus();
        return;
      }
      alerta(errorOlvido, '');
      cargando(botonEnviar, true, 'Enviando…');
      pedirEnlace(valor).then(function () {
        cargando(botonEnviar, false, 'Enviar enlace');
        mailEnviado.textContent = valor;
        reenviar.textContent = '¿No llegó? Reenviar enlace';
        alerta(errorReenvio, '');
        mostrarVista('sent');
      }, function () {
        cargando(botonEnviar, false, 'Enviar enlace');
        alerta(errorOlvido, MSG_ENVIO_FALLO);
      });
    });

    reenviar.addEventListener('click', function () {
      if (reenviar.disabled) return;
      reenviar.disabled = true;
      alerta(errorReenvio, '');
      pedirEnlace(mailEnviado.textContent).then(function () {
        reenviar.disabled = false;
        reenviar.textContent = 'Enlace reenviado';
      }, function () {
        reenviar.disabled = false;
        reenviar.textContent = '¿No llegó? Reenviar enlace';
        alerta(errorReenvio, MSG_ENVIO_FALLO);
      });
    });

    // Estado inicial: si el servidor devolvió un fallo de login, los campos quedan listos para corregir.
    if (!error.hidden && !usuario.disabled) {
      (usuario.value ? clave : usuario).focus();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
