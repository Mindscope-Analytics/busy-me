#!/usr/bin/env bash
# personal.sh — Stack personal de Busy Me (datos REALES, fuera del repo, sin nube).
#
# Uso: bash scripts/personal.sh <comando>
#   up                  Docker → stack personal arriba → respaldo → migraciones nuevas (sin reset).
#   down                Para el stack (conserva los datos en el volumen de Docker).
#   backup              Dump de solo datos a $BUSYME_BACKUP_DIR/busyme-AAAAMMDD-HHMM.sql (conserva 30).
#   restore <archivo>   Verifica el respaldo en un stack TEMPORAL (restaura, compara conteos, destruye).
#   restore <archivo> --apply   Lo anterior y, si cuadra, lo carga en el stack personal
#                               (antes hace un respaldo nuevo; reemplaza TODOS los datos).
#   status              Docker, stack, conteos por tabla, último respaldo, URLs.
#   app                 up + export web (URL del stack personal) + servidor en http://localhost:8090.
#
# Ajustes en ~/.busyme-personal/personal.env (se crea en el primer 'up').
# NUNCA ejecuta `supabase db reset` ni `supabase stop --no-backup` sobre el stack personal.
set -euo pipefail
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/stack.sh"

cmd="${1:-}"; shift || true
case "$cmd" in
  reset|db|*reset*) die "Este script no hace reset. El stack personal tiene datos reales; para pruebas usa el stack de desarrollo del repo (supabase start / supabase db reset en la raíz)." ;;
esac

PERSONAL_ENV="$PERSONAL_DIR/personal.env"
load_personal_env() {
  if [ ! -f "$PERSONAL_ENV" ]; then
    mkdir -p "$PERSONAL_DIR"
    cat > "$PERSONAL_ENV" <<ENV
# personal.env — ajustes del stack personal de Busy Me. Vive fuera del repo.
# URL https del API publicada en tu tailnet (tailscale serve). Vacío = solo esta PC por http://127.0.0.1:44321.
BUSYME_API_PUBLIC_URL=
# URL https de la web en tu tailnet (solo para los redirects de Auth). Vacío = http://localhost:8090.
BUSYME_WEB_PUBLIC_URL=
# Puerto del servidor estático en esta PC.
BUSYME_WEB_PORT=$PERSONAL_WEB_PORT_DEFAULT
# Carpeta de respaldos (fuera del repo; contiene datos reales).
BUSYME_BACKUP_DIR=$BACKUP_DIR_DEFAULT
ENV
    log "Creado $PERSONAL_ENV (edítalo para la URL de Tailscale)."
  fi
  # Variables ya definidas en el entorno ganan sobre el archivo (útil en pruebas).
  local k v
  while IFS='=' read -r k v; do
    case "$k" in ''|'#'*) continue ;; esac
    [ -z "${!k:-}" ] && export "$k=$v"
  done < "$PERSONAL_ENV"
  WEB_PORT="${BUSYME_WEB_PORT:-$PERSONAL_WEB_PORT_DEFAULT}"
  LOCAL_API_URL="http://127.0.0.1:$(stack_port "$PERSONAL_PORT_BASE" api)"
  LOCAL_WEB_URL="http://localhost:$WEB_PORT"
  MAILPIT_URL="http://127.0.0.1:$(stack_port "$PERSONAL_PORT_BASE" mailpit)"
}

prepare_personal() {
  local redirects="http://127.0.0.1:$WEB_PORT"
  [ -n "${BUSYME_WEB_PUBLIC_URL:-}" ] && redirects="$redirects,$BUSYME_WEB_PUBLIC_URL"
  stack_prepare "$PERSONAL_DIR" "$PERSONAL_PROJECT_ID" "$PERSONAL_PORT_BASE" "$LOCAL_WEB_URL" "$redirects"
}

do_backup() {
  stack_running "$PERSONAL_PROJECT_ID" || die "El stack personal no está arriba (bash scripts/personal.sh up)."
  local dir; dir="$(backup_dir)"; mkdir -p "$dir"
  local f="$dir/$(backup_name)"
  stack_dump_data "$PERSONAL_PROJECT_ID" "$f"
  rotate_backups "$dir" "$BACKUP_KEEP"
  log "Respaldo: $f ($(dump_counts "$f" | awk '{s+=$2} END {print s+0}') filas; se conservan los últimos $BACKUP_KEEP)"
  printf '%s\n' "$f"
}

