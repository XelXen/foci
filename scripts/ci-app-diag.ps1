# CI diagnostic: why does foci.exe not open its webviews on the runner?
# Starts the release exe in a few configurations, waits, and reports processes,
# the DevTools port, foci's own log and a desktop screenshot (runner only).
param([string]$Out = "$env:RUNNER_TEMP\app-diag")
$ErrorActionPreference = 'Continue'
New-Item -ItemType Directory -Force $Out | Out-Null
$exe = Resolve-Path 'target/release/foci.exe'
"session: $([System.Diagnostics.Process]::GetCurrentProcess().SessionId)  user: $env:USERNAME  interactive: $([Environment]::UserInteractive)"
"TEMP: $env:TEMP"

function Try-Start($name, [hashtable]$envs) {
  "=== $name ==="
  $saved = @{}
  foreach ($k in $envs.Keys) { $saved[$k] = [Environment]::GetEnvironmentVariable($k); [Environment]::SetEnvironmentVariable($k, $envs[$k]) }
  $p = Start-Process -FilePath $exe -PassThru
  Start-Sleep 40
  "foci alive: $(-not $p.HasExited) exit: $(if ($p.HasExited) { $p.ExitCode })"
  Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'foci|msedgewebview2' } |
    ForEach-Object { "{0,6} {1} {2}" -f $_.ProcessId, $_.Name, ($_.CommandLine -replace '\s+', ' ').Substring(0, [Math]::Min(150, ($_.CommandLine -replace '\s+', ' ').Length)) }
  try { "devtools: " + (Invoke-RestMethod http://127.0.0.1:9333/json/list -TimeoutSec 3 | ForEach-Object { $_.url }) -join ', ' } catch { "devtools: no answer" }
  $log = Join-Path $envs['FOCI_DATA_DIR'] 'logs/foci.log'
  if (Test-Path $log) { Get-Content $log -Tail 30 } else { "(no foci.log)" }
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  try {
    $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    [System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
    $bmp.Save((Join-Path $Out "$name.png")); "screenshot: $name.png ($($b.Width)x$($b.Height))"
  } catch { "screenshot failed: $_" }
  & taskkill /PID $p.Id /T /F 2>$null | Out-Null
  Start-Sleep 3
  foreach ($k in $saved.Keys) { [Environment]::SetEnvironmentVariable($k, $saved[$k]) }
}

$short = 'D:\fd'
New-Item -ItemType Directory -Force "$short\a", "$short\b", "$short\c" | Out-Null
Try-Start 'launcher-like' @{ FOCI_DATA_DIR = (New-Item -ItemType Directory -Force "$env:TEMP\foci-diag-a").FullName; WEBVIEW2_USER_DATA_FOLDER = "$env:TEMP\foci-diag-a\webview"; WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9333'; FOCI_LOG = 'debug' }
Try-Start 'no-custom-profile' @{ FOCI_DATA_DIR = "$short\b"; WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9333'; FOCI_LOG = 'debug' }
Try-Start 'short-paths' @{ FOCI_DATA_DIR = "$short\c"; WEBVIEW2_USER_DATA_FOLDER = "$short\c\webview"; WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9333'; FOCI_LOG = 'debug' }
