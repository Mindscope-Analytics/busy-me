# ADR-0013: Arranque automático sin administrador y puerto web fijo

- Estado: Aceptado
- Fecha: 2026-12-08
- Decisores: owner del proyecto (vía P-018) y Claude Code

## Contexto

El uso personal en local (ADR-0010) pedía tres pasos manuales tras cada reinicio de la PC: abrir
Docker Desktop, esperar el motor y dar doble clic al lanzador. Además, al reiniciar, Docker
Desktop a veces queda con su integración WSL caída ("WSL integration with distro … unexpectedly
stopped"): el motor responde en Windows pero no dentro de la distro.

En paralelo hubo un incidente con el puerto web: con el 8090 ocupado por una instancia anterior,
`serve` arrancó en un puerto al azar. Tailscale publica el 8090, así que la versión nueva quedó
inalcanzable y la vieja siguió sirviéndose. Al investigarlo se comprobó que `serve` 14.2.8 acepta
`--no-port-switching` pero **no lo usa**: si el puerto responde, abre otro.

## Opciones consideradas

1. **Acceso directo en la carpeta Inicio del usuario** que lanza, oculto, un `.cmd` → WSL →
   `scripts/autostart.sh`. Sin administrador, visible y desinstalable borrando un archivo.
2. Tarea programada "al iniciar sesión". Permite reintentos nativos, pero crearla con disparador
   de inicio de sesión suele pedir elevación según la política del equipo, y queda menos a la vista.
3. Servicio de Windows o systemd dentro de WSL con arranque de la distro. Requiere administrador
   o cambiar la configuración global de WSL.
4. Ante la integración WSL caída, ejecutar `wsl --shutdown` automáticamente.

Para el puerto: (a) reemplazar siempre la instancia anterior, (b) reutilizarla, (c) confiar en
`--no-port-switching`.

## Decisión

- **Opción 1.** `install-autostart.ps1` crea el acceso directo en `shell:startup`
  (PowerShell `-WindowStyle Hidden -Command`, que no depende de la ExecutionPolicy);
  `uninstall-autostart.ps1` lo quita. El `.cmd` que se ejecuta solo se instala en
  `%LOCALAPPDATA%\BusyMe` y no en la carpeta compartida del proyecto en `C:\`, que hereda permiso
  de escritura para cualquier cuenta local (hallazgo de la revisión de seguridad del PR): lo que
  corre sin intervención en cada inicio de sesión no puede ser modificable por otras cuentas. Los
  lanzadores manuales (detener, ver log) sí van en la carpeta compartida. La lógica vive en bash (`scripts/autostart.sh` y
  `wait_docker_boot` en `scripts/lib/stack.sh`), donde se puede probar sin Windows.
- **Espera de Docker**: pausas crecientes (2, 4, 8… tope 30 s) hasta 5 min. Si Docker Desktop no
  está abierto, se inicia (no depende de "Start Docker Desktop when you sign in").
- **Integración WSL caída**: se detecta porque `docker.exe info` (Windows) responde y `docker info`
  (WSL) no, durante 60 s. Entonces se reinicia Docker Desktop **una vez y solo si no hay
  contenedores corriendo** (no interrumpe nada); si sigue igual, se avisa con una ventana que trae
  el arreglo manual. **No se ejecuta `wsl --shutdown`** (opción 4 descartada): mata todas las
  distros y lo que la persona tenga abierto en ellas, incluido el propio script que lo lanzaría.
- **Puerto fijo**: nunca se sirve en otro puerto. Como la opción de `serve` no funciona (c), la
  regla se impone en `personal.sh`: antes de arrancar se identifica quién ocupa el puerto y,
  después, se exige que nuestro proceso sea quien escucha en él.
- **Instancia previa: se reutiliza (b)** si es el servidor de este repo (`serve dist-personal` con
  el repo como directorio de trabajo) y responde. `serve` lee los archivos del disco en cada
  petición, así que ya entrega la build recién exportada; no se corta la sesión del celular ni se
  mata un proceso. Si no responde, se reemplaza; si el puerto es de otro programa, se aborta con
  un mensaje claro y no se toca ese proceso.
- Un candado (`flock`) evita que el arranque automático y un doble clic manual corran a la vez.

## Consecuencias

- Positivas: tras reiniciar, Busy Me queda disponible sin intervención; el doble clic sigue
  funcionando y solo abre el navegador si ya hay servidor; un puerto ocupado ya no deja una
  versión vieja sirviéndose en silencio.
- Negativas: el servidor oculto no tiene ventana (se gestiona con `Busy Me - detener.cmd` y
  `Busy Me - ver log.cmd`); el arranque en frío añade 1–3 min de uso de disco al iniciar sesión;
  el log de un servidor que vive varios días queda en el archivo del día en que arrancó.
- Reversa: `uninstall-autostart.ps1` (borra el acceso directo). El resto del flujo manual no cambia.

## Verificación

- `bash scripts/test-personal.sh` → `fail=0` (espera de Docker con reloj simulado, dueño del
  puerto con procesos reales, `autostart.sh` con dobles, lanzadores en ASCII + CRLF, ningún script
  invoca `wsl.exe`).
- `grep -c 'pid_listens_on "\$pid" "\$WEB_PORT"' scripts/personal.sh` → 1.
- Manual: reiniciar la PC, esperar 3 min sin tocar nada y abrir la URL del tailnet.
