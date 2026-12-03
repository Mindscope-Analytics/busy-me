@echo off
rem Busy Me — uso personal en local. Copia este archivo a C:\Claude\BusyMe\ (o al Escritorio).
rem Arranca el stack personal de Supabase en WSL, exporta la web y la sirve en http://localhost:8090.
rem Esta ventana muestra el servidor; ciérrala (o Ctrl+C) para parar la web. Los datos siguen en Docker.
title Busy Me
wsl -e bash -lc "cd ~/Claude/projects/busy-me && BUSYME_OPEN_BROWSER=1 pnpm personal"
if errorlevel 1 pause
