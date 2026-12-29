#!/usr/bin/env bash
# Offline Android build: aapt2 -> javac -> d8 -> zipalign -> apksigner.
set -euo pipefail
cd "$(dirname "$0")"
umask 077

SDK=${SDK:-/path/to/android-sdk}
ANDROID_JAR=${ANDROID_JAR:-$SDK/platform/android.jar}
BUILD_TOOLS=${BUILD_TOOLS:-$SDK/build-tools}
AAPT2=${AAPT2:-aapt2}
ZIPALIGN=${ZIPALIGN:-zipalign}
JAVA_HOME=${JAVA_HOME:-}
if [[ -n "$JAVA_HOME" ]]; then
    export PATH="$JAVA_HOME/bin:$PATH"
fi

mkdir -p build
tmp=$(mktemp -d build/work.XXXXXX)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp"/{classes,dex,gen}

manifest=AndroidManifest.xml
output=build/xvideo-saver.apk
sources=(src/app/xvideo/*.java)
if [[ $# == 1 && "$1" == --qa ]]; then
    manifest="$tmp/AndroidManifest.xml"
    output=build/xvideo-saver-qa.apk
    sources+=(tests/Smoke.java tests/ResolverTest.java)
    sed -e '/<\/manifest>/i\    <instrumentation android:name="app.xvideo.Smoke" android:targetPackage="app.xvideo.saver.qa"/>' \
        -e 's/package="app.xvideo.saver"/package="app.xvideo.saver.qa"/' \
        -e 's/android:label="X 视频"/android:label="X 视频 QA"/' AndroidManifest.xml > "$manifest"
elif [[ $# != 0 ]]; then
    echo 'usage: build.sh [--qa]' >&2
    exit 2
fi

for file in assets/{index.html,app.js,styles.css} res/drawable/icon.xml; do
    [[ -s "$file" ]] || { echo "Missing $file" >&2; exit 1; }
done

"$AAPT2" compile --dir res -o "$tmp/res.zip"
"$AAPT2" link -I "$ANDROID_JAR" -A assets -o "$tmp/base.apk" --manifest "$manifest" --java "$tmp/gen" "$tmp/res.zip"
javac -nowarn -encoding UTF-8 --release 11 -classpath "$ANDROID_JAR" -d "$tmp/classes" "${sources[@]}"
jar cf "$tmp/classes.jar" -C "$tmp/classes" .
"$BUILD_TOOLS/d8" --lib "$ANDROID_JAR" --min-api 26 --output "$tmp/dex" "$tmp/classes.jar"

python3 - "$tmp" <<'PY'
import pathlib, sys, zipfile
work = pathlib.Path(sys.argv[1])
with zipfile.ZipFile(work / 'base.apk', 'a') as apk:
    apk.write(work / 'dex/classes.dex', 'classes.dex', zipfile.ZIP_DEFLATED)
PY

"$ZIPALIGN" -p -f 4 "$tmp/base.apk" "$tmp/aligned.apk"

# Local test identity only. An existing release keystore is used only when
# explicitly provided by the caller (password arguments may use env:VAR).
if [[ -n "${XV_KEYSTORE:-}" ]]; then
    : "${XV_KEY_ALIAS:?Set XV_KEY_ALIAS for the provided keystore}"
    : "${XV_KS_PASS:?Set XV_KS_PASS for the provided keystore}"
    KS=$XV_KEYSTORE
    ALIAS=$XV_KEY_ALIAS
    STORE_PASS=$XV_KS_PASS
    KEY_PASS=${XV_KEY_PASS:-$XV_KS_PASS}
else
    KS="build/local-test.p12"
    ALIAS=xvideo-local-test
    STORE_PASS=pass:local-test-only
    KEY_PASS=$STORE_PASS
    if [[ ! -f "$KS" ]]; then
        keytool -genkeypair -storetype PKCS12 -keystore "$KS" -alias "$ALIAS" \
            -storepass local-test-only -keyalg RSA -keysize 2048 -validity 10000 \
            -dname 'CN=X Video Local Test' >/dev/null
    fi
fi

"$BUILD_TOOLS/apksigner" sign --ks "$KS" --ks-key-alias "$ALIAS" \
    --ks-pass "$STORE_PASS" --key-pass "$KEY_PASS" --v4-signing-enabled false \
    --out "$tmp/signed.apk" "$tmp/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose "$tmp/signed.apk"

python3 - "$tmp/signed.apk" <<'PY'
import sys, zipfile, pathlib
with zipfile.ZipFile(sys.argv[1]) as apk:
    assert apk.testzip() is None and apk.read('classes.dex').startswith(b'dex\n')
    for name in ('assets/index.html', 'assets/styles.css', 'assets/app.js'):
        assert apk.read(name) == pathlib.Path(name).read_bytes(), name
PY

mv "$tmp/signed.apk" "$output"
echo "$output"
