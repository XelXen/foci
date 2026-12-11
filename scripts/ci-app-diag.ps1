# CI diagnostic: does the remote-debugging flag reach WebView2, and do policies block it?
$ErrorActionPreference = 'Continue'
"--- Edge / WebView2 policies"
foreach ($k in 'HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'HKLM:\SOFTWARE\Policies\Microsoft\Edge\WebView2', 'HKCU:\SOFTWARE\Policies\Microsoft\Edge', 'HKLM:\SOFTWARE\Policies\Microsoft\EdgeUpdate') {
  if (Test-Path $k) { "$k"; Get-ItemProperty $k | Select-Object * -ExcludeProperty PS* | Format-List | Out-String -Width 200; Get-ChildItem $k -ErrorAction SilentlyContinue | ForEach-Object { "  sub: $($_.PSChildName)" } } else { "$k (none)" }
}
"--- env WEBVIEW2_*"; Get-ChildItem env: | Where-Object Name -like 'WEBVIEW2*' | Format-Table -AutoSize | Out-String -Width 200
$data = (New-Item -ItemType Directory -Force 'D:\fd\x').FullName
$env:FOCI_DATA_DIR = $data
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9333'
$p = Start-Process -FilePath (Resolve-Path 'target/release/foci.exe') -PassThru
Start-Sleep 30
"--- browser process command line"
Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -notmatch '--type=' } | ForEach-Object { $_.CommandLine }
"--- listening ports of foci's WebView2"
$ids = (Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'").ProcessId
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $ids -contains $_.OwningProcess } | Format-Table LocalAddress, LocalPort, OwningProcess -AutoSize | Out-String
try { "devtools v4: " + ((Invoke-RestMethod http://127.0.0.1:9333/json/version -TimeoutSec 3) | ConvertTo-Json -Compress) } catch { "devtools v4: $($_.Exception.Message)" }
try { "devtools v6: " + ((Invoke-RestMethod 'http://[::1]:9333/json/version' -TimeoutSec 3) | ConvertTo-Json -Compress) } catch { "devtools v6: $($_.Exception.Message)" }
& taskkill /PID $p.Id /T /F 2>$null | Out-Null
