# The check mark in Raku's address box (claude/muxl-blog-notes.md, P1 and P2; claude/muxl-renderer-update-notes.md, U1 to
# U4), end to end through a replica of the tile loading server:
#  - the squirrel's MUXL video tile (its real files, C:\thunderbird-cafe\muxl-tile\tile\) shows the check mark once its four
#    player files have been fetched and hashed; a click opens Raku's panel ("Known player"), a click elsewhere or Escape
#    closes it; switching tabs keeps it with its tab;
#  - no check mark (and the tile still runs) when a player file's bytes on the server aren't the ones its record names,
#    when the tile carries an extra script, or when its page policy is looser; none on an ordinary tile;
#  - a video record played by Videos and a song played by Tracks: the check mark once the renderer is running, with the
#    "Player chosen by Raku" panel worded for each;
#  - the Otis video (562 blobs, its muxl pieces first): its poster is handed over before play (the 500-blob cap, fixed);
#  - on a phone: the check mark, the panel and "Open in" all inside the screen.
# Usage: python3 test/browser/check_known_player.py <work folder> <tiles-loading-server folder> <renderer-tiles folder>
#          <videos folder> <muxl-tile folder>
#   (<videos folder>: C:\thunderbird-cafe\video-tracks\videos, after npm run media for both videos (the Otis pieces
#   needn't all be there: the record takes their addresses from index.json); <muxl-tile folder>: C:\thunderbird-cafe\
#   muxl-tile (tile\ and published.json); needs Playwright with Chromium, esbuild, node_modules with @dasl/tile-loader and
#   rooms-lab, and port 80 free for the loader replica)
import base64, hashlib, json, os, re, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
RENDERER_TILES = Path(sys.argv[3]).resolve()
VIDEOS = Path(sys.argv[4]).resolve()
MUXL_TILE = Path(sys.argv[5]).resolve()
RAKU_SRC = Path(__file__).resolve().parents[2]
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
A = 'did:plc:6vxjigxrqizmbo56gojxico3'; A_HANDLE = 'thunderbird.cafe'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_HANDLE = 'pyxorium.com'
TILE = 'ing.dasl.masl'
VIDEO = 'cafe.thunderbird.video.track'
SONG = 'cafe.thunderbird.audio.track'

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
blobs = {}
def blob(data, ctype):
    c = raw_cid(data); blobs[c] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': ctype, 'size': len(data)}
def listed(cid, size, ctype):       # a blob the record lists whose bytes this check never serves
    return {'$type': 'blob', 'ref': {'$link': cid}, 'mimeType': ctype, 'size': size}
def res(data, ctype, **headers): return {'src': blob(data, ctype), 'content-type': ctype, **headers}
TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.mp4': 'video/mp4', '.m4s': 'video/mp4'}
records = {}

def renderer_tile(folder, rkey, cid, name, files):
    d = RENDERER_TILES / folder / 'tile'
    rs = {('/' if f == 'index.html' else f'/{f}'): res((d / f).read_bytes(), TYPES[Path(f).suffix]) for f in files}
    records[(A, TILE, rkey)] = (cid, {'$type': TILE, 'cid': f'bafyreimanifest{folder}', 'tile': {'name': name, 'description': f'{name}.', 'resources': rs,
        'icons': [{'src': '/icon.png'}], 'sizing': {'width': 960, 'height': 540}}, 'createdAt': '2026-11-28T12:00:00Z'})
VR_RKEY, VR_CID = '3n3cvideostest', 'bafyreivideosrenderertestpinaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
TR_RKEY, TR_CID = '3n3ctrackstest', 'bafyreitracksrenderertestpinaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
renderer_tile('video', VR_RKEY, VR_CID, 'Clips', ['index.html', 'video.css', 'video.js', 'view.js', 'cid.js', 'icon.png', 'banner.png'])
renderer_tile('track', TR_RKEY, TR_CID, 'Tracks', ['index.html', 'track.css', 'track.js', 'view.js', 'looks.js', 'aurora.js', 'icon.png', 'banner.png'])

