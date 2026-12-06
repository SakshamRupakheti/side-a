param(
 [Parameter(Mandatory=$true)][string]$SettingsPath,
 [Parameter(Mandatory=$true)][string]$OutputXml
)
$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'daily-backup.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -NonInteractive -File "' + $script + '" -SettingsPath "' + $SettingsPath + '"')
$trigger = New-ScheduledTaskTrigger -Daily -At '09:00'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew
$settings.Enabled = $false
$task = New-ScheduledTask -Action $action -Trigger $trigger -Settings $settings -Description 'suni. daily encrypted capture; explicit unexpired operator authorization required'
$task | Export-ScheduledTask | Set-Content -LiteralPath $OutputXml
Write-Output 'Disabled task definition generated. Installation and activation require owner approval.'

