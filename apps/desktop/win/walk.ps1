# Walks one installed Windows build. Writes a step log and screenshots. Does not sign in.
param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [string]$OutDir = "$env:TEMP\tempo-win-walk"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$log = Join-Path $OutDir "walk.log"
function Note([string]$step, [string]$result) {
  $line = "$(Get-Date -Format o) $step $result"
  Add-Content -Path $log -Value $line -Encoding utf8
  Write-Output $line
}

function Shot([string]$name) {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
  $graphics = [System.Drawing.Graphics]::FromImage($bmp)
  $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
  $path = Join-Path $OutDir "$name.png"
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $graphics.Dispose()
  $bmp.Dispose()
  return $path
}

if ($env:TEMPO_WALK_ISOLATED -ne '1') { throw "Use an isolated test desktop" }
if (-not (Test-Path $Installer)) { throw "Installer not found: $Installer" }
Note "install" "starting"
$install = Start-Process -FilePath $Installer -ArgumentList "/S" -Wait -PassThru
Note "install" "exit $($install.ExitCode)"
if ($install.ExitCode -ne 0) { throw "Installer failed" }

$exe = Join-Path $env:LOCALAPPDATA "Programs\tempo-desktop\tempo-flow.exe"
if (-not (Test-Path $exe)) { throw "Installed app not found: $exe" }
Note "open" "starting"
Start-Process -FilePath $exe
Start-Sleep -Seconds 4
$shot = Shot "01-open"
Note "open" $shot

Note "sign-in" "look at the open window"
Note "about" "open About from the Tempo menu"
Note "offline" "disconnect the test site only after the page has opened"
Note "restart" "write a thought offline, quit, open again"
Note "reminder" "needs a signed-in local copy, or not tested"
Note "tray" "open the tray menu"
Note "shortcut" "Ctrl+Shift+Space"
Note "quit" "quit from the menu"
Note "uninstall" "run the uninstaller after the walk checks"
Note "done" "script recorded the install and the first screenshot"
