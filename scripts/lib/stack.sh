#!/usr/bin/env bash
# scripts/lib/stack.sh — funciones compartidas para stacks locales de Supabase que viven FUERA
# del repo: el stack personal (datos reales), stacks temporales de verificación y la simulación
# de nube de migrate-to-cloud.sh. Lo cargan personal.sh, migrate-to-cloud.sh y sus tests.
# Al cargarse no ejecuta nada. Requiere bash ≥ 4, docker, supabase CLI 3.x y jq.
#
# Reglas que impone (ADR-0010):
#   · El stack personal (workdir ~/.busyme-personal, project_id busy-me-personal, puertos 4432x)
#     NUNCA recibe `supabase db reset` ni `supabase stop --no-backup`: stack_assert_not_personal.
#   · Solo se destruyen stacks cuyo workdir está bajo el directorio temporal.
#   · Los dumps contienen datos reales: van a BUSYME_BACKUP_DIR (fuera del repo), nunca al repo.

STACK_LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$STACK_LIB_DIR/../.." && pwd)"

PERSONAL_DIR="${BUSYME_PERSONAL_DIR:-$HOME/.busyme-personal}"
PERSONAL_PROJECT_ID="busy-me-personal"
PERSONAL_PORT_BASE=443            # 44321 API · 44322 DB · 44324 Mailpit (5532x cae en un rango que Windows reserva para Hyper-V)
PERSONAL_WEB_PORT_DEFAULT=8090
BACKUP_DIR_DEFAULT="/mnt/c/Claude/BusyMe/backups"
BACKUP_KEEP=30
TMP_BASE="${TMPDIR:-/tmp}"

# Tablas de datos de Busy Me en orden de dependencias (padres primero). Las tablas públicas
# nuevas que aparezcan en migraciones futuras se añaden al final automáticamente.
DATA_TABLES_ORDER=(public.profiles public.areas public.requesters public.work_types public.projects public.tasks public.time_entries)
AUTH_TABLES=(auth.users auth.identities)

# Rutas de Windows vistas desde WSL. Las variables BUSYME_* permiten sustituirlas en las pruebas.
DOCKER_DESKTOP_EXE="${BUSYME_DOCKER_DESKTOP_EXE:-/mnt/c/Program Files/Docker/Docker/resources/bin/docker.exe}"
DOCKER_DESKTOP_APP_WIN='C:\Program Files\Docker\Docker\Docker Desktop.exe'
WIN_CMD_EXE="${BUSYME_WIN_CMD_EXE:-/mnt/c/Windows/System32/cmd.exe}"
WIN_CURL_EXE="/mnt/c/Windows/System32/curl.exe"
WIN_TASKLIST_EXE="${BUSYME_WIN_TASKLIST_EXE:-/mnt/c/Windows/System32/tasklist.exe}"
WIN_POWERSHELL_EXE="${BUSYME_WIN_POWERSHELL_EXE:-/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe}"

# Arranque automático (P-018): log por día en C:\Claude\BusyMe\logs y espera de Docker al iniciar sesión.
LOG_DIR_DEFAULT="/mnt/c/Claude/BusyMe/logs"
LOG_KEEP=14
DOCKER_BOOT_LIMIT=300        # segundos máximos esperando a Docker en el arranque automático
WSL_INTEGRATION_GRACE=60     # Docker responde en Windows pero no en WSL durante este tiempo → integración caída

log()  { printf '▸ %s\n' "$*" >&2; }
warn() { printf '⚠ %s\n' "$*" >&2; }
die()  { printf '✖ %s\n' "$*" >&2; exit 1; }

# ── Puertos ───────────────────────────────────────────────────────────────────
# stack_port <base de 3 dígitos> <api|db|shadow|studio|mailpit|smtp|pop3|analytics|pooler>
stack_port() {
  local base="$1" kind="$2" suffix
  case "$kind" in
    shadow) suffix=20 ;; api) suffix=21 ;; db) suffix=22 ;; studio) suffix=23 ;;
    mailpit) suffix=24 ;; smtp) suffix=25 ;; pop3) suffix=26 ;; analytics) suffix=27 ;;
    pooler) suffix=29 ;; *) die "stack_port: tipo desconocido '$kind'" ;;
  esac
  printf '%s%s' "$base" "$suffix"
}

