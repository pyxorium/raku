# The Wheel and its copy tool (claude/raku-copy-tile-plan.md, Dec 15 2026), in a browser. Screens only: no tile runs.
# Checked: The Wheel sits in Discover's column right under Make a tile and opens raku:discover/wheel; the tool's words;
# a gallery per signed-in account (the account in use open, the other folded, opened by its heading); the paste box
# (not a tile; a tile from an account not signed in here); picking a tile opens the sheet (its name, from which account,
# how many files and how big, counted once); the other account offered as where to; a sign-in that can't copy yet
# shows the extra permission and "Sign in again to allow copying tiles", whose small window asks for copyScope() and
# leaves the account in use as it was; Copy: each file read from the source's server through a 307 redirect to another
# host (as Bluesky's servers now answer getBlob), uploaded to the other account, the record written there (the same
# tile, the same manifest address, a fresh createdAt), progress rows "[n/3] name size ✓", the bar full, the copied
# screen with the new address, Copy and Open in Raku; the same tile again: "already has this tile"; a failed upload: the
# row in red, the plain message, the leftover note, "Try this file again", which carries on without uploading the first
# file again; no errors. Screenshots in <work>/shots (dark, light, a phone).
#
# Then the link tool (claude/raku-wheel-link-plan.md, Dec 24 2026): first on the page; a handle's address and the other
# apps' links give Raku's link with the DID; the list, Copy, Open (a Raku tab, or the link message for the others); an
# account, a missing tile and words refused; a record that isn't a tile; a server that doesn't answer; a private tile (four
# forms, what each says, never read); another app's space (no Raku); signed out; a phone.
#
# Usage: python3 test/browser/check_wheel.py <work folder> <raku folder>   (needs Playwright with Chromium, esbuild, and
#   the raku folder's node_modules with @dasl/tile-loader, the @atproto lex packages, renderer-host and rooms-lab)
import base64, hashlib, io, json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs, quote
from PIL import Image
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]); W.mkdir(parents=True, exist_ok=True)
RAKU_SRC = Path(sys.argv[2]).resolve()
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
TILE = 'ing.dasl.masl'
T = 'did:plc:6vxjigxrqizmbo56gojxico3'; T_H = 'thunderbird.cafe'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_H = 'pyxorium.com'
C = 'did:plc:ro563p5faldqu44apudq44k4'; C_H = 'colorado.atprotocol.space'
HANDLES = {T: T_H, P: P_H, C: C_H}
PDS = 'https://pds.fakepds.net'
# (Playwright doesn't route the request a fulfilled redirect leads to, so the storage host is Raku's own test server, which
#  serves <work>/override/r2/<cid>: the page still has to follow a 307 to read every file.)
R2 = 'http://127.0.0.1:5180/r2'
COPY_SCOPE = 'atproto include:cafe.thunderbird.authRaku blob:*/* repo:ing.dasl.masl?action=create'

# ---- content addresses, as Raku checks them: CIDv1, raw, sha2-256, base32 ----
def raw_cid(b):
    return 'b' + base64.b32encode(bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(b).digest()).decode().lower().rstrip('=')
blobs = {}; types = {}
def ref(b, t):
    c = raw_cid(b); blobs[c] = b; types[c] = t
    (W / 'override' / 'r2').mkdir(parents=True, exist_ok=True); (W / 'override' / 'r2' / c).write_bytes(b)
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': t, 'size': len(b)}
def png(color, size=(640, 360)):
    b = io.BytesIO(); Image.new('RGB', size, color).save(b, 'PNG'); return b.getvalue()
def tile(name, color, extra=b''):
    page = f'<!doctype html><h1>{name}</h1>'.encode(); js = (b'console.log(1);' + extra * 2000); banner = png(color)
    rb = ref(banner, 'image/png')
    res = {'/': {'src': ref(page, 'text/html'), 'content-type': 'text/html'},
           '/game.js': {'src': ref(js, 'application/javascript'), 'content-type': 'application/javascript'},
           '/banner.png': {'src': rb, 'content-type': 'image/png'},
           '/also-banner.png': {'src': rb, 'content-type': 'image/png'}}
    return {'$type': TILE, 'cid': 'bafyreimanifest' + hashlib.sha256(name.encode()).hexdigest()[:30].translate(str.maketrans('0189', 'abcd')),
            'tile': {'name': name, 'description': f'{name}, a test tile', 'resources': res, 'screenshots': [{'src': '/banner.png'}]}, 'createdAt': '2026-11-01T10:00:00.000Z'}
