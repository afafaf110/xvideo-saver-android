#!/system/bin/sh
set -e
base=/data/user/0/app.xvideo.saver.qa
apk=$(pm path app.xvideo.saver.qa | head -1 | cut -d: -f2)
uid=$(stat -c %u "$base")
cd "$base/files"
test -s "$apk" && test ! -e reader.pid && test ! -e enabled || exit 1
trap 'rm -f enabled' EXIT
touch enabled
chown "$uid:$uid" enabled
label=$(ls -Zd "$base" | awk '{print $1}')
chcon "$label" enabled
CLASSPATH="$apk" app_process /system/bin app.xvideo.RootReader "$base/files" "$uid" </dev/null >reader.log 2>&1 &
reader=$!
sleep 2
echo "QA reader PID $reader"
ls -lnZ ../databases/ reader.pid status
cat status
echo
kill -0 "$reader"
grep -q '运行中' status
test "$(cat reader.pid)" = "$reader"
for f in ../databases/clips.db ../databases/clips.db-shm ../databases/clips.db-wal; do
    test "$(stat -c %u:%g:%a "$f")" = "$uid:$uid:660"
    test "$(ls -Zd "$f" | awk '{print $1}')" = "$label"
done
if [ "$instrument" = 1 ]; then
    am instrument -w app.xvideo.saver.qa/app.xvideo.Smoke &
    runner=$!
    sleep 2
    if ! dumpsys activity activities | grep -q 'app.xvideo.saver.qa/app.xvideo.MainActivity'; then
        am start -W -n app.xvideo.saver.qa/app.xvideo.MainActivity
    fi
    wait "$runner"
    kill -0 "$reader"
else
    sleep 2
fi
rm -f enabled
sleep 3
wait "$reader"
test ! -e reader.pid
grep -q '已停止' status
if logcat -d --pid="$reader" -s AndroidRuntime:E SQLiteLog:E |grep -E 'FATAL EXCEPTION|SQLiteLog|crash'; then exit 1; fi
echo 'PASS reader READY, WAL permissions + SELinux, watchdog and shutdown'