do_up() {
  ensure_docker
  prepare_personal
  if stack_running "$PERSONAL_PROJECT_ID"; then
    log "Stack personal ya estaba arriba."
  else
    log "Arrancando stack personal (project_id $PERSONAL_PROJECT_ID, API $LOCAL_API_URL)…"
    stack_start "$PERSONAL_DIR"
  fi
  do_backup >/dev/null
  log "Aplicando migraciones pendientes (sin reset)…"
  stack_migrate_up "$PERSONAL_DIR" 2>&1 | grep -vE '^$|A new version of Supabase CLI|We recommend updating' | sed 's/^/   /' || true
  log "Listo. API $LOCAL_API_URL · Mailpit (código OTP) $MAILPIT_URL"
}

do_down() {
  stack_stop "$PERSONAL_DIR"
  log "Stack personal detenido (los datos siguen en el volumen de Docker)."
}

do_status() {
  printf 'Docker:        %s\n' "$(docker_ok && echo ok || echo 'NO responde')"
  printf 'Workdir:       %s\n' "$PERSONAL_DIR"
  printf 'Stack:         %s\n' "$(stack_running "$PERSONAL_PROJECT_ID" && echo "arriba · API $LOCAL_API_URL · Mailpit $MAILPIT_URL" || echo detenido)"
  printf 'Web local:     %s\n' "$LOCAL_WEB_URL"
  printf 'API público:   %s\n' "${BUSYME_API_PUBLIC_URL:-"(no configurado: solo esta PC)"}"
  local lb; lb="$(latest_backup || true)"
  printf 'Respaldos:     %s · último: %s\n' "$(backup_dir)" "${lb:-ninguno}"
  if ss -ltn 2>/dev/null | grep -qE "[*:]:$(stack_port "$PERSONAL_PORT_BASE" db) "; then
    printf 'Red:           Docker publica 4432x en todas las interfaces; bloquéalos desde la red con la regla de firewall de docs/uso-personal-local.md\n'
  fi
  if stack_running "$PERSONAL_PROJECT_ID"; then
    printf 'Migraciones:   %s en repo · %s aplicadas\n' "$(ls "$REPO_ROOT"/supabase/migrations/*.sql | wc -l)" \
      "$(stack_psql "$PERSONAL_PROJECT_ID" supabase_admin -Atc 'select count(*) from supabase_migrations.schema_migrations')"
    local t
    while IFS= read -r t; do printf '  %-22s %6s filas\n' "$t" "$(stack_count "$PERSONAL_PROJECT_ID" "$t")"; done < <(stack_public_tables "$PERSONAL_PROJECT_ID")
    printf '  %-22s %6s\n' auth.users "$(stack_count "$PERSONAL_PROJECT_ID" auth.users)"
  fi
}

do_restore() {
  local f="${1:-}" apply=0
  [ -n "$f" ] || die "Uso: personal.sh restore <archivo.sql> [--apply]"
  [ "${2:-}" = "--apply" ] && apply=1
  [ -f "$f" ] || die "No existe $f"
  ensure_docker
  log "Verificando $f en un stack temporal (tarda 1-2 min)…"
  local base=453 tmp pid
  tmp="$(stack_new_temp verify "$base")"; pid="$(stack_project_id_of "$tmp")"
  trap 'stack_destroy "$tmp" "$pid" "$base" 2>/dev/null || true' EXIT
  stack_start "$tmp"
  stack_import_local "$pid" "$f"
  if stack_compare_counts "$pid" "$f"; then log "Verificación OK: los conteos coinciden."; else die "La verificación falló: conteos distintos."; fi
  stack_destroy "$tmp" "$pid" "$base"; trap - EXIT
  [ "$apply" = 1 ] || { log "Para cargarlo en el stack personal: bash scripts/personal.sh restore $f --apply"; return 0; }
  prepare_personal
  stack_running "$PERSONAL_PROJECT_ID" || stack_start "$PERSONAL_DIR"
  local pre; pre="$(do_backup)"
  log "Respaldo previo guardado en $pre. Reemplazando los datos del stack personal…"
  stack_wipe_data "$PERSONAL_PROJECT_ID"
  stack_import_local "$PERSONAL_PROJECT_ID" "$f"
  stack_compare_counts "$PERSONAL_PROJECT_ID" "$f" && log "Restaurado en el stack personal."
}

