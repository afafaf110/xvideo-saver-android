package app.xvideo;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/** QA only. Run against the isolated 535-row snapshot. Never return any user text. */
public final class Smoke extends Instrumentation {
    private WebView web;
    private String stage;
    private String resolver;
    private String thumbnails;

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        resolver = args == null ? null : args.getString("resolver");
        thumbnails = args == null ? null : args.getString("thumbnails");
        start();
    }

    private String js(String code) throws Exception {
        ArrayBlockingQueue<String> response = new ArrayBlockingQueue<>(1);
        runOnMainSync(() -> web.evaluateJavascript(code, result -> response.offer(String.valueOf(result))));
        return response.poll(3, TimeUnit.SECONDS);
    }

    private void expect(String label, String condition) throws Exception {
        stage = label;
        for (int i = 0; i < 60; i++) {
            if ("true".equals(js("Boolean(" + condition + ")"))) return;
            Thread.sleep(120);
        }
        throw new AssertionError(label);
    }

    private boolean allowed(WebViewClient client, String url, String method, boolean main) {
        return client.shouldInterceptRequest(web, new WebResourceRequest() {
            public android.net.Uri getUrl() { return android.net.Uri.parse(url); }
            public boolean isForMainFrame() { return main; }
            public boolean isRedirect() { return false; }
            public boolean hasGesture() { return false; }
            public String getMethod() { return method; }
            public java.util.Map<String,String> getRequestHeaders() { return java.util.Collections.emptyMap(); }
        }) == null;
    }

    // Exercise the packaged CSP, native request filter, image decoding and error fallback
    // without sending requests to a CDN or depending on an existing clip database.
    private void checkThumbnails() throws Exception {
        AtomicInteger allowed = new AtomicInteger();
        WebViewClient[] clients = new WebViewClient[1];
        runOnMainSync(() -> clients[0] = web.getWebViewClient());
        WebViewClient filter = clients[0];
        String good = "https://pbs.twimg.com:443/media/pic?format=jpg&name=small";
        if (!allowed(filter, good, "GET", false) || allowed(filter, good, "GET", true)
                || allowed(filter, good, "POST", false)) throw new AssertionError("frame or method");
        for (String bad : new String[]{"https://twimg.com/", "https://pbs.twimg.com.evil.invalid/",
                "https://evil.invalid/", "https://user@pbs.twimg.com/", "https://pbs.twimg.com:8443/",
                "http://pbs.twimg.com/", "file:///android_asset/other.js", "content://other/image"}) {
            if (allowed(filter, bad, "GET", false)) throw new AssertionError("unexpected native allow");
        }
        byte[] pixel = android.util.Base64.decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
            android.util.Base64.DEFAULT);
        runOnMainSync(() -> {
            web.setWebViewClient(new WebViewClient() {
                @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                    WebResourceResponse blocked = filter.shouldInterceptRequest(view, req);
                    if (blocked != null) return blocked;
                    allowed.incrementAndGet();
                    byte[] body = "/ok.jpg".equals(req.getUrl().getPath()) ? pixel : new byte[0];
                    return new WebResourceResponse("image/png", null, new ByteArrayInputStream(body));
                }
            });
        });
        // A >20 digit ID is rejected locally. Complete the fixture synchronously before that callback.
        js("(()=>{let id='123456789012345678901';links.value='https://x.com/i/status/'+id;readLinks.click();"
            + "let covers=['https://pbs.twimg.com:443/ok.jpg?name=small','https://a.b.twimg.com/error.jpg',"
            + "'https://@pbs.twimg.com/','https://pbs.twimg.com:/','https://a..twimg.com/',"
            + "'javascript:window.injected=1','file:///android_asset/app.js',null,'https://pbs.twimg.com@evil.invalid/',"
            + "'https://twimg.com/','https://evil.invalid/','https://pbs.twimg.com.evil.invalid/',"
            + "'http://pbs.twimg.com/','https://u@pbs.twimg.com/','https://pbs.twimg.com:8443/','data:image/png,abc'];"
            + "let attack='<img src=x onerror=window.injected=1>';window.injected=0;"
            + "onTweetParsed(id,JSON.stringify({code:200,tweet:{text:attack,author:{screen_name:attack},media:{videos:covers.map(thumbnail_url=>"
            + "({thumbnail_url,url:'https://video.twimg.com/a.mp4'}))}}}));"
            + "window.covers=Array.from(document.querySelectorAll('img.cover'));window.covers.forEach(i=>i.loading='eager')})()");
        expect("thumbnail render", "window.covers.length===16 && window.covers[0].naturalWidth===1"
            + " && !window.injected && !videoList.querySelector('[onerror]') && videoList.textContent.includes('<img')"
            + " && window.covers.every(i=>i.referrerPolicy==='no-referrer')"
            + " && window.covers.slice(1).every(i=>i.src.startsWith('data:image/svg+xml')"
            + " && i.complete && i.naturalWidth>0 && i.naturalHeight>0)");
        if (allowed.get() != 2) throw new AssertionError("unexpected resource count " + allowed);
    }

    @Override public void onStart() {
        Bundle report = new Bundle();
        Activity activity = null;
        try {
            stage = "launch";
            Context app = getTargetContext();
            if (!"app.xvideo.saver.qa".equals(app.getPackageName())) throw new SecurityException();
            if (resolver != null) {
                stage = "resolver";
                report.putString("result", ResolverTest.run(app, resolver));
                return;
            }
            activity = startActivitySync(new Intent(app, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            Activity screen = activity;
            runOnMainSync(() -> web = (WebView) ((ViewGroup)screen.findViewById(android.R.id.content)).getChildAt(0));
            expect("bridge", "window.Native && !window.__XV_MOCK__ && window.onClipsLoaded");
            if ("live".equals(thumbnails)) {
                stage = "public sample lookup";
                js("links.value='https://x.com/i/status/" + ResolverTest.ID + "';readLinks.click()");
                for (int i = 0; i < 200 && !"true".equals(js("!readLinks.disabled")); i++) Thread.sleep(500);
                expect("public sample card", "!!document.querySelector('img.cover')");
                js("window.cover=document.querySelector('img.cover');window.cover.loading='eager'");
                expect("CDN image", "cover.src.startsWith('https://') && cover.naturalWidth>0"
                    + " && cover.referrerPolicy==='no-referrer'");
                report.putString("result", "PASS public video cover " + js("[cover.naturalWidth,cover.naturalHeight]"));
                return;
            }
            if ("true".equals(thumbnails)) {
                checkThumbnails();
                report.putString("result", "PASS WebView thumbnails, CSP, no-referrer, fallback");
                return;
            }
            expect("native layout", "document.documentElement.clientWidth>0 && document.documentElement.scrollWidth<=document.documentElement.clientWidth && !viewVideo.hidden");
            expect("clip page", "clipList.children.length===80 && tabClipsCount.textContent==='535'");
            expect("history", "document.querySelectorAll('#historyRows input:checked').length===4");
            stage = "payloads";
            js("window.checks={};window.hook=(name,fn)=>{const saved=window[name];window[name]=(...a)=>{checks[name]=fn(...a);saved(...a)}};"
                + "window.keysOk=(o,keys)=>Object.keys(o).sort().join(',')===keys.split(' ').sort().join(',');"
                + "hook('onClipsLoaded',s=>{let d=JSON.parse(s);return keysOk(d,'query category limit totalMatched hasMore counts fingerprint items')"
                + "&& d.limit===80&&d.hasMore&&d.totalMatched===535&&d.fingerprint.startsWith('535:')&&d.items.every(i=>keysOk(i,'id text category created xIds downloaded')&&Array.isArray(i.xIds)&&typeof i.downloaded==='boolean')"
                + "&&d.counts.全部===535&&d.counts.链接===177&&d.counts.文字===288&&d.counts.号码===70});"
                + "hook('onXLinksLoaded',s=>{let d=JSON.parse(s);return keysOk(d,'totalClips links')&&d.totalClips===535&&d.links.length===85&&d.links.every(i=>keysOk(i,'id url time clipId downloaded')&&i.url==='https://x.com/i/status/'+i.id)});"
                + "hook('onCollectorSettings',s=>{let d=JSON.parse(s);return keysOk(d,'enabled limit rawStatus running fingerprint')&&d.enabled&&d.running&&d.rawStatus.includes('运行中')&&d.limit===1000});"
                + "Native.getXLinks();Native.queryClips('','全部',80);Native.getCollectorSettings()");
            expect("fields","checks.onClipsLoaded && checks.onXLinksLoaded && checks.onCollectorSettings");
            expect("download preferences", "Native.isVideoDownloaded('12345_1')===true && JSON.parse(Native.getDownloadedTweetIds()).includes('12345')");
            js("window.onTweetFailed=(id,msg)=>checks.invalid=id==='bad'&&!!msg;Native.fetchTweet('bad');"
                + "window.onDownloadError=(key,msg)=>checks.rejected=key==='12345_2'&&!!msg;Native.downloadVideo('12345_2','http://invalid.invalid/x','X_12345_2.mp4');"
                + "window.onDownloadProgress=(key,state,percent,label)=>checks.progress=key==='12345_2'&&state==='failed'&&percent===0&&label==='失败';Native.checkDownload('12345_2','bad');"
                + "window.onClipLimitResult=(ok,n,msg)=>checks.invalidLimit=!ok&&n===1000&&!!msg;Native.setClipLimit(1)");
            expect("rejection callbacks","checks.invalid&&checks.rejected&&checks.progress&&checks.invalidLimit");
            js("document.getElementById('tabClips').click();document.getElementById('loadMore').click()");
            expect("pagination", "clipList.children.length===160");
            js("document.querySelector('[data-cat=号码]').click()");
            expect("numbers", "clipList.children.length===70");
            js("document.querySelector('[data-cat=链接]').click()");
            expect("links", "clipStats.textContent.startsWith('177 ') && clipList.children.length===80");
            js("searchInput.value='X.COM/';searchInput.dispatchEvent(new Event('input'))");
            expect("search", "clipList.children.length>0 && !clipStats.textContent.startsWith('177 ')"
                + " && Array.from(clipList.children).every(e=>e.textContent.toLowerCase().includes('x.com/'))");
            js("statusPill.click()");
            expect("settings", "!settings.hidden && limitVal.textContent.includes('1000')");
            runOnMainSync(screen::onBackPressed);
            expect("back", "settings.hidden && window.__onBack()==='exit'");
            stage = "database";
            try (AndroidSql sql = new AndroidSql(app.getDatabasePath("clips.db"), () -> {})) {
                ClipStore store = new ClipStore(sql);
                if (store.links().newest.size() != 85 || store.links().totalClips != 535) throw new AssertionError();
                sql.rows("PRAGMA journal_mode", row -> { if (!"wal".equals(row[0])) throw new AssertionError(); });
                sql.rows("PRAGMA busy_timeout", row -> { if (!"5000".equals(row[0])) throw new AssertionError(); });
                sql.rows("PRAGMA integrity_check", row -> { if (!"ok".equals(row[0])) throw new AssertionError(); });
                js("window.syncCount=0;window.onVaultSync=s=>{if(keysOk(JSON.parse(s),'enabled rawStatus running fingerprint dbChanged')&&JSON.parse(s).dbChanged)syncCount++}");
                stage = "incremental";
                store.add("XVideo QA sync fixture", System.currentTimeMillis(), 1000);
                try { expect("sync insert", "window.syncCount===1"); }
                finally {
                    ClipStore.Page results = store.query("XVideo QA sync fixture", "文字", 1);
                    if (results.total() == 1) {
                        long id = results.items.get(0).id;
                        js("window.onClipDeleted=(n,ok)=>checks.deleted=ok&&n===" + id + ";Native.deleteClip(" + id + ")");
                        expect("delete callback","checks.deleted");
                    }
                }
                expect("sync delete", "window.syncCount===2");
                Thread.sleep(2200);
                if (!"2".equals(js("window.syncCount"))) throw new AssertionError();
            }
            report.putString("result","PASS 535 clips, 85 posts, native WebView, pagination, filter/search, settings/back, WAL, timeout, sync");
        } catch (Throwable error) {
            report.putString("result", "FAIL " + stage + " " + error.getClass().getSimpleName());
            if (resolver == null) android.util.Log.e("XVideoQA", "QA stage " + stage, error);
        } finally {
            if (activity != null) runOnMainSync(activity::finish);
            finish(report.getString("result").startsWith("PASS") ? Activity.RESULT_OK : Activity.RESULT_CANCELED, report);
        }
    }
}
