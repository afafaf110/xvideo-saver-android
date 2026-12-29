"""Compare the production bridge and JS calls with docs/BRIDGE_CONTRACT.md."""
from pathlib import Path
import re
import zipfile

spec = Path('docs/BRIDGE_CONTRACT.md').read_text(encoding='utf-8').split('## 3. ')[1].split('## 4. ')[0]
java = Path('src/app/xvideo/MainActivity.java').read_text(encoding='utf-8')
js = Path('assets/app.js').read_text(encoding='utf-8')
html = Path('assets/index.html').read_text(encoding='utf-8')
csp = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', html)[1]
rules = {parts[0]: parts[1:] for directive in csp.split(';') if (parts := directive.split())}
assert set(rules['img-src']) == {'data:', 'https://*.twimg.com'}
assert rules['default-src'] == ["'none'"]
assert rules['script-src'] == rules['style-src'] == ["'self'", 'file:']
assert rules['form-action'] == rules['base-uri'] == ["'none'"]
assert not (rules.keys() - {'default-src', 'script-src', 'style-src', 'img-src', 'base-uri', 'form-action'})
assert all('twimg.com' not in src for k, values in rules.items() if k != 'img-src' for src in values)
assert "img.referrerPolicy = 'no-referrer'" in js
assert 'XLinks.validThumbnailUrl(url)' in java and '!request.isForMainFrame()' in java
assert 'isSafeThumbnail(v.thumbnail_url)' in js and 'img.onerror = null' in js
assert not re.search(r'\.(?:innerHTML|outerHTML)\s*=|\.insertAdjacentHTML\(', js)
print('PASS CSP permits twimg images only, no referrer')
def signature(values):
    return {name: (result, [a.strip().split()[0] for a in args.split(',') if a.strip()])
            for name, args, result in values}

expected = signature(re.findall(r'\| .Native\.(\w+)\(([^)]*)\). \| .(\w+). \|', spec))
actual = signature((name, args, result) for result, name, args in re.findall(
    r'@JavascriptInterface public (\w+) (\w+)\(([^)]*)\)', java))
assert len(expected) == 13 and actual == expected, (expected, actual)
calls = re.findall(r"call\('(\w+)'([^)]*)\)", js)
assert set(name for name, _ in calls) == expected.keys()
for name, args in calls:
    assert args.count(',') == len(expected[name][1]), (name, args)
print('PASS 13 Native methods: parameter types, return types and JS call arity')
def arities(values):
    return {name: args.count(',') + bool(args.strip()) for name, args in values}
callbacks = arities(re.findall(r'- .window\.(\w+)\(([^)]*)\)', spec))
implemented = arities(re.findall(r'window\.(\w+) = function \(([^)]*)\)', js))
assert len(callbacks) == 15 and implemented == callbacks, (implemented, callbacks)
emits = re.findall(r'emit\("(\w+)", ([^;]+?)\);', java)
assert set(name for name, args in emits) == callbacks.keys() - {'__onBack'}
for name, args in emits:
    level, n = 0, 1
    for char in args:
        if char == '(': level += 1
        if char == ')': level -= 1
        if char == ',' and level == 0: n += 1
    assert n == callbacks[name], (name, args)
assert 'window.__onBack()' in java and "'handled' : 'exit'" in js
print('PASS 14 Native callbacks, JS argument counts and __onBack')
for suffix in ('','-qa'):
    with zipfile.ZipFile('build/xvideo-saver'+suffix+'.apk') as apk:
        dex = apk.read('classes.dex')
        assert dex.startswith(b'dex\n') and (b'Lapp/xvideo/Smoke;' in dex) == bool(suffix)
        for asset in ('index.html', 'styles.css', 'app.js'):
            path = 'assets/' + asset
            assert apk.read(path) == Path(path).read_bytes()
print('PASS both APK assets byte-for-byte, DEX, QA-only test runner')
