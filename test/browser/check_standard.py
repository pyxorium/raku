# Any standard.site post in Raku, and posts in search (claude/raku-webquilt-reader-plan.md, "Next: reading any
# standard.site post", Dec 21 2026), in a browser, with real records read on Dec 21 2026 (test/fixtures/standard)
# served by stand-in servers. Checked: a Leaflet post (pyxorium.com's Nightbird Gulch) by its at:// address, its web
# link (a known site) and its Standard Reader link: "Leaflet post", text with a link, pictures from the author's server
# checked against their CIDs, rules, bold month lines, the embedded Bluesky posts as Raku's post cards (one request for
# them all), "See it on its site"; the owner's Sequoia post by its blog link (found by its path, a trailing slash the
# same post), its tile addresses as links; the same post with a tile line (as the cleanup script will write it): the
# tile's card with Play here, a hidden tile's line not shown; someone else's Sequoia post (no shortcode, no character
# reference); a Leaflet link whose site's owner is learned from its /.well-known file, one Raku can't place, a WhiteWind
# link's card. Search: the Tiles / Posts switch (remembered), the counts, the empty side pointing across, pub search's
# posts as article rows (the publication left out), More, the platform filter and "Tagged webtiles", a row opening the
# post in the reader, a site learned from the results opening a pasted link; round 2: the date row (since, keyword
# mode, its note), Newest first, an @handle as an author chip, a quoted phrase; the search help card (Dec 26 2026: the
# "?" left of the magnifier, Escape, a click outside, the focus, its rows, its link); the light look and a phone. Tiles don't
# run here (screens only); "Start tiles in articles" is off here, so a view tile shows its card.
#
# Usage: python3 test/browser/check_standard.py <work folder>
#   (needs Playwright with Chromium, esbuild, and node_modules with @dasl/tile-loader and rooms-lab)
import base64, copy, hashlib, io, json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs, quote
from PIL import Image
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU_SRC = Path(__file__).resolve().parents[2]
FIX = RAKU_SRC / 'test' / 'fixtures' / 'standard'
RAKU = 'http://127.0.0.1:5180/'
PDS = 'https://pds.fakepds.net'
DOC = 'site.standard.document'
PYX = 'did:plc:rqbqpaaluty5v47jwciowpik'; PYX_H = 'pyxorium.com'
CAFE = 'did:plc:6vxjigxrqizmbo56gojxico3'; CAFE_H = 'thunderbird.cafe'
COUNTER = 'did:plc:fu65uxhacwbm75zdaop467wu'; COUNTER_H = 'pyxarium.com'
HEATH = 'did:plc:tg3tb5wukiml4xmxml6qm637'; HEATH_H = 'heaths.dev'
FRIEND = 'did:plc:7v5vzcz5xn4yh4j6ruw5iomc'; FRIEND_H = 'friend.fakepds.net'
CHRIS = 'did:plc:dp7v5b5kejmmzzpwmqyf5wj6'; CHRIS_H = 'chrispardy.fakepds.net'
PAPER = 'did:plc:tm5ljd4btjezsbctht47weye'; PAPER_H = 'paperpilot.dev'
WW = 'did:plc:kxdz5wll2okrittyexjvldyh'; WW_H = 'ww.fakepds.net'
HANDLES = {PYX: PYX_H, CAFE: CAFE_H, COUNTER: COUNTER_H, HEATH: HEATH_H, FRIEND: FRIEND_H, CHRIS: CHRIS_H, PAPER: PAPER_H, WW: WW_H}
SALT = 'lexicographer.space hide list v1'

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
def jpeg(color, size=(800, 600)):
    b = io.BytesIO(); Image.new('RGB', size, color).save(b, 'JPEG', quality=80); return b.getvalue()
def png(color, size=(64, 64)):
    b = io.BytesIO(); Image.new('RGB', size, color).save(b, 'PNG'); return b.getvalue()
fx = lambda n: json.loads((FIX / n).read_text(encoding='utf-8'))
blobs = {}
def blobref(did, data, mime='image/jpeg'):
    c = raw_cid(data); blobs[(did, c)] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': mime, 'size': len(data)}

# ---- records ----
records = {}
def put(rec):
    _, _, rest = rec['uri'].partition('at://'); did, coll, rkey = rest.split('/')
    records[(did, coll, rkey)] = (rec['cid'], rec['value'])
