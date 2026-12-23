# Ship, Captain, and Crew in Raku, in a browser (claude/ship-captain-crew-plan.md, stage 4: SC15 to SC20, SC30 to SC33): the
# real tile (every file of pyxorium/shipcaptaincrew-tile's tile\ folder) at its own address, through a replica of the tile
# loading server, with a stand-in account server; games are played by clicking. Raku's own line above the game and the six
# promises; the streak counted from the player's records; a daily saved with the engine's and the declaration's CIDs; a
# reload carrying on, before and after saving; free play never saved; a second daily refused; signing in from signed out
# bringing the game along; "Use another account" in the prompt; switching accounts restarting; no file with progress; an
# unapproved version getting no promises; a tile post; the phone; the line folded to Raku's pot (SC40), where it sits on five
# screens, remembered, and put back.
#
# Usage: python3 test/browser/check_scc_saves.py <work folder> <tiles-loading-server folder> <shipcaptaincrew-tile folder>
#   (needs what check_contagion_saves.py needs)
import base64, hashlib, json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
TILE_DIR = Path(sys.argv[3]).resolve() / 'tile'
RAKU_SRC = Path(__file__).resolve().parents[2]
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
T = 'did:plc:6vxjigxrqizmbo56gojxico3'; T_H = 'thunderbird.cafe'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_H = 'pyxorium.com'
TILE = 'ing.dasl.masl'
RKEY = '3n5c6eujlsc5y'
GAME = 'cafe.thunderbird.shipcaptaincrew.game'
LEXICON_PATH = f'/{GAME}.json'
ENGINE_CID = 'bafkreiav43lzidbp46hybo2cft2y2jeyhsoogtluwwfs6dyl2gahuwedx4'
DECLARATION_CID = 'bafkreihp6rlkonttbxa4uv37zs4kfjmm3c3pqhzzyvqcnsni2ly2f6oxl4'
LEXICON_CID = 'bafkreiex2hw2dye3dpp63ks7pqsuobynbwxdubpyncnccukxrqnjj56xpu'
FULL = ('repo?collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.sevenup.match'
        '&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.cosmicjunkyard.run'
        '&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.contagion.game&collection=cafe.thunderbird.shipcaptaincrew.game rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=*')
BEFORE = FULL.replace('&collection=cafe.thunderbird.shipcaptaincrew.game', '')

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
blobs = {}
def blob(did, data, ctype='application/octet-stream'):
    c = raw_cid(data); blobs[(did, c)] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': ctype, 'size': len(data)}
def res(did, data, ctype): return {'src': blob(did, data, ctype), 'content-type': ctype}

TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg'}
FILES = {('/' if f.name == 'index.html' else f'/{f.name}'): (f.name, TYPES[f.suffix]) for f in sorted(TILE_DIR.iterdir()) if f.name != 'manifest.json'}
def tile_resources(did, over=None):
    out = {p: res(did, (TILE_DIR / f).read_bytes(), t) for p, (f, t) in FILES.items()}
    for p, data in (over or {}).items(): out[p] = res(did, data, FILES[p][1])
    return out
assert raw_cid((TILE_DIR / 'engine.wasm').read_bytes()) == ENGINE_CID, 'the tile folder holds the approved engine'
assert raw_cid((TILE_DIR / 'declaration.json').read_bytes()) == DECLARATION_CID, '...declaration'
assert raw_cid((TILE_DIR / f'{GAME}.json').read_bytes()) == LEXICON_CID, '...lexicon copy'
LOOSE = (TILE_DIR / 'declaration.json').read_bytes().replace(b'"atMost": 1', b'"atMost": 2')
manifest = json.loads((TILE_DIR / 'manifest.json').read_text())
def tile_record(did, resources): return {'$type': TILE, 'tile': {**manifest, 'icons': [{'src': '/icon.png', 'sizes': '256x256'}], 'resources': resources}}
CID = 'bafyreiftbwt4frkvqo5fk4w4p2qp5tifwelitnpd5bhv6fzrb7kbloq5qq'
records = {(T, TILE, RKEY): (CID, tile_record(T, tile_resources(T)))}
POST_COLL = 'cafe.thunderbird.tile.post'
POSTS = {T: [{'uri': f'at://{T}/{POST_COLL}/3n5cscctilepost', 'cid': 'bafyreipostscc',
              'value': {'$type': POST_COLL, 'text': 'Play Ship, Captain, and Crew', 'tile': {'uri': f'at://{T}/{TILE}/{RKEY}', 'cid': CID},
                        'createdAt': time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime(time.time() - 3600))}}]}