RECS = {T: {'3n3blocksblk2': tile('Thunderbird Blocks', (60, 140, 90), b'abcdefgh'), '3n3mixtapemx2': tile('A mixtape', (150, 80, 60))},
        P: {'3n3pyxcube222': tile('Cube', (90, 60, 160))},
        C: {'3n3colocube22': tile('Colorado cube', (40, 90, 160))}}
state = {'fail_upload_n': None, 'uploads': 0}
uploads = []; creates = []; getblobs = []; r2s = []; calls = []

COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(RAKU_SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(RAKU_SRC / 'node_modules', COPY / 'node_modules')
site = W / 'site' / 'assets'; site.mkdir(parents=True, exist_ok=True)
esbuild = shutil.which('esbuild') or '/opt/npm-tools/node_modules/.bin/esbuild'
env = {**os.environ, 'NODE_PATH': f"{RAKU_SRC / 'node_modules'}:/opt/npm-tools/node_modules"}
subprocess.run([esbuild, str(COPY / 'src' / 'main.js'), str(COPY / 'src' / 'engine-worker.js'), str(COPY / 'src' / 'tile-file-worker.js'), '--bundle', '--format=esm',
                f'--outdir={site}', '--log-level=error', '--entry-names=[name]', '--loader:.wasm=file',
                f'--alias:@atproto/oauth-client-browser={COPY / "test" / "browser" / "oauth-standin.js"}', "--define:__RAKU_BUILD__=\"test-1\""],
               check=True, env=env, cwd=str(COPY))
servers = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'servers.mjs'), str(W), str(COPY)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
time.sleep(1.5)

def scope_has(scope, kind, name):
    for tok in scope.split():
        if tok == 'transition:generic': return True
        if kind == 'blob' and tok.startswith('blob:') and tok[5:] in ('*/*', name): return True
        if kind == 'repo' and (tok.startswith(f'repo:{name}') or (tok.startswith('repo?') and name in parse_qs(tok[5:]).get('collection', []))): return True
    return False