NB = fx('nightbird.json')
nb = copy.deepcopy(NB['document'])
# its two pictures: stand-ins of the same kind, with their own CIDs (the record's real CIDs name the real photos)
MAP = jpeg((110, 140, 90)); SIGN = jpeg((150, 110, 70), (900, 675))
pics = [b for pg in nb['value']['content']['pages'] for b in pg['blocks'] if b['block']['$type'] == 'pub.leaflet.blocks.image']
pics[0]['block']['image'] = blobref(PYX, MAP); pics[1]['block']['image'] = blobref(PYX, SIGN)
put(nb); put(NB['publication'])
BSKY = [b['block']['postRef']['uri'] for pg in nb['value']['content']['pages'] for b in pg['blocks'] if b['block']['$type'] == 'pub.leaflet.blocks.bskyPost']
saved = fx('saved-state.json'); put(saved)
other = fx('sequoia-other.json'); put(other)
TILE_LINE = f'at://{COUNTER}/ing.dasl.masl/3n54oxerjqc7m'
lined = copy.deepcopy(saved); lined['uri'] = f'at://{CAFE}/{DOC}/tilelinepost'; lined['cid'] = 'bafyreitilelinepost'
lined['value']['path'] = '/blog/tile-line'; lined['value']['title'] = 'A post with a tile line'
lined['value']['textContent'] = 'Before the tile.\n\n' + TILE_LINE + '\n\nat://' + CAFE + '/ing.dasl.masl/hiddentile\n\nAfter the tile.'
put(lined)
def tile_value(name, color, did):
    page = f'<!doctype html><h1>{name}</h1>'.encode()
    return {'$type': 'ing.dasl.masl', 'tile': {'name': name, 'description': 'A counter that keeps its count.', 'screenshots': [{'src': '/banner.png'}],
            'resources': {'/': {'src': blobref(did, page, 'text/html'), 'content-type': 'text/html'}, '/banner.png': {'src': blobref(did, png(color, (1280, 720)), 'image/png'), 'content-type': 'image/png'}}}}
put({'uri': f'at://{COUNTER}/ing.dasl.masl/3n54oxerjqc7m', 'cid': 'bafyreistatecounterversion', 'value': tile_value('State Counter', (220, 200, 160), COUNTER)})
put({'uri': f'at://{CAFE}/ing.dasl.masl/hiddentile', 'cid': 'bafyreihiddentileversion', 'value': tile_value('A hidden tile', (120, 120, 120), CAFE)})
# the Cavu Games post (found by a Leaflet link whose site names its owner) and pub search's first result
cavu = {'uri': f'at://{CHRIS}/{DOC}/3n3mpla3rrc2g', 'cid': 'bafyreicavugamestwo', 'value': {'$type': DOC, 'title': 'Cavu Games Part 2. The Engine', 'path': '/3n3mpla3rrc2g',
        'site': f'at://{CHRIS}/site.standard.publication/3pardy', 'publishedAt': '2026-12-01T16:54:46.737Z',
        'content': {'$type': 'pub.leaflet.content', 'pages': [{'$type': 'pub.leaflet.pages.linearDocument', 'blocks': [
            {'$type': 'pub.leaflet.pages.linearDocument#block', 'block': {'$type': 'pub.leaflet.blocks.header', 'level': 2, 'plaintext': "What's Next?"}},
            {'$type': 'pub.leaflet.pages.linearDocument#block', 'block': {'$type': 'pub.leaflet.blocks.text', 'plaintext': 'mu.social just added webtil.es to their feed.'}}]}]}}}
put(cavu)
gallery = {'uri': f'at://{CAFE}/{DOC}/3mwu6ozmlu324', 'cid': 'bafyreigallerypost', 'value': {'$type': DOC, 'title': 'A Live Gallery of Every Web Tile', 'path': '/blog/web-tiles-gallery',
           'site': f'at://{CAFE}/site.standard.publication/3mwhy6xsszo27', 'publishedAt': '2026-10-01T06:00:00.000Z', 'textContent': 'Every web tile, live.\n\nMore under /webtiles/.'}}
put(gallery)
paper = {'uri': f'at://{PAPER}/{DOC}/3mwzet2cc5a2d', 'cid': 'bafyreipaperpilot', 'value': {'$type': DOC, 'title': 'Webtiles', 'path': '/garden/webtiles',
         'site': f'at://{PAPER}/site.standard.publication/3garden', 'publishedAt': '2026-10-03T21:22:42.445Z', 'textContent': '[Webtiles](https://webtil.es/) are a concept of creating dynamic interfaces.'}}
put(paper)
put({'uri': f'at://{WW}/com.whtwnd.blog.entry/3n4nthhciuczy', 'cid': 'bafyreiwhitewind', 'value': {'$type': 'com.whtwnd.blog.entry', 'title': 'huzaifa ahmed', 'content': '# hi'}})
HIDE_LIST = json.dumps({'version': 1, 'salt': SALT, 'accounts': [], 'tiles': [hashlib.sha256(f'{SALT}\n{CAFE}\nhiddentile'.encode()).hexdigest()]})
PUBS = fx('pub-search.json')

def post_view(uri, i):
    did = uri.split('/')[2]
    return {'uri': uri, 'cid': f'bafyreipostview{i}', 'author': {'did': did, 'handle': HANDLES.get(did, 'handle.invalid'), 'displayName': 'Pyxorium' if did == PYX else 'A friend',
            'avatar': 'https://cdn.bsky.app/img/avatar/plain/x/av@jpeg', 'labels': []},
            'record': {'$type': 'app.bsky.feed.post', 'text': f'Hiking at Nightbird Gulch, post {i}', 'createdAt': '2026-04-12T18:00:00.000Z'},
            'indexedAt': '2026-04-12T18:00:01.000Z', 'labels': []}

# ---- Raku, bundled ----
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
time.sleep(1.5)

