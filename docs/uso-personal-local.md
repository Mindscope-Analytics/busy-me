# Uso personal en local (sin nube) y acceso desde el celular por Tailscale

Guía para usar Busy Me con **datos reales en tu PC** mientras no hay proyecto en la nube. El
porqué está en `docs/adr/0010-stack-personal-local-separado.md`.

## Dos stacks, uno es tuyo

| | Desarrollo (repo) | Personal (datos reales) |
|---|---|---|
| Dónde | raíz del repo (`supabase/`) | `~/.busyme-personal/` (fuera del repo) |
| `project_id` | `busy_me` | `busy-me-personal` |
| API / DB / Mailpit | 54321 / 54322 / 54324 | **44321 / 44322 / 44324** |
| Servicios | todos (Studio incluido) | API, Auth, Realtime, Mailpit. Sin Studio, Storage, Edge, Analytics ni pooler |
| Seed | sí | no |
| Quién lo toca | tests, e2e, `supabase db reset` | solo `scripts/personal.sh` |

Los puertos 4432x están fuera del rango 49152–65535 que Windows reserva por tramos para
Hyper-V (con WSL *mirrored*, un puerto reservado "no responde" aunque Docker lo publique).

## Arrancar (doble clic)

`scripts/windows/Busy Me.cmd` → cópialo a `C:\Claude\BusyMe\` (ya hecho en la instalación
inicial) o al Escritorio. Ejecuta en WSL `bash scripts/personal.sh app` (= `pnpm personal`; el
script carga nvm por su cuenta porque `wsl -e bash -lc` no lee `.bashrc` en shells no
interactivos y `pnpm` no estaría en el PATH), que hace, en orden:

1. Comprueba Docker; si Docker Desktop está en reposo lo reinicia (`docker.exe desktop restart`).
2. Regenera `~/.busyme-personal/supabase/config.jsonc` y copia las migraciones del repo.
3. Arranca el stack personal si no está arriba (los datos viven en el volumen
   `supabase_db_busy-me-personal` y sobreviven a `down`, reinicios y actualizaciones).
4. **Respaldo** de solo datos (ver abajo).
5. `supabase migration up`: aplica las migraciones nuevas **sin reset**.
6. Exporta la web (`expo export -p web --clear`) a `dist-personal/` apuntando al API del stack
   personal; omite el export si el commit, el árbol de trabajo y la URL no cambiaron.
7. Sirve `dist-personal/` en **http://localhost:8090** ligado **solo a 127.0.0.1** (SPA) y lo
   verifica con `ss` antes de abrir el navegador: si el puerto apareciera en `0.0.0.0`/`*`, el
   script se detiene. La línea `Network: http://192.168.x.x:8090` que imprime `serve` es
   informativa (la calcula de las interfaces de la PC, no del bind): desde otra máquina de la
   LAN la conexión se rechaza. Comprobación manual: `ss -ltnp | grep 8090` → `127.0.0.1:8090`.
8. Abre el navegador en la **URL principal**: la del tailnet
   (`https://<tu-pc>.<tu-tailnet>.ts.net`) cuando la build apunta a él, también en la PC, para
   que la sesión sea la misma en PC y celular; si Tailscale no responde, http://localhost:8090.

La ventana negra es el servidor: ciérrala para parar la web; el stack sigue arriba hasta
`pnpm personal:down` o hasta que Docker se detenga.

Otros comandos: `pnpm personal:status`, `pnpm personal:backup`, `pnpm personal:down`,
`bash scripts/personal.sh restore <archivo.sql> [--apply]`.

## Entrar (OTP) y sesión

Login por correo + código de 6 dígitos. El correo **no sale a internet**: llega a Mailpit del
stack personal, http://127.0.0.1:44324. Es usuario único: usa siempre el mismo correo.

La sesión queda guardada en el navegador (localStorage): access token de 1 día que se renueva
solo, refresh token sin caducidad (no hay `timebox` ni `inactivity_timeout`). Solo vuelve a pedir
código si borras los datos del sitio o entras desde otro navegador o dispositivo (el celular
pide código la primera vez; léelo en Mailpit en la PC).

## Respaldos (datos reales)

