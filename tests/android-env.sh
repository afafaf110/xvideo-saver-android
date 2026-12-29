# rootrun has a minimal environment. Supply Android runtime variables for app_process.
export ANDROID_ROOT=/system ANDROID_ASSETS=/system/app ANDROID_DATA=/data ANDROID_STORAGE=/storage
export ANDROID_ART_ROOT=/apex/com.android.art ANDROID_I18N_ROOT=/apex/com.android.i18n
export ANDROID_TZDATA_ROOT=/apex/com.android.tzdata
while read -r directive name value; do
    case "$name" in BOOTCLASSPATH|DEX2OATBOOTCLASSPATH) export "$name=$value";; esac
done </data/system/environ/classpath
