# Webquilt posts in Raku (claude/raku-webquilt-reader-plan.md, WQ1 to WQ11), in a browser, with the real records read
# on Dec 18 2026 (test/fixtures/webquilt) served by stand-in servers. Checked: the test post opened by its at:// address
# (the tab's title, the heading, the author, the date, "See it on its site", the photo downloaded and checked and its
# caption, the Web Tile block as a tile card (its banner, Play here, the new-tab arrow, the post's title and caption,
# a hidden tile, a pinned tile that changed), the Embed card and its link message; Play here putting the Station in a walled-off frame, Stop, and another
# site's Embed staying a card); the stored html and css never drawn (a marker in both)
# and the html blob never fetched; Chuck's welcome post opened by its sites.webquilting.net address (found by its path,
# the box then showing its at:// address; headings, bold, italic, links, the Photo wave card with its patch tile's icon); a reply (its quote, markup
# in its text drawn as text, "Open what it answers" opening the post) and a note (its tab title); a photo over 5 MB behind
# "Show photo", one that doesn't match its CID refused, a hidden patch tile's block, a hidden author, a content warning,
# an adult-labelled account's blurred photo, a Leaflet document read (Dec 21 2026), a document Raku can't read (its card), a post that isn't there; the light look and a
# phone. A patch with a view mode (claude/webquilt-view-patch-plan.md, VP4, VP5; "Start tiles in articles" off here, so
# not seamless: check_view_patch.py plays those): the tile's card with Play here and the
# new-tab arrow; pinned to a version that has changed, or without the manifest word, today's card; hidden, its block not
# shown. Tiles don't run here (screens only).
#
# Usage: python3 test/browser/check_webquilt.py <work folder>
#   (needs Playwright with Chromium, esbuild, and node_modules with @dasl/tile-loader and rooms-lab)
import base64, copy, hashlib, io, json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs, quote
from PIL import Image
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU_SRC = Path(__file__).resolve().parents[2]
FIX = RAKU_SRC / 'test' / 'fixtures' / 'webquilt'
RAKU = 'http://127.0.0.1:5180/'
PDS = 'https://pds.fakepds.net'
DOC = 'site.standard.document'
ME = 'did:plc:joer5rzmwgec3dkr4srfmq45'; ME_H = 'thunderbirdwine.bsky.social'
CHUCK = 'did:plc:nryyzbff6hqgwnlfjycj4vk3'; CHUCK_H = 'chuckdries.com'
WQ = 'did:plc:emc3juzrwh6xg2jqaezyostj'; WQ_H = 'webquilt.ing'
NOTER = 'did:plc:26t64jcemgf2ti6hazvw3etm'; NOTER_H = 'noter.fakepds.net'
REPLIER = 'did:plc:ajk6ys6fhs6xx3rgpk5t3vpf'; REPLIER_H = 'replier.fakepds.net'
HID = 'did:plc:hiddenaaaaaaaaaaaaaaaaaa'; HID_H = 'hidden.fakepds.net'
TBC = 'did:plc:6vxjigxrqizmbo56gojxico3'; TBC_H = 'thunderbird.cafe'
ADULT = 'did:plc:adultaaaaaaaaaaaaaaaaaaa'; ADULT_H = 'adult.fakepds.net'
FLIP = 'did:plc:ro563p5faldqu44apudq44k4'; FLIP_H = 'colorado.atprotocol.space'
HANDLES = {ME: ME_H, CHUCK: CHUCK_H, WQ: WQ_H, TBC: TBC_H, NOTER: NOTER_H, REPLIER: REPLIER_H, HID: HID_H, ADULT: ADULT_H, FLIP: FLIP_H}
MARK = 'MARKER-never-drawn-7f3a'
SALT = 'lexicographer.space hide list v1'

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
def jpeg(color, size=(1200, 900)):
    b = io.BytesIO(); Image.new('RGB', size, color).save(b, 'JPEG', quality=80); return b.getvalue()
def png(color, size=(64, 64)):
    b = io.BytesIO(); Image.new('RGB', size, color).save(b, 'PNG'); return b.getvalue()
