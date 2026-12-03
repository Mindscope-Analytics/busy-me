#!/usr/bin/env bash
# migrate-to-cloud.sh — Lleva los datos del stack personal (local) a un proyecto Supabase en la nube.
# NO lo ejecutes hasta tener el proyecto cloud con las migraciones aplicadas (`supabase db push`).
#
# Uso: OWNER_EMAIL=... CLOUD_DB_URL=... [CLOUD_API_URL=... CLOUD_SERVICE_ROLE_KEY=...] \
#      bash scripts/migrate-to-cloud.sh [--dump <archivo.sql>] [--yes]
#
#   OWNER_EMAIL             correo del dueño (el mismo con el que entras en local y en la nube).
#   CLOUD_DB_URL            postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres
#   CLOUD_API_URL           https://<ref>.supabase.co (opcional; con la service_role crea al usuario si no existe).
#   CLOUD_SERVICE_ROLE_KEY  solo para crear al usuario; nunca va a la app ni al repo.
#   PSQL_CONTAINER          contenedor Postgres local donde correr psql (por defecto el del stack personal).
#   --dump <archivo>        usa ese respaldo en vez de hacer uno nuevo del stack personal.
#   --yes                   no pide confirmación antes de importar.
#
# Pasos: 1) dump de solo datos  2) uuid del dueño en local  3) migraciones en la nube = las del repo
#        4) usuario en la nube (lo busca por correo; lo crea con la Admin API si hay service_role)
#        5) la nube no tiene datos de ese usuario  6) remapea user_id, importa en una transacción
#        (via_rpc para pasar las guardas; postgres es owner, no hace falta superusuario)  7) compara conteos.
set -euo pipefail
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/stack.sh"

DUMP=""; YES=0
while [ $# -gt 0 ]; do
  case "$1" in
    --dump) DUMP="${2:-}"; shift 2 ;;
    --yes) YES=1; shift ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) die "Argumento desconocido: $1" ;;
  esac
done
: "${OWNER_EMAIL:?Falta OWNER_EMAIL}"
: "${CLOUD_DB_URL:?Falta CLOUD_DB_URL}"
case "$CLOUD_DB_URL" in
  *127.0.0.1:4432*|*localhost:4432*) die "CLOUD_DB_URL apunta al stack personal, no a la nube." ;;
esac

# psql corre dentro de un contenedor Postgres local (no hay psql en WSL).
PSQL_CONTAINER="${PSQL_CONTAINER:-$(stack_db_container "$PERSONAL_PROJECT_ID")}"
docker inspect -f '{{.State.Running}}' "$PSQL_CONTAINER" 2>/dev/null | grep -q true \
  || PSQL_CONTAINER="$(docker ps --format '{{.Names}}' | grep '^supabase_db_' | head -1)"
