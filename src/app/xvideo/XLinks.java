package app.xvideo;

import java.net.URI;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class XLinks {
    private static final Pattern STATUS = Pattern.compile(
        "(?:https?://)?(?:www\\.|mobile\\.)?(?:x\\.com|twitter\\.com)/(?:[\\w]+/status|i/(?:web/)?status)/(\\d+)",
        Pattern.CASE_INSENSITIVE);

    static Set<String> ids(String text) {
        Set<String> ids = new LinkedHashSet<>();
        Matcher matches = STATUS.matcher(text == null ? "" : text);
        while (matches.find()) ids.add(matches.group(1));
        return ids;
    }

    static boolean validId(String id) {
        return id != null && id.matches("[0-9]+");
    }

    static boolean validKey(String key) {
        return key != null && key.matches("[0-9]+_[0-9]+");
    }

    static boolean validDownload(String key, String url, String name) {
        if (!validKey(key) || name == null || !name.matches("[A-Za-z0-9._-]+\\.mp4")) return false;
        return validMediaUrl(url);
    }

    static boolean validMediaUrl(String url) {
        return validMediaUrl(url, false);
    }

    static boolean validThumbnailUrl(String url) {
        return validMediaUrl(url, true);
    }

    private static boolean validMediaUrl(String url, boolean thumbnail) {
        if (url == null) return false;
        try {
            URI uri = URI.create(url);
            String host = uri.getHost();
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getRawUserInfo() != null
                    || host == null || !host.toLowerCase(Locale.ROOT).endsWith(".twimg.com")) return false;
            if (!thumbnail) return true;
            // Check the original authority before a browser can normalize credentials or ports.
            String authority = uri.getRawAuthority();
            if (host.length() > 253 || !(host.equalsIgnoreCase(authority)
                    || (host + ":443").equalsIgnoreCase(authority))) return false;
            for (String label : host.split("\\.")) {
                if (label.isEmpty() || label.length() > 63) return false;
            }
            return true;
        } catch (IllegalArgumentException malformed) {
            return false;
        }
    }
}
