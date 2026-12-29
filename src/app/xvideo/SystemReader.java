package app.xvideo;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Looper;
import android.util.Base64;

import java.nio.charset.StandardCharsets;

public final class SystemReader {
    static Context systemContext() throws ReflectiveOperationException {
        Looper.prepareMainLooper();
        Class<?> type = Class.forName("android.app.ActivityThread");
        Object thread = type.getMethod("systemMain").invoke(null);
        return (Context) type.getMethod("getSystemContext").invoke(thread);
    }

    private static void send(String line) {
        System.out.println(line);
        System.out.flush();
        if (System.out.checkError()) System.exit(0);
    }

    public static void main(String[] args) throws Exception {
        ClipboardManager clipboard = systemContext().getSystemService(ClipboardManager.class);
        clipboard.addPrimaryClipChangedListener(() -> {
            try {
                ClipData data = clipboard.getPrimaryClip();
                if (data == null || data.getItemCount() == 0) return;
                CharSequence value = data.getItemAt(0).getText();
                if (value == null || value.toString().trim().isEmpty()) return;
                send(Base64.encodeToString(value.toString().getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP));
            } catch (RuntimeException failure) {
                System.err.println("Clipboard event unavailable");
            }
        });
        // RootReader owns the other end of stdin. Do not outlive it if su forks.
        Thread parent = new Thread(() -> {
            try { while (System.in.read() != -1) {} }
            catch (java.io.IOException closed) { /* pipe closed */ }
            System.exit(0);
        }, "reader-parent");
        parent.setDaemon(true);
        parent.start();
        send("READY");
        Looper.loop();
    }
}
