package app.xvideo;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.concurrent.TimeUnit;

final class Collector {
    private final Context context;
    private final SharedPreferences settings;
    private final File dir, enabled, status;

    Collector(Context context) {
        this.context = context;
        settings = context.getSharedPreferences("settings", Context.MODE_PRIVATE);
        dir = context.getFilesDir();
        enabled = new File(dir, "enabled");
        status = new File(dir, "status");
    }

    int limit() {
        return ClipStore.clamp(settings.getInt("limit", ClipStore.DEFAULT));
    }

    private void writeLimit(int limit) throws IOException {
        File temp = new File(dir, "limit.new");
        Files.write(temp.toPath(), Integer.toString(limit).getBytes(StandardCharsets.UTF_8));
        Files.move(temp.toPath(), new File(dir, "limit").toPath(), StandardCopyOption.ATOMIC_MOVE);
    }

    void setLimit(int value, ClipStore store) throws IOException {
        if (value != ClipStore.clamp(value)) throw new IllegalArgumentException();
        int old = limit();
        writeLimit(value);
        try {
            if (!settings.edit().putInt("limit", value).commit()) throw new IOException();
            store.prune(value);
        } catch (RuntimeException | IOException failure) {
            settings.edit().putInt("limit", old).commit();
            writeLimit(old);
            throw failure;
        }
    }

    boolean enabled() { return enabled.isFile(); }

    String toggle(boolean on) throws IOException {
        if (!on) {
            Files.deleteIfExists(enabled.toPath());
            return "已关闭自动收录，采集服务即将停止";
        }
        writeLimit(limit());
        enabled.createNewFile();
        String command = "CLASSPATH=" + quote(context.getPackageCodePath())
            + " nohup app_process /system/bin app.xvideo.RootReader " + quote(dir.getPath()) + " "
            + android.os.Process.myUid() + " </dev/null >" + quote(new File(dir, "reader.log").getPath()) + " 2>&1 &";
        try {
            Process process = new ProcessBuilder("su", "-c", command).start();
            if (!process.waitFor(2, TimeUnit.SECONDS)) process.destroy();
            else if (process.exitValue() == 0) return "已开启自动收录";
        } catch (IOException | SecurityException unavailable) {
            // The independent 15s service.d loop also observes files/enabled.
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        }
        return "已开启自动收录，后台守护将在约 15 秒内启动";
    }

    static String quote(String value) { return "'" + value.replace("'", "'\\''") + "'"; }

    Snapshot snapshot(String fingerprint) {
        String raw = "";
        try {
            raw = new String(Files.readAllBytes(status.toPath()), StandardCharsets.UTF_8);
        } catch (IOException absent) {
            // No status until the first reader launch.
        }
        return new Snapshot(enabled(), raw, fingerprint);
    }

    static final class Snapshot {
        final String rawStatus, fingerprint;
        final boolean enabled, running;

        Snapshot(boolean enabled, String raw, String fingerprint) {
            this.enabled = enabled;
            this.rawStatus = raw;
            this.fingerprint = fingerprint;
            running = enabled && (raw.contains("运行中") || raw.contains("锁屏暂停"));
        }

        boolean changed(Snapshot last) {
            return enabled != last.enabled || running != last.running || !rawStatus.equals(last.rawStatus)
                || !fingerprint.equals(last.fingerprint);
        }

        JSONObject json() throws JSONException {
            return new JSONObject().put("enabled", enabled).put("rawStatus", rawStatus)
                .put("running", running).put("fingerprint", fingerprint);
        }
    }
}