# ── Guardas ───────────────────────────────────────────────────────────────────
# stack_is_personal <workdir> <project_id> [puerto o base]  → 0 si apunta al stack personal.
stack_is_personal() {
  local workdir="${1:-}" project_id="${2:-}" port="${3:-}"
  local pdir; pdir="$(cd "$PERSONAL_DIR" 2>/dev/null && pwd || printf '%s' "$PERSONAL_DIR")"
  local wdir; wdir="$(cd "$workdir" 2>/dev/null && pwd || printf '%s' "$workdir")"
  [ -n "$wdir" ] && [ "$wdir" = "$pdir" ] && return 0
  case "$project_id" in *personal*) return 0 ;; esac
  case "$port" in "$PERSONAL_PORT_BASE"|"$PERSONAL_PORT_BASE"[0-9][0-9]) return 0 ;; esac
  return 1
}
stack_assert_not_personal() { # <qué se intenta> <workdir> <project_id> [puerto]
  local what="$1"; shift
  if stack_is_personal "$@"; then
    die "PROHIBIDO: '$what' sobre el stack personal (datos reales). Solo stacks temporales. Ver CLAUDE.md §Stack personal."
  fi
}
stack_assert_temp_dir() { # <dir> → el dir debe vivir bajo TMP_BASE
  case "$1" in "$TMP_BASE"/busyme-*) ;; *) die "stack_destroy: '$1' no es un workdir temporal (esperado $TMP_BASE/busyme-*)." ;; esac
}

# ── Docker ────────────────────────────────────────────────────────────────────
docker_ok() { docker info >/dev/null 2>&1; }
# Si Docker no responde (Docker Desktop en reposo o apagado), intenta reanimarlo desde Windows
# como en HO-004 de la Factory: `docker.exe desktop restart`, y si no, `desktop start`.
ensure_docker() {
  docker_ok && return 0
  command -v docker >/dev/null 2>&1 || die "No hay 'docker' en el PATH de WSL. Activa la integración WSL en Docker Desktop."
  if [ -x "$DOCKER_DESKTOP_EXE" ]; then
    warn "Docker no responde; reiniciando Docker Desktop (hasta 4 min)…"
    "$DOCKER_DESKTOP_EXE" desktop restart --timeout 240 >/dev/null 2>&1 || "$DOCKER_DESKTOP_EXE" desktop start >/dev/null 2>&1 || true
    local i
    for i in $(seq 1 60); do docker_ok && { log "Docker listo."; return 0; }; sleep 2; done
  fi
  die "Docker sigue sin responder. Abre Docker Desktop en Windows y vuelve a intentar."
}

# ── Docker al iniciar sesión (arranque automático, P-018) ─────────────────────
# Reloj y espera sustituibles en las pruebas (scripts/test-personal.sh).
_boot_now() { printf '%s' "$SECONDS"; }
_boot_sleep() { sleep "$1"; }
# El motor de Docker visto desde Windows (docker.exe habla con el motor por named pipe, sin pasar por WSL).
docker_win_ok() { [ -x "$DOCKER_DESKTOP_EXE" ] && timeout 20 "$DOCKER_DESKTOP_EXE" info >/dev/null 2>&1; }
docker_desktop_running() {
  [ -x "$WIN_TASKLIST_EXE" ] && "$WIN_TASKLIST_EXE" /FI "IMAGENAME eq Docker Desktop.exe" /NH 2>/dev/null | grep -qi 'Docker Desktop.exe'
}
# Abre Docker Desktop sin esperar (no depende de "Start Docker Desktop when you sign in").
docker_desktop_start() {
  [ -x "$DOCKER_DESKTOP_EXE" ] || return 0
  ( timeout 120 "$DOCKER_DESKTOP_EXE" desktop start >/dev/null 2>&1 \
      || { [ -x "$WIN_CMD_EXE" ] && cd /mnt/c 2>/dev/null && "$WIN_CMD_EXE" /c start "" "$DOCKER_DESKTOP_APP_WIN" >/dev/null 2>&1; } ) &
}
# 0 si el motor (visto desde Windows) no tiene contenedores corriendo: reiniciarlo no interrumpe nada.
docker_win_idle() {
  local out; out="$(timeout 20 "$DOCKER_DESKTOP_EXE" ps -q 2>/dev/null)" || return 1
  [ -z "$(printf '%s' "$out" | tr -d '[:space:]')" ]
}
docker_desktop_restart() { timeout 300 "$DOCKER_DESKTOP_EXE" desktop restart --timeout 240 >/dev/null 2>&1 || true; }

