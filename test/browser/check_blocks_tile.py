# Thunderbird Blocks in Raku (claude/classicube-round7-notes.md, stage 2: R1 to R3), in a browser, through a replica of
# the tile loading server, with the real tile's files and a stand-in account server. Checked: the tile's "blocks" hello
# is answered with who Raku is (host: 'raku'), so the tile leaves out its "Open in Raku" line, on a tile name that
# doesn't tell it it's in Raku (here *.tiles.lex.localhost); none of its messages is logged and no Messages pill comes
# (net-open and world-saved too); a plain tile that asks something Raku doesn't answer still gets the pill and its log,
# now with an ×: the × hides the pill (and the panel) for the rest of that visit, later messages are still logged, and
# opening the tile again brings the pill back.
#
# Usage: python3 test/browser/check_blocks_tile.py <work folder> <tiles-loading-server folder> <Thunderbird Blocks tile folder>
#   (needs Playwright with Chromium, esbuild, node_modules with @dasl/tile-loader and rooms-lab, and port 80 free for
#   the loader replica)
import base64, hashlib, json, os, shutil, subprocess, sys, time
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
TB_RKEY = '3n3zem5m6qktq'; PLAIN_RKEY = '3n3plaintesttile'

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
blobs = {}
def blob(did, data, ctype='application/octet-stream'):
    c = raw_cid(data); blobs[(did, c)] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': ctype, 'size': len(data)}

# ---- the tiles: Thunderbird Blocks (its files as published: every one labelled octet-stream), and a plain tile ----
tb_man = json.loads((TB / 'manifest.json').read_text())
for path, r in tb_man['resources'].items():
    data = (TB / ('index.html' if path == '/' else path.lstrip('/'))).read_bytes()
    r['src'] = blob(T, data)
PLAIN_JS = b"""function say(kind) { parent.postMessage({ action: 'tiles-protocol-up-foo-payload', payload: { kind: kind } }, '*'); }
window.__say = say; say('ping');"""
plain_res = {'/': {'src': blob(P, b'<!doctype html><meta charset="utf-8"><title>plain</title><p>A plain tile</p><script src="/talk.js"></script>', 'text/html'), 'content-type': 'text/html'},
             '/talk.js': {'src': blob(P, PLAIN_JS, 'text/javascript'), 'content-type': 'text/javascript'}}
records = {
    (T, TILE, TB_RKEY): ('bafyreithunderbirdblockstest', {'$type': TILE, 'tile': tb_man}),
    (P, TILE, PLAIN_RKEY): ('bafyreiplaintiletest', {'$type': TILE, 'tile': {'name': 'Plain tile', 'resources': plain_res, 'sizing': {'width': 600, 'height': 400}}}),
}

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
    if u.hostname == 'plc.directory':
        did = u.path.strip('/')
        if did not in HANDLES: return js({'message': 'not found'}, 404)
        return js({'id': did, 'alsoKnownAs': [f'at://{HANDLES[did]}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': PDS}]})
    if u.hostname == 'public.api.bsky.app':
        if u.path.endswith('resolveHandle'):
            did = {v: k for k, v in HANDLES.items()}.get(q.get('handle'))
            return js({'did': did}) if did else js({'error': 'InvalidRequest'}, 400)
        if u.path.endswith('getProfile') or u.path.endswith('getProfiles'): return js({'did': q.get('actor') or q.get('actors'), 'labels': []})
        return js({})
    if u.hostname == 'lexicographer.space' and u.path == '/hidden-tiles.json':
        return js({'version': 1, 'salt': 'lexicographer.space hide list v1', 'accounts': [], 'tiles': []})
    if u.hostname == 'pds.fakepds.net':
        if u.path.endswith('getLatestCommit'): return js({'cid': 'bafyreicommit', 'rev': '3n2juc3idnk2c'})
        if u.path.endswith('getRecord'):
            key = (q.get('repo'), q.get('collection'), q.get('rkey'))
            if key[0] in HANDLES.values(): key = ({v: k for k, v in HANDLES.items()}[key[0]], key[1], key[2])
            got = records.get(key)
            if not got: return js({'error': 'RecordNotFound'}, 400)
            cid, value = got
            return js({'uri': f"at://{key[0]}/{key[1]}/{key[2]}", 'cid': cid, 'value': value})
        if u.path.endswith('getBlob'):
            bb = blobs.get((q.get('did'), q.get('cid')))
            if bb is None: return r.fulfill(status=404, headers=cors, body='')
            return r.fulfill(status=200, headers={**cors, 'content-type': 'application/octet-stream'}, body=bb)
        if u.path.endswith('listRecords'): return js({'records': []})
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

