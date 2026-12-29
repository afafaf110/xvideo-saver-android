package app.xvideo;

import java.util.regex.Pattern;

final class Classifier {
    private static final Pattern LINK = Pattern.compile(
        "(?i)(?:https?://|ftp://|www\\.)\\S+|(?<![\\w@])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+"
        + "(?:com|cn|net|org|io|dev|app|co|me|tv|xyz|edu|gov|uk|de|jp)(?=[/:?#\\s]|$)");
    // Android treats Unicode spaces as whitespace. Include separators explicitly on the JVM.
    private static final Pattern NUMBER = Pattern.compile("\\+?[0-9][0-9\\s\\p{Z}\u0085().-]*");

    static String category(String value) {
        String text = value == null ? "" : value.trim();
        if (LINK.matcher(text).find()) return "链接";
        // NUMBER requires at least one ASCII digit.
        return NUMBER.matcher(text).matches() ? "号码" : "文字";
    }

    static void migrate(Sql db) {
        db.transaction(() -> db.rows("SELECT id,text,category FROM clips", row -> {
            String category = category(row[1]);
            if (!category.equals(row[2])) {
                db.exec("UPDATE clips SET category=? WHERE id=?", category, Long.valueOf(row[0]));
            }
        }));
    }
}
