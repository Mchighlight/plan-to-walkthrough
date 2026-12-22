# Preflight for Windows: checks the computer before any install or render.
# Read-only: it installs nothing, changes nothing and needs no admin rights.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\preflight.ps1     Exit 0 = OK or warnings, 2 = a STOP item.
# Requirements used here (check the vendor pages for changes; links in docs/hardware.md):
#   SketchUp 2027: Windows 11, 8 GB RAM min, discrete GPU (8 GB+ VRAM recommended).
#   Twinmotion: 16 GB RAM min (64 GB high-end), GPU 6 GB VRAM min (12 GB high-end, 8 GB+ for the path tracer), 30 GB disk.

$script:stops = 0
$script:warns = 0
function Ok($m) { Write-Host "  OK    $m" }
function Warn($m) { Write-Host "  WARN  $m"; $script:warns++ }
function Stop($m) { Write-Host "  STOP  $m"; $script:stops++ }
function Info($m) { Write-Host "  INFO  $m" }

if ($PSVersionTable.PSEdition -eq 'Core' -and -not $IsWindows) {
  Write-Host 'This is the Windows preflight. On macOS run: sh scripts/preflight.sh'
  exit 2
}

Write-Host '== System'
$os = Get-CimInstance Win32_OperatingSystem
$build = [int]$os.BuildNumber
if ($build -ge 22000) { Ok "$($os.Caption) (build $build)" } else { Stop "$($os.Caption) (build $build): SketchUp 2027 needs Windows 11" }
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
Ok "$($cpu.Name.Trim()), $($cpu.NumberOfLogicalProcessors) threads"

Write-Host '== Memory'
$ramGb = [math]::Round($os.TotalVisibleMemorySize / 1MB)
if ($ramGb -lt 16) { Stop "$ramGb GB RAM: Twinmotion needs 16 GB minimum; 32 GB+ recommended" }
elseif ($ramGb -lt 32) { Warn "$ramGb GB RAM: works for small scenes; 32 GB+ recommended (docs/hardware.md)" }
else { Ok "$ramGb GB RAM" }

Write-Host '== GPU'
$smi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if ($smi) {
  $rows = & nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader,nounits
  foreach ($r in $rows) {
    $p = $r.Split(',') | ForEach-Object { $_.Trim() }
    $vram = [math]::Round([double]$p[1] / 1024)
    if ($vram -lt 6) { Stop "$($p[0]): $vram GB VRAM; Twinmotion needs 6 GB minimum" }
    elseif ($vram -lt 12) { Warn "$($p[0]): $vram GB VRAM (8 GB+ for the path tracer, 12 GB+ for heavy scenes); driver $($p[2])" }
    else { Ok "$($p[0]): $vram GB VRAM, driver $($p[2])" }
  }
} else {
  $gpus = Get-CimInstance Win32_VideoController
  foreach ($g in $gpus) { Info "$($g.Name) (driver $($g.DriverVersion)); VRAM not readable without nvidia-smi" }
  if (-not ($gpus | Where-Object { $_.Name -match 'NVIDIA|Radeon' })) { Warn 'no NVIDIA or AMD GPU found: Twinmotion needs a discrete GPU with 6 GB+ VRAM (NVIDIA recommended)' }
  if ($gpus | Where-Object { $_.Name -match 'Intel\(R\) Arc' }) { Warn 'Intel Arc is not officially supported by Twinmotion' }
}

Write-Host '== Disk'
$drive = Get-PSDrive -Name ($env:SystemDrive.TrimEnd(':'))
$freeGb = [math]::Round($drive.Free / 1GB)
if ($freeGb -lt 40) { Stop "$freeGb GB free on $($env:SystemDrive): need about 60 GB" }
elseif ($freeGb -lt 60) { Warn "$freeGb GB free on $($env:SystemDrive): tight; about 60 GB is comfortable" }
else { Ok "$freeGb GB free on $($env:SystemDrive)" }

Write-Host '== Tools'
function Has($name) { return [bool](Get-Command $name -ErrorAction SilentlyContinue) }
if (Has 'winget') { Ok 'winget' } else { Warn 'winget not found (install "App Installer" from the Microsoft Store)' }
if (Has 'node') {
  $nv = (& node -v).TrimStart('v')
  if ([version]$nv -ge [version]'20.19.0') { Ok "Node.js $nv" } else { Warn "Node.js $nv: need 20.19+ (winget install OpenJS.NodeJS.LTS)" }
} else { Warn 'Node.js not found (winget install OpenJS.NodeJS.LTS)' }
if (Has 'ffmpeg') { Ok 'ffmpeg' } else { Warn 'ffmpeg not found (winget install Gyan.FFmpeg)' }
if (Has 'oidnDenoise') { Ok 'oidnDenoise' } else { Warn 'oidnDenoise not found (download from github.com/RenderKit/oidn/releases, add its bin folder to PATH)' }
if (Has 'git') { Ok 'git' } else { Warn 'git not found (winget install Git.Git)' }
if (Has 'magick') { Ok 'magick (optional)' } else { Info 'magick not found (optional: winget install ImageMagick.ImageMagick)' }
if (Has 'exiftool') { Ok 'exiftool (optional)' } else { Info 'exiftool not found (optional: winget install OliverBetz.ExifTool)' }

Write-Host '== Apps'
$su = Get-ChildItem 'C:\Program Files\SketchUp' -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'SketchUp 20' } | Sort-Object Name | Select-Object -Last 1
if ($su) { Ok "SketchUp: $($su.FullName)" } else { Warn 'SketchUp not installed (docs/install.md)' }
$tm = Get-ChildItem 'C:\Program Files\Epic Games' -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'Twinmotion' } | Sort-Object Name | Select-Object -Last 1
if ($tm) { Ok "Twinmotion: $($tm.FullName)" } else { Warn 'Twinmotion not found in C:\Program Files\Epic Games (install it from the Epic Games Launcher)' }
$port = if ($env:TM_MCP_PORT) { [int]$env:TM_MCP_PORT } else { 8100 }
$listen = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
if ($listen) { Ok "something listens on port $port (Twinmotion MCP server if Twinmotion is open)" } else { Info "Twinmotion MCP server not running on port $port (docs/twinmotion.md)" }

Write-Host ''
Write-Host "Result: $script:stops stop, $script:warns warning(s)."
if ($script:stops -gt 0) { exit 2 }
exit 0
