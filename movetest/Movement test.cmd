@echo off
rem Starts the movement test. Everything it does is in start.ps1, which it gets fresh each time,
rem or uses from last time when you are offline.
title Movement test
set "MT=%LOCALAPPDATA%\dryfire-movement-test"
if not exist "%MT%" mkdir "%MT%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference = 'SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol = 'Tls12'; $new = Join-Path $env:MT 'start.new'; foreach ($url in 'https://api.github.com/repos/sightpicture/sightpicture.github.io/contents/movetest/start.ps1?ref=claude/project-thread-mlsqur', 'https://raw.githubusercontent.com/sightpicture/sightpicture.github.io/refs/heads/claude/project-thread-mlsqur/movetest/start.ps1') { try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 $url -Headers @{ Accept = 'application/vnd.github.raw'; 'User-Agent' = 'movement-test' } -OutFile $new; Move-Item $new (Join-Path $env:MT 'start.ps1') -Force; break } catch { } }"
if not exist "%MT%\start.ps1" (
  echo Couldn't download the movement test. Check your internet connection and try again.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%MT%\start.ps1"
if errorlevel 1 pause
