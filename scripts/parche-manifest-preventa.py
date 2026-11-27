#!/usr/bin/env python3
"""Re-aplica los permisos de la extensión propia `preventa` en frontend/forms.manifest.json.

Excepción temporal (opción B): el generador del arnés (tools/arnes.sh generar) escribe el
manifiesto y solo declara las REST API extensions del arnés (consultas, parametros). Los
formularios de negocio usan además la extensión propia `preventa` (preventaContexto), así que
después de cada `generar` hay que correr:

    PYTHONUTF8=1 python scripts/parche-manifest-preventa.py

Permisos que añade:
- `GET|extension/preventa/contexto` a los tres formularios (precarga del CRM).
- `POST|extension/preventa/enValidacion` solo a `frm10ValidarSolicitud` (versión 1.6: al abrir la tarea,
  el ticket pasa de «Solicitud recibida» a «En validación»).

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
FORMULARIOS = ("frm10ValidarSolicitud", "frm20DisenarPropuesta", "frmOverview")
PERMISOS = {
    "GET|extension/preventa/contexto": FORMULARIOS,
    "POST|extension/preventa/enValidacion": ("frm10ValidarSolicitud",),
}
MANIFIESTO = Path(__file__).resolve().parent.parent / "frontend" / "forms.manifest.json"


def main() -> int:
    datos = json.loads(MANIFIESTO.read_text(encoding="utf-8"))
    por_id = {f["id"]: f for f in datos.get("formularios", [])}
    faltan = [i for i in FORMULARIOS if i not in por_id]
    if faltan:
        print(f"ERROR: el manifiesto no tiene {faltan}", file=sys.stderr)
        return 1
    cambios = []
    for i in FORMULARIOS:
        permisos = por_id[i].setdefault("permisos", [])
        if ANTIGUO in permisos:
            permisos.remove(ANTIGUO)
            cambios.append(f"{i}: quitado {ANTIGUO}")
    for permiso, formularios in PERMISOS.items():
        for i in formularios:
            permisos = por_id[i].setdefault("permisos", [])
            if permiso not in permisos:
                permisos.append(permiso)
                cambios.append(f"{i}: {permiso}")
    if cambios:
        MANIFIESTO.write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n",
                              encoding="utf-8", newline="\n")
        print("permisos añadidos: " + "; ".join(cambios))
    else:
        print("sin cambios: los permisos de la extensión preventa ya estaban")
    return 0


if __name__ == "__main__":
    sys.exit(main())
