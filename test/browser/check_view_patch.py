# A webquilt patch with a view mode, played in a webquilt post (claude/webquilt-view-patch-plan.md, VP4, VP5), in a
# browser, end to end: the badge flipper's own built files (test/fixtures/badge-flipper) served as a patch tile by a
# stand-in server and run through the loader replica (the loading server's own data.js), the post's pictures in its
# author's repo. Checked: the block is the tile's card with Play here; Play here starts the patch in the post; its
# data-ready is answered with webquilting's init (surface "view", Raku's dark or light) and then the pictures (media):
# the badges drawn from the patch's own render.js, each a blob: picture made inside the tile; a picture whose bytes
# don't match its CID never reaches the tile; clicking moves to the next badge; Raku's own page stays where it was;
# the light look tells the tile "light"; no errors.
#
# Usage: python3 test/browser/check_view_patch.py <work folder> <tiles-loading-server folder>
#   (needs Playwright with Chromium, esbuild, node_modules with @dasl/tile-loader and rooms-lab; port 80 free for the
#   loader replica)
import base64, copy, hashlib, io, json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs, quote
from PIL import Image
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
TLS = Path(sys.argv[2]).resolve()
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU_SRC = Path(__file__).resolve().parents[2]
FIX = RAKU_SRC / 'test' / 'fixtures'
FLIPPER = FIX / 'badge-flipper'
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
DOC = 'site.standard.document'
ME = 'did:plc:joer5rzmwgec3dkr4srfmq45'; ME_H = 'thunderbirdwine.bsky.social'
FLIP = 'did:plc:ro563p5faldqu44apudq44k4'; FLIP_H = 'colorado.atprotocol.space'
HANDLES = {ME: ME_H, FLIP: FLIP_H}

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
def png(color, size=(300, 300)):
    b = io.BytesIO(); Image.new('RGB', size, color).save(b, 'PNG'); return b.getvalue()
blobs = {}
def blobref(did, data, mime, name_cid=None):
    c = name_cid or raw_cid(data); blobs[(did, c)] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': mime, 'size': len(data)}

# ---- the patch tile: the flipper's own files ----
TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'}
ICON = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'
res = {}
for f in sorted(FLIPPER.iterdir()):
    if f.suffix not in TYPES: continue
    path = '/' if f.name == 'index.html' else '/' + f.name
    res[path] = {'src': blobref(FLIP, f.read_bytes(), TYPES[f.suffix]), 'content-type': TYPES[f.suffix]}
res['/icon.svg'] = {'src': blobref(FLIP, ICON, 'image/svg+xml'), 'content-type': 'image/svg+xml'}
PATCH_RKEY = '3n5flipper'; PATCH_CID = 'bafyreiflipperpublishedversion'
patch_value = {'$type': 'ing.dasl.masl', 'tile': {
    'name': 'Badge Flipper', 'description': 'Badges you flip through.', 'categories': ['webquilt-patch'],
    'icons': [{'src': '/icon.svg', 'sizes': 'any', 'purpose': 'monochrome'}],
    'ing.webquilt.patch': {'tier': 'static', 'render': '/render.js', 'style': '/style.css', 'surfaces': ['view'],
                           'attributes': {'type': 'object', 'properties': {'images': {'type': 'array'}, 'layout': {'type': 'string'}, 'size': {'type': 'string'}}}},
    'resources': res}}

# ---- the post: a paragraph and the flipper with three badges (the third's bytes don't match its CID) ----
NAVY, RED = png((12, 40, 102)), png((183, 10, 47))
WRONG = 'bafkreiwrongwrongwrongwrongwrongwrongwrongwrongwrongwrong'
images = [{'image': blobref(ME, NAVY, 'image/png'), 'alt': 'Navy badge', 'width': 300, 'height': 300},
          {'image': blobref(ME, RED, 'image/png'), 'alt': 'Red badge', 'width': 300, 'height': 300},
          {'image': blobref(ME, png((249, 214, 47)), 'image/png', name_cid=WRONG), 'alt': 'Gold badge'}]
