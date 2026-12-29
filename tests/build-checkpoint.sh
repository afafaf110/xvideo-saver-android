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
tmp=$(mktemp -d build/tool.XXXXXX)
trap 'rm -rf "$tmp"' EXIT
javac --release 11 -cp "$ANDROID_JAR" -d "$tmp" tests/Checkpoint.java
"$BUILD_TOOLS/d8" --lib "$ANDROID_JAR" --min-api 26 --output "$tmp/checkpoint.jar" "$tmp/app/xvideo/Checkpoint.class"
mv "$tmp/checkpoint.jar" build/checkpoint.jar
