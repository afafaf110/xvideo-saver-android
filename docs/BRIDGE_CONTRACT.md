# 前后端桥接契约（`window.Native`）

## 3. 精确前后端桥接契约（`window.Native`）

### 3.1 JS → Native（`@JavascriptInterface`，挂载为 `window.Native`）

| 方法签名 | 返回值 | 异步回调 / 行为 |
| --- | --- | --- |
| `Native.getXLinks()` | `void` | 异步扫描 `clips.db`，回调 `window.onXLinksLoaded(jsonStr)` |
| `Native.fetchTweet(String tweetId)` | `void` | 校验 `^\d+$`，4 线程池请求 fxtwitter，回调 `window.onTweetParsed(tweetId, rawJsonStr)` 或 `window.onTweetFailed(tweetId, message)` |
| `Native.downloadVideo(String videoKey, String url, String fileName)` | `void` | 校验 `videoKey`（`^\d+_\d+$`）、`https://` + `video.twimg.com`/`*.twimg.com`、`fileName`（`^[A-Za-z0-9._-]+\.mp4$`），入队 `DownloadManager`，写 `downloads.xml`，回调 `window.onDownloadQueued(videoKey, token)` 或 `window.onDownloadError(videoKey, message)` |
| `Native.checkDownload(String videoKey, String token)` | `void` | 异步查询 `DownloadManager`，完成时持久化 `done_<videoKey>=true`，回调 `window.onDownloadProgress(videoKey, state, percent, label)` |
| `Native.isVideoDownloaded(String videoKey)` | `boolean` | 同步返回该视频是否已下载完成（查 `done_<videoKey>` 或对应 `token_<videoKey>` 的 `STATUS_SUCCESSFUL`） |
| `Native.getDownloadedTweetIds()` | `String` | 同步返回 JSON 数组字符串：`["2128890407232930053", ...]`（已下载视频对应的 tweetId 集合） |
| `Native.queryClips(String query, String category, int limit)` | `void` | 异步查询 `clips.db`，`category` 为 `"全部"\|"链接"\|"号码"\|"文字"`，`limit` 默认 80（clamp 1..10000），回调 `window.onClipsLoaded(jsonStr)` |
| `Native.captureCurrentClipboard()` | `void` | 在主线程读取系统剪贴板并写入 `clips.db`，回调 `window.onCaptureCurrentResult(ok, message)` |
| `Native.copyText(String text)` | `void` | 在主线程写入系统剪贴板，回调 `window.onToast("已复制")` |
| `Native.deleteClip(long clipId)` | `void` | 异步删除 `clips WHERE id=?`，回调 `window.onClipDeleted(clipId, ok)` |
| `Native.getCollectorSettings()` | `void` | 异步读取 `files/enabled`、`settings.limit`、`files/status`、DB 指纹，回调 `window.onCollectorSettings(jsonStr)` |
| `Native.setAutoCapture(boolean enabled)` | `void` | 异步开关 `files/enabled` 并尝试拉起守护，回调 `window.onAutoCaptureChanged(enabled, message)` 与 `window.onCollectorSettings(jsonStr)` |
| `Native.setClipLimit(int limit)` | `void` | 校验 `10..10000`，写入 `SharedPreferences("settings").limit` 与 `files/limit` 并立即 `prune`，回调 `window.onClipLimitResult(ok, limit, message)` |

### 3.2 Native → JS 回调（挂载到 `window`）

- `window.onXLinksLoaded(jsonStr)`
- `window.onTweetParsed(tweetId, rawJsonStr)`
- `window.onTweetFailed(tweetId, message)`
- `window.onDownloadQueued(videoKey, token)`
- `window.onDownloadError(videoKey, message)`
- `window.onDownloadProgress(videoKey, state, percent, label)`
- `window.onClipsLoaded(jsonStr)`
- `window.onCaptureCurrentResult(ok, message)`
- `window.onClipDeleted(clipId, ok)`
- `window.onCollectorSettings(jsonStr)`
- `window.onAutoCaptureChanged(enabled, message)`
- `window.onClipLimitResult(ok, limit, message)`
- `window.onVaultSync(jsonStr)`
- `window.onToast(message)`
- `window.__onBack()`

## 4. 说明

上述接口定义与 `src/app/xvideo/MainActivity.java`、`assets/app.js` 保持一致，可通过 `python3 tests/contract.py` 自动校验。
