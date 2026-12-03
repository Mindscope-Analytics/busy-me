# ADR-0010: Stack personal de Supabase separado del de desarrollo (uso real sin nube)

- Estado: Aceptado
- Fecha: 2026-12-02
- Decisores: dueño del proyecto (P-015), Claude Code

## Contexto

No hay cupo para un proyecto gratuito de Supabase hasta enero y la Fase 1b (nube) se pospone,
pero el dueño empieza a capturar datos reales ya. El único Supabase local era el stack de
desarrollo de la raíz del repo (puertos 5432x), que los tests pgTAP, el e2e y `supabase db reset`
borran sin preguntar. Los datos reales no pueden vivir ahí. Además, en enero esos datos deben
poder moverse a la nube, donde los `uuid` de `auth.users` cambian.

## Opciones consideradas

1. **Un solo stack con "cuidado"**: seguir en 5432x y no correr reset. Pros: nada que montar.
   Contras: un `pnpm db:test` o el e2e destruyen meses de datos; no hay guarda técnica.
2. **Segundo stack local fuera del repo** (workdir `~/.busyme-personal`, `project_id`
   `busy-me-personal`, puertos propios, Studio/Storage/Edge/Analytics apagados), con un script
   de ciclo de vida (`up` aplica migraciones con `migration up`, nunca reset), respaldos
   automáticos de solo datos y guardas en el hook `guard-bash` y en la biblioteca. Pros: aislamiento
   real, mismo esquema que el repo, migración a la nube es un dump + remapeo. Contras: dos stacks
   en Docker (~1.5 GB RAM extra), un workdir más que mantener.
3. **SQLite / modo offline en la app**: reescribir la capa de datos. Contras: duplica el modelo
   (RLS, RPC, vistas) y se desecha en enero.

## Decisión

Opción 2. Puertos **4432x** (no 5532x como sugería el prompt): Windows reserva para Hyper-V el
rango TCP 55284–55383 y, con WSL en modo *mirrored*, las conexiones a 5532x se pierden
(`netsh int ipv4 show excludedportrange protocol=tcp`). Cualquier puerto en la zona
49152–65535 puede caer en un rango reservado tras un reinicio; 4432x queda fuera. Los stacks
temporales (verificación de respaldos, simulación de nube) usan 4532x y 4632x.

Respaldo y restauración usan `pg_dump --data-only --column-inserts` dentro del contenedor
(no hay `psql` en WSL) e importan como `supabase_admin` con `session_replication_role =
replica` (local). La migración a la nube importa como `postgres` dentro de una transacción con
`set_config('busy_me.via_rpc', '1', true)`: así pasan las guardas de ADR-0006 sin superusuario
y `set_user_id` conserva el `user_id` remapeado (usa `coalesce(auth.uid(), new.user_id)`).

Acceso desde el celular solo dentro del tailnet con `tailscale serve` (nunca `funnel`), con una
sola build web apuntando a la URL https del tailnet cuando responde y a `127.0.0.1:44321` si no.

## Consecuencias

- Positivas: los datos reales sobreviven a cualquier test; respaldo en cada arranque (30
  copias, fuera del repo); la nube en enero es un comando ya probado contra una simulación.
- Negativas: dos stacks en Docker; la web personal se exporta (Metro, 1-2 min) cuando cambia el
  código o la URL; el export vive en `dist-personal/` (ignorado por git).
- Reversa: `bash scripts/personal.sh backup`, `supabase stop --workdir ~/.busyme-personal` y
  borrar el workdir. Los respaldos permiten rehacerlo en otra máquina con `restore --apply`.

## Verificación

- `pnpm test:personal` (sin Docker): puertos, guardas, rotación, parseo y remapeo de dumps.
- `bash scripts/test-guard.sh`: `supabase db reset` / `stop --no-backup` / `docker rm` sobre
  rutas, ids o puertos del stack personal → bloqueado; lectura de `busyme-*.sql` → bloqueado.
- `bash scripts/test-migrate-to-cloud.sh` (Docker): migración completa contra una nube simulada.
- `bash scripts/personal.sh restore <respaldo>`: restaura en un stack temporal y compara conteos.
