# Portals between block worlds (Thunderbird Blocks round 9, claude/classicube-round9-notes.md, G1 to G14), in a browser:
# the real Thunderbird Blocks tile (version 7's candidate, with gateways) run in Raku through a replica of the tile loading
# server, with block worlds, signposts and a stand-in tile with ways in stand-in repos. Step 3 (reading and travelling):
#   - walking into a world's gateway (the tile's gateway-entered) takes Raku to where its signpost leads: the screen with
#     the destination world's title, its builder and its poster; the tab's address becomes the way
#     (raku:way/<account>/<world key>.<gateway>); the next world in the same tile is handed over in place (world-load:
#     the tile's page isn't reloaded) and the traveller arrives one step out from the gateway named, facing away (G3)
#   - a world whose record names its gateways (round 9's field) is read by those names; one saved before round 9 by the
#     shared order (gate-1 first), from its file
#   - Back returns in place to the world left, one step out from the gateway left by; Forward again
#   - "Pick a door" with Stay here (one step out, no trip); a broken door (a hidden account's) shown as broken
#   - a world in another tile opens afresh (the tile's page reloaded), arriving the same way
#   - no signpost: "This doesn't lead anywhere yet." in the game; a world that isn't a record: "Save this world to link
#     its gateways."; a gateway named that the world no longer has: the start point and "The gateway was closed; …"
#   - test signposts (?sign=, this computer only) naming a world (a tilde before its key)
#   - tile → world (G1): a stand-in tile's exit whose signpost names a world: there, at the gateway named
#   - the Post button on a world's tab posts the world (the rider: it posted the tile before)
#   - no errors on the page
#
# Usage: python3 test/browser/check_world_portals.py <work folder> <tiles-loading-server folder> <Thunderbird Blocks tile folder> <portal worlds folder>
#   (the tile folder: version 7's candidate, tile-next; the portal worlds: build\portal_worlds.py's output)
import base64, gzip, hashlib, json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs, quote
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
TB = Path(sys.argv[3]).resolve()
PW_DIR = Path(sys.argv[4]).resolve()
RAKU_SRC = Path(__file__).resolve().parents[2]
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
T = 'did:plc:6vxjigxrqizmbo56gojxico3'; T_H = 'thunderbird.cafe'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_H = 'pyxorium.com'
H = 'did:plc:hhhhhhhhhhhhhhhhhhhhhhhh'; H_H = 'hidden.fakepds.net'
TILE = 'ing.dasl.masl'
SIGNPOST = 'cafe.thunderbird.way.signpost'
WORLD = 'cafe.thunderbird.blocks.world'
TB_RKEY = '3n3zem5m6qktq'; TB_CID = 'bafyreithunderbirdblockstest'
TB2_RKEY = '3n4othertile2'                     # the same game under another record: "another tile" (a reload, G6)
EXPECTED = json.loads((PW_DIR / 'expected.json').read_text())
RAKU_GRANT = ('repo?collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.sevenup.match'
              '&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.tile.comment'
              '&collection=cafe.thunderbird.cosmicjunkyard.run&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.contagion.game'
              '&collection=cafe.thunderbird.blocks.world rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=*')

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
records = {(T, TILE, TB_RKEY): (TB_CID, {'$type': TILE, 'tile': tb_man}),
           (T, TILE, TB2_RKEY): ('bafyreiothertileothertile', {'$type': TILE, 'tile': json.loads(json.dumps(tb_man))})}