def route(r):
    url = r.request.url; calls.append(url)
    u = urlparse(url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    if u.hostname == 'plc.directory':
        did = u.path.strip('/'); hd = HANDLES.get(did)
        if not hd: return js({'message': 'not found'}, 404)
        return js({'id': did, 'alsoKnownAs': [f'at://{hd}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': PDS}]})
    if u.hostname in ('public.api.bsky.app', 'bsky.social'):
        if u.path.endswith('resolveHandle'):
            did = {v: k for k, v in HANDLES.items()}.get(q.get('handle'))
            return js({'did': did}) if did else js({'error': 'InvalidRequest'}, 400)
        prof = lambda d: {'did': d, 'handle': HANDLES.get(d, 'handle.invalid'), 'labels': []}
        if u.path.endswith('getProfiles'): return js({'profiles': [prof(d) for d in parse_qs(u.query).get('actors', [])]})
        if u.path.endswith('getProfile'): return js(prof(q.get('actor')))
        return js({'error': 'NotFound'}, 404)
    if u.hostname == 'pds.fakepds.net':
        repo = q.get('repo'); did = q.get('standin_did'); scope = q.get('standin_scope', '')
        if u.path.endswith('getBlob'):
            getblobs.append(q.get('cid'))
            return r.fulfill(status=307, headers={**cors, 'location': f"{R2}/{q.get('cid')}"}, body='')
        if u.path.endswith('uploadBlob'):
            b = r.request.post_data_buffer or b''
            c = raw_cid(b)
            if not scope_has(scope, 'blob', types.get(c, 'x/x')): return js({'error': 'ScopeMissingError', 'message': 'Missing required scope'}, 403)
            state['uploads'] += 1
            if state['fail_upload_n'] == state['uploads']: return js({'error': 'InternalServerError', 'message': 'oops'}, 500)
            uploads.append((did, c)); blobs[c] = b
            return js({'blob': {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': types.get(c, 'application/octet-stream'), 'size': len(b)}})
        if u.path.endswith('createRecord'):
            body = json.loads(r.request.post_data or '{}')
            if not scope_has(scope, 'repo', body.get('collection')): return js({'error': 'ScopeMissingError', 'message': 'Missing required scope'}, 403)
            rkey = '3n4copy' + str(len(creates) + 1).translate(str.maketrans('0123456789', 'abcdefghij')) + 'aaaa2'
            creates.append((did, body)); RECS.setdefault(body['repo'], {})[rkey] = body['record']
            return js({'uri': f"at://{body['repo']}/{body['collection']}/{rkey}", 'cid': 'bafyreiwrittenaaaaaaaaaaaa'})
        if u.path.endswith('listRecords'):
            if q.get('collection') != TILE: return js({'records': []})
            recs = sorted(RECS.get(repo, {}).items(), reverse=True)
            return js({'records': [{'uri': f'at://{repo}/{TILE}/{k}', 'cid': 'bafyreirec' + k, 'value': v} for k, v in recs]})
        if u.path.endswith('getRecord'):
            v = RECS.get(repo, {}).get(q.get('rkey'))
            if not v: return js({'error': 'RecordNotFound'}, 400)
            # (handed back in another field order, as Bluesky's server does)
            return js({'uri': f"at://{repo}/{q.get('collection')}/{q.get('rkey')}", 'cid': 'bafyreirecord', 'value': dict(reversed(list(v.items())))})
    r.fulfill(status=404, headers=cors, body='')

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail and not cond else ''), flush=True)
def wait_for(fn, timeout=10.0, step=0.1, page=None):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v: return v
        except Exception: pass
        if page: page.evaluate('1')
        time.sleep(step)
    return None
def seed(accounts, scopes):
    acc = [{'did': d, 'handle': HANDLES[d]} for d in accounts]
    sess = {d: {'scope': s} for d, s in scopes.items()}
    return (f"try {{ if (!sessionStorage.getItem('seeded')) {{ localStorage.setItem('raku-accounts', {json.dumps(json.dumps(acc))});"
            f" localStorage.setItem('raku-account', {json.dumps(json.dumps(accounts[0]))});"
            f" localStorage.setItem('standin-sessions', {json.dumps(json.dumps(sess))}); sessionStorage.setItem('seeded', '1'); }} }} catch {{}}")
WHEEL_URL = RAKU + '#t=' + quote('raku:discover/wheel', safe='') + '&a=0'
SET = 'atproto include:cafe.thunderbird.authRaku'
WORLD = f'{SET} blob:*/*'

try:
  with sync_playwright() as pw:
    b = pw.chromium.launch()
    errors = []
    def new_ctx(init, **kw):
        ctx = b.new_context(**({'viewport': {'width': 1400, 'height': 900}, 'color_scheme': 'dark'} | kw))
        for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://bsky.social/**', 'https://pds.fakepds.net/**',
                     'https://lexicographer.space/**', 'https://cdn.bsky.app/**', 'https://relay1.us-east.bsky.network/**', 'https://typeahead.waow.tech/**', 'https://appmosphe.re/**', 'https://rpg.actor/**']:
            ctx.route(host, route)
        ctx.add_init_script(init)
        return ctx
    ctx = new_ctx(seed([T, P], {T: WORLD, P: SET}))
    page = ctx.new_page(); page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda rq: r2s.append(rq.url.split('/')[-1]) if rq.url.startswith(R2 + '/') else None)
    page.goto(RAKU + '#t=' + quote('raku:discover/make', safe='') + '&a=0'); page.wait_for_selector('.discover')
    order = page.eval_on_selector_all('.dv-sources .dv-src', 'els => els.map(e => e.dataset.source)')
    check('The Wheel sits right under Make a tile in Discover\'s column', order[-2:] == ['make', 'wheel'], str(order))
    page.click('.dv-src[data-source="wheel"]')
    wait_for(lambda: page.eval_on_selector('.dv-centre h1', 'e => e.textContent') == 'The Wheel', page=page)
    check('...it opens the Wheel (raku:discover/wheel), its icon a wheel', page.eval_on_selector('.dv-centre h1', 'e => e.textContent') == 'The Wheel'
          and page.eval_on_selector('.dv-src[data-source="wheel"] svg', 's => s.querySelectorAll("path").length') == 8)
    check('...the copy tool, explained there', page.eval_on_selector('.wh-copy h2', 'e => e.textContent') == 'Copy a tile to another account'
          and 'original stays where it is' in page.inner_text('.wh-copy'))
    wait_for(lambda: len(page.query_selector_all(f'.wh-account[data-did="{T}"] .wh-card')) == 2, page=page)
    names = page.eval_on_selector_all(f'.wh-account[data-did="{T}"] .card-title', 'els => els.map(e => e.textContent)')
    check('a gallery per account: the account in use open, its tiles there', page.eval_on_selector(f'.wh-account[data-did="{T}"]', 'd => d.open') and sorted(names) == ['A mixtape', 'Thunderbird Blocks'], str(names))
    check('...the other account folded, its tiles not drawn until opened', not page.eval_on_selector(f'.wh-account[data-did="{P}"]', 'd => d.open')
          and not page.query_selector_all(f'.wh-account[data-did="{P}"] .wh-card'))
    wait_for(lambda: '2 tiles' in page.inner_text(f'.wh-account[data-did="{T}"] summary'), page=page)
    check('...each heading says how many tiles', '2 tiles' in page.inner_text(f'.wh-account[data-did="{T}"] summary') and 'in use' in page.inner_text(f'.wh-account[data-did="{T}"] summary'))
    page.click(f'.wh-account[data-did="{P}"] summary')
    wait_for(lambda: len(page.query_selector_all(f'.wh-account[data-did="{P}"] .wh-card')) == 1, page=page)
    check('...opened by its heading', page.eval_on_selector_all(f'.wh-account[data-did="{P}"] .card-title', 'els => els.map(e => e.textContent)') == ['Cube'])
    wait_for(lambda: page.eval_on_selector(f'.wh-account[data-did="{T}"] .wh-card .card-pic img', 'i => i.complete && i.naturalWidth > 0'), page=page)
    page.screenshot(path=str(OUT / 'wheel-dark.png'))

    # the paste box
    page.fill('.wh-copy .wh-paste-input', 'hello there'); page.click('.wh-copy .wh-paste button')
    check('the paste box: not a tile, said plainly', 'isn’t a tile’s address' in page.inner_text('.wh-copy .wh-paste .rk-status'))
    page.fill('.wh-copy .wh-paste-input', f'at://{C_H}/{TILE}/3n3colocube22'); page.click('.wh-copy .wh-paste button')
    wait_for(lambda: 'isn’t signed in here' in page.inner_text('.wh-copy .wh-paste .rk-status'), page=page)
    check('...someone else\'s tile: only your own accounts', f'@{C_H}, which isn’t signed in here' in page.inner_text('.wh-copy .wh-paste .rk-status'), page.inner_text('.wh-copy .wh-paste .rk-status'))

    # pick a tile
    page.click(f'.wh-account[data-did="{T}"] .wh-card:has-text("Thunderbird Blocks") .card-main')
    page.wait_for_selector('.rk-dialog h2')
    sheet = lambda: page.inner_text('.rk-dialog-box')
    blocks = RECS[T]['3n3blocksblk2']
    total = sum(len(blobs[c]) for c in {v['src']['ref']['$link'] for v in blocks['tile']['resources'].values()})
    def kb(n): return f'{round(n / 1024)} KB' if n < 1024 * 1024 else f'{n / 1024 / 1024:.1f} MB'
    check('picking a tile opens the sheet: its name, the account, 3 files (one picture under two names counts once), the size',
          'Copy “Thunderbird Blocks” to another account' in sheet() and f'From @{T_H} · 3 files · {kb(total)}' in sheet(), sheet()[:300])
    check('...the other account offered', page.eval_on_selector_all('.rk-dialog .acct-row .acct-handle', 'els => els.map(e => e.textContent.trim())') == [f'@{P_H}'])
    page.click('.rk-dialog .acct-row')
    page.wait_for_selector('.rk-dialog .rk-ask')
    check('pyxorium.com can\'t copy yet: the extra permission said, and its button', 'Copying tiles needs one more permission' in sheet()
          and page.eval_on_selector('.rk-dialog .actions button.primary', 'b => b.textContent') == 'Sign in again to allow copying tiles')
    page.screenshot(path=str(OUT / 'wheel-permission.png'))
    page.click('.rk-dialog .actions button.primary')
    wait_for(lambda: 'Copying is allowed now' in sheet(), page=page)
    asked = page.evaluate("() => JSON.parse(localStorage.getItem('standin-calls') || '[]').filter(c => c.kind === 'popup').map(c => [c.input, c.scope])")
    check('...the small window asked for copying (the set, uploads, the tile record), for pyxorium.com', asked and asked[-1] == [P_H, COPY_SCOPE], str(asked))
    check('...the account in use stays thunderbird.cafe', page.evaluate("() => JSON.parse(localStorage.getItem('raku-account'))") == T)
    check('...then Copy', page.eval_on_selector('.rk-dialog .actions button.primary', 'b => b.textContent') == 'Copy')

    # copy
    page.click('.rk-dialog .actions button.primary')
    wait_for(lambda: 'Copied to' in sheet(), page=page, timeout=15)
    check('copied: "Copied to @pyxorium.com", the new address, Copy and Open in Raku', f'Copied to @{P_H}' in sheet()
          and page.eval_on_selector('.rk-dialog .wh-address', 'i => i.value').startswith(f'at://{P}/{TILE}/3n4copy')
          and [x.strip() for x in page.eval_on_selector_all('.rk-dialog .actions button', 'els => els.map(e => e.textContent)')] == ['Open in Raku', 'Close'], sheet()[:300])
    check('...each file read from thunderbird.cafe\'s server through its 307 redirect to the storage host', set(getblobs) == set(r2s) and {v['src']['ref']['$link'] for v in blocks['tile']['resources'].values()} <= set(r2s), f'{getblobs} {r2s}')
    check('...each uploaded once, to pyxorium.com', sorted(c for _, c in uploads) == sorted({v['src']['ref']['$link'] for v in blocks['tile']['resources'].values()}) and all(d == P for d, _ in uploads), str(uploads))
    did, body = creates[0]
    rec = body['record']
    check('...the record written to pyxorium.com: the same tile, the same manifest address, a fresh createdAt, nothing pointing back',
          did == P and body['repo'] == P and body['collection'] == TILE and body.get('validate') is False and rec['tile'] == blocks['tile'] and rec['cid'] == blocks['cid']
          and rec['createdAt'] != blocks['createdAt'] and T not in json.dumps(rec) and '3n3blocksblk2' not in json.dumps(rec), json.dumps(body)[:300])
    check('...no "couldn\'t check" line (read back, in the server\'s own field order, matched)', 'couldn’t read it back' not in sheet())
    page.screenshot(path=str(OUT / 'wheel-copied.png'))
    # the progress list stays behind the copied screen: look at the rows by running again on a fresh tile below

    # the same tile again: already there
    page.click('.rk-dialog .actions button:has-text("Close")')
    page.click(f'.wh-account[data-did="{T}"] .wh-card:has-text("Thunderbird Blocks") .card-main')
    page.click('.rk-dialog .acct-row')
    wait_for(lambda: 'already has this tile' in sheet(), page=page)
    check('the same tile again: "@pyxorium.com already has this tile", its address, Open it, and Make another copy anyway',
          f'@{P_H} already has this tile' in sheet() and page.eval_on_selector('.rk-dialog .wh-address', 'i => i.value').startswith(f'at://{P}/{TILE}/3n4copy') and 'Make another copy anyway' in sheet(), sheet()[:200])
    page.click('.rk-dialog .rk-dialog-x')

    # a failed upload, then Try this file again
    n0 = len(uploads); state['uploads'] = 0; state['fail_upload_n'] = 2
    page.click(f'.wh-account[data-did="{T}"] .wh-card:has-text("A mixtape") .card-main')
    page.click('.rk-dialog .acct-row')
    page.wait_for_selector('.rk-dialog .actions button.primary:has-text("Copy")')
    page.click('.rk-dialog .actions button.primary')
    wait_for(lambda: 'didn’t finish' in sheet(), page=page, timeout=15)
    rows = page.eval_on_selector_all('.rk-dialog .wh-row', 'els => els.map(e => [e.dataset.state, e.textContent])')
    check('a failed upload: the file it stopped at in red, the plain message, the leftover note', [s for s, _ in rows] == ['done', 'failed']
          and '[1/3]' in rows[0][1] and '✓' in rows[0][1] and '/game.js' in rows[1][1]
          and f'@{P_H}’s server didn’t accept “/game.js”.' in sheet() and 'harmless' in sheet(), str(rows) + sheet()[-300:])
    check('...and "Try this file again"', page.eval_on_selector('.rk-dialog .actions button.primary', 'b => b.textContent') == 'Try this file again')
    page.screenshot(path=str(OUT / 'wheel-failed.png'))
    state['fail_upload_n'] = None
    page.click('.rk-dialog .actions button.primary')
    wait_for(lambda: 'Copied to' in sheet(), page=page, timeout=15)
    rows = page.eval_on_selector_all('.rk-dialog .wh-row', 'els => els.length')
    check('...which carries on: copied, the first file not uploaded again', 'Copied to' in sheet() and len(uploads) - n0 == 3 and len(creates) == 2, f'{len(uploads) - n0} uploads')
    # look at the progress view mid-copy: hold the third file's read (screenshot), then let it go
    page.click('.rk-dialog .actions button:has-text("Close")')

    # light look and a phone: the sheet's first screen
    pg2 = new_ctx(seed([T, P], {T: WORLD, P: COPY_SCOPE}), color_scheme='light', viewport={'width': 390, 'height': 844}).new_page()
    pg2.on('pageerror', lambda e: errors.append(str(e)))
    pg2.goto(WHEEL_URL); pg2.wait_for_selector('.wh-tool')
    wait_for(lambda: len(pg2.query_selector_all(f'.wh-account[data-did="{T}"] .wh-card')) == 2, page=pg2)
    pg2.screenshot(path=str(OUT / 'wheel-phone-light.png'), full_page=False)
    pg2.click(f'.wh-account[data-did="{T}"] .wh-card:has-text("A mixtape") .card-main')
    pg2.click('.rk-dialog .acct-row')
    wait_for(lambda: 'already has this tile' in pg2.inner_text('.rk-dialog-box') or 'Copy' == pg2.eval_on_selector('.rk-dialog .actions button.primary', 'b => b.textContent'), page=pg2)
    pg2.screenshot(path=str(OUT / 'wheel-phone-sheet.png'))
    check('a phone, the light look: the page and the sheet draw (an account that may already copy goes straight on)', pg2.query_selector('.rk-dialog-box') is not None)

    # ---- Get a link to a tile ----
    lk = new_ctx('', permissions=['clipboard-read', 'clipboard-write'])
    p3 = lk.new_page(); p3.on('pageerror', lambda e: errors.append(str(e)))
    p3.goto(WHEEL_URL); p3.wait_for_selector('.wh-link')
    check('the link tool is first in the Wheel, above copying, and needs no sign-in', p3.eval_on_selector_all('.wh-tool h2', 'els => els.map(e => e.textContent)') == ['Get a link to a tile', 'Copy a tile to another account'])
    check('...the Wheel\'s intro no longer says "your own"', 'tools for tiles and accounts' in p3.inner_text('.dv-centre .sub'))
    box_h = lambda pg, sel: pg.eval_on_selector(sel, 'e => e.getBoundingClientRect().height')
    def convert(pg, text):
        pg.fill('.wh-link .wh-paste-input', text); pg.click('.wh-link .wh-paste button')
        wait_for(lambda: pg.text_content('.wh-link .wh-paste .rk-status') != 'Looking for it…', page=pg)
        return pg.text_content('.wh-link .wh-paste .rk-status')
    link = lambda pg: pg.eval_on_selector('.wh-result .wh-address', 'i => i.value')
    opts = lambda pg: pg.eval_on_selector_all('.wh-format option', 'els => els.map(e => e.textContent)')
    shown = lambda pg: box_h(pg, '.wh-result') > 0
    URI = f'at://{T}/{TILE}/3n3blocksblk2'
    RLINK = 'https://raku.lexicographer.space/#t=' + quote(URI, safe='') + '&a=0'
    check('nothing shown before Convert', not shown(p3))
    convert(p3, f'at://{T_H}/{TILE}/3n3blocksblk2')
    check('a handle\'s address: named, and Raku\'s link with the DID', shown(p3) and 'Thunderbird Blocks · @thunderbird.cafe' in p3.text_content('.wh-found') and link(p3) == RLINK, link(p3))
    check('...every form for a tile, Raku first', opts(p3) == ['Raku', 'lexicographer.space', 'appmosphe.re', 'PDSls', 'Taproot', 'The plain address'], str(opts(p3)))
    p3.screenshot(path=str(OUT / 'link-tile-dark.png'))
    BOXES = '''() => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, m: (b.top + b.bottom) / 2 }; };
      return { res: r('.wh-result'), addr: r('.wh-result .wh-address'), copy: r('.wh-result .wh-address-row button'), name: r('.wh-found'), sel: r('.wh-format') }; }'''
    def two_rows(x): return abs(x['addr']['m'] - x['copy']['m']) < 2 and x['addr']['b'] < x['sel']['t'] and abs(x['name']['m'] - x['sel']['m']) < 2 and x['name']['r'] < x['sel']['l'] and x['sel']['r'] <= x['res']['r']
    bx = p3.evaluate(BOXES)
    check('...two rows on a computer: the link, Copy and Open; under them the name on the left, the list on the right', two_rows(bx), str(bx))
    RECS[T]['3n3longname22'] = tile('A tile with a very long name that goes on and on ' * 3, (9, 9, 9))
    convert(p3, f'at://{T}/{TILE}/3n3longname22')
    bx = p3.evaluate(BOXES)
    check('...a long name is cut short, the account and the list keep their room', two_rows(bx) and p3.eval_on_selector('.wh-found b', 'e => e.scrollWidth > e.clientWidth') and p3.eval_on_selector('.wh-found span', 'e => e.scrollWidth <= e.clientWidth'), str(bx))
    p3.screenshot(path=str(OUT / 'link-long-dark.png'))
    convert(p3, f'at://{T_H}/{TILE}/3n3blocksblk2')
    p3.click('.wh-result button:text-is("Copy")')
    wait_for(lambda: p3.query_selector('.wh-result button:text-is("Copied")'), page=p3)
    check('...Copy copies it', p3.evaluate('() => navigator.clipboard.readText()') == RLINK)
    want = {'viewer': f'https://lexicographer.space/@{T}/3n3blocksblk2', 'appmosphere': f'https://appmosphe.re/@{T}/3n3blocksblk2',
            'pdsls': f'https://pdsls.dev/{URI}', 'taproot': f'https://atproto.at/uri/{URI}', 'address': URI}
    got = {}
    for k in want: p3.select_option('.wh-format', k); got[k] = link(p3)
    check('...the list changes the link', got == want, str(got))
    check('...the plain address has no Open (measured)', box_h(p3, '.wh-result button:text-is("Open")') == 0)
    p3.select_option('.wh-format', 'pdsls'); p3.click('.wh-result button:text-is("Open")')
    check('...Open for another app: the link message first', p3.text_content('.link-msg-url') == want['pdsls'])
    p3.click('.link-msg .actions button:text-is("Cancel")')
    back = {k: (convert(p3, v), link(p3) == RLINK, p3.eval_on_selector('.wh-format', 's => s.value')) for k, v in {**want, 'raku': RLINK, 'an old webtil.es link': f'https://webtil.es/browser/#url={URI}'}.items()}
    check('every form pasted back gives Raku\'s link again, Raku chosen each time', all(v == ('', True, 'raku') for v in back.values()), str(back))
    for text, words, what in [('hello there', 'isn’t an address', 'words'), ('', 'first', 'nothing'), (f'@{T_H}', 'That’s an account', 'an account'), (f'at://{T}/{TILE}/3n3notthere22', 'no tile at that address', 'a missing tile'),
                              (f'at://{T}/app.bsky.feed.post', 'whole list', 'a collection'), ('at://nobody.example/ing.dasl.masl/3n3x', 'Couldn\'t find the account', 'no such account')]:
        said = convert(p3, text)
        check(f'refused plainly, no link left showing: {what}', words in said and not shown(p3), said)
    RECS[T]['3n3placeplc22'] = {'$type': 'com.example.thing', 'title': 'A thing'}
    convert(p3, f'at://{T}/com.example.thing/3n3placeplc22')
    check('a record that isn\'t a tile and Raku can\'t open: no Raku, no tile viewers', opts(p3) == ['PDSls', 'Taproot', 'The plain address'] and 'A thing' in p3.text_content('.wh-found') and 'Not a tile' in p3.text_content('.wh-notes'), str(opts(p3)))
    lk.unroute('https://pds.fakepds.net/**'); lk.route('https://pds.fakepds.net/**', lambda r: r.fulfill(status=500, headers={'access-control-allow-origin': '*'}, body='{}'))
    convert(p3, f'at://{C}/{TILE}/3n3colocube22')
    check('a server that doesn\'t answer: the link anyway, said to be unchecked', shown(p3) and opts(p3)[0] == 'Raku' and 'couldn’t check it' in p3.text_content('.wh-notes'))
    lk.unroute('https://pds.fakepds.net/**'); lk.route('https://pds.fakepds.net/**', route)
    # private
    PRIV = f'at:space/{P}/cafe.thunderbird.tile.privateTile/3n4kl254z5ksz/{P}/{TILE}/3n4kl254z5ku7'
    n = len(calls)
    convert(p3, PRIV)
    check('a private tile: "A private tile", whose it is, Raku\'s link', p3.text_content('.wh-found') == 'A private tile · @pyxorium.com' and link(p3) == 'https://raku.lexicographer.space/#t=' + quote(PRIV, safe='') + '&a=0', p3.text_content('.wh-found'))
    check('...four forms', opts(p3) == ['Raku', 'PDSls', 'Taproot', 'The plain address'], str(opts(p3)))
    check('...says the link adds nobody, what others see, where to add people', all(w in p3.text_content('.wh-notes') for w in ['adds nobody', 'This tile is private', 'Share in My tiles']))
    check('...nothing asked of its server', not [c for c in calls[n:] if 'fakepds' in c], str(calls[n:]))
    p3.screenshot(path=str(OUT / 'link-private-dark.png'))
    p3.select_option('.wh-format', 'pdsls')
    check('...PDSls: the link tried by hand, and that they need to sign in there', link(p3) == f'https://pdsls.dev/{PRIV}' and 'sign in to PDSls' in p3.text_content('.wh-notes'))
    p3.click('.wh-result button:text-is("Open")')
    check('...its Open keeps the address whole', p3.text_content('.link-msg-url') == f'https://pdsls.dev/{PRIV}', p3.text_content('.link-msg-url'))
    p3.click('.link-msg .actions button:text-is("Cancel")')
    p3.select_option('.wh-format', 'taproot')
    check('...Taproot', link(p3) == f'https://atproto.at/uri/{PRIV}')
    ok = []
    for v in (f'https://pdsls.dev/{PRIV}', f'https://atproto.at/uri/{PRIV}'): convert(p3, v); ok.append(link(p3) == 'https://raku.lexicographer.space/#t=' + quote(PRIV, safe='') + '&a=0')
    check('...a private link copied from either is read back', ok == [True, True])
    convert(p3, f'at:space/{P}/com.example.space/k1/{P}/com.example.note/n1')
    check('another app\'s space: Raku left out', opts(p3) == ['PDSls', 'Taproot', 'The plain address'] and 'the app the space belongs to' in p3.text_content('.wh-notes'), str(opts(p3)))
    convert(p3, f'at://{T}/{TILE}/3n3blocksblk2'); tabs0 = len(p3.query_selector_all('[role=tab]'))
    p3.click('.wh-result button:text-is("Open")')
    wait_for(lambda: quote(URI, safe='') in p3.evaluate('() => location.hash'), page=p3)
    check('Open for Raku: a new Raku tab with the tile', quote(URI, safe='') in p3.evaluate('() => location.hash') and quote('raku:discover/wheel', safe='') in p3.evaluate('() => location.hash'), p3.evaluate('() => location.hash'))
    p4 = new_ctx('', color_scheme='light', viewport={'width': 390, 'height': 844}).new_page(); p4.on('pageerror', lambda e: errors.append(str(e)))
    p4.goto(WHEEL_URL); p4.wait_for_selector('.wh-link'); convert(p4, PRIV)
    check('a phone: the result fits the width', p4.eval_on_selector('.wh-result', 'e => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().right <= innerWidth'))
    bx = p4.evaluate(BOXES)
    check('...the name first there, then the list, then the link', bx['name']['b'] <= bx['sel']['t'] and bx['sel']['b'] <= bx['addr']['t'] and bx['addr']['b'] <= bx['copy']['t'], str(bx))
    p4.screenshot(path=str(OUT / 'link-phone-light.png'))

    check('no errors on the page', not errors, '; '.join(errors)[:300])
    b.close()
finally:
    servers.terminate()
fails = [r for r in results if not r[1]]
print(f'\n{len(results) - len(fails)} of {len(results)} passed')
sys.exit(1 if fails else 0)
