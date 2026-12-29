package app.xvideo;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.util.Collections;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String HOME = "file:///android_asset/index.html";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newFixedThreadPool(4);
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private WebView web;
    private Downloads downloads;
    private Collector collector;
    private AndroidSql sql;
    private ClipStore store;
    private Collector.Snapshot last;
    private volatile boolean pageLoaded, foreground, destroyed;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        downloads = new Downloads(getApplicationContext());
        collector = new Collector(getApplicationContext());
        getWindow().setStatusBarColor(0xFFEEF3EE);
        getWindow().setNavigationBarColor(0xFFEEF3EE);
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        web = new WebView(this);
        setContentView(web);
        web.setBackgroundColor(0xFFEEF3EE);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if ("GET".equals(request.getMethod())) {
                    if (HOME.equals(url) || url.equals("file:///android_asset/styles.css")
                            || url.equals("file:///android_asset/app.js")) return null;
                    // CSP limits this exception to images and checks redirect destinations.
                    if (!request.isForMainFrame() && XLinks.validThumbnailUrl(url)) return null;
                }
                return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (!destroyed && HOME.equals(url)) {
                    pageLoaded = true;
                    scheduleSync(0);
                }
            }
        });
        web.addJavascriptInterface(new Bridge(), "Native");
        submit(() -> last = snapshot());
        web.loadUrl(HOME);
        if (Build.VERSION.SDK_INT <= 28 && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 1);
        }
    }

    // All database work (including open/close and snapshots) runs in FIFO order.
    private ClipStore vault() {
        if (store == null) {
            if (sql == null) sql = new AndroidSql(getDatabasePath(ClipStore.NAME), () -> {});
            store = new ClipStore(sql);
        }
        return store;
    }

    private interface Task { void run() throws Exception; }

    private void submit(Task task) {
        if (destroyed) return;
        try {
            worker.execute(() -> {
                if (destroyed) return;
                try { task.run(); }
                catch (Exception e) {
                    android.util.Log.w("XVideo", "操作未完成 " + e.getClass().getSimpleName());
                    emit("onToast", "操作未完成，请稍后重试");
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException closing) {
            if (!destroyed) throw closing;
        }
    }

    private void emit(String method, Object... args) {
        StringBuilder script = new StringBuilder("window.").append(method).append(" && window.")
            .append(method).append('(');
        for (int i = 0; i < args.length; i++) {
            if (i != 0) script.append(',');
            Object arg = args[i];
            if (arg instanceof Number || arg instanceof Boolean) script.append(arg);
            else script.append(JSONObject.quote(arg == null ? "" : arg.toString())
                .replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"));
        }
        String js = script.append(')').toString();
        runOnUiThread(() -> {
            if (!destroyed && !isFinishing()) web.evaluateJavascript(js, null);
        });
    }

    private Collector.Snapshot snapshot() { return collector.snapshot(vault().fingerprint()); }

    private void sendSettings() throws JSONException {
        emit("onCollectorSettings", snapshot().json().put("limit", collector.limit()));
    }

    private final Runnable sync = () -> submit(() -> {
        try {
            if (!foreground || !pageLoaded) return;
            Collector.Snapshot now = snapshot();
            if (last != null && now.changed(last)) {
                emit("onVaultSync", now.json().put("dbChanged", !now.fingerprint.equals(last.fingerprint)));
            }
            last = now;
        } finally {
            main.post(() -> scheduleSync(2000));
        }
    });

    private void scheduleSync(long delay) {
        main.removeCallbacks(sync);
        if (pageLoaded && foreground && !destroyed) main.postDelayed(sync, delay);
    }

    @Override protected void onResume() {
        super.onResume();
        foreground = true;
        scheduleSync(0);
    }

    @Override protected void onPause() {
        foreground = false;
        main.removeCallbacks(sync);
        super.onPause();
    }

    @Override public void onBackPressed() {
        if (!pageLoaded) { finish(); return; }
        web.evaluateJavascript("window.__onBack && window.__onBack()", result -> {
            if (!destroyed && !"\"handled\"".equals(result)) finish();
        });
    }

    @Override protected void onDestroy() {
        destroyed = true;
        pageLoaded = false;
        main.removeCallbacksAndMessages(null);
        network.shutdownNow();
        worker.execute(() -> { if (sql != null) sql.close(); });
        worker.shutdown();
        web.removeJavascriptInterface("Native");
        web.destroy();
        super.onDestroy();
    }

    public final class Bridge {
        @JavascriptInterface public void getXLinks() {
            submit(() -> {
                ClipStore.Links data = vault().links();
                Set<String> saved = downloads.tweetIds();
                JSONArray links = new JSONArray();
                for (Map.Entry<String, ClipStore.Clip> entry : data.newest.entrySet()) {
                    String id = entry.getKey();
                    ClipStore.Clip clip = entry.getValue();
                    links.put(new JSONObject().put("id", id).put("url", "https://x.com/i/status/" + id)
                        .put("time", clip.created).put("clipId", clip.id).put("downloaded", saved.contains(id)));
                }
                emit("onXLinksLoaded", new JSONObject().put("totalClips", data.totalClips).put("links", links));
            });
        }

        @JavascriptInterface public void fetchTweet(String tweetId) {
            if (destroyed) return;
            if (!XLinks.validId(tweetId)) { emit("onTweetFailed", tweetId, "帖子编号无效"); return; }
            try {
                network.execute(() -> {
                    try { emit("onTweetParsed", tweetId, FxTwitter.fetch(tweetId)); }
                    catch (FxTwitter.Failure e) { emit("onTweetFailed", tweetId, e.getMessage()); }
                    catch (Exception e) { emit("onTweetFailed", tweetId, "读取失败，请检查网络或稍后重试"); }
                });
            } catch (java.util.concurrent.RejectedExecutionException closing) {
                if (!destroyed) emit("onTweetFailed", tweetId, "请稍后重试");
            }
        }

        @JavascriptInterface public void downloadVideo(String key, String url, String fileName) {
            submit(() -> {
                try { emit("onDownloadQueued", key, downloads.enqueue(key, url, fileName)); }
                catch (RuntimeException e) { emit("onDownloadError", key, "无法下载，请检查视频地址与存储权限"); }
            });
        }

        @JavascriptInterface public void checkDownload(String key, String token) {
            submit(() -> {
                Downloads.Progress progress = downloads.check(key, token);
                emit("onDownloadProgress", key, progress.state, progress.percent, progress.label);
            });
        }

        @JavascriptInterface public boolean isVideoDownloaded(String key) { return downloads.downloaded(key); }

        @JavascriptInterface public String getDownloadedTweetIds() {
            return new JSONArray(downloads.tweetIds()).toString();
        }

        @JavascriptInterface public void queryClips(String query, String category, int limit) {
            submit(() -> {
                ClipStore.Page page = vault().query(query, category, limit);
                Set<String> saved = downloads.tweetIds();
                JSONArray items = new JSONArray();
                for (ClipStore.Clip clip : page.items) {
                    items.put(new JSONObject().put("id", clip.id).put("text", clip.text)
                        .put("created", clip.created).put("category", clip.category)
                        .put("xIds", new JSONArray(clip.xIds)).put("downloaded", !Collections.disjoint(saved, clip.xIds)));
                }
                emit("onClipsLoaded", new JSONObject().put("query", page.query).put("category", page.category)
                    .put("limit", page.limit).put("totalMatched", page.total()).put("hasMore", page.items.size() < page.total())
                    .put("counts", new JSONObject(page.counts)).put("fingerprint", page.fingerprint).put("items", items));
            });
        }

        @JavascriptInterface public void captureCurrentClipboard() {
            runOnUiThread(() -> {
                if (destroyed) return;
                try {
                    ClipData data = getSystemService(ClipboardManager.class).getPrimaryClip();
                    CharSequence value = data == null || data.getItemCount() == 0 ? null : data.getItemAt(0).coerceToText(MainActivity.this);
                    String text = value == null ? "" : value.toString().trim();
                    if (text.isEmpty()) { emit("onCaptureCurrentResult", false, "剪贴板暂无内容"); return; }
                    submit(() -> {
                        try {
                            vault().add(text, System.currentTimeMillis(), collector.limit());
                            emit("onCaptureCurrentResult", true, "已收录");
                        } catch (RuntimeException e) { emit("onCaptureCurrentResult", false, "暂时无法读取"); }
                    });
                } catch (RuntimeException e) { emit("onCaptureCurrentResult", false, "暂时无法读取"); }
            });
        }

        @JavascriptInterface public void copyText(String text) {
            runOnUiThread(() -> {
                if (destroyed) return;
                try {
                    getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("X 视频", text));
                    emit("onToast", "已复制");
                } catch (RuntimeException e) { emit("onToast", "复制失败"); }
            });
        }

        @JavascriptInterface public void deleteClip(long id) {
            submit(() -> {
                boolean ok = false;
                try { ok = vault().delete(id); }
                finally { emit("onClipDeleted", id, ok); }
            });
        }

        @JavascriptInterface public void getCollectorSettings() { submit(MainActivity.this::sendSettings); }

        @JavascriptInterface public void setAutoCapture(boolean enabled) {
            submit(() -> {
                String message;
                try { message = collector.toggle(enabled); }
                catch (Exception failure) { message = "无法修改自动收录设置"; }
                emit("onAutoCaptureChanged", collector.enabled(), message);
                sendSettings();
            });
        }

        @JavascriptInterface public void setClipLimit(int limit) {
            submit(() -> {
                if (limit != ClipStore.clamp(limit)) {
                    emit("onClipLimitResult", false, collector.limit(), "请输入 10–10000 之间的整数");
                    return;
                }
                try { collector.setLimit(limit, vault()); }
                catch (Exception e) {
                    emit("onClipLimitResult", false, collector.limit(), "保存失败，请重试");
                    return;
                }
                emit("onClipLimitResult", true, limit, "已更新保存上限");
                sendSettings();
            });
        }
    }
}