# ---- a stand-in tile with ways (as check_ways.py's): one exit, "door", whose signpost names a world ----
WAY_JS = b'''
const UP = 'tiles-protocol-up-way-payload', DOWN = 'tiles-protocol-down-way-payload';
let host = false;
addEventListener('message', (e) => { if (e.source !== parent) return; const d = e.data; if (d && d.action === DOWN && d.payload && d.payload.kind === 'status') { host = true; document.getElementById('st').textContent = JSON.stringify(d.payload.exits); } });
const hello = () => parent.postMessage({ action: UP, payload: { v: 1, kind: 'hello', tile: 'doors' } }, '*');
hello(); setTimeout(() => { if (!host) hello(); }, 500);
window.leave = (exit) => parent.postMessage({ action: UP, payload: { v: 1, kind: 'leave', exit, facing: 'n' } }, '*');
'''
def tile_res(did, data, ctype): return {'src': blob(did, data, ctype), 'content-type': ctype}
DOORS_WAYS = {'v': 1, 'tile': 'doors', 'entry': 'open', 'exits': [{'id': 'door', 'signpost': f'at://{T}/{SIGNPOST}/doors.door'}], 'entrances': [{'id': 'in'}]}
records[(T, TILE, 'doorstile22')] = ('bafyreidoorstiledoorstile', {'$type': TILE, 'tile': {'name': 'Doors', 'resources': {
    '/': {**tile_res(T, b'<!doctype html><meta charset=utf-8><body style="background:#eef"><h1>Doors</h1><p id=st>none</p><script src="/way.js"></script>', 'text/html'),
          'content-security-policy': "default-src 'self'; script-src 'self'"},
    '/way.js': tile_res(T, WAY_JS, 'text/javascript'),
    '/ways.json': tile_res(T, json.dumps(DOORS_WAYS).encode(), 'application/json')}}})

# ---- the worlds: the shared test worlds, as records ----
LIC = 'place.stream.metadata.contentRights#'
from PIL import Image
import io
def poster(did, colour):
    im = Image.new('RGB', (160, 90), colour); b = io.BytesIO(); im.save(b, 'JPEG'); pj = b.getvalue()
    return {'image': blob(did, pj, 'image/jpeg'), 'aspectRatio': {'width': 160, 'height': 90}}
def world(did, rkey, title, src, tile=TB_RKEY, gateways=None, last=None, with_poster=False):
    data = (PW_DIR / f'{src}.cw').read_bytes()
    v = {'$type': WORLD, 'title': title, 'world': blob(did, data, 'application/gzip'), 'size': {'x': 64, 'y': 32, 'z': 64},
         'contentRights': {'license': LIC + 'cc-by_4__0'}, 'createdAt': '2026-12-08T09:00:00.000Z',
         'tile': {'uri': f'at://{T}/{TILE}/{tile}', 'cid': 'bafyreiolderversionofthetile'}}
    if gateways is not None: v['gateways'] = gateways
    if last is not None: v['lastGateway'] = last
    if with_poster: v['poster'] = poster(did, (200, 160, 40))
    records[(did, WORLD, rkey)] = ('bafyrei' + rkey.replace('3', 'w') + 'aaaaaaaaaaaaaaaaaaaa', v)
    return f'at://{did}/{WORLD}/{rkey}'
G = lambda name, i: EXPECTED[name]['gateways'][i]
# A: thunderbird.cafe's, saved before round 9 (no gateways field): its one doorway is gate-1 by the shared order
A = world(T, '3n4portalaaa2', 'Portal test A', 'one-door')
# B: pyxorium.com's, saved with names (round 9): the west-east doorway is gate-2, the north-south one gate-5
B = world(P, '3n4portalbbb2', 'Portal test B', 'two-gates', with_poster=True,
          gateways=[{'id': 'gate-2', 'box': G('two-gates', 0)['box'], 'axis': 'we', 'label': 'Front door'},
                    {'id': 'gate-5', 'box': G('two-gates', 1)['box'], 'axis': 'ns'}], last=5)
# C: in "another tile" (the same game under another record): a trip there reloads
C = world(P, '3n4portalccc2', 'Portal test C', 'wide-arch', tile=TB2_RKEY)
def signpost(did, key, to): records[(did, SIGNPOST, key)] = ('bafyreisign' + key.replace('.', '').replace('-', '')[:10] + 'aaaaaaaaaaaa', {'$type': SIGNPOST, 'to': to, 'updatedAt': '2026-12-08T09:00:00.000Z'})
signpost(T, '3n4portalaaa2.gate-1', [{'world': B, 'entrance': 'gate-5'}])                      # A's doorway → B's north-south gateway
signpost(P, '3n4portalbbb2.gate-5', [{'world': A, 'entrance': 'gate-1'}])                      # and back
signpost(P, '3n4portalbbb2.gate-2', [{'world': C, 'entrance': 'gate-1', 'label': 'The arch'},  # Pick a door
                                     {'world': f'at://{H}/{WORLD}/secret'}, {'world': A, 'entrance': 'gate-1'}])
