# Busy Me

Tablero personal de trabajo (web + Android con el mismo código): qué estás haciendo ahora,
qué tienes pendiente y qué está por vencer, con cronómetros por tarea que pueden correr en
paralelo. Creado desde la [Mindscope Analytics Software Factory](https://github.com/Mindscope-Analytics/mindscope-software-factory)
con el preset `expo-supabase` y el módulo `supabase-base`.

> Este repositorio es **público**. Los datos reales viven solo en la base de datos; aquí no
> hay nombres de personas, empresas, clientes ni proyectos reales (ver "Términos privados").

## Stack

| Capa | Qué |
|---|---|
| App | Expo SDK 54, expo-router, TypeScript, React Native Web |
| Backend | Supabase (Postgres + Auth por email/OTP + Realtime). Local con `supabase start`; el proyecto remoto llega en la Fase 1b. |
| Calidad | jest (lógica de cliente), pgTAP (RLS y RPCs), Playwright (web), Maestro (Android) |
| Gobernanza | CI, `risk-gate`, `security`, `claude-review`; hooks locales de git y de Claude Code |

## Correr en local

```bash
pnpm install                 # instala deps y activa los hooks de git
supabase start               # Postgres + Auth + Realtime locales (requiere Docker)
supabase db reset            # aplica migraciones y seed
cp .env.example .env         # luego pega la URL y la anon key que imprime `supabase status`
pnpm web                     # http://localhost:8081
```

El código OTP del login llega al buzón local: http://127.0.0.1:54324 (Mailpit). Para
Android, `pnpm android` con un emulador o dispositivo conectado.

```bash
pnpm lint && pnpm typecheck && pnpm test   # jest + guard + términos privados
supabase test db                           # pgTAP
pnpm export:web && pnpm e2e:web            # Playwright sobre dist/ (solo smoke sin base)
```

El e2e del tablero (login OTP real, crear/activar/pausar/finalizar, detalle y tramo manual)
corre contra Supabase local y en CI (job `e2e`). En local, con `supabase start` arriba:

```bash
eval "$(supabase status -o env | grep -E '^(API_URL|ANON_KEY|MAILPIT_URL)=')"
EXPO_PUBLIC_SUPABASE_URL=$API_URL EXPO_PUBLIC_SUPABASE_ANON_KEY=$ANON_KEY pnpm export:web
E2E_SUPABASE=1 E2E_MAILPIT_URL=$MAILPIT_URL pnpm e2e:web
# Si Chromium no arranca por libnspr4/libnss3: sudo pnpm exec playwright install-deps chromium
```

Las capturas del diseño v1 (`e2e/screens.spec.ts`, datos ficticios, 390x844 y 1440x900) se
escriben en `e2e-screenshots/` (ignorado por git) y el job `e2e` las publica como artifact
`screens-v1`. El sistema de diseño vive en `theme/tokens.ts` y `components/ui/` (ADR-0008).

## Uso personal en local (sin nube)

Para capturar datos reales en tu PC mientras no hay proyecto en la nube, hay un **segundo
stack** de Supabase fuera del repo (`~/.busyme-personal`, puertos 4432x) que los tests nunca
tocan. Todo pasa por `scripts/personal.sh`; detalle en `docs/uso-personal-local.md`.

```bash
pnpm personal            # Docker → stack personal → respaldo → migraciones → web en http://localhost:8090 (solo 127.0.0.1)
pnpm personal:status     # estado, conteos por tabla, último respaldo
pnpm personal:backup     # dump de solo datos a /mnt/c/Claude/BusyMe/backups (conserva 30)
pnpm personal:down       # para el stack; los datos quedan en el volumen de Docker
bash scripts/personal.sh stop-web   # para solo la web
bash scripts/personal.sh restore <archivo.sql> [--apply]   # verifica en un stack temporal; --apply lo carga
```

En Windows, `scripts/windows/Busy Me.cmd` (cópialo a `C:\Claude\BusyMe\` o al Escritorio) hace
todo con doble clic. El código OTP del login llega a http://127.0.0.1:44324 (Mailpit del stack
personal). Desde el celular se entra por Tailscale (`tailscale serve`, solo tu tailnet).

**Nunca** `supabase db reset` fuera del stack de desarrollo del repo: el stack personal tiene
datos reales y recibe las migraciones con `supabase migration up` (lo hace `personal.sh up`).

## Pantallas (Fase 1a)

- **Ahora**: Activas (cronómetro en vivo, Pausar/Finalizar/Pausar todas), Pendientes (vencidas →
  ≤ 3 días → resto), Por iniciar (colapsable), filtro por área, "+ Tarea". Avisos: a las 4 h
  activa ("¿Sigues en esto?" · Seguir / Cortar a las HH:mm) y después de las 21:00 con activas.
- **Completadas**: últimos 30 días, Reabrir.
- **Detalle de tarea** (toca una tarjeta): datos, "Tiempo trabajado" (y "Cuenta en el reporte" si
  corrió a la vez que otra) y tramos, en lectura. **Editar** abre un formulario con datos y tramos
  (corregir, agregar, quitar) que se guarda completo con Guardar o se descarta con Cancelar
  (`docs/adr/0017-edicion-de-tarea-en-una-rpc-y-modo-de-traslape.md`). Borrar tarea.
- **Ajustes**: áreas (nombre, color, clasificar por tipo), solicitantes y tipos por área.
- **Widget de Android** (APK): activas con Pausar, "Pausar todas" y Activar, desde la pantalla de
  inicio (`docs/adr/0018-widget-android-dentro-de-la-app.md`; cómo instalarlo en
  `docs/uso-personal-local.md`).

Regla de la base: el estado de una tarea y los tramos abiertos solo cambian por RPC
(`docs/adr/0006-estado-y-cronometros-solo-por-rpc.md`).

## Términos privados (repo público)

Todo texto que llega a GitHub (mensajes de commit, nombres de rama y de archivo, contenido
commiteado, títulos y cuerpos de PR e issues) se compara contra una lista **privada** que vive
fuera del repo y que solo tú llenas:

```
~/.config/busy-me/private-terms.txt
```

Formato: un término por línea; las líneas vacías y las que empiezan con `#` se ignoran. La
comparación es por **palabra completa**, sin distinguir mayúsculas ni acentos (escribe el
término como quieras: con o sin acento cubre ambas formas). Un término puede ser una frase de
varias palabras. Ejemplo de estructura (los valores son inventados):

```
# empresas
<nombre de empresa>
# personas
<nombre y apellido>
# siglas y proyectos
<sigla>
```

Qué lo aplica:

| Dónde | Qué revisa |
|---|---|
| `.githooks/commit-msg` | el mensaje del commit |
| `.githooks/pre-commit` | nombres de archivo y contenido staged (texto; los binarios no se inspeccionan) |
| `.githooks/pre-push` | el nombre de la rama |
| `.claude/hooks/private-terms.sh` | en Claude Code: `gh pr/issue create|edit|comment`, `git commit`, `git checkout -b`, `git switch -c`, `git push`, incluidos los archivos pasados con `-F`/`--body-file` |

Si la lista no existe, los hooks **rechazan** (fail-closed). Solo en CI o en una máquina sin
lista se puede continuar con `BUSYME_ALLOW_NO_TERMS=1`. El rechazo nunca imprime el término:
solo dice que el texto "contiene un término privado". Los tests (`pnpm test:privacy`) usan una
lista ficticia en un directorio temporal, nunca la real.

## Auth

Email + código OTP de 6 dígitos (sin contraseña). Busy Me es de **usuario único**: en el
proyecto remoto de Supabase (Fase 1b) se deshabilitará el registro público
(`enable_signup = false`) después de crear la cuenta del dueño; en local el registro queda
abierto para poder probar.

## Zona horaria

Todas las fechas de negocio ("vence en N días", corte de día del tiempo trabajado) se calculan
en `America/Mexico_City`, tanto en la base de datos como en el cliente.

## Documentación

- `docs/PRESET-expo-supabase.md`, `docs/MODULE-supabase-base.md`: lo que trae la plantilla.
- `docs/android-local-build.md`: APK local con `eas build --local`.
- `docs/uso-personal-local.md`: stack personal, respaldos, Tailscale y migración a la nube.
- `docs/adr/`: decisiones.
- `CLAUDE.md`: reglas para Claude Code en este repo.
