# Daisy's saved state in a browser (claude/ship-captain-crew-plan.md, DS1 to DS14): a match against the bot saved to a file
# in Raku and picked up again, on another "computer" and on a phone-sized page. Through the loader replica with Daisy's own
# tiles as they'd be published (daisy-tiles, publishFiles), a stand-in account server that keeps records and honours
# swapRecord, and the stand-in sign-in:
#   - the save button and its box at the bot table; nothing to save before the coin; mid-turn: "Bank or bust first";
#     during the bot's turn it waits, then saves; signed out: sign in first; an older sign-in: approve "Raku" again;
#   - the file: the house's tile plus one state block, no seed in it; the checkpoint: the match, the file's own CID, the time;
#   - saving moves the match: it ends in that tab, the same file can be downloaded again, a new match starts clean;
#   - opened elsewhere: the welcome-back card with the score and the check line, no tiles shown yet; Carry on marks it picked
#     up and the table goes on at the same score with fresh dice; played to the end, saved as a record marked `resumed`
#     that passes Daisy's own check;
#   - refused, calmly: the same file again, an older save, a changed roll, a stranger's note missing; a new match from there;
#   - two devices pressing Carry on at once: only one gets it; the house's plain tile still opens as a tile file;
#   - your own tile on top on a phone; no errors.
# Usage: python3 test/browser/check_daisy_save.py <work folder> <tiles-loading-server folder> <daisy-tiles folder> [--break=order|swap|once|card|resume|early]
import base64, hashlib, json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs, unquote
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER, DAISY = Path(sys.argv[2]).resolve(), Path(sys.argv[3]).resolve()
BREAK = next((a.split('=', 1)[1] for a in sys.argv[4:] if a.startswith('--break=')), None)
SRC = Path(__file__).resolve().parents[2]
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
A, A_H = 'did:plc:rqbqpaaluty5v47jwciowpik', 'pyxorium.com'
T, T_H = 'did:plc:6vxjigxrqizmbo56gojxico3', 'thunderbird.cafe'
HANDLES = {A: A_H, T: T_H, 'did:plc:hd2efebmfhpqcusfya4lguce': 'dicesprite.thunderbird.cafe'}
CHECKPOINT, MATCH = 'cafe.thunderbird.daisy.checkpoint', 'cafe.thunderbird.daisy.match'

