# V5-03 / Classic campaign — physical Galaxy A54

This is a focused **test-suffixed debug build**, not a signed release, a test of the installed player's app, or a long-run uniqueness/performance measurement. The test drives the packaged WebView library, SVG keyboard activation, and win/loss dialogs. It obtains legal moves from the real Android `PuzzleKernel`, not a JavaScript reference solver. For the loss it chooses an actually blocked arrow on level 1,001. No saved game or winning state is injected.

**PASS — 1 instrumented test, 0 failures, 11.062 s, on the frozen assets.** [Raw instrumentation output](instrumentation.txt), SHA-256 `890b8f621f9f01fc8f5fcda7ca2cd16439f97deab40cde9be57ed262324d3635`. An earlier pre-freeze run also passed (5.165 s); it is not the build reported here.

| Action | Verified on the A54 |
|---|---|
| Win Classic 1,000 | The fresh player opened the original 26-arrow layout (board signature SHA-256 `cabcfc52dcc69aac1a1261a2deb2fd54c69dd654ae5a9e58b853078e902c19c4`). All 26 native-hinted moves removed a rendered arrow; the completed board had no native hint. Numeric save index `999` and win key `classic/999` were retained. **Next puzzle** opened Classic 1,001. |
| Lose and retry 1,001 | Three blocked attempts opened **Out of lives**. **Retry puzzle** reset all three lives; the 22 rendered arrows had exactly the original IDs and paths, and persisted layout SHA-256 stayed `f597a59b56fd3fb9af02dbed6c31214af9988fac2098b95e348ff3a5a0c2e9cf`. |
| Recreate 1,001 mid-board | After one removal, activity recreation retained the exact remaining SVG IDs/paths (SHA-256 `1e4bcaede2b4b22c1ae21fd088342e4fd727b6a7c9371b87d35ec5e13f6d6e7e`), count and next legal native move. That move was then played. |
| Open `9007199254740993` via library | Title and post-recreation library field retained the exact decimal string. Saved zero-based index was the string `9007199254740992`. A second activity recreation after one removal restored the identical remaining geometry, count, legal next move and full layout SHA-256 `e28e9bd3b65a4a8e0d3fcce598f4359ec2804616e4f1bcb6ef95bc6b43bcd12d`. |

Both newly installed IDs were removed and verified absent (including `pm list packages --user 0 -u`); the isolated build directory, APKs and temporary scripts were removed. The production package was never launched, installed, cleared or uninstalled by this test. No other application's data was read. The two recreations are **activity recreation**, not evidence of process-death or OS-upgrade recovery.

## What ran

- Physical Samsung `SM-A546E`, Android 17 / API 37, WebView `157.0.8103.52`, Android user 0. No emulator or production profile was used. No network, power, keyguard, rotation, or other system setting was changed.
- 2026-11-28, dirty working tree (Git parent `c7cf9c8e739b774da5fc6bd8522dff5015f93fa4`); offline debug build: 58 tasks executed, 1m 58s.
- [Instrumentation source](../../../../../app/src/androidTest/java/studio/arrowpuzzle/game/CampaignProgressionTest.java), SHA-256 `c308d440f894b2ecc88eacbd54bdb3d4bb14c4ca933e25cd724c195ee82a1933`.
- The APK hashes below identify the actual files selected for install. The asset digests are computed from the target APK's **decompressed ZIP entries**, not inferred from Git. Each matched the corresponding source file at inspection.

| Artifact or target APK entry | Bytes | SHA-256 |
|---|---:|---|
| `app-debug.apk` (test-suffixed target) | 1,295,807 | `7c30a65bfed2fd77233ab5fab8f51cf103f0474a6aacce1b4774396cf60d3471` |
| `app-debug-androidTest.apk` | 902,529 | `6b7fabec998b68d9755957bdb0d6421487cad6ed860aa5b38002e2107bb84d9c` |
| `assets/campaign.js` | 2,265 | `744792235ab08d211efb30fcdc72d8c37b69eb590a16be2f368994eb43581e00` |
| `assets/game.js` | 79,326 | `108376aaa758232ba9759d55d0e63c5560b44a585c0ca133a081a94f4c4177e6` |
| `assets/workshop.js` | 19,382 | `9c4b4e6e11b87d3c85405008dd688e8f80e2995871c0639c308afb6c8cf4993e` |
| `assets/engine.js` | 17,120 | `8bb6fc608630c507dd018d0fecd8683f8e9b8111294081efabe5c780d38ff75c` |
| `assets/generator.js` | 25,005 | `18b8aab988a362fe02efb91a7cfcffbac992c43f84926aff487918932f21628c` |
| `assets/levels.js` | 632,433 | `e075aaad5ea905de243d0ddcd3bc370ee6f3c3c0ac0eae3fb2ab7e0799e3a091` |
| `assets/journal.js` | 3,310 | `710dc1a20b41c9b6c27d287d7a69b31e8c94455502e708cbb3f946660f659df8` |
| `assets/index.html` | 2,743 | `4a5c82cb61c49e5c85176e9099f8ef12188d1b129d9a34aed607ef5b05c4248a` |

## Reproduce from the tested source

