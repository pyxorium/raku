# The lab setting's second value, #lab-pieces=iroh (src/lab.js; claude/muxl-mixed-sources-notes.md, Round C, MX20 to
# MX27; since Dec 4 with muxl-iroh-gateway 0.2.0, the BLAKE3 round, claude/muxl-blake3-round-notes.md, B1 to B6),
# end to end: Raku plays the signed "Doodle-Oop" through the real Clips under a replica of the tile loading server,
# asking the REAL muxl-iroh-gateway (its release binary, behind HTTPS as muxl-iroh-gateway.fly.dev) first for each
# piece. The gateway reads Doodle-Oop's record and its index.json (with BLAKE3 labels) from a stand-in PDS, then
# fetches each piece over iroh, by the BLAKE3 hash index.json gives it, from the REAL sendme v0.37.2 serving a
# RENAMED copy of the pieces (another folder, the files called 0001, 0002, … in another order, no index.json; no relays
# here: everything on 127.0.0.1). Raku's stand-in PDS is the fallback. The live test's three runs:
#   1. cold: every piece fetched by the gateway from sendme; no line in Clips (one source); the gateway's log: fetched
#   2. warm: played again at once: every piece from the gateway's memory, nothing fetched from sendme
#   3. the gateway restarted (memory gone), played, sendme closed at about 0:30: the gateway gives up within about 1 s,
#      once (MX28), then answers 404 at once to every ask while its background check finds sendme still gone; Raku asks
#      the PDS, it plays through, every second green and blue; Clips' line violet then grey, Credits naming
#      muxl-iroh-gateway.fly.dev and pyxorium.com's PDS
# Then =on names muxl-pieces-lab again and =off turns the lab off.
#
# Usage: python3 test/browser/check_lab_iroh.py <work folder> <tiles-loading-server folder> <renderer-tiles folder> <doodle-oop video folder> <muxl-iroh-gateway binary> <sendme binary>
#   (<doodle-oop video folder>: its index.json with BLAKE3 labels, video-tracks' label-blake3.mjs; <muxl-iroh-gateway
#   binary>: 0.2.0, cargo build --release in C:\thunderbird-cafe\muxl-iroh-gateway; <sendme binary>: sendme v0.37.2;
#   needs Playwright with Chromium, esbuild, openssl, node_modules with @dasl/tile-loader and rooms-lab, port 80 free.)
#   About 5 minutes: the video plays through three times at its own speed.
import base64, hashlib, json, os, re, shutil, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
RENDERER_TILES = Path(sys.argv[3]).resolve()
MEDIA = Path(sys.argv[4]).resolve()
GATEWAY = Path(sys.argv[5]).resolve()
SENDME = Path(sys.argv[6]).resolve()
RAKU_SRC = Path(__file__).resolve().parents[2]
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
APP_HOST = 'muxl-iroh-gateway.fly.dev'; APP_PORT = 8444; GW_PORT = 8092; GW_PDS_PORT = 8093
A = 'did:plc:6vxjigxrqizmbo56gojxico3'; A_HANDLE = 'thunderbird.cafe'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_HANDLE = 'pyxorium.com'
T = 'did:plc:joer5rzmwgec3dkr4srfmq45'; T_HANDLE = 'thunderbirdwine.bsky.social'
T_AUDIT = json.loads((Path(__file__).resolve().parents[1] / 'fixtures' / 's2pa' / 'thunderbirdwine-audit.json').read_text())
TILE = 'ing.dasl.masl'
VIDEO = 'cafe.thunderbird.video.track'

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
blobs = {}
def blob(data, ctype):
    c = raw_cid(data); blobs[c] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': ctype, 'size': len(data)}
def res(data, ctype): return {'src': blob(data, ctype), 'content-type': ctype}
TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg'}

