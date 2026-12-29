package app.xvideo;

import android.app.DownloadManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;

import java.util.HashSet;
import java.util.Map;
import java.util.Set;

final class Downloads {
    private final DownloadManager manager;
    private final SharedPreferences prefs;

    Downloads(Context context) {
        manager = context.getSystemService(DownloadManager.class);
        prefs = context.getSharedPreferences("downloads", Context.MODE_PRIVATE);
    }

    String enqueue(String key, String url, String name) {
        if (!XLinks.validDownload(key, url, name)) throw new IllegalArgumentException();
        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url))
            .setTitle(name).setMimeType("video/mp4")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalPublicDir(Environment.DIRECTORY_PICTURES, "Gallery/owner/X视频/" + name);
        String token = Long.toString(manager.enqueue(request));
        prefs.edit().putString("token_" + key, token).apply();
        return token;
    }

    static final class Progress {
        static final Progress DONE = new Progress("done", 100, "已保存");
        static final Progress FAILED = new Progress("failed", 0, "失败");
        static final Progress WAITING = new Progress("pending", 0, "等待中");
        final String state, label;
        final int percent;

        Progress(String state, int percent, String label) {
            this.state = state;
            this.percent = percent;
            this.label = label;
        }
    }

    Progress check(String key, String token) {
        if (!XLinks.validKey(key) || !XLinks.validId(token)
                || !token.equals(prefs.getString("token_" + key, ""))) return Progress.FAILED;
        try (Cursor cursor = manager.query(new DownloadManager.Query().setFilterById(Long.parseLong(token)))) {
            if (cursor == null || !cursor.moveToFirst()) return Progress.FAILED;
            switch (cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))) {
                case DownloadManager.STATUS_SUCCESSFUL:
                    prefs.edit().putBoolean("done_" + key, true).apply();
                    return Progress.DONE;
                case DownloadManager.STATUS_FAILED:
                    return Progress.FAILED;
                case DownloadManager.STATUS_RUNNING:
                    long copied = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                    long size = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                    int percent = size <= 0 ? 0 : (int) Math.max(0, Math.min(100, copied * 100.0 / size));
                    return new Progress("running", percent, percent + "%");
                default:
                    return Progress.WAITING;
            }
        } catch (RuntimeException e) {
            return Progress.FAILED;
        }
    }

    boolean downloaded(String key) {
        return XLinks.validKey(key) && (prefs.getBoolean("done_" + key, false)
            || check(key, prefs.getString("token_" + key, "")) == Progress.DONE);
    }

    Set<String> tweetIds() {
        Set<String> ids = new HashSet<>();
        Map<String, ?> entries = prefs.getAll();
        for (String pref : entries.keySet()) {
            if (!pref.startsWith("done_") && !pref.startsWith("token_")) continue;
            String key = pref.substring(pref.indexOf('_') + 1);
            if (!XLinks.validKey(key)) continue;
            String id = key.substring(0, key.indexOf('_'));
            if (!ids.contains(id) && downloaded(key)) ids.add(id);
        }
        return ids;
    }
}
