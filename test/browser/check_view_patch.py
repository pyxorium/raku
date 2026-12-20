# A webquilt patch with a view mode in a webquilt post, in a browser, end to end (claude/webquilt-view-patch-plan.md:
# round 1, VP4, VP5; round 2, SV1 to SV7): the badge flipper's own built files (test/fixtures/badge-flipper, version 3)
# served as a patch tile by a stand-in server and run through the loader replica (the loading server's own data.js),
# the post's pictures in its author's repo.
#
# Round 2, seamless ("Start tiles in articles" on, as it is unless turned off): the block has no card; nothing runs or
# is fetched until it scrolls into view, then it starts by itself in a see-through frame; init carries Raku's colours
# (the theme) and the patch takes them; the frame follows the height the patch reports, growing when a badge comes
# forward and closing again after Escape; Raku's page shows through the frame; it stops once scrolled away (its height
# kept) and starts again when back; a picture whose bytes don't match its CID never reaches the tile. Fallbacks: a patch
# that never says its height gets the manifest's after a few seconds; one whose page won't load gets today's card; an
# interactive (frame) view patch keeps the card; a fifth one on screen shows the card (four at once). The switch: turned
# off in the account menu, the block becomes the card with Play here (round 1: init without a theme, the pictures, the
# flipper in its card), and that is remembered; the light look sends the light colours.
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

# ---- the patch tiles ----
TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'}
ICON = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'
def patch(name, res, tier='static', sizing=None):
    tile = {'name': name, 'description': 'A patch.', 'categories': ['webquilt-patch'],
            'icons': [{'src': '/icon.svg', 'sizes': 'any', 'purpose': 'monochrome'}],
            'ing.webquilt.patch': {'tier': tier, 'render': '/render.js', 'style': '/style.css', 'surfaces': ['view'],
                                   'attributes': {'type': 'object', 'properties': {'images': {'type': 'array'}, 'layout': {'type': 'string'}, 'size': {'type': 'string'}}}},
            'resources': {**res, '/icon.svg': {'src': blobref(FLIP, ICON, 'image/svg+xml'), 'content-type': 'image/svg+xml'}}}
    if sizing: tile['sizing'] = sizing
    return {'$type': 'ing.dasl.masl', 'tile': tile}
flip_res = {}
for f in sorted(FLIPPER.iterdir()):
    if f.suffix not in TYPES: continue
    path = '/' if f.name == 'index.html' else '/' + f.name
    flip_res[path] = {'src': blobref(FLIP, f.read_bytes(), TYPES[f.suffix]), 'content-type': TYPES[f.suffix]}
QUIET_PAGE = b'<!doctype html><html><head><meta charset="utf-8"><title>Quiet</title></head><body><p>A quiet patch that never says its height.</p></body></html>'
quiet_res = {'/': {'src': blobref(FLIP, QUIET_PAGE, 'text/html'), 'content-type': 'text/html'}}
broken_res = {'/': {'src': {'$type': 'blob', 'ref': {'$link': 'bafkreibrokenbrokenbrokenbrokenbrokenbrokenbrokenbroken'}, 'mimeType': 'text/html', 'size': 10}, 'content-type': 'text/html'}}
PATCHES = {   # rkey: (cid, record)
    '3n5flipper': ('bafyreiflipperpublishedversion', patch('Badge Flipper', flip_res, sizing={'fit': 'height', 'height': 420})),
    '3n5framed': ('bafyreiflipperframedversion', patch('Framed Flipper', flip_res, tier='frame')),
    '3n5quiet': ('bafyreiquietquietquietquiet', patch('Quiet Patch', quiet_res, sizing={'fit': 'height', 'height': 300})),
    '3n5broken': ('bafyreibrokenbrokenbroken', patch('Broken Patch', broken_res)),
}

# ---- the posts ----
NAVY, RED = png((12, 40, 102)), png((183, 10, 47))
WRONG = 'bafkreiwrongwrongwrongwrongwrongwrongwrongwrongwrongwrong'
images = [{'image': blobref(ME, NAVY, 'image/png'), 'alt': 'Navy badge', 'width': 300, 'height': 300},
          {'image': blobref(ME, RED, 'image/png'), 'alt': 'Red badge', 'width': 300, 'height': 300},
          {'image': blobref(ME, png((249, 214, 47)), 'image/png', name_cid=WRONG), 'alt': 'Gold badge'}]
