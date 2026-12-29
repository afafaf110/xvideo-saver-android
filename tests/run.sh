#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
if [[ -n "${JAVA_HOME:-}" ]]; then
    export PATH="$JAVA_HOME/bin:$PATH"
fi
mkdir -p build
tmp=$(mktemp -d build/tests.XXXXXX)
trap 'rm -rf "$tmp"' EXIT
jdbc=${SQLITE_JDBC:-$(find "${HOME:-/tmp}/.gradle/caches/modules-2/files-2.1/org.xerial/sqlite-jdbc" -name 'sqlite-jdbc-*.jar' -print -quit 2>/dev/null || true)}
[[ -f "$jdbc" ]] || { echo 'Set SQLITE_JDBC to the sqlite-jdbc jar path.' >&2; exit 1; }
if [[ -n "${SAMPLE_CLIPS_DB:-}" && -f "$SAMPLE_CLIPS_DB" ]]; then
    cp "$SAMPLE_CLIPS_DB" "$tmp/sample.db"
    chmod 600 "$tmp/sample.db"
fi
javac --release 11 -encoding UTF-8 -d "$tmp" src/app/xvideo/{Classifier,XLinks,ClipStore,Sql}.java tests/StoreTest.java
java -ea -cp "$tmp:$jdbc" app.xvideo.StoreTest "$tmp"