# ---- the two videos, in the shape video-tracks' publish-video.mjs writes ----
def video_record(folder, have_bytes=True):
    d = VIDEOS / folder
    index = json.loads((d / 'media' / 'index.json').read_text())
    meta = json.loads((d / 'video.json').read_text())['record']
    def piece(p, ctype):
        f = d / p['path']
        return blob(f.read_bytes(), ctype) if have_bytes or f.exists() and p['path'].endswith('init.mp4') else listed(p['cid'], p['bytes'], ctype)
    return {'$type': VIDEO, **meta, 'durationMs': round(index['duration'] * 1000), 'width': 1280, 'height': 720, 'format': 'muxl',
        'muxl': {'index': blob((d / 'media' / 'index.json').read_bytes(), 'application/json'), 'header': piece(index['header'], 'video/mp4'),
                 'flat': {'cid': index['flat']['cid'], 'size': index['flat']['bytes']},
                 'tracks': [{'kind': t['kind'], 'codec': t['codec'], 'init': blob((d / t['init']['path']).read_bytes(), 'video/mp4'),
                             'segments': [piece(s, 'application/octet-stream') for s in t['segments']]} for t in index['tracks']]},
        'poster': blob((d / 'poster.jpg').read_bytes(), 'image/jpeg'), 'imageBlob': blob((d / 'card.jpg').read_bytes(), 'image/jpeg'), 'createdAt': '2026-11-28T20:00:00.000Z'}
concert = video_record('waxahatchee-fruits')
records[(P, VIDEO, 'concert')] = ('bafyreiconcertrecordaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', concert)
otis = video_record('otis-one-more-short-song', have_bytes=False)
# the account's server hands a record's fields back shortest name first (DAG-CBOR): muxl before poster and imageBlob
otis = dict(sorted(otis.items(), key=lambda kv: (len(kv[0]), kv[0])))
records[(P, VIDEO, 'otis')] = ('bafyreiotisrecordaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', otis)
def count_blobs(v):
    if isinstance(v, dict): return (1 if v.get('$type') == 'blob' else 0) + sum(count_blobs(x) for x in v.values())
    if isinstance(v, list): return sum(count_blobs(x) for x in v)
    return 0
OTIS_BLOBS = count_blobs(otis)

# ---- a song played by Tracks ----
records[(P, SONG, 'song')] = ('bafyreisongrecordaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', {'$type': SONG, 'title': 'Mossy Cow', 'artist': 'Yonder Mountain String Band',
    'audioBlob': blob(b'\x1aE\xdf\xa3' + b'stand-in song' * 40, 'video/webm'), 'fileType': 'webm', 'duration': 285, 'createdAt': '2026-11-20T12:00:00.000Z'})

# ---- the squirrel's tile, its real files, and three variants ----
pub = json.loads((MUXL_TILE / 'published.json').read_text())['tile']
SQ_POLICY = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; form-action 'none'; object-src 'none'; base-uri 'none'"
def squirrel_resources():
    rs = {}
    for path in pub['files']:
        f = MUXL_TILE / 'tile' / ('index.html' if path == '/' else path.lstrip('/'))
        ctype = 'audio/mp4' if path.startswith('/media/audio/') else TYPES[f.suffix]
        rs[path] = res(f.read_bytes(), ctype, **({'content-security-policy': SQ_POLICY} if path == '/' else {}))
        assert rs[path]['src']['ref']['$link'] == pub['files'][path], path
    return rs
def squirrel(rkey, cid, change=None):
    rs = squirrel_resources()
    if change: change(rs)
    records[(A, TILE, rkey)] = (cid, {'$type': TILE, 'tile': {'name': 'Squirrel in Wash Park: a MUXL video tile', 'resources': rs, 'icons': [{'src': '/icon.jpg'}],
        'screenshots': [{'src': '/screenshot.jpg'}], 'sizing': {'width': 960, 'height': 540}}, 'createdAt': '2026-11-27T06:13:00Z'})