- `personal.sh backup` (y cada `up`) hace `pg_dump --data-only --column-inserts` de
  `auth.users`, `auth.identities` y todas las tablas de `public` a
  `/mnt/c/Claude/BusyMe/backups/busyme-AAAAMMDD-HHMM.sql` (= `C:\Claude\BusyMe\backups\`).
  El encabezado trae `-- COUNT: tabla N` con los conteos reales. Se conservan los últimos 30.
- `personal.sh restore <archivo>` arranca un stack **temporal** (puertos 4532x), carga el
  respaldo, compara conteos tabla por tabla y lo destruye. Con `--apply`, además hace un
  respaldo nuevo del stack personal y **reemplaza todos sus datos** con el archivo.
- Los respaldos contienen datos reales: no van al repo, a los MDs ni a ningún chat. La
  deny-list de Claude Code y `guard-bash.sh` impiden leerlos o copiarlos. Si quieres una copia
  fuera de la PC, súbela tú a tu nube personal cifrada.

## Qué NO hacer

- `supabase db reset` fuera del stack de desarrollo del repo. Contra `~/.busyme-personal`,
  `busy-me-personal` o 4432x, el hook lo bloquea; no lo hagas tampoco a mano.
- `supabase stop --no-backup --workdir ~/.busyme-personal`, `docker volume rm
  supabase_db_busy-me-personal`, `docker system prune --volumes`: borran los datos.
- Editar `~/.busyme-personal/supabase/config.jsonc` a mano: se regenera en cada `up`. Los
  ajustes van en `~/.busyme-personal/personal.env`.

## Red local: cierra los puertos de Docker (una vez, PowerShell como administrador)

Docker Desktop publica los puertos de ambos stacks (4432x y 5432x) en **todas** las interfaces
de la PC, con las credenciales por defecto de Supabase local (Postgres `postgres/postgres`,
JWT secret público, Mailpit sin login). Si tu firewall de Windows no bloquea entradas, otro
equipo de la misma red Wi-Fi podría llegar a ellos. Bloquéalos desde la red (loopback y
`tailscale serve` no pasan por esta regla, así que la PC y el celular siguen funcionando):

```powershell
New-NetFirewallRule -DisplayName "Busy Me: Supabase local solo en esta PC" -Direction Inbound `
  -Action Block -Protocol TCP -LocalPort 44320-44329,54320-54329 -Profile Any
```

`pnpm personal:status` muestra la línea `Red:` como recordatorio mientras los puertos estén
publicados en `*`.

## Celular por Tailscale (solo con la PC encendida)

Nada sale a internet: `tailscale serve` publica solo dentro de tu tailnet y con TLS del propio
Tailscale (nunca uses `funnel`). Se hace **una vez** en Windows (PowerShell como tu usuario):

```powershell
# Requisitos (una vez, en https://login.tailscale.com/admin/dns): MagicDNS activado y
# "HTTPS Certificates" habilitado. Luego:
tailscale serve --bg --https=443  http://localhost:8090     # la web
tailscale serve --bg --https=8443 http://localhost:44321    # el API de Supabase
tailscale serve --bg --https=8444 http://localhost:44324    # opcional: Mailpit (sin login) para leer el código en el celular; solo si el tailnet es solo tuyo
tailscale serve status
```

Con WSL en modo *mirrored*, `localhost` de Windows es el de WSL, así que el servidor de 8090
(que escucha solo en 127.0.0.1) y Kong en 44321 quedan accesibles para `tailscale serve`.

Después, en `~/.busyme-personal/personal.env`:

```
BUSYME_API_PUBLIC_URL=https://<tu-pc>.<tu-tailnet>.ts.net:8443
BUSYME_WEB_PUBLIC_URL=https://<tu-pc>.<tu-tailnet>.ts.net
```

y vuelve a correr `pnpm personal`: la web se reexporta apuntando al API del tailnet (una sola
build sirve a la PC y al celular, porque la PC también resuelve su nombre MagicDNS). Si esa URL
no responde (Tailscale apagado, `serve` sin configurar), el script lo avisa y exporta con
`127.0.0.1:44321` para que la PC siga funcionando.

**La URL principal, también en la PC, es `https://<tu-pc>.<tu-tailnet>.ts.net`**: con Tailscale
configurado, `Busy Me.cmd` abre esa URL (no `localhost:8090`), así el navegador de la PC y el del
celular usan el mismo origen y la misma sesión. `http://localhost:8090` sigue sirviendo como
respaldo cuando Tailscale no está. El nombre real de tu PC en el tailnet no va en este repo
(público): está en `personal.env` y en el handoff HO-016.

En el celular: instala Tailscale (Play Store), entra con la misma cuenta, abre
`https://<tu-pc>.<tu-tailnet>.ts.net` en Chrome y usa **⋮ → Agregar a pantalla de inicio**.

Quitarlo: `tailscale serve reset`.

## Migración a la nube (enero; dejar listo, no ejecutar)

`scripts/migrate-to-cloud.sh` exporta del stack personal, busca (o crea con la Admin API) tu
usuario en el proyecto cloud, **remapea `user_id`** (los `uuid` de Auth cambian), importa en una
transacción que pasa las guardas de ADR-0006 y compara conteos. Requiere el proyecto cloud con
las migraciones aplicadas (`supabase link` + `supabase db push`).

```bash
OWNER_EMAIL=tu@correo CLOUD_DB_URL='postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres' \
CLOUD_API_URL=https://<ref>.supabase.co CLOUD_SERVICE_ROLE_KEY=<service_role> \
bash scripts/migrate-to-cloud.sh            # pide confirmación; --dump <archivo> para usar un respaldo concreto
```

Está probado contra una nube simulada en local: `bash scripts/test-migrate-to-cloud.sh`.
