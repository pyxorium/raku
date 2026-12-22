# Saving a tile file with its state, in a browser (tile save state, rung 2, build 3; claude/tile-save-state-notes.md,
# R2-7, R2-9, R2-11 to R2-15). Through a replica of the tile loading server:
#   - a file tab (the real State Counter sample with count 42, test/fixtures/tile-state): the save button after the
#     open-file button (R2-11); the box: its title, "Just the tile", "With your progress" with its line under it (R2-14);
#     Escape and a click elsewhere close it; "With your progress" after a tap downloads the file's tile exactly as it came
#     with the new count as its one state block (byte for byte: the plain sample plus that block), named after the tile
#     (R2-13), said in Raku's line; "Just the tile" downloads the plain sample; the downloaded file opens at its count and
#     saves again with one state block; a file whose state is for another tile saves without it;
#   - stand-in tiles opened from files that say hello but don't hand their state over (no answer, too big, not JSON):
#     the plain tile is saved and Raku says so (R2-15); a tile that never says hello saves at one click, no box;
#   - a tile's tab (the counter at its address, from a stand-in PDS): the box; with progress, the saved tile (savedFrom in
#     its header) plus one state block naming that header, read back by Raku's reader and the reference's (status ok);
#     just the tile, no state block; the saved file opens at its count;
#   - a save's result stays in Raku's line past its 6 s, with a × that hides it; the next line replaces it, and other
#     lines still go after 6 s (R2-16);
#   - the phone: the save button on a file tab, the box inside the screen, the address box still roomy;
#   - every download read back with Raku's own reader (src/tile-file.js) and the reference's readTileFile; no errors.
#
# It sets everything up itself, as check_file_state.py: a copy of this Raku folder bundled with esbuild and the stand-in
# sign-in (and the reader's worker beside it), then servers.mjs and loader-replica.mjs.
# Usage: python3 test/browser/check_save_file_state.py <work folder> <tiles-loading-server folder> [--break=box|state|old|filetab|keep]
#   (--break builds a copy with one piece taken out, to show the check catches it: box = the save button never opens the
#   box; state = the tile's answer never written into the file; old = a file's old state kept when saving without new
#   progress; filetab = no save button on a file tab; keep = a save's result going after 6 s like any other line)
#   (needs Playwright with Chromium, esbuild (on the PATH, in node_modules or /opt/npm-tools), node_modules with
#   @dasl/tile-loader and rooms-lab, and port 80 free for the loader replica)
import base64, hashlib, json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
BREAK = next((a.split('=', 1)[1] for a in sys.argv[3:] if a.startswith('--break=')), None)
RAKU_SRC = Path(__file__).resolve().parents[2]
FIX = RAKU_SRC / 'test' / 'fixtures' / 'tile-state'
COUNTER = RAKU_SRC / 'test' / 'fixtures' / 'state-counter'
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
DL = W / 'downloads'
if DL.exists(): shutil.rmtree(DL)
DL.mkdir()
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
WORDS = {
    'title': 'Save this tile as a file',
    'plain': 'Just the tile',
    'progress': 'With your progress',
    'line': 'Includes what you did in this tile. Anyone you send the file to can see it.',
    'without': lambda name: f'Saved “{name}” without your progress: the tile didn’t hand it over. The file holds just the tile.',
}

# ---- DAG-CBOR and CAR, enough to make tile files and check what Raku saves ----
def varint(n):
    out = bytearray()
    while n >= 0x80: out.append((n & 0x7f) | 0x80); n >>= 7
    out.append(n); return bytes(out)
def read_varint(b, at):
    n = shift = 0
    while True:
        x = b[at]; at += 1; n |= (x & 0x7f) << shift; shift += 7
        if x < 0x80: return n, at
class Link:
    def __init__(self, cid): self.cid = cid
def head(major, n):
    if n < 24: return bytes([(major << 5) | n])
    for info, size in ((24, 1), (25, 2), (26, 4), (27, 8)):
        if n < 1 << (8 * size): return bytes([(major << 5) | info]) + n.to_bytes(size, 'big')
