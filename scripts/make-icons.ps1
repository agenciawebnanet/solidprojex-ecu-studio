Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root "web\icons"
New-Item -ItemType Directory -Force $outDir | Out-Null

function New-RoundedPath {
  param([int]$X, [int]$Y, [int]$W, [int]$H, [int]$R)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $R * 2
  $path.AddArc($X, $Y, $d, $d, 180, 90)
  $path.AddArc($X + $W - $d, $Y, $d, $d, 270, 90)
  $path.AddArc($X + $W - $d, $Y + $H - $d, $d, $d, 0, 90)
  $path.AddArc($X, $Y + $H - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-Icon {
  param([int]$Size, [string]$Path, [bool]$Maskable)

  $bitmap = New-Object System.Drawing.Bitmap($Size, $Size)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear([System.Drawing.Color]::Transparent)

  $rect = New-Object System.Drawing.Rectangle(0, 0, $Size, $Size)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $rect,
    [System.Drawing.Color]::FromArgb(84, 240, 180),
    [System.Drawing.Color]::FromArgb(37, 184, 216),
    45
  )

  if ($Maskable) {
    $graphics.FillRectangle($brush, $rect)
  } else {
    $inset = [int]($Size * 0.055)
    $radius = [int]($Size * 0.22)
    $pathShape = New-RoundedPath $inset $inset ($Size - $inset * 2) ($Size - $inset * 2) $radius
    $graphics.FillPath($brush, $pathShape)
    $pathShape.Dispose()
  }

  $pen = New-Object System.Drawing.Pen(
    [System.Drawing.Color]::FromArgb(7, 17, 13),
    [float]($Size * 0.075)
  )
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round

  [System.Drawing.PointF[]]$points = @(
    (New-Object System.Drawing.PointF([float]($Size * 0.22), [float]($Size * 0.64))),
    (New-Object System.Drawing.PointF([float]($Size * 0.33), [float]($Size * 0.39))),
    (New-Object System.Drawing.PointF([float]($Size * 0.44), [float]($Size * 0.69))),
    (New-Object System.Drawing.PointF([float]($Size * 0.55), [float]($Size * 0.31))),
    (New-Object System.Drawing.PointF([float]($Size * 0.67), [float]($Size * 0.65))),
    (New-Object System.Drawing.PointF([float]($Size * 0.80), [float]($Size * 0.43)))
  )
  $graphics.DrawLines($pen, $points)

  $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  $pen.Dispose()
  $brush.Dispose()
  $graphics.Dispose()
  $bitmap.Dispose()
}

New-Icon -Size 512 -Path (Join-Path $outDir "icon-512.png") -Maskable $false
New-Icon -Size 192 -Path (Join-Path $outDir "icon-192.png") -Maskable $false
New-Icon -Size 180 -Path (Join-Path $outDir "icon-180.png") -Maskable $false
New-Icon -Size 512 -Path (Join-Path $outDir "icon-maskable-512.png") -Maskable $true

Write-Output "Icons generated in $outDir"
