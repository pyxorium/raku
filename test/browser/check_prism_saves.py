# Saving Prism games in a browser (claude/prism-tile-plan.md, stage 4: P2, P3, P6 to P9, P14): the real Prism tile (every
# file of pyxorium/prism-tile's tile\ folder: the page, engine.wasm, engine.js, prism-record.js, game-client.js, the
# font) at its own address, run through a replica of the tile loading server, with a stand-in account server. Whole
# games are played by clicking. Checked: the game is told it can save (can-save) and shows Save; before Raku asks, it
# fetches the tile's engine.wasm from the tile's own account and replays the game in it (in a worker, under Raku's own
# page policy); Raku's prompt labels the game ("Prism · daily, Nov 22" / "Prism · free play") and says what the record
# holds; Allow once writes a cafe.thunderbird.prism.game record with the game's address and running version and the
# engine it was checked with, and the record replays (prism-tile's own engine.js and prism-record.js); a second daily
# game for the same day is refused (Raku looked in the account's repo: "Not saved", the game told not-allowed, nothing
# written); free play saves, marked free play; a sign-in from before Prism joined "Raku" approves again first; a record
# with a changed score is refused as invalid before anyone is asked; a copy of Prism at another address isn't offered
# saving; a version of Prism whose engine Raku hasn't approved can't save (not-allowed, the engine never run); Cosmic
# Junkyard still gets can-save for its own collection only; and Prism played in a tile post (Discover → Tile posts, Play
# here) saves the same way, its prompt over Raku's whole window, its record naming the version the post plays.
#
# Usage: python3 test/browser/check_prism_saves.py <work folder> <tiles-loading-server folder> <prism-tile folder>
#   (the last: the repo's top folder, with tile\ and engine\; needs Playwright with Chromium, esbuild, node_modules with
#   @dasl/tile-loader and rooms-lab, and port 80 free for the loader replica)
import base64, hashlib, json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
PRISM = Path(sys.argv[3]).resolve()
TILE_DIR = PRISM / 'tile'
RAKU_SRC = Path(__file__).resolve().parents[2]
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
T = 'did:plc:6vxjigxrqizmbo56gojxico3'; T_H = 'thunderbird.cafe'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_H = 'pyxorium.com'
TILE = 'ing.dasl.masl'
PRISM_RKEY = '3n2ww7ntilcx6'; COPY_RKEY = '3n2xprismcopyz'; CJ_RKEY = '3mwvoqidyqd24'
GAME = 'cafe.thunderbird.prism.game'
ENGINE_CID = 'bafkreierrxyrejorlhz5svmjoytchpk7cdcxifubhplz44lhj6u4l6uhra'
FULL = ('repo?collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.sevenup.match'
        '&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.cosmicjunkyard.run'
        '&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.contagion.game&collection=cafe.thunderbird.shipcaptaincrew.game rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=*')
BEFORE_PRISM = FULL.replace('&collection=cafe.thunderbird.prism.game', '')

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
blobs = {}
def blob(did, data, ctype='application/octet-stream'):
    c = raw_cid(data); blobs[(did, c)] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': ctype, 'size': len(data)}
def res(did, data, ctype): return {'src': blob(did, data, ctype), 'content-type': ctype}

FILES = {'/': ('index.html', 'text/html'), '/engine.wasm': ('engine.wasm', 'application/wasm'), '/engine.js': ('engine.js', 'text/javascript'),
         '/prism-record.js': ('prism-record.js', 'text/javascript'), '/game-client.js': ('game-client.js', 'text/javascript'),
         '/icon.png': ('icon.png', 'image/png'), '/silkscreen.woff': ('silkscreen.woff', 'font/woff'), '/Silkscreen-OFL.txt': ('Silkscreen-OFL.txt', 'text/plain')}
