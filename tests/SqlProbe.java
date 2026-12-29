package app.xvideo;

import java.io.File;

/** Standalone Android SQLite smoke test using a fresh temporary directory. */
public final class SqlProbe {
    public static void main(String[] args) throws Exception {
        try { test(args); }
        catch (Throwable failure) { failure.printStackTrace(System.out); System.out.flush(); System.exit(1); }
    }

    private static void test(String[] args) throws Exception {
        File db = new File(args[0], "probe.db");
        if (db.exists()) throw new IllegalStateException("Expected an empty QA folder");
        try (AndroidSql writer = new AndroidSql(db, () -> {})) {
            ClipStore store = new ClipStore(writer);
            store.add("123", 7, 10);
            try (AndroidSql reader = new AndroidSql(db, () -> {})) {
                ClipStore view = new ClipStore(reader);
                reader.rows("PRAGMA journal_mode", r -> { if (!"wal".equals(r[0])) throw new AssertionError(r[0]); });
                reader.rows("PRAGMA busy_timeout", r -> { if (!"5000".equals(r[0])) throw new AssertionError(r[0]); });
                writer.transaction(() -> writer.rows("PRAGMA busy_timeout", r -> {
                    if (!"5000".equals(r[0])) throw new AssertionError(r[0]);
                }));
                store.add("123 ", 8, 10);
                if (!"1:8:1".equals(view.fingerprint())) throw new AssertionError();
                if (view.query("", "号码", 80).total() != 1 || !view.delete(1)) throw new AssertionError();
                if (!"0:0:0".equals(store.fingerprint())) throw new AssertionError();
            }
        }
        System.out.println("PASS Android SQLite WAL, 5000ms reader/writer timeout, add, dedup, query and delete");
    }
}