# ---- Clips, from renderer-tiles, under a test record pinned by a test CID ----
VR_RKEY = '3n3cvideostest'
VR_CID = 'bafyreivideosrenderertestpinaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
vdir = RENDERER_TILES / 'video' / 'tile'
vres = {('/' if f == 'index.html' else f'/{f}'): res((vdir / f).read_bytes(), TYPES[Path(f).suffix]) for f in ['index.html', 'video.css', 'video.js', 'view.js', 'cid.js', 'icon.png', 'banner.png']}
records = {(A, TILE, VR_RKEY): (VR_CID, {'$type': TILE, 'cid': 'bafyreimanifestvideos', 'tile': {'name': 'Clips', 'description': 'Plays a video.', 'resources': vres,
    'icons': [{'src': '/icon.png'}], 'screenshots': [{'src': '/banner.png'}], 'sizing': {'width': 960, 'height': 540}}, 'createdAt': '2026-11-28T12:00:00Z'})}

# ---- Doodle-Oop, from the real signed media, in pyxorium.com (as published Dec 1) ----
index = json.loads((MEDIA / 'media' / 'index.json').read_text())
meta = json.loads((MEDIA / 'video.json').read_text())['record']
rd = lambda rel: (MEDIA / rel).read_bytes()
doodle = {'$type': VIDEO, **meta, 'durationMs': round(index['duration'] * 1000), 'width': 1280, 'height': 720, 'format': 'muxl',
    'muxl': {'index': blob(rd('media/index.json'), 'application/json'), 'header': blob(rd(index['header']['path']), 'video/mp4'),
             'flat': {'cid': index['flat']['cid'], 'size': index['flat']['bytes']},
             'tracks': [{'kind': t['kind'], 'codec': t['codec'], 'init': blob(rd(t['init']['path']), 'video/mp4'),
                         'segments': [blob(rd(s['path']), 'application/octet-stream') for s in t['segments']]} for t in index['tracks']]},
    'poster': blob(rd('poster.jpg'), 'image/jpeg'), 'imageBlob': blob(rd('card.jpg'), 'image/jpeg'), 'createdAt': '2026-12-01T01:45:00.000Z'}
records[(P, VIDEO, 'doodle')] = ('bafyreidoodleooprecordaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', doodle)
mx = doodle['muxl']
VT = next(i for i, t in enumerate(mx['tracks']) if t['kind'] == 'video')
AT = next(i for i, t in enumerate(mx['tracks']) if t['kind'] == 'audio')
vsegs = [s['ref']['$link'] for s in mx['tracks'][VT]['segments']]
asegs = [s['ref']['$link'] for s in mx['tracks'][AT]['segments']]
SECS = len(vsegs)

LINES = [index['header']] + [x for t in index['tracks'] for x in [t['init']] + t['segments']]
assert all(re.fullmatch(r'[0-9a-f]{64}', str(l.get('blake3'))) for l in LINES), 'index.json has no BLAKE3 labels: run video-tracks\' label-blake3.mjs first'

# ---- the holder: the real sendme, serving a RENAMED copy of the pieces (B6): another folder, the files numbered in
# reverse order, no index.json, nothing where index.json says (sendme's temporary folder lands in the work folder) ----
HOLD = W / 'holder'
if HOLD.exists(): shutil.rmtree(HOLD)
(HOLD / 'run').mkdir(parents=True)
RENAMED = HOLD / 'doodle-renamed-copy'; RENAMED.mkdir()
for n, l in enumerate(reversed(LINES)):
    shutil.copyfile(MEDIA / l['path'], RENAMED / f'{n + 1:04d}')
