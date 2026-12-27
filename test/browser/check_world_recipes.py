# Rolled worlds' recipes (Mandala Blocks stage 4, claude/mandala-blocks-notes.md, S4-1 to S4-5), in a browser: the real
# Mandala Blocks and Thunderbird Blocks tiles run in Raku through a replica of the tile loading server, with a stand-in
# account server (as check_world_open.py's) and Mandala worlds rolled by the tile's own generator (mandala.js).
# Checked (S4-3, one rule: the tile's recipe when it sends one, otherwise the record's own):
#   - Mandala Blocks' start walked into and saved: the record carries the recipe (the lexicon's #recipe), its pack
#     (mandala) and its tile; saved again in the game: the same record, the recipe still there;
#   - your own rolled world opened from its record (the tile sends no recipe for a world it was handed): Save and
#     Save as a new world both keep the record's recipe;
#   - someone else's CC0 rolled world: the copy names it (basedOn) and carries its recipe;
#   - while visiting someone else's world, a new world rolled in the tile (New world, a typed seed, Walk in) and saved:
#     a new world of your own (no basedOn, no copy wording), with the new roll's recipe;
#   - a rolled world whose record names Thunderbird Blocks, opened and saved there: its recipe kept, its tile now
#     Thunderbird Blocks;
#   - a recipe that fails Raku's checks (a seed past the tile's range): the world saves, without a recipe;
# and the line (S4-4): My worlds shows "Petal garden · 8 points · Jade · seed 77" and the others, "Rolled by maze v1 ·
# seed 9" for a generator Raku doesn't know, nothing for a world that wasn't rolled; a world post's card shows the line
# (and a post of a world that wasn't rolled shows none); no errors.
#
# Usage: python3 test/browser/check_world_recipes.py <work folder> <tiles-loading-server folder> <Thunderbird Blocks tile folder>
#          <Mandala Blocks tile folder> <blocks-tiles mandala folder (mandala.js)>
#   (as check_world_save.py; the tiles: C:\thunderbird-cafe\thunderbird-blocks\tiles\thunderbird and tiles\mandala)
import base64, gzip, hashlib, json, os, shutil, struct, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
TB = Path(sys.argv[3]).resolve()
MB = Path(sys.argv[4]).resolve()
GEN = Path(sys.argv[5]).resolve() / 'mandala.js'
RAKU_SRC = Path(__file__).resolve().parents[2]
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
T = 'did:plc:6vxjigxrqizmbo56gojxico3'; T_H = 'thunderbird.cafe'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_H = 'pyxorium.com'
TILE = 'ing.dasl.masl'
TB_RKEY = '3n3zem5m6qktq'; TB_CID = 'bafyreithunderbirdblockstest'
MB_RKEY = '3n4mandalatst'; MB_CID = 'bafyreimandalablockstestcopy'
WORLD = 'cafe.thunderbird.blocks.world'
RAKU_GRANT = ('repo?collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.sevenup.match'
              '&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.tile.comment&collection=cafe.thunderbird.tile.vote'
              '&collection=cafe.thunderbird.cosmicjunkyard.run&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.contagion.game'
              '&collection=cafe.thunderbird.blocks.world rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=*')
UPLOADS = ' blob:application/gzip blob:image/jpeg'

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
blobs = {}
def blob(did, data, ctype='application/octet-stream'):
    c = raw_cid(data); blobs[(did, c)] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': ctype, 'size': len(data)}
records = {}
for rkey, cid, folder in [(TB_RKEY, TB_CID, TB), (MB_RKEY, MB_CID, MB)]:
    man = json.loads((folder / 'manifest.json').read_text())
    for path, r in man['resources'].items():
        r['src'] = blob(T, (folder / ('index.html' if path == '/' else path.lstrip('/'))).read_bytes())
    records[(T, TILE, rkey)] = (cid, {'$type': TILE, 'tile': man})