def enc(v):
    if v is None: return b'\xf6'
    if v is True: return b'\xf5'
    if v is False: return b'\xf4'
    if isinstance(v, int): return head(0, v) if v >= 0 else head(1, -1 - v)
    if isinstance(v, str): b = v.encode(); return head(3, len(b)) + b
    if isinstance(v, bytes): return head(2, len(v)) + v
    if isinstance(v, list): return head(4, len(v)) + b''.join(enc(x) for x in v)
    if isinstance(v, Link): b = b'\x00' + v.cid; return head(6, 42) + head(2, len(b)) + b
    ks = sorted(v, key=lambda k: (len(k.encode()), k.encode()))
    return head(5, len(ks)) + b''.join(enc(k) + enc(v[k]) for k in ks)
def dag_cid(body): return b'\x01\x71\x12\x20' + hashlib.sha256(body).digest()
def raw_cid(body): return b'\x01\x55\x12\x20' + hashlib.sha256(body).digest()
def section(cid, body): return varint(len(cid) + len(body)) + cid + body
def header_of(f):
    n, at = read_varint(f, 0); return f[at:at + n]
def blocks_of(f):
    n, at = read_varint(f, 0); at += n; out = []
    while at < len(f):
        start = at; ln, s = read_varint(f, at); out.append((f[s:s + 36], f[s + 36:s + ln], f[start:s + ln])); at = s + ln
    return out
def state_blocks(f): return [b for b in blocks_of(f) if b[0][1] == 0x71 and b'tile-state' in b[1][:400]]
def state_section(tile_cid, data):
    return section(dag_cid(body := enc({'$type': 'tile-state', 'version': 1, 'tile': Link(tile_cid), 'data': data})), body)
def tile_file(name, files):
    res = {p: {'src': Link(raw_cid(b)), 'content-type': t} for p, (b, t) in files.items()}
    h = enc({'name': name, 'resources': res, 'version': 1, 'roots': []})
    seen, body = set(), b''
    for b, _ in files.values():
        c = raw_cid(b)
        if c not in seen: seen.add(c); body += section(c, b)
    return varint(len(h)) + h + body

WITH = (FIX / 'state-counter-42.tile').read_bytes()
PLAIN = (FIX / 'state-counter.tile').read_bytes()
TILE = dag_cid(header_of(PLAIN))
assert WITH == PLAIN + state_section(TILE, {'v': 1, 'count': 42})
STAND_JS = b'''
const UP = 'tiles-protocol-up-state-payload', DOWN = 'tiles-protocol-down-state-payload';
const mode = document.body.dataset.mode;
addEventListener('message', (e) => {
  if (e.source !== parent) return;
  const d = e.data; if (!d || d.action !== DOWN || d.payload.type !== 'save') return;
  const send = (data) => parent.postMessage({ action: UP, payload: { type: 'state', id: d.payload.id, data } }, '*');
  if (mode === 'huge') send({ s: 'x'.repeat(1100000) });
  else if (mode === 'odd') send(new Map([['count', 3]]));
  else if (mode === 'floats') send(Array.from({ length: 120000 }, () => 0.1));
  else if (mode === 'plain') send({ v: 1, count: 1 });
  document.getElementById('asked').textContent = 'asked';
});
if (mode !== 'plain') parent.postMessage({ action: UP, payload: { type: 'hello', version: 1 } }, '*');
'''
def stand(name, mode):
    page = f'<!doctype html><meta charset=utf-8><body data-mode="{mode}" style="font:16px sans-serif;background:#f4efe4;margin:0;padding:12px"><h1>{name}</h1><p id=asked></p><script src="/stand.js"></script>'.encode()
    return tile_file(name, {'/': (page, 'text/html'), '/stand.js': (STAND_JS, 'text/javascript')})
FILES = {
    'state-counter-42.tile': WITH,
    'other-tile.tile': PLAIN + state_section(dag_cid(b'another tile'), {'v': 1, 'count': 5}),
    'mute.tile': stand('Mute stand-in', 'mute'),
    'huge.tile': stand('Huge stand-in', 'huge'),
    'odd.tile': stand('Odd stand-in', 'odd'),
    'floats.tile': stand('Floats stand-in', 'floats'),
    'plain.tile': stand('Plain stand-in', 'plain'),
}
for name, b in FILES.items(): (W / name).write_bytes(b)
(W / 'not-a-tile.txt').write_text('just some words, not a tile')

