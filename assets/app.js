/* X 视频 × 剪贴板仓库 V2 — 前端 SPA（纯离线）
 * 桥接契约见 SPEC.md §3：JS → window.Native.*；Native → window.on*()/window.__onBack()
 * 安全：所有用户/剪贴板/推文文本均以 textContent 渲染。
 * 交互动效参考移植自 Lucian UX/UI Prompt (#031, #044, #018, #416, #041, #079, #039, #004, #008, #433, #435, #436, #439)：
 * MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/
 */
(function () {
  'use strict';

  /* =====================================================================
   * 0. 浏览器预览 Mock（仅在 !window.Native 时挂载；真机绝不覆盖）
   * ===================================================================== */
  var mockMode = !window.Native;
  if (mockMode) {
    window.Native = createMockNative();
    window.__XV_MOCK__ = true;
  }

  function svgThumb(label, hue) {
    var h1 = ((hue % 360) + 360) % 360;
    var h2 = (h1 + 28) % 360;
    var safeLabel = String(label || 'MP4').replace(/[<>&"']/g, '');
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">' +
      '<defs>' +
      '<linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="hsl(' + h1 + ',36%,24%)"/>' +
      '<stop offset="55%" stop-color="hsl(' + h2 + ',34%,38%)"/>' +
      '<stop offset="100%" stop-color="hsl(' + h1 + ',30%,54%)"/>' +
      '</linearGradient>' +
      '<radialGradient id="gl" cx="76%" cy="22%" r="48%">' +
      '<stop offset="0%" stop-color="rgba(255,255,255,0.28)"/>' +
      '<stop offset="100%" stop-color="rgba(255,255,255,0)"/>' +
      '</radialGradient>' +
      '</defs>' +
      '<rect width="640" height="360" fill="url(#g)"/>' +
      '<rect width="640" height="360" fill="url(#gl)"/>' +
      '<path d="M0 290 Q170 220 340 268 T640 245 L640 360 L0 360 Z" fill="rgba(12,30,24,0.28)"/>' +
      '<path d="M0 320 Q210 260 410 302 T640 282 L640 360 L0 360 Z" fill="rgba(12,30,24,0.34)"/>' +
      '<circle cx="320" cy="172" r="44" fill="rgba(255,255,255,0.22)" stroke="rgba(255,255,255,0.45)" stroke-width="2"/>' +
      '<path d="M308 152v40l32-20z" fill="#F4F9F6"/>' +
      '<text x="24" y="42" font-size="20" font-weight="600" font-family="sans-serif" fill="rgba(255,255,255,0.72)">' + safeLabel + '</text>' +
      '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function createMockNative() {
    var X_RE = /(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/(?:[\w]+\/status|i\/(?:web\/)?status)\/(\d+)/gi;
    var LINK_RE = /(?:https?:\/\/|ftp:\/\/|www\.)\S+|(?:^|[^\w@])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|cn|net|org|io|dev|app|co|me|tv|xyz|edu|gov|uk|de|jp)(?=[\/:?#\s]|$)/i;
    var NUM_RE = /^\+?[0-9][0-9\s().-]*$/;
    function classify(t) {
      if (LINK_RE.test(t)) return '链接';
      if (NUM_RE.test(t) && t.replace(/\D/g, '').length > 0) return '号码';
      return '文字';
    }
    function cb(name, args, delay) {
      setTimeout(function () {
        if (typeof window[name] === 'function') window[name].apply(window, args);
      }, delay == null ? 120 : delay);
    }
    var now = Date.now(), seq = 0, clips = [];
    function add(text, ago) {
      seq++;
      clips.push({ id: seq, text: text, category: classify(text), created: now - ago });
    }
    var samples = [
      'https://x.com/nasa/status/1790000000000000011 火箭发射回放，太震撼了',
      '138 0013 8000',
      '明天上午十点在三楼会议室评审合并方案，记得带上测试报告。',
      'https://twitter.com/i/web/status/1790000000000000022',
      '<img src=x onerror=alert(1)> 这段文字应当被原样显示而不是执行',
      'https://x.com/someone/status/1790000000000000001 （这个帖子会解析失败）',
      'www.example.com/docs?id=42',
      '+86 (21) 5555-0199',
      '这是一段很长的文字。\n第二行：剪贴板仓库合并到 X 视频之后，卡片正文最多显示四行，点击卡片可以查看全文并自由划选复制。\n第三行：长按卡片或点击右上角的 ··· 可以打开操作菜单。\n第四行：删除操作需要二次确认。\n第五行：这一行在列表中应当被省略。\n第六行：但在详情弹窗中可以滚动查看。',
      'https://mobile.twitter.com/dev/status/1790000000000000033 两段视频',
      'https://x.com/empty/status/1790000000000000003 只有图片没有视频',
      'https://x.com/gone/status/1790000000000000002',
      'https://x.com/flaky/status/1790000000000000005 下载会在中途失败一次',
      '取件码 6-2-1408',
      'github.com',
      'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
      'superlongtokenwithoutanyspaces_' + 'abcdefghij'.repeat(12)
    ];
    samples.forEach(function (t, i) { add(t, i * 3600e3 + 60e3); });
    for (var i = 0; i < 96; i++) {
      var k = i % 4;
      add(k === 0 ? 'https://x.com/user' + i + '/status/18' + String(10000000000000000 + i * 7919) :
        k === 1 ? '400-820-' + String(1000 + i) :
          k === 2 ? '随手记 #' + i + '：今天的灵感是把复制过的内容都收好。' :
            'https://news.example.org/article/' + i, (samples.length + i) * 5400e3);
    }
    clips.sort(function (a, b) { return b.created - a.created || b.id - a.id; });
    var doneKeys = new Set(['1790000000000000022_1']);
    var dl = {}, tokenSeq = 100, failedOnce = {};
    var st = { enabled: true, limit: 1000, rawStatus: '运行中 · 事件监听' };
    function running() { return st.enabled && (st.rawStatus.indexOf('运行中') >= 0 || st.rawStatus.indexOf('锁屏暂停') >= 0); }
    function fp() {
      var maxC = 0, sum = 0;
      clips.forEach(function (c) { maxC = Math.max(maxC, c.created); sum += c.id; });
      return clips.length + ':' + maxC + ':' + sum;
    }
    function settingsJson() {
      return JSON.stringify({ enabled: st.enabled, limit: st.limit, rawStatus: st.rawStatus, running: running(), fingerprint: fp() });
    }
    function xIdsOf(t) {
      var out = [], m; X_RE.lastIndex = 0;
      while ((m = X_RE.exec(t))) if (out.indexOf(m[1]) < 0) out.push(m[1]);
      return out;
    }
    function dlTweetIds() {
      var s = new Set(); doneKeys.forEach(function (k) { s.add(k.split('_')[0]); });
      return s;
    }
    function upsert(text) {
      text = String(text).trim(); if (!text) return false;
      var ex = clips.find(function (c) { return c.text === text; });
      if (ex) { ex.created = Date.now(); ex.category = classify(text); }
      else { seq++; clips.push({ id: seq, text: text, category: classify(text), created: Date.now() }); }
      clips.sort(function (a, b) { return b.created - a.created || b.id - a.id; });
      clips = clips.slice(0, st.limit);
      return true;
    }
    function sync(dbChanged) {
      cb('onVaultSync', [JSON.stringify({ fingerprint: fp(), dbChanged: !!dbChanged, enabled: st.enabled, rawStatus: st.rawStatus, running: running() })]);
    }
    setTimeout(function () { if (upsert('https://x.com/live/status/1790000000000000044 新收录的视频帖')) sync(true); }, 9000);

    return {
      getXLinks: function () {
        var seen = {}, links = [], dIds = dlTweetIds();
        clips.forEach(function (c) {
          xIdsOf(c.text).forEach(function (id) {
            if (seen[id]) return; seen[id] = 1;
            links.push({ id: id, url: 'https://x.com/i/status/' + id, time: c.created, clipId: c.id, downloaded: dIds.has(id) });
          });
        });
        cb('onXLinksLoaded', [JSON.stringify({ totalClips: clips.length, links: links })], 240);
      },
      fetchTweet: function (id) {
        id = String(id);
        if (!/^\d+$/.test(id)) { cb('onTweetFailed', [id, '链接格式不正确']); return; }
        var delay = 300 + Math.random() * 600;
        if (/0001$/.test(id)) { cb('onTweetFailed', [id, '读取失败，请检查网络或稍后重试'], delay); return; }
        if (/0002$/.test(id)) { cb('onTweetParsed', [id, JSON.stringify({ code: 404, message: 'NOT_FOUND', tweet: null })], delay); return; }
        var nVid = /0033$/.test(id) ? 2 : /0003$/.test(id) ? 0 : 1;
        var videos = [];
        for (var i = 0; i < nVid; i++) {
          videos.push({
            url: 'https://video.twimg.com/ext_tw_video/' + id + '/pu/vid/720x1280/fallback' + i + '.mp4',
            duration: 12.4 + i * 30 + (i ? 0 : 0.3),
            variants: [
              { url: 'https://video.twimg.com/ext_tw_video/' + id + '/pu/pl/playlist.m3u8', content_type: 'application/x-mpegURL' },
              { url: 'https://video.twimg.com/ext_tw_video/' + id + '/pu/vid/320x568/low' + i + '.mp4?tag=12', content_type: 'video/mp4', bitrate: 632000 },
              { url: 'https://video.twimg.com/ext_tw_video/' + id + '/pu/vid/720x1280/high' + i + '.mp4?tag=12', content_type: 'video/mp4', bitrate: 2176000 }
            ]
          });
        }
        var tweet = {
          id: id,
          text: '模拟帖子 ' + id.slice(-4) + '：<b>不应被解析为 HTML</b> 火箭点火升空全流程高清回放，镜头穿云破雾，卡片正文优雅展示两行摘要。',
          author: { screen_name: 'mock_' + id.slice(-3), name: 'Mock' },
          media: nVid ? { videos: videos } : { photos: [{ url: 'https://pbs.twimg.com/media/x.jpg' }] }
        };
        cb('onTweetParsed', [id, JSON.stringify({ code: 200, message: 'OK', tweet: tweet })], delay);
      },
      downloadVideo: function (key, url, fileName) {
        var okUrl = isSafeVideoUrl(url);
        if (!/^\d+_\d+$/.test(key) || !okUrl || !/^[A-Za-z0-9._-]+\.mp4$/.test(fileName)) { cb('onDownloadError', [key, '视频地址不安全，已拦截']); return; }
        var token = String(++tokenSeq);
        dl[token] = { key: key, start: Date.now() };
        cb('onDownloadQueued', [key, token], 320);
      },
      checkDownload: function (key, token) {
        var d = dl[token]; if (!d) { cb('onDownloadProgress', [key, 'failed', 0, '失败']); return; }
        var t = Date.now() - d.start;
        if (t < 1400) { cb('onDownloadProgress', [key, 'pending', 0, '等待中']); return; }
        var p = Math.min(100, Math.round((t - 1400) / 55));
        if (/0005_\d+$/.test(key) && !failedOnce[key] && p >= 45) { failedOnce[key] = 1; delete dl[token]; cb('onDownloadProgress', [key, 'failed', p, '失败']); return; }
        if (p >= 100) { doneKeys.add(key); cb('onDownloadProgress', [key, 'done', 100, '已保存']); return; }
        cb('onDownloadProgress', [key, 'running', p, p + '%']);
      },
      isVideoDownloaded: function (key) { return doneKeys.has(String(key)); },
      getDownloadedTweetIds: function () { return JSON.stringify(Array.from(dlTweetIds())); },
      queryClips: function (query, category, limit) {
        query = String(query == null ? '' : query); category = category || '全部';
        limit = Math.max(1, Math.min(10000, parseInt(limit, 10) || 80));
        var q = query.toLowerCase(), dIds = dlTweetIds();
        var matched = clips.filter(function (c) { return c.text.toLowerCase().indexOf(q) >= 0; });
        var counts = { '全部': matched.length, '链接': 0, '号码': 0, '文字': 0 };
        matched.forEach(function (c) { counts[c.category] = (counts[c.category] || 0) + 1; });
        var inCat = matched.filter(function (c) { return category === '全部' || c.category === category; });
        var items = inCat.slice(0, limit).map(function (c) {
          var ids = xIdsOf(c.text);
          return { id: c.id, text: c.text, category: c.category, created: c.created, xIds: ids, downloaded: ids.some(function (x) { return dIds.has(x); }) };
        });
        cb('onClipsLoaded', [JSON.stringify({ query: query, category: category, limit: limit, totalMatched: inCat.length, hasMore: inCat.length > limit, counts: counts, fingerprint: fp(), items: items })], 140);
      },
      captureCurrentClipboard: function () {
        var ok = upsert('预览收录 ' + new Date().toLocaleTimeString());
        cb('onCaptureCurrentResult', [ok, ok ? '已收录' : '剪贴板暂无内容']);
      },
      copyText: function (text) {
        try { if (navigator.clipboard) navigator.clipboard.writeText(String(text)).catch(function () { }); } catch (e) { }
        cb('onToast', ['已复制'], 40);
      },
      deleteClip: function (id) {
        var n = clips.length;
        clips = clips.filter(function (c) { return c.id !== Number(id); });
        cb('onClipDeleted', [Number(id), clips.length < n]);
      },
      getCollectorSettings: function () { cb('onCollectorSettings', [settingsJson()]); },
      setAutoCapture: function (enabled) {
        st.enabled = !!enabled;
        st.rawStatus = st.enabled ? '尚未启动' : '已停止';
        cb('onAutoCaptureChanged', [st.enabled, st.enabled ? '已开启自动收录，后台守护将在约 15 秒内启动' : '已关闭自动收录，采集服务即将停止'], 380);
        cb('onCollectorSettings', [settingsJson()], 400);
        if (st.enabled) setTimeout(function () { if (st.enabled) { st.rawStatus = '运行中 · 事件监听'; sync(false); } }, 3000);
      },
      setClipLimit: function (limit) {
        limit = parseInt(limit, 10);
        if (!(limit >= 10 && limit <= 10000)) { cb('onClipLimitResult', [false, st.limit, '请输入 10–10000']); return; }
        st.limit = limit; var n = clips.length; clips = clips.slice(0, limit);
        cb('onClipLimitResult', [true, limit, '上限已更新'], 200);
        cb('onCollectorSettings', [settingsJson()], 220);
        if (clips.length !== n) sync(true);
      }
    };
  }

  /* =====================================================================
   * 1. 基础工具与安全校验
   * ===================================================================== */
  var N = window.Native;
  var $ = function (id) { return document.getElementById(id); };
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var X_RE_SRC = '(?:https?:\\/\\/)?(?:www\\.|mobile\\.)?(?:x\\.com|twitter\\.com)\\/(?:[\\w]+\\/status|i\\/(?:web\\/)?status)\\/(\\d+)';
  var prefersReducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function call(name) {
    var args = Array.prototype.slice.call(arguments, 1);
    try {
      if (N && typeof N[name] === 'function') return N[name].apply(N, args);
      console.warn('Native.' + name + ' 不可用');
    } catch (e) { console.warn('Native.' + name + ' 调用失败', e); }
    return undefined;
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = String(text);
    return e;
  }
  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    }
    return node;
  }
  function replaceContent(parent, fragment) {
    parent.textContent = '';
    parent.appendChild(fragment);
  }
  function makeCheckIcon() {
    var wrap = el('span', 'hcheck');
    wrap.setAttribute('aria-hidden', 'true');
    var svg = svgEl('svg', { viewBox: '0 0 24 24' });
    svg.appendChild(svgEl('path', { d: 'm5.5 12.5 4 4 9-9.5' }));
    wrap.appendChild(svg);
    return wrap;
  }
  function makeCopyButtonIcons() {
    var bg = el('span', 'clip-act-bg');
    bg.setAttribute('aria-hidden', 'true');
    var cp = svgEl('svg', { class: 'u008-cp', viewBox: '0 0 24 24' });
    cp.appendChild(svgEl('rect', { x: '8.5', y: '8.5', width: '11', height: '11', rx: '2.5' }));
    cp.appendChild(svgEl('path', { d: 'M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2' }));
    var ok = svgEl('svg', { class: 'u008-ok', viewBox: '0 0 24 24' });
    ok.appendChild(svgEl('path', { d: 'M5.5 12.5l4.2 4.2L18.5 8' }));
    bg.append(cp, ok);
    return bg;
  }
  function makePlayButtonIcon() {
    var bg = el('span', 'clip-act-bg');
    bg.setAttribute('aria-hidden', 'true');
    var svg = svgEl('svg', { viewBox: '0 0 16 16' });
    svg.appendChild(svgEl('path', { d: 'M4.2 3.1a1 1 0 0 1 1.5-.86l7.1 4.4a1 1 0 0 1 0 1.72l-7.1 4.4a1 1 0 0 1-1.5-.86V3.1Z' }));
    bg.appendChild(svg);
    return bg;
  }
  function parseJson(raw) {
    if (raw == null) return null;
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }
  function extractIds(text) {
    var re = new RegExp(X_RE_SRC, 'gi'), out = [], m;
    while ((m = re.exec(String(text || '')))) if (out.indexOf(m[1]) < 0) out.push(m[1]);
    return out;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtShort(ts) {
    var d = new Date(Number(ts) || 0);
    return pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtLong(ts) {
    try { return new Date(Number(ts) || 0).toLocaleString(); } catch (e) { return fmtShort(ts); }
  }
  function isSafeVideoUrl(url) {
    try {
      var u = new URL(url);
      return u.protocol === 'https:' && !u.username && !u.password && /\.twimg\.com$/i.test(u.hostname);
    } catch (e) { return false; }
  }
  function isSafeThumbnail(url) {
    if (typeof url !== 'string') return false;
    var match = /^https:\/\/((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+twimg\.com)(?::443)?(?:[/?#]|$)/i.exec(url);
    return !!match && match[1].length <= 253 && !/[\s\\\x00-\x1f\x7f]/.test(url) && isSafeVideoUrl(url);
  }

  /* =====================================================================
   * 2. 全局 Toast（Lucian #435 双向弹入/滑出退场）与情境浮岛通知
   * ===================================================================== */
  /* Lucian UX/UI Prompt #435 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#435 */
  var toastTimer = 0, toastLeaveTimer = 0;
  function toast(msg) {
    if (!msg) return;
    var t = $('toast');
    clearTimeout(toastTimer);
    clearTimeout(toastLeaveTimer);
    t.textContent = String(msg);
    t.classList.remove('is-open', 'is-leaving');
    t.hidden = false;
    void t.offsetWidth;
    t.classList.add('is-open');
    toastTimer = setTimeout(function () {
      t.classList.remove('is-open');
      t.classList.add('is-leaving');
      toastLeaveTimer = setTimeout(function () {
        if (!t.classList.contains('is-leaving')) return;
        t.classList.remove('is-leaving');
        t.hidden = true;
      }, prefersReducedMotion ? 1 : 250);
    }, 2200);
  }

  var dockNoticeTimer = 0, dockSticky = false;
  function syncDockVisibility() {
    var show = currentTab === 'video' && (pendingIds.size > 0 || items.size > 0 || parseErrors > 0 || dockSticky);
    var dock = $('dock');
    dock.classList.toggle('is-visible', show);
    document.body.classList.toggle('has-dock', show);
  }
  function setNotice(msg, stickyMs) {
    $('notice').textContent = String(msg);
    if (stickyMs) {
      dockSticky = true;
      clearTimeout(dockNoticeTimer);
      dockNoticeTimer = setTimeout(function () {
        dockSticky = false;
        syncDockVisibility();
      }, stickyMs);
    }
    syncDockVisibility();
  }

  /* =====================================================================
   * 3. 顶部固定果冻导航栏（Lucian #416 + #041）与视图切换
   * ===================================================================== */
  /* Lucian UX/UI Prompt #416 & #041 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#416 */
  var currentTab = 'video', scrollMem = { video: 0, clips: 0 };

  function positionSegThumb(tab, dir, animate) {
    var seg = $('mainSegment'), th = $('segThumb');
    var btn = tab === 'clips' ? $('tabClips') : $('tabVideo');
    if (!seg || !th || !btn) return;
    var W = seg.clientWidth;
    if (!W) return;
    var l = btn.offsetLeft;
    var r = W - btn.offsetLeft - btn.offsetWidth;
    if (!animate) th.style.transition = 'none';
    th.style.setProperty('--tl', dir > 0 ? '.52s' : '.30s');
    th.style.setProperty('--tr', dir > 0 ? '.30s' : '.52s');
    th.style.setProperty('--l', l + 'px');
    th.style.setProperty('--r', r + 'px');
    if (!animate) { void th.offsetWidth; th.style.transition = ''; }
  }

  function setTab(tab) {
    if (tab === currentTab) return;
    blurPanelInput($(currentTab === 'video' ? 'viewVideo' : 'viewClips'));
    closeOrderListbox(false);
    var dir = tab === 'clips' ? 1 : -1;
    scrollMem[currentTab] = window.scrollY;
    currentTab = tab;
    var isVideo = tab === 'video';
    document.body.classList.toggle('tab-video', isVideo);
    document.body.classList.toggle('tab-clips', !isVideo);
    var vVideo = $('viewVideo'), vClips = $('viewClips');
    vVideo.hidden = !isVideo;
    vClips.hidden = isVideo;
    var entering = isVideo ? vVideo : vClips;
    entering.classList.remove('view-enter-left', 'view-enter-right');
    void entering.offsetWidth;
    entering.classList.add(dir > 0 ? 'view-enter-right' : 'view-enter-left');
    $('tabVideo').classList.toggle('active', isVideo);
    $('tabClips').classList.toggle('active', !isVideo);
    $('tabVideo').setAttribute('aria-selected', String(isVideo));
    $('tabClips').setAttribute('aria-selected', String(!isVideo));
    positionSegThumb(tab, dir, true);
    document.title = isVideo ? 'X 视频' : '剪贴板 · X 视频';
    syncDockVisibility();
    if (!isVideo) requestAnimationFrame(function () { positionChipsPill(false); });
    window.scrollTo(0, scrollMem[tab] || 0);
  }

  /* =====================================================================
   * 3b. 软键盘双保险感知（focusin/focusout + visualViewport + innerHeight）
   * ===================================================================== */
  var kbdBaseW = window.innerWidth || 0;
  var kbdBaseH = Math.max(window.innerHeight || 0, (window.visualViewport && window.visualViewport.height) || 0);
  var kbdCloseTimer = 0;
  var kbdScrollTimer = 0;

  function isTextEditable(node) {
    if (!node || node.nodeType !== 1) return false;
    var tag = node.tagName;
    if (tag === 'TEXTAREA') return !node.disabled && !node.readOnly;
    if (tag === 'INPUT') {
      var t = (node.getAttribute('type') || 'text').toLowerCase();
      return t !== 'checkbox' && t !== 'radio' && t !== 'button' && t !== 'submit' &&
        t !== 'reset' && t !== 'hidden' && t !== 'range' && t !== 'color' && t !== 'file' && t !== 'image' &&
        !node.disabled && !node.readOnly;
    }
    return !!node.isContentEditable;
  }

  function isViewportShrunkForKbd() {
    var curW = window.innerWidth || 0;
    var vvH = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 0;
    var winH = window.innerHeight || vvH;
    var curMaxH = Math.max(vvH, winH);
    var curMinH = Math.min(vvH, winH);
    if (Math.abs(curW - kbdBaseW) > 60) {
      // adjustResize 旋转时两个高度都可能已扣除键盘，旧宽度可作全屏高度参考。
      var rotated = window.screen && Math.abs(window.screen.height - kbdBaseW) < 80 &&
        Math.abs(window.screen.width - curW) < 80;
      kbdBaseH = rotated ? Math.max(winH, kbdBaseW) : winH;
      kbdBaseW = curW;
    } else if (curMaxH > kbdBaseH) {
      kbdBaseH = curMaxH;
    }
    return (kbdBaseH - curMinH) >= 120;
  }

  function ensureInputVisible(target) {
    if (!target || !isTextEditable(target)) return;
    if (target.closest && target.closest('.modal, .settings')) return;
    var scrollTarget = target.id === 'links' ? ($('manualPanel') || target) : target;
    var rect = scrollTarget.getBoundingClientRect();
    var vpH = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 0;
    var topBarH = ($('topbar') && $('topbar').offsetHeight) || 58;
    var margin = 12;
    var offset = (window.visualViewport && window.visualViewport.offsetTop) || 0;
    var top = Math.max(topBarH, offset) + margin;
    var bottom = offset + vpH - margin;
    if (rect.height > bottom - top) rect = target.getBoundingClientRect();
    var delta = rect.top < top ? rect.top - top : Math.max(0, rect.bottom - bottom);
    if (rect.top <= top && rect.bottom >= bottom) return;
    if (delta) window.scrollBy({ top: delta, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  }

  function scheduleEnsureInputVisible(target, delay) {
    clearTimeout(kbdScrollTimer);
    kbdScrollTimer = setTimeout(function () {
      if (target === document.activeElement) ensureInputVisible(target);
    }, delay == null ? 160 : delay);
  }

  function syncKeyboardState(focusing) {
    var active = isTextEditable(document.activeElement);
    var shrunk = isViewportShrunkForKbd();
    if (active && (focusing || shrunk)) {
      clearTimeout(kbdCloseTimer);
      kbdCloseTimer = 0;
      document.body.classList.add('kbd-open');
      if (shrunk) return;
    }
    if (kbdCloseTimer) return;
    kbdCloseTimer = setTimeout(function () {
      kbdCloseTimer = 0;
      if (!isTextEditable(document.activeElement) || !isViewportShrunkForKbd()) {
        document.body.classList.remove('kbd-open');
      }
    }, focusing ? 400 : 120);
  }

  function bindKeyboardGuard() {
    document.addEventListener('focusin', function (e) {
      if (isTextEditable(e.target)) {
        syncKeyboardState(true);
        if (e.target.id === 'links' || e.target.id === 'searchInput') {
          scheduleEnsureInputVisible(e.target, 160);
        }
      }
    });
    document.addEventListener('focusout', function () {
      clearTimeout(kbdScrollTimer);
      clearTimeout(kbdCloseTimer);
      kbdCloseTimer = 0;
      syncKeyboardState();
    });
    window.addEventListener('resize', function () {
      syncKeyboardState();
      if (isTextEditable(document.activeElement)) {
        scheduleEnsureInputVisible(document.activeElement, 100);
      }
    }, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () {
        syncKeyboardState();
        if (isTextEditable(document.activeElement)) {
          scheduleEnsureInputVisible(document.activeElement, 100);
        }
      }, { passive: true });
    }
  }

  /* =====================================================================
   * 4. 全界面双向动画弹层控制器（LayerAnimator，杜绝 hidden 瞬隐）
   * ===================================================================== */
  var layers = [];
  var layerHooks = {};
  var maskTimer = 0;

  function syncMask() {
    var needMask = layers.some(function (id) { return id !== 'settings'; });
    var mask = $('mask');
    clearTimeout(maskTimer);
    if (needMask) {
      mask.classList.remove('is-closing');
      if (mask.hidden) {
        mask.hidden = false;
        void mask.offsetWidth;
      }
      mask.classList.add('is-open');
    } else if (!mask.hidden) {
      mask.classList.remove('is-open');
      mask.classList.add('is-closing');
      maskTimer = setTimeout(function () {
        if (!mask.classList.contains('is-closing')) return;
        mask.classList.remove('is-closing');
        mask.hidden = true;
      }, prefersReducedMotion ? 1 : 230);
    }
    document.body.classList.toggle('locked', layers.length > 0);
  }

  function openLayer(id) {
    if (layers.indexOf(id) >= 0) return;
    closeOrderListbox(false);
    layers.push(id);
    var node = $(id);
    clearTimeout(node._closeTimer);
    node.classList.remove('is-closing');
    node.hidden = false;
    void node.offsetWidth;
    node.classList.add('is-open');
    syncMask();
  }

  function closeLayer(id) {
    var i = layers.indexOf(id);
    if (i < 0) return;
    layers.splice(i, 1);
    var node = $(id);
    blurPanelInput(node);
    clearTimeout(node._closeTimer);
    node.classList.remove('is-open');
    node.classList.add('is-closing');
    var dur = prefersReducedMotion ? 1 : (id === 'settings' ? 270 : 250);
    node._closeTimer = setTimeout(function () {
      if (!node.classList.contains('is-closing')) return;
      node.classList.remove('is-closing');
      node.hidden = true;
    }, dur);
    if (layerHooks[id]) layerHooks[id]();
    syncMask();
  }

  function closeTop() {
    if (isOrderListboxOpen()) {
      closeOrderListbox(true);
      return true;
    }
    if (!layers.length) return false;
    closeLayer(layers[layers.length - 1]);
    return true;
  }

  function closeAll() {
    closeOrderListbox(false);
    while (layers.length) closeLayer(layers[layers.length - 1]);
  }

  window.__onBack = function () { return closeTop() ? 'handled' : 'exit'; };

  /* =====================================================================
   * 5. Lucian #031 自定义玻璃排序下拉抽屉 + #044 手风琴 + #018 滚动步进器
   * ===================================================================== */
  /* Lucian UX/UI Prompt #031 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#031 */
  var orderOptions = [];
  var orderSelectedIdx = 0;
  var orderActiveIdx = 0;

  function isOrderListboxOpen() {
    return $('orderListbox').classList.contains('is-open');
  }
  function updateOrderHighlight() {
    $('orderHighlight').style.setProperty('--i', String(orderActiveIdx));
    if (orderOptions[orderActiveIdx]) {
      $('orderListbox').setAttribute('aria-activedescendant', orderOptions[orderActiveIdx].id);
    }
  }
  function openOrderListbox() {
    $('orderWrap').classList.add('is-open');
    $('orderTrigger').setAttribute('aria-expanded', 'true');
    $('orderListbox').classList.add('is-open');
    orderActiveIdx = orderSelectedIdx;
    updateOrderHighlight();
    $('orderListbox').focus({ preventScroll: true });
  }
  function closeOrderListbox(refocus) {
    if (!isOrderListboxOpen()) return;
    $('orderWrap').classList.remove('is-open');
    $('orderTrigger').setAttribute('aria-expanded', 'false');
    $('orderListbox').classList.remove('is-open');
    if (refocus) $('orderTrigger').focus({ preventScroll: true });
  }
  function selectOrder(idx, emitChange) {
    if (idx < 0 || idx >= orderOptions.length) return;
    var changed = idx !== orderSelectedIdx;
    orderSelectedIdx = idx;
    orderActiveIdx = idx;
    var opt = orderOptions[idx];
    var val = opt.dataset.val;
    $('historyOrder').value = val;
    $('orderWrap').classList.toggle('is-old', val === 'old');
    orderOptions.forEach(function (li, k) { li.setAttribute('aria-selected', String(k === idx)); });
    updateOrderHighlight();
    var lbl = $('orderLabel');
    lbl.textContent = val === 'old' ? '最早优先' : '最新优先';
    if (changed && !prefersReducedMotion) {
      lbl.classList.remove('is-flip');
      void lbl.offsetWidth;
      lbl.classList.add('is-flip');
    }
    closeOrderListbox(true);
    if (emitChange && changed) renderHistory(false);
  }

  /* Lucian UX/UI Prompt #018 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#018 */
  function createOdometerStepper(cfg) {
    var stepEl = $(cfg.stepId);
    var decBtn = $(cfg.decId);
    var incBtn = $(cfg.incId);
    var midEl = $(cfg.midId);
    var odoEl = $(cfg.odoId);
    var inputEl = $(cfg.inputId);
    var cols = Array.prototype.slice.call(odoEl.querySelectorAll('.u018-col'));
    var ROW_H = 28;

    cols.forEach(function (c) {
      var frag = document.createDocumentFragment();
      for (var d = 0; d < 10; d++) {
        frag.appendChild(el('span', '', String(d)));
      }
      replaceContent(c, frag);
    });

    function getBounds() {
      return { min: cfg.getMin(), max: cfg.getMax() };
    }
    function shake() {
      stepEl.classList.remove('is-shake');
      void stepEl.offsetWidth;
      stepEl.classList.add('is-shake');
    }
    function renderValue(v) {
      var b = getBounds();
      var clamped = Math.max(b.min, Math.min(b.max, parseInt(v, 10) || b.min));
      inputEl.value = String(clamped);
      inputEl.min = String(b.min);
      inputEl.max = String(b.max);
      var h = Math.floor(clamped / 100) % 10;
      var t = Math.floor(clamped / 10) % 10;
      var o = clamped % 10;
      cols[0].style.transform = 'translateY(' + (-h * ROW_H) + 'px)';
      cols[0].classList.toggle('is-hide', clamped < 100);
      cols[1].style.transform = 'translateY(' + (-t * ROW_H) + 'px)';
      cols[1].classList.toggle('is-hide', clamped < 10);
      cols[2].style.transform = 'translateY(' + (-o * ROW_H) + 'px)';
      decBtn.setAttribute('aria-disabled', String(clamped <= b.min));
      incBtn.setAttribute('aria-disabled', String(clamped >= b.max));
      return clamped;
    }
    function bump(delta) {
      var b = getBounds();
      var cur = parseInt(inputEl.value, 10) || b.min;
      var next = cur + delta;
      if (next < b.min || next > b.max) {
        shake();
        return;
      }
      renderValue(next);
      cfg.onChange(next);
    }

    decBtn.addEventListener('click', function () { bump(-1); });
    incBtn.addEventListener('click', function () { bump(1); });
    inputEl.addEventListener('focus', function () {
      midEl.classList.add('is-editing');
      setTimeout(function () { try { inputEl.select(); } catch (e) { } }, 0);
    });
    inputEl.addEventListener('blur', function () {
      midEl.classList.remove('is-editing');
      var val = renderValue(inputEl.value);
      cfg.onChange(val);
    });
    inputEl.addEventListener('change', function () {
      var val = renderValue(inputEl.value);
      cfg.onChange(val);
    });
    inputEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { inputEl.blur(); }
    });

    return { sync: renderValue };
  }

  var startStepperCtl = null, amountStepperCtl = null;

  /* Lucian UX/UI Prompt #044 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#044 */
  function blurPanelInput(panel) {
    var active = document.activeElement;
    if (isTextEditable(active) && panel.contains(active)) active.blur();
  }
  function clearAccordionTransition(bodyEl) {
    if (bodyEl._accTimer) {
      clearTimeout(bodyEl._accTimer);
      bodyEl._accTimer = 0;
    }
    if (bodyEl._accEnd) {
      bodyEl.removeEventListener('transitionend', bodyEl._accEnd);
      bodyEl._accEnd = null;
    }
  }
  function animateAccordion(bodyEl, open, toggleState) {
    if (!bodyEl) { toggleState(!!open); return; }
    var targetOpen = !!open;
    var token = (bodyEl._accToken || 0) + 1;
    bodyEl._accToken = token;
    clearAccordionTransition(bodyEl);

    var hiddenAncestor = bodyEl.closest('.view[hidden], .settings[hidden]');
    if (prefersReducedMotion || hiddenAncestor) {
      bodyEl.classList.remove('is-animating');
      bodyEl.style.height = '';
      bodyEl.style.transition = '';
      toggleState(targetOpen);
      return;
    }

    var clip = bodyEl.firstElementChild || bodyEl;
    var fromH = Math.ceil(bodyEl.getBoundingClientRect().height);

    if (targetOpen) {
      var toH = Math.ceil(clip.scrollHeight);
      if (toH <= 0 || fromH === toH) {
        bodyEl.classList.remove('is-animating');
        bodyEl.style.height = '';
        bodyEl.style.transition = '';
        toggleState(true);
        return;
      }
      bodyEl.style.transition = 'none';
      bodyEl.style.height = fromH + 'px';
      bodyEl.classList.add('is-animating');
      void bodyEl.offsetHeight;
      toggleState(true);
      bodyEl.style.transition = 'height .32s cubic-bezier(.22, 1, .36, 1)';
      bodyEl.style.height = toH + 'px';
      var finishOpen = function () {
        if (bodyEl._accToken !== token) return;
        clearAccordionTransition(bodyEl);
        bodyEl.classList.remove('is-animating');
        bodyEl.style.height = '';
        bodyEl.style.transition = '';
      };
      bodyEl._accEnd = function (e) {
        if (e.target === bodyEl && e.propertyName === 'height') finishOpen();
      };
      bodyEl.addEventListener('transitionend', bodyEl._accEnd);
      bodyEl._accTimer = setTimeout(finishOpen, 360);
    } else {
      if (fromH <= 1) {
        toggleState(false);
        bodyEl.classList.remove('is-animating');
        bodyEl.style.height = '';
        bodyEl.style.transition = '';
        return;
      }
      bodyEl.style.transition = 'none';
      bodyEl.style.height = fromH + 'px';
      bodyEl.classList.add('is-animating');
      void bodyEl.offsetHeight;
      toggleState(false);
      bodyEl.style.transition = 'height .24s cubic-bezier(.4, 0, .2, 1)';
      bodyEl.style.height = '0px';
      var finishClose = function () {
        if (bodyEl._accToken !== token) return;
        clearAccordionTransition(bodyEl);
        bodyEl.classList.remove('is-animating');
        bodyEl.style.height = '';
        bodyEl.style.transition = '';
      };
      bodyEl._accEnd = function (e) {
        if (e.target === bodyEl && e.propertyName === 'height') finishClose();
      };
      bodyEl.addEventListener('transitionend', bodyEl._accEnd);
      bodyEl._accTimer = setTimeout(finishClose, 280);
    }
  }
  function setManualOpen(open) {
    if (!open) blurPanelInput($('manualPanel'));
    var wasOpen = $('manualPanel').classList.contains('is-open');
    if (!!open === wasOpen) return;
    animateAccordion($('manualBody'), !!open, function (next) {
      $('manualPanel').classList.toggle('is-open', next);
      $('manualToggle').setAttribute('aria-expanded', String(next));
    });
  }
  function setRangeOpen(open) {
    if (!open) blurPanelInput($('rangeDrawer'));
    var wasOpen = $('rangeDrawer').classList.contains('is-open');
    if (!!open === wasOpen) return;
    animateAccordion($('rangeDrawer'), !!open, function (next) {
      $('rangeDrawer').classList.toggle('is-open', next);
      $('rangeToggle').setAttribute('aria-expanded', String(next));
    });
  }
  function setDetailAccOpen(open) {
    var wasOpen = $('detailBody').classList.contains('is-open');
    if (!!open === wasOpen) return;
    animateAccordion($('detailBody'), !!open, function (next) {
      $('detailBody').classList.toggle('is-open', next);
      $('detailToggle').setAttribute('aria-expanded', String(next));
    });
  }

  /* =====================================================================
   * 6. X 视频：仓库链接选取（含 Lucian #433 勾选框 & #439/#079 骨架）
   * ===================================================================== */
  var links = [], totalClips = 0, linksLoaded = false;
  var downloadedIds = new Set();

  function refreshDownloadedIds() {
    var s = new Set();
    var arr = parseJson(call('getDownloadedTweetIds'));
    if (Array.isArray(arr)) arr.forEach(function (x) { s.add(String(x)); });
    links.forEach(function (l) { if (l.downloaded) s.add(String(l.id)); });
    items.forEach(function (v) { if (v.done) s.add(v.tweetId); });
    downloadedIds = s;
  }

  function clampInputs(total) {
    var startEl = $('historyStart'), amtEl = $('historyAmount');
    var maxStart = Math.max(1, total);
    var start = Math.max(1, Math.min(maxStart, parseInt(startEl.value, 10) || 1));
    var n = Math.max(1, Math.min(500, parseInt(amtEl.value, 10) || 4));
    if (startStepperCtl) startStepperCtl.sync(start);
    else startEl.value = String(start);
    if (amountStepperCtl) amountStepperCtl.sync(n);
    else amtEl.value = String(n);
    Array.prototype.forEach.call(document.querySelectorAll('.preset-btn'), function (b) {
      b.classList.toggle('is-active', Number(b.dataset.amt) === n);
    });
    return { start: start, n: n };
  }

  function alignSkeletons(container) {
    var bones = container.querySelectorAll('.skel-bone');
    var rootRect = container.getBoundingClientRect();
    Array.prototype.forEach.call(bones, function (b) {
      var r = b.getBoundingClientRect();
      b.style.setProperty('--sx', Math.round(rootRect.left - r.left) + 'px');
    });
  }

  function buildHistorySkeletons(count) {
    var frag = document.createDocumentFragment();
    for (var i = 0; i < count; i++) {
      var row = el('div', 'hskel');
      row.setAttribute('aria-hidden', 'true');
      var cb = el('span', 'skel-bone hskel-cb');
      var body = el('span', 'hskel-body');
      body.append(el('span', 'skel-bone hskel-l1'), el('span', 'skel-bone hskel-l2'));
      row.append(cb, body);
      frag.append(row);
    }
    return frag;
  }

  /* Lucian UX/UI Prompt #079 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#079 */
  function buildVideoSkeletons(count) {
    var frag = document.createDocumentFragment();
    for (var i = 0; i < count; i++) {
      var card = el('div', 'vskel');
      card.setAttribute('aria-hidden', 'true');
      var stage = el('span', 'skel-bone vskel-stage');
      var body = el('div', 'vskel-body');
      var t1 = el('span', 'skel-bone vskel-t1');
      var t2 = el('span', 'skel-bone vskel-t2');
      var ft = el('div', 'vskel-ft');
      ft.append(el('span', 'skel-bone vskel-mt'), el('span', 'skel-bone vskel-bt'));
      body.append(t1, t2, ft);
      card.append(stage, body);
      frag.append(card);
    }
    return frag;
  }

  function clearVideoSkeletons() {
    var skels = $('videoList').querySelectorAll('.vskel');
    Array.prototype.forEach.call(skels, function (s) { s.remove(); });
  }

  function syncCheckedRowVisuals() {
    Array.prototype.forEach.call(document.querySelectorAll('#historyRows .hrow'), function (row) {
      var inp = row.querySelector('input');
      row.classList.toggle('is-checked', !!(inp && inp.checked));
    });
  }

  function renderHistory(preserve) {
    if (!linksLoaded) {
      replaceContent($('historyRows'), buildHistorySkeletons(3));
      alignSkeletons($('historyRows'));
      $('historyStatus').textContent = '正在读取剪贴板仓库…';
      updateSelection();
      return;
    }
    var prev = {};
    if (preserve) {
      Array.prototype.forEach.call(document.querySelectorAll('#historyRows input'), function (b) { prev[b.value] = b.checked; });
    }
    var a = links.slice();
    if ($('historyOrder').value === 'old') a.reverse();
    var c = clampInputs(a.length);
    var chosen = a.slice(c.start - 1, c.start - 1 + c.n);
    var endIdx = chosen.length ? c.start + chosen.length - 1 : c.start;
    $('rangeSummary').textContent = a.length ? '第 ' + c.start + '–' + endIdx + ' 条' : '第 1–' + c.n + ' 条';
    var badge = $('historyTotalBadge');
    badge.textContent = a.length + ' 条';
    badge.hidden = !a.length;

    var frag = document.createDocumentFragment();
    chosen.forEach(function (r, i) {
      var done = downloadedIds.has(String(r.id));
      var checked = Object.prototype.hasOwnProperty.call(prev, r.url) ? prev[r.url] : true;
      var row = el('label', 'hrow' + (done ? ' downloaded' : '') + (checked ? ' is-checked' : ''));
      row.style.setProperty('--i', String(Math.min(i, 6)));
      var box = document.createElement('input');
      box.type = 'checkbox'; box.value = r.url; box.dataset.id = r.id; box.dataset.done = done ? '1' : '';
      box.checked = checked;
      box.setAttribute('aria-label', '选择第 ' + (c.start + i) + ' 条');
      var info = el('span', 'htext');
      info.append(el('span', 'hurl', '#' + (c.start + i) + ' · ' + r.url.replace(/^https?:\/\//, '')));
      var meta = el('span', 'hmeta');
      meta.append(el('small', '', fmtLong(r.time)));
      if (done) meta.append(el('span', 'hrow-dl-tag', '✓ 已下'));
      info.append(meta);
      row.append(box, makeCheckIcon(), info);
      frag.append(row);
    });
    replaceContent($('historyRows'), frag);
    $('historyStatus').textContent = a.length
      ? '共 ' + a.length + ' 个已记录链接（仓库 ' + totalClips + ' 条）；当前展示第 ' + c.start + '–' + endIdx + ' 条'
      : '仓库中暂无 X 帖子链接。复制链接后点击右上角刷新';
    updateSelection();
  }

  function updateSelection() {
    syncCheckedRowVisuals();
    var n = document.querySelectorAll('#historyRows input:checked').length;
    var btn = $('useHistory');
    btn.disabled = n === 0 || pendingIds.size > 0;
    btn.textContent = n ? '解析所选 · ' + n : '解析所选';
  }
  function selectRows(mode) {
    Array.prototype.forEach.call(document.querySelectorAll('#historyRows input'), function (b) {
      b.checked = mode === 'all' ? true : mode === 'none' ? false : !b.dataset.done;
    });
    updateSelection();
  }
  function loadLinks() {
    var btn = $('refreshLinks');
    btn.classList.add('is-spinning');
    $('historyStatus').textContent = '正在读取剪贴板仓库…';
    call('getXLinks');
    setTimeout(function () { btn.classList.remove('is-spinning'); }, 1500);
  }

  window.onXLinksLoaded = function (raw) {
    $('refreshLinks').classList.remove('is-spinning');
    var d = parseJson(raw);
    if (!d) { $('historyStatus').textContent = '仓库读取失败，请稍后重试'; return; }
    var first = !linksLoaded;
    linksLoaded = true;
    links = Array.isArray(d.links) ? d.links.filter(function (l) { return l && /^\d+$/.test(String(l.id)); }).map(function (l) {
      return { id: String(l.id), url: 'https://x.com/i/status/' + l.id, time: l.time, clipId: l.clipId, downloaded: !!l.downloaded };
    }) : [];
    totalClips = Number(d.totalClips) || 0;
    refreshDownloadedIds();
    renderHistory(!first);
  };

  /* =====================================================================
   * 7. X 视频：横排视频列表与下载（含 Lucian #004 进度下载按钮）
   * ===================================================================== */
  var items = new Map();
  var pendingIds = new Set();
  var parseTotal = 0, parseErrors = 0;

  function isDownloadActive(v) {
    return v.preparing || (v.token && !v.done);
  }
  function hasActiveDownload() {
    var any = false;
    items.forEach(function (v) { if (isDownloadActive(v)) any = true; });
    return any;
  }

  function updateVideo() {
    var n = items.size;
    $('videoCount').textContent = '视频列表' + (n ? ' · ' + n : '');
    var canAll = false;
    items.forEach(function (v) { if (!v.done && !isDownloadActive(v)) canAll = true; });
    $('downloadAll').disabled = !canAll;
    var p = pendingIds.size;
    if (p === 0) clearVideoSkeletons();
    $('readLinks').disabled = p > 0;
    $('readLinks').textContent = p ? '正在读取 ' + (parseTotal - p) + ' / ' + parseTotal : '解析链接';
    var active = 0, done = 0;
    items.forEach(function (v) { if (isDownloadActive(v)) active++; if (v.done) done++; });
    setNotice(p ? '正在获取封面和视频地址… ' + (parseTotal - p) + ' / ' + parseTotal
      : active ? '正在下载 ' + active + ' 个视频 · 切页不中断'
        : n ? '已读取 ' + n + ' 个视频' + (done ? '，' + done + ' 个已保存' : '') + (parseErrors ? '，' + parseErrors + ' 个未能读取' : '')
          : parseErrors ? parseErrors + ' 个链接未能读取' : '支持 x.com 和 twitter.com 帖子链接');
    updateSelection();
  }

  function startParse(ids) {
    ids = (ids || []).filter(function (x, i, a) { return /^\d+$/.test(x) && a.indexOf(x) === i; });
    if (!ids.length) return '请粘贴有效的 X 帖子链接';
    if (pendingIds.size) return '请等待当前读取完成';
    if (hasActiveDownload()) return '请等待当前下载完成后再读取新链接';
    items.clear(); parseErrors = 0;
    var vlist = $('videoList');
    replaceContent(vlist, buildVideoSkeletons(Math.min(2, ids.length)));
    alignSkeletons(vlist);
    parseTotal = ids.length;
    ids.forEach(function (id) { pendingIds.add(id); });
    updateVideo();
    ids.forEach(function (id) { call('fetchTweet', id); });
    return null;
  }

  function addError(id, msg) {
    clearVideoSkeletons();
    parseErrors++;
    var box = el('div', 'error');
    box.append(el('b', '', 'x.com/i/status/' + id));
    box.append(document.createTextNode(String(msg || '解析失败')));
    $('videoList').append(box);
  }

  function finishId(id) { pendingIds.delete(id); updateVideo(); }

  window.onTweetFailed = function (tweetId, message) {
    var id = String(tweetId);
    if (!pendingIds.has(id)) return;
    addError(id, message || '读取失败，请检查网络或稍后重试');
    finishId(id);
  };

  window.onTweetParsed = function (tweetId, raw) {
    var id = String(tweetId);
    if (!pendingIds.has(id)) return;
    try {
      var data = parseJson(raw);
      var t = data && data.tweet;
      if (!data || data.code !== 200 || !t) throw new Error('帖子不可用，可能已删除或限制访问');
      var vs = t.media && t.media.videos;
      if (!vs || !vs.length) throw new Error('这个帖子没有可下载的视频');
      var added = 0;
      vs.forEach(function (v, i) {
        if (!v) return;
        var variants = (v.variants || []).filter(function (x) {
          return x && x.url && (/\.mp4(?:\?|$)/i.test(x.url) || x.content_type === 'video/mp4');
        }).sort(function (a, b) { return (b.bitrate || 0) - (a.bitrate || 0); });
        var url = variants.length ? variants[0].url : v.url;
        if (!url || !isSafeVideoUrl(url)) return;
        var key = id + '_' + (i + 1);
        buildVideoCard(key, id, url, t, v);
        added++;
      });
      if (!added) throw new Error('暂未找到 MP4 视频地址');
      finishId(id);
    } catch (e) {
      addError(id, e && e.message ? e.message : '解析失败');
      finishId(id);
    }
  };

  function buildVideoCard(key, tweetId, url, t, v) {
    clearVideoSkeletons();
    var card = el('article', 'vcard');

    // 横排缩略图，时长只在封面上展示。
    var stage = el('div', 'vstage');
    var img = document.createElement('img');
    img.className = 'cover';
    img.alt = '视频封面';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('load', function () { img.classList.add('is-loaded'); });
    if (isSafeThumbnail(v.thumbnail_url)) {
      img.onerror = function () { img.onerror = null; img.src = svgThumb('MP4', 156); };
      img.src = v.thumbnail_url;
    } else if (mockMode && /^\d+_\d+$/.test(key)) {
      var index = Number(key.split('_')[1]);
      var hue = 138 + ((Number(tweetId.slice(-3)) * 29 + (index - 1) * 44) % 95);
      img.src = svgThumb('#' + tweetId.slice(-4) + (t.media.videos.length > 1 ? '-' + index : ''), hue);
    } else {
      img.src = svgThumb('MP4', 156);
    }
    if (img.complete) img.classList.add('is-loaded');
    stage.append(img);

    var authorName = t.author && t.author.screen_name ? '@' + t.author.screen_name : '@x_video';
    var durText = v.duration ? Math.round(v.duration) + ' 秒' : 'MP4';
    var durChip = el('span', 'vchip vchip-dur');
    var playSvg = svgEl('svg', { viewBox: '0 0 12 12', 'aria-hidden': 'true' });
    playSvg.appendChild(svgEl('path', { d: 'M3 2.2v7.6L10 6 3 2.2Z' }));
    durChip.append(playSvg, document.createTextNode(durText));
    stage.append(durChip);
    stage.append(el('span', 'vchip vchip-saved', '✓ 已保存'));
    card.append(stage);

    // 正文与操作区
    var body = el('div', 'vbody');
    body.append(el('p', '', String(t.text || '视频').slice(0, 200)));
    var foot = el('div', 'foot');
    var meta = el('span', 'meta', authorName);
    var btn = el('button', 'primary', '下载');
    btn.type = 'button';
    btn.addEventListener('click', function () { download(key); });
    foot.append(meta, btn);
    body.append(foot);
    card.append(body);
    $('videoList').append(card);

    var done = call('isVideoDownloaded', key) === true;
    var item = { key: key, tweetId: tweetId, url: url, name: 'X_' + key + '.mp4', btn: btn, card: card, done: done, token: null };
    items.set(key, item);
    if (done) {
      btn.textContent = '重新下载';
      card.classList.add('saved');
    }
  }

  /* Lucian UX/UI Prompt #004 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#004 */
  function setBtnProgress(btn, active, ratio) {
    btn.classList.toggle('is-downloading', !!active);
    if (active) btn.style.setProperty('--p', Math.max(0, Math.min(1, ratio || 0)).toFixed(4));
    else btn.style.removeProperty('--p');
  }

  function download(key) {
    var v = items.get(key);
    if (!v || isDownloadActive(v)) return;
    v.done = false; v.token = null;
    v.btn.disabled = true; v.btn.textContent = '准备中';
    setBtnProgress(v.btn, true, 0.08);
    v.card.classList.remove('saved', 'failed');
    v.preparing = true;
    call('downloadVideo', key, v.url, v.name);
    updateVideo();
  }
  function downloadAll() {
    items.forEach(function (v, k) { if (!v.token && !v.done && !v.preparing) download(k); });
  }

  window.onDownloadQueued = function (videoKey, token) {
    var v = items.get(String(videoKey)); if (!v) return;
    v.preparing = false;
    v.token = String(token);
    v.btn.textContent = '等待中';
    setBtnProgress(v.btn, true, 0.12);
    updateVideo();
  };
  window.onDownloadError = function (videoKey, message) {
    var v = items.get(String(videoKey)); if (!v) return;
    v.preparing = false; v.token = null; v.done = false;
    v.btn.disabled = false; v.btn.textContent = '重试';
    setBtnProgress(v.btn, false, 0);
    v.card.classList.add('failed');
    updateVideo();
    setNotice(message || '下载失败，请重试', 4000);
  };
  window.onDownloadProgress = function (videoKey, state, percent, label) {
    var v = items.get(String(videoKey)); if (!v || !v.token) return;
    if (state === 'pending') {
      v.btn.textContent = label || '等待中';
      setBtnProgress(v.btn, true, 0.12);
    } else if (state === 'running') {
      var p = Math.max(0, Math.min(100, parseInt(percent, 10) || 0));
      v.btn.textContent = /^\d{1,3}%$/.test(label || '') ? label : p + '%';
      setBtnProgress(v.btn, true, Math.max(0.08, p / 100));
    } else if (state === 'done') {
      if (v.done) return;
      v.done = true;
      v.btn.disabled = true; v.btn.textContent = '已保存';
      setBtnProgress(v.btn, false, 1);
      v.card.classList.add('saved');
      downloadedIds.add(v.tweetId);
      refreshDownloadedIds();
      renderHistory(true);
      if (clipState.data) renderClips(clipState.data, false);
      updateVideo();
    } else if (state === 'failed') {
      v.token = null; v.done = false;
      v.btn.disabled = false; v.btn.textContent = '重试';
      setBtnProgress(v.btn, false, 0);
      v.card.classList.add('failed');
      updateVideo();
      setNotice('有视频下载失败，可点击“重试”', 4500);
    }
  };

  setInterval(function () {
    items.forEach(function (v, k) { if (v.token && !v.done) call('checkDownload', k, v.token); });
  }, 1800);

  function readManual() {
    var why = startParse(extractIds($('links').value));
    if (why) { setNotice(why, 3500); toast(why); }
  }
  function useHistory() {
    var boxes = Array.prototype.slice.call(document.querySelectorAll('#historyRows input:checked'));
    var urls = boxes.map(function (b) { return b.value; });
    var why = startParse(boxes.map(function (b) { return b.dataset.id; }));
    if (why) { setNotice(why, 3500); toast(why); return; }
    $('links').value = urls.join('\n');
    setManualOpen(false);
    setRangeOpen(false);
  }
  function parseFromClip(item) {
    var ids = clipXIds(item);
    closeAll();
    setTab('video');
    var why = startParse(ids);
    if (why) { setNotice(why, 3500); toast(why); return; }
    $('links').value = ids.map(function (id) { return 'https://x.com/i/status/' + id; }).join('\n');
    toast('正在解析 ' + ids.length + ' 个帖子');
    setTimeout(function () {
      var topBarH = ($('topbar') && $('topbar').offsetHeight) || 58;
      var top = $('videoList').getBoundingClientRect().top + window.scrollY - (topBarH + 14);
      window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    }, 80);
  }

  /* =====================================================================
   * 8. 剪贴板知识库（#039 滑动分类胶囊 + #008 卡片一键复制 + #436 删除确认）
   * ===================================================================== */
  var PAGE = 80;
  var CATS = ['全部', '链接', '号码', '文字'];
  var clipState = { query: '', category: '全部', limit: PAGE, data: null, loading: false, dir: 1, shouldStagger: false };
  var clipById = new Map();

  /* Lucian UX/UI Prompt #039 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#039 */
  function positionChipsPill(animate) {
    var pill = $('chipsPill');
    var active = document.querySelector('#clipChips .chip.active');
    if (!pill || !active || !active.offsetWidth) return;
    if (!animate) pill.style.transition = 'none';
    pill.style.setProperty('--x', active.offsetLeft + 'px');
    pill.style.setProperty('--w', active.offsetWidth + 'px');
    if (!animate) { void pill.offsetWidth; pill.style.transition = ''; }
  }

  function requestClips() {
    clipState.loading = true;
    call('queryClips', clipState.query, clipState.category, clipState.limit);
  }
  function clipXIds(item) {
    if (item && Array.isArray(item.xIds) && item.xIds.length) return item.xIds.map(String);
    return extractIds(item && item.text);
  }
  function clipDownloaded(item, ids) {
    return !!item.downloaded || ids.some(function (id) { return downloadedIds.has(id); });
  }

  window.onClipsLoaded = function (raw) {
    var d = parseJson(raw);
    if (!d) return;
    if (d.query != null && String(d.query).trim() !== clipState.query.trim()) return;
    if (d.category != null && d.category !== clipState.category) return;
    clipState.loading = false;
    clipState.data = d;
    var doStagger = clipState.shouldStagger;
    clipState.shouldStagger = false;
    renderClips(d, doStagger);
  };

  function renderClips(d, doStagger) {
    var counts = d.counts || {};
    Array.prototype.forEach.call(document.querySelectorAll('#clipChips .chip'), function (c) {
      var v = counts[c.dataset.cat];
      c.querySelector('.n').textContent = v == null ? '' : String(v);
    });
    var total = Number(d.totalMatched) || 0;
    $('clipStats').textContent = total + ' 条内容 · 最新在前';
    var all = counts['全部'];
    $('tabClipsCount').textContent = clipState.query || all == null ? '' : String(all);
    var list = Array.isArray(d.items) ? d.items : [];
    clipById.clear();
    var frag = document.createDocumentFragment();
    list.forEach(function (it, idx) {
      if (!it || it.text == null) return;
      clipById.set(Number(it.id), it);
      frag.append(buildClipCard(it, doStagger, idx));
    });
    replaceContent($('clipList'), frag);
    var empty = list.length === 0;
    $('clipEmpty').hidden = !empty;
    if (empty) {
      var searching = !!clipState.query.trim() || clipState.category !== '全部';
      $('emptyTitle').textContent = searching ? '没有找到相关内容' : '这里还很清爽';
      $('emptySub').textContent = searching ? '试试其他关键词或分类' : '复制一段文字，内容会自动收进来';
    }
    var lm = $('loadMore');
    lm.hidden = !d.hasMore;
    lm.disabled = false;
    lm.textContent = '加载更多';
    requestAnimationFrame(function () { positionChipsPill(false); });
  }

  function buildClipCard(it, doStagger, idx) {
    var ids = clipXIds(it);
    var cat = it.category || '文字';
    var card = el('article', 'clip' + (doStagger && idx < 8 ? ' is-stagger' : ''));
    card.dataset.id = String(it.id);
    card.dataset.cat = cat;
    card.tabIndex = 0;
    if (doStagger && idx < 8) {
      card.style.setProperty('--i', String(idx));
      card.style.setProperty('--dir', String(clipState.dir));
    }

    var head = el('div', 'cliphead');
    head.append(el('span', 'clipmeta', cat + ' · ' + fmtShort(it.created)));
    if (ids.length) {
      var done = clipDownloaded(it, ids);
      head.append(el('span', 'badge' + (done ? ' done' : ''), done ? '✓ 已下' : 'X 链接'));
    }

    var acts = el('div', 'clip-actions');
    var copyBtn = el('button', 'clip-act clip-copy');
    copyBtn.type = 'button';
    copyBtn.setAttribute('aria-label', '快捷复制');
    copyBtn.append(makeCopyButtonIcons());
    acts.append(copyBtn);

    if (ids.length) {
      var parseBtn = el('button', 'clip-act clip-parse');
      parseBtn.type = 'button';
      parseBtn.setAttribute('aria-label', '一键解析视频');
      parseBtn.append(makePlayButtonIcon());
      acts.append(parseBtn);
    }

    var more = el('button', 'more', '···');
    more.type = 'button';
    more.setAttribute('aria-label', '更多操作');
    acts.append(more);

    head.append(acts);
    card.append(head, el('p', 'cliptext', it.text));
    return card;
  }

  function triggerCardCopy(card, item) {
    var txt = String(item.text);
    call('copyText', txt);
    clearTimeout(card._copyTimer);
    card.classList.remove('is-copied');
    void card.offsetWidth;
    card.classList.add('is-copied');
    card._copyTimer = setTimeout(function () {
      card.classList.remove('is-copied');
    }, 1400);
  }

  (function bindClipList() {
    var list = $('clipList'), timer = 0, sx = 0, sy = 0, fired = false, pressed = null;
    function itemOf(target) {
      var c = target.closest && target.closest('.clip');
      return c ? { card: c, item: clipById.get(Number(c.dataset.id)) } : null;
    }
    function cancel() {
      clearTimeout(timer); timer = 0;
      if (pressed) pressed.classList.remove('pressing');
      pressed = null;
    }
    list.addEventListener('pointerdown', function (e) {
      fired = false;
      if (e.button > 0 || e.target.closest('button')) return;
      var h = itemOf(e.target); if (!h || !h.item) return;
      sx = e.clientX; sy = e.clientY;
      pressed = h.card; pressed.classList.add('pressing');
      timer = setTimeout(function () {
        timer = 0; fired = true;
        if (pressed) pressed.classList.remove('pressing');
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (err) { }
        openMenu(h.item);
      }, 480);
    });
    list.addEventListener('pointermove', function (e) {
      if (timer && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) cancel();
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { list.addEventListener(t, cancel); });
    list.addEventListener('contextmenu', function (e) {
      var h = itemOf(e.target); if (!h) return;
      e.preventDefault();
      if (!fired && h.item && layers.indexOf('sheet') < 0) { fired = true; cancel(); openMenu(h.item); }
    });
    list.addEventListener('click', function (e) {
      var h = itemOf(e.target); if (!h || !h.item) return;
      if (e.target.closest('.clip-copy')) { fired = false; triggerCardCopy(h.card, h.item); return; }
      if (e.target.closest('.clip-parse')) { fired = false; parseFromClip(h.item); return; }
      if (e.target.closest('.more')) { fired = false; openMenu(h.item); return; }
      if (fired) { fired = false; return; }
      openDetail(h.item);
    });
    list.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || !e.target.classList.contains('clip')) return;
      var h = itemOf(e.target); if (h && h.item) openDetail(h.item);
    });
  })();

  var menuItem = null, detailItem = null, confirmItem = null;
  var detailCopyTimer = 0, confirmCloseTimer = 0, confirmBusy = false;

  function openMenu(item) {
    menuItem = item;
    var preview = String(item.text).replace(/\s+/g, ' ').slice(0, 80);
    $('sheetPreview').textContent = preview;
    $('sheetParse').hidden = clipXIds(item).length === 0;
    openLayer('sheet');
  }
  $('sheet').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-act]'); if (!b) return;
    var it = menuItem, act = b.dataset.act;
    closeLayer('sheet');
    if (!it) return;
    if (act === 'copy') { var txt = String(it.text); call('copyText', txt); }
    else if (act === 'full') openDetail(it);
    else if (act === 'parse') parseFromClip(it);
    else if (act === 'delete') openConfirm(it);
  });

  function openDetail(item) {
    detailItem = item;
    clearTimeout(detailCopyTimer);
    $('detail').classList.remove('is-copied');
    var ids = clipXIds(item);
    $('detailMeta').textContent = (item.category || '未分类') + ' · ' + fmtShort(item.created) + ' · ' + String(item.text).length + ' 字';
    var badge = $('detailBadge');
    if (ids.length) {
      var done = clipDownloaded(item, ids);
      badge.textContent = done ? '✓ 已下视频' : 'X 链接';
      badge.className = 'badge' + (done ? ' done' : '');
      badge.hidden = false;
    } else badge.hidden = true;
    $('detailText').textContent = String(item.text);
    $('detailText').scrollTop = 0;
    $('detailParse').hidden = ids.length === 0;
    openLayer('detail');
  }
  $('detailClose').addEventListener('click', function () { closeLayer('detail'); });
  /* Lucian UX/UI Prompt #008 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#008 */
  $('detailCopy').addEventListener('click', function () {
    if (!detailItem) return;
    var txt = String(detailItem.text);
    call('copyText', txt);
    var dlg = $('detail');
    clearTimeout(detailCopyTimer);
    dlg.classList.remove('is-copied');
    void dlg.offsetWidth;
    dlg.classList.add('is-copied');
    detailCopyTimer = setTimeout(function () { dlg.classList.remove('is-copied'); }, 1400);
  });
  $('detailParse').addEventListener('click', function () { if (detailItem) parseFromClip(detailItem); });

  /* Lucian UX/UI Prompt #436 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#436 */
  function openConfirm(item) {
    clearTimeout(confirmCloseTimer);
    confirmBusy = false;
    $('confirm').classList.remove('is-del');
    confirmItem = item;
    openLayer('confirm');
  }
  $('confirmCancel').addEventListener('click', function () { closeLayer('confirm'); });
  $('confirmOk').addEventListener('click', function () {
    if (confirmBusy) return;
    confirmBusy = true;
    var it = confirmItem;
    if (it) {
      var cid = Number(it.id);
      call('deleteClip', cid);
    }
    var dlg = $('confirm');
    dlg.classList.remove('is-del');
    void dlg.offsetWidth;
    dlg.classList.add('is-del');
    clearTimeout(confirmCloseTimer);
    confirmCloseTimer = setTimeout(function () {
      dlg.classList.remove('is-del');
      closeLayer('confirm');
    }, prefersReducedMotion ? 1 : 220);
  });
  window.onClipDeleted = function (clipId, ok) {
    if (ok) {
      toast('已删除');
      requestClips();
      call('getXLinks');
    } else toast('删除失败，请稍后重试');
  };

  window.onCaptureCurrentResult = function (ok, message) {
    $('captureNow').disabled = false;
    toast(message || (ok ? '已收录' : '暂时无法读取'));
    if (ok) { requestClips(); call('getXLinks'); }
  };

  /* =====================================================================
   * 9. 采集状态 / 设置页
   * ===================================================================== */
  var collector = null, togglePending = false, toggleTimer = 0;

  function statusModel(s) {
    if (!s) return { cls: 'is-idle', text: '连接采集服务…', run: '采集状态暂不可用', explain: '正在连接采集服务…' };
    var raw = String(s.rawStatus || '');
    if (!s.enabled) return { cls: 'is-off', text: '已停止', run: '已关闭', explain: '自动收录已关闭。开启后，复制的内容会自动收进剪贴板仓库。' };
    if (raw.indexOf('锁屏暂停') >= 0) return { cls: 'is-wait', text: '锁屏暂停', run: '锁屏暂停', explain: '屏幕锁定期间暂停收录，解锁后自动恢复。' };
    if (s.running) return { cls: 'is-on', text: '运行中', run: '运行中', explain: '采集服务正在通过系统事件监听复制变化。' };
    return { cls: 'is-wait', text: '等待启动', run: '等待启动', explain: '已开启自动收录，后台守护将在约 15 秒内启动。' };
  }

  function applyCollector(s) {
    collector = s;
    var m = statusModel(s);
    var pill = $('statusPill');
    pill.className = 'pill ' + m.cls;
    var shortStatus = { '连接采集服务…': '连接中', '锁屏暂停': '暂停', '等待启动': '待启动' };
    $('statusText').textContent = shortStatus[m.text] || m.text;
    pill.setAttribute('aria-label', '采集状态：' + m.text + '，打开设置');
    if (!s) return;
    if (!togglePending) $('autoSwitch').checked = !!s.enabled;
    $('autoSub').textContent = s.enabled ? '复制时自动收录 · 仅在本机保存 · ' + m.text : '已关闭 · 打开后复制内容会自动收录';
    if (s.limit != null) $('limitVal').textContent = s.limit + ' 条 ›';
    $('runState').textContent = m.run;
    $('rawStatus').textContent = s.rawStatus ? String(s.rawStatus) : '（空）';
    $('runExplain').textContent = m.explain;
  }

  window.onCollectorSettings = function (raw) {
    var d = parseJson(raw); if (!d) return;
    applyCollector({
      enabled: !!d.enabled, limit: d.limit != null ? d.limit : (collector && collector.limit),
      rawStatus: d.rawStatus || '', running: !!d.running, fingerprint: d.fingerprint
    });
  };
  window.onAutoCaptureChanged = function (enabled, message) {
    togglePending = false; clearTimeout(toggleTimer);
    var sw = $('autoSwitch');
    sw.disabled = false; sw.checked = !!enabled;
    if (collector) { collector.enabled = !!enabled; applyCollector(collector); }
    toast(message);
  };
  window.onClipLimitResult = function (ok, limit, message) {
    $('limitSave').disabled = false;
    if (ok) {
      if (collector) { collector.limit = limit; applyCollector(collector); }
      else $('limitVal').textContent = limit + ' 条 ›';
      closeLayer('limitDlg');
      toast(message || '上限已更新');
      requestClips(); call('getXLinks');
    } else {
      $('limitErr').textContent = message || '保存失败，请稍后重试';
    }
  };
  window.onVaultSync = function (raw) {
    var d = parseJson(raw); if (!d) return;
    applyCollector({
      enabled: !!d.enabled, limit: collector ? collector.limit : null,
      rawStatus: d.rawStatus || '', running: !!d.running, fingerprint: d.fingerprint
    });
    if (d.dbChanged) { requestClips(); call('getXLinks'); }
  };
  window.onToast = function (message) { toast(message); };

  function openSettings() {
    openLayer('settings');
    $('settings').scrollTop = 0;
    call('getCollectorSettings');
  }
  function openLimit() {
    $('limitInput').value = collector && collector.limit != null ? collector.limit : 200;
    $('limitErr').textContent = '';
    $('limitSave').disabled = false;
    openLayer('limitDlg');
    setTimeout(function () {
      if (layers[layers.length - 1] !== 'limitDlg') return;
      try { $('limitInput').focus(); $('limitInput').select(); } catch (e) { }
    }, 90);
  }
  function saveLimit() {
    var v = String($('limitInput').value).trim();
    var n = Number(v);
    if (!v || !isFinite(n) || Math.floor(n) !== n) { $('limitErr').textContent = '请输入有效数字'; return; }
    if (n < 10 || n > 10000) { $('limitErr').textContent = '请输入 10–10000'; return; }
    $('limitErr').textContent = '';
    $('limitSave').disabled = true;
    call('setClipLimit', n);
  }

  /* =====================================================================
   * 10. 事件绑定与启动
   * ===================================================================== */
  function bind() {
    // 悬浮导航岛
    $('tabVideo').addEventListener('click', function () { setTab('video'); });
    $('tabClips').addEventListener('click', function () { setTab('clips'); });
    $('mainSegment').addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'End') { e.preventDefault(); setTab('clips'); $('tabClips').focus(); }
      else if (e.key === 'ArrowLeft' || e.key === 'Home') { e.preventDefault(); setTab('video'); $('tabVideo').focus(); }
    });
    window.addEventListener('resize', function () {
      positionSegThumb(currentTab, 1, false);
      positionChipsPill(false);
    }, { passive: true });
    $('statusPill').addEventListener('click', openSettings);
    window.addEventListener('scroll', function () {
      $('topbar').classList.toggle('scrolled', window.scrollY > 8);
    }, { passive: true });

    // Lucian #031 排序下拉抽屉
    orderOptions = Array.prototype.slice.call($('orderListbox').querySelectorAll('.u031-o'));
    orderOptions.forEach(function (li, i) {
      li.addEventListener('pointermove', function () {
        if (orderActiveIdx !== i) { orderActiveIdx = i; updateOrderHighlight(); }
      });
      li.addEventListener('click', function () { selectOrder(i, true); });
    });
    $('orderTrigger').addEventListener('click', function () {
      if (isOrderListboxOpen()) closeOrderListbox(true);
      else openOrderListbox();
    });
    $('orderTrigger').addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openOrderListbox(); }
    });
    $('orderListbox').addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); orderActiveIdx = Math.min(orderOptions.length - 1, orderActiveIdx + 1); updateOrderHighlight(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); orderActiveIdx = Math.max(0, orderActiveIdx - 1); updateOrderHighlight(); }
      else if (e.key === 'Home') { e.preventDefault(); orderActiveIdx = 0; updateOrderHighlight(); }
      else if (e.key === 'End') { e.preventDefault(); orderActiveIdx = orderOptions.length - 1; updateOrderHighlight(); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectOrder(orderActiveIdx, true); }
      else if (e.key === 'Escape') { e.preventDefault(); closeOrderListbox(true); }
      else if (e.key === 'Tab') { closeOrderListbox(false); }
    });
    document.addEventListener('pointerdown', function (e) {
      if (isOrderListboxOpen() && !$('orderWrap').contains(e.target)) closeOrderListbox(false);
    });

    // Lucian #044 范围抽屉 & #018 双里程表步进器
    $('rangeToggle').addEventListener('click', function () {
      closeOrderListbox(false);
      var open = !$('rangeDrawer').classList.contains('is-open');
      setRangeOpen(open);
    });
    startStepperCtl = createOdometerStepper({
      stepId: 'startStepper', decId: 'startDec', incId: 'startInc',
      midId: 'startMid', odoId: 'startOdo', inputId: 'historyStart',
      getMin: function () { return 1; },
      getMax: function () { return Math.max(1, links.length); },
      onChange: function () { renderHistory(false); }
    });
    amountStepperCtl = createOdometerStepper({
      stepId: 'amountStepper', decId: 'amountDec', incId: 'amountInc',
      midId: 'amountMid', odoId: 'amountOdo', inputId: 'historyAmount',
      getMin: function () { return 1; },
      getMax: function () { return 500; },
      onChange: function () { renderHistory(false); }
    });
    Array.prototype.forEach.call(document.querySelectorAll('.preset-btn'), function (b) {
      b.addEventListener('click', function () {
        var amt = Number(b.dataset.amt) || 4;
        amountStepperCtl.sync(amt);
        renderHistory(false);
      });
    });

    // 手动粘贴手风琴（Lucian #044）
    $('manualToggle').addEventListener('click', function () {
      var open = !$('manualPanel').classList.contains('is-open');
      setManualOpen(open);
      if (open) {
        setTimeout(function () {
          if (currentTab !== 'video' || layers.length || !$('manualPanel').classList.contains('is-open')) return;
          try { $('links').focus({ preventScroll: true }); } catch (e) { }
          scheduleEnsureInputVisible($('links'), 80);
        }, 180);
      }
    });
    $('clearLinks').addEventListener('click', function () {
      $('links').value = '';
      $('links').focus();
    });

    // X 视频操作
    $('refreshLinks').addEventListener('click', loadLinks);
    $('historyRows').addEventListener('change', updateSelection);
    $('selAll').addEventListener('click', function () { selectRows('all'); });
    $('selNone').addEventListener('click', function () { selectRows('none'); });
    $('selUndl').addEventListener('click', function () { selectRows('undl'); });
    $('useHistory').addEventListener('click', useHistory);
    $('readLinks').addEventListener('click', readManual);
    $('downloadAll').addEventListener('click', downloadAll);

    // 剪贴板知识库
    var deb = 0;
    $('searchInput').addEventListener('input', function () {
      var v = this.value;
      $('searchClear').hidden = !v;
      clearTimeout(deb);
      deb = setTimeout(function () {
        clipState.query = v; clipState.limit = PAGE; requestClips();
      }, 260);
    });
    $('searchInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') this.blur(); });
    $('searchClear').addEventListener('click', function () {
      var s = $('searchInput'); s.value = ''; this.hidden = true;
      clearTimeout(deb); clipState.query = ''; clipState.limit = PAGE; requestClips();
    });
    Array.prototype.forEach.call(document.querySelectorAll('#clipChips .chip'), function (c) {
      c.addEventListener('click', function () {
        var nextCat = c.dataset.cat;
        if (clipState.category === nextCat) return;
        clipState.dir = CATS.indexOf(nextCat) >= CATS.indexOf(clipState.category) ? 1 : -1;
        clipState.category = nextCat;
        clipState.limit = PAGE;
        clipState.shouldStagger = true;
        Array.prototype.forEach.call(document.querySelectorAll('#clipChips .chip'), function (x) {
          x.classList.toggle('active', x === c);
          x.setAttribute('aria-selected', String(x === c));
        });
        positionChipsPill(true);
        requestClips();
      });
    });
    $('captureNow').addEventListener('click', function () {
      this.disabled = true;
      var b = this; setTimeout(function () { b.disabled = false; }, 4000);
      call('captureCurrentClipboard');
    });
    $('loadMore').addEventListener('click', function () {
      this.disabled = true; this.textContent = '加载中…';
      clipState.limit = Math.min(10000, clipState.limit + PAGE);
      requestClips();
    });

    // 设置页（Lucian #433 开关 + #044 采集详情手风琴）
    $('settingsBack').addEventListener('click', function () { closeLayer('settings'); });
    var swWrap = $('autoSwitchWrap');
    var swRow = swWrap && swWrap.closest('.switchrow');
    if (swWrap && swRow) {
      swRow.addEventListener('pointerdown', function (e) {
        if (e.button === 0 && !$('autoSwitch').disabled) swWrap.classList.add('is-press');
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
        swRow.addEventListener(ev, function () { swWrap.classList.remove('is-press'); });
      });
      $('autoSwitch').addEventListener('keydown', function (e) {
        if (e.key === ' ' && !this.disabled) swWrap.classList.add('is-press');
      });
      $('autoSwitch').addEventListener('keyup', function () { swWrap.classList.remove('is-press'); });
    }
    $('autoSwitch').addEventListener('change', function () {
      var sw = this;
      togglePending = true; sw.disabled = true;
      clearTimeout(toggleTimer);
      toggleTimer = setTimeout(function () { togglePending = false; sw.disabled = false; call('getCollectorSettings'); }, 8000);
      var checked = !!sw.checked;
      call('setAutoCapture', checked);
    });
    $('limitRow').addEventListener('click', openLimit);
    $('limitCancel').addEventListener('click', function () { closeLayer('limitDlg'); });
    $('limitSave').addEventListener('click', saveLimit);
    $('limitInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') saveLimit(); });
    $('detailToggle').addEventListener('click', function () {
      var open = !$('detailBody').classList.contains('is-open');
      setDetailAccOpen(open);
    });

    // 遮罩 / 键盘返回
    $('mask').addEventListener('click', closeTop);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeTop(); });

    layerHooks.sheet = function () { };
    layerHooks.detail = function () {
      clearTimeout(detailCopyTimer);
      $('detail').classList.remove('is-copied');
      detailItem = null;
    };
    layerHooks.confirm = function () {
      clearTimeout(confirmCloseTimer);
      confirmBusy = false;
      $('confirm').classList.remove('is-del');
      confirmItem = null;
    };
  }

  function init() {
    bind();
    bindKeyboardGuard();
    positionSegThumb(currentTab, 1, false);
    applyCollector(null);
    renderHistory(false);
    updateVideo();
    refreshDownloadedIds();
    // SPEC §4.4：依次发起初始请求
    call('getXLinks');
    call('queryClips', '', '全部', PAGE);
    call('getCollectorSettings');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