def block(rkey, attrs=None):
    return {'align': 'wide', 'patch': {'uri': f'at://{FLIP}/ing.dasl.masl/{rkey}', 'cid': PATCHES[rkey][0]},
            'attrs': attrs if attrs is not None else {'images': images, 'layout': 'stack', 'size': 'medium'}}
para = lambda t: {'type': 'paragraph', 'text': t}
base = json.loads((FIX / 'webquilt' / 'quilt-post.json').read_text(encoding='utf-8'))
def make_post(rkey, title, blocks):
    p = copy.deepcopy(base)
    p['uri'] = f'at://{ME}/{DOC}/{rkey}'; p['cid'] = f'bafyrei{rkey}post'
    p['value']['title'] = title; p['value']['path'] = f'/{rkey}'
    p['value']['content']['blocks'] = blocks
    return p
LONG = [para(f'Paragraph {i}: some words before the badges, enough of them to fill the screen so the block starts below it.' * 3) for i in range(14)]
POST = make_post('flipper', 'A badge flipper', [para('Some badges to flip through.'), *LONG, block('3n5flipper'), para('Words after the badges.'), *LONG])
FALLBACKS = make_post('fallbacks', 'Fallbacks', [para('Three patches.'), block('3n5quiet', {}), block('3n5broken', {}), block('3n5framed')])
FIVE = make_post('five', 'Five patches', [para('Five quiet patches.'), *[block('3n5quiet', {'n': i}) for i in range(5)]])
pubs = json.loads((FIX / 'webquilt' / 'publications.json').read_text(encoding='utf-8'))
records = {}
def put(uri, cid, value):
    _, _, rest = uri.partition('at://'); did, coll, rkey = rest.split('/'); records[(did, coll, rkey)] = (cid, value)
for p in (POST, FALLBACKS, FIVE): put(p['uri'], p['cid'], p['value'])
put(pubs['mine']['uri'], pubs['mine']['cid'], pubs['mine']['value'])
for rkey, (cid, value) in PATCHES.items(): put(f'at://{FLIP}/ing.dasl.masl/{rkey}', cid, value)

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

def section(name, fn):
    # A part that can't go on (e.g. the old Raku, with no seamless block) counts as a failed check, and the rest still run.
    try: fn()
    except Exception as e: check(f'{name}: ran to the end', False, f'stopped: {str(e).splitlines()[0][:120]}')