# wait_docker_boot [límite en s] → espera con pausas crecientes (2, 4, 8… tope 30 s) a que Docker
# responda DENTRO de WSL. Devuelve:
#   0  Docker listo.
#   1  Docker no arrancó dentro del límite.
#   2  Docker responde en Windows pero no en WSL: la integración WSL de Docker Desktop quedó caída
#      (el error "WSL integration with distro … unexpectedly stopped"). Arreglo manual.
# Si Docker Desktop no está abierto lo inicia una vez. Ante la integración caída reinicia Docker
# Desktop UNA vez y solo si no hay contenedores corriendo. Nunca ejecuta `wsl --shutdown`: mataría
# esta distro (y este script) y todo lo que la persona tenga abierto en WSL.
wait_docker_boot() {
  local limit="${1:-$DOCKER_BOOT_LIMIT}" t0 now delay=2 started=0 restarted=0 win_since=""
  t0="$(_boot_now)"
  while :; do
    docker_ok && return 0
    now=$(( $(_boot_now) - t0 ))
    if docker_win_ok; then
      if [ -z "$win_since" ]; then win_since="$now"; log "Docker ya responde en Windows; esperando la integración con WSL…"; fi
      if [ $(( now - win_since )) -ge "$WSL_INTEGRATION_GRACE" ]; then
        if [ "$restarted" = 0 ] && docker_win_idle; then
          warn "La integración WSL de Docker no responde tras ${WSL_INTEGRATION_GRACE}s; reinicio Docker Desktop una vez (no hay contenedores corriendo)…"
          restarted=1; win_since=""; limit=$(( limit + 180 ))
          docker_desktop_restart
          continue
        fi
        return 2
      fi
    elif [ "$started" = 0 ] && ! docker_desktop_running; then
      log "Docker Desktop no está abierto; lo inicio…"
      started=1; docker_desktop_start
    fi
    if [ "$now" -ge "$limit" ]; then [ -n "$win_since" ] && return 2; return 1; fi
    log "Docker aún no responde en WSL (${now}s de ${limit}s); reintento en ${delay}s."
    _boot_sleep "$delay"
    delay=$(( delay * 2 )); [ "$delay" -gt 30 ] && delay=30
  done
}

# ── Logs del arranque automático ──────────────────────────────────────────────
log_dir() { printf '%s' "${BUSYME_LOG_DIR:-$LOG_DIR_DEFAULT}"; }
log_name() { printf 'busyme-%s.log' "$(TZ=America/Mexico_City date +%Y%m%d)"; }
# rotate_logs <dir> <conservar>: borra los busyme-AAAAMMDD.log más antiguos (orden por nombre = fecha).
rotate_logs() {
  local dir="$1" keep="$2" f
  ls -1 "$dir"/busyme-[0-9]*.log 2>/dev/null | sort | head -n -"$keep" | while IFS= read -r f; do rm -f -- "$f"; done
}

# notify_windows <título> <texto> [segundos; 0 = hasta que la cierren]: ventana de aviso en Windows
# (WScript.Shell.Popup desde PowerShell con -Command: no depende de la ExecutionPolicy). No bloquea.
# El texto viaja por variables de entorno (WSLENV), sin comillas que escapar.
notify_windows() {
  local title="$1" text="$2" secs="${3:-0}"
  if [ -n "${BUSYME_NOTIFY_CMD:-}" ]; then "$BUSYME_NOTIFY_CMD" "$title" "$text" || true; return 0; fi
  [ -x "$WIN_POWERSHELL_EXE" ] || return 0
  ( cd /mnt/c 2>/dev/null || true
    BUSYME_NOTIFY_TITLE="$title" BUSYME_NOTIFY_TEXT="$text" BUSYME_NOTIFY_SECS="$secs" \
    WSLENV="BUSYME_NOTIFY_TITLE:BUSYME_NOTIFY_TEXT:BUSYME_NOTIFY_SECS${WSLENV:+:$WSLENV}" \
    "$WIN_POWERSHELL_EXE" -NoProfile -NonInteractive -Command \
      '(New-Object -ComObject WScript.Shell).Popup($env:BUSYME_NOTIFY_TEXT, [int]$env:BUSYME_NOTIFY_SECS, $env:BUSYME_NOTIFY_TITLE, 4144) | Out-Null' \
      >/dev/null 2>&1 & )
  return 0
}

