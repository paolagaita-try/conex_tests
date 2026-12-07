//! Correo del restablecimiento de contraseña: contenido (asunto, HTML y texto) y envío.
//!
//! El envío va detrás del trait [`Enviador`] para probar sin red. La implementación real ([`Smtp`]) usa lettre
//! con rustls y STARTTLS **obligatorio** (como el conector `correo-tarea-asignada` de Bonita: smtp.gmail.com:587
//! con contraseña de aplicación): si el servidor no ofrece STARTTLS, no se autentica ni se envía.
//! La contraseña SMTP nunca se registra.

use crate::config::SmtpConfig;
use crate::AppResult;
use lettre::message::header::ContentType;
use lettre::message::{Attachment, Mailbox, MultiPart, SinglePart};
use lettre::transport::smtp::authentication::Credentials;
use lettre::{Message, SmtpTransport, Transport};
use std::time::Duration;

/// Logo de Trycore, embebido en el binario (correo por CID y página de restablecimiento como data URI).
pub const LOGO_TRYCORE: &[u8] = include_bytes!("../assets/logo-trycore.png");
pub const CID_LOGO: &str = "logo-trycore";

/// Un correo ya armado (independiente del transporte).
#[derive(Clone, Debug)]
pub struct Correo {
    pub para: String,
    pub asunto: String,
    pub html: String,
    pub texto: String,
}

/// Transporte de correo. Síncrono: el llamador lo ejecuta en `spawn_blocking`.
pub trait Enviador: Send + Sync {
    fn enviar(&self, correo: &Correo) -> AppResult<()>;
}

/// SMTP real (lettre + rustls, STARTTLS obligatorio, AUTH con usuario y contraseña).
pub struct Smtp {
    cfg: SmtpConfig,
}

impl Smtp {
    pub fn new(cfg: SmtpConfig) -> Self {
        Smtp { cfg }
    }
}

impl Enviador for Smtp {
    fn enviar(&self, c: &Correo) -> AppResult<()> {
        let de: Mailbox = format!("{} <{}>", self.cfg.remitente, self.cfg.usuario)
            .parse()
            .or_else(|_| self.cfg.usuario.parse())
            .map_err(|e| format!("remitente inválido: {e}"))?;
        let para: Mailbox = c
            .para
            .parse()
            .map_err(|e| format!("destinatario inválido: {e}"))?;
        let logo = Attachment::new_inline(CID_LOGO.to_string()).body(
            LOGO_TRYCORE.to_vec(),
            ContentType::parse("image/png").expect("mime png"),
        );
        let msg = Message::builder()
            .from(de)
            .to(para)
            .subject(c.asunto.clone())
            .multipart(
                MultiPart::alternative()
                    .singlepart(SinglePart::plain(c.texto.clone()))
                    .multipart(
                        MultiPart::related()
                            .singlepart(SinglePart::html(c.html.clone()))
                            .singlepart(logo),
                    ),
            )
            .map_err(|e| format!("no se pudo armar el correo: {e}"))?;
        // starttls_relay = STARTTLS requerido (Tls::Required): sin TLS no hay AUTH ni envío.
        let transporte = SmtpTransport::starttls_relay(&self.cfg.host)
            .map_err(|e| format!("SMTP {}: {e}", self.cfg.host))?
            .port(self.cfg.puerto)
            .credentials(Credentials::new(
                self.cfg.usuario.clone(),
                self.cfg.contrasena.clone(),
            ))
            .timeout(Some(Duration::from_secs(20)))
            .build();
        transporte
            .send(&msg)
            .map(|_| ())
            .map_err(|e| format!("SMTP: {e}"))
    }
}

/// `ana.perez@empresa.com` -> `an***@empresa.com` (para el log).
pub fn enmascarar(correo: &str) -> String {
    match correo.split_once('@') {
        Some((u, d)) => format!("{}***@{d}", u.chars().take(2).collect::<String>()),
        None => "***".to_string(),
    }
}

