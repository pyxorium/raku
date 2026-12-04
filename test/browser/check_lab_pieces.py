# The lab setting for mixed sources (src/lab.js; renderer-host 0.3.0's other source; claude/muxl-mixed-sources-notes.md,
# Round A, MX6 to MX10), end to end: Raku with #lab-pieces=on plays the signed "Doodle-Oop" through the real Clips
# (C:\thunderbird-cafe\renderer-tiles\video\tile\, test-pinned) under a replica of the tile loading server, asking a
# stand-in of muxl-pieces-lab (its own server.mjs, over HTTPS as muxl-pieces-lab.fly.dev) first for each piece and the
# stand-in PDS as fallback, with Round A's test layout in one play-through:
#   seconds 20 to 29 missing on the app (PDS at once), second 40's picture broken (rejected, the PDS's copy), second
#   50's sound 5 s late (PDS asked at 1.5 s), everything else from the app.
# Checked: the LAB tag and the console line; every second lit green and marked signed (blue); the console's line per
# piece and the summary; rakuLab.summary(); the PDS asked only for those 22 pieces; no skips. Then #lab-pieces=off:
# no tag, nothing asked of the app, every piece from the PDS, as before.
# Round B (renderer-host 0.4.0's source field, Clips' source line; claude/muxl-mixed-sources-notes.md, MX13 to MX16):
# the line above the seconds shows once sources mix, violet with both halves grey at 20 to 29, a grey left half (the
# picture) at 40 and a grey right half (the sound) at 50; Credits' Sources box names muxl-pieces-lab.fly.dev with 130
# pieces and pyxorium.com's PDS with 22, matching the console summary; the line at a phone's width; with the lab off,
# no line and no box.
#
# Usage: python3 test/browser/check_lab_pieces.py <work folder> <tiles-loading-server folder> <renderer-tiles folder> <doodle-oop video folder> <muxl-pieces-lab folder>
#   (<doodle-oop video folder>: C:\thunderbird-cafe\video-tracks\videos\doodle-oop after make-media; needs Playwright
#   with Chromium, esbuild, openssl, node_modules with @dasl/tile-loader and rooms-lab, and port 80 free)
#   About 2 minutes: the video plays through once at its own speed with the lab on, then a few seconds with it off.
import base64, hashlib, json, os, re, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
RENDERER_TILES = Path(sys.argv[3]).resolve()
MEDIA = Path(sys.argv[4]).resolve()
LAB_APP = Path(sys.argv[5]).resolve()
RAKU_SRC = Path(__file__).resolve().parents[2]
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
APP_HOST = 'muxl-pieces-lab.fly.dev'; APP_PORT = 8443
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

# ---- the stand-in app: muxl-pieces-lab's own server.mjs, the test layout, over HTTPS ----
pieces = W / 'pieces'
if pieces.exists(): shutil.rmtree(pieces)
pieces.mkdir()
missing = set(vsegs[20:30] + asegs[20:30])
listed = [mx['index'], mx['header']] + [t['init'] for t in mx['tracks']] + [s for t in mx['tracks'] for s in t['segments']]
for b_ in listed:
    c = b_['ref']['$link']
    if c not in missing: (pieces / c).write_bytes(blobs[c])
layout = {'title': 'Doodle-Oop', 'missing': sorted(missing), 'broken': [vsegs[40]], 'slow': {asegs[50]: 5000}}
(W / 'layout.json').write_text(json.dumps(layout))
subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', f'/CN={APP_HOST}',
                '-addext', f'subjectAltName=DNS:{APP_HOST}', '-keyout', str(W / 'key.pem'), '-out', str(W / 'cert.pem')], check=True, capture_output=True)
