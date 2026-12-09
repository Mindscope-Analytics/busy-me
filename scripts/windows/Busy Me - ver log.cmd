@echo off
rem Busy Me - muestra el log mas reciente del arranque automatico y lo sigue en vivo.
rem Cierra la ventana (o Ctrl+C) cuando termines: no detiene Busy Me.
rem La carpeta viaja por variable de entorno y PowerShell elige el archivo (solo busyme-AAAAMMDD.log):
rem ningun nombre de archivo se interpola en la linea de comandos.
title Busy Me - log
setlocal
set "BUSYME_LOGDIR=%~dp0logs"
powershell.exe -NoProfile -Command "$f = Get-ChildItem -LiteralPath $env:BUSYME_LOGDIR -Filter 'busyme-*.log' -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^busyme-\d{8}\.log$' } | Sort-Object Name | Select-Object -Last 1; if (-not $f) { Write-Host ('Todavia no hay logs en ' + $env:BUSYME_LOGDIR); Write-Host 'El log aparece cuando Busy Me arranca solo al iniciar sesion.'; exit 1 }; Write-Host ('Log: ' + $f.FullName); Write-Host ''; Get-Content -LiteralPath $f.FullName -Encoding UTF8 -Tail 80 -Wait"
if errorlevel 1 pause
