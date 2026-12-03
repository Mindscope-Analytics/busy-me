#!/usr/bin/env bash
# test-personal.sh — Pruebas sin Docker de scripts/lib/stack.sh y scripts/personal.sh:
# puertos, guardas anti-reset del stack personal, rotación de respaldos, parseo y transformación
# de dumps (remapeo de user_id para la nube) y config generada. Uso: bash scripts/test-personal.sh
set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
export BUSYME_PERSONAL_DIR="$T/personal" BUSYME_BACKUP_DIR="$T/backups" TMPDIR="$T/tmp"
mkdir -p "$BUSYME_PERSONAL_DIR" "$BUSYME_BACKUP_DIR" "$TMPDIR"
. "$ROOT/scripts/lib/stack.sh"

pass=0; fail=0
ok()   { pass=$((pass+1)); printf '  ok    %s\n' "$1"; }
bad()  { fail=$((fail+1)); printf '  FAIL  %s%s\n' "$1" "${2:+ → $2}"; }
check() { # <descripción> <esperado> <obtenido>
  if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "esperado='$2' obtenido='$3'"; fi
}

echo "Puertos:"
check "api 443 → 44321" 44321 "$(stack_port 443 api)"
check "db 443 → 44322" 44322 "$(stack_port 443 db)"
check "mailpit 443 → 44324" 44324 "$(stack_port 443 mailpit)"
check "shadow 453 → 45320" 45320 "$(stack_port 453 shadow)"
check "personal fuera de los rangos que Windows reserva (49152+)" 1 "$([ "$(stack_port "$PERSONAL_PORT_BASE" db)" -lt 49152 ] && echo 1 || echo 0)"

echo "Guardas del stack personal:"
check "workdir personal" 0 "$(stack_is_personal "$BUSYME_PERSONAL_DIR" x; echo $?)"
check "workdir personal con ruta relativa" 0 "$(cd "$T" && stack_is_personal ./personal x; echo $?)"
check "project_id personal" 0 "$(stack_is_personal /tmp/x busy-me-personal; echo $?)"
check "puerto 44322" 0 "$(stack_is_personal /tmp/x x 44322; echo $?)"
check "base 443" 0 "$(stack_is_personal /tmp/x x 443; echo $?)"
check "stack temporal no es personal" 1 "$(stack_is_personal "$TMPDIR/busyme-verify-1" busy-me-verify-1 45322; echo $?)"
check "assert_not_personal aborta" 1 "$( (stack_assert_not_personal 'db reset' "$BUSYME_PERSONAL_DIR" busy-me-personal 443) >/dev/null 2>&1; echo $?)"
check "assert_not_personal deja pasar temporal" 0 "$( (stack_assert_not_personal 'db reset' "$TMPDIR/busyme-v" busy-me-v 453) >/dev/null 2>&1; echo $?)"
check "stack_db_reset rechaza el personal sin llamar a supabase" 1 "$( (PATH="$T/nopath" stack_db_reset "$BUSYME_PERSONAL_DIR" busy-me-personal 443) >/dev/null 2>&1; echo $?)"
check "stack_destroy rechaza workdir fuera de TMPDIR" 1 "$( (PATH="$T/nopath" stack_destroy "$T/otro" busy-me-x 453) >/dev/null 2>&1; echo $?)"
check "stack_destroy rechaza el personal" 1 "$( (PATH="$T/nopath" stack_destroy "$BUSYME_PERSONAL_DIR" busy-me-personal 443) >/dev/null 2>&1; echo $?)"
check "personal.sh reset → error" 1 "$(bash "$ROOT/scripts/personal.sh" reset >/dev/null 2>&1; echo $?)"
check "personal.sh db reset → error" 1 "$(bash "$ROOT/scripts/personal.sh" db reset >/dev/null 2>&1; echo $?)"
check "personal.sh no invoca 'db reset' ni 'stop --no-backup' como comando" 0 "$(grep -cE '^\s*(supabase|stack_db_reset).*(db reset|--no-backup)' "$ROOT/scripts/personal.sh")"
check "lib solo usa --no-backup dentro de stack_destroy (con guarda)" 1 "$(grep -c -- '--no-backup --workdir' "$ROOT/scripts/lib/stack.sh")"

