@echo off
rem Busy Me - arranque desatendido al iniciar sesion en Windows (P-018).
rem Lo lanza OCULTO el acceso directo de la carpeta Inicio que crea install-autostart.ps1.
rem Se instala en %LOCALAPPDATA%\BusyMe (solo tu usuario puede modificarlo): lo que se ejecuta solo
rem en cada inicio de sesion no debe vivir en una carpeta que otras cuentas locales puedan escribir.
rem Espera a que WSL responda (pausas crecientes, ~4 min en total) y ejecuta scripts/autostart.sh,
rem que espera a Docker, levanta el stack personal y sirve la web SIN abrir el navegador.
rem Logs en C:\Claude\BusyMe\logs: busyme-AAAAMMDD.log (servidor) y autostart-windows.log (este lanzador).
rem Para detenerlo: "Busy Me - detener.cmd". Para ver el log: "Busy Me - ver log.cmd".
setlocal
set "LOGDIR=C:\Claude\BusyMe\logs"
if not exist "%LOGDIR%" mkdir "%LOGDIR%"
set "WLOG=%LOGDIR%\autostart-windows.log"
echo [%date% %time%] inicio automatico >> "%WLOG%"
set /a tries=0
set /a wait_s=5

:waitwsl
wsl.exe -e true >nul 2>&1
if not errorlevel 1 goto run
set /a tries+=1
echo [%date% %time%] WSL no responde (intento %tries% de 8) >> "%WLOG%"
if %tries% geq 8 goto nowsl
set /a pings=wait_s+1
ping -n %pings% 127.0.0.1 >nul
set /a wait_s*=2
if %wait_s% gtr 60 set /a wait_s=60
goto waitwsl

:run
wsl.exe -e bash -lc "cd ~/Claude/projects/busy-me && exec bash scripts/autostart.sh"
set "RC=%errorlevel%"
echo [%date% %time%] autostart.sh termino con codigo %RC% >> "%WLOG%"
exit /b %RC%

:nowsl
echo [%date% %time%] WSL no respondio: no se arranco Busy Me >> "%WLOG%"
powershell.exe -NoProfile -NonInteractive -Command "(New-Object -ComObject WScript.Shell).Popup('WSL no respondio al iniciar sesion, asi que Busy Me no arranco. Abre una terminal de Ubuntu para comprobar que WSL funciona y luego da doble clic en Busy Me.cmd.', 0, 'Busy Me no arranco', 4144) | Out-Null"
exit /b 1
