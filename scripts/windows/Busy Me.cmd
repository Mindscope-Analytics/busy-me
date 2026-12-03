@echo off
rem Busy Me — uso personal en local. Copia este archivo a C:\Claude\BusyMe\ (o al Escritorio).
rem Arranca el stack personal de Supabase en WSL, exporta la web y la sirve en http://localhost:8090
rem (solo 127.0.0.1; con Tailscale configurado abre https://<tu-pc>.<tu-tailnet>.ts.net).
rem Esta ventana muestra el servidor; ciérrala (o Ctrl+C) para parar la web. Los datos siguen en Docker.
rem Llama al script directamente: personal.sh carga nvm por su cuenta (bash -lc no lee .bashrc en
rem shells no interactivos y pnpm no estaba en el PATH).
title Busy Me
wsl -e bash -lc "cd ~/Claude/projects/busy-me && BUSYME_OPEN_BROWSER=1 bash scripts/personal.sh app"
if errorlevel 1 pause