(W / 'lab-https.mjs').write_text(f'''import https from 'node:https';
import {{ readFileSync, appendFileSync }} from 'node:fs';
import {{ createPiecesServer }} from {json.dumps((LAB_APP / 'server.mjs').as_uri())};
const http = await createPiecesServer({{ dir: {json.dumps(str(pieces))}, layout: JSON.parse(readFileSync({json.dumps(str(W / 'layout.json'))}, 'utf8')),
  log: (l) => appendFileSync({json.dumps(str(W / 'app.log'))}, l + '\\n') }});
const server = https.createServer({{ key: readFileSync({json.dumps(str(W / 'key.pem'))}), cert: readFileSync({json.dumps(str(W / 'cert.pem'))}) }}, http.listeners('request')[0]);
server.listen({APP_PORT}, '127.0.0.1', () => console.log('lab app up'));
''')
(W / 'app.log').write_text('')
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
app = subprocess.Popen(['node', str(W / 'lab-https.mjs')], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
time.sleep(1.5)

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
def app_lines(): return [l for l in (W / 'app.log').read_text().splitlines() if l.strip()]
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

        # 1. the lab turned on with the address-bar flag
        page.goto(RAKU + '?loader=' + LOADER + '#lab-pieces=on')
        page.wait_for_selector('.addr')
        check('1. #lab-pieces=on: the LAB tag beside Raku\'s name', wait_for(lambda: page.query_selector('.brand .lab-pieces') and page.inner_text('.brand .lab-pieces').strip() == 'LAB', 5))
        check('...its tooltip says where pieces come from and how to turn it off', 'muxl-pieces-lab.fly.dev first' in (page.get_attribute('.brand .lab-pieces', 'title') or '') and '#lab-pieces=off' in (page.get_attribute('.brand .lab-pieces', 'title') or ''))
        check('...the flag is taken out of the address', '#lab-pieces' not in page.url, page.url)
        check('...the console says the lab is on', any(l.startswith('Raku lab: pieces from muxl-pieces-lab.fly.dev first') for l in logs), str(logs[:3]))
        check('...remembered on this device (storage)', page.evaluate("localStorage.getItem('raku.lab.pieces')") == 'on')
        page.screenshot(path=str(OUT / 'lab-on-titlebar.png'), clip={'x': 0, 'y': 0, 'width': 640, 'height': 60})
        page.set_viewport_size({'width': 390, 'height': 800})
        check('...on a phone-width screen, beside the small name by the address', wait_for(lambda: page.is_visible('.brand-small .lab-pieces') and page.inner_text('.brand-small .lab-pieces').strip() == 'LAB', 5))
        page.screenshot(path=str(OUT / 'lab-on-phone.png'), clip={'x': 0, 'y': 0, 'width': 390, 'height': 70})
        page.set_viewport_size({'width': 1280, 'height': 860})

        # 2. Doodle-Oop, played through
        page.fill('.addr', f'at://{P_HANDLE}/{VIDEO}/doodle'); page.press('.addr', 'Enter')
        check('2. Doodle-Oop opens, played by Clips', wait_for(lambda: (ev("document.querySelector('.titlebox b')?.textContent") or '') == meta['title'], 25))
        check(f'...{SECS} seconds on the bar', wait_for(lambda: ev("document.querySelectorAll('.cell').length") == SECS, 10))
        time.sleep(0.8)
        before = app_lines()
        check('...before play, the index and both inits came from the app', len(before) >= 3 and all(' served ' in l for l in before), str(before))
        n_pds0 = len(blob_calls())
        ev("document.querySelector('.big').click()")
        check('...▶: it plays', wait_for(lambda: (ev("document.getElementById('video').currentTime") or 0) > 2, 20))
        t0 = time.time()
        ended = wait_for(lambda: ev("document.getElementById('video').ended") or (ev("document.getElementById('video').currentTime") or 0) >= index['duration'] - 0.3, SECS + 40, 0.5)
        check(f'...it plays to the end in about its own length ({round(time.time() - t0)} s for {SECS} s)', ended and time.time() - t0 < SECS + 15)
        page.screenshot(path=str(OUT / 'lab-played.png'))
        cells = ev("[...document.querySelectorAll('.cell')].map(c => c.className)") or []
        check('...every second lit green (each piece passed its CID check), none skipped', len(cells) == SECS and all('ok' in c for c in cells), str([i for i, c in enumerate(cells) if 'ok' not in c][:10]))
        sigs = ev("[...document.querySelectorAll('.sig')].map(c => c.className)") or []
        check('...every second marked signed (blue), the mixed pieces included', len(sigs) == SECS and all('yes' in c for c in sigs), str([i for i, c in enumerate(sigs) if 'yes' not in c][:10]))

        # 3. where each piece came from
        pds_segs = [place(c) for c in blob_calls()[n_pds0:] if c in vsegs or c in asegs]
        want = {f'{i}{k}' for i in range(20, 30) for k in 'ps'} | {'40p', '50s'}
        check('3. the PDS was asked for exactly seconds 20 to 29 (both tracks), 40\'s picture and 50\'s sound', set(pds_segs) == want and len(pds_segs) == len(want), str(sorted(set(pds_segs) ^ want)))
        al = app_lines()
        check('...the app: 20 asked-for pieces missing, second 40\'s picture sent broken, second 50\'s sound held back', sum(' missing ' in l for l in al) == 20 and sum(' broken ' in l for l in al) == 1 and any('slow' in l for l in al), str([l for l in al if 'served' not in l][:6]))
        lines = [l for l in logs if l.startswith('[pieces]')]
        row = lambda what: next((l for l in lines if re.match(r'\[pieces\] ' + re.escape(what) + r'\s', l)), '')
        check('...the console: a line per piece', len([l for l in lines if re.match(r'\[pieces\] \d+s (picture|sound)', l)]) >= 2 * SECS, str(len(lines)))
        check('...second 19 from the app', re.search(r'\sapp\s+\d+ ms  passed$', row('19s picture')) is not None, row('19s picture'))
        check('...second 20 from the PDS: "missing on the app: PDS asked at … ms"', 'PDS' in row('20s picture') and 'missing on the app: PDS asked at' in row('20s picture'), row('20s picture'))
        check('...second 40\'s picture: "the app\'s copy rejected (wrong CID)", the PDS\'s used', "the app's copy rejected (wrong CID): PDS asked at" in row('40s picture') and ' PDS ' in row('40s picture'), row('40s picture'))
        m50 = re.search(r'app slow: PDS asked at (\d+) ms', row('50s sound'))
        check('...second 50\'s sound: "app slow: PDS asked at about 1500 ms", the PDS\'s copy used', m50 and 1450 <= int(m50.group(1)) < 2500 and ' PDS ' in row('50s sound'), row('50s sound'))
        summary = next((l for l in logs if l.startswith('[pieces] Summary for')), '')
        check('...the summary at the end', summary.startswith(f'[pieces] Summary for "{meta["title"]}"') and f'{2 * SECS} of {2 * SECS} one-second pieces' in summary, summary.split('\n')[0])
        check('...counts: 22 from the PDS, 1 rejected (40s picture), 1 slow (50s sound, PDS won), 20 missing, none unanswered',
              re.search(r'\n  PDS\s+22 files', summary) and 'rejected from the app (CID check): 1 (40s picture)' in summary
              and re.search(r'app slow, PDS asked too: 1 \(50s sound, PDS asked at \d+ ms, PDS won\)', summary)
              and 'missing on the app: 20 (20s to 29s picture, 20s to 29s sound)' in summary and 'not answered: 0' in summary, summary)
        check('...rakuLab.summary() gives the same text for copying', page.evaluate('rakuLab.summary()') == summary, page.evaluate('rakuLab.summary()')[:80])
        (W / 'summary.txt').write_text(summary + '\n')
        print(summary)

        # 3b. Round B: Clips' source line and Credits' Sources box
        check('3b. the source line shows (pieces came from two places)', ev("!document.querySelector('.srcs').hidden"))
        halves = ev("[...document.querySelectorAll('.src')].map(c => [...c.children].map(i => i.className))") or []
        want_h = [['pds', 'pds'] if 20 <= g <= 29 else ['pds', 'other'] if g == 40 else ['other', 'pds'] if g == 50 else ['other', 'other'] for g in range(SECS)]
        check(f'...{SECS} marks: violet throughout, both halves grey at 20 to 29, the left (picture) grey at 40, the right (sound) grey at 50', halves == want_h,
              str([(g, halves[g] if g < len(halves) else None) for g in range(SECS) if g >= len(halves) or halves[g] != want_h[g]][:6]))
        check('...second 19 violet, 20 grey (as the console says)', halves[19:21] == [['other', 'other'], ['pds', 'pds']], str(halves[19:21]))
        colours = ev("(() => { const c = document.querySelectorAll('.src'); const bg = (e) => getComputedStyle(e).backgroundColor; return [bg(c[40].children[0]), bg(c[40].children[1])]; })()") or []
        check('...the colours: grey for the PDS (rgba(241, 236, 227, 0.45)), violet for the app (#b083f0)', colours == ['rgba(241, 236, 227, 0.45)', 'rgb(176, 131, 240)'], str(colours))
        srcinfo = ev("JSON.stringify(window.__videos.sources.counts)") or ''
        check('...Clips counted 130 pieces from muxl-pieces-lab.fly.dev and 22 from pyxorium.com\'s PDS (the summary\'s 152)',
              json.loads(srcinfo or '[]') == [{'name': 'muxl-pieces-lab.fly.dev', 'kind': 'other', 'count': 130}, {'name': "pyxorium.com's PDS", 'kind': 'pds', 'count': 22}], srcinfo)
        page.screenshot(path=str(OUT / 'sources-bar.png'))
        ev("document.querySelector('.bar .ctl[aria-expanded]').click()")
        wait_for(lambda: ev("!document.querySelector('.sheet').hidden"), 5)
        box = ' | '.join(l.strip() for l in (ev("document.querySelector('.sheet .sources').innerText") or '').split('\n') if l.strip())
        check('...Credits: "Sources: where each second\'s pieces came from", the two rows and the line under them',
              box == "Sources: where each second\u2019s pieces came from | muxl-pieces-lab.fly.dev, 130 pieces | pyxorium.com's PDS, 22 pieces | The line above each second shows it: picture on the left, sound on the right. Raku checked every piece against its address as it arrived, whichever place sent it.", box)
        check('...under the signature box', ev("(() => { const s = document.querySelector('.sheet .signed'), b = document.querySelector('.sheet .sources'); return !s.hidden && s.nextElementSibling === b; })()"))
        page.screenshot(path=str(OUT / 'sources-credits.png'))
        ev("document.querySelector('.sheet .head .ctl').click()")
        page.set_viewport_size({'width': 390, 'height': 800})
        time.sleep(1)
        check('...at a phone\'s width: the line still there, its marks still split', ev("!document.querySelector('.srcs').hidden && document.querySelectorAll('.src').length === %d && document.querySelector('.src').getBoundingClientRect().width > 2" % SECS),
              str(ev("document.querySelector('.src')?.getBoundingClientRect().width")))
        page.screenshot(path=str(OUT / 'sources-phone.png'))
        page.set_viewport_size({'width': 1280, 'height': 860})

        # 4. the lab turned off
        n_app = len(app_lines())
        page.goto(RAKU + '?loader=' + LOADER + '#lab-pieces=off')
        page.wait_for_selector('.addr')
        check('4. #lab-pieces=off: no LAB tag, forgotten, the address cleared', not page.query_selector('.lab-pieces') and page.evaluate("localStorage.getItem('raku.lab.pieces')") is None and '#lab-pieces' not in page.url)
        check('...the console says it\'s off', any(l.startswith('Raku lab: off.') for l in logs))
        check('...no rakuLab', page.evaluate('typeof rakuLab') == 'undefined')
        n_pds1 = len(blob_calls())
        page.fill('.addr', f'at://{P_HANDLE}/{VIDEO}/doodle'); page.press('.addr', 'Enter')
        wait_for(lambda: (ev("document.querySelector('.titlebox b')?.textContent") or '') == meta['title'], 25)
        ev("document.querySelector('.big').click()")
        check('...Doodle-Oop plays as before', wait_for(lambda: (ev("document.getElementById('video').currentTime") or 0) > 4, 20))
        check('...its first seconds green and blue', wait_for(lambda: ev("[...document.querySelectorAll('.cell')].slice(0, 3).every(c => c.classList.contains('ok')) && [...document.querySelectorAll('.sig')].slice(0, 3).every(c => c.classList.contains('yes'))"), 10))
        check('...one source: no source line, no Sources box (Round B)', ev("document.querySelector('.srcs').hidden && document.querySelector('.sheet .sources').hidden && window.__videos.sources === null"))
        check('...nothing asked of the app', len(app_lines()) == n_app, str(app_lines()[n_app:][:3]))
        check('...every piece from the PDS (the index, the inits, the seconds)', len([c for c in blob_calls()[n_pds1:] if c in vsegs or c in asegs]) >= 6)
        off_at = next((i for i, l in enumerate(logs) if l.startswith('Raku lab: off.')), len(logs))
        check('...no [pieces] lines with the lab off', not [l for l in logs[off_at:] if l.startswith('[pieces]')])
        ev("document.getElementById('video').pause()")

        STANDINS = ('https://pds.fakepds.net/', 'https://plc.directory/', f'https://{APP_HOST}/')
        errors = [c for c in console if not (c[1].startswith('Failed to load resource') and str(c[2] if len(c) > 2 else '').startswith(STANDINS)) and "directive 'form-src'" not in c[1]]
        check('no errors on Raku\'s page (besides the app\'s 404s for the missing pieces and the stand-ins)', not errors, str(errors[:3]))
        notfound = [c for c in console if str(c[2] if len(c) > 2 else '').startswith(f'https://{APP_HOST}/')]
        print(f'(the browser itself logs each 404 from the app as a red "Failed to load resource" line: {len(notfound)} here)')
        b.close()
finally:
    servers.terminate(); replica.terminate(); app.terminate()

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed} passed, {len(results) - passed} failed')
sys.exit(0 if passed == len(results) else 1)
