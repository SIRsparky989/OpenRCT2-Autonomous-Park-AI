#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
: "${SDK:?Set ANDROID_SDK_ROOT or ANDROID_HOME}"
TOOLS="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"
test -f "$PLATFORM"
mkdir -p build/classes build/dex
find src -name '*.java' -print0 | xargs -0 javac -encoding UTF-8 -source 8 -target 8 -cp "$PLATFORM" -d build/classes
"$TOOLS/d8" --min-api 26 --lib "$PLATFORM" --output build/dex $(find build/classes -name '*.class')
"$TOOLS/aapt" package -f -M AndroidManifest.xml -I "$PLATFORM" -F build/unsigned.apk
(cd build/dex && "$TOOLS/aapt" add ../unsigned.apk classes.dex)
"$TOOLS/zipalign" -f -p 4 build/unsigned.apk build/aligned.apk
if [[ ! -f build/test-signing.jks ]]; then
  keytool -genkeypair -keystore build/test-signing.jks -storepass android -keypass android -alias test -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=Park AI ACE Local Worker Test"
fi
"$TOOLS/apksigner" sign --ks build/test-signing.jks --ks-key-alias test --ks-pass pass:android --key-pass pass:android --out build/Park-AI-Calculation-Engine-v0.47.2.apk build/aligned.apk
"$TOOLS/apksigner" verify --verbose --print-certs build/Park-AI-Calculation-Engine-v0.47.2.apk
"$TOOLS/aapt" dump badging build/Park-AI-Calculation-Engine-v0.47.2.apk