signpost(T, 'doors.door', [{'world': B, 'entrance': 'gate-2'}])                                # tile → world (G1)
# (C's arch has no signpost: it leads nowhere yet)

COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(RAKU_SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(RAKU_SRC / 'node_modules', COPY / 'node_modules')
site = W / 'site' / 'assets'; site.mkdir(parents=True, exist_ok=True)
esbuild = shutil.which('esbuild') or str(RAKU_SRC / 'node_modules' / '.bin' / 'esbuild')
if not os.path.exists(esbuild): esbuild = '/opt/npm-tools/node_modules/.bin/esbuild'
env = {**os.environ, 'NODE_PATH': f"{RAKU_SRC / 'node_modules'}:/opt/npm-tools/node_modules"}
subprocess.run([esbuild, str(COPY / 'src' / 'main.js'), '--bundle', '--format=esm', f'--outdir={site}', '--log-level=error',
                f'--alias:@atproto/oauth-client-browser={COPY / "test" / "browser" / "oauth-standin.js"}', "--define:__RAKU_BUILD__=\"test-1\""],
               check=True, env=env, cwd=str(COPY))
servers = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'servers.mjs'), str(W), str(COPY)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
replica = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'loader-replica.mjs'), str(LOADING_SERVER)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
time.sleep(1.5)

HANDLES = {T: T_H, P: P_H, H: H_H}
def route(r):
    u = urlparse(r.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    if u.hostname == 'relay1.us-east.bsky.network': return js({'repos': []})
    if u.hostname == 'plc.directory':
        did = u.path.strip('/')
        if did not in HANDLES: return js({'message': 'not found'}, 404)
        return js({'id': did, 'alsoKnownAs': [f'at://{HANDLES[did]}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': PDS}]})
    if u.hostname == 'public.api.bsky.app':
        if u.path.endswith('resolveHandle'):
            did = {v: k for k, v in HANDLES.items()}.get(q.get('handle'))
            return js({'did': did}) if did else js({'error': 'InvalidRequest'}, 400)
        if u.path.endswith('getProfile') or u.path.endswith('getProfiles'): return js({'did': q.get('actor') or q.get('actors'), 'handle': T_H, 'labels': []})
        return js({})
    if u.hostname == 'lexicographer.space' and u.path == '/hidden-tiles.json':
        salt = 'lexicographer.space hide list v1'
        return js({'version': 1, 'salt': salt, 'accounts': [hashlib.sha256((salt + '\n' + H).encode()).hexdigest()], 'tiles': []})
    if u.hostname == 'pds.fakepds.net':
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
        if u.path.endswith('listRecords'): return js({'records': []})
        if u.path.endswith('getLatestCommit'): return js({'cid': 'bafyreicommit', 'rev': '3n2juc3idnk2c'})
    r.fulfill(status=404, headers=cors, body='')

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail and not cond else ''), flush=True)
PAGES = []
def wait_for(fn, timeout=10.0, step=0.15):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v: return v
        except Exception: pass
        for p in PAGES:
            try: p.evaluate('1')
            except Exception: pass
        time.sleep(step)
    return None
def seed(accounts, scope):
    acc = [{'did': d, 'handle': HANDLES[d]} for d in accounts]
    return (f"try {{ if (!sessionStorage.getItem('seeded')) {{ localStorage.setItem('raku-accounts', {json.dumps(json.dumps(acc))});"
            f" localStorage.setItem('raku-account', {json.dumps(json.dumps(accounts[0] if accounts else None))});"
            f" localStorage.setItem('standin-sessions', {json.dumps(json.dumps({d: {'scope': scope} for d in accounts}))});"
            f" sessionStorage.setItem('seeded', '1'); }} }} catch {{}}")