calls = []
APPMOS = {'webtiles': {'results': [{'uri': f'at://{COUNTER}/ing.dasl.masl/3n54oxerjqc7m'}]}}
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
        def prof(d): return {'did': d, 'handle': HANDLES.get(d, 'handle.invalid'), 'displayName': HANDLES.get(d, 'x').split('.')[0].title(), 'labels': [], 'avatar': 'https://cdn.bsky.app/img/avatar/plain/x/av@jpeg'}
        if u.path.endswith('getProfiles'): return js({'profiles': [prof(d) for d in parse_qs(u.query).get('actors', [])]})
        if u.path.endswith('getProfile'): return js(prof(q.get('actor')))
        if u.path.endswith('getPosts'):
            uris = parse_qs(u.query).get('uris', [])
            return js({'posts': [post_view(x, BSKY.index(x)) for x in uris if x in BSKY]})
        return js({})
    if u.hostname == 'api.pub-search.waow.tech':
        if q.get('author') == 'paperpilot.dev':
            return js({'results': [x for x in PUBS['webtiles']['results'] if x.get('did') == PAPER], 'total': None, 'hasMore': False, 'nextOffset': None})
        if q.get('q') == '"web tiles"': return js({'results': PUBS['webtiles']['results'][:2], 'total': None, 'hasMore': False, 'nextOffset': None})
        if q.get('tag') == 'webtiles': return js(PUBS['tag'])
        if q.get('q') in ('webtiles', 'tiles in posts'):
            if q.get('offset') == '5':
                return js({'results': [{**PUBS['webtiles']['results'][3], 'uri': f'at://{CHRIS}/{DOC}/3n2more', 'rkey': '3n2more', 'title': 'Cavu Games Part 1'}], 'total': None, 'hasMore': False, 'nextOffset': None})
            res = PUBS['webtiles']
            if q.get('platform') == 'leaflet': res = {**res, 'results': [x for x in res['results'] if x['platform'] == 'leaflet'], 'hasMore': False, 'nextOffset': None}
            return js(res)
        if q.get('q') == 'quilting': return js(PUBS['none'])
        return js(PUBS['none'])
    if u.hostname == 'appmosphe.re':
        return js(APPMOS.get(q.get('q'), {'results': []}))
    if u.hostname == 'chrispardy.leaflet.pub' and u.path == '/.well-known/site.standard.publication':
        return r.fulfill(status=200, headers={**cors, 'content-type': 'text/plain'}, body=f'at://{CHRIS}/site.standard.publication/3pardy')
    if u.hostname.endswith('.leaflet.pub'):
        return r.fulfill(status=404, headers=cors, body='')
    if u.hostname == 'cdn.bsky.app':
        return r.fulfill(status=200, headers={**cors, 'content-type': 'image/png'}, body=png((63, 184, 168)))
    if u.hostname == 'lexicographer.space' and u.path == '/hidden-tiles.json':
        return r.fulfill(status=200, headers={**cors, 'content-type': 'application/json'}, body=HIDE_LIST)
    if u.hostname == 'pds.fakepds.net':
        repo = q.get('repo') or q.get('did'); repo = by_handle.get(repo, repo)
        if u.path.endswith('getRecord'):
            got = records.get((repo, q.get('collection'), q.get('rkey')))
            if not got: return js({'error': 'RecordNotFound'}, 400)
            return js({'uri': f"at://{repo}/{q.get('collection')}/{q.get('rkey')}", 'cid': got[0], 'value': got[1]})
        if u.path.endswith('listRecords'):
            recs = [{'uri': f'at://{d}/{c}/{k}', 'cid': v[0], 'value': v[1]} for (d, c, k), v in records.items() if d == repo and c == q.get('collection')]
            return js({'records': recs})
        if u.path.endswith('getBlob'):
            bb = blobs.get((repo, q.get('cid')))
            if bb is None: return r.fulfill(status=404, headers=cors, body='')
            return r.fulfill(status=200, headers={**cors, 'content-type': 'application/octet-stream'}, body=bb)
    r.fulfill(status=404, headers=cors, body='')

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail and not cond else ''), flush=True)
def wait_for(fn, timeout=10.0, step=0.1):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v: return v
        except Exception: pass
        time.sleep(step)
    return None