# ---- a stand-in PDS for the counter at its address (a tile's tab) ----
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_H = 'pyxorium.com'
PDS = 'https://pds.fakepds.net'
blobs = {}
def cid_str(cid): return 'b' + base64.b32encode(cid).decode().lower().rstrip('=')
def blob_cid(data):   # real addresses: saving checks each file against its own
    c = cid_str(raw_cid(data)); blobs[c] = data; return c
TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'}
COUNTER_RES = {('/' if f.name == 'index.html' else '/' + f.name): {'src': {'$type': 'blob', 'ref': {'$link': blob_cid(f.read_bytes())}, 'mimeType': TYPES[f.suffix], 'size': f.stat().st_size}, 'content-type': TYPES[f.suffix]}
               for f in sorted(COUNTER.iterdir())}
COUNTER_REC = {'$type': 'ing.dasl.masl', 'tile': {'name': 'State Counter', 'description': 'A counter, for the check', 'resources': COUNTER_RES}, 'createdAt': '2026-12-18T10:00:00Z'}
COUNTER_URI = f'at://{P}/ing.dasl.masl/3n4xmhhqp2cnx'
def route(r):
    u = urlparse(r.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    if u.hostname == 'plc.directory':
        if u.path.strip('/') != P: return js({'message': 'not found'}, 404)
        return js({'id': P, 'alsoKnownAs': [f'at://{P_H}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': PDS}]})
    if u.hostname == 'public.api.bsky.app':
        if u.path.endswith('getProfile'): return js({'did': P, 'handle': P_H, 'displayName': 'Pyxorium', 'labels': []})
        if u.path.endswith('getProfiles'): return js({'profiles': [{'did': P, 'handle': P_H, 'labels': []}]})
        if u.path.endswith('resolveHandle'): return js({'did': P}) if q.get('handle') == P_H else js({'error': 'InvalidRequest'}, 400)
        return js({'error': 'NotFound'}, 404)
    if u.hostname == 'lexicographer.space': return js({'version': 1, 'salt': 'x', 'accounts': [], 'tiles': []})
    if u.hostname == 'pds.fakepds.net':
        if u.path.endswith('repo.getRecord'):
            if q.get('repo') != P or q.get('rkey') != '3n4xmhhqp2cnx': return js({'error': 'RecordNotFound'}, 400)
            return js({'uri': COUNTER_URI, 'cid': 'bafyreihfayfyub6ou4jcykdggh5q7dmvf5lyhxeylbpdculwvh7lamsaju', 'value': COUNTER_REC})
        if u.path.endswith('getBlob'):
            b = blobs.get(q.get('cid'))
            return r.fulfill(status=200 if b else 404, headers={**cors, 'content-type': 'application/octet-stream'}, body=b or b'')
    r.fulfill(status=404, headers=cors, body='')

