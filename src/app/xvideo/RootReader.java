package app.xvideo;

import android.app.KeyguardManager;
import android.os.Process;
import android.os.IBinder;
import android.content.Context;
import java.io.FileDescriptor;
import java.util.Arrays;
import java.util.function.BooleanSupplier;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import android.util.Base64;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;

public final class RootReader {
    private static final String RUNNING = "运行中 · 事件监听";
    private final Path files, dbDir, database, enabled, pid, apk;
    private final int uid;
    private final byte[] appLabel;
    private volatile boolean stopping;

    private RootReader(String dir, int uid) throws Exception {
        files = new File(dir).toPath();
        this.uid = uid;
        if (uid < 10000 || Files.isSymbolicLink(files) || Os.stat(dir).st_uid != uid)
            throw new IOException("Invalid collector directory");
        appLabel = Os.getxattr(files.getParent().toString(), "security.selinux");
        dbDir = files.resolveSibling("databases");
        database = dbDir.resolve(ClipStore.NAME);
        enabled = files.resolve("enabled");
        pid = files.resolve("reader.pid");
        apk = new File(System.getenv("CLASSPATH")).toPath();
    }

    private void permissions(Path path, int mode) {
        try {
            if (Files.isSymbolicLink(path)) throw new SecurityException("Unexpected symbolic link");
            Os.chown(path.toString(), uid, uid);
            Os.chmod(path.toString(), mode);
            // Root-created WAL and status files may lack the app's SELinux categories.
            if (!Arrays.equals(appLabel, Os.getxattr(path.toString(), "security.selinux"))) {
                Os.setxattr(path.toString(), "security.selinux", appLabel, 0);
            }
        } catch (ErrnoException e) {
            if (e.errno != OsConstants.ENOENT) throw new IllegalStateException(e);
        }
    }

    private void repair() {
        permissions(dbDir, 0750);
        for (String suffix : new String[]{"", "-wal", "-shm", "-journal"}) {
            permissions(dbDir.resolve(ClipStore.NAME + suffix), 0660);
        }
    }

    private void write(Path path, String text) throws IOException {
        Files.write(path, text.getBytes(StandardCharsets.UTF_8), StandardOpenOption.WRITE,
            StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING, LinkOption.NOFOLLOW_LINKS);
        permissions(path, 0644);
    }

    private void status(String text) throws IOException {
        Path temp = files.resolve("status.tmp");
        write(temp, text);
        Files.move(temp, files.resolve("status"), java.nio.file.StandardCopyOption.ATOMIC_MOVE);
    }

    private int limit() {
        try {
            String value = new String(Files.readAllBytes(files.resolve("limit")), StandardCharsets.UTF_8);
            return ClipStore.clamp(Integer.parseInt(value.trim()));
        } catch (IOException | NumberFormatException missing) {
            return ClipStore.DEFAULT;
        }
    }

    private boolean valid(Object inode) {
        try {
            return Files.isRegularFile(enabled) && Files.isRegularFile(apk)
                && inode.equals(Files.getAttribute(database, "unix:ino", LinkOption.NOFOLLOW_LINKS));
        } catch (IOException e) {
            return false;
        }
    }

    private void stop(java.lang.Process child) {
        stopping = true;
        try { child.getOutputStream().close(); } catch (IOException closed) {}
        child.destroy();
    }

    private static BooleanSupplier lockState(Context context) throws Exception {
        try {
            KeyguardManager manager = context.getSystemService(KeyguardManager.class);
            if (manager != null) return manager::isKeyguardLocked;
        } catch (IllegalStateException missingMemory) {
            // Standalone app_process on Android 17 has no ApplicationSharedMemory.
            // Query the same window service directly in that case.
        }
        Object binder = Class.forName("android.os.ServiceManager")
            .getMethod("getService", String.class).invoke(null, "window");
        Object window = Class.forName("android.view.IWindowManager$Stub")
            .getMethod("asInterface", IBinder.class).invoke(null, binder);
        java.lang.reflect.Method query = Class.forName("android.view.IWindowManager").getMethod("isKeyguardLocked");
        return () -> {
            try { return (boolean) query.invoke(window); }
            catch (ReflectiveOperationException | RuntimeException unavailable) { return true; }
        };
    }