squirrel('3n3aakxwtwswp', 'bafyreisquirreltestaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
squirrel('sqextra', 'bafyreisquirrelextraaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
         lambda rs: rs.__setitem__('/extra.js', res(b'console.log("an extra script")', 'text/javascript')))
squirrel('sqpolicy', 'bafyreisquirrelpolicyaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
         lambda rs: rs['/'].__setitem__('content-security-policy', "default-src *"))
PLAYER_JS = pub['files']['/player.js']
state = {'corrupt': None}
calls = []

# ---- a copy of Raku with the test pins, bundled ----
COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(RAKU_SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(RAKU_SRC / 'node_modules', COPY / 'node_modules')
cfg = (COPY / 'src' / 'config.js').read_text()
cfg = re.sub(r"'cafe\.thunderbird\.video\.track': (?:Object\.freeze\(\{[^}]*\}\)|CLIPS),", f"'{VIDEO}': Object.freeze({{ name: 'Clips', uri: 'at://{A}/{TILE}/{VR_RKEY}', cid: '{VR_CID}' }}),", cfg, count=1)
cfg = re.sub(r"'cafe\.thunderbird\.audio\.track': Object\.freeze\(\{[^}]*\}\),", f"'{SONG}': Object.freeze({{ name: 'Tracks', uri: 'at://{A}/{TILE}/{TR_RKEY}', cid: '{TR_CID}' }}),", cfg, count=1)
assert VR_CID in cfg and TR_CID in cfg, 'the RENDERERS entries were not found'
(COPY / 'src' / 'config.js').write_text(cfg)
site = W / 'site' / 'assets'; site.mkdir(parents=True, exist_ok=True)
esbuild = shutil.which('esbuild') or '/opt/npm-tools/node_modules/.bin/esbuild'
env = {**os.environ, 'NODE_PATH': f"{RAKU_SRC / 'node_modules'}:/opt/npm-tools/node_modules"}
subprocess.run([esbuild, str(COPY / 'src' / 'main.js'), '--bundle', '--format=esm', f'--outdir={site}', '--log-level=error',
                f'--alias:@atproto/oauth-client-browser={COPY / "test" / "browser" / "oauth-standin.js"}', "--define:__RAKU_BUILD__=\"test-1\""],
               check=True, env=env, cwd=str(COPY))
servers = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'servers.mjs'), str(W), str(COPY)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
replica = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'loader-replica.mjs'), str(LOADING_SERVER)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
time.sleep(1.5)

def route(r):
    url = r.request.url
    calls.append(url)
    u = urlparse(url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    if u.hostname == 'plc.directory':
        did = u.path.strip('/')
        handle = {A: A_HANDLE, P: P_HANDLE}.get(did)
        if not handle: return js({'message': 'not found'}, 404)
        return js({'id': did, 'alsoKnownAs': [f'at://{handle}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': PDS}]})
    if u.hostname == 'appmosphe.re' and u.path == '/api/tiles': return js({'page': 1, 'pages': 1, 'total': 0, 'tiles': []})
    if u.hostname == 'public.api.bsky.app':
        if u.path.endswith('resolveHandle'):
            did = {A_HANDLE: A, P_HANDLE: P}.get(q.get('handle'))
            return js({'did': did}) if did else js({'error': 'InvalidRequest'}, 400)
        if u.path.endswith('getProfile') or u.path.endswith('getProfiles'): return js({'did': q.get('actor') or q.get('actors'), 'labels': []})
        return js({})
    if u.hostname == 'lexicographer.space' and u.path == '/hidden-tiles.json':
        return r.fulfill(status=200, headers={**cors, 'content-type': 'application/json'}, body=json.dumps({'version': 1, 'salt': 'lexicographer.space hide list v1', 'accounts': [], 'tiles': []}))
    if u.hostname == 'pds.fakepds.net':
        if u.path.endswith('getRecord'):
            key = (q.get('repo'), q.get('collection'), q.get('rkey'))
            got = records.get(key)
            if not got: return js({'error': 'RecordNotFound'}, 400)
            return js({'uri': f"at://{key[0]}/{key[1]}/{key[2]}", 'cid': got[0], 'value': got[1]})
        if u.path.endswith('getBlob'):
            bb = blobs.get(q.get('cid'))
            if bb is None: return r.fulfill(status=404, headers=cors, body='')
            if q.get('cid') == state['corrupt']: bb = bb + b'\n'   # one byte more (a newline at the end): it still runs
            return r.fulfill(status=200, headers={**cors, 'content-type': 'application/octet-stream'}, body=bb)
        if u.path.endswith('listRecords'): return js({'records': []})
    if u.hostname == 'relay1.us-east.bsky.network': return js({'repos': []})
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
        try:
            if POKE['page']: POKE['page'].evaluate('1')
        except Exception: pass
        time.sleep(step)
    return None
