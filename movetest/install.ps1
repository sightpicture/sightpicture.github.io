# Run once: puts the Movement test icon on your desktop and starts it.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$file = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Movement test.cmd'
Invoke-WebRequest -UseBasicParsing 'https://raw.githubusercontent.com/sightpicture/sightpicture.github.io/refs/heads/claude/project-thread-mlsqur/movetest/Movement%20test.cmd' -OutFile $file
Write-Host "Added $file. Double-click it any time to start the movement test."
Start-Process $file
