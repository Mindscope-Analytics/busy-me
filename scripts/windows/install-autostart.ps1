<#
.SYNOPSIS
  Busy Me - instala el arranque automatico al iniciar sesion en Windows (P-018). NO requiere administrador.

.DESCRIPTION
  1. Copia los lanzadores manuales (.cmd) que estan junto a este script a -InstallDir (C:\Claude\BusyMe).
  2. Copia "Busy Me - inicio automatico.cmd" a -AutoDir (%LOCALAPPDATA%\BusyMe, que solo tu usuario
     puede modificar) y crea un acceso directo en la carpeta Inicio del usuario (shell:startup) que lo
     ejecuta oculto. Ese lanzador espera a WSL y a Docker, levanta Busy Me y NO abre el navegador.
     No se instala en C:\Claude\BusyMe porque esa carpeta hereda permisos de escritura para
     cualquier cuenta local, y este archivo se ejecuta solo en cada inicio de sesion.
  3. Revisa (solo informa) si Docker Desktop arranca al iniciar sesion.
  Es idempotente: se puede ejecutar de nuevo para actualizar los lanzadores.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\install-autostart.ps1

.NOTES
  Quitar: uninstall-autostart.ps1. Solo ASCII a proposito (Windows PowerShell 5.1 lee los .ps1 sin BOM como ANSI).
#>
[CmdletBinding()]
param(
  [string]$InstallDir = 'C:\Claude\BusyMe',
  [string]$AutoDir = (Join-Path $env:LOCALAPPDATA 'BusyMe'),
  [string]$StartupDir = ([Environment]::GetFolderPath('Startup')),
  [switch]$SkipChecks
)
$ErrorActionPreference = 'Stop'

$ShortcutName = 'Busy Me (inicio automatico).lnk'
$AutoLauncher = 'Busy Me - inicio automatico.cmd'
$Launchers = @('Busy Me.cmd', 'Busy Me - detener.cmd', 'Busy Me - ver log.cmd')

if (-not $StartupDir) { throw 'No pude resolver la carpeta Inicio del usuario (shell:startup).' }
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $InstallDir 'logs') | Out-Null
New-Item -ItemType Directory -Force -Path $StartupDir | Out-Null
New-Item -ItemType Directory -Force -Path $AutoDir | Out-Null

# 1. Lanzadores
$source = $PSScriptRoot
$sameDir = ((Resolve-Path -LiteralPath $source).ProviderPath.TrimEnd('\') -ieq (Resolve-Path -LiteralPath $InstallDir).ProviderPath.TrimEnd('\'))
foreach ($name in $Launchers) {
  $from = Join-Path $source $name
  $to = Join-Path $InstallDir $name
  if (-not $sameDir) {
    if (-not (Test-Path -LiteralPath $from)) { throw "Falta '$name' junto a este script ($source)." }
    Copy-Item -LiteralPath $from -Destination $to -Force
    Write-Host "Copiado:  $to"
  } elseif (-not (Test-Path -LiteralPath $to)) {
    throw "Falta '$name' en $InstallDir."
  }
}

# 2. Lanzador automatico en una carpeta que solo este usuario puede modificar.
$autoFrom = Join-Path $source $AutoLauncher
if (-not (Test-Path -LiteralPath $autoFrom)) { throw "Falta '$AutoLauncher' junto a este script ($source)." }
$auto = Join-Path $AutoDir $AutoLauncher
Copy-Item -LiteralPath $autoFrom -Destination $auto -Force
Write-Host "Copiado:  $auto"
# Version vieja en la carpeta compartida (si la hubo): se quita para que no quede un duplicado.
$stale = Join-Path $InstallDir $AutoLauncher
if (-not $sameDir -and ($stale -ine $auto) -and (Test-Path -LiteralPath $stale)) { Remove-Item -LiteralPath $stale -Force }

# 3. Acceso directo en Inicio: PowerShell oculto que lanza el .cmd oculto (-Command no depende de la ExecutionPolicy).
if ($auto.Contains("'")) { throw "La ruta de instalacion no puede contener comillas simples: $auto" }
$lnkPath = Join-Path $StartupDir $ShortcutName
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut($lnkPath)
$lnk.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$lnk.Arguments = "-NoProfile -NonInteractive -WindowStyle Hidden -Command `"Start-Process -WindowStyle Hidden -FilePath '$auto'`""
$lnk.WorkingDirectory = $AutoDir
$lnk.WindowStyle = 7
$lnk.Description = 'Busy Me: arranca el stack personal y la web al iniciar sesion (sin abrir el navegador)'
$lnk.Save()
Write-Host "Acceso directo: $lnkPath"

# 4. Comprobaciones (informativas)
if (-not $SkipChecks) {
  if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue)) {
    Write-Warning 'No encuentro wsl.exe en el PATH: el arranque automatico necesita WSL.'
  }
  $dockerAuto = $null
  foreach ($f in @('settings-store.json', 'settings.json')) {
    $p = Join-Path $env:APPDATA (Join-Path 'Docker' $f)
    if (Test-Path -LiteralPath $p) {
      try {
        $cfg = Get-Content -LiteralPath $p -Raw | ConvertFrom-Json
        if ($null -ne $cfg.AutoStart) { $dockerAuto = [bool]$cfg.AutoStart }
        elseif ($null -ne $cfg.autoStart) { $dockerAuto = [bool]$cfg.autoStart }
      } catch { }
      break
    }
  }
  if ($dockerAuto -eq $true) {
    Write-Host 'Docker Desktop: arranca al iniciar sesion (ok).'
  } else {
    Write-Host 'Docker Desktop: NO esta marcado para arrancar al iniciar sesion (o no pude leerlo).'
    Write-Host '  Busy Me lo abre por su cuenta si hace falta, pero arranca antes si lo activas:'
    Write-Host '  Docker Desktop > Settings > General > "Start Docker Desktop when you sign in to your computer".'
  }
}

Write-Host ''
Write-Host 'Listo. En el proximo inicio de sesion Busy Me arranca solo (tarda de 1 a 3 minutos).'
Write-Host "  Detener:  $InstallDir\Busy Me - detener.cmd"
Write-Host "  Ver log:  $InstallDir\Busy Me - ver log.cmd"
Write-Host '  Quitar:   uninstall-autostart.ps1'