def close(a, b, tol=0.08): return a and b and all(abs(x - y) <= tol for x, y in zip(a, b))

try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = br.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark')
        for host in ['https://relay1.us-east.bsky.network/**', 'https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                     'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**']:
            ctx.route(host, route)
        ctx.add_init_script(seed([T], RAKU_GRANT + ' atproto blob:application/gzip blob:image/jpeg'))
        page = ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        PAGES.append(page)
        def tileframe():
            for f in page.frames:
                if f.url.endswith('.tiles.lex.localhost/') and f.parent_frame and '.tiles.lex.localhost' in f.parent_frame.url:
                    try:
                        if f.parent_frame.frame_element().evaluate('e => e.closest(".pane").classList.contains("front")'): return f
                    except Exception: pass
            return None
        def go(a): page.fill('.addr', a); page.press('.addr', 'Enter')
        def addr(): return page.input_value('.addr')
        def tf_eval(js):
            f = tileframe(); return f.evaluate(js) if f else None
        def block(x, y, z): return tf_eval(f'_Tile_TestGetBlock({x}, {y}, {z})')
        def player(): return tf_eval('[0, 1, 2, 3].map((i) => _Tile_TestPlayer(i))')
        def chat(back=0): return tf_eval(f'UTF8ToString(_Tile_TestChatLine({back}))') or ''
        def chat_has(text, n=6): return any(text in (chat(i) or '') for i in range(n))
        def running(name, x, y, z, kind):   # the world in the game is the one with that pane
            return wait_for(lambda: block(x, y, z) == kind, 60)
        def mark(): tf_eval('window.__mark = Math.random()'); return tf_eval('window.__mark')
        def walk_in(box, axis, side=-1):
            # stand one step out (side -1: the smaller side), then step into the gateway's bottom middle
            lo, hi = box['min'], box['max']
            if axis == 'we':
                cx = (lo[0] + hi[0] + 1) / 2; zz = (lo[2] - 1.5) if side < 0 else (hi[2] + 1.5)
                tf_eval(f'_Tile_TestMove({cx}, {lo[1]}, {zz}, 0, 0)'); time.sleep(0.5)
                tf_eval(f'_Tile_TestMove({cx}, {lo[1]}, {lo[2] + 0.5}, 0, 0)')
            else:
                cz = (lo[2] + hi[2] + 1) / 2; xx = (lo[0] - 1.5) if side < 0 else (hi[0] + 1.5)
                tf_eval(f'_Tile_TestMove({xx}, {lo[1]}, {cz}, 90, 0)'); time.sleep(0.5)
                tf_eval(f'_Tile_TestMove({lo[0] + 0.5}, {lo[1]}, {cz}, 90, 0)')
        screen = '.pane.front .way-screen'

        page.goto(RAKU + '?loader=' + LOADER); page.wait_for_selector('.addr')
        # ---- A, a world saved before round 9 ----
        go(A.replace(T, T_H))
        check('Portal test A opens (its doorway in the game)', running('A', 20, 13, 30, 68))
        time.sleep(2.5)
        check('the Post button on a world\'s tab posts the world (round 9\'s rider)', wait_for(lambda: page.get_attribute('.post-btn', 'aria-label') == 'Post this world to Tile posts'
              and page.is_visible('.post-btn'), 10), str(page.get_attribute('.post-btn', 'aria-label')))
        page.click('.post-btn')
        check('...its box is "Post this world", with the world\'s line', wait_for(lambda: page.is_visible('.rk-dialog h2:text-is("Post this world")') and 'Portal test A' in page.inner_text('.rk-dialog'), 10))
        page.click('.rk-dialog .actions button:text-is("Cancel")'); time.sleep(0.3)
        m1 = mark()
        walk_in(G('one-door', 0)['box'], 'we', side=+1)
        check('walking into A\'s doorway (gate-1, by the shared order): the screen with B\'s title and builder', wait_for(lambda: page.is_visible(screen)
              and 'Portal test B' in page.inner_text(screen) and 'by @pyxorium.com' in page.inner_text(screen), 15), page.inner_text('.pane.front')[:200])
        check('...and B\'s poster on it', wait_for(lambda: page.evaluate(f"() => {{ const i = document.querySelector('{screen} .way-pic'); return !!i && !i.hidden && i.src.startsWith('blob:'); }}"), 10))
        check('...the address is the way taken: raku:way/thunderbird.cafe/3n4portalaaa2.gate-1', wait_for(lambda: addr() == 'raku:way/thunderbird.cafe/3n4portalaaa2.gate-1', 10), addr())
        check('...B handed over in place (the same tile page, not reloaded)', running('B', 40, 13, 20, 67) and tf_eval('window.__mark') == m1)
        want = G('two-gates', 1)['arrive']
        check('...arriving one step out from B\'s gate-5 (named in its record), facing away', wait_for(lambda: close(player()[:3], want['pos']) and abs(player()[3] - want['yaw']) < 1, 10), f'{player()} {want}')
        check('...the screen goes once B is open', wait_for(lambda: not page.is_visible(screen), 15))
        check('...the tab\'s title is B\'s', 'Portal test B' in page.inner_text('.tabstrip'))
        # ---- Pick a door, Stay here ----
        walk_in(G('two-gates', 0)['box'], 'we', side=-1)
        check('B\'s front door (gate-2 in its record): Pick a door, with C\'s label, A, and a hidden account\'s world as broken', wait_for(lambda: page.is_visible('.pane.front .way-doors')
              and 'The arch' in page.inner_text('.pane.front .way-doors') and 'Portal test A' in page.inner_text('.pane.front .way-doors')
              and 'isn’t shown in Raku' in page.inner_text('.pane.front .way-doors'), 15), page.inner_text('.pane.front')[:300])
        page.click('.pane.front .way-actions button:text-is("Stay here")')
        want = G('two-gates', 0)['arrive']
        check('Stay here: no trip, one step out from the front door, facing away', wait_for(lambda: not page.is_visible(screen) and close(player()[:3], want['pos'])
              and abs(player()[3] - want['yaw']) < 1, 10) and addr() == 'raku:way/thunderbird.cafe/3n4portalaaa2.gate-1', f'{player()} {want} {addr()}')
        # ---- Back and Forward, in place ----
        page.click('.nav button[aria-label="Back"]') if page.query_selector('.nav button[aria-label="Back"]') else page.keyboard.press('Alt+ArrowLeft')
        want = G('one-door', 0)['arrive']
        check('Back: A again, in place, one step out from the doorway left by', running('A', 20, 13, 30, 68) and wait_for(lambda: close(player()[:3], want['pos']), 15)
              and tf_eval('window.__mark') == m1, f'{player()} {want}')
        check('...the address is A\'s own', wait_for(lambda: '/cafe.thunderbird.blocks.world/3n4portalaaa2' in addr(), 5), addr())
        page.click('.nav button[aria-label="Forward"]') if page.query_selector('.nav button[aria-label="Forward"]') else page.keyboard.press('Alt+ArrowRight')
        want = G('two-gates', 1)['arrive']
        check('Forward: B again, in place, at gate-5', running('B', 40, 13, 20, 67) and wait_for(lambda: close(player()[:3], want['pos']), 15) and tf_eval('window.__mark') == m1, f'{player()}')
        # ---- a door to a world in another tile: a reload ----
        walk_in(G('two-gates', 0)['box'], 'we', side=-1)
        wait_for(lambda: page.is_visible('.pane.front .way-doors'), 15)
        page.click('.pane.front .way-door:has-text("The arch")')
        check('a door into a world in another tile: the tile starts afresh (its page reloaded)', running('C', 10, 13, 30, 68) and tf_eval('window.__mark') is None, str(tf_eval('window.__mark')))
        want = G('wide-arch', 0)['arrive']
        check('...arriving at C\'s arch (gate-1 by the shared order, from its file), facing away', wait_for(lambda: close(player()[:3], want['pos']) and abs(player()[3] - want['yaw']) < 1, 20), f'{player()} {want}')
        check('...the address is the way: raku:way/pyxorium.com/3n4portalbbb2.gate-2', addr() == 'raku:way/pyxorium.com/3n4portalbbb2.gate-2', addr())
        time.sleep(1.5)
        walk_in(G('wide-arch', 0)['box'], 'we', side=+1)
        check('C\'s arch has no signpost: "This doesn\'t lead anywhere yet." in the game, and you stay', wait_for(lambda: chat_has("&eThis doesn't lead anywhere yet."), 10)
              and addr() == 'raku:way/pyxorium.com/3n4portalbbb2.gate-2', chat())
        # ---- a world that isn't a record: the "save" note ----
        go(f'at://{T_H}/{TILE}/{TB_RKEY}')
        check('Thunderbird Blocks opened by its own address (Soria Moria, not a record)', wait_for(lambda: tf_eval('_Tile_WorldSizeX()') == 320, 60))
        time.sleep(1.5)
        tileframe().evaluate("(arr) => { const b = new Uint8Array(arr); CCFS.writeFile('maps/loose.cw', b); const p = _malloc(32); stringToUTF8('maps/loose.cw', p, 32); _Tile_LoadWorld(p); _free(p); }",
                             list((PW_DIR / 'one-door.cw').read_bytes()))
        running('loose', 20, 13, 30, 68); time.sleep(1)
        walk_in(G('one-door', 0)['box'], 'we', side=+1)
        check('a gateway in a world that isn\'t a record yet: "Save this world to link its gateways."', wait_for(lambda: chat_has('&eSave this world to link its gateways.'), 10), chat())
        # ---- test signposts (RW8) naming a world, and a gateway the world no longer has ----
        page.goto(RAKU + '?loader=' + LOADER + '&sign=3n4portalaaa2.gate-1:~3n4portalbbb2@pyxorium.com/gate-9'); page.wait_for_selector('.addr')
        go(A.replace(T, T_H))
        running('A', 20, 13, 30, 68); time.sleep(2.5)
        walk_in(G('one-door', 0)['box'], 'we', side=+1)
        check('a test signpost (?sign=, a tilde for a world) takes A\'s doorway to B', running('B', 40, 13, 20, 67))
        check('...asking for gate-9, which B hasn\'t: the start point and "The gateway was closed; you arrive at the start."',
              wait_for(lambda: chat_has('&eThe gateway was closed; you arrive at the start.'), 15) and close(player()[:3], [5.5, 13, 5.5], 0.6), f'{player()} {chat()}')
        # ---- tile → world (G1) ----
        page.goto(RAKU + '?loader=' + LOADER); page.wait_for_selector('.addr')
        go(f'at://{T_H}/{TILE}/doorstile22')
        def doors_frame():
            for f in page.frames:
                try:
                    if f.evaluate('typeof window.leave') == 'function': return f
                except Exception: pass
            return None
        check('a stand-in tile with ways opens, its exit open (its signpost names a world)', wait_for(lambda: doors_frame() and '"door":"open"' in doors_frame().inner_text('#st'), 20))
        doors_frame().evaluate("leave('door')")
        check('tile → world: stepping through takes you into B (Thunderbird Blocks started with it)', running('B', 40, 13, 20, 67))
        want = G('two-gates', 0)['arrive']
        check('...one step out from B\'s front door (gate-2, as the signpost names it)', wait_for(lambda: close(player()[:3], want['pos']), 20), f'{player()} {want}')
        check('...the address is the way: raku:way/thunderbird.cafe/doors.door', addr() == 'raku:way/thunderbird.cafe/doors.door', addr())
        check('no errors on the page', not errs, str(errs)[:300])
        ctx.close(); br.close()
finally:
    servers.terminate(); replica.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
