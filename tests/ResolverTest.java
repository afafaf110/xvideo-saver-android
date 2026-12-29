package app.xvideo;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.DataInputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.file.Files;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.ArrayList;

/** QA-only instrumentation. No Activity, clipboard, downloads, or DB access. */
final class ResolverTest {
    static final String ID = "2135487987471258051";
    private static final String FX = "https://api.fxtwitter.com/status/" + ID;
    private static final String VX = "https://api.vxtwitter.com/Twitter/status/" + ID;
    private static final String GOOD = "https://video.twimg.com/a.mp4?tag=1";

    private static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }

    private static JSONArray videos(String raw, String id) throws Exception {
        JSONObject response = new JSONObject(raw);
        check(response.getInt("code") == 200);
        JSONObject tweet = response.getJSONObject("tweet");
        check(id.equals(tweet.getString("id")));
        return tweet.getJSONObject("media").getJSONArray("videos");
    }

    private static void offline() throws Exception {
        String primary = FxTwitter.fetch(ID, url -> {
            check(url.equals(FX));
            return new JSONObject("{code:200,tweet:{id:'" + ID + "',media:{videos:[{thumbnail_url:'https://pbs.twimg.com/cover.jpg',variants:["
                + "{url:'https://bad.invalid/high.mp4',bitrate:9000},{url:'" + GOOD + "',bitrate:10}]}]}}}");
        });
        JSONArray variants = videos(primary, ID).getJSONObject(0).getJSONArray("variants");
        check("https://pbs.twimg.com/cover.jpg".equals(videos(primary, ID).getJSONObject(0).getString("thumbnail_url")));
        check(XLinks.validThumbnailUrl("https://A.B.twimg.com:443/a?format=jpg&name=small"));
        for (String bad : new String[]{"http://pbs.twimg.com/a", "https://twimg.com/a",
                "https://pbs.twimg.com:8443/a", "https://pbs.twimg.com:/a", "https://@pbs.twimg.com/a",
                "https://pbs.twimg.com@evil.invalid/a", "https://pbs.twimg.com./a", "https://a..twimg.com/a",
                "https://pbs.twimg.com\\@evil.invalid/a", "data:image/svg+xml,x", "javascript:void(0)",
                "https://pbs.twimg.com.example.org/a", "https://user@pbs.twimg.com/a", "https://nottwimg.com/a"}) {
            check(!XLinks.validThumbnailUrl(bad));
            String filtered = FxTwitter.fetch(ID, url -> {
                JSONObject copy = new JSONObject(primary);
                copy.getJSONObject("tweet").getJSONObject("media").getJSONArray("videos")
                    .getJSONObject(0).put("thumbnail_url", bad);
                return copy;
            });
            check(!videos(filtered, ID).getJSONObject(0).has("thumbnail_url"));
        }
        check(variants.length() == 1 && GOOD.equals(variants.getJSONObject(0).getString("url")));
        for (int code : new int[]{200, 404, 429, 503, -1, -2}) {
            int[] count = {0};
            String backup = FxTwitter.fetch(ID, url -> {
                check(url.equals(count[0]++ == 0 ? FX : VX));
                if (url.equals(FX)) {
                    if (code == -1) throw new SocketTimeoutException();
                    if (code == -2) return new JSONObject("not JSON");
                    return new JSONObject("{code:" + code + ",tweet:{id:'" + ID + "',media:{videos:[]}}}");
                }
                return new JSONObject("{tweetID:'" + ID + "',user_screen_name:'test',media_extended:["
                    + "{type:'image'},{type:'video',url:'https://bad.invalid/test.mp4'},"
                    + "{type:'video',url:'" + GOOD + "',duration_millis:1500,thumbnail_url:'https://pbs.twimg.com/a'},"
                    + "{type:'gif',url:'" + GOOD + "',thumbnail_url:'https://pbs.twimg.com:81/a'}]}");
            });
            JSONArray list = videos(backup, ID);
            check(count[0] == 2 && list.length() == 3 && list.isNull(0));
            check(list.getJSONObject(1).getDouble("duration") == 1.5);
            check("https://pbs.twimg.com/a".equals(list.getJSONObject(1).getString("thumbnail_url")));
            check(!list.getJSONObject(2).has("thumbnail_url"));
            check(GOOD.equals(list.getJSONObject(2).getString("url")));
        }
        try {
            FxTwitter.fetch(ID, url -> new JSONObject(url.equals(FX) ? "{code:429}" : "{tweetID:'1'}"));
            throw new AssertionError();
        } catch (FxTwitter.Failure error) {
            check(error.getMessage().contains("限流") && error.getMessage().contains("编号不符"));
        }
        try {
            FxTwitter.fetch(ID + "/x", url -> { throw new AssertionError(); });
            throw new AssertionError();
        } catch (FxTwitter.Failure expected) { check(expected.getMessage().contains("无效")); }
    }

    private static String probe(String id) {
        String step = "lookup";
        try {
            JSONArray list = videos(FxTwitter.fetch(id), id);
            step = "validate";
            JSONObject video = list.getJSONObject(0);
            String url = video.optString("url");
            JSONArray variants = video.optJSONArray("variants");
            long bitrate = -1;
            for (int i = 0; variants != null && i < variants.length(); i++) {
                JSONObject v = variants.getJSONObject(i);
                if (v.optLong("bitrate") > bitrate) {
                    bitrate = v.optLong("bitrate");
                    url = v.getString("url");
                }
            }
            check(XLinks.validDownload(id + "_1", url, "X_" + id + "_1.mp4"));
            URL target = new URL(url);
            check("video.twimg.com".equals(target.getHost()));
            step = "media";
            HttpURLConnection c = (HttpURLConnection)target.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(10000);
            c.setReadTimeout(12000);
            c.setRequestProperty("Range", "bytes=0-15");
            try {
                int code = c.getResponseCode();
                if (code != 206 && code != 200) return "media HTTP " + code;
                try (DataInputStream in = new DataInputStream(c.getInputStream())) {
                    in.readInt();
                    check(in.readInt() == 0x66747970); // ftyp
                }
                return (variants == null ? "Vx" : "Fx") + " MP4 " + code;
            } finally { c.disconnect(); }
        } catch (FxTwitter.Failure unavailable) {
            return unavailable.getMessage();
        } catch (Exception | AssertionError e) {
            return step + " " + e.getClass().getSimpleName();
        }
    }

    static String run(Context app, String mode) throws Exception {
        offline();
        if ("offline".equals(mode)) return "PASS resolver offline";
        List<String> ids = "public".equals(mode) ? Collections.singletonList(ID)
            : Files.readAllLines(app.getCacheDir().toPath().resolve("resolver-samples.txt"));
        check("public".equals(mode) || ("samples".equals(mode) && ids.size() == 3));
        ExecutorService pool = Executors.newFixedThreadPool(4);
        try {
            List<Future<String>> checks = new ArrayList<>();
            for (String id : ids) checks.add(pool.submit(() -> probe(id)));
            StringBuilder result = new StringBuilder();
            boolean ok = true;
            for (Future<String> task : checks) {
                String value = task.get();
                result.append(" [").append(value).append("]");
                ok &= value.contains(" MP4 ");
            }
            return (ok ? "PASS" : "FAIL") + " resolver offline + " + mode + result;
        } finally { pool.shutdownNow(); }
    }
}