[ -n "$PSQL_CONTAINER" ] || die "No hay ningún contenedor supabase_db_* arriba para correr psql (bash scripts/personal.sh up)."
# La contraseña NO viaja en argv ni se imprime: se separa de la URL y se entrega a psql por un
# archivo .pgpass dentro del contenedor (escrito por stdin, borrado al salir).
rest="${CLOUD_DB_URL#*://}"; userinfo="${rest%%@*}"; hostpart="${rest#*@}"
[ "$userinfo" != "$rest" ] || die "CLOUD_DB_URL debe incluir usuario y contraseña: postgresql://usuario:contraseña@host:puerto/base"
CLOUD_DB_USER="${userinfo%%:*}"; pw="${userinfo#*:}"; [ "$pw" = "$userinfo" ] && pw=""
pw="$(printf '%b' "${pw//%/\\x}")"                 # percent-decoding
pw="${pw//\\/\\\\}"; pw="${pw//:/\\:}"            # escapes de .pgpass
CLOUD_DB_SAFE_URL="postgresql://${CLOUD_DB_USER}@${hostpart}"
PGPASS_IN_CONTAINER="/tmp/busyme-migrate-$$.pgpass"
printf '*:*:*:%s:%s\n' "$CLOUD_DB_USER" "$pw" \
  | docker exec -i "$PSQL_CONTAINER" sh -c "umask 077; cat > '$PGPASS_IN_CONTAINER'"
unset pw userinfo rest
cleanup_pgpass() { docker exec "$PSQL_CONTAINER" rm -f "$PGPASS_IN_CONTAINER" >/dev/null 2>&1 || true; }
trap cleanup_pgpass EXIT
cloud_psql() { docker exec -i -e PGPASSFILE="$PGPASS_IN_CONTAINER" "$PSQL_CONTAINER" psql "$CLOUD_DB_SAFE_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }
cloud_scalar() { cloud_psql -Atc "$1" </dev/null; }

# 1. Dump
if [ -z "$DUMP" ]; then
  stack_running "$PERSONAL_PROJECT_ID" || die "El stack personal no está arriba (bash scripts/personal.sh up) y no diste --dump."
  DUMP="$(backup_dir)/$(backup_name)"; mkdir -p "$(backup_dir)"
  stack_dump_data "$PERSONAL_PROJECT_ID" "$DUMP"
  log "Respaldo nuevo: $DUMP"
fi
[ -f "$DUMP" ] || die "No existe $DUMP"

# 2. uuid local del dueño
OLD_UID="$(dump_owner_uid "$DUMP" "$OWNER_EMAIL")"
[ -n "$OLD_UID" ] || die "No encontré a $OWNER_EMAIL en auth.users del dump."
log "Usuario local: $OLD_UID"

# 3. Migraciones
REPO_MIGS="$(ls "$REPO_ROOT"/supabase/migrations/*.sql | wc -l)"
CLOUD_MIGS="$(cloud_scalar 'select count(*) from supabase_migrations.schema_migrations' 2>/dev/null || echo 0)"
[ "$REPO_MIGS" = "$CLOUD_MIGS" ] || die "La nube tiene $CLOUD_MIGS migraciones y el repo $REPO_MIGS. Ejecuta 'supabase db push' (enlazado al proyecto) y vuelve."
log "Migraciones en la nube: $CLOUD_MIGS (igual que el repo)."

# 4. Usuario en la nube
NEW_UID="$(cloud_scalar "select id from auth.users where lower(email) = lower('$OWNER_EMAIL') limit 1")"
if [ -z "$NEW_UID" ]; then
  if [ -n "${CLOUD_API_URL:-}" ] && [ -n "${CLOUD_SERVICE_ROLE_KEY:-}" ]; then
    log "El usuario no existe en la nube; creándolo con la Admin API…"
    code="$(curl -sS -m 20 -o /dev/null -w '%{http_code}' -X POST "$CLOUD_API_URL/auth/v1/admin/users" \
      -H "apikey: $CLOUD_SERVICE_ROLE_KEY" -H "Authorization: Bearer $CLOUD_SERVICE_ROLE_KEY" -H 'Content-Type: application/json' \
      --data "$(jq -cn --arg e "$OWNER_EMAIL" '{email:$e, email_confirm:true}')")"
    [ "$code" = 200 ] || [ "$code" = 201 ] || die "La Admin API respondió $code al crear el usuario."
    NEW_UID="$(cloud_scalar "select id from auth.users where lower(email) = lower('$OWNER_EMAIL') limit 1")"
  else
    die "El usuario $OWNER_EMAIL no existe en la nube. Entra una vez con la app apuntando a la nube (OTP) o define CLOUD_API_URL y CLOUD_SERVICE_ROLE_KEY para crearlo."
  fi
fi
[ -n "$NEW_UID" ] || die "No pude obtener el uuid del usuario en la nube."
log "Usuario en la nube: $NEW_UID"

# 5. La nube no debe tener datos de ese usuario
owner_where() { case "$1" in public.profiles) printf "id = '%s'" "$NEW_UID" ;; *) printf "user_id = '%s'" "$NEW_UID" ;; esac; }
while read -r t n; do
  case "$t" in auth.*) continue ;; public.profiles) continue ;; esac
  have="$(cloud_scalar "select count(*) from $t where $(owner_where "$t")")"
  [ "$have" = 0 ] || die "La nube ya tiene $have fila(s) en $t para ese usuario. Vacíalas antes de importar (o restaura en un proyecto limpio)."
done < <(dump_counts "$DUMP")

# 6. Transformar e importar
WORK="$(mktemp -d "$TMP_BASE/busyme-migrate-XXXXXX")"; trap 'rm -rf -- "$WORK"; cleanup_pgpass' EXIT
transform_dump_for_cloud "$DUMP" "$WORK/cloud.sql" "$OLD_UID" "$NEW_UID"
log "Filas a importar:"; dump_counts "$DUMP" | grep -v '^auth\.' | sed 's/^/   /'
if [ "$YES" != 1 ]; then
  printf '¿Importar en %s? (escribe SI) ' "${CLOUD_DB_SAFE_URL%%\?*}" >&2; read -r ans; [ "$ans" = SI ] || die "Cancelado."
fi
{ printf "begin;\nselect set_config('busy_me.via_rpc', '1', true);\nset local search_path = pg_catalog;\n"; cat "$WORK/cloud.sql"; printf '\ncommit;\n'; } \
  | cloud_psql >/dev/null
log "Importado."

# 7. Conteos
bad=0
printf '%-22s %8s %8s\n' tabla dump nube
while read -r t n; do
  case "$t" in auth.*) continue ;; esac
  have="$(cloud_scalar "select count(*) from $t where $(owner_where "$t")")"
  printf '%-22s %8s %8s %s\n' "$t" "$n" "$have" "$([ "$n" = "$have" ] && echo ok || { echo DIFIERE; bad=1; })"
done < <(dump_counts "$DUMP")
[ "$bad" = 0 ] && log "Migración verificada: los conteos coinciden." || die "Hay conteos distintos. Revisa antes de usar la nube."