/// Escapado HTML (texto y atributos).
pub fn escapar(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

/// Correo «Restablece tu contraseña» para un usuario de Bonita.
pub fn correo_restablecer(
    para: &str,
    nombre: &str,
    usuario: &str,
    enlace: &str,
    minutos: u64,
) -> Correo {
    let saludo = if nombre.is_empty() { usuario } else { nombre };
    let asunto = format!("Restablece tu contraseña de Bonita ({usuario}) · Preventa");
    let texto = [
        "RESTABLECER CONTRASEÑA · Gestión de Preventa (Trycore)".to_string(),
        String::new(),
        format!("Hola, {saludo}"),
        String::new(),
        format!("Recibimos una solicitud para restablecer la contraseña del usuario «{usuario}» en Bonita."),
        format!("Usa este enlace para crear una nueva (vale {minutos} minutos y solo una vez):"),
        String::new(),
        enlace.to_string(),
        String::new(),
        "Si no pediste el cambio, ignora este correo: tu contraseña actual sigue funcionando.".to_string(),
        String::new(),
        "--".to_string(),
        "Este es un aviso automático del proceso de Preventa de Trycore. No respondas a este correo.".to_string(),
        String::new(),
    ]
    .join("\r\n");
    let html = PLANTILLA_HTML
        .replace("{{saludo}}", &escapar(saludo))
        .replace("{{usuario}}", &escapar(usuario))
        .replace("{{minutos}}", &minutos.to_string())
        .replace("{{enlace}}", &escapar(enlace))
        .replace("{{cid}}", CID_LOGO);
    Correo {
        para: para.to_string(),
        asunto,
        html,
        texto,
    }
}

/// Estructura de la plantilla de aviso de tareas (tablas, 600px, cabecera, tarjeta, botón y pie) con la paleta
/// Trycore del login (#00062E / #0D1835 / #F4F6F9).
const PLANTILLA_HTML: &str = r##"<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>Restablece tu contraseña · Preventa</title>
</head>
<body style="margin:0;padding:0;background:#F4F6F9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F4F6F9;">
<tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #D7E0EF;border-radius:10px;overflow:hidden;font-family:Karla,Arial,Helvetica,sans-serif;color:#141A33;">

  <tr><td style="background:#00062E;padding:20px 28px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="vertical-align:middle;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="background:#ffffff;border-radius:8px;padding:8px 14px;">
            <img src="cid:{{cid}}" alt="Trycore" height="28" style="display:block;height:28px;border:0;">
          </td>
        </tr></table>
      </td>
      <td align="right" style="vertical-align:middle;">
        <span style="display:inline-block;border:1px solid #00A19A;border-radius:999px;padding:5px 14px;color:#E3FAF8;font-size:10px;font-weight:600;letter-spacing:1.6px;text-transform:uppercase;">Gestión de Preventa</span>
      </td>
    </tr></table>
  </td></tr>
  <tr><td style="background:#00A19A;height:4px;line-height:4px;font-size:0;">&nbsp;</td></tr>

  <tr><td style="padding:30px 28px 6px 28px;">
    <span style="display:inline-block;background:#E3FAF8;color:#000C4C;border-radius:999px;padding:5px 12px;font-size:10px;font-weight:600;letter-spacing:1.4px;text-transform:uppercase;">Restablecer contraseña</span>
    <h1 style="margin:16px 0 10px 0;font-family:Poppins,Arial,Helvetica,sans-serif;font-size:24px;line-height:30px;font-weight:700;color:#0D1835;">Hola, {{saludo}}</h1>
    <p style="margin:0 0 22px 0;font-size:14px;line-height:22px;color:#141A33;">
      Recibimos una solicitud para restablecer tu contraseña de Bonita. Usa el botón para crear una nueva.
    </p>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #D7E0EF;border-radius:8px;border-collapse:separate;">
      <tr><td style="padding:16px 18px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td width="50%" style="vertical-align:top;padding:0 12px 0 0;">
            <div style="font-size:10px;font-weight:600;letter-spacing:1.4px;text-transform:uppercase;color:#4A5272;">Usuario</div>
            <div style="margin-top:6px;font-size:15px;line-height:20px;font-weight:600;color:#0D1835;">{{usuario}}</div>
          </td>
          <td width="50%" style="vertical-align:top;">
            <div style="font-size:10px;font-weight:600;letter-spacing:1.4px;text-transform:uppercase;color:#4A5272;">Vigencia del enlace</div>
            <div style="margin-top:6px;font-size:15px;line-height:20px;color:#0D1835;">{{minutos}} minutos, un solo uso</div>
          </td>
        </tr></table>
      </td></tr>
    </table>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 14px 0;">
      <tr><td style="background:#00062E;border-radius:6px;">
        <a href="{{enlace}}" style="display:inline-block;padding:13px 24px;font-family:Poppins,Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;">Crear nueva contraseña&nbsp;&nbsp;&rarr;</a>
      </td></tr>
    </table>
    <p style="margin:0 0 14px 0;font-size:11px;line-height:17px;color:#4A5272;">
      Si el botón no abre, copia este enlace:<br>
      <a href="{{enlace}}" style="color:#000C4C;text-decoration:underline;word-break:break-all;">{{enlace}}</a>
    </p>
    <p style="margin:0 0 26px 0;font-size:13px;line-height:20px;color:#141A33;">
      Si no pediste el cambio, ignora este correo: tu contraseña actual sigue funcionando.
    </p>
  </td></tr>

  <tr><td style="background:#F4F6F9;border-top:1px solid #D7E0EF;padding:18px 28px;font-size:11px;line-height:18px;color:#4A5272;">
    Este es un aviso automático del proceso de Preventa de <strong style="color:#0D1835;">Trycore</strong>. No respondas a este correo.
  </td></tr>

</table>
</td></tr>
</table>
</body>
</html>
"##;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enmascara_el_correo() {
        assert_eq!(
            enmascarar("ana.perez@empresa.example"),
            "an***@empresa.example"
        );
        assert_eq!(enmascarar("sin-arroba"), "***");
    }

    #[test]
    fn correo_nombra_al_usuario_y_escapa() {
        let c = correo_restablecer(
            "a@b.co",
            "Ana <x>",
            "ana.uno",
            "https://mw/password/restablecer?token=abc&x=1",
            30,
        );
        assert!(c.asunto.contains("ana.uno"));
        assert!(c.html.contains("Ana &lt;x&gt;"));
        assert!(c.html.contains("token=abc&amp;x=1"));
        assert!(c.html.contains("cid:logo-trycore"));
        assert!(c
            .texto
            .contains("https://mw/password/restablecer?token=abc&x=1"));
        assert!(c.texto.contains("30 minutos"));
        assert!(!c.html.contains("{{"));
    }
}
