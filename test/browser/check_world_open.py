# Opening block worlds, copies and "My worlds" (claude/classicube-round7-notes.md, stage 3, step 4: W2, W4, W5), in a browser:
# the real Thunderbird Blocks tile run in Raku through a replica of the tile loading server, with saved worlds in stand-in
# repos (small flat worlds, each a real .cw the game opens). Checked: a world's address opens Thunderbird Blocks in that
# world (the tab keeps the world's title and address; a record naming no tile opens in Thunderbird Blocks; one naming
# an older version of the tile opens at its current version: option A); your own world saved again in the game updates
# its record (the same key, its createdAt and licence kept); someone else's CC BY world saves as your copy naming it
# (basedOn, credited), a CC BY-SA world's copy is locked to CC BY-SA, an all-rights-reserved world can't be copied
# (said plainly, nothing written); a world past the limits is refused from its record alone (its file never fetched); a
# file that isn't the one its record names is refused; "My worlds" from the account menu lists your worlds (picture,
# title, size, licence, date) with Open, Copy link, Rename, Change licence and Delete; someone else's worlds page has
# only Open and Copy link; an account's tiles page links to its worlds; no errors.
# Round 8 (packs, B4): a world whose record names Winter opens in Winter, over the pack this browser remembers, and saving
# it again keeps its pack; a world naming a pack Raku doesn't know yet (a later union member) opens in the remembered one.
#
# Usage: python3 test/browser/check_world_open.py <work folder> <tiles-loading-server folder> <Thunderbird Blocks tile folder>
#   (as check_world_save.py)
import base64, gzip, hashlib, json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
TB = Path(sys.argv[3]).resolve()
RAKU_SRC = Path(__file__).resolve().parents[2]
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
T = 'did:plc:6vxjigxrqizmbo56gojxico3'; T_H = 'thunderbird.cafe'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_H = 'pyxorium.com'
TILE = 'ing.dasl.masl'
TB_RKEY = '3n3zem5m6qktq'; TB_CID = 'bafyreithunderbirdblockstest'
WORLD = 'cafe.thunderbird.blocks.world'
RAKU_GRANT = ('repo?collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.sevenup.match'
              '&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.tile.comment&collection=cafe.thunderbird.tile.vote'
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
records = {(T, TILE, TB_RKEY): (TB_CID, {'$type': TILE, 'tile': tb_man})}

# ---- the stand-in account server: uploads stored by what the bytes are (as Bluesky's PDS, file-type's sniff) ----
stored = {}          # (did, cid) -> (mime, bytes)
uploads, puts, deletes, listed = [], [], [], []
def sniff(b):
    if b[:2] == b'\x1f\x8b': return 'application/gzip'
    if b[:3] == b'\xff\xd8\xff': return 'image/jpeg'
    if b[:8] == b'\x89PNG\r\n\x1a\n': return 'image/png'
    return None
def allows_upload(scope, mime):
    toks = scope.split()
    acc = [t[5:] for t in toks if t.startswith('blob:')]
    for t in toks:
        if t.startswith('blob?'): acc += parse_qs(t[5:]).get('accept', [])
    return any(a == '*/*' or a == mime or (a.endswith('/*') and mime.startswith(a[:-1])) for a in acc)
def blob_refs(v):
    if isinstance(v, dict):
        if v.get('$type') == 'blob': yield v
        for x in v.values(): yield from blob_refs(x)
    elif isinstance(v, list):
        for x in v: yield from blob_refs(x)

# ---- saved worlds in the stand-in repos: small flat worlds of different sizes, each a real .cw the game opens ----
import struct, io
from PIL import Image
def cw(Wd, Hd, Ld):
    blocks = bytes([7] * (Wd * Ld) + [3] * (Wd * Ld * 10) + [2] * (Wd * Ld) + [0] * (Wd * Ld * (Hd - 12)))
    def nm(n): e = n.encode(); return struct.pack('>H', len(e)) + e
    nbt = (b'\x0a' + nm('ClassicWorld') + b'\x01' + nm('FormatVersion') + b'\x01'
           + b'\x07' + nm('UUID') + struct.pack('>i', 16) + bytes(16)
           + b'\x02' + nm('X') + struct.pack('>h', Wd) + b'\x02' + nm('Y') + struct.pack('>h', Hd) + b'\x02' + nm('Z') + struct.pack('>h', Ld)
           + b'\x0a' + nm('Spawn') + b'\x02' + nm('X') + struct.pack('>h', Wd // 2) + b'\x02' + nm('Y') + struct.pack('>h', 14)
           + b'\x02' + nm('Z') + struct.pack('>h', Ld // 2) + b'\x00'
           + b'\x07' + nm('BlockArray') + struct.pack('>i', len(blocks)) + blocks + b'\x00')
    return gzip.compress(nbt, mtime=0)
LIC = 'place.stream.metadata.contentRights#'
TB_REF = {'uri': f'at://{T}/{TILE}/{TB_RKEY}', 'cid': 'bafyreiolderversionofthetile'}
def world(did, rkey, title, dims, lic, tile=True, bad=False, big=False, poster=False, pack=None):
    data = cw(*dims)
    ref = blob(did, data if not bad else data + b'x', 'application/gzip')
    if bad: ref = {**ref, 'size': len(data)}; blobs[(did, ref['ref']['$link'])] = data       # the file at that address isn't the one named
    stored[(did, ref['ref']['$link'])] = ('application/gzip', blobs[(did, ref['ref']['$link'])])
    v = {'$type': WORLD, 'title': title, 'world': ref, 'size': {'x': dims[0], 'y': dims[1], 'z': dims[2]} if not big else {'x': 512, 'y': 256, 'z': 512},
         'contentRights': {'license': LIC + lic}, 'createdAt': '2026-12-07T09:00:00.000Z'}
    if tile: v['tile'] = TB_REF
    if pack: v['pack'] = pack
    if poster:
        im = Image.new('RGB', (160, 90), (90, 150, 60)); bio = io.BytesIO(); im.save(bio, 'JPEG'); pj = bio.getvalue()
        pref = blob(did, pj, 'image/jpeg'); stored[(did, pref['ref']['$link'])] = ('image/jpeg', pj)
        v['poster'] = {'image': pref, 'aspectRatio': {'width': 160, 'height': 90}}
    records[(did, WORLD, rkey)] = ('bafyrei' + rkey.replace('3', 'w') + 'aaaaaaaaaaaaaaaaaaaa', v)     # (as long as a real CID)
    return f'at://{did}/{WORLD}/{rkey}'
OWN = world(T, '3n4own2world2', 'Hilltop by the lake', (64, 32, 64), 'cc-by_4__0', tile=False)
OWN2 = world(T, '3n4own1world1', 'Second hill', (32, 32, 32), 'cc0_1__0')
BY = world(P, '3n4bymeadow22', 'Meadow', (48, 32, 48), 'cc-by_4__0', poster=True)
SA = world(P, '3n4saridge222', 'Ridge', (40, 32, 40), 'cc-by-sa_4__0')
ARR = world(P, '3n4arrkeep222', 'Keep', (56, 32, 56), 'all-rights-reserved')
BIG = world(P, '3n4bigworld22', 'Huge', (16, 16, 16), 'cc0_1__0', big=True)
BAD = world(P, '3n4badfile222', 'Swapped', (16, 32, 16), 'cc0_1__0', bad=True)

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

HANDLES = {T: T_H, P: P_H}
def route(r):
    url = r.request.url
    u = urlparse(url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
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
        return js({'version': 1, 'salt': 'lexicographer.space hide list v1', 'accounts': [], 'tiles': []})
    if u.hostname == 'pds.fakepds.net':
        did = q.get('standin_did'); scope = q.get('standin_scope', '')
        if u.path.endswith('uploadBlob'):
            data = r.request.post_data_buffer or b''
            mime = sniff(data) or 'application/octet-stream'
            uploads.append({'did': did, 'mime': mime, 'len': len(data), 'head': data[:4]})
            if not allows_upload(scope, mime): return js({'error': 'ScopeMissingError', 'message': f'Missing required scope blob:{mime}'}, 403)
            c = raw_cid(data); stored[(did, c)] = (mime, data)
            return js({'blob': {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': mime, 'size': len(data)}})
        if u.path.endswith('putRecord'):
            body = json.loads(r.request.post_data or '{}')
            puts.append({'did': did, 'scope': scope, 'body': body})
            if f'collection={body.get("collection")}' not in scope and f'repo:{body.get("collection")}' not in scope:
                return js({'error': 'ScopeMissingError', 'message': 'Missing required scope'}, 403)
            for ref in blob_refs(body.get('record')):
                got = stored.get((did, ref['ref']['$link']))
                if not got: return js({'error': 'BlobNotFound', 'message': 'Could not find blob'}, 400)
                if got[0] != ref.get('mimeType'): return js({'error': 'InvalidMimeType', 'message': 'Referenced Mimetype does not match stored blob'}, 400)
            cid = 'bafyreiwritten' + body['rkey'][-6:] + 'aaaaaaaaaaaaaaaaaaaa'
            records[(body['repo'], body['collection'], body['rkey'])] = (cid, body['record'])
            return js({'uri': f"at://{body['repo']}/{body['collection']}/{body['rkey']}", 'cid': cid})
        if u.path.endswith('getLatestCommit'): return js({'cid': 'bafyreicommit', 'rev': '3n2juc3idnk2c'})
        if u.path.endswith('getRecord'):
            key = (q.get('repo'), q.get('collection'), q.get('rkey'))
            if key[0] in HANDLES.values(): key = ({v: k for k, v in HANDLES.items()}[key[0]], key[1], key[2])
            got = records.get(key)
            if not got: return js({'error': 'RecordNotFound'}, 400)
            return js({'uri': f"at://{key[0]}/{key[1]}/{key[2]}", 'cid': got[0], 'value': got[1]})
        if u.path.endswith('getBlob'):
            bb = blobs.get((q.get('did'), q.get('cid'))) or (stored.get((q.get('did'), q.get('cid'))) or (None, None))[1]
            if bb is None: return r.fulfill(status=404, headers=cors, body='')
            return r.fulfill(status=200, headers={**cors, 'content-type': 'application/octet-stream'}, body=bb)
        if u.path.endswith('listRecords'):
            repo = q.get('repo'); coll = q.get('collection')
            if repo in HANDLES.values(): repo = {v: k for k, v in HANDLES.items()}[repo]
            listed.append((repo, coll))
            rows = [{'uri': f'at://{d}/{c}/{k}', 'cid': v[0], 'value': v[1]} for (d, c, k), v in records.items() if d == repo and c == coll]
            rows.sort(key=lambda x: x['uri'], reverse=True)
            return js({'records': rows})
        if u.path.endswith('deleteRecord'):
            body = json.loads(r.request.post_data or '{}')
            deletes.append({'did': did, 'body': body})
            records.pop((body.get('repo'), body.get('collection'), body.get('rkey')), None)
            return js({})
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
UPLOADS = ' blob:application/gzip blob:image/jpeg'
def seed(accounts, scope):
    acc = [{'did': d, 'handle': HANDLES[d]} for d in accounts]
    return (f"try {{ if (!sessionStorage.getItem('seeded')) {{ localStorage.setItem('raku-accounts', {json.dumps(json.dumps(acc))});"
            f" localStorage.setItem('raku-account', {json.dumps(json.dumps(accounts[0] if accounts else None))});"
            f" localStorage.setItem('standin-sessions', {json.dumps(json.dumps({d: {'scope': scope} for d in accounts}))});"
            f" sessionStorage.setItem('seeded', '1'); }} }} catch {{}}")
SHEET = '.pane.front .rk-world-dialog'
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark')
        for host in ['https://relay1.us-east.bsky.network/**', 'https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                     'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**']:
            ctx.route(host, route)
        ctx.add_init_script(seed([T], RAKU_GRANT + ' atproto' + UPLOADS))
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
        def go(addr):
            page.fill('.addr', addr); page.press('.addr', 'Enter')
        def world_size():
            f = tileframe()
            return f.evaluate('[_Tile_WorldSizeX(), _Tile_WorldSizeY(), _Tile_WorldSizeZ()]') if f else None
        def opened(dims, timeout=60):
            return wait_for(lambda: world_size() == list(dims), timeout)
        def save_in_game():
            f = tileframe(); box = f.frame_element().bounding_box()
            cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
            f.evaluate("() => { window.focus(); document.getElementById('canvas').focus(); }")
            page.keyboard.press('Escape'); time.sleep(1.2)
            page.mouse.click(cx + 160, cy + 50); time.sleep(1.2)       # Save level... (the name box offers the world's name)
            page.mouse.click(cx, cy + 20); time.sleep(0.8)              # Save (the file is there: "Overwrite existing?")
            page.mouse.click(cx, cy + 20); time.sleep(0.8)              # Overwrite
        def sheet_text(): return page.inner_text(SHEET) if page.is_visible(SHEET) else ''
        def world_puts(): return [p for p in puts if p['body'].get('collection') == WORLD]
        def addr(): return page.input_value('.addr')
        def title(): return page.inner_text('.tab.active .tab-title') if page.query_selector('.tab.active .tab-title') else ''

        page.goto(RAKU + '?loader=' + LOADER); page.wait_for_selector('.addr')
        # ---- your own world, by its address ----
        go(OWN.replace(T, T_H))
        check('a world\'s address opens Thunderbird Blocks in that world (64 x 32 x 64)', opened((64, 32, 64)), str(world_size()))
        check('...the tab keeps the world\'s address', '/cafe.thunderbird.blocks.world/3n4own2world2' in addr(), addr())
        check('...and its title', wait_for(lambda: 'Hilltop by the lake' in page.inner_text('.tabstrip'), 5), page.inner_text('.tabstrip')[:200])
        check('...a record naming no tile opens in Thunderbird Blocks', tileframe() is not None)
        time.sleep(3)
        save_in_game()
        check('saving it in the game: the sheet knows it\'s your world saved again', wait_for(lambda: 'Save “Hilltop by the lake” again to @thunderbird.cafe?' in sheet_text(), 15), sheet_text()[:200])
        check('...its own licence, not asked again', 'Licence: CC BY 4.0' in sheet_text())
        page.click(f'{SHEET} .actions button.primary')
        check('Save: the same record updated', wait_for(lambda: world_puts() and world_puts()[-1]['body']['rkey'] == '3n4own2world2', 20), str([p['body']['rkey'] for p in world_puts()]))
        rec = world_puts()[-1]['body']['record'] if world_puts() else {}
        check('...createdAt kept, updatedAt added, the licence kept, no basedOn', rec.get('createdAt') == '2026-12-07T09:00:00.000Z' and 'updatedAt' in rec
              and rec.get('contentRights', {}).get('license', '').endswith('#cc-by_4__0') and 'basedOn' not in rec, json.dumps(rec)[:300])
        check('...its size is the world\'s', rec.get('size') == {'x': 64, 'y': 32, 'z': 64})
        # "Post it" on the saved sheet (W6, step 5): Raku's post box for that world
        page.click(f'{SHEET} .actions button:text-is("Post it")')
        check('"Post it" after saving opens the post box for the world', wait_for(lambda: page.is_visible('.rk-dialog h2:text-is("Post this world")'), 10)
              and 'played in Thunderbird Blocks' in page.inner_text('.rk-dialog') and 'Hilltop by the lake' in page.inner_text('.rk-dialog'), page.inner_text('.rk-dialog')[:300] if page.is_visible('.rk-dialog') else '')
        page.click('.rk-dialog .actions button:text-is("Cancel")'); time.sleep(0.3)

        # ---- someone else's: CC BY (a copy, credited), CC BY-SA (locked), all rights reserved (no copy) ----
        go(BY)
        check('someone else\'s world opens (48 x 32 x 48), at the tile\'s current version though its record names an older one', opened((48, 32, 48)), str(world_size()))
        time.sleep(3)
        save_in_game()
        check('saving it: a copy of “Meadow”, based on it, crediting its builder', wait_for(lambda: 'Save a copy of “Meadow” to @thunderbird.cafe?' in sheet_text(), 15)
              and 'Based on “Meadow” by @pyxorium.com (CC BY 4.0)' in sheet_text() and 'crediting its builder' in sheet_text(), sheet_text()[:300])
        labels = page.eval_on_selector_all(f'{SHEET} .actions button', 'els => els.map((e) => e.textContent)')
        check('...its button: Save a copy to my account', labels[:1] == ['Save a copy to my account'], str(labels))
        n = len(world_puts())
        page.click(f'{SHEET} .actions button.primary')
        check('...saved: "Copy saved", a new record of your own', wait_for(lambda: len(world_puts()) == n + 1 and 'Copy saved' in sheet_text(), 20), sheet_text()[:200])
        rec = world_puts()[-1]['body']['record']
        check('...naming the world it came from, by address and version (basedOn)', rec.get('basedOn') == {'uri': BY, 'cid': records[(P, WORLD, '3n4bymeadow22')][0]}, str(rec.get('basedOn')))
        check('...in your repo, its own key', world_puts()[-1]['body']['repo'] == T and world_puts()[-1]['body']['rkey'] != '3n4bymeadow22')
        page.keyboard.press('Escape'); time.sleep(0.3)
        go(SA)
        check('a CC BY-SA world opens', opened((40, 32, 40)), str(world_size()))
        time.sleep(3)
        save_in_game()
        check('...its copy\'s licence is locked: CC BY-SA, no choice', wait_for(lambda: 'Copies of a CC BY-SA world stay CC BY-SA.' in sheet_text(), 15)
              and not page.is_visible(f'{SHEET} .rk-world-licences') and not page.is_visible(f'{SHEET} .rk-world-licence button.linkish'), sheet_text()[:300])
        page.click(f'{SHEET} .actions button.primary')
        check('...saved as CC BY-SA, naming it', wait_for(lambda: world_puts()[-1]['body']['record'].get('basedOn', {}).get('uri') == SA, 20)
              and world_puts()[-1]['body']['record']['contentRights']['license'].endswith('#cc-by-sa_4__0'))
        page.keyboard.press('Escape'); time.sleep(0.3)
        n = len(world_puts()); nu = len(uploads)
        go(ARR)
        check('an all-rights-reserved world opens (a visit)', opened((56, 32, 56)), str(world_size()))
        time.sleep(3)
        save_in_game()
        check('...saving it: Raku says plainly it doesn\'t save copies of it', wait_for(lambda: 'Raku doesn’t save copies of this world' in sheet_text(), 15)
              and '“Keep” by @pyxorium.com is All rights reserved' in sheet_text() and 'Your changes stay in the game for this visit.' in sheet_text(), sheet_text()[:300])
        check('...and nothing is uploaded or written', len(world_puts()) == n and len(uploads) == nu)
        page.keyboard.press('Escape'); time.sleep(0.3)

        # ---- too big, a swapped file ----
        fetched = []
        page.on('request', lambda rq: fetched.append(rq.url) if 'getBlob' in rq.url else None)
        go(BIG)
        check('a world past the limits is refused from its record (said plainly)', wait_for(lambda: 'too big to open here' in page.inner_text('.pane.front .tile-status'), 15)
              and '67,108,864 blocks' in page.inner_text('.pane.front .tile-status'), page.inner_text('.pane.front')[:200])
        check('...its file never fetched', not any(records[(P, WORLD, '3n4bigworld22')][1]['world']['ref']['$link'] in u for u in fetched))
        go(BAD)
        check('a file that isn\'t the one its record names is refused', wait_for(lambda: "didn't match its record" in page.inner_text('.pane.front .tile-status'), 15), page.inner_text('.pane.front')[:200])

        # ---- My worlds ----
        # (the row shows the day it was last saved: today, as saved above; Dec 8: the check had Dec 7 written in)
        import datetime
        SAVED_DAY = datetime.datetime.now(datetime.timezone.utc).strftime('%b %-d, %Y')
        page.click('.account-btn'); page.wait_for_selector('.account-menu .acct-worlds')
        page.click('.account-menu .acct-worlds')
        check('"My worlds" in the account menu opens your worlds page', wait_for(lambda: page.is_visible('.pane.front .world-row'), 15) and 'raku:worlds/thunderbird.cafe' in addr(), addr())
        rows = page.eval_on_selector_all('.pane.front .world-row', 'els => els.map((e) => e.innerText)')
        check('...your worlds and your copies, newest first, each with its size, licence and date', len(rows) == 4 and 'My worlds' in page.inner_text('.pane.front h1')
              and any('Hilltop by the lake' in r and f'64 × 32 × 64 blocks · CC BY 4.0 · {SAVED_DAY}' in r for r in rows)
              and sum('A copy of another world' in r for r in rows) == 2, str(rows)[:600])
        tools = page.eval_on_selector_all('.pane.front .world-row[data-rkey="3n4own2world2"] .world-tools button', 'els => els.map((e) => e.textContent)')
        check('...Open, Copy link, Post, Gateways (round 9), Rename, Change licence, Delete', tools == ['Open', 'Copy link', 'Post', 'Gateways', 'Rename', 'Change licence', 'Delete'], str(tools))
        check('...with their pictures (none here: the stand-ins have no posters; the rows still show)', page.is_visible('.pane.front .world-row .world-pic'))
        R = '.pane.front .world-row[data-rkey="3n4own1world1"]'
        page.click(f'{R} .world-tools button:text-is("Rename")'); page.fill(f'{R} .world-edit input', 'Second hill, renamed'); page.click(f'{R} .world-edit button.primary')
        check('Rename writes the title (the same record)', wait_for(lambda: world_puts()[-1]['body']['rkey'] == '3n4own1world1' and world_puts()[-1]['body']['record']['title'] == 'Second hill, renamed'
              and 'Second hill, renamed' in page.inner_text(R), 10))
        page.click(f'{R} .world-tools button:text-is("Change licence")')
        page.click(f'{R} .rk-world-licence-row:nth-of-type(4) input'); page.click(f'{R} .world-edit button.primary')
        check('Change licence writes it', wait_for(lambda: world_puts()[-1]['body']['record']['contentRights']['license'].endswith('#all-rights-reserved') and 'All rights reserved' in page.inner_text(R), 10))
        SAROW = [k for (d, c, k) in records if d == T and c == WORLD and records[(d, c, k)][1].get('basedOn', {}).get('uri') == SA]
        if SAROW:
            S = f'.pane.front .world-row[data-rkey="{SAROW[0]}"]'
            page.click(f'{S} .world-tools button:text-is("Change licence")')
            check('...but a copy of a CC BY-SA world stays CC BY-SA', wait_for(lambda: 'stays CC BY-SA' in page.inner_text(S), 10), page.inner_text(S))
        page.click(f'{R} .world-tools button:text-is("Delete")')
        check('Delete asks once more, saying it can\'t be undone', 'can’t be undone' in page.inner_text(R))
        page.click(f'{R} .world-edit button.danger')
        check('...then deletes the record and the row', wait_for(lambda: deletes and deletes[-1]['body'] == {'repo': T, 'collection': WORLD, 'rkey': '3n4own1world1'} and not page.is_visible(R), 10), str(deletes))
        page.click('.pane.front .world-row[data-rkey="3n4own2world2"] .world-tools button:text-is("Open")')
        check('Open: Thunderbird Blocks with that world, in this tab', opened((64, 32, 64)))
        page.click('button.nav-btn[aria-label="Back"]')
        check('...Back returns to My worlds', wait_for(lambda: page.is_visible('.pane.front .world-row'), 15))

        # ---- someone else's worlds; an account's tiles page links to its worlds ----
        go('raku:tiles/pyxorium.com')
        check('an account\'s tiles page has a Worlds link', wait_for(lambda: page.is_visible('.pane.front .account-worlds'), 15))
        page.click('.pane.front .account-worlds')
        check('...to its worlds page', wait_for(lambda: page.is_visible('.pane.front .world-row'), 15) and "@pyxorium.com's worlds" in page.inner_text('.pane.front h1'))
        tools = page.eval_on_selector_all('.pane.front .world-row[data-rkey="3n4bymeadow22"] .world-tools button', 'els => els.map((e) => e.textContent)')
        check('...someone else\'s worlds: only Open and Copy link', tools == ['Open', 'Copy link'], str(tools))
        check('...each with its picture, checked against its record', wait_for(lambda: page.evaluate("(() => { const i = document.querySelector('.pane.front .world-row[data-rkey=\"3n4bymeadow22\"] .world-pic img'); return !!i && i.complete && i.naturalWidth === 160; })()"), 10))
        check('...no stray words in the rows', 'null' not in page.inner_text('.pane.front .world-list'))
        check('...worlds Raku can\'t open say so (too big)', 'Too big for Raku to open.' in page.inner_text('.pane.front .world-row[data-rkey="3n4bigworld22"]'))
        page.screenshot(path=str(W / 'worlds-page.png'))

        # ---- world posts (W6, step 5): Post from My worlds; the world's card in Tile posts; Play here with that world ----
        go('raku:worlds/thunderbird.cafe')
        Rown = '.pane.front .world-row[data-rkey="3n4own2world2"]'
        wait_for(lambda: page.is_visible(Rown), 15)
        tools = page.eval_on_selector_all(f'{Rown} .world-tools button', 'els => els.map((e) => e.textContent)')
        check('My worlds: Post among your world\'s tools', tools == ['Open', 'Copy link', 'Post', 'Gateways', 'Rename', 'Change licence', 'Delete'], str(tools))
        page.click(f'{Rown} .world-tools button:text-is("Post")')
        check('...it opens the post box for the world', wait_for(lambda: page.is_visible('.rk-dialog h2:text-is("Post this world")'), 10))
        check('...in its own words', 'right in the post, in Thunderbird Blocks' in page.inner_text('.rk-dialog') and '64 × 32 × 64 blocks · CC BY 4.0' in page.inner_text('.rk-dialog'))
        page.fill('.rk-dialog textarea.wp-words', 'My hill by the lake')
        page.click('.rk-dialog .actions button.primary')
        def tposts(): return [p for p in puts if p['body'].get('collection') == 'cafe.thunderbird.tile.post']
        check('Post to Raku writes a tile post: its record the world, its tile Thunderbird Blocks at its current version',
              wait_for(lambda: tposts() and 'Posted to Tile posts' in page.inner_text('.rk-dialog'), 15)
              and tposts()[-1]['body']['record'].get('record') == {'uri': OWN, 'cid': records[(T, WORLD, '3n4own2world2')][0]}
              and tposts()[-1]['body']['record'].get('tile') == {'uri': f'at://{T}/{TILE}/{TB_RKEY}', 'cid': TB_CID}, str(tposts()[-1:])[:400])
        page.click('.rk-dialog .actions button:text-is("See it in Tile posts")')
        WC = '.tp-world-card'
        check('Tile posts shows the world post with the world\'s card', wait_for(lambda: page.is_visible(WC) and 'Hilltop by the lake' in page.inner_text(WC), 20))
        check('...its size and licence, and its builder', wait_for(lambda: '64 × 32 × 64 blocks · CC BY 4.0' in page.inner_text(WC) and 'by @thunderbird.cafe' in page.inner_text(WC), 10), page.inner_text(WC)[:200])
        check('...and the post\'s words', 'My hill by the lake' in page.inner_text('.tile-post'))
        page.click(f'{WC} .tp-play')
        def slotframe():
            for f in page.frames:
                try:
                    if f.url.endswith('.tiles.lex.localhost/') and f.parent_frame and f.parent_frame.frame_element().evaluate('e => !!e.closest(".tp-slot")'): return f
                except Exception: pass
            return None
        check('Play here runs Thunderbird Blocks in the post with that world', wait_for(lambda: slotframe() and slotframe().evaluate('[_Tile_WorldSizeX(), _Tile_WorldSizeY(), _Tile_WorldSizeZ()]') == [64, 32, 64], 60))
        time.sleep(3)
        slotframe().evaluate("""() => { const b = new Uint8Array(64); b[0] = 0x1f; b[1] = 0x8b;
          parent.postMessage({ action: 'tiles-protocol-up-blocks-payload', payload: { kind: 'world-saved', name: 'Hilltop by the lake.cw', bytes: b.buffer, size: { x: 64, y: 32, z: 64 } } }, '*'); }""")
        check('...saving it there: the sheet over Raku\'s window knows it\'s your world', wait_for(lambda: page.is_visible('.stage > .rk-dialog.rk-wide')
              and 'Save “Hilltop by the lake” again' in page.inner_text('.stage > .rk-dialog.rk-wide'), 10))
        page.keyboard.press('Escape'); time.sleep(0.3)
        page.screenshot(path=str(W / 'world-post.png'))

        # ---- round 8 (B4): a world's own pack, over the one this browser remembers ----
        def game_pack():
            return tileframe().evaluate("""() => { try { const t = new TextDecoder().decode(CCFS.readFile('options.txt'));
              const l = t.split('\\n').find((x) => x.startsWith('defaulttexpack=')); return l ? l.slice(15).trim() : null; } catch (e) { return 'unreadable'; } }""")
        # (two more of your worlds, added only now so My worlds above lists the four it expects)
        SNOW = world(T, '3n4snowhill22', 'Snow hill', (24, 32, 24), 'cc0_1__0', pack={'$type': f'{WORLD}#builtInPack', 'name': 'winter'})
        ODD = world(T, '3n4oddpack222', 'Odd pack', (20, 32, 20), 'cc0_1__0', pack={'$type': 'cafe.thunderbird.blocks.pack#ref', 'uri': 'at://x/y/z'})
        page.evaluate("localStorage.setItem('raku-blocks-pack', 'storybook')")
        go(SNOW.replace(T, T_H))
        check('a world whose record names Winter opens (24 x 32 x 24)', opened((24, 32, 24)), str(world_size()))
        check('...in Winter, over the Storybook this browser remembers (the world\'s own pack wins)', game_pack() == 'Winter.zip', str(game_pack()))
        time.sleep(3)
        save_in_game()
        check('...saving it again: the sheet knows it', wait_for(lambda: 'Save “Snow hill” again to @thunderbird.cafe?' in sheet_text(), 15), sheet_text()[:200])
        page.click(f'{SHEET} .actions button.primary')
        check('...the same record, still naming Winter', wait_for(lambda: world_puts() and world_puts()[-1]['body']['rkey'] == '3n4snowhill22', 20)
              and world_puts()[-1]['body']['record'].get('pack') == {'$type': f'{WORLD}#builtInPack', 'name': 'winter'}, str(world_puts()[-1:])[:300])
        page.keyboard.press('Escape'); time.sleep(0.3)
        go(ODD.replace(T, T_H))
        check('a world naming a pack Raku doesn\'t know yet (a later union member) still opens', opened((20, 32, 20)), str(world_size()))
        check('...in the pack this browser remembers (Storybook)', game_pack() == 'Storybook.zip', str(game_pack()))

        # ---- Dec 7 (round 8 live test): a world's own link (#t=…, as shared or after a reload) opens the world ----
        from urllib.parse import quote
        page.goto(RAKU + '?loader=' + LOADER + '#t=' + quote(SNOW, safe='') + '&a=0'); page.wait_for_selector('.addr')
        check("a world's #t= link opens the world itself (not a new tab)", opened((24, 32, 24)), str(world_size()))
        check('...in its own pack, Winter', game_pack() == 'Winter.zip', str(game_pack()))
        page.reload(); page.wait_for_selector('.addr')
        check('...and a reload keeps it', opened((24, 32, 24)), str(world_size()))
        check('none of it on the Messages pill', not page.is_visible('.pane.front .panel-pill'))
        check('no errors on the page', not errs, str(errs)[:300])
        ctx.close(); b.close()
finally:
    servers.terminate(); replica.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
