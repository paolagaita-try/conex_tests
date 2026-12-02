#!/usr/bin/env python3
"""Re-aplica los permisos de la extensión propia `preventa` en frontend/forms.manifest.json.

Excepción temporal (opción B): el generador del arnés (tools/arnes.sh generar) escribe el
manifiesto y solo declara las REST API extensions del arnés (consultas, parametros). Los
formularios de negocio usan además la extensión propia `preventa` (preventaContexto), así que
después de cada `generar` hay que correr:

    PYTHONUTF8=1 python scripts/parche-manifest-preventa.py

Permisos que añade:
- `GET|extension/preventa/contexto` a los cuatro formularios (precarga del CRM): validar, diseñar, registrar el
  cierre (`frm30RegistrarCierre`, versión 1.7 del pool) y la vista del caso.
- `POST|extension/preventa/enValidacion` solo a `frm10ValidarSolicitud` (versión 1.6: al abrir la tarea,
  el ticket pasa de «Solicitud recibida» a «En validación»).
- A la página propia `portalTareas` (versión 1.7, el portal de tareas): `GET|extension/preventa/resumen` (asunto,
  prioridad, cliente y vencimiento de varios tickets a la vez), `GET|extension/consultas/caso` (el identificador completo
  del recurso que el generador escribe como `extension/consultas`), y las APIs de Bonita que el portal usa además de las
  de lectura que pone el generador: tareas realizadas (`GET|bpm/archivedHumanTask`), comentarios del caso (leer
  `GET|bpm/comment` y `GET|bpm/archivedComment`, publicar `POST|bpm/comment`) y el proceso de cada tarea
  (`GET|bpm/process`) y los documentos del caso para el historial (`GET|bpm/caseDocument`, `GET|bpm/archivedCaseDocument`).
  Y `POST|extension/preventa/fotoDePerfil`: la foto de perfil como icono del usuario de la sesión en Bonita. Desde el rediseño «Panel de Ofelia» (2026-11-30) el portal ya no toma ni libera tareas ni cambia
  el idioma: el script quita `PUT|bpm/humanTask` y `GET|system/i18nlocale` si los encuentra.

Es idempotente: si el permiso ya está, no cambia nada. El identificador es el recurso completo de la API
(`extension/<pathTemplate>`): con `GET|extension/preventa` (versión 1.4 y anteriores) Bonita avisaba al arrancar
«Unknown resource: GET|extension/preventa defined in page.properties» y la página no recibía el permiso; el script
quita ese identificador antiguo si lo encuentra. Excepción hasta que el arnés soporte permisos de APIs propias en el
manifiesto. Detalle en docs/08-construccion/formularios-v2.md › «Excepción: permiso extension/preventa».
"""
import json
import sys
from pathlib import Path

ANTIGUO = "GET|extension/preventa"
FORMULARIOS = ("frm10ValidarSolicitud", "frm20DisenarPropuesta", "frm30RegistrarCierre", "frmOverview")
PORTAL = "portalTareas"
PERMISOS = {
    "GET|extension/preventa/contexto": FORMULARIOS,
    "POST|extension/preventa/enValidacion": ("frm10ValidarSolicitud",),
    "GET|extension/preventa/resumen": (PORTAL,),
    "GET|extension/consultas/caso": (PORTAL,),
    "GET|bpm/archivedHumanTask": (PORTAL,),
    "GET|bpm/comment": (PORTAL,),
    "GET|bpm/archivedComment": (PORTAL,),
    "GET|bpm/caseDocument": (PORTAL,),
    "GET|bpm/archivedCaseDocument": (PORTAL,),
    "POST|bpm/comment": (PORTAL,),
    "GET|bpm/process": (PORTAL,),
    "POST|extension/preventa/fotoDePerfil": (PORTAL,),
}
# Permisos que el portal ya no usa (rediseño «Panel de Ofelia»): se quitan si están.
QUITAR = {
    "PUT|bpm/humanTask": (PORTAL,),
    "GET|system/i18nlocale": (PORTAL,),
}
MANIFIESTO = Path(__file__).resolve().parent.parent / "frontend" / "forms.manifest.json"


def main() -> int:
    datos = json.loads(MANIFIESTO.read_text(encoding="utf-8"))
    por_id = {f["id"]: f for f in datos.get("formularios", [])}
    faltan = [i for i in FORMULARIOS + (PORTAL,) if i not in por_id]
    if faltan:
        print(f"ERROR: el manifiesto no tiene {faltan}", file=sys.stderr)
        return 1
    cambios = []
    for i in FORMULARIOS:
        permisos = por_id[i].setdefault("permisos", [])
        if ANTIGUO in permisos:
            permisos.remove(ANTIGUO)
            cambios.append(f"{i}: quitado {ANTIGUO}")
    for permiso, formularios in QUITAR.items():
        for i in formularios:
            permisos = por_id[i].setdefault("permisos", [])
            if permiso in permisos:
                permisos.remove(permiso)
                cambios.append(f"{i}: quitado {permiso}")
    for permiso, formularios in PERMISOS.items():
        for i in formularios:
            permisos = por_id[i].setdefault("permisos", [])
            if permiso not in permisos:
                permisos.append(permiso)
                cambios.append(f"{i}: {permiso}")
    if cambios:
        MANIFIESTO.write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n",
                              encoding="utf-8", newline="\n")
        print("permisos cambiados: " + "; ".join(cambios))
    else:
        print("sin cambios: los permisos de la extensión preventa ya estaban")
    return 0


if __name__ == "__main__":
    sys.exit(main())
