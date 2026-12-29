package app.xvideo;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class ClipStore {
    static final String NAME = "clips.db";
    static final String TIMEOUT = "PRAGMA busy_timeout=5000";
    static final int DEFAULT = 200;
    private static final String ORDER = " ORDER BY created DESC,id DESC";
    private final Sql db;

    ClipStore(Sql db) {
        this.db = db;
        db.exec("CREATE TABLE IF NOT EXISTS clips(id INTEGER PRIMARY KEY AUTOINCREMENT,"
            + "text TEXT NOT NULL UNIQUE,category TEXT NOT NULL DEFAULT '未分类',created INTEGER NOT NULL)");
        db.exec("PRAGMA user_version=1");
        Classifier.migrate(db);
    }

    static int clamp(int value) {
        return Math.max(10, Math.min(10000, value));
    }

    void add(String value, long now, int limit) {
        String text = value == null ? "" : value.trim();
        if (text.isEmpty()) return;
        String category = Classifier.category(text);
        db.transaction(() -> {
            db.exec("INSERT OR IGNORE INTO clips(text,created) VALUES(?,?)", text, now);
            db.exec("UPDATE clips SET created=?,category=? WHERE text=?", now, category, text);
            prune(limit);
        });
    }

    void prune(int limit) {
        db.exec("DELETE FROM clips WHERE id NOT IN (SELECT id FROM clips" + ORDER + " LIMIT ?)", clamp(limit));
    }

    boolean delete(long id) {
        boolean[] removed = {false};
        db.transaction(() -> {
            db.exec("DELETE FROM clips WHERE id=?", id);
            db.rows("SELECT changes()", row -> removed[0] = "1".equals(row[0]));
        });
        return removed[0];
    }

    String fingerprint() {
        StringBuilder value = new StringBuilder();
        db.rows("SELECT count(*),coalesce(max(created),0),coalesce(sum(id),0) FROM clips",
            row -> value.append(String.join(":", row)));
        return value.toString();
    }

    static final class Clip {
        final long id, created;
        final String text, category;
        final Set<String> xIds;

        Clip(String[] row) {
            id = Long.parseLong(row[0]);
            text = row[1];
            category = row[2];
            created = Long.parseLong(row[3]);
            xIds = XLinks.ids(text);
        }
    }

    static final class Page {
        final Map<String, Integer> counts = new LinkedHashMap<>();
        final List<Clip> items = new ArrayList<>();
        final String query, category;
        final int limit;
        String fingerprint;

        Page(String query, String category, int limit) {
            for (String name : new String[]{"全部", "链接", "号码", "文字"}) counts.put(name, 0);
            this.query = query == null ? "" : query;
            this.category = counts.containsKey(category) ? category : "全部";
            this.limit = limit == 0 ? 80 : Math.min(10000, Math.max(1, limit));
        }

        int total() { return counts.get(category); }
    }

    Page query(String query, String category, int limit) {
        Page page = new Page(query, category, limit);
        String where = " WHERE instr(lower(text),lower(?)) > 0";
        // Count and read one consistent snapshot, even as the reader adds clips.
        db.transaction(() -> {
            page.fingerprint = fingerprint();
            db.rows("SELECT category,count(*) FROM clips" + where + " GROUP BY category", row -> {
                int n = Integer.parseInt(row[1]);
                page.counts.put(row[0], n);
                page.counts.put("全部", page.counts.get("全部") + n);
            }, page.query);
            db.rows("SELECT id,text,category,created FROM clips" + where
                + " AND (?='全部' OR category=?)" + ORDER + " LIMIT ?", row -> page.items.add(new Clip(row)),
                page.query, page.category, page.category, Integer.toString(page.limit));
        });
        return page;
    }

    static final class Links {
        int totalClips;
        final Map<String, Clip> newest = new LinkedHashMap<>();
    }

    Links links() {
        Links links = new Links();
        db.rows("SELECT id,text,category,created FROM clips" + ORDER, row -> {
            links.totalClips++;
            Clip clip = new Clip(row);
            for (String id : clip.xIds) links.newest.putIfAbsent(id, clip);
        });
        return links;
    }
}
