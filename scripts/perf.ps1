# Idle perf budget for a built foci (ADR 0006: <= 180 MB RAM, <= 2% of a core).
# Starts the release exe, waits for it to settle, then samples the whole
# process tree (foci + WebView2 children) for -Seconds.
# It runs on a data folder of its own. On yours, a new build would convert the
# history, and the foci you have installed could not open it any more.
param(
  [string]$Exe = "$PSScriptRoot/../target/release/foci.exe",
  [int]$Settle = 20,
  [int]$Seconds = 60,
  [double]$MaxMb = 180,
  [double]$MaxCpu = 2.0
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path $Exe)) { throw "Build first (just build): $Exe not found" }
$data = Join-Path ([IO.Path]::GetTempPath()) "foci-perf-$PID"
cargo run -q --manifest-path "$PSScriptRoot/../Cargo.toml" -p foci-store --example onboarded -- $data
if ($LASTEXITCODE) { throw "No data folder to run on: $data" }
$env:FOCI_DATA_DIR = $data
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $data 'webview'
$p = Start-Process -FilePath $Exe -PassThru
try {
  Start-Sleep -Seconds $Settle
  function Get-Tree([int]$root) {
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
    $ids = [System.Collections.Generic.HashSet[int]]::new(); [void]$ids.Add($root)
    do { $n = $ids.Count; foreach ($x in $all) { if ($ids.Contains([int]$x.ParentProcessId)) { [void]$ids.Add([int]$x.ProcessId) } } } while ($ids.Count -ne $n)
    $ids | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue }
  }
  $t0 = (Get-Tree $p.Id | ForEach-Object { $_.TotalProcessorTime.TotalMilliseconds } | Measure-Object -Sum).Sum
  $c0 = [Diagnostics.Stopwatch]::StartNew()
  Start-Sleep -Seconds $Seconds
  $procs = @(Get-Tree $p.Id)
  $t1 = ($procs | ForEach-Object { $_.TotalProcessorTime.TotalMilliseconds } | Measure-Object -Sum).Sum
  $cpu = 100 * ($t1 - $t0) / $c0.Elapsed.TotalMilliseconds
  $mb = ($procs | Measure-Object -Property PrivateMemorySize64 -Sum).Sum / 1MB
  $ws = ($procs | Measure-Object -Property WorkingSet64 -Sum).Sum / 1MB
  "processes: $($procs.Count)"
  "private:   {0:N0} MB (budget {1})" -f $mb, $MaxMb
  "working:   {0:N0} MB" -f $ws
  "idle cpu:  {0:N2}% of one core over {1}s (budget {2}%)" -f $cpu, $Seconds, $MaxCpu
  if ($mb -gt $MaxMb -or $cpu -gt $MaxCpu) { "OVER BUDGET"; exit 1 } else { "within budget" }
} finally {
  Stop-Process -Id $p.Id -ErrorAction SilentlyContinue
  # Its WebView2 processes let go of the folder a moment later.
  for ($i = 0; $i -lt 20 -and (Test-Path $data); $i++) {
    Start-Sleep -Milliseconds 500
    Remove-Item $data -Recurse -Force -ErrorAction SilentlyContinue
  }
}