# ── Node / pnpm ───────────────────────────────────────────────────────────────
# `Busy Me.cmd` entra por `wsl -e bash -lc`: en un shell no interactivo .bashrc retorna antes de
# cargar nvm y `pnpm` no está en el PATH (P-016). Si falta, carga nvm (NVM_DIR o ~/.nvm) con su
# versión por defecto; si aun así no hay pnpm, aborta con instrucciones. No depende de .bashrc.
ensure_node() {
  command -v pnpm >/dev/null 2>&1 && return 0
  local nvm_dir="${NVM_DIR:-$HOME/.nvm}" had_u=0
  if [ -s "$nvm_dir/nvm.sh" ]; then
    export NVM_DIR="$nvm_dir"
    case $- in *u*) had_u=1 ;; esac
    set +u # nvm.sh no es seguro con `set -u`
    # shellcheck disable=SC1091
    . "$nvm_dir/nvm.sh" >/dev/null 2>&1 || true
    [ "$had_u" = 1 ] && set -u
  fi
  command -v pnpm >/dev/null 2>&1 && return 0
  die "No encuentro 'pnpm' en el PATH (ni cargando nvm desde $nvm_dir). Instala Node 22 con nvm y pnpm, o ejecuta desde una terminal donde 'pnpm -v' funcione."
}

# ── Servidor web local ────────────────────────────────────────────────────────
# loopback_only_listeners <líneas "addr:puerto"> → 0 si hay al menos una y todas son loopback
# (127.0.0.1 o [::1]). `serve` imprime "Network: http://<ip LAN>:<puerto>" aunque esté ligado a
# 127.0.0.1 (lo calcula de las interfaces, no del bind): la verdad se comprueba con `ss`.
loopback_only_listeners() {
  local lines="$1"
  [ -n "$lines" ] || return 1
  if printf '%s\n' "$lines" | grep -qvE '^(127\.0\.0\.1|\[::1\]):[0-9]+$'; then return 1; fi
  return 0
}
# port_listeners <puerto> → direcciones locales "addr:puerto" que escuchan TCP en ese puerto.
port_listeners() {
  local port="$1"
  command -v ss >/dev/null 2>&1 || return 0
  ss -Hltn 2>/dev/null | awk -v p=":$port" '{ n = length(p); if (substr($4, length($4) - n + 1) == p) print $4 }'
}
# port_listener_pids <puerto> → PIDs (uno por línea) que escuchan TCP en ese puerto. `ss -p` solo
# muestra el PID de procesos del mismo usuario: puerto ocupado sin PID = proceso ajeno.
port_listener_pids() {
  local port="$1"
  command -v ss >/dev/null 2>&1 || return 0
  ss -Hltnp 2>/dev/null | awk -v p=":$port" '{ n = length(p); if (substr($4, length($4) - n + 1) == p) print }' \
    | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u
}
# pid_listens_on <pid> <puerto> → 0 si ESE proceso es quien escucha en el puerto.
pid_listens_on() { port_listener_pids "$2" | grep -qx "$1"; }
proc_cmdline() { [ -r "/proc/$1/cmdline" ] && tr '\0' ' ' < "/proc/$1/cmdline" 2>/dev/null; }
proc_cwd() { readlink "/proc/$1/cwd" 2>/dev/null; }
# is_busyme_web_cmd <línea de comando> <cwd> <puerto> → 0 si es el servidor web de Busy Me de ESTE
# repo: `serve dist-personal -l tcp://127.0.0.1:<puerto>` con el repo como directorio de trabajo.
is_busyme_web_cmd() {
  local cmd="$1 " cwd="$2" port="$3"
  [ -n "$cwd" ] && [ "$cwd" = "$REPO_ROOT" ] || return 1
  case "$cmd" in *serve*" dist-personal "*" tcp://127.0.0.1:$port "*) return 0 ;; esac
  return 1
}
# web_port_owner <puerto> → "free" | "busyme <pid>" | "foreign <pid o ?> <comando>"
web_port_owner() {
  local port="$1" pids pid
  if [ -z "$(port_listeners "$port")" ]; then printf 'free'; return 0; fi
  pids="$(port_listener_pids "$port")"
  for pid in $pids; do
    if is_busyme_web_cmd "$(proc_cmdline "$pid")" "$(proc_cwd "$pid")" "$port"; then printf 'busyme %s' "$pid"; return 0; fi
  done
  pid="$(printf '%s\n' "$pids" | head -1)"
  if [ -n "$pid" ]; then printf 'foreign %s %s' "$pid" "$(proc_cmdline "$pid" | cut -c1-140)"
  else printf 'foreign ? (proceso de otro usuario)'; fi
}
# stop_busyme_web <puerto> → detiene SOLO una instancia propia verificada (nunca un proceso ajeno).
# 0 = detenida o no había nada; 1 = no soltó el puerto; 2 = el puerto es de otro programa.
stop_busyme_web() {
  local port="$1" owner i
  owner="$(web_port_owner "$port")"
  case "$owner" in
    free) return 0 ;;
    "busyme "*)
      kill "${owner#busyme }" 2>/dev/null || true
      for i in $(seq 1 40); do [ -z "$(port_listeners "$port")" ] && return 0; sleep 0.25; done
      return 1 ;;
    *) return 2 ;;
  esac
}
# web_exit_is_stop <código de salida de serve> → 0 si fue un cierre pedido: salida limpia (0),
# Ctrl+C (130 = SIGINT) o stop-web (143 = SIGTERM). Cualquier otro código es una caída.
web_exit_is_stop() { case "$1" in 0|130|143) return 0 ;; *) return 1 ;; esac; }
# wait_http <url> [intentos] → 0 cuando la URL responde (0.5 s entre intentos).
wait_http() {
  local url="$1" tries="${2:-40}" i
  for i in $(seq 1 "$tries"); do
    curl -sf -m 2 -o /dev/null "$url" && return 0
    sleep 0.5
  done
  return 1
}

