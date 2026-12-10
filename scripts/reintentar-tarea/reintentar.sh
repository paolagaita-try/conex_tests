#!/usr/bin/env bash
# Lista (sin argumentos) o reintenta (con ids) las tareas en fallo de Bonita Community.
# Variables y procedimiento: Reintentar.java y docs/08-construccion/despliegue-servidor.md.
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -s target/cp.txt ]; then
  mkdir -p target
  mvn -q dependency:build-classpath -Dmdep.outputFile=target/cp.txt
fi
# El cliente HTTP del motor serializa con XStream: necesita abrir estos paquetes en JDK 17.
exec java --add-opens java.base/java.lang=ALL-UNNAMED --add-opens java.base/java.util=ALL-UNNAMED \
  -cp "$(cat target/cp.txt)" Reintentar.java "$@"
