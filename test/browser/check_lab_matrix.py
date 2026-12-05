# The matrix demo (claude/muxl-matrix-demo-notes.md, MD1 to MD7): Raku plays the signed "Doodle-Oop" with
# #lab-pieces=iroh while the holder, the REAL sendme v0.37.2, serves only SOME of its pieces: the header, both inits
# and, of the one-second pieces, those MD3 puts on iroh (5-second blocks repeating every 20 s, block = floor(second / 5)
# mod 4: picture in blocks 0 and 1, sound in blocks 0 and 2; 40 picture and 40 sound pieces), renamed as
# make-renamed-copy.mjs --matrix makes them. The REAL muxl-iroh-gateway 0.2.0 answers `not-held` (a quick 404, the
# holder not counted as down) for the rest, and Raku fetches those from the PDS. Expected (MD4): Clips' source line
# solid violet 0:00 to 0:05, violet|grey 0:05 to 0:10, grey|violet 0:10 to 0:15, solid grey 0:15 to 0:20, and again;
# Credits naming muxl-iroh-gateway.fly.dev (80 pieces) and pyxorium.com's PDS (72). Two plays:
#   1. cold: the gateway fetches the held pieces from sendme (`fetched`) and answers `not-held` for the rest; never
#      `down`, `slow` or `error`; every second green and blue; each second's two halves exactly as MD3 says
#   2. warm: played again at once: the held pieces from the gateway's memory (`copy`), the rest `not-held` again and
#      from the PDS; the same line
# Then =off. Saves the two pictures for the blog post (MD7) as a fallback: the line at about 0:20, Credits at the end.
#
# Usage: python3 test/browser/check_lab_matrix.py <work folder> <tiles-loading-server folder> <renderer-tiles folder> <doodle-oop video folder> <muxl-iroh-gateway binary> <sendme binary>
#   (as check_lab_iroh.py: <doodle-oop video folder> with BLAKE3 labels in index.json; the gateway 0.2.0's release
#   binary; sendme v0.37.2; Playwright with Chromium, esbuild, openssl, node_modules with @dasl/tile-loader and
#   rooms-lab, port 80 free.) About 3 minutes: the video plays through twice at its own speed.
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

