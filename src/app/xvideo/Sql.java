package app.xvideo;

import java.util.function.Consumer;

/** The same statements run through Android SQLite and through SQLite JDBC in tests. */
interface Sql {
    void exec(String sql, Object... args);
    void rows(String sql, Consumer<String[]> visit, String... args);
    void transaction(Runnable action);
}