def prism_resources(did, engine=None):
    out = {p: res(did, (TILE_DIR / f).read_bytes(), t) for p, (f, t) in FILES.items()}
    if engine is not None: out['/engine.wasm'] = res(did, engine, 'application/wasm')
    return out
ENGINE = (TILE_DIR / 'engine.wasm').read_bytes()
assert raw_cid(ENGINE) == ENGINE_CID, 'the tile folder holds the approved engine'
BONUS4 = (RAKU_SRC / 'test' / 'fixtures' / 'prism' / 'bonus4.wasm').read_bytes()
manifest = json.loads((TILE_DIR / 'manifest.json').read_text())
def prism_record(did, resources): return {'$type': TILE, 'tile': {**manifest, 'icons': [{'src': '/icon.png', 'sizes': '256x256'}], 'resources': resources}}
PRISM_CID = 'bafyreiprismversionone'
records = {
    (T, TILE, PRISM_RKEY): (PRISM_CID, prism_record(T, prism_resources(T))),
    (T, TILE, COPY_RKEY): ('bafyreiprismcopyelsewhere', prism_record(T, prism_resources(T))),
    (T, TILE, CJ_RKEY): ('bafyreicosmicjunkyardversiontwo', {'$type': TILE, 'tile': {'name': 'Cosmic Junkyard', 'resources': {'/': res(T, b'<!doctype html><title>cj</title><script type=module>import("/.well-known/web-tiles/data.js")</script>', 'text/html')}}}),
}
# A tile post of Prism (Discover → Tile posts, Play here: claude/raku-play-here-games-plan.md, PG1, PG2), playing the version
# it was posted with.
POST_COLL = 'cafe.thunderbird.tile.post'
POSTS = {T: [{'uri': f'at://{T}/{POST_COLL}/3n2zprismpost', 'cid': 'bafyreipostprism',
              'value': {'$type': POST_COLL, 'text': 'Play Prism', 'tile': {'uri': f'at://{T}/{TILE}/{PRISM_RKEY}', 'cid': PRISM_CID},
                        'createdAt': time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime(time.time() - 3600))}}]}
calls = []; puts = []; written = {}            # written: (did, collection) -> [record listing], newest first

COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(RAKU_SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(RAKU_SRC / 'node_modules', COPY / 'node_modules')
site = W / 'site' / 'assets'; site.mkdir(parents=True, exist_ok=True)
esbuild = shutil.which('esbuild') or '/opt/npm-tools/node_modules/.bin/esbuild'
env = {**os.environ, 'NODE_PATH': f"{RAKU_SRC / 'node_modules'}:/opt/npm-tools/node_modules"}
# (the engine worker: its own bundle at the address Raku's page asks for, as Vite builds it)
subprocess.run([esbuild, str(COPY / 'src' / 'main.js'), str(COPY / 'src' / 'engine-worker.js'), str(COPY / 'src' / 'tile-file-worker.js'), '--bundle', '--format=esm',
                f'--outdir={site}', '--log-level=error', '--entry-names=[name]',
                f'--alias:@atproto/oauth-client-browser={COPY / "test" / "browser" / "oauth-standin.js"}', "--define:__RAKU_BUILD__=\"test-1\""],
               check=True, env=env, cwd=str(COPY))
servers = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'servers.mjs'), str(W), str(COPY)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
replica = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'loader-replica.mjs'), str(LOADING_SERVER)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
time.sleep(1.5)

