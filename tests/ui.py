import asyncio, json, re, sys
from pathlib import Path
from playwright.async_api import async_playwright

BASE = (Path(__file__).resolve().parents[1] / 'assets/index.html').as_uri()
OUT = 'build/ui/'
errors = []
results = []

def ok(name, cond, extra=''):
    results.append((name, bool(cond), extra))

async def overflow(page, label):
    w = await page.evaluate('''() => {
      const vw = document.documentElement.clientWidth;
      const bad = [];
      document.querySelectorAll('body *').forEach(e => {
        const r = e.getBoundingClientRect();
        if (r.width === 0 || getComputedStyle(e).display === 'none') return;
        if (r.right > vw + 0.5 || r.left < -0.5) {
          // ignore descendants clipped by an overflow-hidden ancestor
          let p = e.parentElement, clipped = false;
          while (p && p !== document.body) { const cs = getComputedStyle(p); if (/(hidden|auto|scroll|clip)/.test(cs.overflowX)) { const pr = p.getBoundingClientRect(); if (pr.right <= vw + .5 && pr.left >= -.5) { clipped = true; break; } } p = p.parentElement; }
          if (!clipped) bad.push(e.tagName + '#' + e.id + '.' + e.className + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
        }
      });
      return {sw: document.documentElement.scrollWidth, vw, bad: bad.slice(0, 8)};
    }''')
    ok('no h-overflow: ' + label, w['sw'] <= w['vw'] and not w['bad'], json.dumps(w, ensure_ascii=False))

async def small_targets(page, label):
    r = await page.evaluate('''() => {
      const out = [];
      document.querySelectorAll('button, summary, .hrow, select, input:not([type=checkbox])').forEach(e => {
        const r = e.getBoundingClientRect(); if (!r.width || !e.offsetParent && getComputedStyle(e).position !== 'fixed') return;
        if (r.height < 43.5 || r.width < 43.5) out.push((e.id || e.className || e.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      });
      return out;
    }''')
    ok('touch >=44: ' + label, not r, ', '.join(r))

