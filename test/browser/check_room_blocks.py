# Building together in a Raku room, stage 3 (claude/blocks-multiplayer-plan.md, BT3 to BT10, BT22, BT26, BT27): three Raku
# pages in one room through rooms-lab's real room page and its real relay (room-servers.mjs), Thunderbird Blocks (version
# 9: building together, spread arrivals, private worlds' gate) opened for everyone and shared live, each copy answered by its own Raku through
# the room page's tileTalk (rooms-lab 0.14.0). Separate browser contexts stand for separate computers.
#   Sam:   Raku signed in as thunderbird.cafe (the room's host; Storybook Cove is his world, CC BY, with a gateway)
#   Robin: Raku signed in as thunderbirdwine.bsky.social (his Builder remembered in this browser: 4)
#   Ada:   Raku with a typed name
# Checked: each copy's welcome names its player as the room does, shortened (BT6: white thunderbird and thunderbirdwine,
# grey Ada) with the Builder remembered (BT12, BT22); builder-picked kept per browser; "Open a world…" under the card
# (BT27) opens one of your worlds in your own copy only; Build together starts there (the world's address in `start`);
# "Open a world…" greys while in a session; Sam's Save level in the session brings Raku's sheet over the room, saving
# again in place, and everyone hears "… saved Storybook Cove" in the game and sees "… saved Storybook Cove · Open in a
# tab" under the card, which opens the world in a new Raku tab (BT26); Robin's Save level is a credited copy (no note to
# the others); the owner's gateway walk: Raku reads the signpost from the world author's account and sends session-trip,
# everyone arrives in Robin's Hall, each copy's world fetched by its own Raku, with "You can build here, but only pyxorium
# can save this world." (all rights reserved, its owner not in the room); a gateway to a tile: "This gateway leads to
# another tile: it opens in a Raku tab." and the tab; Leave: "Open a world…" back; no errors.
#
# Usage: python3 test/browser/check_room_blocks.py <work folder> <tiles-loading-server folder> <Thunderbird Blocks tile folder>
#        <portal worlds folder> [--rooms-lab <rooms-lab folder>]
#   (the tile folder: Thunderbird Blocks version 9, e.g. C:\thunderbird-cafe\thunderbird-blocks\tiles\thunderbird;
#   the portal worlds: thunderbird-blocks' build\portal_worlds.py output; port 80 free)
import base64, hashlib, json, math, os, re, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs, unquote, quote
from playwright.sync_api import sync_playwright

