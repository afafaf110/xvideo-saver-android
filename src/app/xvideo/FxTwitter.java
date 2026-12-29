package app.xvideo;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.URL;
import java.util.Locale;

final class FxTwitter {
    private static final String FX = "https://api.fxtwitter.com/status/";
    private static final String VX = "https://api.vxtwitter.com/Twitter/status/";

    interface Client {
        JSONObject get(String url) throws IOException, JSONException;
    }

    static final class Failure extends IOException {
        Failure(String reason) { super(reason); }
    }

    static String fetch(String id) throws IOException {
        return fetch(id, FxTwitter::request);
    }

    // Only an explicit parse request reaches here. Never send the source URL or clipboard text.
    static String fetch(String id, Client client) throws IOException {
        if (!XLinks.validId(id) || id.length() > 20) throw new Failure("帖子编号无效");
        String first;
        try {
            return primary(id, client.get(FX + id));
        } catch (IOException | JSONException e) {
            first = reason(e);
        }
        if (Thread.currentThread().isInterrupted()) throw new IOException();
        try {
            return backup(id, client.get(VX + id));
        } catch (IOException | JSONException e) {
            String second = reason(e);
            if (first.equals(second)) throw new Failure("两个解析服务均" + first);
            throw new Failure("主服务" + first + "，备用服务" + second);
        }
    }

    private static String reason(Exception error) {
        if (error instanceof Failure) return error.getMessage();
        if (error instanceof SocketTimeoutException) return "连接超时";
        if (error instanceof JSONException) return "返回格式异常";
        return "网络连接失败";
    }

    private static Failure status(int code) {
        switch (code) {
            case 401: case 403: return new Failure("拒绝访问");
            case 404: case 410: return new Failure("未找到帖子");
            case 429: return new Failure("已限流，请稍后重试");
            default: return new Failure(code >= 500 ? "暂时不可用" : "返回异常");
        }
    }

    private static boolean mp4(String url, String type) {
        return XLinks.validMediaUrl(url) && ("video/mp4".equalsIgnoreCase(type)
            || URI.create(url).getPath().toLowerCase(Locale.ROOT).endsWith(".mp4"));
    }

    private static String primary(String id, JSONObject data) throws JSONException, Failure {
        int code = data.getInt("code");
        if (code != 200) throw status(code);
        JSONObject tweet = data.getJSONObject("tweet");
        if (!id.equals(tweet.getString("id"))) throw new Failure("返回的帖子编号不符");
        JSONObject media = tweet.optJSONObject("media");
        JSONArray videos = media == null ? null : media.optJSONArray("videos");
        if (videos == null || videos.length() == 0) throw new Failure("未找到视频");
        boolean found = false;
        for (int i = 0; i < videos.length(); i++) {
            JSONObject video = videos.optJSONObject(i);
            if (video == null) continue;
            JSONArray variants = video.optJSONArray("variants");
            JSONArray safe = new JSONArray();
            for (int j = 0; variants != null && j < variants.length(); j++) {
                JSONObject v = variants.optJSONObject(j);
                if (v != null && mp4(v.optString("url"), v.optString("content_type"))) safe.put(v);
            }
            // Keep the original video index for download history. The page selects the bitrate.
            video.put("variants", safe);
            if (!XLinks.validThumbnailUrl(video.optString("thumbnail_url"))) video.remove("thumbnail_url");
            if (!mp4(video.optString("url"), "")) video.remove("url");
            if (safe.length() > 0 || video.has("url")) found = true;
        }
        if (!found) throw new Failure("未提供可用 MP4");
        return data.put("code", 200).toString();
    }

    private static String backup(String id, JSONObject data) throws JSONException, Failure {
        if (!id.equals(data.getString("tweetID"))) throw new Failure("返回的帖子编号不符");
        JSONArray media = data.getJSONArray("media_extended");
        JSONArray videos = new JSONArray();
        boolean found = false;
        for (int i = 0; i < media.length(); i++) {
            JSONObject item = media.getJSONObject(i);
            String type = item.optString("type");
            if (!"video".equals(type) && !"gif".equals(type) && !"animated_gif".equals(type)) continue;
            String url = item.optString("url");
            if (!mp4(url, "")) {
                videos.put(JSONObject.NULL);
                continue;
            }
            JSONObject video = new JSONObject().put("url", url)
                .put("duration", item.optLong("duration_millis", 0) / 1000.0);
            String cover = item.optString("thumbnail_url");
            if (XLinks.validThumbnailUrl(cover)) video.put("thumbnail_url", cover);
            videos.put(video);
            found = true;
        }
        if (videos.length() == 0) throw new Failure("未找到视频");
        if (!found) throw new Failure("未提供可用 MP4");
        JSONObject tweet = new JSONObject().put("id", id).put("text", data.optString("text", ""))
            .put("author", new JSONObject().put("screen_name", data.optString("user_screen_name", "")))
            .put("media", new JSONObject().put("videos", videos));
        return new JSONObject().put("code", 200).put("tweet", tweet).toString();
    }

    private static JSONObject request(String url) throws IOException, JSONException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(20000);
        connection.setReadTimeout(25000);
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setRequestProperty("User-Agent", "XVideo/2.0");
        connection.setRequestProperty("Accept", "application/json");
        try {
            int code = connection.getResponseCode();
            if (code != 200) throw status(code);
            try (InputStream in = connection.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int n;
                while ((n = in.read(buffer)) != -1) {
                    if (Thread.currentThread().isInterrupted() || out.size() + n > 4 * 1024 * 1024)
                        throw new IOException();
                    out.write(buffer, 0, n);
                }
                return new JSONObject(out.toString("UTF-8"));
            }
        } finally {
            connection.disconnect();
        }
    }
}
