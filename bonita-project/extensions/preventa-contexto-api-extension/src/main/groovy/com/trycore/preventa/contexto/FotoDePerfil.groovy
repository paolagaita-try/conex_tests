package com.trycore.preventa.contexto

import java.util.regex.Matcher
import java.util.regex.Pattern

/**
 * POST preventa/fotoDePerfil: la foto de perfil de la persona de la sesión, como icono de su usuario en Bonita (lo que
 * pintan el portal, el círculo de la barra del layout y la ventana «Detalles del usuario»). Solo cambia el icono de
 * quien llama (el identificador sale de la sesión, nunca del cuerpo), así el perfil User no necesita
 * `organization_management` (el permiso de `PUT identity/user`, que dejaría editar a cualquier usuario).
 * Cuerpo: `{"imagen": "data:image/jpeg;base64,..."}` para poner la foto o `{"imagen": ""}` para quitarla.
 */
class FotoDePerfil {

    /** Tope del binario: el portal manda un JPEG de 240 px (unos 20 KB); 512 KB deja margen sin aceptar cualquier cosa. */
    static final int MAXIMO_BYTES = 512 * 1024

    private static final Map<String, String> EXTENSIONES = ['image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp']
    private static final Pattern DATA_URI = Pattern.compile('^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$')

    /** Lo que se escribe en Bonita: nombre y contenido del icono, o ambos `null` para quitarlo. */
    static class Icono {
        String nombre
        byte[] contenido
    }

    /** Lo que guarda el motor: en las pruebas, un doble; en el servidor, `IdentityAPI.updateUser` con `UserUpdater.setIcon`. */
    interface Guardado {
        void guardar(long idUsuario, Icono icono)
    }

    /** La foto del cuerpo, o `null` si el cuerpo no es válido (no es imagen, no es base64, es demasiado grande). */
    static Icono iconoDe(Map cuerpo) {
        if (!cuerpo.containsKey('imagen')) return null
        def imagen = cuerpo.imagen
        if (imagen == null || imagen == '') return new Icono(nombre: null, contenido: null)
        if (!(imagen instanceof String)) return null
        Matcher m = DATA_URI.matcher((String) imagen)
        if (!m.matches()) return null
        byte[] bytes
        try {
            bytes = Base64.decoder.decode(m.group(2))
        } catch (IllegalArgumentException ignorada) {
            return null
        }
        String tipo = m.group(1)
        if (bytes.length == 0 || bytes.length > MAXIMO_BYTES || !firmaValida(tipo, bytes)) return null
        new Icono(nombre: 'foto-de-perfil.' + EXTENSIONES[tipo], contenido: bytes)
    }

    /** Los primeros bytes tienen que ser los del formato declarado: no se guarda otra cosa con extensión de imagen. */
    static boolean firmaValida(String tipo, byte[] b) {
        switch (tipo) {
            case 'image/jpeg':
                return b.length > 3 && (b[0] & 0xff) == 0xFF && (b[1] & 0xff) == 0xD8 && (b[2] & 0xff) == 0xFF
            case 'image/png':
                return b.length > 8 && (b[0] & 0xff) == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47
            case 'image/webp':
                return b.length > 12 && new String(b, 0, 4, 'US-ASCII') == 'RIFF' && new String(b, 8, 4, 'US-ASCII') == 'WEBP'
            default:
                return false
        }
    }

    static Respuesta responder(Map cuerpo, long idUsuario, Guardado motor) {
        Icono icono = iconoDe(cuerpo)
        if (icono == null) return new Respuesta(400, [motivo: 'imagen-no-valida'])
        motor.guardar(idUsuario, icono)
        Respuesta.ok([guardada: icono.contenido != null])
    }
}
