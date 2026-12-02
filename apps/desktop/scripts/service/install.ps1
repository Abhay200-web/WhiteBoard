# Installs the Whiteboard Host as a Windows service (run in an administrator PowerShell).
#
#   powershell -ExecutionPolicy Bypass -File install.ps1 [-ProgramPath <whiteboard.exe>] [-MigrateFrom <old data folder>]
#
# - The service runs as the virtual account NT SERVICE\WhiteboardHost (no password).
# - Its data lives in C:\ProgramData\Whiteboard\host, readable only by that account, SYSTEM and
#   administrators.
# - -MigrateFrom copies an existing Host data folder there first (keeps the database, backups and
#   the Host certificate, so PCs keep their pins). Close the desktop app before running this.
# - Opens ports 47800 and 47443 for Private networks only (the office network), not Public ones.

#Requires -RunAsAdministrator
param(
  [string]$ProgramPath = "$env:ProgramFiles\Whiteboard\whiteboard.exe",
  [string]$MigrateFrom = ''
)

$ErrorActionPreference = 'Stop'
$serviceName = 'WhiteboardHost'
$account = "NT SERVICE\$serviceName"
$dataDir = 'C:\ProgramData\Whiteboard\host'

if (-not (Test-Path $ProgramPath)) { throw "Whiteboard is not installed at $ProgramPath (use -ProgramPath)." }
if (Get-Service -Name $serviceName -ErrorAction SilentlyContinue) {
  throw "The service $serviceName already exists. Run uninstall.ps1 first."
}
$listening = Get-NetTCPConnection -LocalPort 47800 -State Listen -ErrorAction SilentlyContinue
if ($listening) { throw 'Port 47800 is in use. Close the Whiteboard desktop app (and its Host) first.' }

New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
if ($MigrateFrom) {
  if (-not (Test-Path (Join-Path $MigrateFrom 'whiteboard.db'))) { throw "No whiteboard.db in $MigrateFrom." }
  robocopy $MigrateFrom $dataDir /E /NFL /NDL /NJH /NJS | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Copying the data failed (robocopy exit $LASTEXITCODE)." }
  Write-Host "Copied the Host data from $MigrateFrom."
}

# The service account exists once the service is created, so create it first, then lock the folder.
$binPath = '"' + $ProgramPath + '" --service'
& sc.exe create $serviceName binPath= $binPath start= auto obj= $account DisplayName= 'Whiteboard Host' | Out-Null
if ($LASTEXITCODE -ne 0) { throw "sc.exe could not create the service (exit $LASTEXITCODE)." }
& sc.exe description $serviceName 'Runs the Whiteboard Host server (projects, boards and files for the office).' | Out-Null
& sc.exe failure $serviceName reset= 86400 actions= restart/5000/restart/5000/restart/30000 | Out-Null

icacls $dataDir /inheritance:r /grant:r "SYSTEM:(OI)(CI)F" "Administrators:(OI)(CI)F" "${account}:(OI)(CI)F" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Could not set the permissions on $dataDir." }

if (-not (Get-NetFirewallRule -DisplayName 'Whiteboard Host' -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName 'Whiteboard Host' -Direction Inbound -Action Allow -Protocol TCP `
    -LocalPort 47800,47443 -Profile Private | Out-Null
}

Start-Service -Name $serviceName
Write-Host "Whiteboard Host is installed and running as $account."
Write-Host "Data: $dataDir    Log: $dataDir\logs\server.log"