HANDLES = {T: T_H, P: P_H}
def route(r):
    url = r.request.url
    calls.append(url)
    u = urlparse(url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    if u.hostname == 'relay1.us-east.bsky.network': return js({'repos': []})
    if u.hostname == 'rpg.actor': return js({'error': 'NotFound'}, 404)
    if u.hostname == 'plc.directory':
        did = u.path.strip('/')
        if did not in HANDLES: return js({'message': 'not found'}, 404)
        return js({'id': did, 'alsoKnownAs': [f'at://{HANDLES[did]}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': PDS}]})
    if u.hostname == 'public.api.bsky.app':
        if u.path.endswith('resolveHandle'):
            did = {v: k for k, v in HANDLES.items()}.get(q.get('handle'))
            return js({'did': did}) if did else js({'error': 'InvalidRequest'}, 400)
        if u.path.endswith('getProfiles'): return js({'profiles': [{'did': d, 'handle': HANDLES.get(d, 'handle.invalid'), 'labels': []} for d in parse_qs(u.query).get('actors', [])]})
        if u.path.endswith('getProfile'): return js({'did': q.get('actor'), 'handle': HANDLES.get(q.get('actor'), 'handle.invalid'), 'labels': []})
        return js({})
    if u.hostname == 'lexicographer.space' and u.path == '/hidden-tiles.json':
        return js({'version': 1, 'salt': 'lexicographer.space hide list v1', 'accounts': [], 'tiles': []})
    if u.hostname == 'pds.fakepds.net':
        if u.path.endswith('putRecord'):
            body = json.loads(r.request.post_data or '{}'); scope = q.get('standin_scope', '')
            puts.append({'did': q.get('standin_did'), 'scope': scope, 'body': body})
            if f'collection={body.get("collection")}' not in scope and f'repo:{body.get("collection")}' not in scope:
                return js({'error': 'ScopeMissingError', 'message': 'Missing required scope'}, 403)
            uri = f"at://{body['repo']}/{body['collection']}/{body['rkey']}"
            written.setdefault((body['repo'], body['collection']), []).insert(0, {'uri': uri, 'cid': 'bafyreiwritten' + body['rkey'], 'value': body['record']})
            return js({'uri': uri, 'cid': 'bafyreiwritten' + body['rkey']})
        if u.path.endswith('listRecords'):
            if q.get('collection') == POST_COLL: return js({'records': POSTS.get(q.get('repo'), [])})
            return js({'records': written.get((q.get('repo'), q.get('collection')), [])})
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
        if u.path.endswith('getLatestCommit'): return js({'cid': 'bafyreicommit', 'rev': '3n2juc3idnk2c'})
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
def seed(accounts, scope=FULL):
    acc = [{'did': d, 'handle': HANDLES[d]} for d in accounts]
    return (f"try {{ if (!sessionStorage.getItem('seeded')) {{ localStorage.setItem('raku-accounts', {json.dumps(json.dumps(acc))});"
            f" localStorage.setItem('raku-account', {json.dumps(json.dumps(accounts[0] if accounts else None))});"
            f" localStorage.setItem('standin-sessions', {json.dumps(json.dumps({d: {'scope': scope} for d in accounts}))});"
            f" sessionStorage.setItem('seeded', '1'); }} }} catch {{}}")
LISTEN = '''async () => {
  if (window.__heard) return true;
  window.__heard = [];
  const d = await import('/.well-known/web-tiles/data.js');
  d.addDataHandler((m) => { window.__heard.push(m && typeof m === 'object' ? JSON.parse(JSON.stringify(m, (k, v) => (v instanceof Blob ? `blob:${v.type}` : v))) : m); });
  window.__send = (p) => d.sendData(p);
  return true;
}'''
# The tile's own check of a saved game (prism-tile's engine.js and prism-record.js, as any host would use them).
REPLAY = f'''import {{ readFileSync }} from 'node:fs';
const {{ loadEngine }} = await import({json.dumps((TILE_DIR / 'engine.js').as_uri())});
const {{ checkRecord }} = await import({json.dumps((TILE_DIR / 'prism-record.js').as_uri())});
const engine = await loadEngine(readFileSync({json.dumps(str(TILE_DIR / 'engine.wasm'))}));
const rec = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const r = checkRecord(engine, rec);
console.log(r.ok ? `checks out: score ${{r.state.score}}` : `does NOT check out: ${{r.problem}}`);
process.exit(r.ok ? 0 : 1);'''
(W / 'replay.mjs').write_text(REPLAY)
def replays(rec):
    (W / 'rec.json').write_text(json.dumps(rec))
    out = subprocess.run(['node', str(W / 'replay.mjs'), str(W / 'rec.json')], capture_output=True, text=True)
    return out.returncode == 0, (out.stdout + out.stderr).strip()