fx = lambda n: json.loads((FIX / n).read_text(encoding='utf-8'))
blobs = {}
def blobref(did, data, mime='image/jpeg', size=None):
    c = raw_cid(data); blobs[(did, c)] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': mime, 'size': size or len(data)}

# ---- records ----
records = {}
def put(rec, value=None):
    _, _, rest = rec['uri'].partition('at://'); did, coll, rkey = rest.split('/')
    records[(did, coll, rkey)] = (rec['cid'], value if value is not None else rec['value'])
PHOTO = jpeg((150, 90, 60)); OTHER = jpeg((40, 90, 160))
mine = fx('quilt-post.json')
mine['value']['content']['css'] = f'.wq-block::after {{ content: "{MARK}" }}'
html_blob = blobref(ME, f'<p>{MARK}</p>'.encode(), 'text/html'); mine['value']['content']['html'] = html_blob
mine['value']['content']['blocks'][0]['attrs']['image'] = blobref(ME, PHOTO)
put(mine)
welcome = fx('welcome-post.json'); put(welcome)
note = fx('note.json'); note['value']['content']['blocks'][0]['attrs']['image'] = blobref(NOTER, jpeg((200, 170, 60), (800, 530))); put(note)
reply = fx('reply.json'); put(reply)
pubs = fx('publications.json'); put(pubs['mine']); put(pubs['chuck'])
patches = fx('patches.json')
for k in patches: put(patches[k])
# the Atmosphere Miner (a stand-in with a banner) and the Photo wave patch's icon
def tile_value(name, color):
    page = f'<!doctype html><h1>{name}</h1>'.encode()
    return {'$type': 'ing.dasl.masl', 'tile': {'name': name, 'description': 'News from Tile Gulch', 'screenshots': [{'src': '/banner.png'}],
            'resources': {'/': {'src': blobref(TBC, page, 'text/html'), 'content-type': 'text/html'}, '/banner.png': {'src': blobref(TBC, png(color, (1280, 720)), 'image/png'), 'content-type': 'image/png'}}}}
put({'uri': f'at://{TBC}/ing.dasl.masl/3n4frllhdpc3t', 'cid': 'bafyreiatmosphereminerlatest', 'value': tile_value('The Atmosphere Miner', (210, 190, 150))})
put({'uri': f'at://{TBC}/ing.dasl.masl/hiddentile', 'cid': 'bafyreihiddentileversion', 'value': tile_value('A hidden tile', (120, 120, 120))})
wave = copy.deepcopy(patches['photoWave']); wave['value']['tile']['icons'] = [{'src': '/icon.svg', 'sizes': 'any'}]
ICON_SVG = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#c8462c"/></svg>'
wave['value']['tile']['resources'] = {'/icon.svg': {'src': blobref(CHUCK, ICON_SVG, 'image/svg+xml')}}
put(wave)
put({'uri': f'at://{WQ}/ing.dasl.masl/3n4vuydmvxko5', 'cid': 'bafyreiembedoldversion', 'value': {'$type': 'ing.dasl.masl', 'tile': {'name': 'Embed', 'categories': ['webquilt-patch']}}})
def variant(rkey, edit, did=ME):
    r = copy.deepcopy(fx('quilt-post.json')); r['uri'] = f'at://{did}/{DOC}/{rkey}'; r['cid'] = 'bafyreivariant' + rkey.replace('-', '')
    r['value']['path'] = f'/{rkey}'; r['value']['title'] = f'Variant {rkey}'
    edit(r['value']); put(r); return r['uri']
def big(v): v['content']['blocks'][0]['attrs']['image'] = blobref(ME, OTHER, size=6 * 1024 * 1024)
def badcid(v):
    ref = blobref(ME, PHOTO); blobs[(ME, 'bafkreiwrongwrongwrongwrongwrongwrongwrongwrongwrongwrong')] = OTHER
    v['content']['blocks'][0]['attrs']['image'] = {**ref, 'ref': {'$link': 'bafkreiwrongwrongwrongwrongwrongwrongwrongwrongwrongwrong'}}