echo "Rotación de respaldos:"
for i in $(seq 1 35); do printf 'x' > "$BUSYME_BACKUP_DIR/busyme-20260101-$(printf %04d "$i").sql"; done
printf 'x' > "$BUSYME_BACKUP_DIR/otro-archivo.sql"
rotate_backups "$BUSYME_BACKUP_DIR" 30
check "quedan 30" 30 "$(ls "$BUSYME_BACKUP_DIR"/busyme-*.sql | wc -l)"
check "se conserva el más nuevo" 1 "$([ -f "$BUSYME_BACKUP_DIR/busyme-20260101-0035.sql" ] && echo 1 || echo 0)"
check "se borra el más viejo" 0 "$([ -f "$BUSYME_BACKUP_DIR/busyme-20260101-0001.sql" ] && echo 1 || echo 0)"
check "no toca otros archivos" 1 "$([ -f "$BUSYME_BACKUP_DIR/otro-archivo.sql" ] && echo 1 || echo 0)"
check "latest_backup" "busyme-20260101-0035.sql" "$(basename "$(latest_backup)")"
check "backup_name con formato" 1 "$(backup_name | grep -cE '^busyme-[0-9]{8}-[0-9]{4}\.sql$')"

echo "Dumps:"
OLD=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa; NEW=bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb
cat > "$T/dump.sql" <<SQL
-- busy-me data dump · project=busy-me-personal · 2026-12-02T00:00:00Z
-- tables: auth.users auth.identities public.profiles public.areas public.tasks
-- COUNT: auth.users 1
-- COUNT: auth.identities 1
-- COUNT: public.profiles 1
-- COUNT: public.areas 2
-- COUNT: public.tasks 1

-- TABLE: auth.users
INSERT INTO auth.users (instance_id, id, aud, role, email, created_at) VALUES ('00000000-0000-0000-0000-000000000000', '$OLD', 'authenticated', 'authenticated', 'owner@example.com', '2026-01-01');
-- END TABLE: auth.users

-- TABLE: auth.identities
INSERT INTO auth.identities (provider_id, user_id, identity_data) VALUES ('$OLD', '$OLD', '{"sub": "$OLD"}');
-- END TABLE: auth.identities

-- TABLE: public.profiles
INSERT INTO public.profiles (id, full_name) VALUES ('$OLD', 'Dueño');
-- END TABLE: public.profiles

-- TABLE: public.areas
INSERT INTO public.areas (id, user_id, name) VALUES ('a0000000-0000-0000-0000-000000000001', '$OLD', 'Área A');
INSERT INTO public.areas (id, user_id, name) VALUES ('a0000000-0000-0000-0000-000000000002', '$OLD', 'Área B');
-- END TABLE: public.areas

