package com.trycore.preventa.contexto

import spock.lang.Specification

class FotoDePerfilSpec extends Specification {

    static String datos(String tipo, List<Integer> bytes) {
        "data:${tipo};base64," + Base64.encoder.encodeToString(bytes.collect { (byte) it } as byte[])
    }

    static final String JPEG = datos('image/jpeg', [0xFF, 0xD8, 0xFF, 0xE0, 1, 2])

    List guardados = []
    FotoDePerfil.Guardado motor = { long id, FotoDePerfil.Icono i -> guardados << [id, i.nombre, i.contenido?.length] } as FotoDePerfil.Guardado

    def "guarda la foto como icono del usuario de la sesión"() {
        when:
        def r = FotoDePerfil.responder([imagen: JPEG], 7L, motor)
        then:
        r.estado == 200
        r.cuerpo == [guardada: true]
        guardados == [[7L, 'foto-de-perfil.jpg', 6]]
    }

    def "una imagen vacía quita el icono"() {
        when:
        def r = FotoDePerfil.responder([imagen: ''], 7L, motor)
        then:
        r.estado == 200
        r.cuerpo == [guardada: false]
        guardados == [[7L, null, null]]
    }

    def "rechaza lo que no es una imagen válida sin tocar el motor: #caso"() {
        when:
        def r = FotoDePerfil.responder(cuerpo, 7L, motor)
        then:
        r.estado == 400
        guardados.isEmpty()
        where:
        caso                | cuerpo
        'sin imagen'        | [:]
        'no es texto'       | [imagen: 5]
        'otro tipo'         | [imagen: 'data:image/svg+xml;base64,PHN2Zz4=']
        'firma no coincide' | [imagen: datos('image/png', 'hola mundo!!'.bytes.toList().collect { it as int })]
        'demasiado grande'  | [imagen: datos('image/jpeg', [0xFF, 0xD8, 0xFF] + [0] * FotoDePerfil.MAXIMO_BYTES)]
    }
}
