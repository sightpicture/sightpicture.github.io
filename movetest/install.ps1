# Run once: puts the Movement test icon on your desktop and starts it.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$file = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Movement test.cmd'
# Two GitHub addresses, since either can be too busy for a moment.
$urls = 'https://api.github.com/repos/sightpicture/sightpicture.github.io/contents/movetest/Movement%20test.cmd?ref=claude/project-thread-mlsqur', 'https://raw.githubusercontent.com/sightpicture/sightpicture.github.io/refs/heads/claude/project-thread-mlsqur/movetest/Movement%20test.cmd'
$done = $false
foreach ($url in $urls + $urls) {
  try {
    Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 $url -Headers @{ Accept = 'application/vnd.github.raw'; 'User-Agent' = 'movement-test' } -OutFile $file
    $done = $true
    break
  } catch { $problem = $_.Exception.Message; Start-Sleep -Seconds 2 }
}
if (-not $done) { Write-Host "GitHub is too busy right now ($problem). Try again in a minute."; return }
Write-Host "Added $file. Double-click it any time to start the movement test."
Start-Process $file