# ---- a copy of Raku, bundled ----
COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(RAKU_SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(RAKU_SRC / 'node_modules', COPY / 'node_modules')
def breaks(path, old, new):
    p = COPY / path; s = p.read_text(); s2 = s.replace(old, new); assert s2 != s, old; p.write_text(s2)
if BREAK == 'box':
    breaks('src/app.js', 'if (tableSaves(p) || (p.frame && p.stateHello)) { toggleSaveBox(true); return; }', '')
if BREAK == 'state':
    breaks('src/app.js', 'const w = await withState(bytes, got.data);', 'const w = { ok: false };')
if BREAK == 'old':
    breaks('src/app.js', 'const w = await withState(bytes, null);', 'const w = { ok: true, bytes };')
if BREAK == 'keep':
    breaks('src/app.js', 'const kept = !!(text && keep);', 'const kept = false;')
if BREAK == 'filetab':
    breaks('src/app.js', 'saveFileBtn.hidden = !p.saveSource && !p.saveFile && !tableSaves(p);', 'saveFileBtn.hidden = !p.saveSource;')
site = W / 'site' / 'assets'
if site.exists(): shutil.rmtree(site)
site.mkdir(parents=True)
esbuild = shutil.which('esbuild') or next((str(p) for p in [RAKU_SRC / 'node_modules' / '.bin' / 'esbuild', Path('/opt/npm-tools/node_modules/.bin/esbuild')] if p.exists()), 'esbuild')
env = {**os.environ, 'NODE_PATH': f"{RAKU_SRC / 'node_modules'}:/opt/npm-tools/node_modules"}
subprocess.run([esbuild, str(COPY / 'src' / 'main.js'), '--bundle', '--format=esm', f'--outdir={site}', '--log-level=error',
                f'--alias:@atproto/oauth-client-browser={COPY / "test" / "browser" / "oauth-standin.js"}', "--define:__RAKU_BUILD__=\"test-1\""],
               check=True, env=env, cwd=str(COPY))
subprocess.run([esbuild, str(COPY / 'src' / 'tile-file-worker.js'), '--bundle', '--format=esm', f'--outfile={site / "tile-file-worker.js"}', '--log-level=error'],
               check=True, env=env, cwd=str(COPY))
# Both readers on a downloaded file: Raku's own (the copy's src/tile-file.js) and the reference's (test/fixtures/tile-state/reference).
READBACK = W / 'readback.mjs'
READBACK.write_text(f'''
import {{ readFileSync }} from 'node:fs';
import {{ readTileFile }} from {json.dumps(str(COPY / 'src' / 'tile-file.js'))};
import * as ref from {json.dumps(str(COPY / 'test' / 'fixtures' / 'tile-state' / 'reference' / 'tile-state-file.js'))};
const b = new Uint8Array(readFileSync(process.argv[2]));
const raku = await readTileFile(b); const theirs = await ref.readTileFile(b);
console.log(JSON.stringify({{ raku: raku.ok ? {{ state: raku.state, savedFrom: raku.savedFrom, files: raku.files.size }} : {{ reason: raku.reason }},
  ref: theirs.ok ? {{ state: theirs.state.status, data: theirs.state.data, tile: theirs.headerCid }} : {{ reason: theirs.reason }} }}));
''')
def readback(path):
    out = subprocess.run(['node', str(READBACK), str(path)], capture_output=True, text=True)
    return json.loads(out.stdout) if out.returncode == 0 else {'error': out.stderr[-300:]}
servers = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'servers.mjs'), str(W), str(COPY)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
replica = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'loader-replica.mjs'), str(LOADING_SERVER)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
time.sleep(1.5)

def quiet(r): r.fulfill(status=404, headers={'access-control-allow-origin': '*'}, body='')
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

def setup(ctx):
    for host in ['https://public.api.bsky.app/**', 'https://*.bsky.network/**', 'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**',
                 'https://*.host.bsky.network/**', 'https://bsky.social/**']:
        ctx.route(host, quiet)
    for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**']:
        ctx.route(host, route)