def arg(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default
W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
TB = Path(sys.argv[3]).resolve()
PW_DIR = Path(sys.argv[4]).resolve()
RAKU_SRC = Path(__file__).resolve().parents[2]
LAB_DIR = Path(arg('--rooms-lab', str(RAKU_SRC / 'node_modules/rooms-lab'))).resolve()
RELAY = 'ws://127.0.0.1:8899/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
RAKU = f"http://127.0.0.1:5180/?loader={LOADER}&roomsRelay={quote(RELAY, safe='')}"
PDS = 'https://pds.fakepds.net'
T = 'did:plc:6vxjigxrqizmbo56gojxico3'; T_H = 'thunderbird.cafe'
C = 'did:plc:joer5rzmwgec3dkr4srfmq45'; C_H = 'thunderbirdwine.bsky.social'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_H = 'pyxorium.com'
HANDLES = {T: T_H, C: C_H, P: P_H}
TILE = 'ing.dasl.masl'; WORLD = 'cafe.thunderbird.blocks.world'; SIGNPOST = 'cafe.thunderbird.way.signpost'
TB_RKEY = '3n3zem5m6qktq'; TB_CID = 'bafyreithunderbirdblockstest'
TB_URI = f'at://{T}/{TILE}/{TB_RKEY}'
LIC = 'place.stream.metadata.contentRights#'
EXPECTED = json.loads((PW_DIR / 'expected.json').read_text())
GRANT = ('repo?collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.sevenup.match'
         '&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.tile.comment&collection=cafe.thunderbird.tile.vote'
         '&collection=cafe.thunderbird.cosmicjunkyard.run&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.contagion.game'
         '&collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=*'
         ' blob:application/gzip blob:image/jpeg atproto')

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
blobs = {}
def blob(did, data, ctype='application/octet-stream'):
    c = raw_cid(data); blobs[(did, c)] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': ctype, 'size': len(data)}
tb_man = json.loads((TB / 'manifest.json').read_text())
for path, r in tb_man['resources'].items():
    r['src'] = blob(T, (TB / ('index.html' if path == '/' else path.lstrip('/'))).read_bytes())
records = {(T, TILE, TB_RKEY): (TB_CID, {'$type': TILE, 'tile': tb_man})}
# a small tile a gateway can lead to
records[(T, TILE, 'notatile22')] = ('bafyreinotatilenotatile', {'$type': TILE, 'tile': {'name': 'Somewhere else', 'resources': {
    '/': {'src': blob(T, b'<!doctype html><meta charset=utf-8><h1>Somewhere else</h1>', 'text/html'), 'content-type': 'text/html'}}}})
G = lambda name, i: EXPECTED[name]['gateways'][i]
def world(did, rkey, title, src, licence, gateways, last):
    data = (PW_DIR / f'{src}.cw').read_bytes()
    v = {'$type': WORLD, 'title': title, 'world': blob(did, data, 'application/gzip'), 'size': {'x': 64, 'y': 32, 'z': 64},
         'contentRights': {'license': LIC + licence}, 'createdAt': '2026-12-08T09:00:00.000Z',
         'tile': {'uri': TB_URI, 'cid': TB_CID}, 'gateways': gateways, 'lastGateway': last}
    records[(did, WORLD, rkey)] = ('bafyrei' + rkey.replace('3', 'w') + 'aaaaaaaaaaaaaaaaaaaa', v)
    return f'at://{did}/{WORLD}/{rkey}'
COVE = world(T, '3n4storycove2', 'Storybook Cove', 'one-door', 'cc-by_4__0', [{'id': 'gate-1', 'box': G('one-door', 0)['box'], 'axis': G('one-door', 0)['axis']}], 1)
HALL = world(P, '3n4robinhall2', 'Hall of Doors', 'two-gates', 'all-rights-reserved',
             [{'id': 'gate-2', 'box': G('two-gates', 0)['box'], 'axis': 'we'}, {'id': 'gate-5', 'box': G('two-gates', 1)['box'], 'axis': 'ns'}], 5)
def signpost(did, key, to): records[(did, SIGNPOST, key)] = ('bafyreisign' + key.replace('.', '').replace('-', '')[:10] + 'aaaaaaaaaaaa', {'$type': SIGNPOST, 'to': to, 'updatedAt': '2026-12-08T09:00:00.000Z'})
signpost(T, '3n4storycove2.gate-1', [{'world': HALL, 'entrance': 'gate-2'}])          # the cove's door → the hall's front door
signpost(P, '3n4robinhall2.gate-5', [{'tile': f'at://{T}/{TILE}/notatile22'}])         # the hall's other gateway → a tile

# ---- the stand-in network ----
stored = {}; uploads = []; puts = []; passes = []
def sniff(b):
    if b[:2] == b'\x1f\x8b': return 'application/gzip'
    if b[:3] == b'\xff\xd8\xff': return 'image/jpeg'
    return None
def rpc_allowed(scope, lxm, aud):
    for part in scope.split(' '):
        if part.startswith('rpc?'):
            q2 = parse_qs(part[4:])
            if lxm in q2.get('lxm', []) and (q2.get('aud', [''])[0] in ('*', aud)): return True
    return False
def b64(obj): return base64.urlsafe_b64encode(json.dumps(obj).encode()).decode().rstrip('=')
def route(r):
    u = urlparse(r.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    if u.hostname == 'plc.directory':
        did = unquote(u.path.strip('/'))
        if did not in HANDLES: return js({'message': 'not found'}, 404)
        return js({'id': did, 'alsoKnownAs': [f'at://{HANDLES[did]}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': PDS}]})
    if u.hostname == 'public.api.bsky.app':
        if u.path.endswith('resolveHandle'):
            did = {h: d for d, h in HANDLES.items()}.get(q.get('handle'))
            return js({'did': did}) if did else js({'error': 'InvalidRequest'}, 400)
        if u.path.endswith('getProfile'): return js({'did': q.get('actor'), 'handle': HANDLES.get(q.get('actor'), T_H), 'labels': []})
        if u.path.endswith('getProfiles'): return js({'profiles': []})
        return js({})
    if u.hostname == 'typeahead.waow.tech': return js({'actors': []})
    if u.hostname == 'lexicographer.space': return js({'version': 1, 'salt': 'lexicographer.space hide list v1', 'accounts': [], 'tiles': []})
    if u.hostname == 'pds.fakepds.net':
        did = q.get('standin_did'); scope = q.get('standin_scope', '')
        if u.path.endswith('getServiceAuth'):
            aud, lxm = q.get('aud'), q.get('lxm')
            if not rpc_allowed(scope, lxm, aud): return js({'error': 'ScopeMissingError'}, 403)
            passes.append((did, aud, lxm))
            tok = f"{b64({'typ': 'JWT', 'alg': 'none'})}.{b64({'iss': did, 'aud': aud, 'lxm': lxm, 'exp': int(q.get('exp')), 'jti': os.urandom(8).hex()})}.standin"
            return js({'token': tok})
        if u.path.endswith('uploadBlob'):
            data = r.request.post_data_buffer or b''
            mime = sniff(data) or 'application/octet-stream'
            uploads.append({'did': did, 'mime': mime}); c = raw_cid(data); stored[(did, c)] = (mime, data)
            return js({'blob': {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': mime, 'size': len(data)}})
        if u.path.endswith('putRecord'):
            body = json.loads(r.request.post_data or '{}')
            puts.append({'did': did, 'body': body})
            return js({'uri': f"at://{body['repo']}/{body['collection']}/{body['rkey']}", 'cid': 'bafyreiwritten' + body['rkey'][-6:].replace('1', 'a')})
        if u.path.endswith('getLatestCommit'): return js({'cid': 'bafyreicommit', 'rev': '3n2juc3idnk2c'})
        if u.path.endswith('getRecord'):
            key = (q.get('repo'), q.get('collection'), q.get('rkey'))
            if key[0] in HANDLES.values(): key = ({v: k for k, v in HANDLES.items()}[key[0]], key[1], key[2])
            got = records.get(key)
            if not got: return js({'error': 'RecordNotFound'}, 400)
            return js({'uri': f"at://{key[0]}/{key[1]}/{key[2]}", 'cid': got[0], 'value': got[1]})
        if u.path.endswith('getBlob'):
            bb = blobs.get((q.get('did'), q.get('cid')))
            if bb is None: return r.fulfill(status=404, headers=cors, body='')
            return r.fulfill(status=200, headers={**cors, 'content-type': 'application/octet-stream'}, body=bb)
        if u.path.endswith('listRecords'):
            repo = q.get('repo'); coll = q.get('collection')
            out = [{'uri': f'at://{d}/{c}/{k}', 'cid': v[0], 'value': v[1]} for (d, c, k), v in records.items() if d == repo and c == coll]
            return js({'records': out})
    r.fulfill(status=404, headers=cors, body='')

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail and not cond else ''), flush=True)
PAGES = []
def wait_for(fn, timeout=15.0, step=0.2):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v: return v
        except Exception: pass
        for pg in PAGES:
            try: pg.evaluate('1')
            except Exception: pass
        time.sleep(step)
    return None

# ---- build and servers ----
COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(RAKU_SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(RAKU_SRC / 'node_modules', COPY / 'node_modules')
site = W / 'site' / 'assets'; site.mkdir(parents=True, exist_ok=True)
esbuild = '/opt/npm-tools/node_modules/.bin/esbuild' if os.path.exists('/opt/npm-tools/node_modules/.bin/esbuild') else str(RAKU_SRC / 'node_modules/.bin/esbuild')
env = {**os.environ, 'NODE_PATH': f"{RAKU_SRC / 'node_modules'}:/opt/npm-tools/node_modules"}
subprocess.run([esbuild, str(COPY / 'src/main.js'), '--bundle', '--format=esm', f'--outdir={site}', '--log-level=error',
                f'--alias:@atproto/oauth-client-browser={COPY / "test/browser/oauth-standin.js"}', '--define:__RAKU_BUILD__="test-1"'], check=True, env=env, cwd=str(COPY))
procs = [subprocess.Popen(['node', str(COPY / 'test/browser/servers.mjs'), str(W), str(COPY)], stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT, env=env),
         subprocess.Popen(['node', str(COPY / 'test/browser/loader-replica.mjs'), str(LOADING_SERVER), '80'], stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT, env=env),
         subprocess.Popen(['node', str(COPY / 'test/browser/room-servers.mjs'), str(LAB_DIR), '5190', '8899'], stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT, env=env)]
time.sleep(2)

FRONT = '.pane.front'
CARD = f'{FRONT} .rl-tile[data-uri="{TB_URI}"]'
def seed(did, builder=None):
    acc = [{'did': did, 'handle': HANDLES[did]}] if did else []
    s = "try { if (!sessionStorage.getItem('seeded')) {"
    if did:
        s += (f" localStorage.setItem('raku-accounts', {json.dumps(json.dumps(acc))}); localStorage.setItem('raku-account', {json.dumps(json.dumps(did))});"
              f" localStorage.setItem('standin-sessions', {json.dumps(json.dumps({did: {'scope': GRANT}}))});")
    if builder: s += f" localStorage.setItem('raku-blocks-builder', '{builder}');"
    return s + " sessionStorage.setItem('seeded', '1'); } } catch {}"

try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required',
                                     '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        def computer(name, script):
            ctx = b.new_context(viewport={'width': 1280, 'height': 900}, permissions=['microphone'])
            for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                         'https://cdn.bsky.app/**', 'https://typeahead.waow.tech/**', 'https://appmosphe.re/**']:
                ctx.route(host, route)
            ctx.add_init_script(script)
            pg = ctx.new_page(); pg._name = name; pg._errors = []
            pg.on('pageerror', lambda e, pg=pg: pg._errors.append(pg._name + ': ' + str(e) + ' ' + str(getattr(e, 'stack', ''))[:600]))
            PAGES.append(pg)
            return pg
        sam = computer('Sam', seed(T)); rob = computer('Robin', seed(C, 4)); ada = computer('Ada', seed(None))

        def tf(pg):
            """The Blocks tile's own frame in the room's card (inside the loader's frame)."""
            for f in pg.frames:
                if f.url.endswith('.tiles.lex.localhost/') and f.parent_frame and '.tiles.lex.localhost' in f.parent_frame.url:
                    try:
                        if f.parent_frame.frame_element().evaluate(f'e => !!e.closest(".rl-tile[data-uri=\\"{TB_URI}\\"]")'): return f
                    except Exception: pass
            return None
        def st(pg): return tf(pg).evaluate('__blocksTogether.state()')
        def ready(pg): return tf(pg) and tf(pg).evaluate('typeof __blocksTogether !== "undefined" && typeof _Tile_TestWorldSum === "function" && _Tile_TestWorldSum() !== 0')
        def in_session(pg): return st(pg)['status'] == 'in'
        def chat(pg, n=8): return [tf(pg).evaluate(f'UTF8ToString(_Tile_TestChatLine({i}))') for i in range(n)]
        def has_line(pg, line, n=8): return any(l == line for l in chat(pg, n))
        def line_under(pg): return pg.inner_text(f'{CARD} .rl-tile-extra') if pg.locator(f'{CARD} .rl-tile-extra').count() and pg.is_visible(f'{CARD} .rl-tile-extra') else ''
        def open_btn_disabled(pg): return pg.evaluate(f"document.querySelector('{CARD} .rk-room-world-open')?.disabled")
        def gsum(pg): return tf(pg).evaluate('_Tile_TestWorldSum() >>> 0')
        def msum(pg): return tf(pg).evaluate('__blocksTogether.modelSum()')
        def block(pg, x, y, z): return tf(pg).evaluate(f'_Tile_TestGetBlock({x},{y},{z})')
        def move(pg, x, y, z): tf(pg).evaluate(f'_Tile_TestMove({x}, {y}, {z}, 0, 0)')
        def walk_into(pg, g):
            """One step out of a gateway (its arrival spot), then into the middle of its panes, as check_round9 does."""
            p = g['arrive']['pos']; box = g['box']
            mid = [(box['min'][0] + box['max'][0]) / 2 + 0.5, box['min'][1], (box['min'][2] + box['max'][2]) / 2 + 0.5]
            move(pg, p[0], p[1], p[2]); time.sleep(0.6)
            move(pg, mid[0], mid[1], mid[2]); time.sleep(0.6)

        # ---- the room: Sam starts it, Robin (signed in) and Ada (typed) join from the invite ----
        sam.goto(RAKU); sam.wait_for_selector('.first .rooms-card')
        sam.locator('.first .rooms-card .card-main').click()
        wait_for(lambda: sam.is_visible(f'{FRONT} button:has-text("New room")'))
        sam.click(f'{FRONT} button:has-text("New room")')
        check('Sam starts a room in Raku', wait_for(lambda: sam.is_visible(f'{FRONT} .rl-invite'), 20))
        invite = sam.input_value(f'{FRONT} .rl-invite')
        rob.goto(invite); wait_for(lambda: rob.is_visible(f'{FRONT} button:has-text("Join room")'), 15)
        rob.click(f'{FRONT} button:has-text("Join room")')
        ada.goto(invite); wait_for(lambda: ada.is_visible(f'{FRONT} .rl-name'), 15)
        ada.fill(f'{FRONT} .rl-name', 'Ada'); ada.click(f'{FRONT} button:has-text("Join room")')
        count = lambda pg: pg.locator(f'{FRONT} .rl-person').count()
        check('three people in the room', wait_for(lambda: count(sam) == 3 and count(rob) == 3 and count(ada) == 3, 30), [count(sam), count(rob), count(ada)])

        # ---- Thunderbird Blocks opened for everyone, then shared live ----
        sam.fill(f'{FRONT} .rl-tile-input', TB_URI); sam.click(f'{FRONT} .rl-tile-preview-go')
        wait_for(lambda: sam.evaluate(f"document.querySelector('{CARD}')?.dataset.state") == 'open', 60)
        sam.click(f'{CARD} .rl-tile-open')
        check('the tile opens on every page, each copy through its own Raku', wait_for(lambda: all(ready(p) for p in (sam, rob, ada)), 120))
        check('"Open a world…" under the tile\'s card on every page (BT27)', all('Open a world…' in line_under(p) for p in (sam, rob, ada)), [line_under(p) for p in (sam, rob, ada)])
        check('...each copy starts in Soria Moria (the welcome names no world)', all(tf(p).evaluate('_Tile_WorldSizeX()') == 320 for p in (sam, rob, ada)))
        wait_for(lambda: sam.is_visible(f'{CARD} .rl-tile-live-on'), 20)
        sam.click(f'{CARD} .rl-tile-live-on')
        check('shared live: the three copies see each other', wait_for(lambda: all(st(p)['live'] == 'room' and len(st(p)['here']) == 3 for p in (sam, rob, ada)), 30),
              [st(p)['here'] for p in (sam, rob, ada)])
        ids = {n: st(p)['you'] for n, p in (('sam', sam), ('rob', rob), ('ada', ada))}

        # ---- BT12: a Builder picked is kept in this browser ----
        tf(ada).evaluate("parent.postMessage({ action: 'tiles-protocol-up-blocks-payload', payload: { kind: 'builder-picked', builder: 2 } }, '*')")
        check('a Builder picked in the game is kept in this browser (raku-blocks-builder)', wait_for(lambda: ada.evaluate("localStorage.getItem('raku-blocks-builder')") == '2', 5))

        # ---- BT27: Sam opens Storybook Cove in his own copy ----
        sam.click(f'{CARD} .rk-room-world-open')
        DLG = f'{FRONT} .rk-room-world-dialog'
        check('"Open a world…": Sam\'s own worlds listed', wait_for(lambda: sam.is_visible(f'{DLG} .rk-room-world-pick:has-text("Storybook Cove")'), 15), sam.inner_text(DLG) if sam.is_visible(DLG) else '')
        sam.click(f'{DLG} .rk-room-world-pick:has-text("Storybook Cove")')
        gate = G('one-door', 0)
        check('...it opens in Sam\'s copy (its gateway there)', wait_for(lambda: tf(sam).evaluate('_Tile_WorldSizeX()') == 64 and block(sam, *gate['box']['min']) in (67, 68), 20))
        check('...and only in Sam\'s: Robin and Ada still in Soria Moria', tf(rob).evaluate('_Tile_WorldSizeX()') == 320 and tf(ada).evaluate('_Tile_WorldSizeX()') == 320)
        check('...the dialog closed', not sam.is_visible(DLG))

        # ---- Build together from the cove; Robin and Ada join ----
        time.sleep(1)
        wait_for(lambda: tf(sam).evaluate('__blocksTogether.start()') or st(sam)['status'] != 'alone', 10)
        check('Sam builds together in Storybook Cove', wait_for(lambda: in_session(sam), 40))
        s = st(sam)['session']
        check('...the session carries the world\'s address (start\'s uri)', s and s['uri'] == COVE and s['name'] == 'Storybook Cove', s and (s['uri'], s['name']))
        for p in (rob, ada): wait_for(lambda: tf(p).evaluate('__blocksTogether.join()') or st(p)['status'] != 'alone', 10)
        check('Robin and Ada join', wait_for(lambda: in_session(rob) and in_session(ada), 60))
        s = st(ada)['session']
        check('BT6: names from the room, shortened: thunderbird (signed in, white)', s['names'].get(ids['sam']) == 'thunderbird' and s['signed'].get(ids['sam']) is True, s['names'])
        check('...thunderbirdwine (signed in, white)', s['names'].get(ids['rob']) == 'thunderbirdwine' and s['signed'].get(ids['rob']) is True, s['names'])
        check('...Ada (typed, grey)', s['names'].get(ids['ada']) == 'Ada' and s['signed'].get(ids['ada']) is False, s['names'])
        check('BT22: Robin\'s Builder remembered in his browser (4) came in the welcome', s['builder'].get(ids['rob']) == 4, s['builder'])
        check('"Open a world…" greys while in a session (BT25, BT27)', wait_for(lambda: all(open_btn_disabled(p) for p in (sam, rob, ada)), 5), [open_btn_disabled(p) for p in (sam, rob, ada)])

        # ---- BT26: Sam saves the cove in place; everyone hears ----
        SHEET = f'{FRONT} .rk-world-dialog'
        tf(sam).evaluate('__blocksTogether.save()')
        check("Sam's Save level in the session: Raku's sheet over the room", wait_for(lambda: sam.is_visible(SHEET), 20))
        txt = sam.inner_text(SHEET) if sam.is_visible(SHEET) else ''
        check('...saving Storybook Cove again (his own world, in place)', 'Save “Storybook Cove” again' in txt, txt[:160])
        n_puts = len(puts)
        sam.click(f'{SHEET} .actions button.primary')
        check('...the same record written', wait_for(lambda: len(puts) > n_puts and puts[-1]['body']['rkey'] == '3n4storycove2' and puts[-1]['body']['repo'] == T, 20),
              [(p['body'].get('repo'), p['body'].get('rkey')) for p in puts])
        check('everyone hears it in the game: Robin "thunderbird saved Storybook Cove"', wait_for(lambda: has_line(rob, '&ethunderbird saved Storybook Cove'), 15), chat(rob))
        check('...Ada too', wait_for(lambda: has_line(ada, '&ethunderbird saved Storybook Cove'), 10), chat(ada))
        check('...Sam: "You saved Storybook Cove"', wait_for(lambda: has_line(sam, '&eYou saved Storybook Cove'), 10), chat(sam))
        check('under the card on Robin\'s and Ada\'s pages: "thunderbird saved Storybook Cove · Open in a tab"',
              wait_for(lambda: all('thunderbird saved Storybook Cove · Open in a tab' in line_under(p) for p in (rob, ada)), 10), [line_under(p) for p in (rob, ada)])
        if sam.is_visible(SHEET): sam.click(f'{SHEET} .actions button.primary')
        tabs0 = ada.evaluate('__raku.tabs.list.length')
        ada.click(f'{CARD} .rk-room-world-tab')
        check('...Open in a tab: the world in a new Raku tab, the room carrying on', wait_for(lambda: ada.evaluate('__raku.tabs.list.length') == tabs0 + 1
              and ada.evaluate(f"__raku.tabs.list.some((t) => t.history.includes({json.dumps(COVE)}))"), 10) and in_session(ada))
        ada.evaluate("(() => { const r = __raku.tabs.list.find((t) => t.history.includes('raku:room')); if (r) __raku.tabs.activate(r.id); })()")
        time.sleep(1)

        # ---- BT5: Robin's Save level is a credited copy, and nobody else is told ----
        tf(rob).evaluate('__blocksTogether.save()')
        check("Robin's Save level: Raku's sheet offers a copy of Sam's world (round 7's rules)", wait_for(lambda: rob.is_visible(SHEET), 20))
        txt = rob.inner_text(SHEET) if rob.is_visible(SHEET) else ''
        check('...credited to @thunderbird.cafe', 'thunderbird.cafe' in txt and 'again' not in txt, txt[:300])
        rob.keyboard.press('Escape'); time.sleep(1.5)
        check('...not saved: nobody hears anything new', not has_line(ada, '&ethunderbirdwine saved Storybook Cove'))

        # ---- BT10: the owner's gateway walk takes everyone to the Hall ----
        walk_into(sam, gate)
        DQ = f'{FRONT} .rk-room-trip-dialog'
        if wait_for(lambda: sam.is_visible(DQ), 4): sam.click(f'{DQ} button:has-text("Go without saving")')
        check('Sam walks into the cove\'s gateway: everyone gets the warning', wait_for(lambda: 'is taking everyone to Hall of Doors' in tf(rob).evaluate('UTF8ToString(_Tile_TestStatus(100))'), 15),
              tf(rob).evaluate('UTF8ToString(_Tile_TestStatus(100))'))
        check('...and everyone arrives in the Hall, each copy\'s world from its own Raku',
              wait_for(lambda: all(st(p)['session']['uri'] == HALL and in_session(p) for p in (sam, rob, ada)) and gsum(sam) == msum(sam) == gsum(rob) == gsum(ada), 40),
              [(st(p)['session']['uri'], st(p)['status']) for p in (sam, rob, ada)])
        arr = G('two-gates', 0)['arrive']['pos']
        # (Thunderbird Blocks version 9 spreads arrivals, MT7: the leader one step out where the game put him, the others
        # on fixed spots a step or two further out, a block apart; before it, all three landed on that spot)
        landed = lambda: [tf(p).evaluate('[0, 1, 2].map((i) => _Tile_TestPlayer(i))') for p in (sam, rob, ada)]
        def spread_out():
            q = landed()
            apart = all(math.hypot(q[i][0] - q[j][0], q[i][2] - q[j][2]) >= 0.9 for i in range(3) for j in range(i + 1, 3))
            return math.hypot(q[0][0] - arr[0], q[0][2] - arr[2]) < 0.75 and apart and all(math.hypot(x[0] - arr[0], x[2] - arr[2]) < 7 for x in q)
        check('...Sam one step out of the Hall\'s front door (gate-2, as the signpost names it), Robin and Ada spread a little further out',
              wait_for(spread_out, 10, step=0.05), landed())
        hall_note = '&eYou can build here, but only pyxorium can save this world.'
        check('...with "You can build here, but only pyxorium can save this world." (all rights reserved, its owner not here)',
              wait_for(lambda: has_line(rob, hall_note) and has_line(ada, hall_note), 10), chat(ada))

        # ---- a gateway to a tile ----
        tabs0 = sam.evaluate('__raku.tabs.list.length')
        time.sleep(1)
        walk_into(sam, G('two-gates', 1))
        check('the Hall\'s other gateway leads to a tile: "This gateway leads to another tile: it opens in a Raku tab."',
              wait_for(lambda: has_line(sam, '&eThis gateway leads to another tile: it opens in a Raku tab.'), 15), chat(sam))
        check('...and the tile opens in a new Raku tab, the session staying in the Hall', wait_for(lambda: sam.evaluate('__raku.tabs.list.length') == tabs0 + 1, 10)
              and st(rob)['session']['uri'] == HALL)
        sam.evaluate("(() => { const r = __raku.tabs.list.find((t) => t.history.includes('raku:room')); if (r) __raku.tabs.activate(r.id); })()")

        # ---- Leave: "Open a world…" comes back ----
        tf(rob).evaluate('__blocksTogether.leave()')
        check('Robin leaves the session: "Open a world…" is back for him (not for the others)', wait_for(lambda: open_btn_disabled(rob) is False, 10) and open_btn_disabled(ada) is True)
        errs = [e for p in (sam, rob, ada) for e in p._errors]
        check('no errors on the pages', not errs, str(errs)[:300])
        for i, p in enumerate((sam, rob, ada)): p.screenshot(path=str(W / f'room-blocks-{i}.png'))
        b.close()
finally:
    for pr in procs: pr.terminate()
n = sum(1 for _, ok in results if ok)
print(f'{n} of {len(results)} checks passed')
sys.exit(0 if n == len(results) else 1)
