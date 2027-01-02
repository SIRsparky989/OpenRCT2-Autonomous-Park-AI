#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
: "${SDK:?Set Android SDK path}"
TOOLS="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"
mkdir -p build/classes build/dex build/deps build/extra
BASE=https://repo.maven.apache.org/maven2/wang/harlon/quickjs
VER=3.2.3
curl --fail --silent --show-error --location "$BASE/wrapper-android/$VER/wrapper-android-$VER.aar" -o build/deps/android.aar
curl --fail --silent --show-error --location "$BASE/wrapper-java/$VER/wrapper-java-$VER.jar" -o build/deps/java.jar
unzip -o -q build/deps/android.aar -d build/deps/aar
test -f build/deps/aar/classes.jar
find src -name '*.java' -print0 | xargs -0 javac -encoding UTF-8 -source 8 -target 8 -cp "$PLATFORM:build/deps/aar/classes.jar:build/deps/java.jar" -d build/classes
"$TOOLS/d8" --min-api 26 --lib "$PLATFORM" --output build/dex build/deps/aar/classes.jar build/deps/java.jar $(find build/classes -name '*.class')
"$TOOLS/aapt" package -f -M AndroidManifest.xml -I "$PLATFORM" -A assets -F build/unsigned.apk
cp build/dex/classes*.dex build/extra/
mkdir -p build/extra/lib
cp -R build/deps/aar/jni/* build/extra/lib/
test -f build/extra/lib/arm64-v8a/libquickjs-android-wrapper.so
(cd build/extra && "$TOOLS/aapt" add ../unsigned.apk $(find . -type f | sed 's|^./||'))
"$TOOLS/zipalign" -f -p 4 build/unsigned.apk build/aligned.apk
keytool -genkeypair -keystore build/test-signing.jks -storepass android -keypass android -alias test -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=Park AI External Engine Test"
"$TOOLS/apksigner" sign --ks build/test-signing.jks --ks-key-alias test --ks-pass pass:android --key-pass pass:android --out build/Park-AI-External-Engine-v0.48.2.apk build/aligned.apk
"$TOOLS/apksigner" verify --verbose --print-certs build/Park-AI-External-Engine-v0.48.2.apk
"$TOOLS/aapt" dump badging build/Park-AI-External-Engine-v0.48.2.apk
