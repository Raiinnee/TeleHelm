# Windows 下构建 Android APK（无 Gradle，等价于 build.sh）：
# aapt + javac + d8 + jar + zipalign + apksigner
param(
    [string]$SdkRoot = $(if ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } elseif ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }),
    [string]$BuildToolsVersion = '34.0.0',
    [string]$Platform = 'android-34',
    [string]$Output = ''
)

$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$buildDir = Join-Path $projectRoot 'build'
$androidJar = Join-Path $SdkRoot "platforms\$Platform\android.jar"
$buildTools = Join-Path $SdkRoot "build-tools\$BuildToolsVersion"
$aapt = Join-Path $buildTools 'aapt.exe'
$d8 = Join-Path $buildTools 'd8.bat'
$zipalign = Join-Path $buildTools 'zipalign.exe'
$apksigner = Join-Path $buildTools 'apksigner.bat'
$webDist = Join-Path $projectRoot '..\dist'
$keystore = Join-Path $projectRoot 'teleprompter.keystore'
$ksPass = 'teleprompter'
$keyAlias = 'teleprompter'
if (-not $Output) { $Output = Join-Path $projectRoot 'dist-apk\telehelm.apk' }

foreach ($tool in @($androidJar, $aapt, $d8, $zipalign, $apksigner)) {
    if (-not (Test-Path -LiteralPath $tool)) { throw "缺少 Android 构建工具：$tool" }
}
if (-not (Test-Path -LiteralPath (Join-Path $webDist 'index.html'))) {
    throw "缺少前端产物：$webDist（请先在项目根目录执行 pnpm run build）"
}

# 1) 资源与前端产物
if (Test-Path -LiteralPath (Join-Path $projectRoot 'assets')) {
    Remove-Item -LiteralPath (Join-Path $projectRoot 'assets') -Recurse -Force
}
New-Item -ItemType Directory -Path (Join-Path $projectRoot 'assets') -Force | Out-Null
Copy-Item -LiteralPath $webDist -Destination (Join-Path $projectRoot 'assets\www') -Recurse -Force
if (Test-Path -LiteralPath $buildDir) { Remove-Item -LiteralPath $buildDir -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $buildDir 'compiled') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $buildDir 'dex') -Force | Out-Null
New-Item -ItemType Directory -Path (Split-Path $Output -Parent) -Force | Out-Null

Write-Host '[1/6] aapt: 编译 manifest + res + assets'
& $aapt package -f -M (Join-Path $projectRoot 'AndroidManifest.xml') `
    -S (Join-Path $projectRoot 'res') -A (Join-Path $projectRoot 'assets') `
    -I $androidJar -F (Join-Path $buildDir 'base.apk')
if ($LASTEXITCODE -ne 0) { throw 'aapt failed' }

Write-Host '[2/6] javac'
$sources = Get-ChildItem -LiteralPath (Join-Path $projectRoot 'src') -Recurse -Filter '*.java' |
    ForEach-Object { $_.FullName }
$sourcesFile = Join-Path $buildDir 'sources.txt'
Set-Content -LiteralPath $sourcesFile -Value $sources -Encoding UTF8
$argFile = '@' + $sourcesFile
& javac -encoding UTF-8 -source 8 -target 8 -classpath $androidJar `
    -d (Join-Path $buildDir 'compiled') $argFile
if ($LASTEXITCODE -ne 0) { throw 'javac failed' }

Write-Host '[3/6] d8'
$classFiles = Get-ChildItem -LiteralPath (Join-Path $buildDir 'compiled') -Recurse -Filter '*.class' |
    ForEach-Object { $_.FullName }
& $d8 --release --lib $androidJar --min-api 21 --output (Join-Path $buildDir 'dex') @classFiles
if ($LASTEXITCODE -ne 0) { throw 'd8 failed' }

Write-Host '[4/6] 打包 classes.dex'
Copy-Item -LiteralPath (Join-Path $buildDir 'base.apk') -Destination (Join-Path $buildDir 'unsigned.apk') -Force
& jar uf (Join-Path $buildDir 'unsigned.apk') -C (Join-Path $buildDir 'dex') classes.dex
if ($LASTEXITCODE -ne 0) { throw 'jar update failed' }

Write-Host '[5/6] zipalign'
& $zipalign -f 4 (Join-Path $buildDir 'unsigned.apk') (Join-Path $buildDir 'aligned.apk')
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed' }

Write-Host '[6/6] 签名'
if (-not (Test-Path -LiteralPath $keystore)) {
    & keytool -genkeypair -keystore $keystore -storepass $ksPass -keypass $ksPass `
        -alias $keyAlias -keyalg RSA -keysize 2048 -validity 10000 `
        -dname 'CN=Teleprompter, OU=App, O=Teleprompter, L=Local, S=Local, C=CN'
    if ($LASTEXITCODE -ne 0) { throw 'keytool failed' }
}
& $apksigner sign --ks $keystore --ks-pass "pass:$ksPass" --ks-key-alias $keyAlias `
    --key-pass "pass:$ksPass" --out $Output (Join-Path $buildDir 'aligned.apk')
if ($LASTEXITCODE -ne 0) { throw 'apksigner sign failed' }
& $apksigner verify --print-certs $Output
if ($LASTEXITCODE -ne 0) { throw 'apksigner verify failed' }

Write-Host "APK: $Output"
