# The movement test, on this computer only. Gets the newest version, serves it at
# http://localhost:8790/ and opens it. Nothing here is reachable from another computer.
# "Movement test.cmd" on the desktop downloads this file each time and runs it.
# Keep it plain ASCII, and to what Windows PowerShell 5.1 understands.
param(
  [int]$Port = 8790,
  [string]$Dir = $PSScriptRoot,
  [string]$Logs = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Movement test logs'),
  [string]$Root = '',      # serve this folder instead of getting a version
  [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue' # the progress bar makes downloads many times slower
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$repo = 'sightpicture/sightpicture.github.io'
$branch = 'claude/project-thread-mlsqur'
$url = "http://localhost:$Port/"
$versionFile = Join-Path $Dir 'version.txt'

function Get-Newest {
  $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 10 "https://api.github.com/repos/$repo/commits/$branch" -Headers @{ Accept = 'application/vnd.github.sha'; 'User-Agent' = 'movement-test' }
  $text = if ($r.Content -is [byte[]]) { [Text.Encoding]::ASCII.GetString($r.Content) } else { [string]$r.Content }
  $text = $text.Trim()
  if ($text -notmatch '^[0-9a-f]{40}$') { throw 'GitHub sent something unexpected.' }
  $text
}
function Get-Current {
  if (Test-Path $versionFile) {
    $sha = (Get-Content $versionFile -Raw).Trim()
    if ($sha -match '^[0-9a-f]{40}$' -and (Test-Path (Join-Path $Dir "app-$sha/movetest/index.html"))) { return $sha }
  }
  ''
}
# Each version gets its own folder, so a download that fails leaves the old one working.
function Install-Version([string]$sha) {
  $zip = Join-Path $Dir 'new.zip'
  $tmp = Join-Path $Dir 'new'
  $app = Join-Path $Dir "app-$sha"
  foreach ($p in $zip, $tmp, $app) { if (Test-Path $p) { Remove-Item $p -Recurse -Force } }
  Invoke-WebRequest -UseBasicParsing -TimeoutSec 300 "https://github.com/$repo/archive/$sha.zip" -OutFile $zip
  Expand-Archive $zip $tmp -Force
  Move-Item (Get-ChildItem $tmp -Directory | Select-Object -First 1).FullName $app
  if (-not (Test-Path (Join-Path $app 'movetest/index.html'))) { throw 'The download was missing files.' }
  Set-Content $versionFile $sha -Encoding ASCII
  Remove-Item $zip, $tmp -Recurse -Force
  Get-ChildItem $Dir -Directory -Filter 'app-*' | Where-Object { $_.Name -ne "app-$sha" } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
}

$sha = ''
if (-not $Root) {
  $sha = Get-Current
  try {
    $newest = Get-Newest
    if ($newest -ne $sha) {
      Write-Host 'Getting the newest version. This takes up to a minute...'
      Install-Version $newest
      $sha = $newest
    }
  } catch {
    if (-not $sha) { Write-Host "Couldn't get the movement test: $($_.Exception.Message)"; exit 1 }
    Write-Host "Couldn't check for a new version, so this is the one from last time. ($($_.Exception.Message))"
  }
  $Root = Join-Path $Dir "app-$sha"
}
$Root = (Resolve-Path $Root).Path

$types = @{
  '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'; '.png' = 'image/png'; '.svg' = 'image/svg+xml'; '.wasm' = 'application/wasm'
}
# A copy still open from last time gives up the address to this one.
try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 -Method Post "${url}api/quit" -Headers @{ 'X-Movement-Test' = '1' } | Out-Null; Start-Sleep -Milliseconds 500 } catch { }
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add($url)
try { $l.Start() } catch { Write-Host "Another program is using $url. Close it, then try again."; exit 1 }

$version = if ($sha) { $sha.Substring(0, 7) } else { 'local' }
Write-Host ''
Write-Host "Movement test $version is running at $url"
Write-Host "Logs go to $Logs"
Write-Host 'Leave this window open while you test. Close it when you are done.'
if (-not $NoBrowser) { Start-Process $url }

$quit = $false
while (-not $quit) {
  $ctx = $l.GetContext()
  $req = $ctx.Request
  $res = $ctx.Response
  try {
    $path = [Uri]::UnescapeDataString($req.Url.AbsolutePath.TrimStart('/'))
    $res.Headers.Add('Cache-Control', 'no-store')
    $answer = $null
    if ($path -like 'api/*') {
      # Other websites can't send this header here, so only this page can use these.
      if ($req.HttpMethod -ne 'POST' -or $req.Headers['X-Movement-Test'] -ne '1') { $res.StatusCode = 403; continue }
      if ($path -eq 'api/about') { $answer = @{ version = $version; logs = $Logs } }
      elseif ($path -eq 'api/quit') { $quit = $true; $answer = @{ ok = $true } }
      elseif ($path -eq 'api/folder') {
        New-Item $Logs -ItemType Directory -Force | Out-Null
        Invoke-Item $Logs
        $answer = @{ ok = $true }
      }
      elseif ($path -match '^api/log/([A-Za-z]{1,20})$') {
        $name = "$(Get-Date -Format 'yyyy-MM-dd HH-mm-ss') $($Matches[1]).json"
        New-Item $Logs -ItemType Directory -Force | Out-Null
        $out = [IO.File]::Create((Join-Path $Logs $name))
        try { $req.InputStream.CopyTo($out) } finally { $out.Close() }
        Write-Host "Saved $name"
        $answer = @{ file = $name }
      }
      elseif ($path -eq 'api/check') { $answer = @{ newer = [bool]($sha -and (Get-Newest) -ne $sha) } }
      elseif ($path -eq 'api/update') {
        $newest = Get-Newest
        if ($sha -and $newest -ne $sha) {
          $before = Get-Content (Join-Path $Root 'movetest/start.ps1') -Raw
          Install-Version $newest
          $sha = $newest
          $version = $sha.Substring(0, 7)
          $Root = (Resolve-Path (Join-Path $Dir "app-$sha")).Path
          Write-Host "Now on version $version"
          $answer = @{ restart = ((Get-Content (Join-Path $Root 'movetest/start.ps1') -Raw) -ne $before) }
        } else { $answer = @{ restart = $false } }
      }
      else { $res.StatusCode = 404; continue }
      $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $answer -Compress))
      $res.ContentType = $types['.json']
    } elseif ($path -eq '') {
      $res.Redirect("${url}movetest/index.html")
      continue
    } else {
      $file = [IO.Path]::GetFullPath((Join-Path $Root $path))
      if (-not $file.StartsWith($Root + [IO.Path]::DirectorySeparatorChar) -or -not (Test-Path -LiteralPath $file -PathType Leaf)) { $res.StatusCode = 404; continue }
      $bytes = [IO.File]::ReadAllBytes($file)
      $type = $types[[IO.Path]::GetExtension($file).ToLower()]
      $res.ContentType = if ($type) { $type } else { 'application/octet-stream' }
    }
    $res.ContentLength64 = $bytes.Length
    $res.OutputStream.Write($bytes, 0, $bytes.Length)
  } catch {
    Write-Host "$path : $($_.Exception.Message)"
    try {
      $res.StatusCode = 500
      $bytes = [Text.Encoding]::UTF8.GetBytes($_.Exception.Message)
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } catch { }
  } finally {
    try { $res.Close() } catch { }
  }
}
$l.Stop()