# ── Workdir de un stack ───────────────────────────────────────────────────────
# stack_write_config <workdir> <project_id> <base> <site_url> [redirect_urls separadas por coma]
stack_write_config() {
  local workdir="$1" project_id="$2" base="$3" site_url="$4" redirects="${5:-}"
  mkdir -p "$workdir/supabase"
  local extra="" u
  IFS=',' read -r -a arr <<< "$redirects"
  for u in "${arr[@]}"; do [ -n "$u" ] && extra="$extra, \"$u\""; done
  cat > "$workdir/supabase/config.jsonc" <<JSON
{
  "\$schema": "https://supabase.com/schemas/config/v1.json",
  // Generado por scripts/lib/stack.sh (Busy Me). No edites a mano: se regenera en cada 'up'.
  // Ajustes propios en $(printf '%s' "$workdir")/personal.env.
  "project_id": "$project_id",
  "api": {
    "enabled": true,
    "port": $(stack_port "$base" api),
    "schemas": ["public", "graphql_public"],
    "extra_search_path": ["public", "extensions"],
    "max_rows": 1000,
    "auto_expose_new_tables": false
  },
  "db": {
    "port": $(stack_port "$base" db),
    "shadow_port": $(stack_port "$base" shadow),
    "health_timeout": "2m",
    "major_version": 17,
    "migrations": { "enabled": true, "schema_paths": [] },
    // Sin seed: aquí viven datos reales (o se restauran de un respaldo).
    "seed": { "enabled": false, "sql_paths": [] },
    "pooler": { "enabled": false, "port": $(stack_port "$base" pooler) }
  },
  "realtime": { "enabled": true },
  "studio": { "enabled": false, "port": $(stack_port "$base" studio) },
  "local_smtp": {
    "enabled": true,
    "port": $(stack_port "$base" mailpit),
    "smtp_port": $(stack_port "$base" smtp),
    "pop3_port": $(stack_port "$base" pop3)
  },
  "storage": { "enabled": false },
  "analytics": { "enabled": false, "port": $(stack_port "$base" analytics) },
  "edge_runtime": { "enabled": false },
  "auth": {
    "enabled": true,
    "site_url": "$site_url",
    "additional_redirect_urls": ["$site_url"$extra],
    // Sesión larga para uso diario: access token de 1 día; el refresh token no caduca
    // (sin timebox ni inactivity_timeout), así que la sesión persiste en el navegador.
    "jwt_expiry": 86400,
    "enable_refresh_token_rotation": true,
    "refresh_token_reuse_interval": 10,
    "enable_signup": true,
    "enable_anonymous_sign_ins": false,
    "enable_manual_linking": false,
    "minimum_password_length": 8,
    "password_requirements": "letters_digits",
    "rate_limit": {
      "email_sent": 30, "sms_sent": 30, "anonymous_users": 30,
      "token_refresh": 150, "sign_in_sign_ups": 30, "token_verifications": 30
    },
    "email": {
      "enabled": true,
      "double_confirm_changes": true,
      "enable_confirmations": true,
      "secure_password_change": true,
      "max_frequency": "1m0s",
      "otp_length": 6,
      "otp_expiry": 600,
      "template": {
        "confirmation": { "subject": "Confirma tu correo", "content_path": "./supabase/templates/confirmation.html" },
        "magic_link":   { "subject": "Tu enlace de acceso", "content_path": "./supabase/templates/magic_link.html" },
        "recovery":     { "subject": "Restablece tu contraseña", "content_path": "./supabase/templates/recovery.html" }
      }
    },
    "sms": { "enabled": false, "enable_confirmations": false },
    "mfa": { "max_enrolled_factors": 10, "totp": { "enroll_enabled": false, "verify_enabled": false } },
    "external": {}
  }
}
JSON
}

