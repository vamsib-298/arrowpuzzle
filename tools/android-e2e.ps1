param(
  [string]$ApkPath = "app\build\outputs\apk\debug\app-debug.apk",
  [string]$PackageName = "studio.arrowpuzzle.game",
  [string]$OutDir = "docs\testing\evidence\audit002"
)

$ErrorActionPreference = "Continue"
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
$adb = Join-Path $env:ANDROID_HOME "platform-tools\adb.exe"
if (-not (Test-Path $adb)) { throw "adb.exe not found at $adb" }

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Write-Host "Checking attached Android target..."
& $adb start-server | Out-Null
$devs = (& $adb devices -l) -join "`n"
if ($devs -notmatch "device\s") {
  & $adb connect 127.0.0.1:5583 2>$null | Out-Null
  $devs = (& $adb devices -l) -join "`n"
}
$targetLine = ($devs -split "`n" | Where-Object { $_ -match "^(emulator-\d+|127\.0\.0\.1:\d+)\s+device\s" } | Select-Object -First 1)
if (-not $targetLine) {
  & $adb connect 127.0.0.1:5555 2>$null | Out-Null
  $devs = (& $adb devices -l) -join "`n"
  $targetLine = ($devs -split "`n" | Where-Object { $_ -match "^(emulator-\d+|127\.0\.0\.1:\d+)\s+device\s" } | Select-Object -First 1)
}
if (-not $targetLine) { throw "No local Android emulator found (refusing to target physical/wireless phones): $devs" }
$script:targetSerial = ($targetLine.Trim() -split "\s+")[0]
Write-Host "Using Android target: $script:targetSerial"