assert not any((RENAMED / l['path']).exists() for l in LINES) and not (RENAMED / 'index.json').exists()
SECRET = hashlib.sha256(b'check_lab_iroh: a throwaway holder key').hexdigest()
def start_sendme():
    p = subprocess.Popen([str(SENDME), 'send', str(RENAMED), '--relay', 'disabled', '--no-progress', '--ticket-type', 'addresses',
                          '--magic-ipv4-addr', '127.0.0.1:47112'], cwd=str(HOLD / 'run'), env={**os.environ, 'IROH_SECRET': SECRET},
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    end = time.time() + 120
    for line in p.stdout:
        m = re.search(r'sendme receive (\S+)', line)
        if m: return p, m.group(1)
        if time.time() > end: break
    raise SystemExit('sendme printed no ticket')
def stop_sendme(p):
    p.send_signal(2)
    try: p.wait(10)
    except subprocess.TimeoutExpired: p.kill()

# ---- the gateway: the real binary, plain HTTP on GW_PORT, behind an HTTPS proxy as muxl-iroh-gateway.fly.dev ----
subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', f'/CN={APP_HOST}',
                '-addext', f'subjectAltName=DNS:{APP_HOST}', '-keyout', str(W / 'key.pem'), '-out', str(W / 'cert.pem')], check=True, capture_output=True)