# stack_sync_repo_files <workdir>: copia migraciones y plantillas del repo (nunca borra).
stack_sync_repo_files() {
  local workdir="$1"
  mkdir -p "$workdir/supabase/migrations" "$workdir/supabase/templates"
  cp -f "$REPO_ROOT"/supabase/migrations/*.sql "$workdir/supabase/migrations/"
  cp -f "$REPO_ROOT"/supabase/templates/* "$workdir/supabase/templates/" 2>/dev/null || true
  [ -f "$workdir/supabase/seed.sql" ] || printf -- '-- sin seed: datos reales o restaurados\nselect 1;\n' > "$workdir/supabase/seed.sql"
}

# stack_prepare <workdir> <project_id> <base> <site_url> [redirects]
stack_prepare() {
  stack_write_config "$@"
  stack_sync_repo_files "$1"
}

# ── Ciclo de vida ─────────────────────────────────────────────────────────────
stack_db_container() { printf 'supabase_db_%s' "$1"; }
stack_running() { # <project_id>
  docker inspect -f '{{.State.Running}}' "$(stack_db_container "$1")" 2>/dev/null | grep -q true
}
stack_start() { # <workdir>
  supabase start --workdir "$1" >/dev/null
}
stack_stop() { # <workdir>   (conserva los volúmenes: nunca --no-backup aquí)
  supabase stop --workdir "$1" >/dev/null 2>&1 || true
}
stack_migrate_up() { # <workdir>
  supabase migration up --workdir "$1"
}
stack_db_reset() { # <workdir> <project_id> <base>  — solo stacks temporales
  stack_assert_not_personal "supabase db reset" "$1" "$2" "$3"
  supabase db reset --workdir "$1" >/dev/null
}
# stack_destroy <workdir> <project_id> <base>: para + borra volúmenes + borra el workdir temporal.
stack_destroy() {
  stack_assert_not_personal "supabase stop --no-backup" "$1" "$2" "$3"
  stack_assert_temp_dir "$1"
  supabase stop --no-backup --workdir "$1" >/dev/null 2>&1 || true
  rm -rf -- "$1"
}
# stack_env <workdir>: exporta API_URL, ANON_KEY, SERVICE_ROLE_KEY, DB_URL, MAILPIT_URL del stack.
stack_env() {
  local out; out="$(supabase status --workdir "$1" -o env 2>/dev/null)" || return 1
  eval "$(printf '%s\n' "$out" | grep -E '^(API_URL|ANON_KEY|SERVICE_ROLE_KEY|DB_URL|MAILPIT_URL)=')"
  export API_URL ANON_KEY SERVICE_ROLE_KEY DB_URL MAILPIT_URL
}
# stack_new_temp <nombre> <base>: crea un workdir temporal y lo prepara. Imprime la ruta.
stack_new_temp() {
  local name="$1" base="$2" dir
  dir="$(mktemp -d "$TMP_BASE/busyme-$name-XXXXXX")"
  stack_prepare "$dir" "busy-me-$name-$(basename "$dir" | tr '[:upper:]' '[:lower:]' | sed 's/.*-//')" "$base" "http://127.0.0.1:$(stack_port "$base" api)"
  printf '%s' "$dir"
}
stack_project_id_of() { # <workdir> → project_id del config
  sed -nE 's/^ *"project_id": *"([^"]+)".*/\1/p' "$1/supabase/config.jsonc" | head -1
}