-- TABLE: public.tasks
INSERT INTO public.tasks (id, user_id, area_id, title, notes) VALUES ('a0000000-0000-0000-0000-000000000101', '$OLD', 'a0000000-0000-0000-0000-000000000001', 'T1', 'nota con
INSERT INTO public.tasks falso en una nota
y otra línea');
-- END TABLE: public.tasks
SQL
check "dump_tables" "auth.users auth.identities public.profiles public.areas public.tasks" "$(dump_tables "$T/dump.sql" | tr '\n' ' ' | sed 's/ $//')"
check "dump_counts areas" "public.areas 2" "$(dump_counts "$T/dump.sql" | grep '^public.areas ')"
check "dump_counts tasks (una nota multilínea no cuenta doble)" "public.tasks 1" "$(dump_counts "$T/dump.sql" | grep '^public.tasks ')"
check "dump_owner_uid" "$OLD" "$(dump_owner_uid "$T/dump.sql" owner@example.com)"
check "dump_owner_uid correo ausente → vacío" "" "$(dump_owner_uid "$T/dump.sql" nadie@example.com)"
transform_dump_for_cloud "$T/dump.sql" "$T/cloud.sql" "$OLD" "$NEW"
check "cloud: sin filas ni conteos de auth.*" 0 "$(grep -cE '^(INSERT INTO|-- COUNT:) auth\.' "$T/cloud.sql")"
check "cloud: sin uuid viejo (fuera de comentarios)" 0 "$(grep -v '^--' "$T/cloud.sql" | grep -c "$OLD")"
check "cloud: user_id remapeado en areas" 2 "$(grep -c "^INSERT INTO public.areas .*'$NEW'" "$T/cloud.sql")"
check "cloud: perfil se reemplaza" 1 "$(grep -c "^delete from public.profiles where id = '$NEW';" "$T/cloud.sql")"
check "cloud: conteos de public se conservan" "public.profiles 1 public.areas 2 public.tasks 1" "$(dump_counts "$T/cloud.sql" | tr '\n' ' ' | sed 's/ $//')"
check "transform rechaza uuid inválido" 1 "$( (transform_dump_for_cloud "$T/dump.sql" "$T/x.sql" "$OLD" "no-es-uuid") >/dev/null 2>&1; echo $?)"

echo "URLs de conexión:"
check "decode %40 y %3A" 'p@ss:w' "$(url_password_decode 'p%40ss%3Aw')"
check "decode conserva % literal y barra invertida" '100%\n' "$(url_password_decode '100%\n')"
check "decode %25 → %" 'a%b' "$(url_password_decode 'a%25b')"
check "strip password" 'postgresql://postgres@db.ref.supabase.co:5432/postgres?sslmode=require' "$(url_strip_password 'postgresql://postgres:s3cr%40t@db.ref.supabase.co:5432/postgres?sslmode=require')"
check "strip sin credenciales no cambia" 'postgresql://host/db' "$(url_strip_password 'postgresql://host/db')"
check "pgpass_escape (: → \\: y \\ → \\\\)" 'a\:b\\\\c' "$(pgpass_escape 'a:b\\c')"
check "is_email acepta" 0 "$(is_email 'owner.name+tag@example.com'; echo $?)"
check "is_email rechaza comilla" 1 "$(is_email "o'x@example.com"; echo $?)"
check "is_email rechaza espacio" 1 "$(is_email 'o x@example.com'; echo $?)"

echo "Config generada:"
stack_write_config "$T/wd" busy-me-personal 443 http://localhost:8090 "http://127.0.0.1:8090,https://pc.tailnet.ts.net"
strip() { sed -E 's#^\s*//.*$##' "$1" | sed -E 's#([,{[ ])//.*$#\1#'; }
check "JSON válido (sin comentarios)" ok "$(strip "$T/wd/supabase/config.jsonc" | jq -e . >/dev/null 2>&1 && echo ok || echo invalido)"
check "project_id" busy-me-personal "$(strip "$T/wd/supabase/config.jsonc" | jq -r .project_id)"
check "api.port" 44321 "$(strip "$T/wd/supabase/config.jsonc" | jq -r .api.port)"
check "db.port" 44322 "$(strip "$T/wd/supabase/config.jsonc" | jq -r .db.port)"
check "mailpit" 44324 "$(strip "$T/wd/supabase/config.jsonc" | jq -r .local_smtp.port)"
check "seed deshabilitado" false "$(strip "$T/wd/supabase/config.jsonc" | jq -r .db.seed.enabled)"
check "studio deshabilitado" false "$(strip "$T/wd/supabase/config.jsonc" | jq -r .studio.enabled)"
check "storage, analytics, edge_runtime, pooler deshabilitados" "false false false false" "$(strip "$T/wd/supabase/config.jsonc" | jq -r '[.storage.enabled, .analytics.enabled, .edge_runtime.enabled, .db.pooler.enabled] | join(" ")')"
check "realtime habilitado (el tablero lo usa)" true "$(strip "$T/wd/supabase/config.jsonc" | jq -r .realtime.enabled)"
check "redirects incluyen la URL del tailnet" 1 "$(strip "$T/wd/supabase/config.jsonc" | jq -r '.auth.additional_redirect_urls | index("https://pc.tailnet.ts.net") != null' | grep -c true)"
check "rate_limit presente (regla 6)" 30 "$(strip "$T/wd/supabase/config.jsonc" | jq -r .auth.rate_limit.email_sent)"
check "auto_expose_new_tables false" false "$(strip "$T/wd/supabase/config.jsonc" | jq -r .api.auto_expose_new_tables)"
check "jwt_expiry 1 día" 86400 "$(strip "$T/wd/supabase/config.jsonc" | jq -r .auth.jwt_expiry)"

echo "Node / pnpm (P-016):"
check "ensure_node no hace nada si pnpm ya está en el PATH" 0 "$( (ensure_node) >/dev/null 2>&1; echo $?)"
mkdir -p "$T/nvm" "$T/nvmbin" "$T/nopath"
printf '#!/bin/sh\necho 12.0.0\n' > "$T/nvmbin/pnpm"; chmod +x "$T/nvmbin/pnpm"
printf 'export PATH="%s:$PATH"\n' "$T/nvmbin" > "$T/nvm/nvm.sh"
# En un proceso NUEVO y con entorno vacío: un subshell hereda la tabla hash de bash, así que un
# `pnpm` ya ejecutado (p. ej. /usr/bin/pnpm en CI) seguiría resolviéndose aunque PATH no lo tenga.
fresh_ensure_node() { # <PATH> <NVM_DIR> [opciones de set, p. ej. -u] → "exit pnpm_version"
  env -i PATH="$1" NVM_DIR="$2" HOME="$T/no-home" /bin/bash -c '
    set ${3:-+u}; . "$1/scripts/lib/stack.sh"
    # die hace exit: se prueba primero en subshell; si pasa, se repite aquí para que el PATH de nvm quede cargado.
    if (ensure_node) >/dev/null 2>&1; then ensure_node >/dev/null 2>&1; printf "0 %s" "$(pnpm -v 2>/dev/null)"; else printf "1 none"; fi' _ "$ROOT" "$2" "${3:-}"
}
check "sin pnpm en PATH carga nvm desde NVM_DIR y lo encuentra" "0 12.0.0" "$(fresh_ensure_node "$T/nopath" "$T/nvm")"
check "sin pnpm ni nvm aborta con mensaje" "1 none" "$(fresh_ensure_node "$T/nopath" "$T/no-nvm")"
check "ensure_node tolera set -u al cargar nvm.sh" "0 12.0.0" "$(fresh_ensure_node "$T/nopath" "$T/nvm" -u)"

echo "Servidor web solo en loopback (P-016):"
check "solo 127.0.0.1 → ok" 0 "$(loopback_only_listeners "127.0.0.1:8090"; echo $?)"
check "[::1] (loopback IPv6) → ok" 0 "$(loopback_only_listeners "[::1]:8090"; echo $?)"
check "0.0.0.0 → rechazado" 1 "$(loopback_only_listeners "0.0.0.0:8090"; echo $?)"
check "* (todas las interfaces) → rechazado" 1 "$(loopback_only_listeners "*:8090"; echo $?)"
check "[::] → rechazado" 1 "$(loopback_only_listeners "[::]:8090"; echo $?)"
check "loopback + LAN → rechazado" 1 "$(loopback_only_listeners "$(printf '127.0.0.1:8090\n192.168.0.10:8090')"; echo $?)"
check "nadie escucha → rechazado" 1 "$(loopback_only_listeners ""; echo $?)"
check "personal.sh liga serve a tcp://127.0.0.1" 1 "$(grep -c 'serve dist-personal -l "tcp://127.0.0.1:\$WEB_PORT"' "$ROOT/scripts/personal.sh")"
check "personal.sh verifica el bind con ss antes de abrir el navegador" 1 "$(grep -c 'loopback_only_listeners "\$listeners"' "$ROOT/scripts/personal.sh")"

echo "Windows:"
check "Busy Me.cmd ejecuta personal.sh app en WSL (sin depender de .bashrc)" 1 "$(grep -c 'wsl -e bash -lc "cd ~/Claude/projects/busy-me && BUSYME_OPEN_BROWSER=1 bash scripts/personal.sh app"' "$ROOT/scripts/windows/Busy Me.cmd")"
check "Busy Me.cmd con finales CRLF" 1 "$(grep -c $'^title Busy Me\r$' "$ROOT/scripts/windows/Busy Me.cmd")"

echo; echo "pass=$pass fail=$fail"
[ "$fail" -eq 0 ]