async def main():
    async with async_playwright() as p:
        system_browser = Path('/usr/local/bin/chromium')
        b = await p.chromium.launch(executable_path=str(system_browser) if system_browser.is_file() else None, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True, is_mobile=True)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
        page.on('console', lambda m: m.type == 'error' and errors.append('console: ' + m.text))
        page.on('request', lambda r: (not r.url.startswith('file:') and not r.url.startswith('data:')) and errors.append('external request: ' + r.url))
        await page.goto(BASE)
        await page.wait_for_timeout(900)
        ok('mock mounted', await page.evaluate('window.__XV_MOCK__ === true'))
        ok('default tab video', await page.evaluate("!document.getElementById('viewVideo').hidden && document.getElementById('viewClips').hidden"))
        rows = await page.locator('#historyRows .hrow').count()
        ok('history rows = 4', rows == 4, str(rows))
        ok('pill on', 'is-on' in (await page.get_attribute('#statusPill', 'class')))
        await page.screenshot(path=OUT + '01_video.png')
        await overflow(page, 'video'); await small_targets(page, 'video')

        # 确认无原生 <select>、#orderListbox 弹性下拉正常且 #rangeToggle 可平滑展开/收起
        ok('no native select', await page.locator('select').count() == 0)
        ok('top tabs fixed in topbar', await page.evaluate("document.getElementById('topbar').contains(document.getElementById('mainSegment'))"))
        await page.evaluate("window.scrollTo(0, 240)")
        await page.wait_for_timeout(120)
        top_y = await page.evaluate("Math.round(document.getElementById('topbar').getBoundingClientRect().top)")
        ok('topbar stays sticky on scroll', top_y == 0, f'top={top_y}')
        await page.evaluate("window.scrollTo(0, 0)")
        await page.wait_for_timeout(80)
        await page.click('#orderTrigger')
        await page.wait_for_timeout(240)
        ok('orderListbox opened', 'is-open' in (await page.get_attribute('#orderListbox', 'class')))
        await page.click('#orderOptOld')
        await page.wait_for_timeout(240)
        ok('order switched old', await page.input_value('#historyOrder') == 'old')
        await page.click('#orderTrigger')
        await page.wait_for_timeout(220)
        await page.click('#orderOptNew')
        await page.wait_for_timeout(220)
        ok('order switched back new', await page.input_value('#historyOrder') == 'new')
        await page.click('#rangeToggle')
        await page.wait_for_timeout(420)
        ok('rangeDrawer expanded', (await page.locator('#rangeDrawer').bounding_box())['height'] > 40)

        # 设置起始/数量 clamp
        await page.fill('#historyAmount', '9999'); await page.dispatch_event('#historyAmount', 'change')
        ok('amount clamp 500', await page.input_value('#historyAmount') == '500')
        await page.fill('#historyAmount', '6'); await page.dispatch_event('#historyAmount', 'change')
        await page.fill('#historyStart', '0'); await page.dispatch_event('#historyStart', 'change')
        ok('start clamp 1', await page.input_value('#historyStart') == '1')
        await page.click('#rangeToggle')
        await page.wait_for_timeout(340)
        ok('rangeDrawer collapsed', (await page.locator('#rangeDrawer').bounding_box())['height'] < 2)
        await page.click('#selUndl')
        txt = await page.text_content('#useHistory')
        ok('解析所选 · N', re.match(r'解析所选 · \d+', txt), txt)
        await page.click('#selNone'); ok('取消 disables', await page.is_disabled('#useHistory'))
        await page.click('#selAll')
        await page.click('#useHistory')
        await page.wait_for_timeout(1800)
        cards = await page.locator('.vcard').count(); errs = await page.locator('#videoList .error').count()
        ok('video cards rendered', cards >= 1, f'cards={cards} errors={errs}')
        await page.screenshot(path=OUT + '02_parsed.png', full_page=True)
        await page.click('#downloadAll')
        await page.wait_for_timeout(2500)
        # 切到剪贴板期间轮询应继续
        await page.click('#tabClips')
        await page.wait_for_timeout(1200)
        ok('clips rendered 80', await page.locator('.clip').count() == 80, str(await page.locator('.clip').count()))
        ok('dock hidden in clips', not await page.is_visible('#dock'))
        await page.screenshot(path=OUT + '03_clips.png')
        await overflow(page, 'clips'); await small_targets(page, 'clips')
        await page.wait_for_timeout(4500)
        await page.click('#tabVideo')
        saved = await page.locator('.vcard.saved').count()
        ok('downloads progressed while in clips tab', saved >= 1, f'saved={saved}')
        btns = await page.eval_on_selector_all('.vcard button', 'a=>a.map(b=>b.textContent)')
        ok('btn states', bool(btns), ','.join(btns))
        await page.screenshot(path=OUT + '04_downloads.png', full_page=True)
        hl = await page.locator('#historyRows .hrow.downloaded').count()
        ok('history downloaded highlight', hl >= 1, str(hl))

        # 手动粘贴在下载进行中
        await page.click('#manualToggle')
        await page.wait_for_timeout(400)
        await page.fill('#links', 'https://x.com/a/status/123456')
        await page.click('#readLinks')
        n = await page.text_content('#notice')
        ok('manual paste notice', bool(n), n)
        await page.screenshot(path=OUT + '05_manual.png', full_page=True)

        # 剪贴板交互
        await page.click('#tabClips')
        await page.click('.chip[data-cat="号码"]'); await page.wait_for_timeout(400)
        cats = await page.eval_on_selector_all('.clip .clipmeta', 'a=>[...new Set(a.map(x=>x.textContent.split(" · ")[0]))]')
        ok('category filter 号码', cats == ['号码'], str(cats))
        await page.click('.chip[data-cat="全部"]'); await page.wait_for_timeout(400)
        await page.fill('#searchInput', 'zzzz_nohit'); await page.wait_for_timeout(600)
        ok('search empty state', await page.is_visible('#clipEmpty') and '没有找到' in await page.text_content('#emptyTitle'))
        await page.screenshot(path=OUT + '06_empty.png')
        await page.click('#searchClear'); await page.wait_for_timeout(500)
        ok('load more visible', await page.is_visible('#loadMore'))
        await page.click('#loadMore'); await page.wait_for_timeout(500)
        ok('load more +80', await page.locator('.clip').count() > 80, str(await page.locator('.clip').count()))
        await page.click('#captureNow'); await page.wait_for_timeout(400)
        ok('capture toast', '已收录' in (await page.text_content('#toast')))

        # XSS 文本
        xss = await page.evaluate("[...document.querySelectorAll('.cliptext')].some(p=>p.textContent.includes('<img src=x'))")
        ok('xss text rendered literally', xss and await page.locator('.cliptext img').count() == 0)

        # 详情弹窗
        await page.evaluate("window.scrollTo(0,0)")
        first = page.locator('.clip').filter(has_text='火箭发射').first
        await first.click(); await page.wait_for_timeout(250)
        ok('detail open', await page.is_visible('#detail'))
        us = await page.eval_on_selector('#detailText', 'e=>getComputedStyle(e).userSelect')
        ok('detail user-select text', us == 'text', us)
        ok('detail parse visible', await page.is_visible('#detailParse'))
        await page.screenshot(path=OUT + '07_detail.png')
        await overflow(page, 'detail')
        ok('__onBack handled', await page.evaluate('window.__onBack()') == 'handled')
        await page.locator('#detail').wait_for(state='hidden', timeout=1200)
        ok('detail closed', not await page.is_visible('#detail'))
        ok('__onBack exit', await page.evaluate('window.__onBack()') == 'exit')

        # ··· 菜单
        await page.locator('.clip .more').first.click(); await page.wait_for_timeout(250)
        ok('menu open', await page.is_visible('#sheet'))
        await page.screenshot(path=OUT + '08_menu.png')
        await small_targets(page, 'menu')
        await page.click('#sheet [data-act="delete"]'); await page.wait_for_timeout(200)
        ok('confirm open', await page.is_visible('#confirm'))
        await page.screenshot(path=OUT + '09_confirm.png')
        before = await page.text_content('#clipStats')
        await page.click('#confirmOk'); await page.wait_for_timeout(500)
        after = await page.text_content('#clipStats')
        ok('deleted', before != after, before + ' -> ' + after)

        # 长按
        box = await page.locator('.clip').nth(2).bounding_box()
        await page.mouse.move(box['x'] + 40, box['y'] + 60); await page.mouse.down(); await page.wait_for_timeout(650); await page.mouse.up()
        await page.wait_for_timeout(150)
        ok('long press menu', await page.is_visible('#sheet') and not await page.is_visible('#detail'))
        await page.click('#mask')
        await page.locator('#sheet').wait_for(state='hidden', timeout=1200)
        ok('mask closes menu', not await page.is_visible('#sheet'))

        # 解析视频（菜单）在下载中/后
        xclip = page.locator('.clip').filter(has_text='两段视频').first
        await xclip.locator('.more').click(); await page.wait_for_timeout(200)
        await page.click('#sheet [data-act="parse"]'); await page.wait_for_timeout(1500)
        ok('parse switched to video', await page.evaluate("!document.getElementById('viewVideo').hidden"))
        ok('parse 2 videos', await page.locator('.vcard').count()==2, f"cards={await page.locator('.vcard').count()} notice={await page.text_content('#notice')}")
        await page.screenshot(path=OUT + '10_parse_from_clip.png', full_page=True)

        # 设置页
        await page.click('#statusPill'); await page.wait_for_timeout(300)
        ok('settings open', await page.is_visible('#settings'))
        await page.click('#detailToggle'); await page.wait_for_timeout(400)
        ok('detailBody expanded', (await page.locator('#detailBody').bounding_box())['height'] > 40)
        await page.screenshot(path=OUT + '11_settings.png')
        await overflow(page, 'settings'); await small_targets(page, 'settings')
        await page.click('#limitRow'); await page.wait_for_timeout(150)
        await page.fill('#limitInput', '5'); await page.click('#limitSave')
        ok('limit validate', '10–10000' in await page.text_content('#limitErr'))
        await page.screenshot(path=OUT + '12_limit.png')
        await page.fill('#limitInput', '50'); await page.click('#limitSave'); await page.wait_for_timeout(500)
        ok('limit saved', (await page.text_content('#limitVal')).startswith('50 条') and not await page.is_visible('#limitDlg'))
        await page.click('.switch'); await page.wait_for_timeout(700)
        ok('auto off', 'is-off' in await page.get_attribute('#statusPill', 'class'), await page.text_content('#toast'))
        await page.click('.switch'); await page.wait_for_timeout(700)
        ok('auto waiting', 'is-wait' in await page.get_attribute('#statusPill', 'class'))
        await page.wait_for_timeout(3200)
        ok('auto running after sync', 'is-on' in await page.get_attribute('#statusPill', 'class'))
        back = await page.evaluate('window.__onBack()')
        await page.locator('#settings').wait_for(state='hidden', timeout=1200)
        ok('back closes settings', back == 'handled' and not await page.is_visible('#settings'))
        await page.click('#tabClips'); await page.wait_for_timeout(300)
        ok('limit pruned to 50', '50 条' in await page.text_content('#clipStats'), await page.text_content('#clipStats'))

        # 真机 Native 不被覆盖
        p2 = await ctx.new_page()
        await p2.add_init_script("window.Native={getXLinks(){window.__called=(window.__called||0)+1},queryClips(){},getCollectorSettings(){},getDownloadedTweetIds(){return '[]'}};")
        await p2.goto(BASE); await p2.wait_for_timeout(300)
        ok('real Native untouched', await p2.evaluate("!window.__XV_MOCK__ && window.__called===1 && !('fetchTweet' in window.Native)"))
        await b.close()
    for n, c, e in results:
        print(('PASS ' if c else 'FAIL ') + n + ('  | ' + e if e else ''))
    print('ERRORS:', errors or 'none')
    print('SUMMARY', sum(c for _, c, _ in results), '/', len(results))

asyncio.run(main())
assert not errors and all(c for _, c, _ in results)