# ── SQL dentro del contenedor (no hay psql en WSL) ────────────────────────────
# stack_psql <project_id> <rol> [args de psql…]       (sin stdin: seguro dentro de bucles `read`)
# stack_psql_in <project_id> <rol> [args de psql…]    (stdin → psql: para cargar un dump)
stack_psql() {
  local pid="$1" role="$2"; shift 2
  docker exec "$(stack_db_container "$pid")" psql -U "$role" -d postgres -X -q -v ON_ERROR_STOP=1 "$@" </dev/null
}
stack_psql_in() {
  local pid="$1" role="$2"; shift 2
  docker exec -i "$(stack_db_container "$pid")" psql -U "$role" -d postgres -X -q -v ON_ERROR_STOP=1 "$@"
}
stack_count() { # <project_id> <schema.tabla> [condición where]
  local where="${3:-true}"
  stack_psql "$1" supabase_admin -Atc "select count(*) from $2 where $where"
}
# stack_public_tables <project_id>: tablas de datos en el orden de DATA_TABLES_ORDER + nuevas.
stack_public_tables() {
  local pid="$1" t known
  local all; all="$(stack_psql "$pid" supabase_admin -Atc "select 'public.'||tablename from pg_tables where schemaname='public' order by 1")"
  for t in "${DATA_TABLES_ORDER[@]}"; do printf '%s\n' "$all" | grep -qx "$t" && printf '%s\n' "$t"; done
  while IFS= read -r t; do
    [ -z "$t" ] && continue
    known=0; for k in "${DATA_TABLES_ORDER[@]}"; do [ "$k" = "$t" ] && known=1; done
    [ "$known" = 0 ] && printf '%s\n' "$t"
  done <<< "$all"
  return 0
}

# ── Dump de solo datos ────────────────────────────────────────────────────────
# stack_dump_data <project_id> <archivo_salida>
# Formato: encabezado + por tabla "-- TABLE: schema.tabla" … INSERT (column-inserts) … "-- END TABLE".
# Orden: auth.users, auth.identities, luego public en orden de dependencias.
stack_dump_data() {
  local pid="$1" out="$2" t tables=()
  for t in "${AUTH_TABLES[@]}"; do tables+=("$t"); done
  while IFS= read -r t; do [ -n "$t" ] && tables+=("$t"); done < <(stack_public_tables "$pid")
  {
    printf -- '-- busy-me data dump · project=%s · %s\n' "$pid" "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    printf -- '-- tables: %s\n' "${tables[*]}"
    # Conteos reales de la base (no se cuentan líneas INSERT: una nota multilínea las engañaría).
    for t in "${tables[@]}"; do printf -- '-- COUNT: %s %s\n' "$t" "$(stack_count "$pid" "$t")"; done
    for t in "${tables[@]}"; do
      printf -- '\n-- TABLE: %s\n' "$t"
      docker exec "$(stack_db_container "$pid")" pg_dump -U supabase_admin -d postgres \
        --data-only --column-inserts --no-owner --no-privileges -t "$t" \
        | awk '/^INSERT INTO /{p=1} /^-- PostgreSQL database dump complete/{p=0} p'
      printf -- '-- END TABLE: %s\n' "$t"
    done
  } > "$out.tmp" && mv -f "$out.tmp" "$out"
}
# dump_tables <archivo> → lista de tablas del dump
dump_tables() { sed -nE 's/^-- TABLE: (.+)$/\1/p' "$1"; }
# dump_counts <archivo> → "schema.tabla N" por tabla (de las líneas "-- COUNT:" del encabezado)
dump_counts() { sed -nE 's/^-- COUNT: ([a-z_]+\.[a-z_]+) ([0-9]+)$/\1 \2/p' "$1"; }
dump_owner_uid() { # <archivo> <email> → uuid del usuario con ese correo en auth.users del dump
  grep "^INSERT INTO auth.users " "$1" | grep -F "'$2'" | head -1 \
    | sed -nE "s/^INSERT INTO auth.users \(instance_id, id, [^)]*\) VALUES \('[^']*', '([0-9a-f-]{36})'.*/\1/p"
}

# ── Carga de un dump en un stack LOCAL (superusuario; triggers y FKs apagados) ─
# stack_wipe_data <project_id>: vacía las tablas de datos y los usuarios (modo normal: cascada).
stack_wipe_data() {
  local pid="$1" t list=""
  while IFS= read -r t; do [ -n "$t" ] && list="${list:+$list, }$t"; done < <(stack_public_tables "$pid")
  stack_psql "$pid" supabase_admin -c "truncate table $list cascade; delete from auth.users;"
}
# stack_import_local <project_id> <dump>: una transacción con session_replication_role = replica
# (no se disparan handle_new_user, set_user_id ni las guardas de estado; los ids se conservan).
stack_import_local() {
  local pid="$1" f="$2"
  { printf 'begin;\nset local session_replication_role = replica;\nset local search_path = pg_catalog;\n'; cat "$f"; printf '\ncommit;\n'; } \
    | stack_psql_in "$pid" supabase_admin >/dev/null
}
# stack_compare_counts <project_id> <dump> → imprime tabla; devuelve 1 si alguna difiere.
stack_compare_counts() {
  local pid="$1" f="$2" t n have bad=0
  printf '%-22s %8s %8s\n' tabla dump base
  while read -r t n; do
    have="$(stack_count "$pid" "$t")"
    printf '%-22s %8s %8s %s\n' "$t" "$n" "$have" "$([ "$n" = "$have" ] && echo ok || { echo DIFIERE; bad=1; })"
  done < <(dump_counts "$f")
  return $bad
}