TB_REF = {'uri': f'at://{T}/{TILE}/{TB_RKEY}', 'cid': TB_CID}
MB_REF = {'uri': f'at://{T}/{TILE}/{MB_RKEY}', 'cid': MB_CID}

# ---- the stand-in account server (as check_world_open.py's) ----
stored = {}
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

# ---- the worlds: three rolled by Mandala Blocks' own generator, two that weren't rolled ----
R_OWN = {'generator': 'mandala', 'version': 1, 'seed': 77, 'choices': {'family': 'garden', 'points': 8, 'palette': 'jade'}}
R_THEIRS = {'generator': 'mandala', 'version': 1, 'seed': 4417, 'choices': {'family': 'lotus', 'points': 12, 'palette': 'sunset'}}
R_INTB = {'generator': 'mandala', 'version': 1, 'seed': 901, 'choices': {'family': 'starfort', 'points': 6, 'palette': 'snow'}}
START = {'generator': 'mandala', 'version': 1, 'seed': 4422, 'choices': {'family': 'rivers', 'points': 8, 'palette': 'desert'}}
rolled = json.loads(subprocess.run(['node', '--input-type=module', '-e', f"""
import {{ roll }} from {json.dumps(GEN.as_uri())};
const out = {{}};
for (const [k, r] of Object.entries({json.dumps({'own': R_OWN, 'theirs': R_THEIRS, 'intb': R_INTB})})) out[k] = Buffer.from(roll(r).cw).toString('base64');
console.log(JSON.stringify(out));"""], capture_output=True, text=True, check=True).stdout)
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
def world(did, rkey, title, data, dims, lic, tile, recipe=None, pack=None):
    ref = blob(did, data, 'application/gzip'); stored[(did, ref['ref']['$link'])] = ('application/gzip', data)
    v = {'$type': WORLD, 'title': title, 'world': ref, 'size': {'x': dims[0], 'y': dims[1], 'z': dims[2]},
         'contentRights': {'license': LIC + lic}, 'tile': tile}
    if pack: v['pack'] = pack
    if recipe: v['recipe'] = recipe
    v['createdAt'] = '2026-12-08T09:00:00.000Z'
    records[(did, WORLD, rkey)] = ('bafyrei' + rkey.replace('3', 'w') + 'aaaaaaaaaaaaaaaaaaaa', v)
    return f'at://{did}/{WORLD}/{rkey}'
MPACK = {'$type': f'{WORLD}#builtInPack', 'name': 'mandala'}
OWN = world(T, '3n4ownrollaa2', 'Garden of seventy-seven', base64.b64decode(rolled['own']), (256, 64, 256), 'cc-by_4__0', MB_REF, R_OWN, MPACK)
THEIRS = world(P, '3n4theirrolla', 'Sunset lotus', base64.b64decode(rolled['theirs']), (256, 64, 256), 'cc0_1__0', MB_REF, R_THEIRS, MPACK)
INTB = world(T, '3n4intbrolla2', 'Snow fort', base64.b64decode(rolled['intb']), (256, 64, 256), 'cc0_1__0', TB_REF, R_INTB)
UNK = world(T, '3n4unkgenaaa2', 'A maze', cw(32, 32, 32), (32, 32, 32), 'cc0_1__0', TB_REF, {'generator': 'maze', 'version': 1, 'seed': 9, 'choices': {'size': 'small'}})
PLAIN = world(T, '3n4plainwldaa', 'Plain hill', cw(48, 32, 48), (48, 32, 48), 'cc0_1__0', TB_REF)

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
        if u.path.endswith('getProfile') or u.path.endswith('getProfiles'):
            a = q.get('actor') or q.get('actors')
            return js({'did': a, 'handle': HANDLES.get(a, T_H), 'labels': []})
        return js({})
    if u.hostname == 'lexicographer.space' and u.path == '/hidden-tiles.json':
        return js({'version': 1, 'salt': 'lexicographer.space hide list v1', 'accounts': [], 'tiles': []})
    if u.hostname == 'pds.fakepds.net':
        did = q.get('standin_did'); scope = q.get('standin_scope', '')
        if u.path.endswith('uploadBlob'):
            data = r.request.post_data_buffer or b''
            mime = sniff(data) or 'application/octet-stream'
            uploads.append({'did': did, 'mime': mime, 'len': len(data)})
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
SHEET = '.pane.front .rk-world-dialog'
MB_URI = f'at://{T_H}/{TILE}/{MB_RKEY}'