def hiddenpatch(v): v['content']['blocks'][2]['patch'] = {'uri': f'at://{WQ}/ing.dasl.masl/3n4vuydmvxko5', 'cid': 'bafyreiembedoldversion'}
def warned(v): v['content']['contentWarning'] = 'Quilting puns'
def leaflet(v): v['content'] = {'$type': 'pub.leaflet.content', 'pages': []}; v['title'] = 'A Leaflet post'
# (Dec 21 2026: Raku reads Leaflet posts now; one with no blocks says so. A document with neither blocks nor text gets the card.)
def nothing(v): v['content'] = {'$type': 'com.example.content'}; v.pop('textContent', None); v['title'] = 'Something else'
def otherembed(v): v['content']['blocks'][2]['attrs'] = {'url': 'https://example.com/demo', 'title': 'Someone else\'s demo', 'height': 420, 'caption': ''}
OTHERE = variant('other-embed', otherembed)
def hiddentile(v): v['content']['blocks'][4]['attrs']['uri'] = f'at://{TBC_H}/ing.dasl.masl/hiddentile'
def pinned(v): v['content']['blocks'][4]['attrs']['cid'] = 'bafyreiatmosphereminerolderversion'
HIDT = variant('hidden-tile', hiddentile); PINNED = variant('pinned', pinned)
BIG = variant('big-photo', big); BAD = variant('bad-cid', badcid); HIDP = variant('hidden-patch', hiddenpatch)
WARN = variant('warned', warned); LEAF = variant('leaflet', leaflet); NOTHING = variant('nothing', nothing)
def adult_photo(v): v['content']['blocks'][0]['attrs']['image'] = blobref(ADULT, PHOTO)
ADULTP = variant('adult', adult_photo, did=ADULT)
# a patch with a view mode (VP4, VP5): a stand-in of the badge flipper's record, its block in place of the Web Tile block
def flipper_value(surfaces):
    page = b'<!doctype html><h1>Badge flipper</h1>'
    return {'$type': 'ing.dasl.masl', 'tile': {'name': 'Badge Flipper', 'description': 'Badges you flip through.', 'categories': ['webquilt-patch'],
            'icons': [{'src': '/icon.svg', 'sizes': 'any', 'purpose': 'monochrome'}],
            'ing.webquilt.patch': {'tier': 'static', 'render': '/render.js', 'surfaces': surfaces, 'attributes': {'type': 'object', 'properties': {}}},
            'resources': {'/': {'src': blobref(FLIP, page, 'text/html'), 'content-type': 'text/html'}, '/icon.svg': {'src': blobref(FLIP, ICON_SVG, 'image/svg+xml')}}}}
put({'uri': f'at://{FLIP}/ing.dasl.masl/3n5flipperview', 'cid': 'bafyreiflipperviewversion', 'value': flipper_value(['view'])})
put({'uri': f'at://{FLIP}/ing.dasl.masl/3n5flipperhide', 'cid': 'bafyreiflipperhiddenversion', 'value': flipper_value(['view'])})
put({'uri': f'at://{FLIP}/ing.dasl.masl/3n5flippernone', 'cid': 'bafyreiflippernowordversion', 'value': flipper_value([])})
BADGE = png((12, 40, 102), (120, 120))
def flipper_block(rkey, cid):
    return {'align': 'wide', 'patch': {'uri': f'at://{FLIP}/ing.dasl.masl/{rkey}', 'cid': cid}, 'attrs': {'images': [{'image': blobref(FLIP, BADGE, 'image/png'), 'alt': 'a badge'}], 'layout': 'stack'}}
def flipper(rkey, cid):
    def edit(v): v['content']['blocks'][4] = flipper_block(rkey, cid)
    return edit