errors = []
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 800}, color_scheme='dark', accept_downloads=True)
        setup(ctx)
        page = ctx.new_page()
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        POKE['page'] = page
        page.goto(RAKU + '?loader=' + LOADER)
        page.wait_for_selector('.addr')

        def inner():
            for f in page.frames:
                if f.url.endswith('.tiles.lex.localhost/') and f.parent_frame and '.tiles.lex.localhost' in f.parent_frame.url:
                    if f.parent_frame.parent_frame == page.main_frame and f.parent_frame.frame_element().evaluate('e => e.closest(".pane").classList.contains("front")'):
                        return f
            return None
        def counter():
            f = inner()
            return f.evaluate('() => document.body.dataset.count === undefined ? null : ({ count: document.body.dataset.count, picked: document.body.dataset.picked })') if f else None
        def settled(count): return wait_for(lambda: (lambda s: s if s and s['count'] == count else None)(counter()), 20)
        def tap(n=1):
            for _ in range(n): inner().evaluate('() => document.getElementById("plus").click()')
        tabs = lambda: page.eval_on_selector_all('.tab', 'ts => ts.length')
        save_btn = '.bar .save-file-btn'
        def shown(sel):
            el = page.query_selector(sel)
            if not el: return False
            bb = el.bounding_box()
            return bool(bb and bb['width'] > 0 and bb['height'] > 0)
        box_open = lambda: shown('.savefile-box')
        said = lambda: page.eval_on_selector('.note', 'n => n.hidden ? "" : n.textContent')
        def open_file(path):
            with page.expect_file_chooser() as fc: page.click('.bar .file-btn')
            fc.value.set_files(str(path))
        n_dl = [0]
        def save(choice=None, timeout=15):
            # choice None: one click, no box expected; else the box's button ('plain' or 'progress')
            try:
                with page.expect_download(timeout=timeout * 1000) as d:
                    page.click(save_btn)
                    if choice:
                        wait_for(box_open, 5)
                        page.click(f'.savefile-box .savefile-choice[data-choice="{choice}"]')
                dl = d.value
            except Exception as err:
                check(f'a download ({choice or "one click"})', False, f'Raku said: {said()!r}; box open: {box_open()}')
                raise
            n_dl[0] += 1
            path = DL / f'{n_dl[0]}-{dl.suggested_filename}'
            dl.save_as(str(path))
            return dl.suggested_filename, path.read_bytes(), path

        # ---------- 1. a file tab: the 42 sample ----------
        open_file(W / 'state-counter-42.tile')
        check('the 42 file opens at 42', settled('42') is not None, str(counter()))
        check('a file tab has the save button, after the open-file button (R2-11)', wait_for(lambda: shown(save_btn)) and
              page.evaluate('() => { const a = document.querySelector(".bar .file-btn"), b = document.querySelector(".bar .save-file-btn"); return a.nextElementSibling === b; }'))
        page.click(save_btn)
        check('a tile that said hello: the save button opens the box', wait_for(box_open, 5))
        texts = page.eval_on_selector_all('.savefile-box > *', 'els => els.map((e) => [e.tagName, e.dataset.choice || "", e.textContent])')
        check('...the title, "Just the tile", "With your progress", then the line under it (R2-14)',
              texts == [['P', '', WORDS['title']], ['BUTTON', 'plain', WORDS['plain']], ['BUTTON', 'progress', WORDS['progress']], ['P', '', WORDS['line']]], str(texts))
        check('...the button says it is open', page.get_attribute(save_btn, 'aria-expanded') == 'true')
        bb, sb = page.query_selector('.savefile-box').bounding_box(), page.query_selector(save_btn).bounding_box()
        check('...under the save button, inside the window', bb['y'] >= sb['y'] + sb['height'] and bb['x'] >= 0 and bb['x'] + bb['width'] <= 1280, f'{bb} {sb}')
        page.screenshot(path=str(OUT / 'save-box.png'))
        page.keyboard.press('Escape')
        check('Escape closes the box, nothing saved', wait_for(lambda: not box_open(), 3) and page.get_attribute(save_btn, 'aria-expanded') == 'false')
        page.click(save_btn); wait_for(box_open, 3)
        page.mouse.click(640, 120)
        check('a click elsewhere closes it', wait_for(lambda: not box_open(), 3))
        page.click(save_btn); wait_for(box_open, 3)
        page.click(save_btn)
        check('the save button again closes it', wait_for(lambda: not box_open(), 3))

        tap()
        settled('43')
        name, got, p43 = save('progress')
        check('"With your progress" at 43: the file named after the tile, state-counter.tile (R2-13)', name == 'state-counter.tile', name)
        check('...the file\'s tile exactly as it came, with 43 as its one state block (the plain sample + that block, byte for byte)', got == PLAIN + state_section(TILE, {'v': 1, 'count': 43}), f'{len(got)} bytes')
        rb = readback(p43)
        check("...Raku's reader: ok, count 43", rb.get('raku', {}).get('state') == {'status': 'ok', 'data': {'v': 1, 'count': 43}}, str(rb)[:300])
        check("...the reference's reader: ok, count 43, the same tile CID", rb.get('ref', {}).get('state') == 'ok' and rb['ref'].get('data') == {'v': 1, 'count': 43}
              and rb['ref'].get('tile') == cid_str(TILE), str(rb)[:300])
        check('...Raku says so: "Saved “state-counter.tile”. Your progress is inside."', wait_for(lambda: said() == 'Saved “state-counter.tile”. Your progress is inside.', 3), said())
        check('...the counter still at 43 (asking took nothing from it)', counter()['count'] == '43')
        time.sleep(6.5)
        check('the save line stays past 6 s, with a × at its end (R2-16)', said() == 'Saved “state-counter.tile”. Your progress is inside.' and shown('.note .note-x'), said())
        page.screenshot(path=str(OUT / 'save-line-kept.png'))
        if shown('.note .note-x'): page.click('.note .note-x')
        check('...its × hides it', wait_for(lambda: not shown('.note'), 3))

        name, got, _ = save('plain')
        check('"Just the tile" from the 42 file: the plain sample, byte for byte (the old progress left out)', got == PLAIN, f'{len(got)} bytes, {len(state_blocks(got))} state blocks')
        check('...said plainly: "Saved “state-counter.tile”."', wait_for(lambda: said() == 'Saved “state-counter.tile”.', 3), said())
        n = tabs()
        open_file(W / 'not-a-tile.txt')
        check("the next line replaces a kept one (a file that isn't a tile: no × on it)", wait_for(lambda: (said() or '').startswith('Couldn’t open “not-a-tile.txt”') or (said() or '').startswith("Couldn't open “not-a-tile.txt”"), 5)
              and not shown('.note .note-x') and tabs() == n, said())
        time.sleep(6.5)
        check('...and, as every other line, is gone after 6 s', not shown('.note'), said())

        # the saved file opens at 43, plays on, saves again with one state block
        n = tabs()
        open_file(p43)
        check('the saved file opens (a new tab) at 43, picked up', wait_for(lambda: tabs() == n + 1, 10) and settled('43') and counter()['picked'] == 'yes', str(counter()))
        tap(2); settled('45')
        name, got, p45 = save('progress')
        check('...saved again at 45: one state block, the newest, the same tile', got == PLAIN + state_section(TILE, {'v': 1, 'count': 45}) and len(state_blocks(got)) == 1, f'{len(state_blocks(got))} state blocks')
        page.click('.tab.on .tab-x', force=True); wait_for(lambda: tabs() == n)

        # a file whose state is for another tile: opens fresh; saving with progress writes its own, just the tile writes none
        n = tabs()
        open_file(W / 'other-tile.tile')
        wait_for(lambda: tabs() == n + 1, 10); settled('0')
        name, got, _ = save('plain')
        check("a file with another tile's state, \"Just the tile\": no state block at all", got == PLAIN, f'{len(state_blocks(got))} state blocks')
        tap(); settled('1')
        name, got, _ = save('progress')
        check('...with progress: only its own (count 1, naming this tile)', got == PLAIN + state_section(TILE, {'v': 1, 'count': 1}), f'{len(state_blocks(got))} state blocks')
        page.click('.tab.on .tab-x', force=True); wait_for(lambda: tabs() == n)

        # ---------- 2. tiles that don't hand their state over, and one that never says hello ----------
        for kind, fname in [('mute', 'mute-stand-in.tile'), ('huge', 'huge-stand-in.tile'), ('odd', 'odd-stand-in.tile'), ('floats', 'floats-stand-in.tile')]:
            n = tabs()
            open_file(W / f'{kind}.tile')
            wait_for(lambda: tabs() == n + 1, 10)
            wait_for(lambda: inner() and inner().evaluate('() => !!document.querySelector("h1")'), 15)
            time.sleep(0.6)
            t0 = time.time()
            name, got, _ = save('progress', timeout=20)
            took = time.time() - t0
            check(f'{kind}: "With your progress" still saves, the plain tile ({name})', name == fname and got == FILES[f'{kind}.tile'] and not state_blocks(got), f'{name} {len(got)}')
            check(f'...and says so (R2-15): "{WORDS["without"](fname)}"', wait_for(lambda: said() == WORDS['without'](fname), 3), said())
            if kind == 'mute': check('...after waiting about a second for the answer', 0.9 <= took < 6, f'{took:.2f} s')
            page.click('.tab.on .tab-x', force=True); wait_for(lambda: tabs() == n)
        n = tabs()
        open_file(W / 'plain.tile')
        wait_for(lambda: tabs() == n + 1, 10)
        wait_for(lambda: inner() and inner().evaluate('() => !!document.querySelector("h1")'), 15)
        time.sleep(0.6)
        name, got, _ = save(None)
        check('a tile that never says hello: one click saves it, no box, no question asked', got == FILES['plain.tile'] and not box_open() and inner().evaluate('() => document.getElementById("asked").textContent') == '', name)
        page.click('.tab.on .tab-x', force=True); wait_for(lambda: tabs() == n)

        # ---------- 3. a tile's tab: the counter at its address ----------
        page.fill('.addr', COUNTER_URI); page.press('.addr', 'Enter')
        check("the counter's own tab (from its address) has the save button", wait_for(lambda: settled('0') and shown(save_btn), 20))
        tap(3); settled('3')
        name, got, p3 = save('progress')
        hdr = header_of(got)
        sbs = state_blocks(got)
        check('"With your progress" on a tile\'s tab: state-counter.tile, the saved tile then one state block naming its header', name == 'state-counter.tile' and len(sbs) == 1
              and got.endswith(state_section(dag_cid(hdr), {'v': 1, 'count': 3})) and b'savedFrom' in hdr, f'{name} {len(sbs)}')
        rb = readback(p3)
        check("...Raku's reader: ok at 3, savedFrom the counter's address", rb.get('raku', {}).get('state') == {'status': 'ok', 'data': {'v': 1, 'count': 3}}
              and (rb['raku'].get('savedFrom') or {}).get('uri') == COUNTER_URI, str(rb)[:300])
        check("...the reference's reader: ok at 3, the header's own CID", rb.get('ref', {}).get('state') == 'ok' and rb['ref'].get('data') == {'v': 1, 'count': 3}, str(rb)[:300])
        check("...Raku's line: saved, progress inside, whose tile", wait_for(lambda: (said() or '').startswith('Saved “state-counter.tile”. Your progress is inside. It\'s @pyxorium.com\'s tile'), 3), said())
        name, got, _ = save('plain')
        check('"Just the tile" on a tile\'s tab: no state block, savedFrom in the header', not state_blocks(got) and b'savedFrom' in header_of(got))
        check('...said as before: "Saved “state-counter.tile”. It\'s @pyxorium.com\'s tile; it records where it came from."',
              wait_for(lambda: said() == 'Saved “state-counter.tile”. It\'s @pyxorium.com\'s tile; it records where it came from.', 3), said())
        n = tabs()
        open_file(p3)
        check('the tile tab\'s file opens at 3, picked up', wait_for(lambda: tabs() == n + 1, 10) and settled('3') and counter()['picked'] == 'yes', str(counter()))
        page.click(save_btn); wait_for(box_open, 3)
        page.click('.tab:nth-child(1)')
        check('switching tabs closes the box', wait_for(lambda: not box_open(), 3))

        # ---------- 4. the phone ----------
        ph = b.new_context(viewport={'width': 390, 'height': 800}, is_mobile=True, has_touch=True, color_scheme='dark', accept_downloads=True)
        setup(ph)
        page = ph.new_page(); POKE['page'] = page
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(RAKU + '?loader=' + LOADER); page.wait_for_selector('.addr')
        open_file(W / 'state-counter-42.tile')
        check('the phone: the 42 file at 42, the save button shown on its tab', settled('42') and wait_for(lambda: shown(save_btn)))
        aw = page.query_selector('.addr').bounding_box()['width']
        check('...the address box still roomy (over 170 px)', aw > 170, f'{aw:.0f} px')
        page.tap(save_btn)
        check('...a tap opens the box', wait_for(box_open, 5))
        bb = page.query_selector('.savefile-box').bounding_box()
        check('...inside the screen', bb['x'] >= 0 and bb['x'] + bb['width'] <= 390, str(bb))
        page.screenshot(path=str(OUT / 'save-box-phone.png'))
        with page.expect_download() as d:
            page.tap('.savefile-box .savefile-choice[data-choice="progress"]')
        p = DL / 'phone.tile'; d.value.save_as(str(p))
        check('...with your progress: the 42 file again, byte for byte', p.read_bytes() == WITH)

        bad = [e for e in errors if 'Failed to load resource' not in e and "directive 'form-src'" not in e]
        check('no errors on the page', not bad, '; '.join(bad[:5]))
        b.close()
finally:
    servers.terminate(); replica.terminate()

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed}/{len(results)} passed')
sys.exit(0 if passed == len(results) else 1)
