# Tile files with their saved state, in a browser (tile save state, rung 2, build 2; claude/tile-save-state-notes.md):
# the real State Counter samples (test/fixtures/tile-state, from pyxorium/state-counter-tile df74f64) opened in Raku
# through a replica of the tile loading server. The file with count 42 opens at 42 with the counter's "picked up where
# you left off" and Raku's note at the bottom of the tab (the file's bar stays at the top); a tap counts on; leaving the
# tab and coming Back starts fresh (the state is handed over once); the plain sample opens at 0 with no note; the broken
# kinds the reference's madeFile makes (scripts/dev.mjs: state for another tile, too big, not JSON, another version),
# made here from the plain sample, each open at 0 with the reason; a damaged file is refused with no tab; a file dropped
# while another tab is in front opens in a new tab with its state; the phone (the two notes apart); nothing of it on the
# Messages pill; no errors.
#
# It sets everything up itself, as check_tile_files.py: a copy of this Raku folder bundled with esbuild and the stand-in
# sign-in (and the reader's worker beside it, as Vite builds it), then servers.mjs and loader-replica.mjs.
# Usage: python3 test/browser/check_file_state.py <work folder> <tiles-loading-server folder> [--break=carry|once|tile]
#   (--break builds a copy with one piece taken out, to show the check catches it: carry = the file's state never handed
#   to the tab; once = handed to every hello in the tab; tile = the same-tile check left out of the reader)
#   (needs Playwright with Chromium, esbuild (on the PATH, in node_modules or /opt/npm-tools), node_modules with
#   @dasl/tile-loader and rooms-lab, and port 80 free for the loader replica)
import base64, hashlib, os, shutil, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
BREAK = next((a.split('=', 1)[1] for a in sys.argv[3:] if a.startswith('--break=')), None)
RAKU_SRC = Path(__file__).resolve().parents[2]
FIX = RAKU_SRC / 'test' / 'fixtures' / 'tile-state'
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
WORDS = {
    'file': 'Opened with the progress saved in this file. Your progress isn’t saved when you close this. To keep it, save the tile as a file.',   # R2-12
    'file-other-tile': 'The progress saved in this file is for a different tile, so this tile started over.',
    'file-too-big': 'The progress saved in this file is too large (over 1 MB), so this tile started over.',
    'file-not-json': 'The progress saved in this file couldn’t be read, so this tile started over.',
    'file-other-version': 'The progress saved in this file is in a newer format, so this tile started over.',
}

# ---- the files: the two real samples, and the broken kinds made from the plain one (as madeFile makes them) ----
WITH = (FIX / 'state-counter-42.tile').read_bytes()
PLAIN = (FIX / 'state-counter.tile').read_bytes()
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
def header_of(f):
    n, at = read_varint(f, 0); return f[at:at + n]
def state_section(fields):
    body = enc(fields); cid = dag_cid(body)
    return varint(len(cid) + len(body)) + cid + body
TILE = dag_cid(header_of(PLAIN))
assert TILE == dag_cid(header_of(WITH))
def with_state(**over):
    v = {'$type': 'tile-state', 'version': 1, 'tile': Link(TILE), 'data': {'v': 1, 'count': 42}}; v.update(over)
    return PLAIN + state_section(v)
FILES = {
    'state-counter-42.tile': WITH,
    'state-counter.tile': PLAIN,
    'count-seven.tile': with_state(data={'v': 1, 'count': 7}),
    'other-tile.tile': with_state(tile=Link(dag_cid(b'another tile'))),
    'too-big.tile': with_state(data={'v': 1, 'count': 42, 'pad': 'x' * (1024 * 1024)}),
    'not-json.tile': with_state(data={'v': 1, 'count': b'\x04\x02'}),
    'other-version.tile': with_state(version=2),
}
damaged = bytearray(WITH); damaged[-3] ^= 1; FILES['damaged.tile'] = bytes(damaged)
for name, b in FILES.items(): (W / name).write_bytes(b)

