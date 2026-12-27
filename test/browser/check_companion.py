# Dango Blocks in Raku with the account's own Atmochi pet (claude/dango-blocks-plan.md, stage 4), in a browser: the real
# Dango Blocks and Thunderbird Blocks tiles run in Raku through a replica of the tile loading server, with a stand-in
# account server holding two real pets' records. Checked:
#   - opened at its own address: the pet is there and its home is rolled from its hatch date and colour; nothing is marked
#     on the Messages pill;
#   - the home saved: the record carries home, the recipe and the colour's pack; saved again: the same record, still home;
#     "Save as a new world": an ordinary world;
#   - opened again: the saved home comes back, from above, and saves back into its own record; Post still posts the tile;
#   - the pet turned off in the game stays off the next time, and on again;
#   - a gateway into a Thunderbird Blocks world stays in Dango Blocks, the pet with it; saved there it keeps naming
#     Thunderbird Blocks, until it holds a block only Dango Blocks has; opened at its own address it opens in its own tile;
#   - no pet, "Character in tiles" Off, signed out, or the same files published by someone else: no pet;
#   - someone else's home, visited: not opened as yours, and a copy isn't a home; an unreadable pet: Raku says so;
#   - Play here in a post: the pet too;
#   - another account chosen while the tile is open: its pet offered, with Reload.
# Round 2 (Dec 27 2026):
#   - the picture of the pet's room, from the tile Atmochi publishes: in your own home, in someone else's (their room), through
#     a gateway; none: our own dango, and a picture that can't be had never keeps the game from starting;
#   - "Character in tiles" Off: the line, in Raku's own message line and not over the game; none for an account with no pet or a
#     pet switched off in the game; gone once the setting changes;
#   - My worlds: the home marked, public and private, and "Make this my home"; Dango Blocks then opens that world; a visitor
#     sees none of it;
#   - the pack remembered for each game.
#
# Usage: python3 test/browser/check_companion.py <work folder> <tiles-loading-server folder> <Thunderbird Blocks tile folder>
#          <Dango Blocks tile folder> <test-pets.js>
#   (test-pets.js: C:\thunderbird-cafe\thunderbird-blocks\build\page-dango\test-pets.js; Atmochi's art, so not in a repo)
import base64, gzip, hashlib, json, os, shutil, struct, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
TB = Path(sys.argv[3]).resolve()
DB = Path(sys.argv[4]).resolve()
PETS = json.loads(Path(sys.argv[5]).read_text().split('window.TEST_PETS =', 1)[1].strip().rstrip(';'))
RAKU_SRC = Path(__file__).resolve().parents[2]
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
T = 'did:plc:6vxjigxrqizmbo56gojxico3'; T_H = 'thunderbird.cafe'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_H = 'pyxorium.com'
TILE = 'ing.dasl.masl'
TB_RKEY = '3n3zem5m6qktq'; TB_CID = 'bafyreithunderbirdblockstest'
DB_RKEY = '3n4dangotstaa'; DB_CID = 'bafyreidangoblockstestcopy'
N = 'did:plc:joer5rzmwgec3dkr4srfmq45'; N_H = 'thunderbirdwine.bsky.social'      # no pet
PET = 'dev.arigonzalez.atmochi.pet'; ROOM = 'dev.arigonzalez.atmochi.room'
WORLD = 'cafe.thunderbird.blocks.world'
RAKU_GRANT = ('repo?collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.sevenup.match'
              '&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.tile.comment&collection=cafe.thunderbird.tile.vote'
              '&collection=cafe.thunderbird.cosmicjunkyard.run&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.contagion.game'
              '&collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=*')
UPLOADS = ' blob:application/gzip blob:image/jpeg'

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
blobs = {}
def blob(did, data, ctype='application/octet-stream'):
    c = raw_cid(data); blobs[(did, c)] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': ctype, 'size': len(data)}
records = {}
for who, rkey, cid, folder in [(T, TB_RKEY, TB_CID, TB), (T, DB_RKEY, DB_CID, DB), (P, DB_RKEY, DB_CID, DB)]:   # the last: the same files published by someone else
    man = json.loads((folder / 'manifest.json').read_text())
    for path, r in man['resources'].items():
        r['src'] = blob(who, (folder / ('index.html' if path == '/' else path.lstrip('/'))).read_bytes())
    records[(who, TILE, rkey)] = (cid, {'$type': TILE, 'tile': man})
TB_REF = {'uri': f'at://{T}/{TILE}/{TB_RKEY}', 'cid': TB_CID}
DB_REF = {'uri': f'at://{T}/{TILE}/{DB_RKEY}', 'cid': DB_CID}

# ---- the stand-in account server (as check_world_open.py's) ----
stored = {}
uploads, puts, deletes, listed, asked = [], [], [], [], []
spaces = {}                     # an account's private spaces: address -> { (collection, key): record }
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

# ---- the pets (their real records, with the sheet as a blob) and two worlds ----
def pet_records(did, k):
    p = PETS[k]; v = json.loads(json.dumps(p['pet']))
    v['spriteSheet']['spriteSheet'] = blob(did, base64.b64decode(p['sheet']), 'image/png')
    records[(did, PET, 'self')] = ('bafyreipetaaaaaaaaaaaaaaaaaaa', v)
    records[(did, ROOM, 'self')] = ('bafyreiroomaaaaaaaaaaaaaaaaaa', p['room'])
