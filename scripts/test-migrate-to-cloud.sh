#!/usr/bin/env bash
# test-migrate-to-cloud.sh — Prueba migrate-to-cloud.sh contra un stack LOCAL temporal que simula
# la nube (requiere Docker; ~2 min). Datos ficticios. No toca el stack personal ni el de desarrollo.
#   1. Arranca un stack temporal (puertos 4632x) con las migraciones del repo.
#   2. Crea al usuario A con datos (áreas, tareas en varios estados, tramos) y hace el dump.
#   3. Vacía el stack: ahora hace de "nube" limpia.
#   4. Corre migrate-to-cloud.sh (crea al usuario B por la Admin API, remapea A→B, importa).
#   5. Afirma: conteos iguales, todas las filas son de B, ninguna de A, estados conservados.
set -euo pipefail
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/stack.sh"
ensure_docker
BASE=463
TMP="$(stack_new_temp cloudsim "$BASE")"; PID="$(stack_project_id_of "$TMP")"
WORK="$(mktemp -d "$TMP_BASE/busyme-migtest-XXXXXX")"
cleanup() { stack_destroy "$TMP" "$PID" "$BASE" 2>/dev/null || true; rm -rf -- "$WORK"; }
trap cleanup EXIT
log "Arrancando stack de simulación ($PID)…"
stack_start "$TMP"
stack_env "$TMP"

EMAIL="owner@example.com"
A="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
stack_psql_in "$PID" postgres <<SQL
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', '$A', 'authenticated', 'authenticated', '$EMAIL', now(), now());
begin;
select set_config('busy_me.via_rpc', '1', true);
insert into public.areas (id, user_id, name, color) values
  ('a0000000-0000-0000-0000-000000000001', '$A', 'Área A', '#6366f1'),
  ('a0000000-0000-0000-0000-000000000002', '$A', 'Área B', '#22c55e');
insert into public.requesters (id, user_id, area_id, name) values ('a0000000-0000-0000-0000-000000000011', '$A', 'a0000000-0000-0000-0000-000000000001', 'Solicitante 1');
insert into public.work_types (id, user_id, area_id, name) values ('a0000000-0000-0000-0000-000000000021', '$A', 'a0000000-0000-0000-0000-000000000001', 'Tipo 1');
insert into public.projects (id, user_id, area_id, name) values ('a0000000-0000-0000-0000-000000000031', '$A', 'a0000000-0000-0000-0000-000000000002', 'Proyecto 1');
insert into public.tasks (id, user_id, area_id, requester_id, work_type_id, title, notes, status, started_at, completed_at, due_date) values
  ('a0000000-0000-0000-0000-000000000101', '$A', 'a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000021', 'Tarea pendiente', E'nota con\nsalto de línea y ''comillas''', 'backlog', null, null, current_date + 2),
  ('a0000000-0000-0000-0000-000000000102', '$A', 'a0000000-0000-0000-0000-000000000001', null, null, 'Tarea activa', null, 'started', now() - interval '2 hours', null, null),
  ('a0000000-0000-0000-0000-000000000103', '$A', 'a0000000-0000-0000-0000-000000000002', null, null, 'Tarea hecha', null, 'done', now() - interval '2 days', now() - interval '1 day', null);
insert into public.time_entries (id, user_id, task_id, started_at, ended_at, note) values
  ('a0000000-0000-0000-0000-000000000201', '$A', 'a0000000-0000-0000-0000-000000000102', now() - interval '2 hours', now() - interval '1 hour', null),
  ('a0000000-0000-0000-0000-000000000202', '$A', 'a0000000-0000-0000-0000-000000000102', now() - interval '30 minutes', null, 'abierto'),
  ('a0000000-0000-0000-0000-000000000203', '$A', 'a0000000-0000-0000-0000-000000000103', now() - interval '2 days', now() - interval '47 hours', 'cerrado');
commit;
SQL
[ "$(stack_count "$PID" public.profiles)" = 1 ] || die "handle_new_user no creó el perfil de A"
stack_dump_data "$PID" "$WORK/source.sql"
log "Dump de origen:"; dump_counts "$WORK/source.sql" | sed 's/^/   /'
[ "$(dump_owner_uid "$WORK/source.sql" "$EMAIL")" = "$A" ] || die "dump_owner_uid no encontró a A"

log "Vaciando el stack: ahora simula la nube limpia…"
stack_wipe_data "$PID"
[ "$(stack_count "$PID" auth.users)" = 0 ] || die "wipe no borró usuarios"

log "Ejecutando migrate-to-cloud.sh contra la simulación…"
OWNER_EMAIL="$EMAIL" \
CLOUD_DB_URL="postgresql://postgres:postgres@host.docker.internal:$(stack_port "$BASE" db)/postgres" \
CLOUD_API_URL="$API_URL" CLOUD_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY" PSQL_CONTAINER="$(stack_db_container "$PID")" \
  bash "$REPO_ROOT/scripts/migrate-to-cloud.sh" --dump "$WORK/source.sql" --yes

B="$(stack_psql "$PID" supabase_admin -Atc "select id from auth.users where email = '$EMAIL'")"
[ -n "$B" ] && [ "$B" != "$A" ] || die "El usuario B no se creó o repite el uuid de A"
fail=0
for t in areas requesters work_types projects tasks time_entries; do
  na="$(stack_count "$PID" "public.$t" "user_id = '$A'")"; nb="$(stack_count "$PID" "public.$t" "user_id = '$B'")"
  src="$(dump_counts "$WORK/source.sql" | awk -v t="public.$t" '$1==t {print $2}')"
  [ "$na" = 0 ] && [ "$nb" = "$src" ] || { echo "FAIL public.$t: A=$na B=$nb dump=$src"; fail=1; }
done
[ "$(stack_count "$PID" public.profiles "id = '$B'")" = 1 ] || { echo "FAIL profiles de B"; fail=1; }
[ "$(stack_count "$PID" public.tasks "status = 'done'")" = 1 ] && [ "$(stack_count "$PID" public.tasks "status = 'started'")" = 1 ] || { echo "FAIL estados"; fail=1; }
[ "$(stack_count "$PID" public.time_entries "ended_at is null")" = 1 ] || { echo "FAIL tramo abierto"; fail=1; }
[ "$(stack_psql "$PID" supabase_admin -Atc "select notes from public.tasks where title = 'Tarea pendiente'")" = "$(printf "nota con\nsalto de línea y 'comillas'")" ] || { echo "FAIL nota multilínea"; fail=1; }
[ "$fail" = 0 ] && log "test-migrate-to-cloud: OK" || die "test-migrate-to-cloud: FALLÓ"