def node_json(code, *args): return json.loads(subprocess.run(['node', '--input-type=module', '-e', code, *args], capture_output=True, text=True, check=True).stdout)
def cid_of(b, codec=0x55): return 'b' + base64.b32encode(bytes([1, codec, 0x12, 0x20]) + hashlib.sha256(b).digest()).decode().lower().rstrip('=')
PINS = node_json(f"import {{ TABLES }} from '{SRC}/src/config.js'; process.stdout.write(JSON.stringify(TABLES.daisy))")
blobs, records = {}, {}
for role in ('house', 'player'):
    t = node_json(f"import {{ publishFiles, TILES }} from '{DAISY}/scripts/tiles.mjs'; process.stdout.write(JSON.stringify({{ name: TILES.{role}.name, files: publishFiles('{role}').map((f) => ({{ path: f.path, type: f.contentType, b: Buffer.from(f.bytes).toString('base64') }})) }}))")
    res = {}
    for f in t['files']:
        b = base64.b64decode(f['b']); c = cid_of(b); blobs[c] = b
        res[f['path']] = {'src': {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': f['type'], 'size': len(b)}, 'content-type': f['type']}
    did, col, rkey = PINS[role]['uri'].replace('at://', '').split('/')
    records[(did, col, rkey)] = (PINS[role]['cid'], {'$type': col, 'tile': {'name': t['name'], 'resources': res}, 'createdAt': '2026-10-21T17:22:20.026Z'})

puts = []
def route(r):
    u = urlparse(r.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    if u.hostname == 'plc.directory':
        did = unquote(u.path.strip('/'))
        return js({'id': did, 'alsoKnownAs': [f'at://{HANDLES[did]}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': PDS}]}) if did in HANDLES else js({}, 404)
    if u.hostname == 'public.api.bsky.app':
        if u.path.endswith('resolveHandle'):
            did = {h: d for d, h in HANDLES.items()}.get(q.get('handle')); return js({'did': did}) if did else js({}, 400)
        if u.path.endswith('getProfile'): return js({'did': q.get('actor'), 'labels': []})
        return js({'profiles': []})
    if u.hostname == 'typeahead.waow.tech': return js({'actors': []})
    if u.hostname == 'lexicographer.space': return js({'version': 1, 'salt': 'x', 'accounts': [], 'tiles': []})
    if u.hostname == 'pds.fakepds.net':
        if u.path.endswith('putRecord'):
            b = json.loads(r.request.post_data); did = q.get('standin_did'); key = (did, b['collection'], b['rkey'])
            if b['repo'] != did or f"repo:{b['collection']}" not in q.get('standin_scope', ''):
                if f"collection={b['collection']}" not in q.get('standin_scope', ''): return js({'error': 'ScopeMissingError'}, 403)
            if 'swapRecord' in b and (records.get(key) or (None,))[0] != b['swapRecord']: return js({'error': 'InvalidSwap', 'message': 'Record was at another CID'}, 400)
            cid = cid_of(json.dumps(b['record'], sort_keys=True).encode(), 0x71)
            records[key] = (cid, b['record']); puts.append((key, b))
            return js({'uri': 'at://' + '/'.join(key), 'cid': cid})
        if u.path.endswith('repo.getRecord'):
            k = (q.get('repo'), q.get('collection'), q.get('rkey'))
            return js({'uri': 'at://' + '/'.join(k), 'cid': records[k][0], 'value': records[k][1]}) if k in records else js({'error': 'RecordNotFound'}, 400)
        if u.path.endswith('listRecords'):
            return js({'records': [{'uri': 'at://' + '/'.join(k), 'cid': c, 'value': v} for k, (c, v) in records.items() if k[0] == q.get('repo') and k[1] == q.get('collection')]})
        if u.path.endswith('getBlob'):
            b = blobs.get(q.get('cid')); return r.fulfill(status=200 if b else 404, headers={**cors, 'content-type': 'application/octet-stream'}, body=b or b'')
    r.fulfill(status=404, headers=cors, body='')

# ---- a copy of Raku, bundled ----
COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(SRC / 'node_modules', COPY / 'node_modules')
def breaks(path, old, new):
    p = COPY / path; s = p.read_text(); s2 = s.replace(old, new); assert s2 != s, old; p.write_text(s2)
if BREAK == 'order': breaks('src/tables/daisy-save.js', 'const file = await rawCid(made.bytes);', "const file = 'bafkreiwrong';")
if BREAK == 'swap': breaks('src/tables/daisy-save.js', 'swapRecord: read.cid, ', '')
if BREAK == 'once': breaks('src/tables/daisy-save.js', "return value.pickedUpAt ? 'used' : 'ok';", "return 'ok';")
if BREAK == 'early': breaks('src/tables/daisy.js', 'if (again && !has.bot) return;', '')
if BREAK == 'card': breaks('src/tables/daisy.js', "seats.classList.add('daisy-seats-waiting');", '')
if BREAK == 'resume': breaks('src/tables/daisy.js', '...(again ? { resume: true } : {})', '')
site = W / 'site' / 'assets'
if site.exists(): shutil.rmtree(site)
site.mkdir(parents=True)
esbuild = shutil.which('esbuild') or next((str(p) for p in [SRC / 'node_modules' / '.bin' / 'esbuild', Path('/opt/npm-tools/node_modules/.bin/esbuild')] if p.exists()), 'esbuild')
env = {**os.environ, 'NODE_PATH': f"{SRC / 'node_modules'}:/opt/npm-tools/node_modules"}
subprocess.run([esbuild, str(COPY / 'src/main.js'), '--bundle', '--format=esm', f'--outdir={site}', '--log-level=error', f'--alias:@atproto/oauth-client-browser={COPY}/test/browser/oauth-standin.js', '--define:__RAKU_BUILD__="test-1"'], check=True, env=env, cwd=str(COPY))
subprocess.run([esbuild, str(COPY / 'src/tile-file-worker.js'), '--bundle', '--format=esm', f'--outfile={site}/tile-file-worker.js', '--log-level=error'], check=True, env=env, cwd=str(COPY))
(W / 'read.mjs').write_text(f"import {{ readFileSync }} from 'node:fs'; import {{ readTileFile }} from '{COPY}/src/tile-file.js'; const r = await readTileFile(new Uint8Array(readFileSync(process.argv[2]))); process.stdout.write(JSON.stringify({{ ok: r.ok, state: r.state, name: r.name }}));")
def read(path): return json.loads(subprocess.run(['node', str(W / 'read.mjs'), str(path)], capture_output=True, text=True, check=True).stdout)
def remake(path, out, data):
    code = f"import {{ readFileSync, writeFileSync }} from 'node:fs'; import {{ withState }} from '{COPY}/src/tile-save.js'; const [f, o, d] = process.argv.slice(-3); const r = await withState(new Uint8Array(readFileSync(f)), JSON.parse(d)); writeFileSync(o, r.bytes);"
    (W / 'remake.mjs').write_text(code); subprocess.run(['node', str(W / 'remake.mjs'), str(path), str(out), json.dumps(data)], check=True)
procs = [subprocess.Popen(['node', str(COPY / 'test/browser/servers.mjs'), str(W), str(COPY)], stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT),
         subprocess.Popen(['node', str(COPY / 'test/browser/loader-replica.mjs'), str(LOADING_SERVER)], stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)]
time.sleep(1.5)

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond))); print(('PASS ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail != '' and not cond else ''), flush=True)
def wait_for(pg, fn, timeout=15.0):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v: return v
        except Exception: pass
        try:      # a tile that didn't load (now and then, at a cold start): Raku's own Try again, as a person would
            for sel in ('.pane.front .table-note button', '.pane.front .seat-retry'):
                if pg.is_visible(sel): pg.click(sel, timeout=500)
        except Exception: pass
        pg.wait_for_timeout(100)
    return None
def computer(b, size=(1280, 900), signed=None, old=False):
    ctx = b.new_context(viewport={'width': size[0], 'height': size[1]}, accept_downloads=True)
    for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**', 'https://cdn.bsky.app/**', 'https://typeahead.waow.tech/**', 'https://appmosphe.re/**', 'https://relay1.us-east.bsky.network/**']: ctx.route(host, route)
    # The slowest order there is, on demand (window.__hold = ms): the second house's save-state hello (the bot's) comes late,
    # so Carry on is pressed before it has the saved match in hand.
    ctx.add_init_script("""addEventListener('message', (e) => { const d = e.data;
      if (!window.__hold || !e.isTrusted || !d || d.action !== 'tiles-protocol-up-state-payload' || d.payload.type !== 'hello') return;
      if (!window.__firstHouse) { window.__firstHouse = e.source; return; }
      e.stopImmediatePropagation(); const source = e.source, ms = window.__hold; window.__hold = 0; window.__held = true;
      setTimeout(() => dispatchEvent(new MessageEvent('message', { data: d, source })), ms); }, true);""")
    pg = ctx.new_page(); pg._errs = []
    pg.on('pageerror', lambda e: pg._errs.append(str(e)))
    pg.on('console', lambda m: pg._errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text and 'form-src' not in m.text else None)
    return ctx, pg
def go(pg, uri=''): pg.goto(RAKU + '?loader=' + LOADER + (f'#t={uri}&a=0' if uri else ''))
FR = '.pane.front'
def tile(pg, who='mine'): return pg.frame_locator(f'{FR} .seat-{who} iframe').frame_locator('iframe')
def drv(pg, expr): return pg.evaluate(f"(() => {{ const d = window.__raku && __raku.table && __raku.table.driver; return d ? {expr} : null; }})()")
def sh(pg): return json.loads(drv(pg, 'JSON.stringify(d.snapshot ? d.snapshot.shared : null)') or 'null')
def note(pg): return pg.inner_text('.note')
def click(pg, btn):
    el = tile(pg).locator(btn)
    if el.is_visible() and el.is_enabled(): el.click(timeout=2000); return True
    return False
def play_until(pg, stop, bank_at=6, timeout=150):
    end = time.time() + timeout
    while time.time() < end:
        s = sh(pg)
        if s and stop(s): return True
        if s and s['phase'] == 'over': return False
        try:
            if s and s['play'] and s['play']['turn'] == 1 and not s['pending']:
                click(pg, '#bank' if sum(s['play']['turnRolls']) >= bank_at else '#roll')
        except Exception: pass
        pg.wait_for_timeout(150)
    return False
clean = lambda s: s['phase'] == 'playing' and s['play']['turn'] == 1 and not s['play']['turnRolls'] and not s['pending']
def start_match(pg):
    ok = wait_for(pg, lambda: tile(pg).locator('.glaze[data-id="jade"]').is_visible(), 40)
    tile(pg).locator('.glaze[data-id="jade"]').click()
    return ok and wait_for(pg, lambda: sh(pg)['phase'] == 'playing', 15)
def signin(pg, handle=A_H):
    d = f'{FR} .rk-dialog'
    wait_for(pg, lambda: pg.is_visible(f'{d} .signin-handle'), 8)
    if not pg.get_attribute(f'{d} .signin-handle', 'readonly') is not None: pg.fill(f'{d} .signin-handle', handle)
    pg.click(f'{d} .signin-form button.primary')
def save(pg, name, choice='progress', before=None):
    if pg.is_visible('.note-x'): pg.click('.note-x')          # the last line, so only this save's is read
    pg.click('.save-file-btn')
    with pg.expect_download(timeout=60000) as dl:
        pg.click(f'.savefile-choice[data-choice="{choice}"]')
        if before: before()
        # (the wait can outlast a slow bot; if nothing comes, say what Raku said)
        if not wait_for(pg, lambda: 'Your match is inside' in note(pg) or 'without your match' in note(pg) or 'Couldn’t' in note(pg) or 'Bank or bust' in note(pg) or 'is over' in note(pg), 55) or 'Saved' not in note(pg):
            if (sh(pg) or {}).get('phase') == 'over': raise Luck()
            raise SystemExit(f'no file: Raku says "{note(pg)}"; {drv(pg, "JSON.stringify([d.snapshot.shared.play, d.snapshot.shared.pending, d.botSnapshot.shared.pending])")}')
    p = W / name; dl.value.save_as(p); return p, dl.value.suggested_filename
def open_file(pg, path): pg.set_input_files('input[type=file]', str(path))
def card(pg): return pg.inner_text(f'{FR} .daisy-back') if pg.is_visible(f'{FR} .daisy-back') else ''
def card_says(pg, words, t=30): return wait_for(pg, lambda: words in card(pg), t)

# The dice are real: now and then the bot wins before the check has made its two saves. Then it starts over (a new run).
class Luck(Exception): pass
again = False
t0 = time.time()
try:
  with sync_playwright() as p:
    b = p.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    print('1. Saving', flush=True)
    ca, a = computer(b); go(a, 'raku%3Atable%2Fdaisy%2Fbot')
    check('the save button comes once the house says it can save', wait_for(a, lambda: a.is_visible('.save-file-btn'), 40))
    a.click('.save-file-btn')
    box = a.inner_text('.savefile-box')
    check('the box: this match, both choices, what the file and the public note are', all(w in box for w in ['Save this match as a file', 'Just the tile', 'With your progress', 'public note', 'moves into the file and ends here', 'pick it up once']), box)
    a.screenshot(path=str(OUT / '1-box.png')); a.keyboard.press('Escape')
    a.click('.save-file-btn'); a.click('.savefile-choice[data-choice="progress"]'); signin(a)
    check('signed out: sign in first; before the coin there\'s nothing to save', wait_for(a, lambda: 'nothing to save yet' in note(a), 15), note(a))
    start_match(a)
    play_until(a, lambda s: s['phase'] == 'playing' and s['play']['turn'] == 1 and s['play']['turnRolls'] and not s['pending'], bank_at=99)
    a.click('.save-file-btn'); a.click('.savefile-choice[data-choice="progress"]')
    check('mid-turn: "Bank or bust first, then save."', wait_for(a, lambda: 'Bank or bust first' in note(a), 8), note(a))
    a.set_viewport_size({'width': 2560, 'height': 900})
    at = a.evaluate("""() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const t = r('.note-text'), x = r('.note-x'), f = r('.pane.front .table-foot > span'), q = r('.pane.front .table-seats');
      return { mid: (t.left + x.right) / 2, gap: x.left - t.right, foot: f.left - q.left, note: getComputedStyle(document.querySelector('.note')).backgroundColor, page: getComputedStyle(document.body).backgroundColor }; }""")
    check('on a very wide screen the message is in the middle, its × beside it, and the text under the table starts where the table does', abs(at['mid'] - 1280) < 4 and at['gap'] < 12 and abs(at['foot']) < 2, str(at))
    a.screenshot(path=str(OUT / '1-strip-wide.png')); a.set_viewport_size({'width': 1280, 'height': 900})
    check('…no note was written', not [x for x in puts if x[0][1] == CHECKPOINT])
    plain, pname = save(a, 'plain.tile', 'plain')
    check('"Just the tile": the house\'s tile with no match; the match goes on', read(plain)['state']['status'] == 'none' and 'without your match' in note(a) and not card(a), pname)
    # to the bot's turn, then save during it
    play_until(a, lambda s: s['play']['turn'] == 2, bank_at=1)
    f1, name = save(a, 'one.tile', before=lambda: check('during the bot\'s turn: it waits, and says so', wait_for(a, lambda: 'The bot is playing' in note(a), 3), note(a)))
    check('the file is named daisy-match.tile', name == 'daisy-match.tile', name)
    check('…and Raku says it opens once', 'Your match is inside. It opens once' in note(a), note(a))
    r1 = read(f1); m1 = r1['state']['data']['match']
    check('the file: the house tile plus the match, in the saver\'s name, no winner', r1['ok'] and r1['name'] == 'Daisy house' and r1['state']['status'] == 'ok' and m1['players'][0]['did'] == A and 'winner' not in m1)
    raw = f1.read_bytes()
    seeds = drv(a, '[...d.snapshot.local.seeds, ...d.botSnapshot.local.seeds]')
    check('…neither house\'s secret seed is in it', len(seeds) == 2 and all(x.encode() not in raw for x in seeds))
    key = (A, CHECKPOINT, m1['matchId']); cp = records[key][1]
    check('the note in the account: the match, this very file, the time, nothing else', cp['file'] == cid_of(raw) and sorted(cp) == ['$type', 'file', 'matchId', 'savedAt'], str(cp))
    check('saving ends the match here: a card in place of the seats, no save button', card_says(a, 'Your match has moved into the file.', 5) and not a.locator(f'{FR} .seat-mine .seat-frame').is_visible() and not a.is_visible('.save-file-btn'), card(a))
    a.screenshot(path=str(OUT / '1-moved.png'))
    with a.expect_download() as dl: a.click(f"{FR} .daisy-back button:has-text('Download the file again')")
    dl.value.save_as(W / 'again.tile'); check('…the same file again, byte for byte', (W / 'again.tile').read_bytes() == raw)
    a.click(f"{FR} .daisy-back button:has-text('Start a new match')")
    ok = start_match(a)
    check('…a new match starts clean at the same table', ok and sh(a)['matchId'] != m1['matchId'] and not sh(a)['play']['turns'] and not sh(a).get('resumed') and wait_for(a, lambda: a.is_visible('.save-file-btn'), 10))

    print('2. A newer save, and a changed file', flush=True)
    open_file(a, f1); card_says(a, ', your turn.'); a.click(f"{FR} .daisy-back button:has-text('Carry on')")
    wait_for(a, lambda: sh(a) and clean(sh(a)) and sh(a)['matchId'] == m1['matchId'], 40)
    n = len(m1['turns'])
    more = play_until(a, lambda s: clean(s) and len(s['play']['turns']) > n, bank_at=1)
    if not more: raise Luck()
    before = sh(a); f2, _ = save(a, 'two.tile'); m2 = read(f2)['state']['data']['match']
    check('saving again replaces the note: one per match', records[key][1]['file'] == cid_of(f2.read_bytes()) and len([k for k in records if k[1] == CHECKPOINT]) == 1)
    cb, c = computer(b); go(c)
    wait_for(c, lambda: c.is_visible('.addr'), 10)
    open_file(c, f1)
    check('an older save is refused, calmly', card_says(c, 'You’ve saved this match more recently. Open your newest save.'), card(c))
    check('…no tiles show behind the card', not c.locator(f'{FR} .seat-mine .seat-frame').is_visible())
    c.screenshot(path=str(OUT / '2-older.png'))
    bad = read(f2)['state']['data']; t = next(x for x in bad['match']['turns'] if x['rolls']); t['rolls'][0] = t['rolls'][0] % 6 + 1
    remake(f2, W / 'bad.tile', bad); kept = records[key]; records[key] = (kept[0], {**kept[1], 'file': cid_of((W / 'bad.tile').read_bytes())})
    open_file(c, W / 'bad.tile')
    check('a changed roll is refused even when the note names that file', card_says(c, 'This match doesn’t add up, so it can’t be picked up. You can start a new one.'), card(c))
    records[key] = kept
    c.click(f"{FR} .daisy-back button:has-text('Start a new match')")
    check('…and a new match starts from there', wait_for(c, lambda: tile(c).locator('.glaze[data-id="jade"]').is_visible(), 40) and not c.is_visible(f'{FR} .daisy-back'))
    gone = records.pop(key); open_file(c, f2)
    check('no note in the account: refused, naming the account', card_says(c, '@pyxorium.com’s account has no note of this save'), card(c)); records[key] = gone

    print('3. Picking it up on another computer', flush=True)
    c.evaluate('window.__hold = 6000'); open_file(c, f2)
    you, bot = before['play']['scores']
    lead = f'You’re up {you} to {bot}' if you > bot else f'The bot is up {bot} to {you}' if bot > you else f'It’s {you} all'
    check('the welcome-back card: the score, your turn, and the check line', card_says(c, lead + ', your turn.') and 'Checked: every roll and score matches the dice. Fresh dice from here.' in card(c), card(c))
    check('…the address is the table\'s, not a file tab', c.input_value('.addr') == 'raku:table/daisy/bot', c.input_value('.addr'))
    c.screenshot(path=str(OUT / '3-card.png'))
    # the same file open on a second device at the same time
    cd, d = computer(b, (390, 844)); go(d); wait_for(d, lambda: d.is_visible('.addr'), 10); open_file(d, f2)
    card_says(d, ', your turn.'); d.screenshot(path=str(OUT / '3-card-phone.png'))
    c.click(f"{FR} .daisy-back button:has-text('Carry on')"); signin(c)
    check('(Carry on came before the bot\'s house had the match)', c.evaluate('window.__held === true'))
    ok = wait_for(c, lambda: sh(c) and clean(sh(c)) and tile(c).locator('#roll').is_enabled(), 40)
    s = sh(c) or {}
    check('Carry on (signing in as the account it belongs to): the same match at the same score, your roll', ok and s['matchId'] == before['matchId'] and s['play'] == before['play'] and s['glazes'] == before['glazes'], str(s.get('play')))
    check('…with fresh commitments, and the note marked picked up', ok and len(s['chains']) == len(before['chains']) + 1 and 'pickedUpAt' in records[key][1])
    check('…the table says the file is used up', 'is used up' in c.inner_text(f'{FR} .save-state-hint'))
    check('…no coin toss again', tile(c).locator('#coin3d').count() == 0)
    c.screenshot(path=str(OUT / '3-carried-on.png'))
    d.click(f"{FR} .daisy-back button:has-text('Carry on')"); signin(d)
    check('the other device, a moment later: only one gets it', card_says(d, 'already been picked up'), card(d))
    d.close()
    open_file(a, f2)
    check('the same file a second time: "already been picked up"', card_says(a, 'This save has already been picked up'), card(a))

    print('4. Saved again, on the phone, to the end', flush=True)
    f3, _ = save(c, 'three.tile'); check('a picked-up match saves again (a new file, the note fresh)', 'pickedUpAt' not in records[key][1] and read(f3)['state']['data']['match']['resumed'] == 2)
    ce, e = computer(b, (390, 844)); go(e); wait_for(e, lambda: e.is_visible('.addr'), 10)
    e.evaluate("localStorage.setItem('standin-nocheckpoint', '1')")
    open_file(e, f3); card_says(e, ', your turn.')
    e.click(f"{FR} .daisy-back button:has-text('Carry on')"); signin(e)
    check('a sign-in that doesn\'t cover the note: said, nothing picked up', wait_for(e, lambda: 'wasn’t approved' in e.inner_text(f'{FR} .rk-dialog'), 10) and 'pickedUpAt' not in records[key][1])
    e.evaluate("localStorage.removeItem('standin-nocheckpoint')"); e.click(f"{FR} .rk-dialog button:has-text('Not now')")
    wait_for(e, lambda: not e.is_visible(f'{FR} .rk-dialog'), 5)
    e.click(f"{FR} .daisy-back button:has-text('Carry on')")
    ok = wait_for(e, lambda: sh(e) and clean(sh(e)), 40)
    check('…approved from the next press, it goes on', ok)
    boxes = e.evaluate(f"['mine', 'theirs'].map((x) => document.querySelector(`{FR} .seat-${{x}}`).getBoundingClientRect().top)")
    check('on the phone your own tile is on top (DS9), no sideways scroll', boxes[0] < boxes[1] and e.evaluate('document.documentElement.scrollWidth <= innerWidth'), str(boxes))
    e.screenshot(path=str(OUT / '4-phone.png'))
    done = play_until(e, lambda s: s['phase'] == 'over', timeout=240)
    res = json.loads(drv(e, 'JSON.stringify(d.result)'))
    check('played to the end; both houses hold the same table', done and drv(e, 'JSON.stringify(d.snapshot.shared) === JSON.stringify(d.botSnapshot.shared)') and res['resumed'] == 3)
    wait_for(e, lambda: tile(e).locator('#save').is_visible(), 15); tile(e).locator('#save').click()
    wait_for(e, lambda: e.is_visible(f'{FR} .rk-dialog'), 8)
    dlg = e.inner_text(f'{FR} .rk-dialog')
    check('saving the finished match: only to the account it belongs to', '@pyxorium.com is the account' in dlg and 'Use another account' not in dlg, dlg)
    e.click(f"{FR} .rk-dialog button:has-text('Allow once')")
    rec = wait_for(e, lambda: records.get((A, MATCH, m1['matchId'])), 10)
    code = f"import {{ checkRecord }} from '{DAISY}/page/record.js'; process.stdout.write(JSON.stringify(checkRecord(JSON.parse(process.argv.at(-1)))))"
    check('the record: marked resumed three times, the dice\'s changes in it, and it checks end to end', rec and rec[1]['resumed'] == 3 and rec[1]['house']['uri'] == PINS['house']['uri'] and node_json(code, json.dumps(rec[1])) is None and rec[1]['turns'][:len(m2['turns'])] == m2['turns'], str(rec)[:300])
    e.click('.save-file-btn'); e.click('.savefile-choice[data-choice="progress"]')
    check('a finished match isn\'t saved to a file', wait_for(e, lambda: 'This match is over' in note(e), 8), note(e))

    open_file(c, plain)
    check('the house\'s plain tile still opens as a tile file, with its card picture', wait_for(c, lambda: 'Opened from a file' in c.inner_text(FR), 15))
    errs = [x for pg in (a, c, e) for x in pg._errs]
    check('no errors on any page', not errs, str(errs[:3]))
except Luck:
    again = True
finally:
    for x in procs: x.terminate(); x.wait()
if again:
    tries = int(os.environ.get('DAISY_TRIES', '1'))
    print(f'The bot won before the second save (the dice are real): starting over ({tries}).\n', flush=True)
    if tries >= 8: sys.exit('no luck in 8 matches')
    os.environ['DAISY_TRIES'] = str(tries + 1)
    os.execv(sys.executable, [sys.executable, *sys.argv])
bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} passed in {time.time() - t0:.0f} s')
sys.exit(1 if bad else 0)