# ── Respaldos ─────────────────────────────────────────────────────────────────
backup_dir() { printf '%s' "${BUSYME_BACKUP_DIR:-$BACKUP_DIR_DEFAULT}"; }
backup_name() { printf 'busyme-%s.sql' "$(TZ=America/Mexico_City date +%Y%m%d-%H%M)"; }
# rotate_backups <dir> <conservar>: borra los más antiguos (orden por nombre = fecha).
rotate_backups() {
  local dir="$1" keep="$2" f
  ls -1 "$dir"/busyme-*.sql 2>/dev/null | sort | head -n -"$keep" | while IFS= read -r f; do rm -f -- "$f"; done
}
latest_backup() { ls -1 "$(backup_dir)"/busyme-*.sql 2>/dev/null | sort | tail -1; }

# ── Transformación para la nube ───────────────────────────────────────────────
# transform_dump_for_cloud <dump> <salida> <uid_viejo> <uid_nuevo>
# Quita las tablas auth.* (la nube tiene su propio Auth), remapea user_id y prepara el perfil.
transform_dump_for_cloud() {
  local in="$1" out="$2" old="$3" new="$4"
  [[ "$old" =~ ^[0-9a-f-]{36}$ && "$new" =~ ^[0-9a-f-]{36}$ ]] || die "transform_dump_for_cloud: uuids inválidos"
  {
    printf -- '-- busy-me cloud import · user %s -> %s\n' "$old" "$new"
    # El perfil del usuario nuevo ya existe (handle_new_user al registrarse): se reemplaza.
    printf "delete from public.profiles where id = '%s';\n" "$new"
    awk '/^-- COUNT: auth\./{next} /^-- TABLE: auth\./{skip=1} /^-- END TABLE: auth\./{skip=0; next} !skip' "$in" | sed "s/$old/$new/g"
  } > "$out"
}

# ── URLs de conexión ──────────────────────────────────────────────────────────
# url_password_decode <texto percent-encoded> → texto plano. Solo decodifica %XX válidos; una
# barra invertida literal se conserva (no se interpreta como escape).
url_password_decode() {
  local esc; esc="$(printf '%s' "$1" | sed -E 's/\\/\\\\/g; s/%([0-9A-Fa-f]{2})/\\x\1/g')"
  printf '%b' "$esc"
}
# url_strip_password <postgresql://user:pass@host/db> → postgresql://user@host/db
url_strip_password() {
  local rest="${1#*://}" scheme="${1%%://*}"
  local userinfo="${rest%%@*}" hostpart="${rest#*@}"
  [ "$userinfo" = "$rest" ] && { printf '%s' "$1"; return; }
  printf '%s://%s@%s' "$scheme" "${userinfo%%:*}" "$hostpart"
}
# pgpass_escape <contraseña> → con ':' y '\' escapados para ~/.pgpass
pgpass_escape() { local p="$1"; p="${p//\\/\\\\}"; p="${p//:/\\:}"; printf '%s' "$p"; }
# is_email <texto> → 0 si tiene forma de correo simple (sin comillas, espacios ni ';')
is_email() { [[ "$1" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; }

# ── Utilidades Windows (WSL) ──────────────────────────────────────────────────
open_url_windows() { # <url>
  [ -x "$WIN_CMD_EXE" ] && "$WIN_CMD_EXE" /c start "" "$1" >/dev/null 2>&1 || true
}
# url_reachable <url> <anon_key> → 0 si el API responde 200 en /rest/v1/ (desde WSL o Windows)
url_reachable() {
  local url="$1" key="$2" code
  code="$(curl -sS -m 6 -o /dev/null -w '%{http_code}' -H "apikey: $key" "$url/rest/v1/" 2>/dev/null || true)"
  [ "$code" = 200 ] && return 0
  if [ -x "$WIN_CURL_EXE" ]; then
    code="$("$WIN_CURL_EXE" -sS -m 6 -o NUL -w '%{http_code}' -H "apikey: $key" "$url/rest/v1/" 2>/dev/null || true)"
    [ "$code" = 200 ] && return 0
  fi
  return 1
}
