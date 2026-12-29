#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(rootrun 'id -u') == 0 ]]
rootrun "instrument=1
$(cat tests/android-env.sh tests/reader-qa.sh)" | tee build/instrument.log
grep -q 'result=PASS' build/instrument.log
grep -q 'PASS reader' build/instrument.log