# ---- the holder: the real sendme, serving the MATRIX copy (MD3): the header, both inits and MD3's one-second pieces,
# renamed to plain numbers in reverse order, no index.json (sendme's temporary folder lands in the work folder) ----
def holds(kind, second):
    block = (second // 5) % 4
    return block in (0, 1) if kind == 'video' else block in (0, 2)
TABLE = {'video': set(range(0, 10)), 'audio': set(range(0, 5)) | set(range(10, 15))}
assert all(holds(k, s) == (s % 20 in TABLE[k]) for k in TABLE for s in range(80)), 'the matrix rule is not MD3\'s table'
HELD = [index['header']] + [x for t in index['tracks'] for x in [t['init']] + [seg for s, seg in enumerate(t['segments']) if holds(t['kind'], s)]]
N_PIC = sum(1 for s in range(SECS) if holds('video', s)); N_SND = sum(1 for s in range(SECS) if holds('audio', s))
assert len(HELD) == 3 + N_PIC + N_SND
HOLD = W / 'holder'
if HOLD.exists(): shutil.rmtree(HOLD)
(HOLD / 'run').mkdir(parents=True)
MATRIX = HOLD / 'doodle-oop-matrix'; MATRIX.mkdir()
for n, l in enumerate(reversed(HELD)):
    shutil.copyfile(MEDIA / l['path'], MATRIX / f'{n + 1:04d}')
assert not any((MATRIX / l['path']).exists() for l in LINES) and not (MATRIX / 'index.json').exists()
SECRET = hashlib.sha256(b'check_lab_matrix: a throwaway holder key').hexdigest()
def start_sendme():
    p = subprocess.Popen([str(SENDME), 'send', str(MATRIX), '--relay', 'disabled', '--no-progress', '--ticket-type', 'addresses',
                          '--magic-ipv4-addr', '127.0.0.1:47113'], cwd=str(HOLD / 'run'), env={**os.environ, 'IROH_SECRET': SECRET},
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    end = time.time() + 120
    for line in p.stdout:
        m = re.search(r'sendme receive (\S+)', line)
        if m: return p, m.group(1)
        if time.time() > end: break
    raise SystemExit('sendme printed no ticket')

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

        def play(label, at=None, do=None, after=None):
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
            if after: after()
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
        check('0. #lab-pieces=iroh: the LAB tag, naming the gateway', wait_for(lambda: 'muxl-iroh-gateway.fly.dev first' in title(), 5), title())
        read = [l for l in gw_lines() if l.startswith('records  ')]
        check('...the gateway read Doodle-Oop\'s record and index.json: all 155 pieces labelled', read and f'{len(LINES)} pieces labelled, index.json' in read[-1], str(read[-1:]))

        WANT = [['other' if holds('video', s) else 'pds', 'other' if holds('audio', s) else 'pds'] for s in range(SECS)]
        WANT_PDS = sorted([f'{s}p' for s in range(SECS) if not holds('video', s)] + [f'{s}s' for s in range(SECS) if not holds('audio', s)])
        HELD_PIECES = N_PIC + N_SND + 2   # the one-second pieces and both inits (Clips asks no header)
        def word(l):
            parts = l.split()
            return parts[1] if len(parts) > 1 and not l.startswith(('records', 'holder', 'muxl-iroh-gateway')) else None
        def matrix_checks(label, lines, pds_segs, summary, held_word):
            words = [word(l) for l in lines if word(l)]
            held = [l for l in lines if word(l) == held_word and re.search(r' media/(video|audio)/(init\.mp4|segment_\d{4}\.m4s) ', l)]
            nh = [l for l in lines if word(l) == 'not-held']
            bad = [l for l in lines if word(l) in ('down', 'slow', 'error', 'mismatch', 'unknown', 'loading')]
            check(f'...the gateway: the {HELD_PIECES} held pieces "{held_word}", the {len(WANT_PDS)} others "not-held"', len(held) == HELD_PIECES and len(nh) == len(WANT_PDS), f'{len(held)} {held_word}, {len(nh)} not-held; words {sorted(set(words))}')
            check('...never "down", "slow" or "error": the holder never counted as gone (B7)', not bad, str(bad[:3]))
            nh_ms = [int(m.group(1)) for l in nh if (m := re.search(r' not-held (\d+) ms', l))]
            check('...each not-held answered quickly (under 200 ms here)', nh_ms and max(nh_ms) < 200, f'max {max(nh_ms or [0])} ms')
            check('...the not-held pieces are exactly the ones MD3 leaves to the PDS', sorted({re.search(r'media/(video|audio)/segment_(\d{4})', l).group(2).lstrip('0') or '0' for l in nh if 'segment_' in l}, key=int) == sorted({str(int(p[:-1])) for p in WANT_PDS}, key=int))
            check(f'...Raku asked the PDS for exactly MD3\'s {len(WANT_PDS)} pieces ({len(WANT_PDS) // 2} picture, {len(WANT_PDS) // 2} sound), nothing else', sorted(pds_segs) == WANT_PDS, f'extra {sorted(set(pds_segs) - set(WANT_PDS))[:5]}, missing {sorted(set(WANT_PDS) - set(pds_segs))[:5]}')
            check('...the console summary: the app and the PDS, none rejected, none unanswered',
                  re.search(r'\n  app\s+\d+ files', summary) and re.search(rf'\n  PDS\s+{len(WANT_PDS)} files', summary) and 'rejected' not in summary.replace('rejected from the app (CID check): 0', '') and 'not answered: 0' in summary, summary)
            check('...Clips\' source line shows', ev("!document.querySelector('.srcs').hidden"))
            halves = ev("[...document.querySelectorAll('.src')].map(c => [...c.children].map(i => i.className))") or []
            wrong = [s for s in range(SECS) if s >= len(halves) or halves[s] != WANT[s]]
            check('...every second\'s two halves exactly as MD3 says (picture left, sound right; violet iroh, grey PDS)', not wrong, f'{len(wrong)} wrong, first {[(s, halves[s] if s < len(halves) else None, WANT[s]) for s in wrong[:3]]}')
            counts = json.loads(ev("JSON.stringify(window.__videos.sources.counts)") or '[]')
            check(f'...Clips counts muxl-iroh-gateway.fly.dev {N_PIC + N_SND} and pyxorium.com\'s PDS {len(WANT_PDS)}', [(c['name'], c['count']) for c in counts] == [('muxl-iroh-gateway.fly.dev', N_PIC + N_SND), ("pyxorium.com's PDS", len(WANT_PDS))], str(counts))

        # 1. cold, with the picture of the line at about 0:20 (MD7)
        n_gw = len(gw_lines())
        def shot_line():
            wait_for(lambda: len([c for c in (ev("[...document.querySelectorAll('.src')].map(c => c.children.length)") or [])[:20] if c]) >= 20, 5)
            # The bar hides while the video plays: move the mouse over it first, as the owner would.
            page.mouse.move(640, 480); page.mouse.move(660, 500)
            wait_for(lambda: ev("!document.querySelector('.v').classList.contains('idle')"), 3); time.sleep(0.5)
            page.screenshot(path=str(OUT / 'matrix-line-0020.png'))
            f = inner()
            if f: f.query_selector('.bar').screenshot(path=str(OUT / 'matrix-line-0020-bar.png'))
            SHOT['bar shown'] = ev("!document.querySelector('.v').classList.contains('idle') && !document.querySelector('.srcs').hidden")
        def shot_credits():
            ev("document.querySelector('.bar .ctl[aria-expanded]').click()")
            wait_for(lambda: ev("!document.querySelector('.sheet').hidden"), 5)
            box = ' | '.join(l.strip() for l in (ev("document.querySelector('.sheet .sources').innerText") or '').split('\n') if l.strip())
            CREDITS['box'] = box
            page.screenshot(path=str(OUT / 'matrix-credits.png'))
        CREDITS = {}; SHOT = {}
        summary, pds_segs = play('1. cold', at=20.5, do=shot_line, after=shot_credits)
        matrix_checks('cold', gw_lines()[n_gw:], pds_segs, summary, 'fetched')
        check('...Credits\' Sources box: the gateway first with 80, then the PDS with 72', re.match(rf"Sources: where each second\u2019s pieces came from \| muxl-iroh-gateway\.fly\.dev, {N_PIC + N_SND} pieces \| pyxorium\.com's PDS, {len(WANT_PDS)} pieces \| The line above", CREDITS.get('box', '')), CREDITS.get('box'))
        check('...the two pictures for the blog post saved (MD7), the bar and its line showing in the first', (OUT / 'matrix-line-0020.png').exists() and (OUT / 'matrix-line-0020-bar.png').exists() and (OUT / 'matrix-credits.png').exists() and SHOT.get('bar shown'), str(SHOT))
        print(summary); (W / 'summary-matrix-cold.txt').write_text(summary + '\n')

        # 2. warm
        n_gw = len(gw_lines())
        summary, pds_segs = play('2. warm')
        matrix_checks('warm', gw_lines()[n_gw:], pds_segs, summary, 'copy')
        check('...nothing fetched from sendme', not [l for l in gw_lines()[n_gw:] if word(l) == 'fetched'])
        print(summary); (W / 'summary-matrix-warm.txt').write_text(summary + '\n')
        page.screenshot(path=str(OUT / 'matrix-warm.png'))

        # 3. =off
        page.goto(RAKU + '?loader=' + LOADER + '#lab-pieces=off')
        page.wait_for_selector('.addr')
        check('3. #lab-pieces=off: no tag, forgotten', not page.query_selector('.lab-pieces') and page.evaluate("localStorage.getItem('raku.lab.pieces')") is None)

        STANDINS = ('https://pds.fakepds.net/', 'https://plc.directory/', f'https://{APP_HOST}/')
        errors = [c for c in console if not (c[1].startswith('Failed to load resource') and str(c[2] if len(c) > 2 else '').startswith(STANDINS)) and "directive 'form-src'" not in c[1]]
        check('no errors on Raku\'s page (besides the gateway\'s not-held 404s)', not errors, str(errors[:3]))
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