PRISM_URI = f'at://{T_H}/{TILE}/{PRISM_RKEY}'
COPY_URI = f'at://{T_H}/{TILE}/{COPY_RKEY}'
CJ_URI = f'at://{T_H}/{TILE}/{CJ_RKEY}'
def today_denver():
    from datetime import datetime
    from zoneinfo import ZoneInfo
    return datetime.now(ZoneInfo('America/Denver')).strftime('%Y-%m-%d')
def short(day):
    from datetime import date
    d = date.fromisoformat(day); return d.strftime('%b ') + str(d.day)
TODAY = today_denver()
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1'])
        HOSTS = ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                 'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**', 'https://relay1.us-east.bsky.network/**',
                 'https://rpg.actor/**', 'https://github.com/**']
        def new_page(script):
            ctx = b.new_context(viewport={'width': 1280, 'height': 900}, color_scheme='dark')
            for host in HOSTS: ctx.route(host, route)
            if script: ctx.add_init_script(script)
            page = ctx.new_page()
            errs = []; logs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            page.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
            POKE['page'] = page
            return ctx, page, errs, logs
        def game(page):
            for f in page.frames:
                if f.url.endswith('.tiles.lex.localhost/') and f.parent_frame and '.tiles.lex.localhost' in f.parent_frame.url:
                    if f.parent_frame.parent_frame == page.main_frame and f.parent_frame.frame_element().evaluate('e => !!e.closest(".tile-post") || e.closest(".pane").classList.contains("front")'):
                        return f
            return None
        def open_tile(page, uri): page.fill('.addr', uri); page.press('.addr', 'Enter')
        def heard(page, kind=None):
            f = game(page)
            if not f: return []
            return [m for m in f.evaluate('() => window.__heard || []') if not kind or (isinstance(m, dict) and m.get('kind') == kind)]
        def listen(page): return wait_for(lambda: game(page) and game(page).evaluate(LISTEN), 10)
        def send(page, payload): game(page).evaluate('(p) => window.__send(p)', payload)
        def shown(f, sel): return f.evaluate(f'() => {{ const e = document.querySelector({json.dumps(sel)}); return !!e && !e.hidden && getComputedStyle(e).display !== "none"; }}')
        def status(page): return game(page).inner_text('#saveStatus') if game(page) else ''
        def play(page, mode):
            """A whole game by clicking: the first die that has a lit cell, its first lit cell."""
            g = game(page)
            g.click('#dailyBtn' if mode == 'daily' else '#freeBtn')
            wait_for(lambda: g.locator('#castBtn').count(), 5)
            g.click('#castBtn')
            for _ in range(200):
                if shown(g, '#endPanel'): return True
                dice = g.locator('#tray .die:not(.frozen)')
                n = dice.count()
                if n == 0: page.wait_for_timeout(60); continue
                done = False
                for i in range(n):
                    g.locator(f'#tray .die[data-die="{i}"]').click()
                    lit = g.locator('.cell.lit')
                    if lit.count() == 0: continue
                    lit.first.click(); done = True; break
                if not done: page.wait_for_timeout(60)
            return wait_for(lambda: shown(g, '#endPanel'), 6)
        def mine(did, coll=GAME): return [p for p in puts if p['did'] == did and p['body'].get('collection') == coll]
        def engine_fetches(): return [c for c in calls if 'getBlob' in c and ENGINE_CID in c]

        # ---- A: thunderbird.cafe, signed in with "Raku" covering Prism ----
        ctx, A, errs, logs = new_page(seed([T]))
        A.goto(RAKU + '?loader=' + LOADER); A.wait_for_selector('.addr')
        open_tile(A, PRISM_URI)
        check('Prism runs in Raku through the loader and hears who’s playing', wait_for(lambda: game(A) and game(A).inner_text('#who') == f'Playing as @{T_H}', 25), str(game(A) and game(A).inner_text('#who')))
        listen(A); time.sleep(0.3)
        game(A).evaluate('() => { window.__heard.length = 0; }')
        send(A, {'kind': 'hello', 'v': 1})
        check('...and is told it can save its own games (can-save: cafe.thunderbird.prism.game only)',
              wait_for(lambda: [m.get('collections') for m in heard(A, 'can-save')] == [[GAME]], 8), str(heard(A)))
        check('today’s daily game played to its end by clicking', play(A, 'daily'))
        check('...Save shows', wait_for(lambda: shown(game(A), '#saveBtn'), 5))
        before = len(engine_fetches())
        game(A).click('#saveBtn')
        check('Save: Raku checks the game in its engine, then asks (its own prompt)', wait_for(lambda: A.is_visible('.rk-dialog') and A.inner_text('.rk-dialog h2') == f'Save this game to @{T_H}?', 10),
              A.inner_text('.rk-dialog') if A.is_visible('.rk-dialog') else str(logs[-5:]))
        check('...the engine fetched from the tile’s own account, by the approved CID', len(engine_fetches()) >= max(1, before) and all(f'did={T}'.replace(':', '%3A') in c or f'did={T}' in c for c in engine_fetches()), str(engine_fetches()))
        text = A.inner_text('.rk-dialog')
        check(f'...labelled "Prism · daily, {short(TODAY)}"', A.inner_text('.rk-dialog .rk-game-label') == f'Prism · daily, {short(TODAY)}', text)
        check('...saying what it adds: a Prism game record and nothing else, with the board and moves to check it',
              'a Prism game record and nothing else' in text and f"for the daily game for {short(TODAY)} (the same dice for everyone)" in text and "replay the game with Prism's own engine" in text, text)
        A.screenshot(path=str(OUT / 'prism-ask-daily.png'))
        A.click('.rk-dialog button:text-is("Allow once")')
        check('Allow once: written to the account', wait_for(lambda: mine(T), 8))
        put = mine(T)[-1]['body']; rec = put['record']
        check('...a cafe.thunderbird.prism.game record, key a TID', put['collection'] == GAME and len(put['rkey']) == 13 and rec['$type'] == GAME, str(put)[:300])
        check('...its game: Prism’s own address and the version running', rec['game'] == {'uri': f'at://{T}/{TILE}/{PRISM_RKEY}', 'cid': PRISM_CID}, str(rec.get('game')))
        check('...its engine: the CID Raku checked it with', rec.get('engine') == ENGINE_CID, str(rec.get('engine')))
        check('...daily, today’s Denver day, no seed', rec.get('mode') == 'daily' and rec.get('day') == TODAY and 'seed' not in rec, str(rec))
        check('...exactly the lexicon’s fields', list(rec) == ['$type', 'game', 'engine', 'mode', 'day', 'moves', 'board', 'filled', 'empty', 'rainbowRows', 'score', 'createdAt'], str(list(rec)))
        ok, out = replays(rec)
        check('...and it replays (prism-tile’s engine.js and checkRecord)', ok, out)
        print('   ', out, flush=True)
        check('the game says "Saved to @thunderbird.cafe’s account ✓"', wait_for(lambda: status(A).startswith(f"Saved to @{T_H}'s account ✓"), 5), status(A))
        A.click('.rk-dialog button:text-is("Close")')

        # a second daily game, same day: Raku looks in the account's repo and doesn't save it (P8)
        game(A).click('#againBtn')
        check('another daily game (the same dice) played to its end', play(A, 'daily'))
        n_lists = len([c for c in calls if 'listRecords' in c and 'prism' in c])
        game(A).click('#saveBtn')
        wait_for(lambda: A.is_visible('.rk-dialog button:text-is("Allow once")'), 10)
        A.click('.rk-dialog button:text-is("Allow once")')
        want = f'@{T_H} has already saved the daily Prism game for {short(TODAY)}. One daily game a day is saved to each account; free play games can be saved any time.'
        check('a second daily game for the same day: "Not saved", saying why', wait_for(lambda: A.is_visible('.rk-dialog .rk-refused') and A.inner_text('.rk-dialog .rk-refused') == want, 8),
              A.inner_text('.rk-dialog') if A.is_visible('.rk-dialog') else '')
        check('...Raku looked in the account’s own repo (listRecords for the collection)', len([c for c in calls if 'listRecords' in c and 'prism' in c]) > n_lists)
        check('...nothing written', len(mine(T)) == 1, str(len(mine(T))))
        A.screenshot(path=str(OUT / 'prism-second-daily.png'))
        A.click('.rk-dialog button:text-is("Close")')
        check('...the game is told not-allowed ("This page can’t save this game.")', wait_for(lambda: status(A) == "This page can't save this game.", 5), status(A))

        # free play: any number, marked free play (P9)
        check('a free play game played to its end', play(A, 'free'))
        game(A).click('#saveBtn')
        check('...the prompt labels it "Prism · free play"', wait_for(lambda: A.is_visible('.rk-dialog .rk-game-label') and A.inner_text('.rk-dialog .rk-game-label') == 'Prism · free play', 10))
        A.screenshot(path=str(OUT / 'prism-ask-free.png'))
        A.click('.rk-dialog button:text-is("Allow once")')
        check('...saved', wait_for(lambda: len(mine(T)) == 2 and status(A).startswith('Saved to'), 8), status(A))
        free = mine(T)[-1]['body']['record']
        check('...free, with its seed and no day, checked with the engine', free.get('mode') == 'free' and isinstance(free.get('seed'), int) and 'day' not in free and free.get('engine') == ENGINE_CID, str(free))
        ok, out = replays(free)
        check('...and it replays', ok, out)
        A.click('.rk-dialog button:text-is("Close")')
        game(A).click('#againBtn')
        check('another free play game', play(A, 'free'))
        game(A).click('#saveBtn')
        wait_for(lambda: A.is_visible('.rk-dialog button:text-is("Allow once")'), 10)
        A.click('.rk-dialog button:text-is("Allow once")')
        check('...saved too (free play: any number)', wait_for(lambda: len(mine(T)) == 3, 8), str(len(mine(T))))
        A.click('.rk-dialog button:text-is("Close")')

        # a made-up score: refused as invalid before anyone is asked (the engine says no)
        listen(A)
        game(A).evaluate('() => { window.__heard.length = 0; }')
        sent = {k: v for k, v in free.items() if k not in ('$type', 'game', 'engine', 'createdAt')}
        send(A, {'kind': 'write-record', 'id': 'fake-1', 'action': 'create', 'collection': GAME, 'record': {**sent, 'score': sent['score'] + 1}})
        got = wait_for(lambda: heard(A, 'write-record-result'), 8) or []
        check('a record with a changed score: refused as invalid', [(m.get('id'), m.get('ok'), m.get('error')) for m in got] == [('fake-1', False, 'invalid')], str(got))
        check('...before anyone is asked (no prompt, no status)', not A.is_visible('.rk-dialog') and not heard(A, 'write-record-status'), str(heard(A, 'write-record-status')))
        check('...Raku says why in its console', any("a Prism game was refused (the board or score doesn't match the moves)" in l for l in logs), str([l for l in logs if 'refused' in l]))
        game(A).evaluate('() => { window.__heard.length = 0; }')
        claimed = {**{k: v for k, v in sent.items() if k != 'seed'}, 'mode': 'daily', 'day': TODAY}
        send(A, {'kind': 'write-record', 'id': 'fake-2', 'action': 'create', 'collection': GAME, 'record': claimed})
        got = wait_for(lambda: heard(A, 'write-record-result'), 8) or []
        check('a free play game claiming to be today’s daily: refused as invalid', [(m.get('ok'), m.get('error')) for m in got] == [(False, 'invalid')], str(got))
        check('no errors on the page', not errs, str(errs))

        # a copy of Prism at another address: not offered saving, its write-record refused
        open_tile(A, COPY_URI)
        wait_for(lambda: game(A) and game(A).inner_text('#who') == f'Playing as @{T_H}', 25)
        listen(A); time.sleep(0.3)
        game(A).evaluate('() => { window.__heard.length = 0; }')
        send(A, {'kind': 'hello', 'v': 1})
        wait_for(lambda: heard(A, 'player'), 5); time.sleep(0.5)
        check('a copy of Prism at another address: no can-save', heard(A, 'host') and not heard(A, 'can-save'), str(heard(A)))
        check('...its page says it doesn’t save here', play(A, 'free') and shown(game(A), '#saveNote') and not shown(game(A), '#saveBtn'))
        game(A).evaluate('() => { window.__heard.length = 0; }')
        send(A, {'kind': 'write-record', 'id': 'copy-1', 'action': 'create', 'collection': GAME, 'record': sent})
        got = wait_for(lambda: heard(A, 'write-record-result'), 8) or []
        check('...its write-record refused (not-allowed)', [(m.get('ok'), m.get('error')) for m in got] == [(False, 'not-allowed')], str(got))

        # Cosmic Junkyard: can-save for its own collection only
        open_tile(A, CJ_URI)
        wait_for(lambda: game(A), 25); listen(A); time.sleep(0.3)
        game(A).evaluate('() => { window.__heard.length = 0; }')
        send(A, {'kind': 'hello', 'v': 1})
        check('Cosmic Junkyard’s address: can-save for runs only, as before', wait_for(lambda: [m.get('collections') for m in heard(A, 'can-save')] == [['cafe.thunderbird.cosmicjunkyard.run']], 8), str(heard(A)))

        # a new version of Prism whose engine Raku hasn't approved (a rules change before Raku's update): can't save
        records[(T, TILE, PRISM_RKEY)] = ('bafyreiprismversiontwo', prism_record(T, prism_resources(T, engine=BONUS4)))
        open_tile(A, PRISM_URI)
        A.wait_for_timeout(500)
        A.click('button[aria-label="Reload this tile"]')
        check('Prism with an engine Raku hasn’t approved: still offered saving (its address)', wait_for(lambda: game(A) and game(A).inner_text('#who') == f'Playing as @{T_H}', 25))
        fetched = len([c for c in calls if 'getBlob' in c and raw_cid(BONUS4) in c])
        listen(A); time.sleep(0.3)
        game(A).evaluate('() => { window.__heard.length = 0; }')
        send(A, {'kind': 'write-record', 'id': 'new-engine-1', 'action': 'create', 'collection': GAME, 'record': sent})
        got = wait_for(lambda: heard(A, 'write-record-result'), 8) or []
        check('...but its games are refused (not-allowed), before anyone is asked', [(m.get('ok'), m.get('error')) for m in got] == [(False, 'not-allowed')] and not A.is_visible('.rk-dialog'), str(got))
        check('...Raku says why: an engine it hasn’t approved', any("isn't one Raku has approved" in l for l in logs), str([l for l in logs if 'refused' in l]))
        check('...and never ran it (Raku didn’t fetch it for checking)', len([c for c in calls if 'getBlob' in c and raw_cid(BONUS4) in c]) == fetched)
        records[(T, TILE, PRISM_RKEY)] = (PRISM_CID, prism_record(T, prism_resources(T)))
        check('no errors on the page (A)', not errs, str(errs))
        ctx.close()

        # ---- B: pyxorium.com, with a sign-in from before Prism joined "Raku": approve again first ----
        ctx, B, errsB, logsB = new_page(seed([P], scope=BEFORE_PRISM))
        B.goto(RAKU + '?loader=' + LOADER); B.wait_for_selector('.addr')
        open_tile(B, PRISM_URI)
        wait_for(lambda: game(B) and game(B).inner_text('#who') == f'Playing as @{P_H}', 25)
        check('a sign-in from before Prism: a daily game played', play(B, 'daily'))
        game(B).click('#saveBtn')
        check('...the prompt says "Raku" needs approving again', wait_for(lambda: B.is_visible('.rk-dialog .rk-ask'), 10), B.inner_text('.rk-dialog') if B.is_visible('.rk-dialog') else '')
        with B.expect_popup():
            B.click('.rk-dialog button:text-is("Allow once")')
        check('...Allow once: the small window, then saved', wait_for(lambda: mine(P) and status(B).startswith(f"Saved to @{P_H}'s account ✓"), 15), status(B))
        check('...with the new grant ("Raku" now covering Prism)', mine(P) and 'cafe.thunderbird.prism.game' in mine(P)[-1]['scope'], str(mine(P)[-1]['scope'][-120:] if mine(P) else ''))
        check('...its own daily game (another account: not refused)', mine(P) and mine(P)[-1]['body']['record'].get('day') == TODAY)
        B.screenshot(path=str(OUT / 'prism-saved.png'))
        check('no errors on the page (B)', not errsB, str(errsB))
        ctx.close()

        # ---- C: Prism in a tile post (Discover → Tile posts → Play here): the same checks, from the post ----
        ctx, C, errsC, logsC = new_page(seed([T]))
        C.goto(RAKU + '?loader=' + LOADER + '#t=raku%3Adiscover%2Fposts&a=0'); C.wait_for_selector('.discover')
        PP = '.tile-post:has(.post-text:text-is("Play Prism"))'
        check('a tile post of Prism on Discover, with Play here', wait_for(lambda: C.is_visible(f'{PP} .tp-play'), 20))
        C.click(f'{PP} .tp-play')
        check('Play here: Prism runs in its post', wait_for(lambda: game(C) and game(C).inner_text('#who') == f'Playing as @{T_H}', 25), str(game(C) and game(C).inner_text('#who')))
        n_fetch = len(engine_fetches())
        check('...a free play game played to its end in the post', play(C, 'free'))
        game(C).click('#saveBtn')
        check('Save: Raku checks the game in its engine, then its prompt over the whole window (PG2)',
              wait_for(lambda: C.is_visible('.rk-dialog .rk-game-label') and C.inner_text('.rk-dialog .rk-game-label') == 'Prism · free play', 10)
              and C.eval_on_selector('.rk-dialog', 'd => d.getBoundingClientRect().width') == 1280,
              C.inner_text('.rk-dialog') if C.is_visible('.rk-dialog') else str(logsC[-5:]))
        C.screenshot(path=str(OUT / 'prism-post-ask.png'))
        C.click('.rk-dialog button:text-is("Allow once")')
        check('...Allow once: saved', wait_for(lambda: len(mine(T)) == 4 and status(C).startswith(f"Saved to @{T_H}'s account ✓"), 8), status(C))
        rec = mine(T)[-1]['body']['record']
        check('...its game: the address and version the post plays; its engine: the approved one', rec['game'] == {'uri': f'at://{T}/{TILE}/{PRISM_RKEY}', 'cid': PRISM_CID} and rec.get('engine') == ENGINE_CID, str(rec)[:300])
        ok, out = replays(rec)
        check('...and it replays', ok, out)
        check('no errors on the page (C)', not errsC, str(errsC))
        ctx.close()
        b.close()
finally:
    servers.terminate(); replica.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
