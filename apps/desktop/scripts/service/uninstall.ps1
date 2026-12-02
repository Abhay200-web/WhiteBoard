# Removes the Whiteboard Host Windows service (run in an administrator PowerShell).
# The data folder (C:\ProgramData\Whiteboard\host) is kept; delete it by hand if you no longer need it.

#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
$serviceName = 'WhiteboardHost'

if (Get-Service -Name $serviceName -ErrorAction SilentlyContinue) {
  Stop-Service -Name $serviceName -Force -ErrorAction SilentlyContinue
  & sc.exe delete $serviceName | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "sc.exe could not delete the service (exit $LASTEXITCODE)." }
  Write-Host "Removed the service $serviceName."
} else {
  Write-Host "The service $serviceName is not installed."
}

Get-NetFirewallRule -DisplayName 'Whiteboard Host' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
Write-Host 'Kept the data in C:\ProgramData\Whiteboard\host.'