# ---- a copy of Raku, bundled ----
COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(RAKU_SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(RAKU_SRC / 'node_modules', COPY / 'node_modules')
def breaks(path, old, new):
    p = COPY / path; s = p.read_text(); s2 = s.replace(old, new); assert s2 != s, old; p.write_text(s2)
if BREAK == 'carry':
    breaks('src/app.js', '{ if (entry) stateHost.carry(tab.id, entry); tabs.go(tab.id, uri); }', '{ tabs.go(tab.id, uri); }')
    breaks('src/app.js', '{ const t = openNew(uri); if (t && entry) stateHost.carry(t.id, entry); }', '{ openNew(uri); }')
if BREAK == 'once':
    breaks('src/save-state.js', 'take(tabId) { const e = carried.get(tabId); carried.delete(tabId); return e || null; }', 'take(tabId) { const e = carried.get(tabId); return e || null; }')
if BREAK == 'tile':
    breaks('src/tile-file.js', "if (!(v.tile instanceof StateLink) || v.tile.cid !== headerCid) return { status: 'other-tile' };", '')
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
servers = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'servers.mjs'), str(W), str(COPY)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
replica = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'loader-replica.mjs'), str(LOADING_SERVER)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
time.sleep(1.5)

def route(r): r.fulfill(status=404, headers={'access-control-allow-origin': '*'}, body='')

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

DROP_JS = '''([name, b64]) => {
  const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const dt = new DataTransfer(); dt.items.add(new File([u], name, { type: '' }));
  const at = document.querySelector('.stage') || document.getElementById('raku');
  for (const t of ['dragenter', 'dragover', 'drop']) at.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
}'''

