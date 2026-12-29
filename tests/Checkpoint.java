package app.xvideo;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.File;

/** Maintenance CLI only, never packaged in either APK. Use after all writers are stopped. */
public final class Checkpoint {
    public static void main(String[] args) {
        try {
            File file = new File(args[0]);
            if (!file.isFile() || !file.getName().equals("clips.db")) throw new IllegalArgumentException();
            try (SQLiteDatabase db = SQLiteDatabase.openDatabase(file.getPath(), null,
                    SQLiteDatabase.OPEN_READWRITE | SQLiteDatabase.ENABLE_WRITE_AHEAD_LOGGING)) {
                try (Cursor c = db.rawQuery("PRAGMA wal_checkpoint(TRUNCATE)", null)) {
                    if (!c.moveToFirst() || c.getInt(0) != 0 || c.getInt(1) != 0 || c.getInt(2) != 0)
                        throw new IllegalStateException("checkpoint busy");
                }
                if (!db.isDatabaseIntegrityOk()) throw new IllegalStateException("integrity check failed");
                try (Cursor c = db.rawQuery("SELECT count(*) FROM clips", null)) {
                    if (!c.moveToFirst()) throw new IllegalStateException();
                    System.out.println("PASS checkpoint 0/0/0, integrity ok, clips=" + c.getLong(0));
                }
            }
        } catch (Throwable e) {
            System.out.println("FAIL " + e.getClass().getSimpleName());
            System.exit(1);
        }
    }
}