TB_URI = f'at://{T_H}/{TILE}/{TB_RKEY}'
PLAIN_URI = f'at://{P_H}/{TILE}/{PLAIN_RKEY}'
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark')
        for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                     'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**']:
            ctx.route(host, route)
        page = ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        POKE['page'] = page
        def tileframe():
            for f in page.frames:
                if f.url.endswith('.tiles.lex.localhost/') and f.parent_frame and '.tiles.lex.localhost' in f.parent_frame.url:
                    try:
                        if f.parent_frame.frame_element().evaluate('e => e.closest(".pane").classList.contains("front")'): return f
                    except Exception: pass
            return None
        def open_tile(uri): page.fill('.addr', uri); page.press('.addr', 'Enter')
        pill_shown = lambda: page.is_visible('.pane.front .panel-pill')
        x_shown = lambda: page.is_visible('.pane.front .panel-pill-x')
        count = lambda: page.inner_text('.pane.front .panel-count')

        page.goto(RAKU + '?loader=' + LOADER); page.wait_for_selector('.addr')
        # ---- Thunderbird Blocks ----
        open_tile(TB_URI)
        ready = wait_for(lambda: tileframe() and tileframe().evaluate('!!(window.Module && Module.tileRaku && window.CCFS)'), 60)
        check('Thunderbird Blocks runs in Raku through the loader', ready)
        st = tileframe().evaluate('Module.tileRaku.state()') if ready else None
        check('its hello is answered with who Raku is: the tile leaves out "Open in Raku" (on a tile name that doesn\'t say Raku)', st == 0, f'state {st}')
        time.sleep(2)
        check('...none of its messages is logged: no Messages pill over the game\'s corner', not pill_shown())
        if ready:
            for kind, extra in (('net-open', {'id': 1, 'url': 'ws://example.invalid/'}), ('world-saved', {'name': 'x.cw', 'bytes': [31, 139]}), ('something-new', {})):
                tileframe().evaluate("(p) => parent.postMessage({ action: 'tiles-protocol-up-blocks-payload', payload: p }, '*')", {'kind': kind, **extra})
            time.sleep(1.5)
        check('...nor net-open, world-saved or a kind Raku doesn\'t know yet (all quietly let go)', not pill_shown() and count() == '0', f'count {count()}')
        page.screenshot(path=str(W / 'blocks-in-raku.png'))

        # ---- a plain tile that asks something Raku doesn't answer: the pill, now with its × ----
        open_tile(PLAIN_URI)
        check('a plain tile asking something Raku doesn\'t answer still gets the Messages pill', wait_for(pill_shown, 20))
        check('...with an × beside it', x_shown())
        check('...and its message is logged', count() == '1', f'count {count()}')
        page.screenshot(path=str(W / 'pill-with-x.png'), clip={'x': 900, 'y': 700, 'width': 380, 'height': 160})
        page.click('.pane.front .panel-pill')                         # the pill still opens the panel (which covers the pill)
        check('...the pill still opens the panel', page.is_visible('.pane.front .panel'))
        page.click('.pane.front .panel-close'); time.sleep(0.2)
        page.click('.pane.front .panel-pill-x'); time.sleep(0.3)
        check('the × hides the pill', not pill_shown() and not x_shown() and not page.is_visible('.pane.front .panel'))
        tileframe().evaluate("() => window.__say('again')"); time.sleep(1)
        check('...for the rest of the visit: a later message is still logged, the pill stays hidden', not pill_shown() and count() == '2', f'count {count()}')
        open_tile(TB_URI); wait_for(lambda: tileframe() and tileframe().evaluate('!!window.Module'), 40)
        open_tile(PLAIN_URI)
        check('opening the tile again brings the pill back (with its ×)', wait_for(lambda: pill_shown() and x_shown(), 20))
        check('no errors on the page', not errs, str(errs))
        ctx.close(); b.close()
finally:
    servers.terminate(); replica.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