post = json.loads((FIX / 'webquilt' / 'quilt-post.json').read_text(encoding='utf-8'))
post['uri'] = f'at://{ME}/{DOC}/flipper'; post['cid'] = 'bafyreiflipperpost'
post['value']['title'] = 'A badge flipper'; post['value']['path'] = '/a-badge-flipper'
post['value']['content']['blocks'] = [
    {'type': 'paragraph', 'text': 'Some badges to flip through.'},
    {'align': 'wide', 'patch': {'uri': f'at://{FLIP}/ing.dasl.masl/{PATCH_RKEY}', 'cid': PATCH_CID}, 'attrs': {'images': images, 'layout': 'stack', 'size': 'medium'}},
]
pubs = json.loads((FIX / 'webquilt' / 'publications.json').read_text(encoding='utf-8'))
records = {}
def put(uri, cid, value):
    _, _, rest = uri.partition('at://'); did, coll, rkey = rest.split('/'); records[(did, coll, rkey)] = (cid, value)
put(post['uri'], post['cid'], post['value'])
put(pubs['mine']['uri'], pubs['mine']['cid'], pubs['mine']['value'])
put(f'at://{FLIP}/ing.dasl.masl/{PATCH_RKEY}', PATCH_CID, patch_value)

# ---- Raku, bundled; its servers; the loader replica ----
COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(RAKU_SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(RAKU_SRC / 'node_modules', COPY / 'node_modules')
site = W / 'site' / 'assets'; site.mkdir(parents=True, exist_ok=True)
esbuild = shutil.which('esbuild') or str(RAKU_SRC / 'node_modules' / '.bin' / 'esbuild')
if not os.path.exists(esbuild): esbuild = '/opt/npm-tools/node_modules/.bin/esbuild'
env = {**os.environ, 'NODE_PATH': f"{RAKU_SRC / 'node_modules'}:/opt/npm-tools/node_modules"}
subprocess.run([esbuild, str(COPY / 'src' / 'main.js'), '--bundle', '--format=esm', f'--outdir={site}', '--log-level=error', '--loader:.woff2=file',
                f'--alias:@atproto/oauth-client-browser={COPY / "test" / "browser" / "oauth-standin.js"}', "--define:__RAKU_BUILD__=\"test-1\""],
               check=True, env=env, cwd=str(COPY))
servers = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'servers.mjs'), str(W), str(COPY)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
replica = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'loader-replica.mjs'), str(TLS), '80'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
time.sleep(1.5)

calls = []
def route(r):
    url = r.request.url; calls.append(url)
    u = urlparse(url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    by_handle = {v: k for k, v in HANDLES.items()}
    if u.hostname == 'plc.directory':
        did = u.path.strip('/')
        if did not in HANDLES: return js({'message': 'not found'}, 404)
        return js({'id': did, 'alsoKnownAs': [f'at://{HANDLES[did]}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': PDS}]})
    if u.hostname == 'public.api.bsky.app':
        if u.path.endswith('resolveHandle'):
            did = by_handle.get(q.get('handle'))
            return js({'did': did}) if did else js({'error': 'InvalidRequest'}, 400)
        prof = lambda d: {'did': d, 'handle': HANDLES.get(d, 'handle.invalid'), 'displayName': HANDLES.get(d, 'x').split('.')[0].title(), 'labels': []}
        if u.path.endswith('getProfiles'): return js({'profiles': [prof(d) for d in parse_qs(u.query).get('actors', [])]})
        if u.path.endswith('getProfile'): return js(prof(q.get('actor')))
        return js({})
    if u.hostname == 'cdn.bsky.app':
        return r.fulfill(status=200, headers={**cors, 'content-type': 'image/png'}, body=png((63, 184, 168), (8, 8)))
    if u.hostname == 'lexicographer.space':
        return js({'version': 1, 'salt': 'x', 'accounts': [], 'tiles': []})
    if u.hostname == 'pds.fakepds.net':
        repo = q.get('repo') or q.get('did'); repo = by_handle.get(repo, repo)
        if u.path.endswith('getRecord'):
            got = records.get((repo, q.get('collection'), q.get('rkey')))
            if not got: return js({'error': 'RecordNotFound'}, 400)
            return js({'uri': f"at://{repo}/{q.get('collection')}/{q.get('rkey')}", 'cid': got[0], 'value': got[1]})
        if u.path.endswith('listRecords'):
            return js({'records': [{'uri': f'at://{d}/{c}/{k}', 'cid': v[0], 'value': v[1]} for (d, c, k), v in records.items() if d == repo and c == q.get('collection')]})
        if u.path.endswith('getBlob'):
            bb = blobs.get((repo, q.get('cid')))
            if bb is None: return r.fulfill(status=404, headers=cors, body='')
            return r.fulfill(status=200, headers={**cors, 'content-type': 'application/octet-stream'}, body=bb)
    r.fulfill(status=404, headers=cors, body='')

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail and not cond else ''), flush=True)
def wait_for(fn, timeout=10.0, step=0.1, page=None):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v: return v
        except Exception: pass
        if page: page.evaluate('1')
        time.sleep(step)
    return None