F = '.pane.front'
def body_text(page): return page.inner_text(F) if page.is_visible(F) else ''
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        def new_ctx(**kw):
            c = b.new_context(**({'viewport': {'width': 1280, 'height': 900}, 'color_scheme': 'dark'} | kw))
            c.add_init_script("try { localStorage.setItem('raku-article-tiles', 'off'); } catch {}")
            for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                         'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**', 'https://relay1.us-east.bsky.network/**',
                         'https://api.pub-search.waow.tech/**', 'https://*.leaflet.pub/**', 'https://thunderbird.cafe/**']:
                c.route(host, route)
            return c
        ctx = new_ctx(); page = ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        def go(uri):
            before = page.input_value('.addr')
            for _ in range(4):
                page.fill('.addr', uri); page.press('.addr', 'Enter')
                if wait_for(lambda: page.input_value('.addr') != before, 2): return
        def close_msg():
            page.keyboard.press('Escape'); wait_for(lambda: not page.is_visible('.link-msg'), 3)
            if page.is_visible('.link-msg'): page.click('.link-msg button:has-text("Cancel")')

        # 1. a Leaflet post, by its at:// address
        page.goto(RAKU + '#t=' + quote(nb['uri'], safe='') + '&a=0')
        ok = wait_for(lambda: page.is_visible(f'{F} .wq-leaflet') and page.evaluate(f"document.querySelectorAll('{F} .wq-photo img').length === 2 && [...document.querySelectorAll('{F} .wq-photo img')].every(i => i.naturalWidth > 0)"), 15)
        check('a Leaflet post opens in its own tab, drawn by Raku from its blocks', ok)
        check('..."Leaflet post" over its title; the tab is its title', page.inner_text(f'{F} .wq-kind') == 'Leaflet post' and page.inner_text(f'{F} .wq-title') == 'Nightbird Gulch'
              and wait_for(lambda: page.title() == 'Nightbird Gulch · Raku', 5), page.title())
        check('...the author and the date in the reader\'s time zone', page.inner_text(f'{F} .wq-byline .post-handle') == f'@{PYX_H}' and '2025' in page.inner_text(f'{F} .wq-date'))
        check('...its text, a link facet as a button', page.evaluate(f"[...document.querySelectorAll('{F} .wq-body .post-link')].map(e => e.textContent).slice(0, 2).join('|')") == '607 Canyon Point Circle|Mount Galbraith Park')
        check('...its pictures: blob: pictures made here, checked against their CIDs, alt text from the post', page.evaluate(f"(() => {{ const i = [...document.querySelectorAll('{F} .wq-photo img')]; return i.every(x => x.src.startsWith('blob:')) && i[0].alt.startsWith('Topographical map') && i[0].getAttribute('width') === '777'; }})()"))
        check('...rules and the bold month lines', page.evaluate(f"document.querySelectorAll('{F} .wq-body hr').length") == 2
              and page.evaluate(f"[...document.querySelectorAll('{F} .wq-body strong')].map(e => e.textContent).join('|')") == 'April 2026|March 2026|July 2025')
        check('...the embedded Bluesky posts as Raku\'s post cards, in place', wait_for(lambda: page.evaluate(f"document.querySelectorAll('{F} .wq-bsky .post').length") == 4, 10)
              and 'post 0' in page.inner_text(f'{F} .wq-bsky .post') and f'@{FRIEND_H}' in page.inner_text(f'{F} .wq-body'), str(page.evaluate(f"document.querySelectorAll('{F} .wq-bsky .post').length")))
        gp = [c for c in calls if 'getPosts' in c]
        check('...read in one request for all of them', len(gp) == 1 and all(quote(x, safe='') in gp[0] or x in gp[0] for x in BSKY), str(len(gp)))
        page.screenshot(path=str(OUT / 'std-leaflet-dark.png'), full_page=False)
        page.click(f'{F} .wq-onsite')
        check('"See it on its site" shows the post\'s own web address', wait_for(lambda: page.is_visible('.link-msg')) and 'home.pyxorium.com/3m6ipf6po7k2v' in page.inner_text('.link-msg'))
        close_msg()
        page.click(f'{F} .wq-body .post-link:has-text("Mount Galbraith Park")')
        check('a link in a Leaflet post opens through the link message', wait_for(lambda: page.is_visible('.link-msg')) and 'jeffco.us' in page.inner_text('.link-msg'))
        close_msg()

        # 2. the same post by its web link and its Standard Reader link
        go('https://home.pyxorium.com/3m6ipf6po7k2v')
        check("its web link (a site Raku knows) opens it; the box then shows its at:// address", wait_for(lambda: page.input_value('.addr') == nb['uri'] and page.is_visible(f'{F} .wq-leaflet'), 15), page.input_value('.addr'))
        go(f'https://standard-reader.app/a/{PYX}/3m6ipf6po7k2v')
        check('its Standard Reader link opens it too', wait_for(lambda: page.input_value('.addr') == nb['uri'] and page.is_visible(f'{F} .wq-leaflet'), 15), page.input_value('.addr'))

        # 3. the owner's Sequoia post, by its blog link
        go('https://thunderbird.cafe/blog/tile-saved-state/')
        check('a blog link opens its post (found by its path; the trailing slash is the same post)', wait_for(lambda: page.input_value('.addr') == saved['uri'] and page.is_visible(f'{F} .wq-text'), 15), page.input_value('.addr'))
        check('..."Post" over its title; paragraphs and a list from its text', page.inner_text(f'{F} .wq-kind') == 'Post' and page.evaluate(f"document.querySelectorAll('{F} .wq-body > p.wq-p').length") == 4
              and page.evaluate(f"document.querySelectorAll('{F} .wq-body ul li').length") == 3)
        check('...its tile addresses as links (the full stop after one left out)', page.evaluate(f"[...document.querySelectorAll('{F} .wq-body .post-link')].map(e => e.title).join('|')")
              == f'at://pyxorium.com/ing.dasl.masl/3n4xmhhqp2cnx|at://{COUNTER}/ing.dasl.masl/3n54oxerjqc7m')
        page.click(f'{F} .wq-body li .post-link')
        check('...a tile address opens the tile in this tab', wait_for(lambda: page.input_value('.addr').endswith('/ing.dasl.masl/3n54oxerjqc7m'), 10), page.input_value('.addr'))

        # 4. a tile on a line of its own
        go(lined['uri'])
        tc = f'{F} .wq-tile-line .tp-card'
        check('a line that is only a tile address: the tile\'s card, its name and author', wait_for(lambda: page.is_visible(tc) and page.inner_text(f'{tc} .card-title') == 'State Counter', 10),
              body_text(page)[:300])
        check('...Play here and the new-tab arrow; no frame until asked', page.is_visible(f'{tc} .tp-play') and page.is_visible(f'{tc} .card-corner button')
              and page.evaluate(f"document.querySelectorAll('{F} .wq-body iframe').length") == 0)
        check('...a hidden tile\'s line: "This tile isn\'t shown."', wait_for(lambda: "This tile isn't shown." in body_text(page), 10))
        check('...nothing stray under the card (no "null")', 'null' not in page.inner_text(f'{F} .wq-tile-line'))
        check('...the words around them as paragraphs', page.evaluate(f"[...document.querySelectorAll('{F} .wq-body > p.wq-p')].map(p => p.textContent).join('|')") == 'Before the tile.|After the tile.')
        page.screenshot(path=str(OUT / 'std-tile-line-dark.png'), full_page=False)

        # 5. someone else's Sequoia post
        go(other['uri'])
        check("someone else's Sequoia post: plain text, no shortcode, no character reference, the escaped < shown", wait_for(lambda: page.is_visible(f'{F} .wq-text'), 10)
              and '{{<' not in body_text(page) and '&#x20;' not in body_text(page) and '<link rel="site.standard.document">' in body_text(page))

        # 6. links that need finding
        go('https://chrispardy.leaflet.pub/3n3mpla3rrc2g')
        check("a Leaflet link: the site's /.well-known file names its owner, then the post by its key", wait_for(lambda: page.input_value('.addr') == cavu['uri'] and page.inner_text(f'{F} .wq-title') == 'Cavu Games Part 2. The Engine', 15), page.input_value('.addr'))
        go('https://nobody.leaflet.pub/3n3mpla3rrc2g')
        check("a Leaflet link Raku can't place: says so, with Open it on its site", wait_for(lambda: "can't tell whose site this is yet" in body_text(page) and page.is_visible(f'{F} .tpp-note .linkish'), 15), body_text(page)[:200])
        go(f'https://whtwnd.com/{WW}/3n4nthhciuczy')
        check("a WhiteWind link: its card, \"Raku doesn't read WhiteWind posts yet\"", wait_for(lambda: page.is_visible(f'{F} .wq-other') and 'huzaifa ahmed' in page.inner_text(f'{F} .wq-other')
              and "doesn't read WhiteWind" in page.inner_text(f'{F} .wq-other'), 15))

        # 7. search: the Tiles / Posts switch
        go('webtiles')
        check('search shows the switch, Tiles first (nothing chosen yet)', wait_for(lambda: page.is_visible(f'{F} .dv-sides') and page.get_attribute(f'{F} .dv-side[data-side=tiles]', 'aria-selected') == 'true', 10))
        check('...both sides asked: the counts on the switch', wait_for(lambda: page.inner_text(f'{F} .dv-side[data-side=tiles] .dv-side-count') == '1' and page.inner_text(f'{F} .dv-side[data-side=posts] .dv-side-count') == '5+', 10),
              page.inner_text(f'{F} .dv-sides'))
        check('...the Tiles side as before (appmosphe.re\'s tile)', wait_for(lambda: 'State Counter' in page.inner_text(f'{F} .dv-side-pane[data-pane=tiles]'), 10) and not page.is_visible(f'{F} .ps-list'))
        page.click(f'{F} .dv-side[data-side=posts]')
        rows = f'{F} .ps-row'
        check('Posts: pub search\'s posts as article rows (the publication left out)', wait_for(lambda: page.evaluate(f"document.querySelectorAll('{rows}').length") == 5, 10)
              and page.inner_text(f'{rows} .ps-title') == 'A Live Gallery of Every Web Tile', str(page.evaluate(f"document.querySelectorAll('{rows}').length")))
        check('...each with its author, platform, date and snippet', 'thunderbird.cafe' in page.inner_text(f'{rows} .ps-meta') and 'Other' in page.inner_text(f'{rows} .ps-platform')
              and '2026' in page.inner_text(f'{rows} .ps-date') and 'first seen' in page.inner_text(f'{rows} .ps-snippet'))
        check('...a line naming pub search', 'Posts searched with pub search' in page.inner_text(f'{F} .dv-side-pane[data-pane=posts] .dv-foot'))
        sent = [c for c in calls if 'api.pub-search.waow.tech' in c][0]
        check('...only the words were sent, hybrid mode', parse_qs(urlparse(sent).query) == {'q': ['webtiles'], 'mode': ['hybrid'], 'format': ['v2'], 'limit': ['20']}, sent)
        page.screenshot(path=str(OUT / 'std-search-posts-dark.png'), full_page=False)
        page.evaluate(f"document.querySelector('{F} .ps-more').scrollIntoView()")
        if page.is_visible(f'{F} .ps-more') and not page.is_disabled(f'{F} .ps-more'):
            try: page.click(f'{F} .ps-more', timeout=1500)
            except Exception: pass
        check('...More (or scrolling to it) brings the next page', wait_for(lambda: page.evaluate(f"document.querySelectorAll('{rows}').length") == 6, 10) and not page.is_visible(f'{F} .ps-more'))
        page.click(f'{F} .dv-chip:has-text("Leaflet")')
        check('...the Leaflet filter: platform=leaflet sent, its posts only', wait_for(lambda: page.evaluate(f"document.querySelectorAll('{rows}').length") == 1, 10)
              and any('platform=leaflet' in c for c in calls) and page.inner_text(f'{rows} .ps-platform') == 'Leaflet')
        page.click(f'{F} .dv-chip:has-text("All")')
        page.click(f'{F} .dv-chip-tag')
        check('..."Tagged webtiles": keyword search by tag, its posts', wait_for(lambda: page.evaluate(f"document.querySelectorAll('{rows}').length") == 2, 10)
              and any('tag=webtiles' in c and 'mode=keyword' in c for c in calls) and 'A badge flipper' in page.inner_text(f'{F} .ps-list'))
        page.click(f'{F} .dv-chip-tag')
        wait_for(lambda: page.evaluate(f"document.querySelectorAll('{rows}').length") == 5, 10)
        # round 2: dates, newest first, an author, phrases
        check('the date row: Any time chosen', page.get_attribute(f'{F} .dv-chip-date:has-text("Any time")', 'aria-pressed') == 'true' and page.is_visible(f'{F} .dv-chip-date:has-text("Past week")'))
        n0 = len([c for c in calls if 'api.pub-search.waow.tech' in c])
        # (More can load the next page by itself when it comes into view: let that settle before reading the count)
        wait_for(lambda: False, 1.5)
        count0 = page.inner_text(f'{F} .dv-side[data-side=posts] .dv-side-count')
        page.click(f'{F} .dv-chip-date:has-text("Past week")')
        wait_for(lambda: len([c for c in calls if 'api.pub-search.waow.tech' in c]) > n0, 10)
        sent = parse_qs(urlparse([c for c in calls if 'api.pub-search.waow.tech' in c][-1]).query)
        check('...Past week sends a date a week back, in keyword mode', sent.get('mode') == ['keyword'] and len(sent.get('since', [''])[0]) == 10, str(sent))
        check('...and says it searches by the words themselves', wait_for(lambda: page.is_visible(f'{F} .dv-post-note') and 'Dates search by the words' in page.inner_text(f'{F} .dv-post-note'), 10))
        wait_for(lambda: False, 1.0)
        check('...a date filter leaves the count on the switch alone', page.inner_text(f'{F} .dv-side[data-side=posts] .dv-side-count') == count0, page.inner_text(f'{F} .dv-side[data-side=posts] .dv-side-count'))
        page.click(f'{F} .dv-chip-date:has-text("Any time")')
        wait_for(lambda: page.evaluate(f"document.querySelectorAll('{rows}').length") == 5 and not page.is_visible(f'{F} .dv-post-note'), 10)
        first = lambda: page.inner_text(f'{rows} .ps-title')
        check('Newest first: off, pub search\'s order', first() == 'A Live Gallery of Every Web Tile')
        page.click(f'{F} .dv-chip-newest')
        check('...on: the loaded posts newest first', wait_for(lambda: first() == 'huzaifa ahmed', 5) and page.get_attribute(f'{F} .dv-chip-newest', 'aria-pressed') == 'true', first())
        page.click(f'{F} .dv-chip-newest')
        check('...off again: back to the ranking', wait_for(lambda: first() == 'A Live Gallery of Every Web Tile', 5))
        go('@paperpilot.dev webtiles')
        check('an @handle in the words: the author chip, and only their posts', wait_for(lambda: page.is_visible(f'{F} .dv-chip-author') and page.inner_text(f'{F} .dv-chip-author').startswith('By @paperpilot.dev')
              and page.evaluate(f"document.querySelectorAll('{rows}').length") == 1, 10), body_text(page)[:200])
        sent = parse_qs(urlparse([c for c in calls if 'api.pub-search.waow.tech' in c][-1]).query)
        check('...sent as the author filter, the words without it', sent.get('author') == ['paperpilot.dev'] and sent.get('q') == ['webtiles'], str(sent))
        page.click(f'{F} .dv-chip-author')
        check('...taking the chip off searches the words alone', wait_for(lambda: not page.is_visible(f'{F} .dv-chip-author') and page.evaluate(f"document.querySelectorAll('{rows}').length") in (5, 6), 10))   # (6 when More loads by itself)
        go('"web tiles"')
        check('a quoted phrase: keyword mode, said under the filters', wait_for(lambda: page.is_visible(f'{F} .dv-post-note') and 'quoted phrase' in page.inner_text(f'{F} .dv-post-note'), 10)
              and parse_qs(urlparse([c for c in calls if 'api.pub-search.waow.tech' in c][-1]).query).get('mode') == ['keyword'])
        page.screenshot(path=str(OUT / 'std-search-round2-dark.png'), full_page=False)
        go('webtiles')
        wait_for(lambda: page.evaluate(f"document.querySelectorAll('{rows}').length") == 5, 10)
        page.reload()
        check('the side chosen is remembered (Posts after a reload)', wait_for(lambda: page.get_attribute(f'{F} .dv-side[data-side=posts]', 'aria-selected') == 'true' and page.evaluate(f"document.querySelectorAll('{rows}').length") == 5, 15))
        page.click(f'{rows} .ps-open')
        check('a post row opens the post in Raku\'s reader', wait_for(lambda: page.input_value('.addr') == gallery['uri'] and page.inner_text(f'{F} .wq-title') == 'A Live Gallery of Every Web Tile', 15), page.input_value('.addr'))
        go('https://paperpilot.dev/garden/webtiles')
        check('a site learned from the results: its pasted link opens the post', wait_for(lambda: page.input_value('.addr') == paper['uri'] and page.is_visible(f'{F} .wq-text'), 15), page.input_value('.addr'))

        # 7b. the search help card
        go('webtiles')
        wait_for(lambda: page.evaluate(f"document.querySelectorAll('{rows}').length") >= 5, 10)
        hb, hc = f'{F} .dv-help-btn', f'{F} .dv-help'
        focus_in = lambda sel: page.evaluate("s => !!document.activeElement && !!document.activeElement.closest(s)", sel)
        check('the search box says "Search tiles and standard.site posts"', page.get_attribute(f'{F} .dv-q', 'placeholder') == 'Search tiles and standard.site posts')
        bx, gx, qx = (page.eval_on_selector(s, 'e => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.width, r.height]; }') for s in (hb, f'{F} .dv-go', f'{F} .dv-q'))
        check('a round "?", named Search help, between the box and the magnifier', page.text_content(hb) == '?' and page.get_attribute(hb, 'aria-label') == 'Search help' and qx[1] <= bx[0] and bx[1] <= gx[0] and bx[2] == bx[3], str((qx, bx, gx)))
        check('...the card closed until asked', not page.is_visible(hc) and page.get_attribute(hb, 'aria-expanded') == 'false')
        n1 = len([c for c in calls if 'pub-search' in c])
        page.click(hb)
        check('...a click opens it, the focus inside', page.is_visible(hc) and page.get_attribute(hb, 'aria-expanded') == 'true' and focus_in('.dv-help'))
        check('...its title and six rows', page.text_content(f'{hc} h2') == 'Searching standard.site posts'
              and page.evaluate(f"[...document.querySelectorAll('{hc} dt')].map(e => e.textContent).join('|')") == 'tiles games|"web tiles"|"tiles" "leaflet"|@handle tiles|The date row|Tagged webtiles')
        check('...what isn\'t there yet, at the bottom', 'Not yet: AND, NOT' in page.text_content(hc))
        on_top = f"(() => {{ const r = document.querySelector('{hc}').getBoundingClientRect(); return [.1, .5, .9].every(k => document.elementFromPoint(r.left + r.width / 2, r.top + r.height * k)?.closest('.dv-help')); }})()"
        check('...over the results, nothing showing through', page.evaluate(on_top))
        page.screenshot(path=str(OUT / 'std-help-dark.png'))
        page.keyboard.press('Escape')
        check('...Escape closes it, the focus back on the "?"', not page.is_visible(hc) and focus_in('.dv-help-btn') and page.input_value(f'{F} .dv-q') == 'webtiles')
        page.click(hb); page.click(hb)
        check('...the "?" again closes it', not page.is_visible(hc) and focus_in('.dv-help-btn'))
        page.click(hb); page.keyboard.press('Shift+Tab'); page.keyboard.press('Shift+Tab'); page.keyboard.press('Shift+Tab')
        in_box = focus_in('.dv-q'); page.keyboard.press('Escape')
        check('...Escape from the search box closes it without emptying the box', in_box and not page.is_visible(hc) and page.input_value(f'{F} .dv-q') == 'webtiles', f'in the box: {in_box}')
        page.click(hb); page.mouse.click(4, page.viewport_size['height'] - 4)
        check('...a click outside closes it, the focus back on the "?"', not page.is_visible(hc) and focus_in('.dv-help-btn'))
        page.click(hb); page.click(f'{F} .dv-q')
        check('...a click in the search box closes it and stays in the box', not page.is_visible(hc) and focus_in('.dv-q'))
        page.click(hb); page.click(f'{hc} .linkish')
        check('...pub search opens through the link message', wait_for(lambda: page.is_visible('.link-msg'), 5) and 'pub-search.waow.tech' in page.inner_text('.link-msg'))
        page.keyboard.press('Escape')
        check('...Escape closes the link message first, the card still open', wait_for(lambda: not page.is_visible('.link-msg'), 3) and page.is_visible(hc))
        page.keyboard.press('Escape')
        check('...then the card', not page.is_visible(hc))
        page.click(f'{F} .dv-help-more')
        check('..."Search help" under the posts opens it too, in view', page.is_visible(hc) and focus_in('.dv-help')
              and wait_for(lambda: page.evaluate(f"(() => {{ const t = document.querySelector('{hc} h2').getBoundingClientRect(); return t.top >= 0 && t.bottom <= innerHeight; }})()"), 3))
        page.keyboard.press('Escape')
        check('...nothing more was asked of pub search', len([c for c in calls if 'pub-search' in c]) == n1)

        # 8. an empty side points across
        go('quilting')
        check('Posts with nothing found: "No posts for this…" and Tiles with nothing: no pointer (both empty)', wait_for(lambda: page.inner_text(f'{F} .dv-side[data-side=posts] .dv-side-count') == '0', 10)
              and not page.is_visible(f'{F} .dv-side-hint'))
        # (words appmosphe.re finds nothing for, and pub search finds posts for)
        page.evaluate("localStorage.setItem('raku-search-side', 'tiles')")
        go('tiles in posts')
        check("Tiles with nothing found: \"No tiles for this, but 5+ posts\"", wait_for(lambda: page.is_visible(f'{F} .dv-side-pane[data-pane=tiles] .dv-side-hint') and 'No tiles for this, but' in page.inner_text(f'{F} .dv-side-pane[data-pane=tiles] .dv-side-hint'), 10),
              body_text(page)[:300])
        page.click(f'{F} .dv-side-pane[data-pane=tiles] .dv-side-hint button')
        check('...tapping it switches to Posts', wait_for(lambda: page.get_attribute(f'{F} .dv-side[data-side=posts]', 'aria-selected') == 'true' and page.is_visible(f'{F} .ps-list'), 5))
        check('no errors on the page', not errs, str(errs))
        ctx.close()

        # 8b. a small phone: the whole placeholder; the card, taller than the screen, opens without scrolling the box away
        c = new_ctx(viewport={'width': 360, 'height': 640}, is_mobile=True, has_touch=True); pg = c.new_page()
        pg.goto(RAKU + '#t=' + quote('raku:search/webtiles', safe='') + '&a=0')
        wait_for(lambda: pg.is_visible(f'{F} .dv-help-btn'), 15)
        fits = pg.evaluate(f"(() => {{ const i = document.querySelector('{F} .dv-q'), s = getComputedStyle(i), x = document.createElement('canvas').getContext('2d'); x.font = getComputedStyle(i, '::placeholder').fontSize + ' ' + s.fontFamily; return [x.measureText(i.placeholder).width, i.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)]; }})()")
        check('a small phone (360 wide): the box\'s words fit', fits[0] <= fits[1], str(fits))
        inview = lambda: pg.evaluate(f"(() => {{ const r = document.querySelector('{F} .dv-help-btn').getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.dv-help-btn'); }})()")
        pg.tap(f'{F} .dv-help-btn')
        check('...the card opens under the box, the "?" still in view', pg.is_visible(f'{F} .dv-help') and inview())
        pg.screenshot(path=str(OUT / 'std-help-small-phone.png'))
        pg.tap(f'{F} .dv-help-btn')
        pg.evaluate("localStorage.setItem('raku-search-side', 'posts')"); pg.reload()
        wait_for(lambda: pg.evaluate(f"document.querySelectorAll('{F} .ps-row').length") >= 5, 15)
        pg.tap(f'{F} .dv-help-more')
        check('...opened from under the posts: the page comes up to the box', wait_for(lambda: pg.is_visible(f'{F} .dv-help') and inview(), 3))
        c.close()

        # 9. the light look, a phone
        for name, kw in [('light', {'color_scheme': 'light'}), ('phone', {'viewport': {'width': 390, 'height': 844}, 'is_mobile': True, 'has_touch': True})]:
            c = new_ctx(**kw); pg = c.new_page()
            pg.goto(RAKU + '#t=' + quote(nb['uri'], safe='') + '&a=0')
            ok = wait_for(lambda: pg.evaluate(f"document.querySelectorAll('{F} .wq-bsky .post').length === 4 && !!document.querySelector('{F} .wq-photo img')"), 15)
            pg.screenshot(path=str(OUT / f'std-leaflet-{name}.png'), full_page=False)
            wide = pg.evaluate(f"document.querySelector('{F} .wq-post').scrollWidth <= document.querySelector('{F}').clientWidth + 1")
            check(f'the {name} look: the Leaflet post drawn, nothing wider than the pane', ok and wide)
            pg.evaluate("localStorage.setItem('raku-search-side', 'posts')")
            pg.goto(RAKU + '#t=' + quote('raku:search/webtiles', safe='') + '&a=0')
            ok2 = wait_for(lambda: pg.evaluate(f"document.querySelectorAll('{F} .ps-row').length") == 5, 15)
            pg.screenshot(path=str(OUT / f'std-search-{name}.png'), full_page=False)
            wide2 = pg.evaluate(f"document.querySelector('{F} .dv-centre').scrollWidth <= document.querySelector('{F} .dv-centre').clientWidth + 1")
            check(f'the {name} look: search\'s Posts side, nothing wider than its column', ok2 and wide2)
            (pg.tap if name == 'phone' else pg.click)(f'{F} .dv-help-btn')
            wide3 = pg.evaluate(f"(() => {{ const c = document.querySelector('{F} .dv-help'), r = c.getBoundingClientRect(); return !c.hidden && c.scrollWidth <= c.clientWidth && r.left >= 0 && r.right <= innerWidth; }})()")
            pg.screenshot(path=str(OUT / f'std-help-{name}.png'), full_page=False)
            check(f'the {name} look: the search help card fits', wide3)
            (pg.touchscreen.tap(195, 110) if name == 'phone' else pg.mouse.click(4, 780))   # (bare page: above the box on a phone)
            check(f'the {name} look: a {"tap" if name == "phone" else "click"} outside closes it', wait_for(lambda: not pg.is_visible(f'{F} .dv-help'), 3))
            pg.fill(f'{F} .dv-q', ''); pg.screenshot(path=str(OUT / f'std-box-{name}.png'), full_page=False)
            c.close()
        b.close()
finally:
    servers.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
