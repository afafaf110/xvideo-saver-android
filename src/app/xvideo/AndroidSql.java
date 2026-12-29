package app.xvideo;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.Build;

import java.io.File;
import java.util.function.Consumer;

final class AndroidSql implements Sql, AutoCloseable {
    private final SQLiteDatabase db;
    private final Runnable repair;

    AndroidSql(File file, Runnable repair) {
        this.repair = repair;
        db = SQLiteDatabase.openDatabase(file.getPath(), null,
            SQLiteDatabase.CREATE_IF_NECESSARY | SQLiteDatabase.ENABLE_WRITE_AHEAD_LOGGING);
        try {
            db.enableWriteAheadLogging();
            repair.run();
            if (Build.VERSION.SDK_INT >= 30) db.execPerConnectionSQL(ClipStore.TIMEOUT, null);
            // This PRAGMA returns a row. Force execution even on API 26–29.
            rows(ClipStore.TIMEOUT, row -> {});
        } catch (RuntimeException e) {
            db.close();
            throw e;
        }
    }

    public void exec(String sql, Object... args) {
        try {
            if (args.length == 0) db.execSQL(sql);
            else db.execSQL(sql, args);
        } finally {
            if (!db.inTransaction()) repair.run();
        }
    }

    public void rows(String sql, Consumer<String[]> visit, String... args) {
        try (Cursor cursor = db.rawQuery(sql, args)) {
            while (cursor.moveToNext()) {
                String[] row = new String[cursor.getColumnCount()];
                for (int i = 0; i < row.length; i++) row[i] = cursor.getString(i);
                visit.accept(row);
            }
        }
    }

    public void transaction(Runnable action) {
        db.beginTransactionNonExclusive();
        try {
            action.run();
            db.setTransactionSuccessful();
        } finally {
            try { db.endTransaction(); } finally { repair.run(); }
        }
    }

    public void close() {
        db.close();
    }
}