(W / 'gw-https.mjs').write_text(f'''import https from 'node:https';
import http from 'node:http';
import {{ readFileSync }} from 'node:fs';
https.createServer({{ key: readFileSync({json.dumps(str(W / 'key.pem'))}), cert: readFileSync({json.dumps(str(W / 'cert.pem'))}) }}, (req, res) => {{
  const up = http.request({{ host: '127.0.0.1', port: {GW_PORT}, path: req.url, method: req.method, headers: req.headers }}, (r) => {{ res.writeHead(r.statusCode, r.headers); r.pipe(res); }});
  up.on('error', () => {{ res.writeHead(502); res.end(); }});
  req.pipe(up);
}}).listen({APP_PORT}, '127.0.0.1', () => console.log('gateway https up'));
''')
# ---- the PDS the gateway reads Doodle-Oop's record and index.json from (plain HTTP; plc.directory's answer too) ----
class GatewayPds(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, status, body, ctype='application/json'):
        body = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status); self.send_header('content-type', ctype); self.send_header('content-length', str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}
        gw_pds_asks.append(u.path.rsplit('.', 1)[-1] if u.path.startswith('/xrpc/') else 'plc')
        if u.path == f'/{P}': return self.send(200, {'id': P, 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': f'http://127.0.0.1:{GW_PDS_PORT}'}]})
        if u.path.endswith('getRecord'):
            got = records.get((q.get('repo'), q.get('collection'), q.get('rkey')))
            return self.send(200, {'uri': f"at://{q.get('repo')}/{q.get('collection')}/{q.get('rkey')}", 'cid': got[0], 'value': got[1]}) if got else self.send(400, {'error': 'RecordNotFound'})
        if u.path.endswith('getBlob'):
            return self.send(200, blobs[q['cid']], 'application/octet-stream') if q.get('cid') in blobs else self.send(400, {'error': 'BlobNotFound'})
        self.send(404, {'error': 'NotFound'})
gw_pds_asks = []
gw_pds = ThreadingHTTPServer(('127.0.0.1', GW_PDS_PORT), GatewayPds)
threading.Thread(target=gw_pds.serve_forever, daemon=True).start()

GW_LOG = W / 'gateway.log'
DOODLE_URI = f'at://{P}/{VIDEO}/doodle'
def start_gateway(ticket):
    genv = {k: v for k, v in os.environ.items() if k.lower() not in ('https_proxy', 'http_proxy', 'all_proxy', 'no_proxy', 'sendme_ticket')}
    g = subprocess.Popen([str(GATEWAY)], env={**genv, 'HOLDER': ticket, 'RECORDS': DOODLE_URI, 'PLC_DIRECTORY': f'http://127.0.0.1:{GW_PDS_PORT}', 'PORT': str(GW_PORT)},
                         stdout=open(GW_LOG, 'a'), stderr=subprocess.STDOUT)
    end = time.time() + 30
    while time.time() < end:
        try:
            import urllib.request
            if 'Video: ' in urllib.request.urlopen(f'http://127.0.0.1:{GW_PORT}/', timeout=1).read().decode(): return g
        except Exception: pass
        time.sleep(0.2)
    raise SystemExit('the gateway did not read the record')
# Each gateway log line with the time it appeared (MX28's checks need to know when).
gw_timed = []
def tail_gateway_log():
    seen = 0
    while True:
        lines = [l for l in GW_LOG.read_text().splitlines() if l.strip()] if GW_LOG.exists() else []
        for l in lines[seen:]: gw_timed.append((time.time(), l))
        seen = len(lines); time.sleep(0.05)
threading.Thread(target=tail_gateway_log, daemon=True).start()
def gw_lines(): return [l for l in GW_LOG.read_text().splitlines() if l.strip()]
def gw_home():
    import urllib.request
    return urllib.request.urlopen(f'http://127.0.0.1:{GW_PORT}/', timeout=5).read().decode()
GW_LOG.write_text('')
calls = []

# ---- a copy of Raku with the test pin, bundled ----
COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(RAKU_SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(RAKU_SRC / 'node_modules', COPY / 'node_modules')
cfg = (COPY / 'src' / 'config.js').read_text()
pin = f"'{VIDEO}': Object.freeze({{ name: 'Clips', uri: 'at://{A}/{TILE}/{VR_RKEY}', cid: '{VR_CID}' }}),"
cfg2 = re.sub(r"'cafe\.thunderbird\.video\.track': (?:Object\.freeze\(\{[^}]*\}\)|CLIPS),", pin, cfg, count=1)
assert VR_CID in cfg2, 'the video RENDERERS entry was not found'
(COPY / 'src' / 'config.js').write_text(cfg2)
site = W / 'site' / 'assets'; site.mkdir(parents=True, exist_ok=True)
esbuild = shutil.which('esbuild') or '/opt/npm-tools/node_modules/.bin/esbuild'
env = {**os.environ, 'NODE_PATH': f"{RAKU_SRC / 'node_modules'}:/opt/npm-tools/node_modules"}
subprocess.run([esbuild, str(COPY / 'src' / 'main.js'), '--bundle', '--format=esm', f'--outdir={site}', '--log-level=error',
                f'--alias:@atproto/oauth-client-browser={COPY / "test" / "browser" / "oauth-standin.js"}', "--define:__RAKU_BUILD__=\"test-1\""],
               check=True, env=env, cwd=str(COPY))
servers = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'servers.mjs'), str(W), str(COPY)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
replica = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'loader-replica.mjs'), str(LOADING_SERVER)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
proxy = subprocess.Popen(['node', str(W / 'gw-https.mjs')], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
sendme, ticket = start_sendme()
gateway = start_gateway(ticket)
time.sleep(1.0)

def route(r):
    url = r.request.url
    calls.append(url)
    u = urlparse(url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    if u.hostname == 'plc.directory':
        did = u.path.strip('/')
        if did == f'{T}/log/audit': return js(T_AUDIT)
        handle = {A: A_HANDLE, P: P_HANDLE, T: T_HANDLE}.get(did)
        if not handle: return js({'message': 'not found'}, 404)
        return js({'id': did, 'alsoKnownAs': [f'at://{handle}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': PDS}]})
    if u.hostname == 'appmosphe.re' and u.path == '/api/tiles': return js({'page': 1, 'pages': 1, 'total': 0, 'tiles': []})
    if u.hostname == 'public.api.bsky.app':
        if u.path.endswith('resolveHandle'):
            did = {A_HANDLE: A, P_HANDLE: P, T_HANDLE: T}.get(q.get('handle'))
            return js({'did': did}) if did else js({'error': 'InvalidRequest'}, 400)
        if u.path.endswith('getProfile') or u.path.endswith('getProfiles'): return js({'did': q.get('actor') or q.get('actors'), 'labels': []})
        return js({})
    if u.hostname == 'lexicographer.space' and u.path == '/hidden-tiles.json':
        return r.fulfill(status=200, headers={**cors, 'content-type': 'application/json'}, body=json.dumps({'version': 1, 'salt': 'lexicographer.space hide list v1', 'accounts': [], 'tiles': []}))
    if u.hostname == 'pds.fakepds.net':
        if u.path.endswith('getRecord'):
            key = (q.get('repo'), q.get('collection'), q.get('rkey'))
            got = records.get(key)
            if not got: return js({'error': 'RecordNotFound'}, 400)
            return js({'uri': f"at://{key[0]}/{key[1]}/{key[2]}", 'cid': got[0], 'value': got[1]})
        if u.path.endswith('getBlob'):
            bb = blobs.get(q.get('cid'))
            if bb is None: return r.fulfill(status=404, headers=cors, body='')
            return r.fulfill(status=200, headers={**cors, 'content-type': 'application/octet-stream'}, body=bb)
        if u.path.endswith('listRecords'): return js({'records': []})
    if u.hostname == 'relay1.us-east.bsky.network': return js({'repos': []})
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
def blob_calls(): return [parse_qs(urlparse(c).query).get('cid', [''])[0] for c in calls if 'getBlob' in c]
def place(c):
    if c in vsegs: return f'{vsegs.index(c)}p'
    if c in asegs: return f'{asegs.index(c)}s'
    return 'other'

try:
    with sync_playwright() as pw:
        penv = {k: v for k, v in os.environ.items() if k.lower() not in ('https_proxy', 'http_proxy', 'all_proxy', 'no_proxy')}
        b = pw.chromium.launch(env=penv, args=[f'--host-resolver-rules=MAP *.localhost 127.0.0.1, MAP {APP_HOST} 127.0.0.1:{APP_PORT}',
                                                '--ignore-certificate-errors', '--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 860}, ignore_https_errors=True)
        for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**', 'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**', 'https://relay1.us-east.bsky.network/**']:
            ctx.route(host, route)
        page = ctx.new_page()
        console, logs = [], []
        page.on('console', lambda m: (console.append((m.type, m.text, (m.location or {}).get('url', ''))) if m.type == 'error' else logs.append(m.text)))
        page.on('pageerror', lambda e: console.append(('pageerror', str(e))))
        POKE['page'] = page

        def inner():
            for f in page.frames:
                if re.match(r'http://[a-z]{20}\.tiles\.lex\.localhost/$', f.url) and f.parent_frame and f.parent_frame.parent_frame == page.main_frame:
                    try:
                        el = f.parent_frame.frame_element()
                        if el.evaluate('e => e.classList.contains("tile-frame") && e.closest(".pane").classList.contains("front")'): return f
                    except Exception: pass
            return None
        def ev(js):
            f = inner()
            return f.evaluate(js) if f else None

        def play(label, at=None, do=None):
            """Opens Doodle-Oop afresh and plays it through; `do` runs once playback passes `at` seconds."""
            n_logs = len(logs)
            page.goto(RAKU + '?loader=' + LOADER)
            page.wait_for_selector('.addr')
            n_pds = len(blob_calls())
            page.fill('.addr', f'at://{P_HANDLE}/{VIDEO}/doodle'); page.press('.addr', 'Enter')
            ok = wait_for(lambda: (ev("document.querySelector('.titlebox b')?.textContent") or '') == meta['title'], 25)
            wait_for(lambda: ev("document.querySelectorAll('.cell').length") == SECS, 10)
            ev("document.querySelector('.big').click()")
            started = wait_for(lambda: (ev("document.getElementById('video').currentTime") or 0) > 1, 20)
            t0 = time.time(); done = False
            while time.time() - t0 < SECS + 40:
                cur = ev("document.getElementById('video').currentTime") or 0
                if at is not None and not done and cur >= at:
                    do(); done = True
                if ev("document.getElementById('video').ended") or cur >= index['duration'] - 0.3: break
                time.sleep(0.25)
            took = time.time() - t0
            cells = ev("[...document.querySelectorAll('.cell')].map(c => c.className)") or []
            sigs = ev("[...document.querySelectorAll('.sig')].map(c => c.className)") or []
            check(f'{label}: Doodle-Oop opens and plays to the end in about its own length ({round(took)} s for {SECS} s)', ok and started and took < SECS + 15)
            check(f'...every second green (passed its CID check), none skipped', len(cells) == SECS and all('ok' in c for c in cells), str([i for i, c in enumerate(cells) if 'ok' not in c][:10]))
            check(f'...every second marked signed (blue)', len(sigs) == SECS and all('yes' in c for c in sigs), str([i for i, c in enumerate(sigs) if 'yes' not in c][:10]))
            summary = wait_for(lambda: next((l for l in logs[n_logs:] if l.startswith('[pieces] Summary for')), ''), 10) or ''
            pds_segs = [place(c) for c in blob_calls()[n_pds:] if c in vsegs or c in asegs]
            return summary, pds_segs

        # 0. the lab turned on with =iroh
        page.goto(RAKU + '?loader=' + LOADER + '#lab-pieces=iroh')
        page.wait_for_selector('.addr')
        title = lambda: page.get_attribute('.brand .lab-pieces', 'title') or ''
        check('0. #lab-pieces=iroh: the LAB tag beside Raku\'s name', wait_for(lambda: page.query_selector('.brand .lab-pieces') and page.inner_text('.brand .lab-pieces').strip() == 'LAB', 5))
        check('...its tooltip names the gateway and how to turn it off', 'muxl-iroh-gateway.fly.dev first' in title() and '#lab-pieces=off' in title(), title())
        check('...the flag taken out of the address', '#lab-pieces' not in page.url, page.url)
        check('...the console names the gateway', any(l.startswith('Raku lab: pieces from muxl-iroh-gateway.fly.dev first (the PDS as fallback, fetched over iroh from the holder by the gateway)') for l in logs), str([l for l in logs if l.startswith('Raku lab')][:2]))
        check('...remembered as "iroh"', page.evaluate("localStorage.getItem('raku.lab.pieces')") == 'iroh')
        page.screenshot(path=str(OUT / 'iroh-titlebar.png'), clip={'x': 0, 'y': 0, 'width': 640, 'height': 60})
        page.set_viewport_size({'width': 390, 'height': 800})
        check('...on a phone-width screen too', wait_for(lambda: page.is_visible('.brand-small .lab-pieces'), 5))
        page.set_viewport_size({'width': 1280, 'height': 860})

        # The gateway read the record and index.json from the PDS (nothing else from it), every piece labelled.
        read = [l for l in gw_lines() if l.startswith('records  ')]
        check('1. the gateway read Doodle-Oop\'s record and index.json from the PDS: all 155 pieces labelled, none without', read and f'{len(LINES)} pieces labelled, index.json' in read[-1] and 'without' not in read[-1], str(read[-1:]))
        check('...asking the PDS only for the DID, the record and index.json', gw_pds_asks == ['plc', 'getRecord', 'getBlob'], str(gw_pds_asks))
        check('...its page names the record and the holder', 'Video: (The World Is A Little Bit Under The Weather) Doodle-Oop' in gw_home() or 'Video: ' + meta['title'] in gw_home(), gw_home())

        # 1. cold
        n_gw = len(gw_lines())
        summary, pds_segs = play('1. cold')
        cold = gw_lines()[n_gw:]
        fetched = [l for l in cold if ' fetched ' in l]
        check('...the gateway fetched every one-second piece and both inits from sendme\'s renamed copy, by BLAKE3 (index.json from the PDS)', len(fetched) >= 2 * SECS + 2, f'{len(fetched)} fetched; {[l for l in cold if " fetched " not in l][:4]}')
        check('...each logged under the path index.json gives it, not the copy\'s name', all(re.search(r' media/(video|audio)/(init\.mp4|segment_\d{4}\.m4s) ', l) for l in fetched), str(fetched[:2]))
        check('...the PDS asked for no one-second piece', pds_segs == [], str(pds_segs[:6]))
        check('...the console summary: every piece from the app (the gateway), none rejected, none unanswered',
              re.search(r'\n  app\s+\d+ files', summary) and 'PDS ' not in summary.split('\n')[1] and 'rejected' not in summary.replace('rejected from the app (CID check): 0', '') and 'not answered: 0' in summary, summary)
        check('...one source: no line in Clips, no Sources box (MX13, MX23)', ev("document.querySelector('.srcs').hidden && window.__videos.sources === null"))
        print(summary); (W / 'summary-cold.txt').write_text(summary + '\n')
        page.screenshot(path=str(OUT / 'iroh-cold.png'))

        # 2. warm
        n_gw = len(gw_lines())
        summary, pds_segs = play('2. warm')
        warm = gw_lines()[n_gw:]
        check('...answered from the gateway\'s memory: copies only, nothing fetched from sendme', warm and all(' copy ' in l for l in warm) and not [l for l in warm if ' fetched ' in l], str([l for l in warm if ' copy ' not in l][:4]))
        check('...the PDS asked for nothing', pds_segs == [], str(pds_segs[:6]))
        print(summary); (W / 'summary-warm.txt').write_text(summary + '\n')

        # 3. the gateway restarted (memory gone), sendme closed at about 0:30
        gateway.terminate(); gateway.wait()
        gateway = start_gateway(ticket)
        check('3. the gateway restarted: the record read again, holding only index.json', 'Held in memory: 1 pieces' in gw_home(), gw_home())
        n_gw = len(gw_lines()); n_timed = len(gw_timed)
        closed = {}
        def close_sendme():
            stop_sendme(sendme); closed['at'] = time.time()
        summary, pds_segs = play('...played with sendme closed at about 0:30', at=30, do=close_sendme)
        third = gw_lines()[n_gw:]
        secs_from_pds = sorted({int(p[:-1]) for p in pds_segs})
        check('...after the close, the PDS took over: no piece before second 28 from it, every second after about 0:45 from it', secs_from_pds and secs_from_pds[0] >= 28 and set(range(46, SECS)) <= set(secs_from_pds), str(secs_from_pds[:5]) + '…' + str(secs_from_pds[-3:]))
        gave_up = [l for l in third if ' slow ' in l or ' error ' in l]
        downs = [l for l in third if ' down ' in l]
        ms = [int(m.group(1)) for l in gave_up if (m := re.search(r' (\d+) ms ', l))]
        timed = gw_timed[n_timed:]
        t_give = [t for t, l in timed if ' slow ' in l or ' error ' in l]
        checks = [l for _, l in timed if l.startswith('holder   still not answering')]
        t_last_down = max((t for t, l in timed if ' down ' in l), default=0)
        check('...MX28: the gateway gave up within about 1 s, once (the pieces in flight at the close, all within 1.5 s), then answered 404 at once',
              gave_up and all(x < 1300 for x in ms) and t_give[-1] - t_give[0] < 1.5 and len(downs) > len(gave_up), f'{len(gave_up)} give-ups over {round(t_give[-1] - t_give[0], 2) if t_give else "-"} s, {ms[:5]} ms; {len(downs)} instant')
        check('...no piece asked for in vain after that: every later ask a "down" while the background check found sendme still gone',
              t_last_down - t_give[-1] > 15 and len(checks) >= 2 and not [l for t, l in timed if t > t_give[-1] + 1.5 and (' slow ' in l or ' error ' in l or ' fetched ' in l)], f'{len(checks)} background checks; down until {round(t_last_down - t_give[-1], 1)} s after')
        check('...the console summary: from the app before, from the PDS after, none unanswered', re.search(r'\n  app\s+\d+ files', summary) and re.search(r'\n  PDS\s+\d+ files', summary) and 'not answered: 0' in summary, summary)
        print(summary); (W / 'summary-closed.txt').write_text(summary + '\n')
        check('...Clips\' source line shows (pieces from two places)', ev("!document.querySelector('.srcs').hidden"))
        halves = ev("[...document.querySelectorAll('.src')].map(c => [...c.children].map(i => i.className))") or []
        first_grey = next((g for g, hv in enumerate(halves) if 'pds' in hv), None)
        # Clips asks a few seconds ahead, so the seconds just after 0:30 were often in already: grey starts a little later.
        check('...violet up to a little after 0:30 (Clips\' lead), grey from then on, where the PDS took over', first_grey is not None and 30 <= first_grey <= 40
              and first_grey == secs_from_pds[0] and all(hv == ['other', 'other'] for hv in halves[:first_grey]) and all(hv == ['pds', 'pds'] for hv in halves[first_grey + 1:]), f'first grey {first_grey}, first from the PDS {secs_from_pds[:1]}')
        counts = json.loads(ev("JSON.stringify(window.__videos.sources.counts)") or '[]')
        check('...Clips names muxl-iroh-gateway.fly.dev and pyxorium.com\'s PDS, 152 pieces in all', [c['name'] for c in counts] == ['muxl-iroh-gateway.fly.dev', "pyxorium.com's PDS"] and sum(c['count'] for c in counts) == 2 * SECS, str(counts))
        page.screenshot(path=str(OUT / 'iroh-closed.png'))
        ev("document.querySelector('.bar .ctl[aria-expanded]').click()")
        wait_for(lambda: ev("!document.querySelector('.sheet').hidden"), 5)
        box = ' | '.join(l.strip() for l in (ev("document.querySelector('.sheet .sources').innerText") or '').split('\n') if l.strip())
        check('...Credits\' Sources box: the gateway first, then the PDS', re.match(r"Sources: where each second\u2019s pieces came from \| muxl-iroh-gateway\.fly\.dev, \d+ pieces \| pyxorium\.com's PDS, \d+ pieces \| The line above", box), box)
        page.screenshot(path=str(OUT / 'iroh-closed-credits.png'))

        # 4. =on back to muxl-pieces-lab, then =off
        page.goto(RAKU + '?loader=' + LOADER + '#lab-pieces=on')
        page.wait_for_selector('.addr')
        check('4. #lab-pieces=on: muxl-pieces-lab again (one at a time)', 'muxl-pieces-lab.fly.dev first' in title() and page.evaluate("localStorage.getItem('raku.lab.pieces')") == 'on', title())
        page.goto(RAKU + '?loader=' + LOADER + '#lab-pieces=off')
        page.wait_for_selector('.addr')
        check('...#lab-pieces=off: no tag, forgotten', not page.query_selector('.lab-pieces') and page.evaluate("localStorage.getItem('raku.lab.pieces')") is None)

        STANDINS = ('https://pds.fakepds.net/', 'https://plc.directory/', f'https://{APP_HOST}/')
        errors = [c for c in console if not (c[1].startswith('Failed to load resource') and str(c[2] if len(c) > 2 else '').startswith(STANDINS)) and "directive 'form-src'" not in c[1]]
        check('no errors on Raku\'s page (besides the gateway\'s 404s after the close)', not errors, str(errors[:3]))
        b.close()
finally:
    for p in ('gateway', 'sendme'):
        try: globals()[p].terminate()
        except Exception: pass
    gw_pds.shutdown()
    servers.terminate(); replica.terminate(); proxy.terminate()

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed} passed, {len(results) - passed} failed')
sys.exit(0 if passed == len(results) else 1)