# Export web contra el stack personal. Usa la URL pública (Tailscale) si responde; si no, la local.
# Omite el export si nada cambió (commit, árbol de trabajo y URL iguales que la última vez).
build_web() {
  stack_env "$PERSONAL_DIR" || die "No pude leer el estado del stack personal."
  local api="$LOCAL_API_URL"
  if [ -n "${BUSYME_API_PUBLIC_URL:-}" ]; then
    if url_reachable "$BUSYME_API_PUBLIC_URL" "$ANON_KEY"; then api="$BUSYME_API_PUBLIC_URL"
    else warn "La URL pública $BUSYME_API_PUBLIC_URL no responde; la web usará $LOCAL_API_URL (solo esta PC). Revisa 'tailscale serve status' en Windows."; fi
  fi
  WEB_API_URL="$api"
  local out="$REPO_ROOT/dist-personal" stamp
  stamp="$( { git -C "$REPO_ROOT" rev-parse HEAD; git -C "$REPO_ROOT" status --porcelain; printf '%s' "$api"; } | sha256sum | cut -c1-16)"
  if [ -f "$out/index.html" ] && [ "$(cat "$out/.busyme-stamp" 2>/dev/null)" = "$stamp" ]; then
    log "Web ya exportada para $api (sin cambios)."; return 0
  fi
  log "Exportando la web contra $api (caché limpia; 1-2 min)…"
  ( cd "$REPO_ROOT" && EXPO_PUBLIC_SUPABASE_URL="$api" EXPO_PUBLIC_SUPABASE_ANON_KEY="$ANON_KEY" \
      pnpm exec expo export -p web --clear --output-dir dist-personal >/dev/null )
  printf '/* /index.html 200\n' > "$out/_redirects"
  [ "$(find "$out" -name '*.map' | wc -l)" = 0 ] || die "El export trae source maps; no se sirve."
  [ "$(grep -rl --include='*.js' -F "$api" "$out/_expo" | wc -l)" -ge 1 ] || die "El bundle no contiene la URL del API ($api)."
  printf '%s' "$stamp" > "$out/.busyme-stamp"
}

# Sirve dist-personal/ ligado SOLO a 127.0.0.1 y lo verifica con `ss` antes de abrir el navegador.
# La URL principal, también en la PC, es la del tailnet cuando la build apunta a él (misma sesión
# en PC y celular); http://localhost:8090 queda como respaldo.
do_app() {
  ensure_node
  do_up
  build_web
  local open_url="$LOCAL_WEB_URL"
  if [ -n "${BUSYME_WEB_PUBLIC_URL:-}" ] && [ -n "${BUSYME_API_PUBLIC_URL:-}" ] && [ "${WEB_API_URL:-}" = "$BUSYME_API_PUBLIC_URL" ]; then
    open_url="$BUSYME_WEB_PUBLIC_URL"
  fi
  log "Sirviendo Busy Me en $LOCAL_WEB_URL, solo en 127.0.0.1 (Ctrl+C para parar; el stack sigue arriba)."
  [ "$open_url" != "$LOCAL_WEB_URL" ] && log "URL principal (PC y celular, por Tailscale): $open_url"
  cd "$REPO_ROOT"
  [ -x node_modules/.bin/serve ] || die "Falta node_modules/.bin/serve: corre 'pnpm install' en $REPO_ROOT."
  # El shim de .bin hace `exec node`, así que $pid es el servidor mismo (con `pnpm exec` sería pnpm
  # y matarlo podría dejar a serve huérfano; claude-review PR 19). El trap lo cierra al salir.
  node_modules/.bin/serve dist-personal -l "tcp://127.0.0.1:$WEB_PORT" -s -n &
  local pid=$!
  trap 'kill "$pid" 2>/dev/null || true' EXIT
  wait_http "$LOCAL_WEB_URL" || { kill "$pid" 2>/dev/null || true; die "El servidor web no respondió en $LOCAL_WEB_URL."; }
  command -v ss >/dev/null 2>&1 || { kill "$pid" 2>/dev/null || true; die "Falta 'ss' (iproute2): no puedo verificar que $WEB_PORT escuche solo en 127.0.0.1."; }
  local listeners; listeners="$(port_listeners "$WEB_PORT")"
  if ! loopback_only_listeners "$listeners"; then
    kill "$pid" 2>/dev/null || true
    die "El puerto $WEB_PORT no escucha solo en 127.0.0.1 (ss: ${listeners:-nada}). No se sirve la web."
  fi
  log "Verificado con ss: $WEB_PORT escucha solo en 127.0.0.1. La línea 'Network: http://<ip>:$WEB_PORT' de serve es informativa, no un bind."
  [ "${BUSYME_OPEN_BROWSER:-0}" = 1 ] && open_url_windows "$open_url"
  wait "$pid"
}

load_personal_env
case "$cmd" in
  up) do_up ;;
  down) do_down ;;
  backup) do_backup ;;
  restore) do_restore "$@" ;;
  status) do_status ;;
  app) do_app ;;
  ""|-h|--help|help) sed -n '2,20p' "$0" ;;
  *) die "Comando desconocido: $cmd (up|down|backup|restore|status|app)" ;;
esac
