package app.xvideo;

import java.io.File;
import java.sql.*;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

public final class StoreTest {
    static final class Jdbc implements Sql, AutoCloseable {
        final Connection db;
        Jdbc(File file) throws SQLException {
            db = DriverManager.getConnection("jdbc:sqlite:" + file.getAbsolutePath());
            exec("PRAGMA journal_mode=WAL");
            exec(ClipStore.TIMEOUT);
            assert scalar("PRAGMA busy_timeout").equals("5000");
            assert scalar("PRAGMA journal_mode").equals("wal");
        }

        public void exec(String sql, Object... args) {
            try (PreparedStatement statement = db.prepareStatement(sql)) {
                for (int i = 0; i < args.length; i++) statement.setObject(i + 1, args[i]);
                statement.execute();
            } catch (SQLException e) { throw new IllegalStateException(e); }
        }

        public void rows(String sql, Consumer<String[]> visit, String... args) {
            try (PreparedStatement statement = db.prepareStatement(sql)) {
                for (int i = 0; i < args.length; i++) statement.setString(i + 1, args[i]);
                try (ResultSet rows = statement.executeQuery()) {
                    while (rows.next()) {
                        String[] row = new String[rows.getMetaData().getColumnCount()];
                        for (int i = 0; i < row.length; i++) row[i] = rows.getString(i + 1);
                        visit.accept(row);
                    }
                }
            } catch (SQLException e) { throw new IllegalStateException(e); }
        }

        String scalar(String sql) {
            StringBuilder result = new StringBuilder();
            rows(sql, row -> result.append(row[0]));
            return result.toString();
        }

        public void transaction(Runnable action) {
            try {
                db.setAutoCommit(false);
                try { action.run(); db.commit(); }
                catch (RuntimeException e) { db.rollback(); throw e; }
                finally { db.setAutoCommit(true); }
            } catch (SQLException e) { throw new IllegalStateException(e); }
        }

        public void close() throws SQLException { db.close(); }
    }

    static void validate() {
        for (String s : List.of("www.site", "FTP://foo", "abc.dev?x", "看 https://x.com/", "a-b.co.uk"))
            assert "链接".equals(Classifier.category(s));
        for (String s : List.of("  +86 (013) 9-0.0 ", "0", "123", "123\u00a0"))
            assert "号码".equals(Classifier.category(s));
        for (String s : List.of("a@foo.com", "号码 123", "()", "文字", ""))
            assert "文字".equals(Classifier.category(s));
        assert XLinks.ids(null).isEmpty();
        String posts = "MOBILE.TWITTER.COM/i/web/status/90?a=1 https://www.x.com/a_9/status/4 "
            + "x.com/i/status/90 http://twitter.com/user/status/555 abc/status/99";
        assert new ArrayList<>(XLinks.ids(posts)).equals(List.of("90","4","555"));
        String url = "https://video.twimg.com/a.mp4?tag=1";
        assert XLinks.validDownload("123_1", url, "X_123_1.mp4");
        assert XLinks.validMediaUrl("https://A.TWIMG.COM/x");
        assert !XLinks.validDownload("123", url, "x.mp4");
        assert !XLinks.validDownload("123_1", url, "../x.mp4");
        assert !XLinks.validDownload("123_1", url, "x.mp4.zip");
        assert !XLinks.validId("42/path");
        for (String bad : List.of("https://twimg.com/x","https://eviltwimg.com","https://video.twimg.com.attacker.com",
                "http://video.twimg.com", "https://video.twimg.com@evil.org", "https://evil.org@video.twimg.com",
                "https://a.com\\@video.twimg.com", "file:///a", "https://video.twimg.com%2f.evil"))
            assert !XLinks.validMediaUrl(bad) : bad;
        System.out.println("PASS classification, status ID order/dedup, media URL, key and filename validation");
    }

    static void store(File file) throws Exception {
        try (Jdbc db = new Jdbc(file)) {
            ClipStore store = new ClipStore(db);
            assert db.scalar("PRAGMA user_version").equals("1");
            store.add(null, 0, 10);
            store.add(" \n ", 0, 10);
            assert store.fingerprint().equals("0:0:0");
            store.add("  Test%_  ", 1, 10);
            store.add("555", 2, 10);
            store.add("Test%_", 3, 10);
            assert store.fingerprint().equals("2:3:3");
            ClipStore.Page page = store.query("tEsT%_", "全部", 0);
            assert page.total() == 1 && page.items.get(0).id == 1 && page.limit == 80;
            assert store.query("Test%_", "号码", 1).total() == 0;
            assert store.query("' OR 1=1 --", "全部", 1).total() == 0;
            store.add("twitter.com/a/status/10", 4, 10);
            store.add("x.com/i/status/10 x.com/i/status/22", 5, 10);
            assert store.links().newest.size() == 2 && store.links().newest.get("10").created == 5;
            assert store.delete(1) && !store.delete(1);
            db.exec("UPDATE clips SET category='未分类'");
            Classifier.migrate(db);
            assert store.query("", "链接", 1).total() == 2;
            assert store.query("", "号码", 1).total() == 1;
            for (int i = 0; i < 100; i++) store.add("Entry " + i, 6, 100);
            page = store.query("", "全部", 80);
            assert page.total() == 100 && page.items.size() == 80 && page.items.get(0).text.equals("Entry 99");
            store.prune(1);
            assert store.query("", "文字", 12000).limit == 10000;
            assert store.query("", "全部", 80).items.get(9).text.equals("Entry 90");
            assert store.links().totalClips == 10;
            String before = store.fingerprint();
            db.exec("CREATE TRIGGER abort_update BEFORE UPDATE ON clips BEGIN SELECT RAISE(ABORT,'test'); END");
            try { store.add("rollback", 100, 10); throw new AssertionError(); }
            catch (IllegalStateException expected) { assert store.fingerprint().equals(before); }
        }
        System.out.println("PASS SQLite WAL, timeout, schema, add, dedup, search, paging, newest, delete, migrate, prune, rollback");
    }

    public static void main(String[] args) throws Exception {
        validate();
        store(new File(args[0], "scratch.db"));
        File sample = new File(args[0], "sample.db");
        if (sample.exists()) {
            try (Jdbc db = new Jdbc(sample)) {
                String before = db.scalar("SELECT id||':'||created||':'||text FROM clips ORDER BY id");
                ClipStore store = new ClipStore(db);
                assert before.equals(db.scalar("SELECT id||':'||created||':'||text FROM clips ORDER BY id"));
                ClipStore.Page page = store.query("", "全部", 80);
                assert page.total() == 535 && page.items.size() == 80;
                assert page.counts.get("号码") == 70 && page.counts.get("文字") == 288 && page.counts.get("链接") == 177;
                assert db.scalar("PRAGMA integrity_check").equals("ok");
                System.out.println("PASS snapshot migration " + page.counts + " unique posts=" + store.links().newest.size());
            }
        } else System.out.println("SKIP optional snapshot");
    }
}