try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 800}, color_scheme='dark')
        for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://*.bsky.network/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                     'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**', 'https://*.host.bsky.network/**', 'https://bsky.social/**']:
            ctx.route(host, route)
        page = ctx.new_page()
        errors = []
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
            if not f: return None
            return f.evaluate('() => document.body.dataset.count === undefined ? null : ({ count: document.body.dataset.count, picked: document.body.dataset.picked })')
        def settled(count):
            return wait_for(lambda: (lambda s: s if s and s['count'] == count else None)(counter()), 20)
        def note():
            el = page.query_selector('.pane.front > .save-state-hint')
            return (el.get_attribute('data-kind'), el.evaluate('e => e.textContent').strip()) if el else None
        def file_bar(): return page.query_selector('.pane.front > .file-hint')
        tabs = lambda: page.eval_on_selector_all('.tab', 'ts => ts.length')
        def open_with_button(name):
            with page.expect_file_chooser() as fc: page.click('.bar .file-btn')
            fc.value.set_files(str(W / name))
        def drop(name):
            page.evaluate(DROP_JS, [name, base64.b64encode(FILES[name]).decode()])

        # 1. the file with count 42, opened with the button into the empty tab
        open_with_button('state-counter-42.tile')
        st = settled('42')
        check('the 42 file: the counter opens at 42, "picked up where you left off"', st == {'count': '42', 'picked': 'yes'}, str(counter()))
        check('...the line in the counter itself reads so', wait_for(lambda: inner().evaluate('() => document.getElementById("picked").textContent') == 'picked up where you left off'))
        check('...in this tab (it was empty): one tab', tabs() == 1, str(tabs()))
        check("...Raku's note at the bottom: opened with its progress, and that it isn't saved on closing", wait_for(lambda: note() == ('file', WORDS['file'])), str(note()))
        bar = file_bar()
        check('...the file\'s bar still there: "Opened from a file … · author not verified", Save it privately',
              bar and 'Opened from a file' in bar.text_content() and 'author not verified' in bar.text_content() and bar.query_selector('.file-save-private') is not None)
        box = lambda el: el.bounding_box() if el else {'x': 0, 'y': 0, 'width': 0, 'height': 0}
        nb = box(page.query_selector('.pane.front > .save-state-hint')); fb = box(bar)
        check('...the file bar at the top, the note at the bottom, apart', nb['height'] > 0 and fb['height'] > 0 and fb['y'] + fb['height'] <= nb['y'] and fb['y'] < 200 and nb['y'] > 500, f'{fb} {nb}')
        check("...nothing of it on the Messages pill", page.is_hidden('.pane.front .panel-pill'))
        page.screenshot(path=str(OUT / 'file-state-42.png'))
        inner().evaluate('() => document.getElementById("plus").click()')
        check('a tap counts on: 43', settled('43'))

        # 2. handed over once: away and Back starts fresh, with no note
        page.fill('.addr', 'raku:discover'); page.press('.addr', 'Enter')
        wait_for(lambda: page.query_selector('.pane.front .discover'))
        page.click('.nav-btn[aria-label="Back"]')
        st = settled('0')
        check('Back to the file\'s tab: a fresh start at 0, no line, no note (handed over once)', st == {'count': '0', 'picked': 'no'} and note() is None, f'{counter()} {note()}')
        check('...the file bar still there', file_bar() is not None)

        # 3. the plain sample, dropped while the 42 tab is in front: a new tab, 0, no note
        n = tabs()
        drop('state-counter.tile')
        check('the plain sample, dropped: a new tab', wait_for(lambda: tabs() == n + 1), str(tabs()))
        st = settled('0')
        time.sleep(0.8)
        check('...opens at 0 with no "picked up" line and no note (no state, as before)', st == {'count': '0', 'picked': 'no'} and note() is None, f'{counter()} {note()}')

        # 4. a file with state, dropped while another tab is in front: the new tab gets its state
        n = tabs()
        drop('count-seven.tile')
        check('a file with count 7, dropped: a new tab', wait_for(lambda: tabs() == n + 1), str(tabs()))
        check('...at 7, picked up, with the note', settled('7') and counter()['picked'] == 'yes' and wait_for(lambda: note() == ('file', WORDS['file'])), f'{counter()} {note()}')

        # 5. the broken kinds: each opens fresh at 0, with the reason
        for kind in ['other-tile', 'too-big', 'not-json', 'other-version']:
            n = tabs()
            open_with_button(f'{kind}.tile')
            ok_tab = wait_for(lambda: tabs() == n + 1, 15)
            st = settled('0')
            check(f'{kind}: a new tab, the counter at 0 with no "picked up" line', ok_tab and st == {'count': '0', 'picked': 'no'}, f'{tabs()} {counter()}')
            check(f'...the note says why: "{WORDS["file-" + kind]}"', wait_for(lambda: note() == (f'file-{kind}', WORDS[f'file-{kind}'])), str(note()))
            if kind == 'other-tile': page.screenshot(path=str(OUT / 'file-state-other-tile.png'))
            page.click('.tab.on .tab-x', force=True); wait_for(lambda: tabs() == n)

        # 6. a damaged file: refused with the reason, no tab
        n = tabs()
        open_with_button('damaged.tile')
        said = wait_for(lambda: (lambda t: t if t and "open “damaged.tile”" in t else None)(page.eval_on_selector('.note', 'n => n.hidden ? "" : n.textContent')))
        check('a damaged file: refused, saying it was changed or damaged', said and "doesn't match its address" in said, str(said))
        time.sleep(0.5)
        check('...and no tab for it', tabs() == n, str(tabs()))

        # 7. the note's × hides it
        page.click('.tab:nth-child(1)'); time.sleep(0.3)
        n = tabs()
        open_with_button('state-counter-42.tile')
        wait_for(lambda: tabs() == n + 1); settled('42'); wait_for(lambda: note())
        x = page.query_selector('.pane.front > .save-state-hint .table-hint-x')
        if x: x.click()
        check("the note's × hides it; the count stays", x is not None and note() is None and counter()['count'] == '42')

        # 8. the phone: both notes there, apart
        ph = b.new_context(viewport={'width': 390, 'height': 800}, is_mobile=True, has_touch=True, color_scheme='dark')
        for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://*.bsky.network/**', 'https://lexicographer.space/**', 'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**', 'https://bsky.social/**']:
            ph.route(host, route)
        page = ph.new_page(); POKE['page'] = page
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(RAKU + '?loader=' + LOADER); page.wait_for_selector('.addr')
        with page.expect_file_chooser() as fc: page.click('.bar .file-btn')
        fc.value.set_files(str(W / 'state-counter-42.tile'))
        check('the phone: the 42 file opens at 42', settled('42'))
        check('...with the note', wait_for(lambda: note() == ('file', WORDS['file'])), str(note()))
        nb = box(page.query_selector('.pane.front > .save-state-hint')); fb = box(file_bar())
        check('...the file bar and the note apart, both inside the screen', nb['height'] > 0 and fb['y'] + fb['height'] <= nb['y'] and nb['x'] >= 0 and nb['x'] + nb['width'] <= 390 and fb['x'] + fb['width'] <= 390, f'{fb} {nb}')
        page.screenshot(path=str(OUT / 'file-state-phone.png'))

        # (the loading server's tile policy names form-src, which browsers don't know: as check_tile_files.py)
        bad = [e for e in errors if 'Failed to load resource' not in e and "directive 'form-src'" not in e]
        check('no errors on the page', not bad, '; '.join(bad[:5]))
        b.close()
finally:
    servers.terminate(); replica.terminate()

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed}/{len(results)} passed')
sys.exit(0 if passed == len(results) else 1)