F = '.pane.front'
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1'])
        def new_ctx(scheme):
            c = b.new_context(viewport={'width': 1280, 'height': 900}, color_scheme=scheme)
            for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                         'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**', 'https://relay1.us-east.bsky.network/**']:
                c.route(host, route)
            return c
        def tile_frame(page):
            """The patch's own frame: inside the loader's frame, inside the post."""
            for f in page.frames:
                pf = f.parent_frame
                if not pf or '.tiles.lex.localhost' not in (urlparse(f.url).hostname or '') or '.tiles.lex.localhost' not in (urlparse(pf.url).hostname or ''): continue
                if pf.parent_frame == page.main_frame: return f
            return None

        for scheme in ['dark', 'light']:
            ctx = new_ctx(scheme); page = ctx.new_page(); errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            page.goto(RAKU + '?loader=' + LOADER + '#t=' + quote(post['uri'], safe='') + '&a=0')
            card = f'{F} .wq-view .tp-card'
            ok = wait_for(lambda: page.is_visible(f'{card} .tp-play'), 20, page=page)
            if scheme == 'dark':
                check('the flipper block: the tile\'s card with Play here', ok and page.inner_text(f'{card} .card-title') == 'Badge Flipper')
                check('...nothing runs before Play here (no picture fetched yet)', not any(NAVY and raw_cid(NAVY) in c for c in calls))
            page.evaluate(f"document.querySelector('{card}').scrollIntoView()")
            page.click(f'{card} .tp-play')
            f = wait_for(lambda: tile_frame(page), 20, page=page)
            live = wait_for(lambda: f.evaluate("!!document.querySelector('.bf-live')"), 20, page=page) if f else None
            if scheme == 'dark':
                check('Play here starts the patch in the post, through the loader', f is not None)
                check("...answered with init: the patch draws itself from its own render.js (one badge at a time)", live)
                n = f.evaluate("document.querySelectorAll('.bf-card').length") if f else 0
                check('...all three badges from the block\'s settings', n == 3, str(n))
                pics = wait_for(lambda: (lambda v: v if v[0] and v[1] else None)(f.evaluate("[...document.querySelectorAll('.bf-card img')].map(i => !!i.src && i.src.startsWith('blob:') && i.complete && i.naturalWidth > 0)")), 15, page=page)
                check('...then media: the first two pictures as blob: pictures made inside the tile', pics and pics[0] and pics[1], str(pics))
                check("...the third (bytes that don't match its CID) never reaches the tile", f.evaluate("!document.querySelectorAll('.bf-card img')[2].hasAttribute('src')"))
                check('...the counter names the first badge', wait_for(lambda: f.inner_text('.bf-counter') == '1 of 3: Navy badge', 5, page=page), f.inner_text('.bf-counter') if f else '')
                check("...told Raku's look: dark", f.evaluate("document.documentElement.dataset.scheme") == 'dark')
                page.screenshot(path=str(OUT / 'view-patch-playing-dark.png'), full_page=False)
                f.evaluate("document.querySelector('.bf-next').click()")
                check('clicking next shows the second badge', wait_for(lambda: f.inner_text('.bf-counter') == '2 of 3: Red badge', 5, page=page), f.inner_text('.bf-counter'))
                f.evaluate("document.querySelector('.bf-card.bf-on').click()")
                check('...clicking the badge moves on to the third', wait_for(lambda: f.inner_text('.bf-counter') == '3 of 3: Gold badge', 5, page=page), f.inner_text('.bf-counter'))
                check("Raku's own page stays where it was", page.url.startswith(RAKU))
                check('no errors on the page', not errs, str(errs))
            else:
                check("the light look tells the patch \"light\"", live and f.evaluate("document.documentElement.dataset.scheme") == 'light')
                page.screenshot(path=str(OUT / 'view-patch-playing-light.png'), full_page=False)
            ctx.close()
        b.close()
finally:
    servers.terminate(); replica.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
