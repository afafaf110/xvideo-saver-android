#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
AAPT2=${AAPT2:-aapt2}
file=build/xvideo-saver-qa.apk
"$AAPT2" dump badging "$file" | grep -F "package: name='app.xvideo.saver.qa'"
adb install -r "$file"
adb shell pm path app.xvideo.saver.qa