    private String listenerLog() throws ErrnoException {
        // UID 1000 cannot create files under /data/local/tmp. Only grant it the new log.
        String path = files.getParent().endsWith("app.xvideo.saver.qa")
            ? "/data/local/tmp/xvideo-qa-clip-listener-error.log" : "/data/local/tmp/xvideo-clip-listener-error.log";
        try {
            FileDescriptor log = Os.open(path, OsConstants.O_CREAT | OsConstants.O_EXCL
                | OsConstants.O_WRONLY | OsConstants.O_NOFOLLOW, 0600);
            try { Os.fchown(log, 1000, 1000); }
            finally { Os.close(log); }
        } catch (ErrnoException e) {
            if (e.errno != OsConstants.EEXIST) throw e;
            android.system.StructStat info = Os.lstat(path);
            if (info.st_uid != 1000 || !OsConstants.S_ISREG(info.st_mode)) return "/dev/null";
        }
        return path;
    }

    private void listen(ClipStore store, BooleanSupplier locked) throws Exception {
        Object inode = Files.getAttribute(database, "unix:ino", LinkOption.NOFOLLOW_LINKS);
        if (!valid(inode)) return;
        status("正在注册复制事件");
        String command = "CLASSPATH=" + Collector.quote(apk.toString())
            + " exec app_process /system/bin app.xvideo.SystemReader 2>" + listenerLog();
        java.lang.Process child = new ProcessBuilder("su", "1000", "-c", command)
            .redirectError(ProcessBuilder.Redirect.INHERIT).start();
        Thread watchdog = new Thread(() -> {
            try {
                while (!stopping && child.isAlive() && valid(inode)) Thread.sleep(1500);
            } catch (InterruptedException done) {
                Thread.currentThread().interrupt();
            } finally {
                if (!stopping) stop(child);
            }
        }, "collector-watchdog");
        watchdog.setDaemon(true);
        watchdog.start();
        try (BufferedReader input = new BufferedReader(new InputStreamReader(child.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while (!stopping && (line = input.readLine()) != null && valid(inode)) {
                if ("READY".equals(line)) {
                    status(RUNNING);
                    continue;
                }
                if (locked.getAsBoolean()) {
                    status("锁屏暂停");
                    continue;
                }
                try {
                    String text = new String(Base64.decode(line, Base64.NO_WRAP), StandardCharsets.UTF_8).trim();
                    if (!text.isEmpty() && !stopping && valid(inode)) {
                        store.add(text, System.currentTimeMillis(), limit());
                        status(RUNNING);
                    }
                } catch (IllegalArgumentException invalid) {
                    System.err.println("Invalid listener event");
                }
            }
        } catch (IOException closed) {
            // destroy() interrupts a concurrent readLine() when the watchdog stops us.
            if (!stopping) throw closed;
        } finally {
            stop(child);
            watchdog.interrupt();
        }
    }

    private void run() throws Exception {
        // The UI and the boot script can notice enablement at exactly the same time.
        try (FileChannel channel = FileChannel.open(files.resolve("reader.lock"), StandardOpenOption.CREATE,
                StandardOpenOption.WRITE, LinkOption.NOFOLLOW_LINKS);
             FileLock singleton = channel.tryLock()) {
            if (singleton == null || !Files.isRegularFile(enabled)) return;
            try {
                write(pid, Integer.toString(Process.myPid()));
                BooleanSupplier lock = lockState(SystemReader.systemContext());
                Files.createDirectories(dbDir);
                repair();
                try (AndroidSql sql = new AndroidSql(database.toFile(), this::repair)) {
                    listen(new ClipStore(sql), lock);
                } finally {
                    repair();
                }
            } finally {
                try { status(Files.exists(enabled) ? "采集退出，等待守护恢复" : "已停止"); }
                finally { Files.deleteIfExists(pid); }
            }
        }
    }

    public static void main(String[] args) throws Exception {
        new RootReader(args[0], Integer.parseInt(args[1])).run();
    }
}
