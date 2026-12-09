<#
.SYNOPSIS
  Busy Me - quita el arranque automatico (P-018). NO requiere administrador.

.DESCRIPTION
  Borra el acceso directo de la carpeta Inicio del usuario y el lanzador automatico de
  %LOCALAPPDATA%\BusyMe. No detiene un Busy Me que ya este corriendo (usa "Busy Me - detener.cmd")
  y nunca toca los respaldos, los logs ni los datos.
  Con -RemoveLaunchers borra tambien "detener" y "ver log" de -InstallDir (conserva "Busy Me.cmd").

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall-autostart.ps1
#>
[CmdletBinding()]
param(
  [string]$InstallDir = 'C:\Claude\BusyMe',
  [string]$AutoDir = (Join-Path $env:LOCALAPPDATA 'BusyMe'),
  [string]$StartupDir = ([Environment]::GetFolderPath('Startup')),
  [switch]$RemoveLaunchers
)
$ErrorActionPreference = 'Stop'

$lnkPath = Join-Path $StartupDir 'Busy Me (inicio automatico).lnk'
if (Test-Path -LiteralPath $lnkPath) {
  Remove-Item -LiteralPath $lnkPath -Force
  Write-Host "Quitado: $lnkPath"
} else {
  Write-Host "No habia acceso directo en $StartupDir (nada que quitar)."
}

$auto = Join-Path $AutoDir 'Busy Me - inicio automatico.cmd'
if (Test-Path -LiteralPath $auto) { Remove-Item -LiteralPath $auto -Force; Write-Host "Quitado: $auto" }
# La carpeta del lanzador solo se quita si quedo vacia (sin -Recurse: nunca arrastra otros archivos).
if ((Test-Path -LiteralPath $AutoDir) -and -not (Get-ChildItem -LiteralPath $AutoDir -Force)) { Remove-Item -LiteralPath $AutoDir -Force }

if ($RemoveLaunchers) {
  foreach ($name in @('Busy Me - detener.cmd', 'Busy Me - ver log.cmd')) {
    $p = Join-Path $InstallDir $name
    if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force; Write-Host "Quitado: $p" }
  }
}
Write-Host 'Busy Me ya no arranca solo. El doble clic en "Busy Me.cmd" sigue funcionando.'