calls = []; puts = []; written = {}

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
# The tile's own check of a saved game (its engine.js and scc-record.js, as any host would use them).
REPLAY = f'''import {{ readFileSync }} from 'node:fs';
const {{ loadEngine }} = await import({json.dumps((TILE_DIR / 'engine.js').as_uri())});
const {{ checkRecord }} = await import({json.dumps((TILE_DIR / 'scc-record.js').as_uri())});
const engine = await loadEngine(readFileSync({json.dumps(str(TILE_DIR / 'engine.wasm'))}));
const {{ $type, game, engine: e, declaration, createdAt, ...rec }} = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const r = checkRecord(engine, rec);
console.log(r.ok ? `checks out: ${{r.line}}` : `does NOT check out: ${{r.problem}}`);
process.exit(r.ok ? 0 : 1);'''
(W / 'replay.mjs').write_text(REPLAY)
def replays(rec):
    (W / 'rec.json').write_text(json.dumps(rec))
    out = subprocess.run(['node', str(W / 'replay.mjs'), str(W / 'rec.json')], capture_output=True, text=True)
    return out.returncode == 0, (out.stdout + out.stderr).strip()

URI = f'at://{T_H}/{TILE}/{RKEY}'
def today_denver():
    from datetime import datetime
    from zoneinfo import ZoneInfo
    return datetime.now(ZoneInfo('America/Denver')).strftime('%Y-%m-%d')
def short(day):
    from datetime import date
    d = date.fromisoformat(day); return d.strftime('%b ') + str(d.day)