F = '.pane.front'
FLIP_URI = f'at://{FLIP}/ing.dasl.masl/3n5flipper'
SEAM = f'{F} .wq-seam[data-tile="{FLIP_URI}"]'
# Raku's own palette name resolved by the browser, as the theme sends it.
PALETTE = """(n) => { const p = document.createElement('span'); p.hidden = true; document.body.append(p); p.style.color = `var(${n})`;
  const c = getComputedStyle(p).color; p.remove(); return c; }"""
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1'])
        def new_ctx(scheme, articles=None, height=900):
            c = b.new_context(viewport={'width': 1280, 'height': height}, color_scheme=scheme)
            if articles: c.add_init_script(f"try {{ localStorage.setItem('raku-article-tiles', '{articles}'); }} catch {{}}")
            for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                         'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**', 'https://relay1.us-east.bsky.network/**']:
                c.route(host, route)
            return c
        def tile_frames(page):
            """Each patch's own frame (inside the loader's frame, inside the post), with the address its block names."""
            out = []
            for f in page.frames:
                pf = f.parent_frame
                if not pf or '.tiles.lex.localhost' not in (urlparse(f.url).hostname or '') or '.tiles.lex.localhost' not in (urlparse(pf.url).hostname or ''): continue
                if pf.parent_frame != page.main_frame: continue
                try: where = pf.frame_element().evaluate("e => { const s = e.closest('[data-tile]'); return s ? s.getAttribute('data-tile') : ''; }")
                except Exception: where = ''
                out.append((where, f))
            return out
        def tile_frame(page, uri=FLIP_URI):
            for where, f in tile_frames(page):
                if where == uri: return f
            return None
        def flip_card_frame(page):
            for where, f in tile_frames(page):
                if f.evaluate("!!document.getElementById('bf-root')"): return f
            return None
        def go(page, post):
            page.goto(RAKU + '?loader=' + LOADER + '#t=' + quote(post['uri'], safe='') + '&a=0')
        def seam_h(page): return page.evaluate(f"(() => {{ const s = document.querySelector('{SEAM}'); return s ? Math.round(s.getBoundingClientRect().height) : -1; }})()")
        def root_h(f): return f.evaluate("Math.ceil(document.getElementById('bf-root').getBoundingClientRect().height)")
        def pixel(img, x, y): return img.getpixel((int(x), int(y)))[:3]

        # ======== seamless, dark ========
        def sec_seamless(scheme):
            ctx = new_ctx(scheme); page = ctx.new_page(); errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            go(page, POST)
            box = wait_for(lambda: page.query_selector(SEAM), 20, page=page)
            if scheme == 'dark':
                check('round 2: the flipper block sits in the post with no card', box and not page.query_selector(f'{F} .wq-view .tp-card'))
                time.sleep(1.5)
                check('...below the fold, nothing runs yet (no frame, no picture fetched)', box and tile_frame(page) is None and not any(raw_cid(NAVY) in c for c in calls))
            page.evaluate(f"document.querySelector('{SEAM}')?.scrollIntoView({{ block: 'center' }})")
            f = wait_for(lambda: tile_frame(page), 20, page=page)
            fan = wait_for(lambda: f.evaluate("!!document.querySelector('.bf.bf-stack') && document.querySelectorAll('.bf-card').length === 3"), 20, page=page) if f else None
            pal = {k: page.evaluate(PALETTE, v) for k, v in {'accent': '--glaze-btn', 'text': '--text', 'stage': '--stage'}.items()}
            if scheme == 'dark':
                check('scrolled into view, it starts by itself through the loader', f is not None)
                check('...the fan, from its own render.js, all three badges', fan)
                pics = wait_for(lambda: (lambda v: v if v[0] and v[1] else None)(f.evaluate("[...document.querySelectorAll('.bf-card img')].map(i => !!i.src && i.src.startsWith('blob:') && i.complete && i.naturalWidth > 0)")), 15, page=page)
                check('...the pictures arrive as blob: pictures made inside the tile', pics and pics[0] and pics[1], str(pics))
                check("...the third (bytes that don't match its CID) never reaches the tile", f.evaluate("!document.querySelectorAll('.bf-card img')[2].hasAttribute('src')"))
                check("...init carried a theme: the patch is seamless", f.evaluate("document.documentElement.dataset.host") == 'seamless')
            got = f.evaluate("({ accent: getComputedStyle(document.documentElement).getPropertyValue('--wq-color-accent').trim(), text: getComputedStyle(document.documentElement).getPropertyValue('--wq-color-text').trim(), bg: getComputedStyle(document.body).backgroundColor })") if f else {}
            check(f"Raku's colours inside the tile ({scheme}): its accent and text", got.get('accent') == pal['accent'] and got.get('text') == pal['text'], f'{got} vs {pal}')
            check(f'...no background of its own ({scheme})', got.get('bg') == 'rgba(0, 0, 0, 0)', str(got.get('bg')))
            # the frame follows the height the patch reports
            ok = wait_for(lambda: (lambda r, s: r if abs(r - s) <= 1 and r > 100 else None)(max(160, root_h(f)), seam_h(page)), 10, page=page) if f else None
            check(f'the frame follows the height the patch reports ({scheme})', ok, f'{root_h(f) if f else "-"} vs {seam_h(page)}')
            fan_h = seam_h(page)
            # Raku's page shows through: a pixel in the frame's empty top corner is the article's own, just above the frame
            time.sleep(0.4)
            rect = page.evaluate(f"(() => {{ const e = document.querySelector('{SEAM}'); const r = e ? e.getBoundingClientRect() : {{ left: 0, top: 10, width: 0 }}; return [r.left, r.top, r.width]; }})()")
            shot = Image.open(io.BytesIO(page.screenshot())).convert('RGB')
            inside, above = pixel(shot, rect[0] + 3, rect[1] + 3), pixel(shot, rect[0] + 3, rect[1] - 4)
            check(f"...see-through: Raku's page shows through the frame ({scheme})", rect[2] > 0 and inside == above, f'{inside} vs {above}')
            page.screenshot(path=str(OUT / f'seamless-fan-{scheme}.png'))
            if scheme == 'dark' and not f:
                for n in ['clicking a badge brings it forward; the frame grows to the new height', "...the dots in Raku's accent", '...the second badge, named', '...the arrows move it',
                          'Escape settles it back into the fan; the frame closes again', 'scrolled away, it stops (after a few seconds); its place keeps its height', '...back in view, it starts again']:
                    check(n, False, 'no seamless patch')
            elif scheme == 'dark':
                # a badge comes forward: the frame grows; Escape: it closes again
                f.evaluate("document.querySelectorAll('.bf-card')[1].click()")
                grown = wait_for(lambda: (lambda s: s if s > fan_h + 100 and abs(s - root_h(f)) <= 1 else None)(seam_h(page)), 10, page=page)
                check('clicking a badge brings it forward; the frame grows to the new height', grown and f.evaluate("!document.querySelector('.bf-front').hidden"), f'{fan_h} -> {seam_h(page)} (tile {root_h(f)})')
                check('...the dots in Raku\'s accent', f.evaluate("getComputedStyle(document.querySelector('.bf-dot[aria-current=\"true\"]')).backgroundColor") == pal['accent'])
                check('...the second badge, named', f.inner_text('.bf-counter') == '2 of 3: Red badge', f.inner_text('.bf-counter'))
                page.screenshot(path=str(OUT / 'seamless-forward-dark.png'))
                f.evaluate("document.querySelector('.bf-next').click()")
                check('...the arrows move it', wait_for(lambda: f.inner_text('.bf-counter') == '3 of 3: Gold badge', 5, page=page))
                f.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))")
                back = wait_for(lambda: (lambda s: s if abs(s - fan_h) <= 1 else None)(seam_h(page)), 10, page=page)
                check('Escape settles it back into the fan; the frame closes again', back and f.evaluate("document.querySelector('.bf-front').hidden"), str(seam_h(page)))
                # pausing off screen, and back
                page.evaluate("document.querySelector('.pane.front').scrollTo ? document.querySelector('.pane.front').scrollTo(0, 0) : 0; window.scrollTo(0, 0); for (const el of document.querySelectorAll('*')) if (el.scrollTop) el.scrollTop = 0;")
                gone = wait_for(lambda: tile_frame(page) is None, 10, page=page)
                check('scrolled away, it stops (after a few seconds); its place keeps its height', gone and seam_h(page) == fan_h, f'{seam_h(page)} vs {fan_h}')
                page.evaluate(f"document.querySelector('{SEAM}')?.scrollIntoView({{ block: 'center' }})")
                f = wait_for(lambda: tile_frame(page), 20, page=page)
                check('...back in view, it starts again', f and wait_for(lambda: f.evaluate("document.querySelectorAll('.bf-card').length === 3"), 10, page=page))
                check("Raku's own page stays where it was", page.url.startswith(RAKU))
                check('no errors on the page', not errs, str(errs))
            ctx.close()
        for scheme in ['dark', 'light']: section(f'seamless ({scheme})', lambda: sec_seamless(scheme))

        # ======== the fallbacks ========
        def sec_fallbacks():
            ctx = new_ctx('dark'); page = ctx.new_page(); errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            go(page, FALLBACKS)
            q_uri = f'at://{FLIP}/ing.dasl.masl/3n5quiet'
            quiet = f'{F} .wq-seam[data-tile="{q_uri}"]'
            wait_for(lambda: page.query_selector(quiet), 20, page=page)
            t0 = time.time()
            qh = f"(() => {{ const e = document.querySelector('{quiet}'); return e ? Math.round(e.getBoundingClientRect().height) : -1; }})()"
            h_early = page.evaluate(qh)
            hq = wait_for(lambda: (lambda v: v if v == 300 else None)(page.evaluate(qh)), 12, page=page)
            check("a patch that never says its height: the manifest's (300) after a few seconds", hq == 300 and h_early < 300 and time.time() - t0 > 2.5, f'{h_early} then {hq}')
            check('...and then it shows', page.evaluate(f"(() => {{ const e = document.querySelector('{quiet} .wq-seam-frame'); return e ? getComputedStyle(e).opacity : ''; }})()") == '1')
            broken_card = wait_for(lambda: page.query_selector(f'{F} .wq-view .tp-card [data-tile*="3n5broken"], {F} .tp-card[data-tile*="3n5broken"]'), 15, page=page)
            check("a patch whose page won't load: today's card back", broken_card and not page.query_selector(f'{F} .wq-seam[data-tile*="3n5broken"]'))
            framed = wait_for(lambda: page.query_selector(f'{F} .tp-card[data-tile*="3n5framed"]'), 15, page=page)
            check('an interactive (frame) view patch keeps the card with Play here', framed and page.query_selector(f'{F} .tp-card[data-tile*="3n5framed"] .tp-play') and not page.query_selector(f'{F} .wq-seam[data-tile*="3n5framed"]'))
            page.screenshot(path=str(OUT / 'seamless-fallbacks.png'), full_page=False)
            ctx.close()
        section('the fallbacks', sec_fallbacks)
        def sec_five():
            ctx = new_ctx('dark', height=1400); page = ctx.new_page()     # (tall enough for all five)
            go(page, FIVE)
            wait_for(lambda: len(tile_frames(page)) >= 4, 20, page=page); time.sleep(1.5)
            n_frames = len(tile_frames(page))
            n_cards = len(page.query_selector_all(f'{F} .tp-card[data-tile*="3n5quiet"]'))
            info = page.evaluate(f"[...document.querySelectorAll('{F} .wq-view')].map(e => e.className + ' @' + Math.round(e.getBoundingClientRect().top) + ' ' + e.textContent.slice(0, 40))")
            check('five on screen: four run, the fifth shows its card', n_frames == 4 and n_cards == 1, f'{n_frames} frames, {n_cards} cards; {info}')
            ctx.close()
        section('four at once', sec_five)

        # ======== the switch: "Start tiles in articles" off ========
        def sec_switch():
            ctx = new_ctx('dark'); page = ctx.new_page(); errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            go(page, POST)
            wait_for(lambda: page.query_selector(SEAM), 20, page=page)
            page.click('.account-btn')
            sw = wait_for(lambda: page.query_selector('[role="switch"][aria-label="Start tiles in articles"]'), 5, page=page)
            check('the account menu has "Start tiles in articles", on', sw and sw.get_attribute('aria-checked') == 'true')
            if sw: sw.click()
            page.keyboard.press('Escape')
            card = f'{F} .wq-view .tp-card'
            ok = wait_for(lambda: page.is_visible(f'{card} .tp-play') if page.query_selector(card) else None, 10, page=page)
            check('...turned off: the block becomes the card with Play here', ok and not page.query_selector(SEAM) and page.inner_text(f'{card} .card-title') == 'Badge Flipper')
            check('...remembered in this browser', page.evaluate("localStorage.getItem('raku-article-tiles')") == 'off')
            ctx.close()
        section('the switch in the account menu', sec_switch)
        def sec_switched_off(scheme):
            ctx = new_ctx(scheme, articles='off'); page = ctx.new_page(); errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            calls.clear()
            go(page, POST)
            card = f'{F} .wq-view .tp-card'
            ok = wait_for(lambda: page.is_visible(f'{card} .tp-play'), 20, page=page)
            page.evaluate(f"document.querySelector('{card}').scrollIntoView({{ block: 'center' }})"); time.sleep(1)
            if scheme == 'dark':
                check('switched off (a new visit): the card, and nothing runs before Play here', ok and not any(raw_cid(NAVY) in c for c in calls))
            page.click(f'{card} .tp-play')
            f = wait_for(lambda: flip_card_frame(page), 20, page=page)
            fan = wait_for(lambda: f.evaluate("document.querySelectorAll('.bf-card').length === 3"), 20, page=page) if f else None
            if scheme == 'dark':
                check('Play here starts the patch in its card (round 1), the fan from its own render.js', f and fan)
                check('...init without a theme: its own look in the card', f and f.evaluate("document.documentElement.dataset.host") is None)
                pics = wait_for(lambda: (lambda v: v if v[0] and v[1] else None)(f.evaluate("[...document.querySelectorAll('.bf-card img')].map(i => !!i.src && i.src.startsWith('blob:') && i.complete && i.naturalWidth > 0)")), 15, page=page)
                check('...the pictures, and not the mismatched one', pics and pics[0] and pics[1] and not pics[2], str(pics))
                check("...told Raku's look: dark", f.evaluate("document.documentElement.dataset.scheme") == 'dark')
                f.evaluate("document.querySelectorAll('.bf-card')[0].click()")
                check('...a click brings a badge forward', wait_for(lambda: f.inner_text('.bf-counter') == '1 of 3: Navy badge', 5, page=page))
                page.screenshot(path=str(OUT / 'card-forward-dark.png'))
                check('no errors on the page', not errs, str(errs))
            else:
                check('the light look tells the patch "light"', f and f.evaluate("document.documentElement.dataset.scheme") == 'light')
            ctx.close()
        for scheme in ['dark', 'light']: section(f'switched off ({scheme})', lambda: sec_switched_off(scheme))
        b.close()
finally:
    servers.terminate(); replica.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
