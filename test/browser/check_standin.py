# appmosphe.re's stand-in picture (Dec 20 2026, RECENT.standin in src/config.js): when appmosphe.re couldn't copy a
# tile's card picture (since about Dec 14, Bluesky's servers answer getBlob with a redirect it doesn't follow), its /img/
# address still answers 200 with a small grey picture outline (the real answer, saved as text: test/fixtures/appmosphere-standin.txt,
# header x-appmosphere-image: missing (PDS answered 307)). Checked, in a browser, with Raku's own card kit (src/cards.js,
# bundled alone): the stand-in is never shown, and the tile's own file comes from its author's server instead; a real
# copy is shown as before (and the author's server isn't asked); a copy that fails to load still falls back; a picture
# with no fallback (baked picks) is left as it is; Recent tiles' cards look up the author's server only for a stand-in.
#
# Usage: python3 test/browser/check_standin.py <work folder>   (needs Playwright with Chromium and esbuild)
import io, os, shutil, subprocess, sys
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
RAKU_SRC = Path(__file__).resolve().parents[2]
STANDIN = (RAKU_SRC / 'test' / 'fixtures' / 'appmosphere-standin.txt').read_bytes()
def png(color, size):
    b = io.BytesIO(); Image.new('RGB', size, color).save(b, 'PNG'); return b.getvalue()
REAL = png((12, 40, 102), (1280, 720))      # appmosphe.re's real copy
OWN = png((183, 10, 47), (1280, 720))       # the tile's own file on its author's server

entry = W / 'entry.js'
entry.write_text(f"""import {{ createCardKit }} from {str(RAKU_SRC / 'src' / 'cards.js')!r};
const asked = [];
const files = {{ get: async (pds, did, cid) => {{ asked.push(cid); const r = await fetch('/own.png'); return r.arrayBuffer(); }} }};
const kit = createCardKit({{ files }});
window.asked = asked;
for (const [id, url, fallback] of [
  ['standin', 'https://appmosphe.re/img/did:plc:x/bafkreistandin', {{ pds: 'https://pds.fakepds.net', did: 'did:plc:x', cid: 'bafkreiownstandin' }}],
  ['real', 'https://appmosphe.re/img/did:plc:x/bafkreireal', {{ pds: 'https://pds.fakepds.net', did: 'did:plc:x', cid: 'bafkreiownreal' }}],
  ['broken', 'https://appmosphe.re/img/did:plc:x/bafkreibroken', {{ pds: 'https://pds.fakepds.net', did: 'did:plc:x', cid: 'bafkreiownbroken' }}],
  ['nofallback', 'https://appmosphe.re/img/did:plc:x/bafkreistandin', null],
  // Recent tiles: the author's server looked up only when the copy turns out to be the stand-in (discover.js copyFallback)
  ['lazy', 'https://appmosphe.re/img/did:plc:x/bafkreistandin', async () => {{ window.lookedUp = (window.lookedUp || 0) + 1; return {{ pds: 'https://pds.fakepds.net', did: 'did:plc:x', cid: 'bafkreiownlazy' }}; }}],
  ['lazyreal', 'https://appmosphe.re/img/did:plc:x/bafkreireal', async () => {{ window.lookedUpReal = 1; return {{ pds: 'https://pds.fakepds.net', did: 'did:plc:x', cid: 'bafkreiownlazyreal' }}; }}],
]) {{
  const holder = document.createElement('div'); holder.id = id; holder.style.cssText = 'width:320px;height:180px';
  document.body.append(holder);
  kit.picture(holder, {{ url, fallback }});
}}
""")
esbuild = shutil.which('esbuild') or str(RAKU_SRC / 'node_modules' / '.bin' / 'esbuild')
if not os.path.exists(esbuild): esbuild = '/opt/npm-tools/node_modules/.bin/esbuild'
subprocess.run([esbuild, str(entry), '--bundle', '--format=esm', f'--outfile={W / "bundle.js"}', '--log-level=error', '--define:__RAKU_BUILD__="test-1"'],
               check=True, cwd=str(RAKU_SRC), env={**os.environ, 'NODE_PATH': f"{RAKU_SRC / 'node_modules'}:/opt/npm-tools/node_modules"})
BUNDLE = (W / 'bundle.js').read_bytes()

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail and not cond else ''), flush=True)

def route(r):
    u = r.request.url
    if u == 'https://raku.test/': return r.fulfill(status=200, headers={'content-type': 'text/html'}, body='<!doctype html><body><script type="module" src="/bundle.js"></script></body>')
    if u == 'https://raku.test/bundle.js': return r.fulfill(status=200, headers={'content-type': 'text/javascript'}, body=BUNDLE)
    if u == 'https://raku.test/own.png': return r.fulfill(status=200, headers={'content-type': 'image/png'}, body=OWN)
    if u.endswith('/bafkreistandin'):   # as the real appmosphe.re answers (Dec 20), no CORS header
        return r.fulfill(status=200, headers={'content-type': 'image/svg+xml; charset=utf-8', 'x-appmosphere-image': 'missing (PDS answered 307)'}, body=STANDIN)
    if u.endswith('/bafkreireal'): return r.fulfill(status=200, headers={'content-type': 'image/png'}, body=REAL)
    if u.endswith('/bafkreibroken'): return r.fulfill(status=404, body='')
    r.fulfill(status=404, body='')

with sync_playwright() as pw:
    b = pw.chromium.launch()
    page = b.new_page()
    page.route('**/*', route)
    errs = []; page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto('https://raku.test/')
    shown = lambda id: page.evaluate(f"""(() => {{ const i = document.querySelector('#{id} img'); if (!i || !i.complete || !i.naturalWidth) return null;
      return {{ src: i.src.slice(0, 40), visible: getComputedStyle(i).visibility !== 'hidden', w: i.naturalWidth }}; }})()""")
    page.wait_for_function("document.querySelectorAll('img').length >= 6 && [...document.querySelectorAll('img')].every((i) => i.complete)", timeout=10000)
    page.wait_for_timeout(500)
    s = shown('standin')
    check("appmosphe.re's stand-in is never shown: the tile's own file from its author's server instead", s and s['src'].startswith('blob:') and s['visible'] and s['w'] == 1280, str(s))
    check('...asked of the author\'s server once, for that tile\'s picture only', sorted(page.evaluate('window.asked')) == ['bafkreiownbroken', 'bafkreiownlazy', 'bafkreiownstandin'], str(page.evaluate('window.asked')))
    s = shown('real')
    check("a real copy from appmosphe.re is shown as before", s and s['src'].startswith('https://appmosphe.re/img/') and s['visible'] and s['w'] == 1280, str(s))
    s = shown('broken')
    check('a copy that fails to load still falls back to the author\'s server', s and s['src'].startswith('blob:'), str(s))
    s = shown('nofallback')
    check('with no fallback (baked picks), the picture is left as it is', s and s['src'].startswith('https://appmosphe.re/img/') and s['visible'], str(s))
    s = shown('lazy')
    check("Recent tiles: the stand-in swapped for the author's file, its server looked up only then", s and s['src'].startswith('blob:') and page.evaluate('window.lookedUp') == 1, str(s))
    s = shown('lazyreal')
    check('...a real copy: shown, nothing looked up', s and s['src'].startswith('https://appmosphe.re/img/') and s['visible'] and not page.evaluate('window.lookedUpReal'), str(s))
    check('no errors on the page', not errs, str(errs))
    b.close()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