TODAY = today_denver()
LEX_FIELDS = set(json.loads((TILE_DIR / f'{GAME}.json').read_text())['defs']['main']['record']['properties'])
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1'])
        HOSTS = ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                 'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**', 'https://relay1.us-east.bsky.network/**',
                 'https://rpg.actor/**', 'https://github.com/**']
        def new_page(script, w=1280, height=900):
            ctx = b.new_context(viewport={'width': w, 'height': height}, color_scheme='dark', reduced_motion='reduce')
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
        def text(page, sel):
            f = game(page)
            return f.evaluate('(s) => { const e = document.querySelector(s); return e && !e.closest("[hidden]") ? e.textContent.trim() : ""; }', sel) if f else ''
        def ready(page): return game(page) and game(page).evaluate('() => !!document.querySelector("#btns button") || !document.querySelector("#card").hidden')
        def button(page, starts):
            f = game(page)
            return f.evaluate('(s) => { const x = [...document.querySelectorAll("#btns button")].find((e) => !e.disabled && e.textContent.startsWith(s)); if (x) x.click(); return !!x; }', starts)
        def rows(page): return game(page).evaluate('() => document.querySelectorAll(".drow").length')
        def play(page, upto='end'):
            """The game by its own buttons: roll until the crew is in, then stop. upto='hunt': one roll only."""
            if not wait_for(lambda: button(page, 'Roll'), 10): return False
            if upto == 'hunt': return bool(wait_for(lambda: rows(page) >= 1 and game(page).evaluate('() => [...document.querySelectorAll("#btns button")].some((e) => !e.disabled)'), 15))
            end = time.time() + 40
            while time.time() < end:
                if game(page).evaluate('() => !document.querySelector("#card").hidden'): return True
                button(page, 'Stop') or button(page, 'Roll again')
                page.wait_for_timeout(100)
            return False
        def mine(did, coll=GAME): return [p for p in puts if p['did'] == did and p['body'].get('collection') == coll]
        def fetched(cid): return [c for c in calls if 'getBlob' in c and cid in c]

        def heading(page): return page.inner_text('.gp-line') if page.locator('.pane.front .gp-line, .tp-slot .gp-line').count() else ''
        LINE = 'Saves one game a day.'
        def promises(page):
            page.click('.gp-btn')
            out = page.eval_on_selector_all('.gp-box li', 'l => l.map((e) => e.textContent)')
            page.click('.gp-x'); return out
        def boot(page, uri=URI):
            page.goto(RAKU + '?loader=' + LOADER); page.wait_for_selector('.addr')
            open_tile(page, uri); return wait_for(lambda: ready(page), 25)
        def reload_tile(page): page.click('button[aria-label="Reload this tile"]'); page.wait_for_timeout(300); return wait_for(lambda: ready(page), 25)
        def past(day, uri=f'at://{T}/{TILE}/{RKEY}'): return {'uri': f'at://{T}/{GAME}/{day}', 'cid': 'bafyreipast', 'value': {'$type': GAME, 'day': day, 'mode': 'daily', 'game': {'uri': uri, 'cid': 'bafyreiolder'}, 'createdAt': f'{day}T20:00:00.000Z'}}
        from datetime import date, timedelta
        back = lambda n: (date.fromisoformat(TODAY) - timedelta(days=n)).isoformat()
        written[(T, GAME)] = [past(back(n)) for n in range(1, 17)] + [past(back(40), 'at://did:plc:someoneelse/ing.dasl.masl/x')]
        def switch(page, handle):
            page.click('button[aria-label^="Your accounts"]'); page.click(f'.account-menu .acct-row:has-text("@{handle}")')
            if page.is_visible('.account-menu'): page.keyboard.press('Escape')

        # ---- A: signed in as thunderbird.cafe ----
        ctx, A, errs, logs = new_page(seed([T, P]))
        check('the game runs in Raku through the loader', boot(A), str(logs[-5:]))
        check('Raku’s own line, outside the game’s frame', wait_for(lambda: heading(A) == LINE, 8), heading(A))
        box = A.evaluate('() => { const s = document.querySelector(".pane.front .game-promises").getBoundingClientRect(), f = document.querySelector(".pane.front .tile-frame").getBoundingClientRect(), p = document.querySelector(".pane.front").getBoundingClientRect(); return [s.top - p.top, f.top - s.bottom, p.bottom - f.bottom, s.height]; }')
        check('...on top, the game filling the rest', abs(box[0]) < 1 and abs(box[1]) < 1 and abs(box[2]) < 1 and box[3] < 60, str(box))
        got = promises(A)
        check('the six promises, in order', len(got) == 6 and got[0].startswith('Raku isn’t telling') and 'asks you first' in got[2] and got[4].endswith('two numbers.') and 'reload' in got[5], str(got))
        A.click('.gp-btn'); A.screenshot(path=str(OUT / 'scc-promises.png'))
        A.keyboard.press('Escape'); check('...Escape closes the list', not A.is_visible('.gp-box'))
        check('...the approved files, by their CIDs', all(fetched(c) for c in (DECLARATION_CID, ENGINE_CID, LEXICON_CID)))
        check('one roll of the daily', play(A, 'hunt')); n = rows(A)
        check('...kept in this browser, for this account', wait_for(lambda: A.evaluate('(k) => !!localStorage.getItem(k)', f'raku-kept-game:shipcaptaincrew:{T}'), 5))
        reload_tile(A)
        check('a reload carries on from the same roll', wait_for(lambda: rows(A) == n, 8), f'{rows(A)} {n}')
        check('played to the end', (game(A).evaluate('() => !document.querySelector("#card").hidden') or play(A)))
        check('the streak so far, from the account’s own records', wait_for(lambda: text(A, '#cP') == '16-day streak so far. Save this game to keep it going.', 8), text(A, '#cP'))
        listen(A); game(A).evaluate('() => { window.__heard.length = 0; }'); send(A, {'kind': 'hello', 'v': 1})
        wait_for(lambda: heard(A, 'streak'), 8)
        check('...the game is told two numbers and nothing about who plays', heard(A, 'streak') == [{'kind': 'streak', 'current': 16, 'longest': 16}] and not heard(A, 'player') and not heard(A, 'sprite-status') and T not in json.dumps(heard(A)), str(heard(A)))
        game(A).click('#save')
        check('Save: checked, then Raku asks', wait_for(lambda: A.is_visible('.rk-dialog') and A.inner_text('.rk-dialog h2') == f'Save this game to @{T_H}?', 12), str(logs[-4:]))
        t = A.inner_text('.rk-dialog')
        check('...the engine’s label, the statement', f'Ship, Captain, and Crew · daily, {short(TODAY)}' in t and "Isn't told who you are." in t, t)
        A.screenshot(path=str(OUT / 'scc-ask.png'))
        A.click('.rk-dialog button:text-is("Allow once")')
        check('saved', wait_for(lambda: mine(T), 8)); rec = mine(T)[-1]['body']['record'] if mine(T) else {}
        check('...with the engine’s and the declaration’s CIDs', rec.get('engine') == ENGINE_CID and rec.get('declaration') == DECLARATION_CID and rec.get('day') == TODAY, str(rec))
        check('...only the lexicon’s fields', set(rec) - {'$type'} <= LEX_FIELDS and 'order' in rec, str(list(rec)))
        good, out = replays(rec); check('...and it checks out with the tile’s own engine', good, out)
        check('the card: 17 days, never 16 once saved', wait_for(lambda: text(A, '#cP') == '17-day streak. Your longest is 17.', 8), text(A, '#cP'))
        A.click('.rk-dialog button:text-is("Close")')
        reload_tile(A)
        check('a reload shows the finished card, saved', wait_for(lambda: text(A, '#save') == 'Saved' and text(A, '#cP').startswith('17-day streak.'), 10), text(A, '#save') + text(A, '#cP'))
        game(A).evaluate('() => document.querySelector("#freeBtn").click()')
        check('free play, one roll', play(A, 'hunt'))
        reload_tile(A)
        check('...a reload comes back to the free game', wait_for(lambda: rows(A) >= 1 and game(A).evaluate('() => document.querySelector("#card").hidden'), 8))
        play(A); check('...no saving, no streak for free play', text(A, '#save') == '' and text(A, '#cP') == '')
        sent = {k: v for k, v in rec.items() if k not in ('$type', 'game', 'engine', 'declaration', 'createdAt')}
        def ask(page, rid, record):
            listen(page); game(page).evaluate('() => { window.__heard.length = 0; }')
            send(page, {'kind': 'write-record', 'id': rid, 'action': 'create', 'collection': GAME, 'record': record})
            return [(m.get('ok'), m.get('error')) for m in (wait_for(lambda: heard(page, 'write-record-result'), 10) or [])]
        for name, bad in [('a changed score', {**sent, 'score': sent['score'] + 1}), ('a free game', {**{k: v for k, v in sent.items() if k != 'day'}, 'mode': 'free', 'seed': 5}), ('the game naming its own declaration', {**sent, 'declaration': DECLARATION_CID})]:
            check(f'{name}: refused before anyone is asked', ask(A, 'bad', bad) == [(False, 'invalid')] and not A.is_visible('.rk-dialog'))
        # a file: just the tile, no box
        with A.expect_download(timeout=20000) as dl: A.click('button[aria-label*="as a file"]')
        check('saving the tile as a file: at once, with no "With your progress"', not A.is_visible('.savefile-choice') and dl.value.suggested_filename.endswith('.tile'), dl.value.suggested_filename)
        A.wait_for_timeout(400)
        # another account: its own game
        A.wait_for_timeout(300); old = game(A)
        switch(A, P_H)
        check('switching accounts restarts it with that account’s game (none yet)', wait_for(lambda: game(A) and game(A) != old and ready(A) and rows(A) == 0 and game(A).evaluate('() => document.querySelector("#card").hidden'), 25))
        switch(A, T_H)
        check('...and back: this account’s own again', wait_for(lambda: ready(A) and game(A).evaluate('() => { document.querySelector("#dailyBtn").click(); return document.querySelector("#save")?.textContent === "Saved"; }'), 25))
        check('no errors on the page (A)', not errs, str(errs)); ctx.close()

        # ---- F: the line folded to the pot (SC40), on five screens ----
        SPOT = """() => { const pane = document.querySelector('.pane.front'), P = pane.getBoundingClientRect(), pot = pane.querySelector('.gp-pot img').getBoundingClientRect(), f = pane.querySelector('.tile-frame').getBoundingClientRect();
          const post = [...document.querySelectorAll('button')].filter((e) => /post/i.test(e.getAttribute('aria-label') || e.title || e.textContent) && e.getBoundingClientRect().width && e.getBoundingClientRect().top < P.top).pop().getBoundingClientRect();
          return { post: [post.right, post.bottom], pot: [pot.left, pot.top, pot.right, pot.bottom], pane: [P.left, P.top, P.right], frame: [f.top - P.top, P.bottom - f.bottom], bg: getComputedStyle(pane.querySelector('.gp-pot')).backgroundColor, line: pane.querySelector('.game-promises').offsetHeight }; }"""
        for w, tall in ((1280, 900), (412, 830), (390, 780), (360, 640), (320, 568)):
            ctx, F, errsF, logsF = new_page(seed([T]), w, tall)
            boot(F); wait_for(lambda: heading(F) == LINE, 8)
            check(f'{w} wide: the line shows first, on one line', F.is_visible('.gp-fold') and not F.is_visible('.gp-pot') and F.eval_on_selector('.pane.front .game-promises', 'e => e.offsetHeight') <= 37)
            F.click('.gp-fold'); F.wait_for_timeout(500)
            s = F.evaluate(SPOT)
            r = game(F).evaluate("() => { const r = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Rules').getBoundingClientRect(); return [r.top, r.right, r.bottom]; }")
            check('...Fold: only the pot, nothing behind it, the game over the whole tab', F.is_visible('.gp-pot') and s['line'] == 0 and s['frame'] == [0, 0] and s['bg'] == 'rgba(0, 0, 0, 0)', str(s))
            above, below = s['pane'][1] + r[0] - s['post'][1], s['pot'][1] + 2 - (s['pane'][1] + r[2])
            check('...as far under Rules as Rules is under Post', abs(above - below) <= 1, f'{above} {below}')
            check('...its right side in line with ' + ('Post' if w < 700 else 'Rules'), abs(s['pot'][2] - (s['post'][0] if w < 700 else s['pane'][0] + r[1])) <= 1, str(s))
            F.screenshot(path=str(OUT / f'scc-pot-{w}.png'))
            F.click('.gp-pot')
            check('...a press opens the six promises', F.is_visible('.gp-box') and F.locator('.gp-box li').count() == 6)
            if w == 390: F.screenshot(path=str(OUT / 'scc-pot-open.png'))
            F.keyboard.press('Escape'); check('...Escape closes them, the pot has the keys', not F.is_visible('.gp-box') and F.evaluate('() => document.activeElement.className') == 'gp-pot')
            if w in (1280, 390):
                F.reload(); wait_for(lambda: ready(F), 25)
                check('...still folded after Raku reloads', wait_for(lambda: F.is_visible('.gp-pot'), 8) and not F.is_visible('.game-promises'))
                play(F); F.wait_for_timeout(300); F.screenshot(path=str(OUT / f'scc-pot-{w}-end.png'))
                F.click('.gp-pot'); F.click('.gp-unfold')
                check('...and the line put back from the list', F.is_visible('.gp-btn') and not F.is_visible('.gp-pot') and not F.is_visible('.gp-box'))
            check('no errors on the page (F)', not errsF, str(errsF)); ctx.close()

        # ---- B: a second daily refused, then "Use another account" from the prompt ----
        ctx, B, errsB, logsB = new_page(seed([T, P]))
        boot(B); play(B); game(B).click('#save')
        wait_for(lambda: B.is_visible('.rk-dialog button:text-is("Allow once")'), 12); B.click('.rk-dialog button:text-is("Allow once")')
        want = f'@{T_H} has already saved the daily Ship, Captain, and Crew game for {short(TODAY)}. One daily game a day is saved to each account.'
        check('a second daily for the day: not saved, saying why', wait_for(lambda: B.is_visible('.rk-refused') and B.inner_text('.rk-refused') == want, 8) and len(mine(T)) == 1)
        B.click('.rk-dialog button:text-is("Use another account")'); B.click(f'.rk-dialog .acct-row:has-text("@{P_H}")')
        check('...another account chosen in the prompt: the game stays', wait_for(lambda: B.is_visible('.rk-dialog button:text-is("Allow once")') and B.inner_text('.rk-dialog h2') == f'Save this game to @{P_H}?', 8) and text(B, '#save') != '')
        B.click('.rk-dialog button:text-is("Allow once")')
        check('...saved there, with that account’s streak', wait_for(lambda: mine(P) and text(B, '#cP') == '1-day streak. Your longest is 1.', 10), text(B, '#cP'))
        B.click('.rk-dialog button:text-is("Close")'); reload_tile(B)
        check('...and it is that account’s game after a reload', wait_for(lambda: text(B, '#save') == 'Saved', 10), text(B, '#save'))
        B.evaluate('(k) => localStorage.setItem("raku-always", JSON.stringify({ [k]: true }))', f'{P} shipcaptaincrew')
        check('with "Always" chosen, the promise says so', 'without asking, as you chose' in promises(B)[2])
        B.click('.gp-btn'); B.click('.gp-about')
        check('the fine print: the About page, at its place', wait_for(lambda: B.is_visible('[data-part="promises"]') and 'WebRTC' in B.inner_text('[data-part="promises"]'), 5) and B.eval_on_selector('[data-part="promises"]', 'e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }'))
        B.screenshot(path=str(OUT / 'scc-about.png'))
        check('no errors on the page (B)', not errsB, str(errsB)); ctx.close()

        # ---- C: signed out, on a phone; then signing in brings the game along ----
        written.clear(); puts.clear()
        ctx, C, errsC, logsC = new_page(seed([]), 390, 780)
        boot(C); wait_for(lambda: heading(C) == LINE, 8)
        C.screenshot(path=str(OUT / 'scc-phone.png'))
        check('phone: nothing wider than the screen', C.evaluate('() => document.documentElement.scrollWidth <= innerWidth'))
        C.click('.gp-btn'); C.screenshot(path=str(OUT / 'scc-phone-promises.png')); C.click('.gp-x')
        play(C); check('signed out: a finished game says nothing about a streak', text(C, '#cP') == '' or text(C, '#cP').startswith('Save') is False, text(C, '#cP'))
        kept = C.evaluate('() => localStorage.getItem("raku-kept-game:shipcaptaincrew:signed-out")')
        game(C).click('#save'); wait_for(lambda: C.is_visible('.rk-dialog input'), 12)
        C.fill('.rk-dialog input', T_H)
        with C.expect_popup(): C.click('.rk-dialog button:text-is("Sign in")')
        check('signing in to save: the same game, then Raku asks', wait_for(lambda: C.is_visible('.rk-dialog button:text-is("Allow once")'), 15) and text(C, '#save') != '')
        slots = C.evaluate('() => Object.keys(localStorage).filter((k) => k.startsWith("raku-kept-game:"))')
        check('...the game moved into that account’s slot', slots == [f'raku-kept-game:shipcaptaincrew:{T}'] and C.evaluate('(k) => localStorage.getItem(k)', slots[0]) == kept, str(slots))
        C.click('.rk-dialog button:text-is("Allow once")')
        check('...saved, a 1-day streak', wait_for(lambda: mine(T) and text(C, '#cP') == '1-day streak. Your longest is 1.', 10), text(C, '#cP'))
        C.screenshot(path=str(OUT / 'scc-phone-saved.png'))
        check('no errors on the page (C)', not errsC, str(errsC)); ctx.close()

        # ---- D: in a tile post ----
        written.clear(); puts.clear()
        ctx, D, errsD, logsD = new_page(seed([T]))
        D.goto(RAKU + '?loader=' + LOADER + '#t=raku%3Adiscover%2Fposts&a=0'); D.wait_for_selector('.discover')
        PP = '.tile-post:has(.post-text:text-is("Play Ship, Captain, and Crew"))'
        wait_for(lambda: D.is_visible(f'{PP} .tp-play'), 20); D.click(f'{PP} .tp-play')
        check('in a tile post: Raku’s line above the game, with no Fold', wait_for(lambda: ready(D) and heading(D) == LINE, 25) and not D.is_visible('.gp-fold') and not D.is_visible('.gp-pot'), heading(D))
        D.wait_for_timeout(500); D.screenshot(path=str(OUT / 'scc-post.png'))
        over = D.evaluate("""() => { const slot = document.querySelector('.tp-slot.has-promises'); const b = (e) => e.getBoundingClientRect(); const hit = (x, y) => x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom;
          const words = [...slot.querySelectorAll('.gp-line, .gp-btn')].map(b), btns = [...slot.parentElement.querySelectorAll('.tp-stop, .tp-expand, .card-corner button')].map(b).filter((r) => r.width); return words.some((w) => btns.some((x) => hit(w, x))); }""")
        check('...clear of the post’s own buttons', over is False)
        D.click(f'{PP} .tp-expand'); D.wait_for_timeout(900)
        check('...expanded, it can fold, as in a tab', D.is_visible('.tp-slot.expanded .gp-fold'))
        D.click('.gp-fold'); D.wait_for_timeout(400); D.screenshot(path=str(OUT / 'scc-post-expanded.png'))
        check('...to the pot', D.is_visible('.tp-slot.expanded .gp-pot') and not D.is_visible('.game-promises'))
        D.keyboard.press('Escape'); D.wait_for_timeout(900)
        check('...and small again, the line is there though folded', D.locator('.tp-slot.expanded').count() == 0 and D.is_visible('.game-promises') and not D.is_visible('.gp-pot'))
        check('...played and saved', play(D) and (game(D).evaluate('() => document.querySelector("#save").click()') or True) and wait_for(lambda: D.is_visible('.rk-dialog button:text-is("Allow once")'), 12))
        D.click('.rk-dialog button:text-is("Allow once")')
        check('...with its streak', wait_for(lambda: mine(T) and text(D, '#cP') == '1-day streak. Your longest is 1.', 10), text(D, '#cP'))
        D.click('.rk-dialog button:text-is("Close")'); D.click(f'{PP} .tp-stop')
        check('Stop takes the line away', wait_for(lambda: D.locator('.game-promises').count() == 0, 5))
        open_tile(D, URI)
        check('the same game in a tab: carries on from the post', wait_for(lambda: ready(D) and text(D, '#save') == 'Saved', 25), text(D, '#save'))
        # a version with a loosened declaration
        records[(T, TILE, RKEY)] = ('bafyreisccloosenedversionforthecheck', tile_record(T, tile_resources(T, {'/declaration.json': LOOSE})))
        D.click('button[aria-label="Reload this tile"]'); D.wait_for_timeout(500); wait_for(lambda: ready(D), 25); D.wait_for_timeout(500)
        check('a version Raku hasn’t approved: no line, no promises', D.locator('.game-promises').count() == 0)
        check('...and it can’t save', ask(D, 'loose', sent) == [(False, 'not-allowed')] and not fetched(raw_cid(LOOSE)))
        check('no errors on the page (D)', not errsD, str(errsD)); ctx.close()
        b.close()
finally:
    servers.terminate(); replica.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