pet_records(T, 'popcorn'); pet_records(P, 'genmaicha')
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
# a world with one gateway (three portal panes high, two wide) leading into a Thunderbird Blocks world
GATE = {'min': [20, 12, 24], 'max': [21, 14, 24]}
def gated():
    raw = bytearray(gzip.decompress(cw(48, 32, 48)))
    at = raw.index(b'BlockArray') + 10 + 4
    for x in (20, 21):
        for y in (12, 13, 14): raw[at + (y * 48 + 24) * 48 + x] = 68
    return gzip.compress(bytes(raw), mtime=0)
PACKS = lambda n: {'$type': f'{WORLD}#builtInPack', 'name': n}
HALL = world(T, '3n4gatehallaa', 'Gate hall', gated(), (48, 32, 48), 'cc0_1__0', DB_REF, None, PACKS('dango-mint'))
HILL = world(T, '3n4plainwldaa', 'Plain hill', cw(40, 32, 40), (40, 32, 40), 'cc0_1__0', TB_REF, None, PACKS('storybook'))
SIGN = 'cafe.thunderbird.way.signpost'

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

HANDLES = {T: T_H, P: P_H, N: N_H}
broken = set()                  # (collection) whose reads fail for now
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
        if '/com.atproto.space.' in u.path:
            m = u.path.rsplit('.', 1)[1]; body = json.loads(r.request.post_data or '{}') if m in ('putRecord', 'createSpace') else {}
            if m == 'createSpace': return js({'error': 'SpaceAlreadyExists', 'message': 'there'}, 400)
            if m == 'putRecord':
                spaces.setdefault(body['space'], {})[(body['collection'], body['rkey'])] = body['record']
                return js({'uri': f"{body['space']}/{did}/{body['collection']}/{body['rkey']}", 'cid': 'bafyreispacewritten'})
            here = spaces.get(q.get('space'), {})
            if m == 'listRecords': return js({'records': [{'collection': c, 'rkey': k, 'cid': 'bafyreispace', 'value': v} for (c, k), v in here.items() if c == q.get('collection')]})
            if m == 'getRecord':
                v = here.get((q.get('collection'), q.get('rkey')))
                return js({'uri': 'x', 'cid': 'bafyreispace', 'value': v}) if v else js({'error': 'RecordNotFound'}, 400)
            if m == 'getBlob':
                got = stored.get((did, q.get('cid')))
                return r.fulfill(status=200, headers=cors, body=got[1]) if got else js({'error': 'BlobNotFound'}, 400)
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
            now = records.get((body['repo'], body['collection'], body['rkey']))
            if body.get('swapRecord') and (now or [None])[0] != body['swapRecord']: return js({'error': 'InvalidSwap', 'message': 'changed'}, 400)
            for ref in blob_refs(body.get('record')):
                got = stored.get((did, ref['ref']['$link']))
                if not got: return js({'error': 'BlobNotFound', 'message': 'Could not find blob'}, 400)
                if got[0] != ref.get('mimeType'): return js({'error': 'InvalidMimeType', 'message': 'Referenced Mimetype does not match stored blob'}, 400)
            cid = 'bafyreiwritten' + body['rkey'][-6:] + format(len(puts), '04d').translate(str.maketrans('0189', 'wxyz')) + 'aaaaaaaaaaaaaaaa'
            records[(body['repo'], body['collection'], body['rkey'])] = (cid, body['record'])
            return js({'uri': f"at://{body['repo']}/{body['collection']}/{body['rkey']}", 'cid': cid})
        if u.path.endswith('getLatestCommit'): return js({'cid': 'bafyreicommit', 'rev': '3n2juc3idnk2c'})
        if u.path.endswith('getRecord'):
            key = (q.get('repo'), q.get('collection'), q.get('rkey'))
            if key[0] in HANDLES.values(): key = ({v: k for k, v in HANDLES.items()}[key[0]], key[1], key[2])
            if key[1] in broken: return js({'error': 'InternalServerError'}, 500)
            got = records.get(key)
            if not got: return js({'error': 'RecordNotFound'}, 400)
            return js({'uri': f"at://{key[0]}/{key[1]}/{key[2]}", 'cid': got[0], 'value': got[1]})
        if u.path.endswith('getBlob'):
            asked.append((q.get('did'), q.get('cid')))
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
ACCT = '.account-btn'
DB_URI = f'at://{T_H}/{TILE}/{DB_RKEY}'