def blob_calls(): return [parse_qs(urlparse(c).query).get('cid', [''])[0] for c in calls if 'getBlob' in c]

BADGE = '.addr-form .check-btn'
PANEL = '.addr-form .check-panel'
def badge_shown(page): return page.evaluate(f"(() => {{ const b = document.querySelector('{BADGE}'); return !!b && !b.hidden && b.getBoundingClientRect().width > 0; }})()")
def panel_text(page): return page.evaluate(f"(() => {{ const p = document.querySelector('{PANEL}'); return p && !p.hidden ? p.innerText : null; }})()")

try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1', '--autoplay-policy=no-user-gesture-required'])
        def new_page(viewport, phone=False):
            # phone: a real phone's layout (is_mobile), where something sticking out widens the page (Nov 28, the owner's phone)
            ctx = b.new_context(viewport=viewport, **({'is_mobile': True, 'has_touch': True, 'device_scale_factor': 3} if phone else {}))
            for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**', 'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**', 'https://relay1.us-east.bsky.network/**']:
                ctx.route(host, route)
            page = ctx.new_page()
            console = []
            page.on('console', lambda m: console.append((m.type, m.text, (m.location or {}).get('url', ''))) if m.type == 'error' else None)
            page.on('pageerror', lambda e: console.append(('pageerror', str(e), '')))
            POKE['page'] = page
            page.goto(RAKU + '?loader=' + LOADER)
            page.wait_for_selector('.addr')
            return ctx, page, console
        def front_frame(page):
            for f in page.frames:
                if re.match(r'http://[a-z]{20}\.tiles\.lex\.localhost/$', f.url) and f.parent_frame and f.parent_frame.parent_frame == page.main_frame:
                    try:
                        if f.parent_frame.frame_element().evaluate('e => e.classList.contains("tile-frame") && e.closest(".pane").classList.contains("front")'): return f
                    except Exception: pass
            return None
        def go(page, address):
            page.fill('.addr', address); page.press('.addr', 'Enter')
        def runs(page, sel, timeout=15):    # the tile's page is in and has drawn something of its own
            return wait_for(lambda: front_frame(page) and front_frame(page).evaluate(f"!!document.querySelector('{sel}')"), timeout)

        ctx, page, console = new_page({'width': 1280, 'height': 860})
        # 1. a player file whose bytes on the server aren't the ones its record names: the tile runs, no check mark
        state['corrupt'] = PLAYER_JS
        go(page, f'at://{A_HANDLE}/{TILE}/3n3aakxwtwswp')
        check('1. the squirrel, its player.js changed on the server by one byte: the tile still runs', runs(page, 'video'))
        check('...its player.js was fetched (the changed bytes)', wait_for(lambda: PLAYER_JS in blob_calls(), 10))
        time.sleep(3)
        check('...no check mark', not badge_shown(page))
        state['corrupt'] = None

        # 2. a fresh Raku (nothing kept): the squirrel as published shows the check mark
        page.reload(); page.wait_for_selector('.addr'); calls.clear()
        go(page, f'at://{A_HANDLE}/{TILE}/3n3aakxwtwswp')
        check('2. the squirrel as published: the tile runs', runs(page, 'video'))
        check('...the check mark at the left end of the address box, once its player files are in', wait_for(lambda: badge_shown(page), 10))
        geo = page.evaluate(f"""(() => {{ const b = document.querySelector('{BADGE}').getBoundingClientRect(), a = document.querySelector('.addr'), r = a.getBoundingClientRect();
            return {{ left: b.left - r.left, right: b.right - r.left, pad: parseFloat(getComputedStyle(a).paddingLeft), title: document.querySelector('{BADGE}').title,
                      label: document.querySelector('{BADGE}').getAttribute('aria-label'), expanded: document.querySelector('{BADGE}').getAttribute('aria-expanded'),
                      svg: !!document.querySelector('{BADGE} svg'), text: document.querySelector('{BADGE}').textContent.trim() }}; }})()""")
        check('...inside the box on the left, the address moved over to clear it', geo['left'] >= 0 and geo['left'] < 8 and geo['pad'] >= geo['right'], json.dumps(geo))
        check('...an icon only, titled "Known player", labelled for screen readers', geo['svg'] and geo['text'] == '' and geo['title'] == 'Known player' and geo['label'] == 'Known player: what this means' and geo['expanded'] == 'false', json.dumps(geo))
        check('...the panel closed until clicked', panel_text(page) is None)
        page.click(BADGE)
        time.sleep(1.6)                     # past the moments Raku hands a new tile the keys (300 and 1200 ms)
        t = panel_text(page) or ''
        check('a click opens Raku\'s panel: the player is recognized by the addresses on Raku\'s list', t.startswith('Known player') and
              "This video tile brings its own player. Raku recognizes it: its files match the addresses on Raku's list (the MUXL video player)" in t and 'runs boxed off' in t, t)
        check('...no "fingerprint", no "safe"', not re.search(r'fingerprint|safe|secure', t, re.I), t)
        check('...aria-expanded true', page.get_attribute(BADGE, 'aria-expanded') == 'true')
        page.screenshot(path=str(OUT / 'known-player-squirrel.png'), clip={'x': 0, 'y': 0, 'width': 1280, 'height': 330})
        page.mouse.click(640, 600)          # into the tile: the click never reaches Raku's page, its window loses the focus
        check('...a click into the tile closes it', wait_for(lambda: panel_text(page) is None, 3))
        page.click(BADGE); page.mouse.click(1200, 20)
        check('...a click on Raku\'s own bar closes it', wait_for(lambda: panel_text(page) is None, 3))
        page.click(BADGE); page.click(BADGE)
        check('...a second click on the check mark closes it', wait_for(lambda: panel_text(page) is None, 3))
        page.click(BADGE); page.keyboard.press('Escape')
        check('...Escape closes it, the check mark keeps the keys', wait_for(lambda: panel_text(page) is None, 3) and page.evaluate(f"document.activeElement === document.querySelector('{BADGE}')"))
        check('...the four player files were each fetched once and the tile asked for its media', all(blob_calls().count(pub['files'][p]) == 1 for p in ['/', '/player.js', '/cid.js', '/style.css']) and pub['files']['/media/index.json'] in blob_calls(),
              json.dumps({p: blob_calls().count(pub['files'][p]) for p in ['/', '/player.js', '/cid.js', '/style.css', '/media/index.json']}))

        # 2b. opened the moment it shows, before Raku hands the new tile the keys: the panel stays open
        page.click('button.newtab')
        go(page, f'at://{A_HANDLE}/{TILE}/3n3aakxwtwswp')
        wait_for(lambda: badge_shown(page), 10, 0.02)
        page.click(BADGE)
        time.sleep(2)
        check('2b. the panel opened as the tile loads stays open while Raku would hand the tile the keys', panel_text(page) is not None)
        page.keyboard.press('Escape')
        page.click('.tab.on .tab-x')
        wait_for(lambda: len(page.query_selector_all('.tab')) == 1, 3)

        # 3. variants: an extra script, a looser page policy: the tile runs, no check mark; an ordinary tile: none
        page.click('button.newtab')
        go(page, f'at://{A_HANDLE}/{TILE}/sqextra')
        check('3. the squirrel with an extra script in its record: the tile runs', runs(page, 'video'))
        time.sleep(3)
        check('...no check mark', not badge_shown(page))
        page.click('.tab:nth-child(1)')
        check('...back on the first tab: its check mark again', wait_for(lambda: badge_shown(page), 3))
        page.click('.tab:nth-child(2)')
        check('...and none on the second', wait_for(lambda: not badge_shown(page), 3))
        go(page, f'at://{A_HANDLE}/{TILE}/sqpolicy')
        check('the squirrel with a looser page policy (same bytes): the tile runs', runs(page, 'video'))
        time.sleep(3)
        check('...no check mark', not badge_shown(page))
        go(page, f'at://{A_HANDLE}/{TILE}/{VR_RKEY}')
        check('an ordinary tile (Videos opened as a tile): runs, no check mark', runs(page, 'h1') and (time.sleep(2) or not badge_shown(page)))

        # 4. a video record played by Videos: the check mark once Videos is running
        go(page, f'at://{P_HANDLE}/{VIDEO}/concert')
        check('4. a video: Videos plays it', runs(page, '.cell'))
        check('...the check mark', wait_for(lambda: badge_shown(page), 10))
        check('...titled "Player chosen by Raku"', page.get_attribute(BADGE, 'title') == 'Player chosen by Raku')
        check('..."Open in" still beside the address box', page.is_visible('.openin-btn'))
        page.click(BADGE)
        t = panel_text(page) or ''
        check('...the panel: played by Videos, chosen and pinned by Raku, every file checked; the record holds only the video',
              "This video is played by a renderer tile, Clips, that Raku has chosen and approved. Raku fetches a single version of Clips by its address, and checks every one of Clips' files. Raku also checks each piece of the video against its CID before handing it to Clips." in t
              and "The video's record holds only the video and its details." in t, t)
        page.screenshot(path=str(OUT / 'known-player-video.png'), clip={'x': 0, 'y': 0, 'width': 1280, 'height': 330})
        page.keyboard.press('Escape')
        check('...its Credits end with the Player row', wait_for(lambda: front_frame(page).evaluate("[...document.querySelectorAll('.sheet dt')].at(-1)?.textContent") == 'Player', 5))

        # 5. the Otis video: 562 blobs, its pieces listed before its poster; the poster handed over before play
        calls.clear()
        go(page, f'at://{P_HANDLE}/{VIDEO}/otis')
        check(f'5. the Otis record lists {OTIS_BLOBS} blobs, muxl first', OTIS_BLOBS == 562 and list(otis.keys()).index('muxl') < list(otis.keys()).index('poster'), f'{OTIS_BLOBS} {list(otis.keys())}')
        check('...Videos runs it: 278 seconds on the bar', runs(page, '.cell') and wait_for(lambda: front_frame(page).evaluate("document.querySelectorAll('.cell').length") == 278, 15))
        check('...its poster, before play (Raku hands it over)', wait_for(lambda: front_frame(page).evaluate("document.querySelector('.poster').naturalWidth") == 1280 or front_frame(page).evaluate("document.querySelector('.poster').naturalWidth") > 0, 10)
              and otis['poster']['ref']['$link'] in blob_calls(), str(front_frame(page).evaluate("document.querySelector('.poster').naturalWidth")))
        check('...no piece fetched before play', not any(c in blob_calls() for t in otis['muxl']['tracks'] for c in [s['ref']['$link'] for s in t['segments']]))
        check('...the check mark here too', wait_for(lambda: badge_shown(page), 5))
        page.screenshot(path=str(OUT / 'otis-poster-in-raku.png'))

        # 6. a song played by Tracks
        go(page, f'at://{P_HANDLE}/{SONG}/song')
        check('6. a song: Tracks runs', runs(page, 'body *', 15))
        check('...the check mark', wait_for(lambda: badge_shown(page), 10))
        page.click(BADGE)
        t = panel_text(page) or ''
        check('...the panel worded for a song: played by Tracks', "This song is played by a renderer tile, Tracks, that Raku has chosen and approved. Raku fetches a single version of Tracks by its address, and checks every one of Tracks' files. Raku also checks the song's audio file against its CID before handing it to Tracks." in t
              and "The song's record holds only the song and its details." in t, t)
        page.keyboard.press('Escape')

        # 7. back to a tile without one: the check mark goes (and a panel open on another tab doesn't follow)
        page.click(BADGE)
        go(page, f'at://{A_HANDLE}/{TILE}/sqextra')
        check('7. leaving for a tile Raku doesn\'t know: the check mark and its panel go', wait_for(lambda: not badge_shown(page) and panel_text(page) is None, 8))
        # (the stand-in servers' "no such record", and the loading server's known form-src typo, claude/web-tile-foundry-progress.md, 0g)
        errs = [e for e in console if 'RecordNotFound' not in e[1] and 'status of 400' not in e[1] and 'status of 404' not in e[1] and "directive 'form-src'" not in e[1]
                and 'directive: "default-src *"' not in e[1]]   # (the looser-policy variant's own video, blocked by its own policy)
        check('no errors on Raku\'s page', not errs, json.dumps(errs[:5]))
        ctx.close()

        # 8. phones (a real phone's layout): the check mark, its panel and "Open in" inside the screen, the page never wider
        PANEL_BOX = f"""(() => {{ const p = document.querySelector('{PANEL}').getBoundingClientRect(), a = document.querySelector('.addr-form').getBoundingClientRect(), d = document.documentElement;
            return {{ l: p.left, r: p.right, t: p.top, b: p.bottom, formBottom: a.bottom, vw: d.clientWidth, vh: d.clientHeight, scrollW: d.scrollWidth, sx: scrollX, iw: innerWidth }}; }})()"""
        def inside(x): return x and x['l'] >= 7.5 and x['r'] <= x['vw'] - 7.5 and x['b'] <= x['vh'] and x['scrollW'] <= x['vw'] and x['sx'] == 0 and abs(x['t'] - x['formBottom'] - 6) <= 1
        for (w, h) in [(390, 760), (320, 640)]:
            ctx, page, console = new_page({'width': w, 'height': h}, phone=True)
            go(page, f'at://{A_HANDLE}/{TILE}/3n3aakxwtwswp')
            check(f'8. a phone ({w} px): the squirrel\'s check mark', runs(page, 'video') and wait_for(lambda: badge_shown(page), 10))
            page.tap(BADGE)
            box = wait_for(lambda: panel_text(page) and page.evaluate(PANEL_BOX), 3)
            check(f'...({w} px) its panel under the address box, 8 px in from both sides, the page no wider than the screen', inside(box), json.dumps(box))
            page.screenshot(path=str(OUT / f'known-player-phone-{w}.png'))
            page.keyboard.press('Escape')
            go(page, f'at://{P_HANDLE}/{VIDEO}/concert')
            check(f'...({w} px) a video: the check mark', runs(page, '.cell') and wait_for(lambda: badge_shown(page), 10))
            g = page.evaluate(f"""(() => {{ const r = (s) => document.querySelector(s).getBoundingClientRect(); const b = r('{BADGE}'), a = r('.addr'), o = r('.openin-btn');
                return {{ b: [b.left, b.right, b.top, b.bottom], a: [a.left, a.right], o: [o.left, o.right, o.top, o.bottom], w: document.documentElement.clientWidth }}; }})()""")
            check(f'...({w} px) the check mark inside the address box, "Open in" beside it, both on the screen', g['a'][0] <= g['b'][0] and g['b'][1] <= g['a'][1] and g['o'][1] <= g['w'] and g['o'][0] >= 0 and (g['o'][0] >= g['a'][1] or g['o'][2] >= g['b'][3]), json.dumps(g))
            page.tap(BADGE)
            box = wait_for(lambda: panel_text(page) and page.evaluate(PANEL_BOX), 3)
            check(f'...({w} px) its panel inside the screen, the page no wider', inside(box), json.dumps(box))
            page.screenshot(path=str(OUT / f'known-player-phone-video-{w}.png'))
            page.tap('.pane.front iframe.tile-frame')
            check(f'...({w} px) a tap on the video closes it', wait_for(lambda: panel_text(page) is None, 3))
            ctx.close()
        # and on a computer: still under the address box, lined up with its left end
        ctx, page, console = new_page({'width': 1280, 'height': 860})
        go(page, f'at://{P_HANDLE}/{VIDEO}/concert')
        wait_for(lambda: badge_shown(page), 15)
        page.click(BADGE)
        box = wait_for(lambda: panel_text(page) and page.evaluate(PANEL_BOX), 3)
        left = page.evaluate("document.querySelector('.addr-form').getBoundingClientRect().left")
        check('9. a computer: the panel under the address box, at its left end, 400 px wide', box and abs(box['l'] - left) <= 1 and abs(box['r'] - box['l'] - 400) <= 1 and abs(box['t'] - box['formBottom'] - 6) <= 1, json.dumps(box))
        ctx.close()
        b.close()
finally:
    servers.kill(); replica.kill()
passed = sum(1 for _, ok in results if ok)
print(f'\n{passed} passed, {len(results) - passed} failed')
sys.exit(0 if passed == len(results) else 1)
