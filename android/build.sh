#!/usr/bin/env bash
# 构建 APK（无 Gradle）：aapt + javac + d8 + zipalign + apksigner
# 默认把 ../dist（或 WEB_DIST）打进 assets/www，APK 变成离线内置包；
# 启动时自动发现局域网主机，找不到则用 EmbeddedServer 在本机启动服务端；
# 控制面板可搜索主机 / 手动输入 IP；长按画面可切换自动 / 手动 / 本机主机 / 离线单机。
set -euo pipefail
cd "$(dirname "$0")"

ANDROID_JAR="${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}"
BUILD_TOOLS="${BUILD_TOOLS:-/usr/lib/android-sdk/build-tools/29.0.3}"
D8_JAR="${D8_JAR:-/tmp/d8/d8.jar}"
KEYSTORE="${KEYSTORE:-teleprompter.keystore}"
KS_PASS="${KS_PASS:-teleprompter}"
KEY_ALIAS="${KEY_ALIAS:-teleprompter}"
KEY_PASS="${KEY_PASS:-teleprompter}"
OUT="${OUT:-dist-apk/telehelm.apk}"
if [ -z "${WEB_DIST:-}" ]; then
  if [ -d ../dist ]; then WEB_DIST=../dist
  elif [ -d ../teleprompter/dist ]; then WEB_DIST=../teleprompter/dist
  else WEB_DIST=../dist; fi
fi

AAPT="$BUILD_TOOLS/aapt"
ZIPALIGN="$BUILD_TOOLS/zipalign"

if [ ! -d "$WEB_DIST" ]; then
  echo "缺少前端产物: $WEB_DIST" >&2
  echo "请先在项目根目录执行 npm install && npm run build，再重新运行本脚本。" >&2
  exit 1
fi

rm -rf assets && mkdir -p assets && cp -r "$WEB_DIST" assets/www
echo "assets: $WEB_DIST -> assets/www"

rm -rf build && mkdir -p build/compiled build/dex "$(dirname "$OUT")" res

echo "[1/6] aapt: 编译 manifest + assets"
"$AAPT" package -f -M AndroidManifest.xml -S res -A assets -I "$ANDROID_JAR" -F build/base.apk

echo "[2/6] javac"
find src -name '*.java' -print > build/sources.txt
javac -encoding UTF-8 -source 8 -target 8 -classpath "$ANDROID_JAR" \
  -d build/compiled @build/sources.txt

echo "[3/6] d8"
java -cp "$D8_JAR" com.android.tools.r8.D8 --lib "$ANDROID_JAR" --min-api 21 \
  --output build/dex $(find build/compiled -name '*.class')

echo "[4/6] 打包 classes.dex"
python3 - <<'PY'
import shutil, zipfile
shutil.copy('build/base.apk', 'build/unsigned.apk')
with zipfile.ZipFile('build/unsigned.apk', 'a', zipfile.ZIP_DEFLATED) as z:
    z.write('build/dex/classes.dex', 'classes.dex')
PY

echo "[5/6] zipalign"
"$ZIPALIGN" -f 4 build/unsigned.apk build/aligned.apk

echo "[6/6] 签名"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$KEYSTORE" -storepass "$KS_PASS" -keypass "$KEY_PASS" \
    -alias "$KEY_ALIAS" -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Teleprompter, OU=App, O=Teleprompter, L=Local, S=Local, C=CN" >/dev/null
fi
apksigner sign --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" --ks-key-alias "$KEY_ALIAS" \
  --key-pass "pass:$KEY_PASS" --out "$OUT" build/aligned.apk

echo "APK: $OUT"