try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark')
        for host in ['https://relay1.us-east.bsky.network/**', 'https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**',
                     'https://lexicographer.space/**', 'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**']:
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
        def go(addr): page.fill('.addr', addr); page.press('.addr', 'Enter')
        def world_size():
            f = tileframe()
            return f.evaluate('[_Tile_WorldSizeX(), _Tile_WorldSizeY(), _Tile_WorldSizeZ()]') if f else None
        def roll_state():
            f = tileframe()
            return f.evaluate('Module.tileRoll ? Module.tileRoll.state() : null') if f else None
        def save_in_game():
            # the game's own save of the world it has open (as Save level does; check_roll.py's way)
            tileframe().evaluate('Module._Tile_SaveWorld()')
        def sheet_text(): return page.inner_text(SHEET) if page.is_visible(SHEET) else ''
        def world_puts(): return [p for p in puts if p['body'].get('collection') == WORLD]
        def last(): return world_puts()[-1]['body'] if world_puts() else {}
        def close_sheet():
            if page.is_visible(SHEET): page.keyboard.press('Escape'); time.sleep(0.4)

        page.goto(RAKU + '?loader=' + LOADER); page.wait_for_selector('.addr')

        # ---- 1. Mandala Blocks' start, walked into and saved: the record carries the recipe ----
        go(MB_URI)
        check('Mandala Blocks runs in Raku (its start: 4422 seen from above)', wait_for(lambda: (roll_state() or {}).get('shown') == START and not roll_state()['busy'], 90), str(roll_state()))
        time.sleep(2)
        tileframe().evaluate('Module.tileRoll.walkIn()'); time.sleep(1.5)
        check('...Walk in: the world it rolled, with its recipe', (roll_state() or {}).get('recipe') == START, str(roll_state()))
        save_in_game()
        check('saved in the game: Raku\'s sheet, a new world', wait_for(lambda: 'Save this world to @thunderbird.cafe?' in sheet_text(), 20), sheet_text()[:200])
        check('...titled from the game\'s file name (the recipe in words)', page.input_value(f'{SHEET} input.rk-world-title').startswith('Rivers - 8 points - Desert stone - seed 4422'),
              page.input_value(f'{SHEET} input.rk-world-title'))
        page.click(f'{SHEET} .rk-world-licences:not(.rk-world-who) .rk-world-licence-row:nth-of-type(1) input'); time.sleep(0.2)
        n = len(world_puts())
        page.click(f'{SHEET} .actions button.primary')
        check('...saved: one record', wait_for(lambda: len(world_puts()) == n + 1 and 'World saved' in sheet_text(), 30), sheet_text()[:200])
        rec = last().get('record', {})
        first_rkey = last().get('rkey')
        check('...its recipe, as the lexicon has it (S4-1)', rec.get('recipe') == START, json.dumps(rec.get('recipe')))
        check('...its pack: mandala (S4-2)', rec.get('pack') == MPACK, json.dumps(rec.get('pack')))
        check('...its tile: Mandala Blocks', rec.get('tile') == MB_REF, json.dumps(rec.get('tile')))
        check('...the recipe after lastGateway, before createdAt (the lexicon\'s order)', list(rec).index('recipe') < list(rec).index('createdAt'), str(list(rec)))
        page.click(f'{SHEET} .actions button.primary'); time.sleep(2.2)
        save_in_game()
        check('saved again in the game: the sheet knows it', wait_for(lambda: 'again to @thunderbird.cafe?' in sheet_text(), 20), sheet_text()[:200])
        page.click(f'{SHEET} .actions button.primary')
        check('...Save: the same record, the recipe still there', wait_for(lambda: len(world_puts()) == n + 2, 30)
              and last().get('rkey') == first_rkey and last()['record'].get('recipe') == START, json.dumps(last().get('record', {}).get('recipe')))
        close_sheet()

        # ---- 2. your own rolled world opened from its record: the tile sends no recipe; the record's is kept ----
        go(OWN.replace(T, T_H))
        check('your rolled world opens in Mandala Blocks (the tile its record names)', wait_for(lambda: world_size() == [256, 64, 256] and roll_state() and roll_state()['recipe'] is None
              and not roll_state()['shown'], 90) or wait_for(lambda: world_size() == [256, 64, 256] and roll_state() and roll_state()['recipe'] is None, 5), str(roll_state()))
        time.sleep(3)
        save_in_game()
        check('...saved in the game: your world saved again', wait_for(lambda: 'Save “Garden of seventy-seven” again' in sheet_text(), 20), sheet_text()[:200])
        n = len(world_puts())
        page.click(f'{SHEET} .actions button.primary')
        check('...Save: the same record, the record\'s own recipe kept (S4-3)', wait_for(lambda: len(world_puts()) == n + 1, 30)
              and last().get('rkey') == '3n4ownrollaa2' and last()['record'].get('recipe') == R_OWN, json.dumps(last().get('record', {}).get('recipe')))
        page.click(f'{SHEET} .actions button.primary'); time.sleep(2.2)
        save_in_game()
        wait_for(lambda: page.is_visible(f'{SHEET} .actions button:text-is("Save as a new world")'), 20)
        page.click(f'{SHEET} .actions button:text-is("Save as a new world")')
        check('...Save as a new world: another record, the recipe kept too', wait_for(lambda: len(world_puts()) == n + 2, 30)
              and last().get('rkey') != '3n4ownrollaa2' and last()['record'].get('recipe') == R_OWN, json.dumps(last().get('record', {}).get('recipe')))
        close_sheet()

        # ---- 3. someone else's CC0 rolled world: the copy carries its recipe ----
        go(THEIRS)
        check('someone else\'s rolled world opens in Mandala Blocks', wait_for(lambda: world_size() == [256, 64, 256] and roll_state() and roll_state()['recipe'] is None, 90), str(roll_state()))
        time.sleep(3)
        save_in_game()
        check('...saved: a copy of “Sunset lotus”', wait_for(lambda: 'Save a copy of “Sunset lotus”' in sheet_text(), 20), sheet_text()[:200])
        n = len(world_puts())
        page.click(f'{SHEET} .actions button.primary')
        check('...the copy names it and carries its recipe (S4-3)', wait_for(lambda: len(world_puts()) == n + 1, 30)
              and last()['record'].get('basedOn', {}).get('uri') == THEIRS and last()['record'].get('recipe') == R_THEIRS, json.dumps(last().get('record', {}))[:300])
        close_sheet()

        # ---- 4. in their world (opened afresh: saving the copy made the tab's world your copy), a new world rolled in the
        # tile and saved is a new world of your own, not a copy of theirs ----
        go(OWN.replace(T, T_H)); wait_for(lambda: tileframe() and world_size() == [256, 64, 256], 60)
        go(THEIRS)
        check('their world opened afresh', wait_for(lambda: world_size() == [256, 64, 256] and roll_state() and roll_state()['recipe'] is None
              and 'Sunset lotus' in page.inner_text('.tabstrip'), 90), str(roll_state()))
        time.sleep(3)
        tileframe().evaluate('Module._Tile_TestRollEnter()')
        wait_for(lambda: roll_state()['shown'] and not roll_state()['busy'], 30)
        tileframe().evaluate("Module.tileRoll.seed('31337')")
        rolled_now = wait_for(lambda: (roll_state()['shown'] if roll_state()['shown'] and roll_state()['shown'].get('seed') == 31337 and not roll_state()['busy'] else None), 30)
        tileframe().evaluate('Module.tileRoll.walkIn()'); time.sleep(1.5)
        check('New world in their world, seed 31337, Walk in: the tile holds the new roll\'s recipe', rolled_now and roll_state()['recipe'] == rolled_now, str(roll_state()))
        save_in_game()
        check('...saved: a new world of your own, not a copy of theirs', wait_for(lambda: 'Save this world to @thunderbird.cafe?' in sheet_text(), 20)
              and 'Based on' not in sheet_text(), sheet_text()[:300])
        if page.is_visible(f'{SHEET} .rk-world-licences:not(.rk-world-who)'): page.click(f'{SHEET} .rk-world-licences:not(.rk-world-who) .rk-world-licence-row:nth-of-type(1) input'); time.sleep(0.2)
        n = len(world_puts())
        page.click(f'{SHEET} .actions button.primary')
        check('...its record: the new recipe, no basedOn', wait_for(lambda: len(world_puts()) == n + 1, 30)
              and last()['record'].get('recipe') == rolled_now and 'basedOn' not in last()['record'], json.dumps(last().get('record', {}))[:300])
        close_sheet()

        # ---- 5. a rolled world whose record names Thunderbird Blocks, opened and saved there ----
        go(INTB.replace(T, T_H))
        check('a rolled world naming Thunderbird Blocks opens there', wait_for(lambda: world_size() == [256, 64, 256] and roll_state() is None, 90), f'{world_size()} {roll_state()}')
        time.sleep(3)
        save_in_game()
        check('...saved in Thunderbird Blocks: your world saved again', wait_for(lambda: 'Save “Snow fort” again' in sheet_text(), 20), sheet_text()[:200])
        n = len(world_puts())
        page.click(f'{SHEET} .actions button.primary')
        check('...its recipe kept (S4-3), its tile Thunderbird Blocks', wait_for(lambda: len(world_puts()) == n + 1, 30)
              and last()['record'].get('recipe') == R_INTB and last()['record'].get('tile') == TB_REF, json.dumps(last().get('record', {}))[:300])
        close_sheet()

        # ---- 6. a recipe that fails Raku's checks: the world saves without it ----
        time.sleep(2.2)
        tileframe().evaluate("""() => { const b = new Uint8Array(64); b[0] = 0x1f; b[1] = 0x8b;
          parent.postMessage({ action: 'tiles-protocol-up-blocks-payload', payload: { kind: 'world-saved', name: 'odd.cw', bytes: b.buffer, size: { x: 9, y: 9, z: 9 },
            recipe: { generator: 'mandala', version: 1, seed: 2147483648, choices: { family: 'rivers' } } } }, '*'); }""")
        check('a world whose recipe is out of range: the sheet still offers to save it', wait_for(lambda: 'Save' in sheet_text(), 15), sheet_text()[:200])
        n = len(world_puts())
        page.click(f'{SHEET} .actions button.primary')
        check('...saved, with no recipe', wait_for(lambda: len(world_puts()) == n + 1, 30) and 'recipe' not in last()['record'], json.dumps(last().get('record', {}))[:300])
        close_sheet()

        # ---- 7. the line (S4-4): My worlds ----
        go('raku:worlds/thunderbird.cafe')
        ROW = lambda k: f'.pane.front .world-row[data-rkey="{k}"]'
        wait_for(lambda: page.is_visible(ROW('3n4ownrollaa2')), 20)
        line = lambda k: page.inner_text(f'{ROW(k)} .world-recipe') if page.query_selector(f'{ROW(k)} .world-recipe') else None
        check('My worlds: your rolled world\'s line in its own words', line('3n4ownrollaa2') == 'Petal garden · 8 points · Jade · seed 77', str(line('3n4ownrollaa2')))
        check('...the start you saved: "Rivers · 8 points · Desert stone · seed 4422"', line(first_rkey) == 'Rivers · 8 points · Desert stone · seed 4422', str(line(first_rkey)))
        check('...the world saved from Thunderbird Blocks keeps its line', line('3n4intbrolla2') == 'Star fort · 6 points · Snow · seed 901', str(line('3n4intbrolla2')))
        check('...a generator Raku doesn\'t know: "Rolled by maze v1 · seed 9"', line('3n4unkgenaaa2') == 'Rolled by maze v1 · seed 9', str(line('3n4unkgenaaa2')))
        check('...a world that wasn\'t rolled: no line', page.is_visible(ROW('3n4plainwldaa')) and line('3n4plainwldaa') is None)
        color = page.evaluate(f"(() => {{ const a = document.querySelector('{ROW('3n4ownrollaa2')} .world-recipe'), b = document.querySelector('{ROW('3n4ownrollaa2')} .world-facts'); return a && b ? [getComputedStyle(a).color, getComputedStyle(b).color] : null; }})()")
        check('...in the facts\' own quiet style', color and color[0] == color[1], str(color))
        page.screenshot(path=str(W / 'recipe-my-worlds.png'))

        # ---- 8. the line on a world post's card ----
        def post_world(k, words):
            page.click(f'{ROW(k)} .world-tools button:text-is("Post")')
            wait_for(lambda: page.is_visible('.rk-dialog h2:text-is("Post this world")'), 10)
            page.fill('.rk-dialog textarea.wp-words', words)
            page.click('.rk-dialog .actions button.primary')
            return wait_for(lambda: 'Posted to Tile posts' in page.inner_text('.rk-dialog'), 15)
        def dialog_text(): return page.inner_text('.rk-dialog') if page.query_selector('.rk-dialog') else ''
        page.click(f'{ROW("3n4ownrollaa2")} .world-tools button:text-is("Post")')
        check('the post box names the tile that plays it: "right in the post, in Mandala Blocks"', wait_for(lambda: 'right in the post, in Mandala Blocks.' in dialog_text(), 10), dialog_text()[:300])
        page.click('.rk-dialog .actions button:text-is("Cancel")'); time.sleep(0.3)
        check('Post your rolled world from My worlds', post_world('3n4ownrollaa2', 'A garden I rolled'), dialog_text()[:400])
        page.click('.rk-dialog .actions button:text-is("See it in Tile posts")')
        WC = '.tp-world-card'
        def card_with(title): return page.evaluate(f"""(() => {{ const c = [...document.querySelectorAll('{WC}')].find((e) => e.innerText.includes({json.dumps(title)}));
          return c ? {{ recipe: c.querySelector('.card-recipe')?.textContent || '', shown: !!c.querySelector('.card-recipe') && c.querySelector('.card-recipe').offsetParent !== null, text: c.innerText }} : null; }})()""")
        got = wait_for(lambda: (card_with('Garden of seventy-seven') or {}).get('recipe') and card_with('Garden of seventy-seven'), 20)
        check('the world post\'s card: its recipe line', got and got['recipe'] == 'Petal garden · 8 points · Jade · seed 77' and got['shown'], json.dumps(got)[:300])
        check('...beside its size and licence', got and '256 × 64 × 256 blocks · CC BY 4.0' in got['text'], json.dumps(got)[:300])
        page.screenshot(path=str(W / 'recipe-world-post.png'))
        go('raku:worlds/thunderbird.cafe'); wait_for(lambda: page.is_visible(ROW('3n4plainwldaa')), 20)
        check('Post a world that wasn\'t rolled', post_world('3n4plainwldaa', 'Just a hill'), dialog_text()[:400])
        page.click('.rk-dialog .actions button:text-is("See it in Tile posts")')
        got = wait_for(lambda: card_with('Plain hill') and '48 × 32 × 48' in card_with('Plain hill')['text'] and card_with('Plain hill'), 20)
        check('...its card has no recipe line', got and got['recipe'] == '' and not got['shown'], json.dumps(got)[:300])
        check('none of it on the Messages pill', not page.is_visible('.pane.front .panel-pill'))
        check('no errors on the page', not errs, str(errs)[:300])
        b.close()
finally:
    servers.terminate(); replica.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