Windows PowerShell, repository root; cached Gradle 8.14.8 distribution, AGP 8.11.1, Android Studio JBR 21.0.9 and Android SDK build tools 36.0.0. Use a new random suffix for each fresh run. The frozen-assets run used `$s = 'v503probeb278f79ef99e'`. No `connectedAndroidTest` task or unsuffixed install command is used.

```powershell
$s = 'v503probe' + [guid]::NewGuid().ToString('N').Substring(0,12)
$scratch = ".work\$s"
$serial = 'RZCW41A3NVZ'
$target = "studio.arrowpuzzle.game.$s"
$test = "$target.test"
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
New-Item -ItemType Directory $scratch -ErrorAction Stop | Out-Null
@'
def suffix = gradle.startParameter.projectProperties['campaignTestSuffix']
if (!(suffix ==~ /v503probe[0-9a-f]{12}/)) throw new GradleException('Expected unique test-only package suffix')
gradle.beforeProject { p ->
    p.layout.buildDirectory.set(new File(p.rootDir, ".work/${suffix}/out/${p.name}"))
    if (p.path == ':app') {
        p.pluginManager.withPlugin('com.android.application') {
            p.androidComponents.finalizeDsl { dsl -> dsl.buildTypes.debug.applicationIdSuffix = ".$suffix" }
        }
    }
}
'@ | Set-Content -Encoding Ascii "$scratch\isolate.gradle"
.\gradlew.bat --offline --console=plain --max-workers=2 --project-cache-dir "$scratch\gradle-cache" --init-script "$scratch\isolate.gradle" "-PcampaignTestSuffix=$s" :app:assembleDebug :app:assembleDebugAndroidTest
```

Pin all device commands to this serial. Verify **before installing**: model `SM-A546E`, `ro.kernel.qemu=0`, current user `0`, both unique package IDs absent for that user, and the actual APK manifests declare those precise package IDs and instrumentation target. Refuse mismatches or nonzero exit codes. `-R` explicitly forbids replacement. Only uninstall an ID if that specific install succeeded in this run.

```powershell
$appApk = "$scratch\out\app\outputs\apk\debug\app-debug.apk"
$testApk = "$scratch\out\app\outputs\apk\androidTest\debug\app-debug-androidTest.apk"
$aapt = "$env:ANDROID_HOME\build-tools\36.0.0\aapt2.exe"
Get-FileHash -Algorithm SHA256 $appApk,$testApk
python -c "import sys,zipfile,hashlib; z=zipfile.ZipFile(sys.argv[1]); print('\n'.join(k+' '+hashlib.sha256(z.read('assets/'+k)).hexdigest() for k in ('campaign.js','game.js','workshop.js','engine.js','generator.js','levels.js','journal.js','index.html')))" $appApk
$apks = @($appApk,$testApk)
$ids = @($target,$test)
function Device([string[]]$command) {
    $out = & adb.exe -s $serial @command 2>&1
    if ($LASTEXITCODE -ne 0) { throw "adb failed: $command; $out" }
    return ($out -join "`n").Trim()
}
function Vacant([string]$id) {
    if (Device @('shell','pm','list','packages','--user','0','-u',$id)) { throw "Occupied: $id" }
}
if ($s -cnotmatch '^v503probe[0-9a-f]{12}$' -or
    (Device @('shell','getprop','ro.product.model')) -ne 'SM-A546E' -or
    (Device @('shell','getprop','ro.kernel.qemu')) -ne '0' -or
    (Device @('shell','am','get-current-user')) -ne '0') { throw 'Unexpected target' }
foreach ($i in 0,1) {
    Vacant $ids[$i]
    $badging = (& $aapt dump badging $apks[$i]) -join "`n"
    if ($LASTEXITCODE -ne 0 -or !$badging.StartsWith("package: name='$($ids[$i])' ")) { throw 'Wrong APK ID' }
}
$xml = (& $aapt dump xmltree $testApk --file AndroidManifest.xml) -join "`n"
if ($LASTEXITCODE -ne 0 -or $xml -notmatch ('android:targetPackage\([^)]*\)="' + [regex]::Escape($target) + '"')) {
    throw 'Wrong instrumentation target'
}
$installed = @()
try {
    foreach ($i in 0,1) {
        $out = Device @('install','--streaming','--user','0','-R','-t',$apks[$i])
        if ($out -notmatch '(?m)^Success$') { throw "Install failed: $out" }
        $installed += $ids[$i]
    }
    $run = Device @('shell','am','instrument','--user','0','-w','-r','-e','class',
        'studio.arrowpuzzle.game.CampaignProgressionTest',"$test/androidx.test.runner.AndroidJUnitRunner")
    $run
    if ($run -notmatch 'OK \(1 test\)' -or $run -notmatch 'V5-03 1000 native removals=26;' -or
        $run -notmatch 'INSTRUMENTATION_CODE: -1') { throw 'No passing measurement' }
} finally {
    [array]::Reverse($installed)
    foreach ($id in $installed) {
        if ((Device @('shell','pm','uninstall','--user','0',$id)) -ne 'Success') { throw "Cleanup failed: $id" }
        Vacant $id
    }
}
```
