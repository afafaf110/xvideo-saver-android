# X 视频 · X Video Saver for Android

<p align="center">
  <img src="res/mipmap-xxxhdpi/ic_launcher.png" width="96" height="96" alt="X Video Saver Icon" />
</p>

一款 **100% 纯原生 Android SDK（Java / API 26–34）+ 本地离线 WebView SPA** 打造的轻量级 **X（Twitter）视频下载器与剪贴板仓库一体化应用**。**零 AndroidX、零 Gradle、零第三方依赖库、零外部 CDN**，整包 APK 仅约 **137 KB**。

---

## 核心特性

### 1. X 视频批量解析与下载工作台
- **剪贴板仓库自动联动**：直接从内置 SQLite 剪贴板库提取 `x.com` / `twitter.com` 帖子链接（按 status ID 去重并保留最新记录），支持 `最新优先 / 最早优先` 排序、起始位置与数量范围筛选、一键「仅未下载」勾选以及手动粘贴多条链接。
- **高码率 MP4 解析**：原生 4 线程池调用 `api.fxtwitter.com`，自动从多档视频流中挑选最高码率 MP4，支持多视频帖子（`X_<tweetId>_<idx>.mp4`）。
- **系统下载器与实时进度**：通过系统 `DownloadManager` 保存至公共相册目录 `Pictures/Gallery/owner/X视频/`，实时回显等待/百分比/完成/重试状态，持久化记录已下载条目并在列表高亮标注。
- **严格安全沙箱**：页面脚本、样式与图标全部内置离线加载；CSP 严格限制仅允许 `https://*.twimg.com` 作为封面图源，杜绝外链脚本与任意域名跳转。

### 2. 内置剪贴板仓库（ClipVault）
- **本地 SQLite（WAL）持久化**：自动去重上浮、按上限（10–10,000 条可调）自动裁剪旧记录，支持关键词搜索与 `全部 / 链接 / 号码 / 文字` 四类自动分类。
- **一键联动解析**：含 X 链接的剪贴板卡片自动带徽标与下载状态，支持直接跳转至「X 视频」视图一键解析该帖视频。
- **可选 Root 低功耗后台采集守护**：附带 `daemon/clipvault.sh` 与 `RootReader` / `SystemReader` 事件监听链路，无需切换输入法即可监听剪贴板变化（锁屏自动暂停，非 Root 设备仍可使用手动「收录当前」与粘贴解析）。

### 3. 轻盈动效与离线构建
- 鼠尾草绿纸面风格 UI，单行固定分段导航、流畅手风琴抽屉、里程表步进器、骨架屏与卡片操作菜单，在「X 视频」与「剪贴板」双视图间切换零中断。
- 无需 Gradle 或 Maven 仓库，仅依赖 JDK 17 与标准 Android SDK 命令行工具即可完全离线构建。

---

## 环境与离线构建

依赖环境：
- JDK 17（`javac --release 11`）
- Android SDK `android.jar`（API 34+，最低兼容 `minSdk 26`）
- `aapt2`、`d8`、`zipalign`、`apksigner`、`python3`

### 构建正式 / 本地测试 APK

```bash
SDK=/path/to/android-sdk AAPT2=/path/to/aapt2 bash build.sh
```

输出产物：`build/xvideo-saver.apk`（使用 `bash build.sh --qa` 可构建隔离测试包 `build/xvideo-saver-qa.apk`）。

- 未指定签名环境变量时，`build.sh` 会自动生成本地测试签名 `build/local-test.p12`（已在 `.gitignore` 中排除）。
- 使用自有发布签名时，请通过环境变量传入（切勿提交私钥或密码至仓库）：

```bash
XV_KEYSTORE=/path/to/release.p12 \
XV_KEY_ALIAS=your-alias \
XV_KS_PASS=env:MY_KS_PASS \
bash build.sh
```

### 运行契约与单元测试

```bash
python3 tests/contract.py
SQLITE_JDBC=/path/to/sqlite-jdbc.jar bash tests/run.sh
```

---

## 目录结构

```text
├── AndroidManifest.xml
├── build.sh                     # 离线命令行构建脚本 (aapt2 -> javac -> d8 -> zipalign -> apksigner)
├── assets/
│   ├── index.html               # 离线单页应用骨架（严格 CSP）
│   ├── styles.css               # 鼠尾草绿纸面视觉系统与微动效样式
│   └── app.js                   # 双视图工作台、Native 桥接与桌面浏览器 Mock
├── res/                         # 矢量图标与多密度应用图标
├── src/app/xvideo/
│   ├── MainActivity.java        # WebView 宿主、@JavascriptInterface 桥接与前景同步
│   ├── FxTwitter.java           # fxtwitter 帖子解析与 twimg URL 校验
│   ├── Downloads.java           # DownloadManager 入队、进度轮询与已下载记录
│   ├── XLinks.java              # X / Twitter 链接提取与规范化
│   ├── ClipStore.java           # SQLite 剪贴板仓库 CRUD、分页查询与上限裁剪
│   ├── Classifier.java          # 链接 / 号码 / 文字自动分类器
│   ├── Collector.java           # 采集开关、上限与状态管理
│   └── RootReader.java / SystemReader.java  # 可选 Root 后台剪贴板事件监听
├── daemon/
│   └── clipvault.sh             # 可选 Root 开机守护脚本（低功耗事件监听）
└── tests/                       # 契约校验、队列逻辑、UI 回归与 SQLite 单元测试
```

---

## 致谢与许可

- 本项目源码采用 [MIT License](./LICENSE) 开源。
- 交互与微动效模式适配自开源项目 **Lucian UX/UI Prompt**（MIT License），详见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
