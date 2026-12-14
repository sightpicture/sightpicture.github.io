# OLD placeholder icons (2x2 paster block). Running this overwrites the sightpicture
# logo icons in icons/. The current icons come from logo/export-icons.ps1.
# Run from the project folder:  powershell -File tools\make-icons.ps1
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\icons'
New-Item -ItemType Directory -Force $out | Out-Null

function Color($hex) { [System.Drawing.ColorTranslator]::FromHtml($hex) }

function Make-Icon([int]$size, [string]$name, [double]$fill) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear((Color '#2B2E33'))
  $s = [int]($size * $fill)
  $x = [int](($size - $s) / 2)
  $g.FillRectangle((New-Object System.Drawing.SolidBrush (Color '#C9A46A')), $x, $x, $s, $s)
  $pen = New-Object System.Drawing.Pen (Color '#7A5A2E'), ([math]::Max(2, $size / 48))
  $g.DrawRectangle($pen, $x, $x, $s, $s)
  $mid = $x + $s / 2
  $g.DrawLine($pen, $mid, $x, $mid, $x + $s)
  $g.DrawLine($pen, $x, $mid, $x + $s, $mid)
  $r = $s * 0.075
  $g.FillEllipse((New-Object System.Drawing.SolidBrush (Color '#E5484D')), $mid - $r + $s * 0.12, $mid - $r - $s * 0.12, 2 * $r, 2 * $r)
  $bmp.Save((Join-Path $out $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

Make-Icon 192 'icon-192.png' 0.62
Make-Icon 512 'icon-512.png' 0.62
Make-Icon 512 'icon-maskable-512.png' 0.48
Make-Icon 180 'apple-touch-icon.png' 0.56
Write-Output "Icons written to $out"