FLIPV = variant('flipper', flipper('3n5flipperview', 'bafyreiflipperviewversion'), did=FLIP)
FLIPOLD = variant('flipper-old', flipper('3n5flipperview', 'bafyreiflipperolderversion'), did=FLIP)
FLIPNONE = variant('flipper-none', flipper('3n5flippernone', 'bafyreiflippernowordversion'), did=FLIP)
FLIPHID = variant('flipper-hidden', flipper('3n5flipperhide', 'bafyreiflipperhiddenversion'), did=FLIP)
HIDDEN_POST = variant('hidden-author', lambda v: None, did=HID)
HIDE_LIST = json.dumps({'version': 1, 'salt': SALT, 'accounts': [hashlib.sha256(f'{SALT}\n{HID}'.encode()).hexdigest()],
                        'tiles': [hashlib.sha256(f'{SALT}\n{WQ}\n3n4vuydmvxko5'.encode()).hexdigest(), hashlib.sha256(f'{SALT}\n{TBC}\nhiddentile'.encode()).hexdigest(),
                                  hashlib.sha256(f'{SALT}\n{FLIP}\n3n5flipperhide'.encode()).hexdigest()]})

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
        def prof(d):
            labels = [{'src': d, 'uri': f'at://{d}/app.bsky.actor.profile/self', 'val': 'nudity', 'cts': '2026-01-01T00:00:00Z'}] if d == ADULT else []
            return {'did': d, 'handle': HANDLES.get(d, 'handle.invalid'), 'displayName': HANDLES.get(d, 'x').split('.')[0].title(), 'labels': labels,
                    'avatar': 'https://cdn.bsky.app/img/avatar/plain/x/av@jpeg'}
        if u.path.endswith('getProfiles'): return js({'profiles': [prof(d) for d in parse_qs(u.query).get('actors', [])]})
        if u.path.endswith('getProfile'): return js(prof(q.get('actor')))
        return js({})
    if u.hostname == 'thunderbird.cafe':
        return r.fulfill(status=200, headers={'content-type': 'text/html'}, body='<!doctype html><title>Station</title><h1>STATION-STANDIN</h1><script>document.title = "ran"; try { top.location = "https://example.com/" } catch (e) {}</script>')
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
POKE = {'page': None}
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
            # Screens only, with no loader: "Start tiles in articles" off, so view patches show their card (round 1).
            # The seamless ones (round 2) are played end to end in check_view_patch.py.
            c.add_init_script("try { localStorage.setItem('raku-article-tiles', 'off'); } catch {}")
            for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                         'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**', 'https://relay1.us-east.bsky.network/**', 'https://thunderbird.cafe/**']:
                c.route(host, route)
            return c
        ctx = new_ctx(); page = ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        def go(uri):
            # (the box can be given the tab's own address back when the page before finishes loading just after the
            # address is typed; type again until Enter takes the new one)
            before = page.input_value('.addr')
            for _ in range(4):
                page.fill('.addr', uri); page.press('.addr', 'Enter')
                if wait_for(lambda: page.input_value('.addr') != before, 2): return

        page.goto(RAKU + '#t=' + quote(mine['uri'], safe='') + '&a=0')

        # 1. the test post, by its at:// address
        ready = wait_for(lambda: page.is_visible(f'{F} .wq-post') and page.evaluate(f"!!document.querySelector('{F} .wq-photo img') && document.querySelector('{F} .wq-photo img').naturalWidth > 0"), 15)
        check('the test post opens in its own tab, drawn by Raku', ready)
        check("...the tab's title is the post's title", wait_for(lambda: page.title() == 'A quilt for a webquilt · Raku') and page.inner_text('.tab.on .tab-title, .tab[aria-selected=true] .tab-title') == 'A quilt for a webquilt', page.title())
        check('...its heading, "Webquilt post" above it', page.inner_text(f'{F} .wq-title') == 'A quilt for a webquilt' and page.inner_text(f'{F} .wq-kind') == 'Webquilt post')
        check('...the author: avatar, name and @handle, opening their tiles', page.inner_text(f'{F} .wq-byline .post-handle') == f'@{ME_H}' and page.is_visible(f'{F} .wq-byline .post-av img'))
        dt = page.get_attribute(f'{F} .wq-date', 'datetime'); dtext = page.inner_text(f'{F} .wq-date')
        check("...the date in the reader's own time zone, the time on hover", dt == '2026-12-19T00:44:13.316Z' and 'December' in dtext and '2026' in dtext and bool(page.get_attribute(f'{F} .wq-date', 'title')), dtext)
        check('...the photo: a blob: picture made here, its size and alt from the record', page.evaluate(f"(() => {{ const i = document.querySelector('{F} .wq-photo img'); return i.src.startsWith('blob:') && i.getAttribute('width') === '2400' && i.getAttribute('alt') === ''; }})()"))
        check('...its caption drawn as text under it', page.inner_text(f'{F} .wq-caption') == 'A swatch from a quilt at the Kalamazoo Institute of Arts')
        card = page.inner_text(f'{F} .wq-card')
        check('...the Embed patch as a card: the site, the title, Open', 'thunderbird.cafe' in card and 'Thunderbird Café Station' in card and page.is_visible(f'{F} .wq-card .wq-open'), card)
        check('...no frame in the post until Play here', page.evaluate(f"document.querySelectorAll('{F} .wq-post iframe, {F} .wq-post object, {F} .wq-post embed').length") == 0)
        check('...the empty paragraph left out', page.evaluate(f"[...document.querySelectorAll('{F} .wq-body .wq-p')].every(p => p.textContent.trim())"))
        check('the stored html and css never drawn (the marker is nowhere on the page or in its styles)',
              MARK not in page.content() and page.evaluate(f"!getComputedStyle(document.querySelector('{F} .wq-block'), '::after').content.includes('{MARK}')"))
        check("...and the post's html blob is never fetched", not any(html_blob['ref']['$link'] in c for c in calls))
        page.screenshot(path=str(OUT / 'wq-post-dark.png'), full_page=False)
        # the Web Tile block (WQ13): the tile as a tile post shows it
        tc = f'{F} .wq-tile .tp-card'
        check('the Web Tile block: the tile\'s card, its name and author', wait_for(lambda: page.is_visible(tc) and page.inner_text(f'{tc} .card-title') == 'The Atmosphere Miner'
              and 'thunderbird.cafe' in page.inner_text(f'{tc} .card-by'), 10), page.inner_text(f'{F} .wq-tile') if page.is_visible(f'{F} .wq-tile') else '')
        page.evaluate(f"document.querySelector('{tc}').scrollIntoView()")
        check('...its banner picture', wait_for(lambda: page.evaluate(f"(() => {{ const i = document.querySelector('{tc} .tp-slot img'); return !!i && i.src.startsWith('blob:') && i.naturalWidth > 0; }})()"), 10))
        check('...Play here, and the new-tab arrow', page.is_visible(f'{tc} .tp-play') and page.is_visible(f'{tc} .card-corner button'))
        check("...the post's title and caption for it under the card", page.inner_text(f'{F} .wq-tile-caption') == 'Atmosphere Miner Vol. I No. 1 · News from Tile Gulch')
        page.screenshot(path=str(OUT / 'wq-webtile-dark.png'), full_page=False)
        page.click(f'{tc} .card-main')
        check('...its name opens the tile in this tab', wait_for(lambda: page.input_value('.addr').endswith('/ing.dasl.masl/3n4frllhdpc3t'), 10), page.input_value('.addr'))
        go(mine['uri'])
        wait_for(lambda: page.is_visible(f'{F} .wq-post .wq-card'), 10)
        page.click(f'{F} .wq-card .wq-open:not(.wq-play)')
        check("Open on the Embed card shows the link message with the page's address", wait_for(lambda: page.is_visible('.link-msg')) and 'thunderbird.cafe/webtiles/station' in page.inner_text('.link-msg'), page.inner_text('.link-msg') if page.is_visible('.link-msg') else '')
        page.keyboard.press('Escape'); wait_for(lambda: not page.is_visible('.link-msg'), 3)
        if page.is_visible('.link-msg'): page.click('.link-msg button:has-text("Cancel")')
        # Play here (WQ12): a thunderbird.cafe page in a walled-off frame
        check('the Station card has "Play here"', page.is_visible(f'{F} .wq-card .wq-play'))
        page.click(f'{F} .wq-card .wq-play')
        fr = wait_for(lambda: page.query_selector(f'{F} .wq-frame'), 5)
        check('...Play here puts the page in a frame, at the post\'s height', fr and fr.get_attribute('src') == 'https://thunderbird.cafe/webtiles/station/' and fr.get_attribute('height') == '640'
              and round(fr.bounding_box()['height']) >= 638, fr.get_attribute('height') if fr else '')
        check('...walled off: scripts, its own site, new windows; nothing that moves Raku; no camera, microphone or full screen; no referrer',
              fr and fr.get_attribute('sandbox') == 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox'
              and "camera 'none'" in fr.get_attribute('allow') and "fullscreen 'none'" in fr.get_attribute('allow') and fr.get_attribute('referrerpolicy') == 'no-referrer')
        check('...the page loads in it (Raku\'s page policy lets thunderbird.cafe in)', wait_for(lambda: any(f.url == 'https://thunderbird.cafe/webtiles/station/' and 'STATION-STANDIN' in f.content() for f in page.frames), 10))
        check('...Raku\'s own page stays where it was', page.url.startswith(RAKU))
        page.screenshot(path=str(OUT / 'wq-play-dark.png'), full_page=False)
        page.click(f'{F} .wq-stop')
        check('...Stop puts the card back', wait_for(lambda: not page.query_selector(f'{F} .wq-frame') and page.is_visible(f'{F} .wq-card .wq-play'), 3))
        page.click(f'{F} .wq-onsite')
        check('"See it on its site" shows the link message with the post\'s own web address', wait_for(lambda: page.is_visible('.link-msg')) and 'sites.webquilting.net/@thunderbirdwine.bsky.social/a-quilt-for-a-webquilt' in page.inner_text('.link-msg'))
        page.keyboard.press('Escape'); wait_for(lambda: not page.is_visible('.link-msg'), 3)
        if page.is_visible('.link-msg'): page.click('.link-msg button:has-text("Cancel")')

        # 2. Chuck's welcome post, by its web address
        go('https://sites.webquilting.net/@chuckdries.com/welcome-to-webquilting')
        check("Chuck's welcome post opens from its sites.webquilting.net address", wait_for(lambda: page.is_visible(f'{F} .wq-post') and page.inner_text(f'{F} .wq-title') == 'Welcome to Webquilting!', 15))
        check('...found by its path, the address box then showing its at:// address', wait_for(lambda: page.input_value('.addr') == welcome['uri'], 5), page.input_value('.addr'))
        check('...headings (level 2 drawn as h3, under the post\'s h1)', page.evaluate(f"[...document.querySelectorAll('{F} .wq-body h3')].map(e => e.textContent).join('|')") == 'Content types|Secret sauce|Sites|So how do Patches work anyway?')
        check('...italic and bold as text styles', page.evaluate(f"document.querySelector('{F} .wq-body em').textContent") == 'lot' and page.evaluate(f"[...document.querySelectorAll('{F} .wq-body strong')].slice(0,3).map(e => e.textContent).join('|')") == 'Note|Post|site')
        check('...links as buttons, one per link (bold inside a link kept, the space between its pieces too)', page.evaluate(f"[...document.querySelectorAll('{F} .wq-body .post-link')].map(e => e.textContent).join('|')") == 'wq cli|Webtiles'
              and page.evaluate(f"document.querySelector('{F} .wq-body .post-link strong').textContent") == 'wq ')
        wave = page.inner_text(f'{F} .wq-card') if page.is_visible(f'{F} .wq-card') else ''
        check("...the Photo wave block: a card with the tile's name and \"See it on the post's site\"", 'Photo wave' in wave and "Raku can't draw this block yet." in wave and "See it on the post's site" in wave, wave)
        page.click(f'{F} .wq-body .post-link:has-text("Webtiles")')
        check('a link in the text opens through the link message', wait_for(lambda: page.is_visible('.link-msg')) and 'webtil.es' in page.inner_text('.link-msg'))
        page.keyboard.press('Escape'); wait_for(lambda: not page.is_visible('.link-msg'), 3)
        if page.is_visible('.link-msg'): page.click('.link-msg button:has-text("Cancel")')
        check("...the Photo wave card shows the patch tile's own icon", wait_for(lambda: page.evaluate(f"(() => {{ const i = document.querySelector('{F} .wq-patch-icon img'); return !!i && i.naturalWidth > 0; }})()"), 10))
        page.screenshot(path=str(OUT / 'wq-welcome-dark.png'), full_page=False)

        # 3. a reply and a note
        go(reply['uri'])
        check('a reply: "Webquilt reply", its tab "Reply by @handle"', wait_for(lambda: page.is_visible(f'{F} .wq-post') and page.inner_text(f'{F} .wq-kind') == 'Webquilt reply' and page.title() == f'Reply by @{REPLIER_H} · Raku', 10), page.title())
        check('...its quote as a quote', 'tested that in production' in page.inner_text(f'{F} .wq-body blockquote'))
        check('...markup in its text drawn as text, never as elements', '<h1>HELLO WORLD</h1>' in page.inner_text(f'{F} .wq-body') and page.evaluate(f"document.querySelectorAll('{F} .wq-body h1, {F} .wq-body h6').length") == 0)
        page.click(f'{F} .wq-reply-to button')
        check('..."Open what it answers" opens the welcome post here', wait_for(lambda: page.is_visible(f'{F} .wq-title') and page.inner_text(f'{F} .wq-title') == 'Welcome to Webquilting!', 10))
        go(note['uri'])
        check('a note: its tab "Note by @handle", its photo (the older Image patch)', wait_for(lambda: page.title() == f'Note by @{NOTER_H} · Raku' and page.evaluate(f"!!document.querySelector('{F} .wq-photo img')"), 10), page.title())

        go(OTHERE)
        check("a page from another site: the card with Open, no Play here", wait_for(lambda: page.is_visible(f'{F} .wq-card .wq-open'), 10) and not page.is_visible(f'{F} .wq-card .wq-play')
              and 'example.com' in page.inner_text(f'{F} .wq-card'))

        # 4. photos: large, wrong CID, blurred
        go(BIG)
        check('a photo over 5 MB waits behind "Show photo (6 MB)"', wait_for(lambda: page.is_visible(f'{F} .wq-show-photo'), 10) and '6' in page.inner_text(f'{F} .wq-show-photo') and not page.is_visible(f'{F} .wq-photo img'), page.inner_text(f'{F} .wq-show-photo') if page.is_visible(f'{F} .wq-show-photo') else '')
        page.click(f'{F} .wq-show-photo')
        check('...and shows when asked', wait_for(lambda: page.evaluate(f"!!document.querySelector('{F} .wq-photo img')"), 10))
        go(BAD)
        check("a photo whose bytes don't match its CID isn't shown", wait_for(lambda: "didn't match its address" in body_text(page), 10) and not page.is_visible(f'{F} .wq-photo img'))
        go(ADULTP)
        check("an account whose labels ask for blurring: the photo blurred, \"Show picture\"", wait_for(lambda: page.is_visible(f'{F} .wq-photo.blurred img') and page.is_visible(f'{F} .wq-photo .post-show'), 10))
        page.click(f'{F} .wq-photo .post-show')
        check('...unblurred when asked', wait_for(lambda: not page.is_visible(f'{F} .wq-photo.blurred'), 3))

        # 5. moderation, a content warning, other documents, missing posts
        go(HIDP)
        # (20 s: two runs in about fifteen once took longer than 10 s here, the post drawn and this block still loading)
        okh = wait_for(lambda: "This block isn't shown." in body_text(page), 20) and page.is_visible(f'{F} .wq-photo')
        check("a patch tile on the hide list: only its block says \"This block isn't shown.\"", okh, (page.input_value('.addr') + ' || ' + body_text(page)).replace('\n', ' | ')[:900])
        go(HIDT)
        check("a Web Tile naming a tile on the hide list: only its block isn't shown", wait_for(lambda: "This block isn't shown." in body_text(page), 10) and not page.is_visible(f'{F} .wq-tile .tp-card') and page.is_visible(f'{F} .wq-photo'))
        go(PINNED)
        check('a Web Tile pinned to a version that has changed: said, not played', wait_for(lambda: 'changed since the post was written' in body_text(page), 10) and not page.is_visible(f'{F} .wq-tile .tp-play'))
        # a patch with a view mode (VP4, VP5)
        go(FLIPV)
        fc = f'{F} .wq-view .tp-card'
        check('a patch with a view mode: the tile\'s card, its name and author', wait_for(lambda: page.is_visible(fc) and page.inner_text(f'{fc} .card-title') == 'Badge Flipper'
              and FLIP_H in page.inner_text(f'{fc} .card-by'), 10), page.inner_text(f'{F} .wq-body')[:400] if page.is_visible(f'{F} .wq-body') else '')
        page.evaluate(f"document.querySelector('{fc}').scrollIntoView()")
        check('...Play here and the new-tab arrow; not "Raku can\'t draw this block yet"', page.is_visible(f'{fc} .tp-play') and page.is_visible(f'{fc} .card-corner button')
              and "Raku can't draw this block yet." not in body_text(page))
        check('...nothing runs until Play here', page.evaluate(f"document.querySelectorAll('{F} .wq-view iframe').length") == 0)
        page.screenshot(path=str(OUT / 'wq-view-patch-dark.png'), full_page=False)
        go(FLIPOLD)
        check("a view patch pinned to a version that isn't the tile's now: today's card, no Play here", wait_for(lambda: "Raku can't draw this block yet." in body_text(page), 10)
              and not page.is_visible(f'{F} .wq-view') and 'Badge Flipper' in body_text(page))
        go(FLIPNONE)
        check("a patch without the view word in its manifest: today's card", wait_for(lambda: "Raku can't draw this block yet." in body_text(page), 10) and not page.is_visible(f'{F} .tp-play'))
        go(FLIPHID)
        check("a view patch on the hide list: only its block isn't shown", wait_for(lambda: "This block isn't shown." in body_text(page), 10) and not page.is_visible(f'{F} .wq-view') and page.is_visible(f'{F} .wq-photo'))
        go(HIDDEN_POST)
        check('a hidden author: the post is not shown', wait_for(lambda: "This post isn't shown in Raku." in body_text(page), 10) and not page.is_visible(f'{F} .wq-post') and page.title() == 'Not shown · Raku')
        go(WARN)
        check('a content warning veils the post', wait_for(lambda: page.is_visible(f'{F} .wq-warn'), 10) and 'Quilting puns' in page.inner_text(f'{F} .wq-warn') and not page.is_visible(f'{F} .wq-body'))
        page.click(f'{F} .wq-warn button')
        check('..."Show post" shows it', wait_for(lambda: page.is_visible(f'{F} .wq-body'), 3))
        go(LEAF)
        check('a Leaflet document: read by Raku now ("Leaflet post"); with no blocks, it says so', wait_for(lambda: page.is_visible(f'{F} .wq-std'), 10)
              and page.inner_text(f'{F} .wq-kind') == 'Leaflet post' and 'This post has nothing Raku can draw.' in page.inner_text(f'{F} .wq-std'))
        go(NOTHING)
        check("a document Raku can't read: its card, Open on its site", wait_for(lambda: page.is_visible(f'{F} .wq-other'), 10)
              and "Raku can't draw this post yet" in page.inner_text(f'{F} .wq-other') and 'Open on its site' in page.inner_text(f'{F} .wq-other .wq-open'))
        go(f'at://{ME}/{DOC}/3nothere')
        check('a post that isn\'t there: "No such post"', wait_for(lambda: page.title() == 'No such post · Raku', 10))
        go('https://sites.webquilting.net/@chuckdries.com/not-a-post')
        check('...nor a web address whose path matches nothing', wait_for(lambda: "Raku can find" in body_text(page), 10))
        check('no errors on the page', not errs, str(errs))
        ctx.close()

        # 6. the light look, a phone
        for name, kw in [('light', {'color_scheme': 'light'}), ('phone', {'viewport': {'width': 390, 'height': 844}, 'is_mobile': True, 'has_touch': True})]:
            c = new_ctx(**kw); pg = c.new_page()
            pg.goto(RAKU + '#t=' + quote(mine['uri'], safe='') + '&a=0')
            ok = wait_for(lambda: pg.evaluate(f"!!document.querySelector('{F} .wq-photo img') && document.querySelector('{F} .wq-photo img').naturalWidth > 0"), 15)
            pg.screenshot(path=str(OUT / f'wq-post-{name}.png'), full_page=False)
            wide = pg.evaluate(f"document.querySelector('{F} .wq-post').scrollWidth <= document.querySelector('{F}').clientWidth + 1")
            check(f'the {name} look: the post drawn, nothing wider than the pane', ok and wide)
            c.close()
        b.close()
finally:
    servers.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
