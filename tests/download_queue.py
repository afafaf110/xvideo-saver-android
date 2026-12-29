"""Keep native enqueue unresolved to exercise the gap before DownloadManager returns an ID."""
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path='/usr/local/bin/chromium', args=['--no-sandbox'])
    page = browser.new_page(viewport=dict(width=390, height=844), has_touch=True, is_mobile=True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("""
      window.calls = {parse:[], enqueue:[]};
      window.Native = {
        getXLinks(){onXLinksLoaded('{"totalClips":0,"links":[]}')},
        queryClips(){}, getCollectorSettings(){}, getDownloadedTweetIds(){return "[]"},
        isVideoDownloaded(){return false}, checkDownload(){},
        fetchTweet(id) {
          calls.parse.push(id);
          setTimeout(()=>onTweetParsed(id, JSON.stringify({code:200, tweet:{media:{videos:[
            {variants:[{url:'https://video.twimg.com/low.mp4',bitrate:2},
                       {url:'https://video.twimg.com/high.mp4',bitrate:9}]}
          ]}}})),0);
        },
        downloadVideo(...args){calls.enqueue.push(args)}
      };
    """)
    page.goto((Path(__file__).resolve().parents[1]/'assets/index.html').as_uri())
    page.click('#manualPanel summary')
    page.fill('#links','https://x.com/i/status/101')
    page.click('#readLinks')
    page.click('.vcard button')
    assert page.evaluate('calls.enqueue') == [['101_1','https://video.twimg.com/high.mp4','X_101_1.mp4']]
    page.fill('#links','https://x.com/i/status/202')
    page.click('#readLinks')
    assert page.evaluate('calls.parse') == ['101'], 'a new parse displaced a pending enqueue'
    assert page.is_disabled('#downloadAll')
    assert '等待当前下载完成' in page.inner_text('#notice')
    assert page.inner_text('.vcard button') == '准备中'
    page.evaluate("onDownloadError('101_1','temporarily unavailable')")
    assert page.inner_text('.vcard button') == '重试'
    page.click('#downloadAll')
    assert page.evaluate('calls.enqueue.length') == 2
    page.evaluate("onDownloadQueued('101_1','78')")
    page.click('#readLinks')
    assert page.evaluate('calls.parse') == ['101']
    page.evaluate("onDownloadProgress('101_1','done',100,'已保存')")
    page.click('#readLinks')
    page.wait_for_function("calls.parse.length===2")
    assert page.evaluate("calls.parse") == ['101','202']
    assert not errors, errors
    browser.close()
    print("PASS highest bitrate, enqueue guard, failed enqueue retry, queued guard and post-completion parsing")