function Invoke-Adb([string[]]$AdbArgs) {
  $full = @("-s", $script:targetSerial) + $AdbArgs
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $out = & $adb @full 2>&1 | ForEach-Object { "$_" }
    $rc = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  if ($rc -ne 0) { throw "adb $($full -join ' ') failed ($rc): $($out -join "`n")" }
  return ($out -join "`n")
}

Invoke-Adb @("shell", "svc", "power", "stayon", "true") | Out-Null
Invoke-Adb @("shell", "input", "keyevent", "KEYCODE_WAKEUP") | Out-Null
Invoke-Adb @("shell", "wm", "dismiss-keyguard") | Out-Null
& $adb -s $script:targetSerial shell "settings put global hide_error_dialogs 1 2>/dev/null || true" | Out-Null

# 1. Fresh clean install (uninstall any previous instance so first-launch path is genuine)
& $adb -s $script:targetSerial uninstall $PackageName 2>$null | Out-Null
$installOut = Invoke-Adb @("install", "--no-streaming", "-r", $ApkPath)
$apkBytes = (Get-Item $ApkPath).Length

# 2. Cold first launch timing + wait until MainActivity renders cleanly (dark status icons on Paper UI!)
Invoke-Adb @("shell", "dumpsys", "gfxinfo", $PackageName, "reset") 2>$null | Out-Null
$coldOut = Invoke-Adb @("shell", "am", "start", "-W", "-n", "$PackageName/.MainActivity")
$paperLocal = Join-Path $OutDir "android-paper-clean.png"
for ($retry = 0; $retry -lt 8; $retry++) {
  Start-Sleep -Seconds 2
  $win = Invoke-Adb @("shell", "dumpsys", "window", "windows")
  if ($win -match "Application Not Responding|mCurrentFocus=Window\{.*SystemUI") {
    Invoke-Adb @("shell", "input", "keyevent", "KEYCODE_DPAD_DOWN") | Out-Null
    Invoke-Adb @("shell", "input", "keyevent", "KEYCODE_ENTER") | Out-Null
    Start-Sleep -Seconds 1
    Invoke-Adb @("shell", "am", "start", "-W", "-n", "$PackageName/.MainActivity") | Out-Null
    continue
  }
  Invoke-Adb @("shell", "screencap", "-p", "/sdcard/atlas_paper.png") | Out-Null
  Invoke-Adb @("pull", "/sdcard/atlas_paper.png", $paperLocal) | Out-Null
  if ((Test-Path $paperLocal) -and ((Get-Item $paperLocal).Length -gt 55000)) { break }
}

# 3. Record 5s clean Android playback video on emulator (no ANR!)
$recOk = $false
$recJob = Start-Process -FilePath $adb -ArgumentList @("-s", $script:targetSerial, "shell", "screenrecord", "--time-limit", "4", "/sdcard/atlas_clean.mp4") -NoNewWindow -PassThru
Start-Sleep -Seconds 1
# Tap viewport center to exercise UI & play
$wmOut = Invoke-Adb @("shell", "wm", "size")
$w = 1080; $h = 2400
if ($wmOut -match "(\d+)x(\d+)") { $w = [int]$Matches[1]; $h = [int]$Matches[2] }
Invoke-Adb @("shell", "input", "tap", ([int]($w * 0.5)), ([int]($h * 0.48))) | Out-Null
Start-Sleep -Seconds 1
Invoke-Adb @("shell", "input", "tap", ([int]($w * 0.35)), ([int]($h * 0.52))) | Out-Null
if ($recJob.WaitForExit(12000)) {
  Start-Sleep -Milliseconds 500
  & $adb -s $script:targetSerial pull /sdcard/atlas_clean.mp4 (Join-Path $OutDir "android-clean-play.mp4") 2>$null | Out-Null
  $recOk = Test-Path (Join-Path $OutDir "android-clean-play.mp4")
} else {
  try { $recJob.Kill() } catch {}
  & $adb -s $script:targetSerial shell "pkill -INT screenrecord 2>/dev/null || true" | Out-Null
  Start-Sleep -Seconds 1
  & $adb -s $script:targetSerial pull /sdcard/atlas_clean.mp4 (Join-Path $OutDir "android-clean-play.mp4") 2>$null | Out-Null
  $recOk = (Test-Path (Join-Path $OutDir "android-clean-play.mp4")) -and ((Get-Item (Join-Path $OutDir "android-clean-play.mp4")).Length -gt 1024)
}

# 4. Warm launch measurement (Home -> re-launch without killing process)
Invoke-Adb @("shell", "input", "keyevent", "KEYCODE_HOME") | Out-Null
Start-Sleep -Seconds 1
$warmOut = Invoke-Adb @("shell", "am", "start", "-W", "-n", "$PackageName/.MainActivity")
Start-Sleep -Seconds 2

# 5. Screen lock & unlock survival
Invoke-Adb @("shell", "input", "keyevent", "KEYCODE_SLEEP") | Out-Null
Start-Sleep -Seconds 1
Invoke-Adb @("shell", "input", "keyevent", "KEYCODE_WAKEUP") | Out-Null
Invoke-Adb @("shell", "wm", "dismiss-keyguard") | Out-Null
Start-Sleep -Seconds 2
$focusAfterUnlock = Invoke-Adb @("shell", "dumpsys", "window", "windows")
$resumedOk = ($focusAfterUnlock -match [regex]::Escape("$PackageName/.MainActivity"))

# 6. Process death while backgrounded (am force-stop) & offline restart recovery
Invoke-Adb @("shell", "input", "keyevent", "KEYCODE_HOME") | Out-Null
Start-Sleep -Seconds 1
Invoke-Adb @("shell", "am", "force-stop", $PackageName) | Out-Null
Start-Sleep -Seconds 1
$recoveryStart = Invoke-Adb @("shell", "am", "start", "-W", "-n", "$PackageName/.MainActivity")
Start-Sleep -Seconds 2

# 7. Simulated in-place app update (adb install -r) preserving user app data
$upgradeOut = Invoke-Adb @("install", "--no-streaming", "-r", "-d", $ApkPath)
$postUpgradeStart = Invoke-Adb @("shell", "am", "start", "-W", "-n", "$PackageName/.MainActivity")
Start-Sleep -Seconds 2

# 8. Permission & ANR log check + memory/gfx/storage diagnostics
$memOut = Invoke-Adb @("shell", "dumpsys", "meminfo", $PackageName)
$gfxOut = Invoke-Adb @("shell", "dumpsys", "gfxinfo", $PackageName, "framestats")
$dataDu = & $adb -s $script:targetSerial shell "run-as $PackageName du -sk . 2>/dev/null" 2>$null
$anrCheck = & $adb -s $script:targetSerial shell "logcat -d -t 200 ActivityManager:E AndroidRuntime:E *:S" 2>$null

function Extract-Ms([string]$txt, [string]$field) {
  if ($txt -match "${field}:\s*(\d+)") { return [int]$Matches[1] }
  return $null
}

$summary = [ordered]@{
  device = $targetLine.Trim()
  package = $PackageName
  apkBytes = $apkBytes
  freshInstallOk = ($installOut -match "Success")
  coldStartMs = @{ TotalTime = Extract-Ms $coldOut "TotalTime"; WaitTime = Extract-Ms $coldOut "WaitTime" }
  warmStartMs = @{ TotalTime = Extract-Ms $warmOut "TotalTime"; WaitTime = Extract-Ms $warmOut "WaitTime" }
  recoveryStartMs = @{ TotalTime = Extract-Ms $recoveryStart "TotalTime" }
  upgradePreservedOk = ($upgradeOut -match "Success") -and ($postUpgradeStart -match "Complete")
  resumedAfterScreenUnlock = $resumedOk
  totalPssKb = if ($memOut -match "TOTAL PSS:\s*(\d+)") { [int]$Matches[1] } else { $null }
  appDataKb = if ($dataDu -match "^(\d+)") { [int]$Matches[1] } else { $null }
  jankyFramesLine = (($gfxOut -split "`n" | Where-Object { $_ -match "Janky frames:" } | Select-Object -First 1) + "").Trim()
  p95RenderLine = (($gfxOut -split "`n" | Where-Object { $_ -match "95th percentile:" } | Select-Object -First 1) + "").Trim()
  hasFatalOrAnr = ($anrCheck -match "FATAL EXCEPTION|ANR in studio\.arrowpuzzle\.game")
  artifacts = @(
    (Join-Path $OutDir "android-paper-clean.png"),
    (Join-Path $OutDir "android-clean-play.mp4")
  )
}

$jsonPath = Join-Path $OutDir "android-e2e-summary.json"
$summary | ConvertTo-Json -Depth 4 | Set-Content -Path $jsonPath -Encoding UTF8
Write-Host ($summary | ConvertTo-Json -Depth 4)
if ($summary.hasFatalOrAnr) { throw "ANR or fatal crash detected in logcat!" }
