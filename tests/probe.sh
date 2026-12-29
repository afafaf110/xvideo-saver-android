#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
SDK=${SDK:-/path/to/android-sdk}
ANDROID_JAR=${ANDROID_JAR:-$SDK/platform/android.jar}
BUILD_TOOLS=${BUILD_TOOLS:-$SDK/build-tools}
if [[ -n "${JAVA_HOME:-}" ]]; then
    export PATH="$JAVA_HOME/bin:$PATH"
fi
mkdir -p build
tmp=$(mktemp -d build/probe.XXXXXX)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/classes"
javac --release 11 -cp "$ANDROID_JAR" -d "$tmp/classes" src/app/xvideo/{Classifier,XLinks,Sql,AndroidSql,ClipStore}.java tests/SqlProbe.java
jar cf "$tmp/classes.jar" -C "$tmp/classes" .
"$BUILD_TOOLS/d8" --lib "$ANDROID_JAR" --min-api 26 --output "$tmp/test.jar" "$tmp/classes.jar"
adb push "$tmp/test.jar" /data/local/tmp/xvideo-sqlprobe.jar >/dev/null
adb shell 'set -e
trap "rm -f /data/local/tmp/xvideo-sqlprobe.jar" EXIT
d=$(mktemp -d /data/local/tmp/xvideo-qa.XXXXXX)
trap "rm -rf \"$d\" /data/local/tmp/xvideo-sqlprobe.jar" EXIT
CLASSPATH=/data/local/tmp/xvideo-sqlprobe.jar app_process /system/bin app.xvideo.SqlProbe "$d" 2>&1' | tee "$tmp/result"
grep -q '^PASS Android SQLite' "$tmp/result"
