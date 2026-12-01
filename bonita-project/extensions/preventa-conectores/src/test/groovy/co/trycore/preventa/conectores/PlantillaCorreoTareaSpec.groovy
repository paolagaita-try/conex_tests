package co.trycore.preventa.conectores

import spock.lang.Specification

import java.time.ZoneId
import java.time.ZonedDateTime

class PlantillaCorreoTareaSpec extends Specification {

    def "prioridad del ticket en la píldora"() {
        expect:
        PlantillaCorreoTarea.prioridad(hs) == esperado

        where:
        hs       || esperado
        'URGENT' || 'Prioridad urgente'
        'HIGH'   || 'Prioridad alta'
        'medium' || 'Prioridad media'
        'LOW'    || 'Prioridad baja'
        ''       || 'Prioridad sin definir'
        null     || 'Prioridad sin definir'
        'OTRA'   || 'Prioridad sin definir'
    }

    def "fecha corta en español, como en la plantilla"() {
        expect:
        PlantillaCorreoTarea.fecha(ZonedDateTime.of(2026, 11, 26, 10, 30, 0, 0, ZoneId.of('America/Bogota'))) ==
                '26 nov 2026, 10:30'
        PlantillaCorreoTarea.fecha(ZonedDateTime.of(2026, 1, 5, 8, 4, 0, 0, ZoneId.of('America/Bogota'))) ==
                '5 ene 2026, 08:04'
    }

    def "asunto con el asunto del ticket o, sin él, con su id"() {
        expect:
        PlantillaCorreoTarea.asunto([tarea: 'Diseñar la propuesta', ticketAsunto: 'Preventa ACME', ticketId: '7']) ==
                'Nueva tarea de Preventa: Diseñar la propuesta · Preventa ACME'
        PlantillaCorreoTarea.asunto([tarea: 'Validar la solicitud', ticketAsunto: ' ', ticketId: '7']) ==
                'Nueva tarea de Preventa: Validar la solicitud · #7'
    }

    def "la plantilla no deja marcadores sin rellenar ni el bloque del enlace de respaldo"() {
        when:
        def html = PlantillaCorreoTarea.html([nombre: 'Viviana', tarea: 'Diseñar la propuesta', ticketId: '9',
                                              enlace: 'http://x/?id=1&b=2'])

        then:
        !(html =~ /\{\{\w+\}\}/).find()
        html.contains('Hola, Viviana')
        html.contains('href="http://x/?id=1&amp;b=2"')
        !html.contains('Si el botón no abre')
    }

    def "el aviso de «Diseñar la propuesta» dice que la solicitud avanzó y no repite el del primer aviso"() {
        when:
        def validar = [nombre: 'Viviana', tarea: 'Validar la solicitud', ticketId: '9', enlace: 'http://x/?id=1']
        def disenar = [nombre: 'Viviana', tarea: 'Diseñar la propuesta', ticketId: '9', enlace: 'http://x/?id=2']
        def hValidar = PlantillaCorreoTarea.html(validar)
        def hDisenar = PlantillaCorreoTarea.html(disenar)
        def tDisenar = PlantillaCorreoTarea.texto(disenar)

        then: 'el primer aviso conserva el párrafo aprobado y el estado «Solicitud recibida» (1.6: el ticket aún no está en validación)'
        hValidar.contains(PlantillaCorreoTarea.INTRO_VALIDAR)
        hValidar.contains('>Estado<') && hValidar.contains('>Solicitud recibida<')
        !hValidar.contains('>En validación<')

        and: 'el segundo dice que la solicitud fue validada y que el ticket está en diseño'
        hDisenar.contains('La solicitud fue validada como viable. Ahora te toca diseñar la propuesta: ' +
                'registra la valoración, la propuesta, el repositorio y los adjuntos.')
        !hDisenar.contains(PlantillaCorreoTarea.INTRO_VALIDAR)
        hDisenar.contains('>Asignado / En diseño<')

        and: 'la versión de texto plano dice lo mismo'
        tDisenar.contains(PlantillaCorreoTarea.INTRO_DISENAR)
        tDisenar.contains('Estado:    Asignado / En diseño')
        !tDisenar.contains(PlantillaCorreoTarea.INTRO_VALIDAR)
    }

    def "una tarea sin texto propio usa el párrafo del primer aviso y el estado sin dato"() {
        expect:
        PlantillaCorreoTarea.segunTarea('Otra tarea') ==
                [introduccion: PlantillaCorreoTarea.INTRO_VALIDAR, estado: PlantillaCorreoTarea.SIN_DATO]
        PlantillaCorreoTarea.segunTarea(' DISEÑAR LA PROPUESTA ').estado == 'Asignado / En diseño'
    }

    def "el aviso de «Registrar el cierre» (1.7) dice que la propuesta está entregada y que falta el cierre"() {
        when:
        def cerrar = [nombre: 'Viviana', tarea: 'Registrar el cierre', ticketAsunto: 'Preventa ACME', ticketId: '9',
                      enlace: 'http://x/apps/hubspotBonita/frm30RegistrarCierre/?id=3']
        def html = PlantillaCorreoTarea.html(cerrar)
        def texto = PlantillaCorreoTarea.texto(cerrar)

        then: 'asunto de la tarea nueva, con el asunto del ticket'
        PlantillaCorreoTarea.asunto(cerrar) == 'Nueva tarea de Preventa: Registrar el cierre · Preventa ACME'

        and: 'el HTML lleva su párrafo propio, el estado «Entregado a ventas» y el enlace a su formulario'
        html.contains(PlantillaCorreoTarea.INTRO_CERRAR)
        html.contains('Ahora te toca registrar el cierre')
        html.contains('>Entregado a ventas<')
        html.contains('href="http://x/apps/hubspotBonita/frm30RegistrarCierre/?id=3"')
        !html.contains(PlantillaCorreoTarea.INTRO_VALIDAR)
        !html.contains(PlantillaCorreoTarea.INTRO_DISENAR)
        !(html =~ /\{\{\w+\}\}/).find()

        and: 'la versión de texto plano dice lo mismo'
        texto.contains(PlantillaCorreoTarea.INTRO_CERRAR)
        texto.contains('Estado:    Entregado a ventas')
        texto.contains('Tarea:     Registrar el cierre')

        and: 'la clave no depende de mayúsculas ni espacios'
        PlantillaCorreoTarea.segunTarea(' REGISTRAR EL CIERRE ').estado == 'Entregado a ventas'
    }

    def "SMTP: duplica el punto inicial de línea"() {
        expect:
        ClienteSmtp.conPuntos('a\r\n.b\r\n..c') == 'a\r\n..b\r\n...c\r\n'
    }
}
