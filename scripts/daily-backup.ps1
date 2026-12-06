param([Parameter(Mandatory=$true)][string]$SettingsPath)
$ErrorActionPreference = 'Stop'
$settings = Get-Content -LiteralPath $SettingsPath -Raw | ConvertFrom-Json
Set-Location -LiteralPath $settings.checkout
$output = Join-Path $settings.vault ("suni-" + [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss') + ".suni")
& $settings.node scripts/backup-d1.mjs --config $settings.config --key $settings.key --output $output --authorization $settings.authorization
if ($LASTEXITCODE) { throw 'Daily backup failed. Review private operator logs.' }
# Expiration is an operator task. Never delete backups or keys automatically.

