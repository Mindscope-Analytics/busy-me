@echo off
rem Busy Me - detiene el servidor web (el que arranco solo o el de la ventana de Busy Me.cmd).
rem Solo detiene el servidor de Busy Me; el stack de datos (Docker) sigue arriba y los datos no se tocan.
title Busy Me - detener
wsl.exe -e bash -lc "cd ~/Claude/projects/busy-me && bash scripts/personal.sh stop-web"
echo.
pause
