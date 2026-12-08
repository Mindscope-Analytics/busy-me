#!/usr/bin/env bash
# autostart.sh — Arranque desatendido de Busy Me al iniciar sesión en Windows (P-018).
#
# Lo lanza, oculto, `Busy Me - inicio automatico.cmd` desde el acceso directo de la carpeta Inicio
# (scripts/windows/install-autostart.ps1). Hace, en orden:
#   1. Abre el log del día: $BUSYME_LOG_DIR/busyme-AAAAMMDD.log (por defecto C:\Claude\BusyMe\logs;
#      se conservan los últimos 14). Un servidor que sigue vivo varios días escribe en el log del
#      día en que arrancó.
#   2. Espera a Docker dentro de WSL con pausas crecientes (límite 5 min). Si Docker Desktop no
#      está abierto, lo inicia. Ver wait_docker_boot en scripts/lib/stack.sh.
#   3. `personal.sh app` sin abrir el navegador y sin registrar cada petición.
# Si algo falla deja el motivo en el log y una ventana de aviso en Windows con el arreglo manual.
# Nunca ejecuta `wsl --shutdown`.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
. "$ROOT/scripts/lib/stack.sh"

LOG_DIR="$(log_dir)"
mkdir -p "$LOG_DIR" || exit 1
LOG_FILE="$LOG_DIR/$(log_name)"
rotate_logs "$LOG_DIR" "$LOG_KEEP"
# Todo lo que imprima este script y sus hijos va al log, con la hora de la Ciudad de México.
exec > >(while IFS= read -r line; do TZ=America/Mexico_City printf '%(%H:%M:%S)T %s\n' -1 "$line"; done >> "$LOG_FILE") 2>&1

win_path() { wslpath -w "$1" 2>/dev/null || printf '%s' "$1"; }
fail() { # <código de salida> <texto del aviso>
  warn "$2"
  notify_windows "Busy Me no arrancó" "$2

Log: $(win_path "$LOG_FILE")"
  sleep 1 # deja que el log se vacíe y que el aviso salga antes de terminar
  exit "$1"
}

log "════ Arranque automático de Busy Me ($(TZ=America/Mexico_City date '+%Y-%m-%d %H:%M')) ════"
wait_docker_boot "${BUSYME_DOCKER_BOOT_LIMIT:-$DOCKER_BOOT_LIMIT}"
case $? in
  0) log "Docker listo." ;;
  2) fail 2 "Docker funciona en Windows pero su integración con WSL no respondió (el error «WSL integration with distro … unexpectedly stopped»).

Arreglo manual:
1. Clic derecho en el icono de Docker (junto al reloj) → Quit Docker Desktop.
2. En PowerShell: wsl --shutdown (cierra todo lo que tengas abierto en WSL).
3. Abre Docker Desktop y espera «Engine running».
4. Doble clic en Busy Me.cmd." ;;
  *) fail 1 "Docker no respondió en el tiempo de espera del arranque automático.

Abre Docker Desktop, espera «Engine running» y da doble clic en Busy Me.cmd." ;;
esac

export BUSYME_OPEN_BROWSER=0 BUSYME_SERVE_QUIET=1
if [ -n "${BUSYME_APP_CMD:-}" ]; then "$BUSYME_APP_CMD"; else bash "$ROOT/scripts/personal.sh" app; fi # BUSYME_APP_CMD: solo pruebas
rc=$?
[ "$rc" = 0 ] || fail "$rc" "Busy Me no pudo arrancar (código $rc). Revisa el log con «Busy Me - ver log.cmd» y luego da doble clic en Busy Me.cmd."
log "Arranque automático terminado."
sleep 1