try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark')
        for host in ['https://relay1.us-east.bsky.network/**', 'https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**',
                     'https://lexicographer.space/**', 'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**']:
            ctx.route(host, route)
        ctx.add_init_script(seed([T, P, N], RAKU_GRANT + ' atproto' + UPLOADS))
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

        def state(): return roll_state() or {}
        def pet():
            f = tileframe()
            return f.evaluate('Module.tilePet ? Module.tilePet.state() : null') if f else None
        def fresh(addr):               # (a new load even when the address is the one shown)
            page.goto('about:blank'); page.goto(RAKU + '?loader=' + LOADER); page.wait_for_selector('.addr'); go(addr)
        def switch(did):
            page.evaluate(f"localStorage.setItem('raku-account', JSON.stringify({json.dumps(did)}))")
        def switch_in_menu(handle):
            page.click(ACCT); time.sleep(0.4); page.click(f'.acct-row:has-text("{handle}")'); time.sleep(0.4)
        def saved_sheet(words): return wait_for(lambda: words in sheet_text(), 25)
        def press(label): page.click(f'{SHEET} .actions button:text-is("{label}")')
        def pick_licence():
            if page.query_selector(f'{SHEET} .rk-world-licences:not(.rk-world-who) input'): page.click(f'{SHEET} .rk-world-licences:not(.rk-world-who) .rk-world-licence-row:nth-of-type(1) input'); time.sleep(0.3)
        def note_shown(text): return text in page.inner_text('body')

        # ---- 1. opened at its own address ----
        go(DB_URI)
        check('Dango Blocks opens with the pet: popcorn tea, ink', wait_for(lambda: pet() and pet()['has'] and state().get('home') == 'Home of popcorn tea.cw', 90), f'{pet()} {state()}')
        check("...its colour and name from the record, the pet on", pet() == {'has': True, 'on': True, 'name': 'popcorn tea', 'colour': 'ink'}, str(pet()))
        HOME = {'generator': 'dango', 'version': 1, 'seed': 1732643716, 'choices': {'land': 'meadow', 'colour': 'ink'}}
        check('...the home rolled from its hatch date', state().get('recipe') == HOME and state().get('atHome'), str(state()))
        check('...no picture of the room yet: our own dango hangs there', state().get('picture') == 'dango', str(state().get('picture')))
        time.sleep(3)
        page.screenshot(path=str(W / 'companion-home.png'))
        tileframe().evaluate('Module.tileRoll.walkIn()'); time.sleep(4.5)
        page.screenshot(path=str(W / 'companion-walked-in.png'))
        check('nothing on the Messages pill', not page.is_visible('.pane.front .panel-pill'))

        # ---- 2. the home saved ----
        save_in_game()
        check('the home saved in the game: the sheet says what it is', saved_sheet('This is your pet’s home'), sheet_text()[:300])
        check('...titled "Home of popcorn tea"', page.input_value(f'{SHEET} input.rk-world-title') == 'Home of popcorn tea')
        pick_licence(); n = len(world_puts()); page.click(f'{SHEET} .actions button.primary')
        wait_for(lambda: len(world_puts()) == n + 1, 30)
        rec = last().get('record', {}); home_key = last().get('rkey')
        check('...its record: home, the recipe, the colour as its pack, Dango Blocks', rec.get('home') is True and rec.get('recipe') == HOME and rec.get('pack') == PACKS('dango-ink') and rec.get('tile') == DB_REF, json.dumps(rec)[:400])
        wait_for(lambda: 'World saved' in sheet_text(), 15); close_sheet(); time.sleep(2.2)
        save_in_game(); saved_sheet('again to @thunderbird.cafe?')
        press('Save'); wait_for(lambda: len(world_puts()) == n + 2, 30)
        check('...saved again: the same record, still home', last().get('rkey') == home_key and last()['record'].get('home') is True, json.dumps(last())[:300])
        wait_for(lambda: 'World saved again' in sheet_text(), 15); close_sheet(); time.sleep(2.2)

        # ---- 3. opened again ----
        fresh(DB_URI)
        check('opened again: the saved home, from above', wait_for(lambda: state().get('home') == 'Home of popcorn tea.cw' and state().get('atHome') and state().get('recipe') is None, 90), str(state()))
        check('...the pet with it', pet() and pet()['has'])
        check("...the tab is still the tile's: its name, and Post posts the tile", 'Dango Blocks' in page.inner_text('.tabstrip') and page.get_attribute('.post-btn', 'title') == 'Post this tile to Tile posts', page.get_attribute('.post-btn', 'title'))
        time.sleep(3); tileframe().evaluate('Module.tileRoll.walkIn()'); time.sleep(4.5)
        save_in_game(); saved_sheet('Save “Home of popcorn tea” again')
        n = len(world_puts()); press('Save'); wait_for(lambda: len(world_puts()) == n + 1, 30)
        check('...saves back into its own record, home and recipe kept', last().get('rkey') == home_key and last()['record'].get('home') is True and last()['record'].get('recipe') == HOME, json.dumps(last())[:300])
        wait_for(lambda: 'World saved again' in sheet_text(), 15); close_sheet(); time.sleep(2.2)
        save_in_game(); saved_sheet('again to @thunderbird.cafe?')
        press('Save as a new world'); wait_for(lambda: len(world_puts()) == n + 2, 30)
        check('Save as a new world: another record, not a second home', last().get('rkey') != home_key and 'home' not in last()['record'], json.dumps(last())[:300])
        wait_for(lambda: 'World saved' in sheet_text(), 15); close_sheet()

        # ---- 4. the switch ----
        tileframe().evaluate('Module.tilePet.switched(false)'); time.sleep(0.5)
        check('Pet: off is remembered in this browser', page.evaluate("localStorage.getItem('raku-pet-off')") == '1')
        fresh(DB_URI)
        check('...and stays off the next time', wait_for(lambda: pet() and pet()['has'] and pet()['on'] is False, 90), str(pet()))
        time.sleep(2); tileframe().evaluate('Module.tilePet.switched(true)'); time.sleep(0.5)
        check('...on again: forgotten', page.evaluate("localStorage.getItem('raku-pet-off')") is None)

        # ---- 5. a gateway into a Thunderbird Blocks world ----
        records[(T, SIGN, '3n4gatehallaa.gate-1')] = ('bafyreisignpostaaaaaaaaaaaaaa', {'$type': SIGN, 'to': [{'world': HILL}], 'updatedAt': '2026-12-08T09:00:00.000Z'})
        fresh(HALL.replace(T, T_H))
        check('a Dango world opens with the pet along, not as a home', wait_for(lambda: world_size() == [48, 32, 48] and pet() and pet()['has'], 90) and not state().get('home'), f'{world_size()} {state()}')
        time.sleep(4)
        was = tileframe().evaluate('window.__same = 7')
        ENTER = {'kind': 'gateway-entered', 'box': GATE, 'axis': 'we', 'at': [20, 12, 24], 'facing': 'north', 'yaw': 0, 'changed': 0}
        def enter(): tileframe().evaluate(f"parent.postMessage({{ action: 'tiles-protocol-up-blocks-payload', payload: {json.dumps(ENTER)} }}, '*')")
        enter()
        check('its gateway leads into the Thunderbird Blocks world', wait_for(lambda: world_size() == [40, 32, 40], 60), str(world_size()))
        check('...in Dango Blocks still: the same page, the pet with it', tileframe().evaluate('window.__same') == 7 and pet() and pet()['has'], str(pet()))
        check('...in its own pack', wait_for(lambda: state().get('pack') == 'storybook', 5), str(state()))
        time.sleep(3.5)
        page.screenshot(path=str(W / 'companion-thunderbird-world.png'))
        save_in_game(); saved_sheet('Save “Plain hill” again'); n = len(world_puts()); press('Save'); wait_for(lambda: len(world_puts()) == n + 1, 30)
        check('...saved there: still a Thunderbird Blocks world', last().get('rkey') == '3n4plainwldaa' and last()['record'].get('tile') == TB_REF and 'home' not in last()['record'], json.dumps(last())[:300])
        wait_for(lambda: 'World saved again' in sheet_text(), 15); close_sheet(); time.sleep(2.2)
        # a Dango mug in it (the file as the game writes it, one block changed)
        raw = bytearray(gzip.decompress(cw(40, 32, 40))); at = raw.index(b'BlockArray') + 14; raw[at + (13 * 40 + 9) * 40 + 9] = 150
        mug = base64.b64encode(gzip.compress(bytes(raw), mtime=0)).decode()
        tileframe().evaluate(f"""() => {{ const b = Uint8Array.from(atob('{mug}'), (c) => c.charCodeAt(0));
          parent.postMessage({{ action: 'tiles-protocol-up-blocks-payload', payload: {{ kind: 'world-saved', name: 'Plain hill.cw', bytes: b.buffer, size: {{ x: 40, y: 32, z: 40 }}, pack: 'storybook' }} }}, '*'); }}""")
        saved_sheet('Save “Plain hill” again'); press('Save'); wait_for(lambda: len(world_puts()) == n + 2, 30)
        check('...with Dango furniture in it: a Dango Blocks world from then on', last().get('rkey') == '3n4plainwldaa' and last()['record'].get('tile') == DB_REF, json.dumps(last())[:300])
        wait_for(lambda: 'World saved again' in sheet_text(), 15); close_sheet()
        page.click('[aria-label="Back"]')
        check("Raku's Back: the Dango world again, in place, the pet with it", wait_for(lambda: world_size() == [48, 32, 48], 60) and tileframe().evaluate('window.__same') == 7 and pet()['has'], str(world_size()))
        HILL2 = world(T, '3n4plainhilaa', 'Second hill', cw(36, 32, 36), (36, 32, 36), 'cc0_1__0', TB_REF)
        fresh(HILL2.replace(T, T_H))
        check('a Thunderbird Blocks world opened at its own address: its own tile', wait_for(lambda: world_size() == [36, 32, 36], 90) and pet() is None, f'{world_size()} {pet()}')

        # ---- 6. someone else's home ----
        theirs = {**records[(T, WORLD, home_key)][1], 'title': 'Their home', 'contentRights': {'license': LIC + 'cc0_1__0'}}
        for (d, c), v in list(stored.items()):
            if d == T: stored[(P, c)] = v
        records[(P, WORLD, '3n4theirhomea')] = ('bafyreitheirhomeaaaaaaaaaaaaa', theirs)
        fresh(f'at://{P}/{WORLD}/3n4theirhomea')
        check("someone else's home, visited: opened on the ground, your own pet along", wait_for(lambda: world_size() == [192, 64, 192] and pet() and pet()['name'] == 'popcorn tea', 90) and not state().get('home'), f'{pet()} {state()}')
        time.sleep(3.5); save_in_game(); saved_sheet('Save a copy of “Their home”'); n = len(world_puts()); page.click(f'{SHEET} .actions button.primary'); wait_for(lambda: len(world_puts()) == n + 1, 30)
        check('...a copy is not your home', last()['record'].get('basedOn') and 'home' not in last()['record'], json.dumps(last())[:300])
        wait_for(lambda: 'Copy saved' in sheet_text(), 15); close_sheet()

        # ---- Play here in a post: the home in the post's own frame, the pet with it ----
        fresh('raku:worlds/thunderbird.cafe')
        ROW = f'.pane.front .world-row[data-rkey="{home_key}"]'
        wait_for(lambda: page.is_visible(ROW), 20)
        check('My worlds: the home\'s recipe line in the tile\'s words', page.inner_text(f'{ROW} .world-recipe') == 'Meadow · Ink · seed 1732643716')
        page.click(f'{ROW} .world-tools button:text-is("Post")'); wait_for(lambda: page.is_visible('.rk-dialog textarea.wp-words'), 10)
        page.fill('.rk-dialog textarea.wp-words', 'Come and see'); page.click('.rk-dialog .actions button.primary')
        wait_for(lambda: 'Posted to Tile posts' in page.inner_text('.rk-dialog'), 15); page.click('.rk-dialog .actions button:text-is("See it in Tile posts")')
        wait_for(lambda: page.is_visible('.tp-world-card .tp-play'), 20); page.click('.tp-world-card .tp-play')
        def in_post():
            for f in page.frames:
                try:
                    if f.parent_frame and f.parent_frame.parent_frame and f.evaluate("typeof Module !== 'undefined' && !!Module.tilePet") and f.parent_frame.frame_element().evaluate('e => !!e.closest(".tp-slot")'): return f
                except Exception: pass
        got = wait_for(lambda: in_post() and in_post().evaluate('[Module.tilePet.state().name, Module.tileRoll.state().home]'), 60)
        check('Play here in a world post: the home, the pet with it', got == ['popcorn tea', 'Home of popcorn tea.cw'], str(got))

        # ---- 7. the other account, and no pet ----
        switch(P); fresh(DB_URI)
        check('Genmaicha, mint: the other account sees its own pet and its own home (the one marked there)', wait_for(lambda: pet() and pet()['name'] == 'Genmaicha' and pet()['colour'] == 'mint' and state().get('atHome'), 90), f'{pet()} {state()}')
        TEA = lambda: pet() and not pet()['has'] and state().get('shown') and state()['shown']['seed'] == 64 and not state().get('home')
        switch(N); fresh(DB_URI)
        check('an account with no pet: the tea room', wait_for(TEA, 90), f'{pet()} {state()}')
        switch(T); page.evaluate(f"localStorage.setItem('raku-character-choice', JSON.stringify({{ '{T}': 'off' }}))"); fresh(DB_URI)
        check('"Character in tiles" Off: the tile hears nothing of the account', wait_for(TEA, 90), f'{pet()} {state()}')
        page.evaluate("localStorage.removeItem('raku-character-choice')")
        fresh(f'at://{P}/{TILE}/{DB_RKEY}')
        check('the same files published by someone else: no pet', wait_for(TEA, 90), f'{pet()} {state()}')
        broken.add(ROOM); fresh(DB_URI)
        check('a room that can\'t be read: the tea room, and Raku says so', wait_for(TEA, 90) and wait_for(lambda: note_shown('Your pet couldn’t be read just now.'), 15), f'{pet()} {state()}')
        broken.clear()
        page.evaluate("localStorage.setItem('raku-account', 'null'); localStorage.setItem('raku-accounts', '[]')"); fresh(DB_URI)
        check('signed out: the tea room', wait_for(TEA, 90), f'{pet()} {state()}')
        # ---- signed in while it's open ----
        page.evaluate("""([list, did]) => { localStorage.setItem('raku-accounts', JSON.stringify(list)); localStorage.setItem('raku-account', JSON.stringify(did)); }""", [[{'did': N, 'handle': N_H}, {'did': T, 'handle': T_H}], N])
        fresh(DB_URI); wait_for(TEA, 90); time.sleep(1)
        check('an account with no pet: no line about one', not page.query_selector('.pet-hint'))
        switch_in_menu(T_H)
        check('another account chosen while the tile is open: its pet is offered, nothing reloaded by itself', wait_for(lambda: page.query_selector('.pane.front .pet-hint') and 'popcorn tea can come along now.' in page.inner_text('.pane.front .pet-hint'), 15) and TEA())
        page.screenshot(path=str(W / 'companion-hint.png'))
        page.click('.pane.front .pet-hint button.primary')
        check('...Reload: the pet and its home', wait_for(lambda: pet() and pet()['has'] and state().get('home') == 'Home of popcorn tea.cw', 90) and not page.query_selector('.pet-hint'), f'{pet()} {state()}')

        # ================ round 2 ================
        # ---- the picture of the pet's room ----
        def room_png(rgb):
            import zlib
            def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
            return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1200, 630, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(b''.join(b'\0' + (bytes((255, 255, 0)) * 1200 if y < 105 or y >= 525 else bytes((255, 255, 0)) * 70 + bytes(rgb) * 560 + bytes((255, 255, 0)) * 570) for y in range(630)))) + chunk(b'IEND', b'')
        def atmochi(did, name, rgb):
            files = {f: {'src': blob(did, f'{name}{f}'.encode())} for f in ['/', '/tile.js', '/tile.css', '/style.css', '/icon.png']}
            files['/banner.png'] = {'src': blob(did, room_png(rgb), 'image/png')}
            records[(did, TILE, '3mzyatmochitile')] = ('bafyreiatmochi', {'$type': TILE, 'createdAt': '2026-12-26T19:54:40.796Z', 'tile': {'name': f'{name} the blob', 'short_name': name,
                'description': f'An Atmochi: a virtual pet. Tap {name} to say hi, or visit its room at atmochi.pet.', 'screenshots': [{'src': '/banner.png', 'label': f'{name} in its room'}], 'resources': files}})
            return files['/banner.png']['src']['ref']['$link']
        MINE = atmochi(T, 'popcorn tea', (200, 40, 40)); THEIRS = atmochi(P, 'Genmaicha', (40, 40, 200))
        own_home = lambda: pet() and pet()['has'] and state().get('home') == 'Home of popcorn tea.cw'
        switch(T); asked.clear(); fresh(DB_URI)
        check('your own home hangs the picture of your room', wait_for(lambda: own_home() and state().get('picture') == 'room', 90) and (T, MINE) in asked and (P, THEIRS) not in asked, f'{state()} {asked[-4:]}')
        time.sleep(3); tileframe().evaluate('Module.tileRoll.walkIn()'); time.sleep(4.5)
        page.screenshot(path=str(W / 'round2-own-room.png'))
        # stand before the frame: the room from edge to edge, none of the card round it (yellow here)
        tileframe().evaluate('Module._Tile_TestMove(96.5, 24, 95.6, 0, 0)'); time.sleep(1.5); page.screenshot(path=str(W / 'round2-frame.png'))
        seen = page.evaluate("""async (b64) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))])); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d');
          g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, i.width, i.height).data; let red = 0, yellow = 0; for (let k = 0; k < d.length; k += 4) { if (d[k] > 150 && d[k + 1] < 70 && d[k + 2] < 70) red++; if (d[k] > 200 && d[k + 1] > 200 && d[k + 2] < 60) yellow++; } return { red, yellow }; }""", base64.b64encode(page.screenshot()).decode())
        check('...the whole room in the frame, and only the room', seen['red'] > 20000 and seen['yellow'] == 0, str(seen))
        asked.clear(); fresh(f'at://{P}/{WORLD}/3n4theirhomea')
        check("someone else's home hangs THEIR room, your pet along", wait_for(lambda: world_size() == [192, 64, 192] and pet() and pet()['name'] == 'popcorn tea' and state().get('picture') == 'room', 90) and (P, THEIRS) in asked, f'{state()} {asked[-4:]}')
        time.sleep(2.5); page.screenshot(path=str(W / 'round2-their-room.png'))
        n = len(world_puts()); save_in_game()
        check('...and saving there is still a copy of theirs', saved_sheet('Save a copy of “Their home”'), sheet_text()[:200]); close_sheet()
        records[(T, SIGN, '3n4gatehallaa.gate-1')] = ('bafyreisignpostaaaaaaaaaaaaab', {'$type': SIGN, 'to': [{'world': f'at://{P}/{WORLD}/3n4theirhomea'}], 'updatedAt': '2026-12-27T09:00:00.000Z'})
        fresh(HALL.replace(T, T_H)); wait_for(lambda: world_size() == [48, 32, 48] and pet() and pet()['has'], 90); time.sleep(4)
        check('a world that is no home: no room picture', state().get('picture') == 'dango', str(state()))
        asked.clear(); enter()
        check('...through a gateway into their home: their room', wait_for(lambda: world_size() == [192, 64, 192] and state().get('picture') == 'room', 60) and (P, THEIRS) in asked, f'{world_size()} {state()}')
        gone = records.pop((P, TILE, '3mzyatmochitile'))
        fresh(f'at://{P}/{WORLD}/3n4theirhomea')
        check('no published tile: our own dango hangs there', wait_for(lambda: world_size() == [192, 64, 192] and pet() and pet()['has'], 90) and state().get('picture') == 'dango', str(state()))
        records[(P, TILE, '3mzyatmochitile')] = gone; kept_blob = blobs.pop((T, MINE)); fresh(DB_URI)
        check("a picture that can't be had: the home opens all the same, with the dango, and nothing is said", wait_for(own_home, 90) and state().get('picture') == 'dango' and not page.is_visible('.note'), str(state()))
        blobs[(T, MINE)] = kept_blob

        # ---- "Character in tiles" Off ----
        LINE = 'popcorn tea stayed home: “Character in tiles” is Off. To bring it along, choose Atmochi in the account menu.'
        choose_character = lambda v: page.evaluate(f"localStorage.setItem('raku-character-choice', JSON.stringify({json.dumps({T: v, N: v} if v else {})}))")
        note = lambda: page.inner_text('.note .note-text') if page.is_visible('.note .note-text') else ''
        # (a real sign-in is ready some time after the page: found by the owner, Dec 27, the line went as it came)
        page.evaluate("localStorage.setItem('standin-slow', '9000')"); choose_character('off'); fresh(DB_URI)
        check('"Character in tiles" Off: Raku says why no pet came, and where to turn it on', wait_for(TEA, 90) and wait_for(lambda: note() == LINE, 10), note())
        over = page.evaluate("() => { const a = document.querySelector('.note').getBoundingClientRect(), b = document.querySelector('.pane.front').getBoundingClientRect(); return a.bottom > b.top + 0.5 && a.top < b.bottom; }")
        check('...above the game, covering none of it (Walk in)', over is False, str(over))
        page.screenshot(path=str(W / 'round2-off-line.png'))
        time.sleep(11); check('...it stays until closed, also once the sign-in is ready', note() == LINE, note()); page.evaluate("localStorage.removeItem('standin-slow')")
        page.click(ACCT); time.sleep(0.4); page.click('.acct-character .rk-seg-btn:text-is("Atmochi")'); time.sleep(0.5)
        check('...Atmochi chosen: the line goes, and the pet is offered with Reload', note() == '' and wait_for(lambda: page.query_selector('.pane.front .pet-hint'), 15), note())
        choose_character('off'); page.evaluate("localStorage.setItem('raku-pet-off', '1')"); fresh(DB_URI); wait_for(TEA, 90); time.sleep(2)
        check('...the pet switched off in the game: no line', note() == '', note())
        page.evaluate("localStorage.removeItem('raku-pet-off')"); switch(N); fresh(DB_URI); wait_for(TEA, 90); time.sleep(2)
        check('...an account with no pet: no line', note() == '', note())
        choose_character(None); switch(T)

        # ---- your home in My worlds ----
        SPACE = (' space:cafe.thunderbird.blocks.privateWorld?authority=self&collection=*&action=read&action=create&action=update&action=delete&manage=create&manage=update&manage=delete'
                 ' space:cafe.thunderbird.blocks.worldIndex?authority=self&skey=self&collection=*&action=read&action=create&action=update&action=delete&manage=create&manage=delete')
        page.evaluate("([did, s]) => { const all = JSON.parse(localStorage.getItem('standin-sessions')) || {}; all[did] = { scope: s }; localStorage.setItem('standin-sessions', JSON.stringify(all)); }", [T, RAKU_GRANT + ' atproto' + UPLOADS + SPACE])
        PW = 'cafe.thunderbird.blocks.privateWorld'; IDX = f'at:space/{T}/cafe.thunderbird.blocks.worldIndex/self'; REF = 'cafe.thunderbird.blocks.worldRef'
        base = json.loads(json.dumps(records[(T, WORLD, home_key)][1])); base.pop('home', None)
        records[(T, WORLD, '3n4secondhome')] = ('bafyreisecondhomeaaaaaaaaaaaa', {**base, 'title': 'Blossom hill', 'createdAt': '2026-12-20T09:00:00.000Z', 'updatedAt': '2026-12-20T09:00:00.000Z'})
        COVE = f'at:space/{T}/{PW}/3n4coveskeyaa/{T}/{WORLD}/3n4coverkeyaa'
        spaces[f'at:space/{T}/{PW}/3n4coveskeyaa'] = {(WORLD, '3n4coverkeyaa'): {**base, 'title': 'Quiet cove', 'createdAt': '2026-12-21T09:00:00.000Z'}}
        spaces[IDX] = {(REF, '3n4coveskeyaa'): {'$type': REF, 'world': COVE, 'title': 'Quiet cove', 'createdAt': '2026-12-21T09:00:00.000Z'}}
        homes_now = lambda: sorted([k for (d, c, k), v in records.items() if d == T and c == WORLD and v[1].get('home') is True] + [k for sp in spaces.values() for (c, k), v in sp.items() if v.get('home') is True])
        wrow = lambda k: f'.pane.front .world-row[data-rkey="{k}"]'; prow = '.pane.front .world-row[data-skey="3n4coveskeyaa"]'
        marks = lambda: page.evaluate("[...document.querySelectorAll('.pane.front .world-home')].map((e) => e.closest('.world-row').dataset.rkey || e.closest('.world-row').dataset.skey)")
        has_button = lambda sel: page.query_selector(f'{sel} .world-make-home') is not None
        fresh('raku:worlds/thunderbird.cafe')
        check('My worlds marks the home', wait_for(lambda: marks() == [home_key], 20) and page.inner_text(f'{wrow(home_key)} .world-home') == 'Your home', str(marks()))
        check('..."Make this my home" on your other Dango worlds, public and private; not on the home, nor a Thunderbird Blocks world',
              wait_for(lambda: has_button(prow), 10) and has_button(wrow('3n4secondhome')) and not has_button(wrow(home_key)) and not has_button(wrow('3n4plainhilaa')))
        page.screenshot(path=str(W / 'round2-my-worlds.png'))
        page.click(f'{wrow("3n4secondhome")} .world-tools button:text-is("Rename")'); page.fill(f'{wrow("3n4secondhome")} input.rk-world-title', 'Blossom hill two')
        page.click(f'{wrow("3n4secondhome")} .world-make-home')
        check('chosen: the mark moves and Raku says so', wait_for(lambda: marks() == ['3n4secondhome'], 15) and '“Blossom hill” is your home now. Dango Blocks opens there next time.' in page.inner_text('.note'), f'{marks()} {page.inner_text(".note")}')
        check('...the records agree: one home', homes_now() == ['3n4secondhome'] and records[(T, WORLD, home_key)][1]['title'] == 'Home of popcorn tea', str(homes_now()))
        check('...a title being typed in the row is still there', page.input_value(f'{wrow("3n4secondhome")} input.rk-world-title') == 'Blossom hill two')
        page.click(f'{wrow(home_key)} .world-tools button:text-is("Rename")'); page.click(f'{wrow(home_key)} .world-edit button.primary'); time.sleep(1.5)
        check('...the old home renamed later: still not the home', homes_now() == ['3n4secondhome'] and marks() == ['3n4secondhome'], f'{homes_now()} {marks()}')
        fresh(DB_URI)
        check('...and Dango Blocks opens the new one', wait_for(lambda: state().get('home') == 'Blossom hill.cw' and state().get('atHome'), 90), str(state()))
        fresh('raku:worlds/thunderbird.cafe'); wait_for(lambda: has_button(prow), 20); page.click(f'{prow} .world-make-home')
        check('a private world chosen: marked in its own space and in the list, the public mark gone', wait_for(lambda: marks() == ['3n4coveskeyaa'], 15) and homes_now() == ['3n4coverkeyaa', '3n4coveskeyaa'], f'{marks()} {homes_now()}')
        check('...no public record names it', 'at:space' not in json.dumps([v[1] for k, v in records.items()]))
        fresh(DB_URI)
        check('...and Dango Blocks opens it', wait_for(lambda: state().get('home') == 'Quiet cove.cw' and state().get('atHome'), 90), str(state()))
        records[(T, WORLD, '3n4secondhome')][1].update(home=True, updatedAt='2026-12-22T09:00:00.000Z')
        fresh('raku:worlds/thunderbird.cafe')
        check('two marked: only the one that opens says so, and both can be put right', wait_for(lambda: marks() == ['3n4coveskeyaa'] and has_button(prow) and has_button(wrow('3n4secondhome')), 20), str(marks()))
        page.click(f'{prow} .world-make-home'); wait_for(lambda: homes_now() == ['3n4coverkeyaa', '3n4coveskeyaa'], 10)
        check('...pressed again on the home: the left-over mark goes', homes_now() == ['3n4coverkeyaa', '3n4coveskeyaa'] and wait_for(lambda: not has_button(prow), 5), str(homes_now()))
        page.click(f'{wrow("3n4secondhome")} .world-make-home'); wait_for(lambda: marks() == ['3n4secondhome'], 15)
        check('...back to a public one: no mark left in the private world', homes_now() == ['3n4secondhome'], str(homes_now()))
        fresh('raku:worlds/pyxorium.com'); wait_for(lambda: page.is_visible(wrow('3n4theirhomea')), 20); time.sleep(1.5)
        check("someone else's worlds: neither the mark nor the button", marks() == [] and not page.query_selector('.pane.front .world-make-home'))

        # ---- the pack of each game ----
        packs_kept = lambda: page.evaluate("Object.fromEntries(['', '-dango', '-thunderbird', '-mandala'].map((k) => [k, localStorage.getItem('raku-blocks-pack' + k)]))")
        def options_pack():
            f = tileframe()
            return f.evaluate("(() => { try { const l = new TextDecoder().decode(CCFS.readFile('options.txt')).split('\\n').find((x) => x.startsWith('defaulttexpack=')); return l ? l.slice(15).trim() : null; } catch (e) { return 'unreadable'; } })()") if f else None
        page.evaluate("for (const k of Object.keys(localStorage)) if (k.startsWith('raku-blocks-pack')) localStorage.removeItem(k); localStorage.setItem('raku-blocks-pack', 'winter')")
        TB_URI = f'at://{T_H}/{TILE}/{TB_RKEY}'
        fresh(TB_URI)
        check('the pack Raku remembered before: Thunderbird Blocks starts in it', wait_for(lambda: options_pack() == 'Winter.zip', 90), str(options_pack()))
        fresh(DB_URI); wait_for(lambda: state().get('atHome'), 90); time.sleep(2)
        tileframe().evaluate("Module.tilePackChosen('Mandala.zip')"); time.sleep(0.6)
        check('a pack picked in Dango Blocks is kept for Dango Blocks alone', packs_kept() == {'': 'winter', '-dango': 'mandala', '-thunderbird': None, '-mandala': None}, str(packs_kept()))
        fresh(TB_URI)
        check('...Thunderbird Blocks is still in Winter', wait_for(lambda: options_pack() == 'Winter.zip', 90), str(options_pack()))
        check('no errors on the page', not errs, str(errs)[:400])
        b.close()
finally:
    servers.terminate(); replica.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
