#!/system/bin/sh
while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 5; done
# A minimal boot shell may not inherit zygote's runtime environment.
if [ -z "$BOOTCLASSPATH" ] && [ -r /data/system/environ/classpath ]; then
    export ANDROID_ROOT=/system ANDROID_ASSETS=/system/app ANDROID_DATA=/data ANDROID_STORAGE=/storage
    export ANDROID_ART_ROOT=/apex/com.android.art ANDROID_I18N_ROOT=/apex/com.android.i18n
    export ANDROID_TZDATA_ROOT=/apex/com.android.tzdata
    while read -r directive name value; do
        case "$name" in BOOTCLASSPATH|DEX2OATBOOTCLASSPATH) export "$name=$value";; esac
    done </data/system/environ/classpath
fi
base=/data/user/0/app.xvideo.saver
reader_alive() {
    pid=
    read -r pid 2>/dev/null < "$base/files/reader.pid" || [ -n "$pid" ] || return 1
    case "$pid" in ""|0|*[!0-9]*) return 1;; esac
    kill -0 "$pid" 2>/dev/null || return 1
    # A reboot can leave a stale PID pointing to an unrelated process.
    { read -r -d '' bin && read -r -d '' dir && read -r -d '' cls; } 2>/dev/null < "/proc/$pid/cmdline" || return 1
    [ "$cls" = app.xvideo.RootReader ]
}
while true; do
    if [ -f "$base/files/enabled" ] && ! reader_alive; then
        # Binder cannot accept a stderr fd for a private root-owned log file.
        apk=$(pm path app.xvideo.saver 2>/dev/null | head -1 | cut -d: -f2)
        uid=$(stat -c %u "$base")
        if [ -f "$apk" ] && [ -n "$uid" ] && [ -f "$base/files/enabled" ] && ! reader_alive; then
            if [ ! -L "$base/files" ] && [ ! -L "$base/files/reader.log" ]; then
                CLASSPATH="$apk" app_process /system/bin app.xvideo.RootReader "$base/files" "$uid" \
                    </dev/null >"$base/files/reader.log" 2>&1 &
            fi
        fi
    fi
    sleep 15
done
