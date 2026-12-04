# The video renderer, "Videos", in Raku (claude/muxl-concert-plan.md), end to end: a video record's address opens in a
# tab, shown by the real video renderer tile (C:\thunderbird-cafe\renderer-tiles\video\tile\, test-pinned) through a
# replica of the tile loading server; Raku hands it the record, and fetches each media file it asks for ({ piece })
# from the record's account, only the files the record lists in its muxl section, each checked against its address
# (a file that changed is refused as "changed"); nothing but index.json and the inits before play; on play the
# seconds watched; Listen only; the record's links shown in Raku's link message (only the ones it lists); a probe
# renderer that asks for what it mayn't; a video post in Tile posts (the video's card picture, Play here running
# Videos in the post's slot); 8. a signed video (S2PA, claude/s2pa-video-plan.md): each piece's signature checked by Raku
# (s2pa.js with @noble/curves) against thunderbirdwine's real PLC history (the fixture), the marks and Credits in Clips,
# a record dated before the key was listed (pink-red), the history read once, the unsigned concert unmarked; Credits
# naming Raku as the page that checked (since Dec 3 2026, renderer-host 0.2.0's Clips and Raku's name); no errors.
# The media are the concert's real MUXL pieces (video-tracks' make-media.mjs) and, for 8, the signed video's.
#
# It sets everything up itself, as check_renderer.py: a copy of this Raku folder with test pins in RENDERERS, bundled
# with esbuild and the stand-in sign-in, then servers.mjs and loader-replica.mjs.
# Usage: python3 test/browser/check_video_renderer.py <work folder> <tiles-loading-server folder> <renderer-tiles folder> <video folder> [<signed video folder>]
#   (<signed video folder>: C:\thunderbird-cafe\video-tracks\videos\doodle-oop after make-media; without it, 8 is skipped)
#   (<video folder>: C:\thunderbird-cafe\video-tracks\videos\waxahatchee-fruits after npm run media; needs Playwright
#   with Chromium, esbuild, node_modules with @dasl/tile-loader and rooms-lab, and port 80 free for the loader replica)
import base64, hashlib, json, os, re, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
RENDERER_TILES = Path(sys.argv[3]).resolve()
MEDIA = Path(sys.argv[4]).resolve()
SIGNED_MEDIA = Path(sys.argv[5]).resolve() if len(sys.argv) > 5 else None
RAKU_SRC = Path(__file__).resolve().parents[2]
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
A = 'did:plc:6vxjigxrqizmbo56gojxico3'; A_HANDLE = 'thunderbird.cafe'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_HANDLE = 'pyxorium.com'
T = 'did:plc:joer5rzmwgec3dkr4srfmq45'; T_HANDLE = 'thunderbirdwine.bsky.social'
T_AUDIT = json.loads((Path(__file__).resolve().parents[1] / 'fixtures' / 's2pa' / 'thunderbirdwine-audit.json').read_text())
TILE = 'ing.dasl.masl'
VIDEO = 'cafe.thunderbird.video.track'
POST = 'cafe.thunderbird.tile.post'

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
blobs = {}
def blob(data, ctype):
    c = raw_cid(data); blobs[c] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': ctype, 'size': len(data)}
def res(data, ctype): return {'src': blob(data, ctype), 'content-type': ctype}
TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg'}

# ---- the video renderer, from renderer-tiles, under a test record pinned by a test CID ----
VR_RKEY = '3n3cvideostest'
VR_CID = 'bafyreivideosrenderertestpinaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
vdir = RENDERER_TILES / 'video' / 'tile'
vres = {('/' if f == 'index.html' else f'/{f}'): res((vdir / f).read_bytes(), TYPES[Path(f).suffix]) for f in ['index.html', 'video.css', 'video.js', 'view.js', 'cid.js', 'icon.png', 'banner.png']}
records = {(A, TILE, VR_RKEY): (VR_CID, {'$type': TILE, 'cid': 'bafyreimanifestvideos', 'tile': {'name': 'Clips', 'description': 'Plays a video.', 'resources': vres,
    'icons': [{'src': '/icon.png'}], 'screenshots': [{'src': '/banner.png'}], 'sizing': {'width': 960, 'height': 540}}, 'createdAt': '2026-11-28T12:00:00Z'})}

# ---- the concert, from the real media, in the shape video-tracks' publish-video.mjs writes ----
index = json.loads((MEDIA / 'media' / 'index.json').read_text())
meta = json.loads((MEDIA / 'video.json').read_text())['record']
rd = lambda rel: (MEDIA / rel).read_bytes()
concert = {'$type': VIDEO, **meta, 'durationMs': round(index['duration'] * 1000), 'width': 1280, 'height': 720, 'format': 'muxl',
    'muxl': {'index': blob(rd('media/index.json'), 'application/json'), 'header': blob(rd(index['header']['path']), 'video/mp4'),
             'flat': {'cid': index['flat']['cid'], 'size': index['flat']['bytes']},
             'tracks': [{'kind': t['kind'], 'codec': t['codec'], 'init': blob(rd(t['init']['path']), 'video/mp4'),
                         'segments': [blob(rd(s['path']), 'application/octet-stream') for s in t['segments']]} for t in index['tracks']]},
    'poster': blob(rd('poster.jpg'), 'image/jpeg'), 'imageBlob': blob(rd('card.jpg'), 'image/jpeg'), 'createdAt': '2026-11-28T20:00:00.000Z'}
records[(P, VIDEO, 'concert')] = ('bafyreiconcertrecordaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', concert)
VT = next(i for i, t in enumerate(concert['muxl']['tracks']) if t['kind'] == 'video')
AT = next(i for i, t in enumerate(concert['muxl']['tracks']) if t['kind'] == 'audio')
vsegs = [s['ref']['$link'] for s in concert['muxl']['tracks'][VT]['segments']]
asegs = [s['ref']['$link'] for s in concert['muxl']['tracks'][AT]['segments']]
# Step 5: the server hands back other bytes for one piece of the concert (second 61's picture), as if the file had
# changed; Raku must refuse it as "changed". (Second 61: not fetched earlier in the check, so not in Raku's kept files.)
state = {'corrupt': None}
CHANGED_SECOND = 60
# ---- 8. the signed video (S2PA): its record in thunderbirdwine, dated after the s2pa key was listed (Nov 30 14:20:24
#      UTC), and the same pieces in a record dated before it ----
if SIGNED_MEDIA:
    sindex = json.loads((SIGNED_MEDIA / 'media' / 'index.json').read_text())
    smeta = json.loads((SIGNED_MEDIA / 'video.json').read_text())['record']
    srd = lambda rel: (SIGNED_MEDIA / rel).read_bytes()
    signed = {'$type': VIDEO, **smeta, 'durationMs': round(sindex['duration'] * 1000), 'width': 1280, 'height': 720, 'format': 'muxl',
        'muxl': {'index': blob(srd('media/index.json'), 'application/json'), 'header': blob(srd(sindex['header']['path']), 'video/mp4'),
                 'flat': {'cid': sindex['flat']['cid'], 'size': sindex['flat']['bytes']},
                 'tracks': [{'kind': t['kind'], 'codec': t['codec'], 'init': blob(srd(t['init']['path']), 'video/mp4'),
                             'segments': [blob(srd(x['path']), 'application/octet-stream') for x in t['segments']]} for t in sindex['tracks']]},
        'poster': blob(srd('poster.jpg'), 'image/jpeg'), 'imageBlob': blob(srd('card.jpg'), 'image/jpeg'), 'createdAt': '2026-12-01T18:00:00.000Z'}
    records[(T, VIDEO, 'signed')] = ('bafyreisignedvideorecordaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', signed)
    records[(T, VIDEO, 'early')] = ('bafyreiearlyvideorecordaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', {**signed, 'createdAt': '2026-11-30T12:00:00.000Z'})
# ---- a probe renderer for a test kind: asks for a file its record doesn't list in muxl (the poster), a piece said
#      to come from another record, a link its record doesn't list, then one it does ----
PROBE = 'cafe.thunderbird.test.videoprobe'
PROBE_RKEY = '3n3cvprobetest'
PROBE_CID = 'bafyreivideoprobetestpinaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
PROBE_JS = '''const got = [];
const show = () => { document.getElementById('n').textContent = JSON.stringify(got); };
const dp = await import('/.well-known/web-tiles/data.js');
let rec = null;
dp.addDataHandler((p) => {
  if (p && typeof p.gotPiece === 'string') { got.push(p.error || 'bytes:' + (p.bytes ? p.bytes.byteLength : 0)); show(); next(); return; }
  if (!p || !p.value || rec) return;
  rec = p;
  next();
});
let i = 0;
function next() {
  const v = rec.value;
  const asks = [
    { piece: v.poster.ref.$link, from: rec.uri },                                 // a file the record lists, but not in muxl
    { piece: v.muxl.tracks[0].segments[0].ref.$link, from: v.other },             // a piece, said to come from another record
    { piece: v.muxl.tracks[0].segments[0].ref.$link, from: rec.uri },             // allowed
  ];
  if (i < asks.length) { dp.sendData(asks[i++]); return; }
  dp.sendData({ link: 'https://evil.example/', from: rec.uri });                  // not one of the record's links: ignored
  setTimeout(() => { dp.sendData({ link: v.links[0].url, from: rec.uri }); document.body.dataset.done = '1'; }, 1200);
}
dp.listen();
show();
'''.encode()
PROBE_HTML = b'''<!doctype html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'">
<body><h1>Video probe</h1><p id=n></p><script type=module src=./probe.js></script>'''
records[(A, TILE, PROBE_RKEY)] = (PROBE_CID, {'$type': TILE, 'cid': 'bafyreimanifestprobe', 'tile': {'name': 'Video probe', 'description': 'Asks for what it may and mayn\'t.',
    'resources': {'/': res(PROBE_HTML, 'text/html'), '/probe.js': res(PROBE_JS, 'text/javascript')}}, 'createdAt': '2026-11-28T12:00:00Z'})
records[(P, PROBE, 'p1')] = ('bafyreiprobevideo', {'$type': PROBE, 'name': 'Probe', 'muxl': concert['muxl'], 'poster': concert['poster'],
    'links': [{'label': 'Red Rocks Amphitheatre', 'url': 'https://www.redrocksonline.com/'}], 'other': f'at://{P}/{VIDEO}/elsewhere'})

# ---- a video post in Tile posts: tile = the video renderer, record = the concert (as a song post) ----
video_posts = [{'uri': f'at://{A}/{POST}/3n3cvideopost', 'cid': 'bafyreipost' + 'a' * 20, 'value': {'$type': POST,
    'tile': {'uri': f'at://{A}/{TILE}/{VR_RKEY}', 'cid': VR_CID}, 'record': {'uri': f'at://{P}/{VIDEO}/concert', 'cid': records[(P, VIDEO, 'concert')][0]},
    'text': 'Fruits of My Labor, at Red Rocks', 'alt': 'Waxahatchee – Fruits of My Labor (live at Red Rocks Amphitheatre, May 3, 2022)', 'createdAt': '2026-11-28T21:00:00.000Z'}}]
calls = []

# ---- a copy of Raku with the test pins, bundled ----
COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(RAKU_SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(RAKU_SRC / 'node_modules', COPY / 'node_modules')
cfg = (COPY / 'src' / 'config.js').read_text()
pin = (f"'{VIDEO}': Object.freeze({{ name: 'Clips', uri: 'at://{A}/{TILE}/{VR_RKEY}', cid: '{VR_CID}' }}),"
       f"\n  '{PROBE}': Object.freeze({{ name: 'Video probe', uri: 'at://{A}/{TILE}/{PROBE_RKEY}', cid: '{PROBE_CID}' }}),")
cfg2 = re.sub(r"'cafe\.thunderbird\.video\.track': (?:Object\.freeze\(\{[^}]*\}\)|CLIPS),", pin, cfg, count=1)   # CLIPS: renderer-host's pin (since Dec 1 2026)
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
            if q.get('cid') == state['corrupt']: bb = bb[:-1] + bytes([bb[-1] ^ 1])
            return r.fulfill(status=200, headers={**cors, 'content-type': 'application/octet-stream'}, body=bb)
        if u.path.endswith('listRecords'):
            if q.get('collection') == POST and q.get('repo') == A: return js({'records': video_posts})
            return js({'records': []})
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

try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1', '--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 860})
        for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**', 'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**', 'https://relay1.us-east.bsky.network/**']:
            ctx.route(host, route)
        popups = []
        ctx.on('page', lambda pg: popups.append(pg))
        page = ctx.new_page()
        console = []
        page.on('console', lambda m: console.append((m.type, m.text, (m.location or {}).get('url', ''))) if m.type == 'error' else None)
        page.on('pageerror', lambda e: console.append(('pageerror', str(e))))
        POKE['page'] = page
        page.goto(RAKU + '?loader=' + LOADER)
        page.wait_for_selector('.addr')

        def inner(cls='tile-frame'):
            for f in page.frames:
                if re.match(r'http://[a-z]{20}\.tiles\.lex\.localhost/$', f.url) and f.parent_frame and f.parent_frame.parent_frame == page.main_frame:
                    try:
                        el = f.parent_frame.frame_element()
                        if el.evaluate(f'e => e.classList.contains("{cls}")') and (cls != 'tile-frame' or el.evaluate('e => e.closest(".pane").classList.contains("front")')): return f
                    except Exception: pass
            return None
        def ev(js, cls='tile-frame'):
            f = inner(cls)
            return f.evaluate(js) if f else None

        # 1. the concert's address opens in a tab, played by Videos
        page.fill('.addr', f'at://{P_HANDLE}/{VIDEO}/concert'); page.press('.addr', 'Enter')
        check('1. a video\'s address opens in this tab, not the link message', wait_for(lambda: page.query_selector('.pane.front iframe.tile-frame'), 10) and not page.query_selector('.link-msg'))
        check('the video renderer runs under the loading server', wait_for(lambda: inner(), 15))
        check('Raku hands it the record: the title and the card\'s line', wait_for(lambda: (ev("document.querySelector('.titlebox')?.innerText") or '').replace('\n', ' | ') == 'Fruits of My Labor | Waxahatchee · Red Rocks Amphitheatre, Morrison, CO · May 3, 2022 · 1:20', 15),
              str(ev("document.querySelector('.titlebox')?.innerText")))
        check('...80 seconds on the bar', wait_for(lambda: ev("document.querySelectorAll('.cell').length") == 80, 15))
        check('...the poster, through Raku\'s picture request', wait_for(lambda: ev("document.querySelector('.poster').naturalWidth") == 960, 10))
        check('the tab is titled with the video\'s title', page.inner_text('.tab.on .tab-title') == 'Fruits of My Labor')
        check('no size question (a record played by a renderer: fetched a second at a time)', not page.query_selector('.pane.front .tile-status:not([hidden]) button:has-text("Open anyway")'))
        time.sleep(0.8)
        seg_before = [c for c in blob_calls() if c in vsegs or c in asegs]
        mx = concert['muxl']
        check('before play, Raku fetched index.json and both inits (and the poster), no seconds', not seg_before and all(c in blob_calls() for c in [mx['index']['ref']['$link'], *(t['init']['ref']['$link'] for t in mx['tracks']), concert['poster']['ref']['$link']]))
        page.screenshot(path=str(OUT / 'video-tab.png'))

        # 2. play
        ev("document.querySelector('.big').click()")
        check('2. ▶: it plays, the pieces fetched by Raku from the account\'s server', wait_for(lambda: (ev("document.getElementById('video').currentTime") or 0) > 2.5, 20))
        got = [c for c in blob_calls() if c in vsegs or c in asegs]
        check('...seconds 1 to 3, picture and sound, first', set(got[:6]) == {vsegs[0], vsegs[1], vsegs[2], asegs[0], asegs[1], asegs[2]}, str([(('v' if c in vsegs else 'a'), (vsegs + asegs).index(c) % 80) for c in got[:8]]))
        check('...each second lit once checked', wait_for(lambda: ev("[...document.querySelectorAll('.cell')].slice(0, 3).every(c => c.classList.contains('ok'))"), 5))
        time.sleep(0.6)
        check('...an unsigned video: no signature marks, nothing in Credits (Raku says each piece is "unsigned")', ev("document.querySelector('.sigs').hidden && document.querySelector('.sheet .signed').hidden && window.__videos.marks === null"))
        check('...every piece from the account\'s server: no source line, no Sources box (Round B, MX13)', ev("document.querySelector('.srcs').hidden && document.querySelector('.sheet .sources').hidden && window.__videos.sources === null"))
        page.screenshot(path=str(OUT / 'video-tab-playing.png'))
        # 3. Listen only
        n0 = len(blob_calls())
        ev("document.querySelectorAll('.bar .ctl')[1].click()")
        check('3. Listen only: playing on', wait_for(lambda: ev("document.getElementById('v').classList.contains('listen') && !document.getElementById('video').paused"), 10))
        # The longer lead (five ahead once playing) means the next few seconds' sound is already in Raku's kept files,
        # answered without a fetch: wait for the first sound piece past them.
        wait_for(lambda: any(c in asegs for c in blob_calls()[n0:]), 10)
        after = blob_calls()[n0:]
        check('...Raku fetches only sound pieces (and the sound\'s init)', after and not any(c in vsegs for c in after) and any(c in asegs for c in after), str(after[:6]))
        ev("document.querySelectorAll('.bar .ctl')[1].click()")
        ev("document.getElementById('video').pause()")
        # 4. a link: Raku's link message, Open or Cancel
        ev("document.querySelectorAll('.bar .ctl')[3].click()")
        ev("document.querySelectorAll('.sheet .links button')[1].click()")
        msg = wait_for(lambda: page.query_selector('.link-msg'), 5)
        check('4. a link from the credits: Raku\'s link message, with the site and who asks', msg and 'redrocksonline.com' in msg.inner_text() and 'Fruits of My Labor' in msg.inner_text(), msg.inner_text() if msg else '')
        page.screenshot(path=str(OUT / 'video-link-message.png'))
        n_pop = len(popups)
        cancel = page.query_selector('.link-msg button:has-text("Cancel")')
        if cancel: cancel.click()
        check('...Cancel: nothing opened', wait_for(lambda: not page.query_selector('.link-msg'), 3) and len(popups) == n_pop)

        # 5. a piece whose bytes on the server aren't the ones the record names: refused by Raku as "changed"
        state['corrupt'] = vsegs[CHANGED_SECOND]
        ev(f"(() => {{ const v = document.getElementById('video'); v.currentTime = {CHANGED_SECOND}.3; v.play().catch(() => {{}}); }})()")
        check(f'5. a piece whose bytes on the server changed (second {CHANGED_SECOND + 1}): Raku refuses it ("changed"), the tile says so',
              wait_for(lambda: "doesn't match the video's record" in (ev("document.querySelector('.note').textContent") or ''), 15), str(ev("document.querySelector('.note').textContent")))
        check('...the seconds after it still play (asked for, checked and lit)', wait_for(lambda: ev(f"document.querySelectorAll('.cell')[{CHANGED_SECOND + 1}].classList.contains('ok')"), 10))
        check('...the changed one isn\'t lit', not ev(f"document.querySelectorAll('.cell')[{CHANGED_SECOND}].classList.contains('ok')"))
        state['corrupt'] = None
        ev("document.getElementById('video').pause()")

        # 6. the probe: what a renderer mayn't have
        page.fill('.addr', f'at://{P_HANDLE}/{PROBE}/p1'); page.press('.addr', 'Enter')
        check('6. a file the record lists outside muxl, a piece "from" another record: not-allowed; a listed piece: its bytes',
              wait_for(lambda: ev("document.getElementById('n').textContent") == json.dumps(['not-allowed', 'not-allowed', f"bytes:{concert['muxl']['tracks'][0]['segments'][0]['size']}"]).replace(' ', ''), 15),
              str(ev("document.getElementById('n').textContent")))
        time.sleep(0.9)
        check('...a link the record doesn\'t list: no link message', not page.query_selector('.link-msg'))
        check('...one it lists: shown in the link message', wait_for(lambda: page.query_selector('.link-msg') and 'redrocksonline.com' in page.inner_text('.link-msg'), 5))
        c2 = page.query_selector('.link-msg button:has-text("Cancel")')
        if c2: c2.click()

        # 7. a video post in Tile posts
        page.goto(RAKU + '?loader=' + LOADER + '#t=raku%3Adiscover%2Fposts&a=0')
        card = lambda: page.query_selector('.tp-video-card')
        check('7. a video post: the video\'s card in Tile posts', wait_for(lambda: card() and card().query_selector('.card-title').inner_text() == 'Fruits of My Labor', 15))
        check('...its line: band, where, when, length', card().query_selector('.card-desc').inner_text() == 'Waxahatchee · Red Rocks Amphitheatre, Morrison, CO · May 3, 2022 · 1:20', card().query_selector('.card-desc').inner_text())
        check('...shared by the video\'s account', wait_for(lambda: card().query_selector('.card-by').inner_text() == 'Shared by @pyxorium.com', 5), card().query_selector('.card-by').inner_text())
        check('...the card picture (the frame at 1:04) in the slot, its alt the post\'s', wait_for(lambda: card().eval_on_selector('.tp-slot img', 'i => i.complete && i.naturalWidth === 960 && i.alt.startsWith("Waxahatchee – Fruits")'), 10))
        check('...the corner button says "video"', card().query_selector('.card-corner button').get_attribute('aria-label') == 'Open this video in a new tab')
        check('...Play here, with no size question', card().query_selector('.tp-play') is not None)
        page.screenshot(path=str(OUT / 'video-post.png'))
        n1 = len(blob_calls())
        card().query_selector('.tp-play').click()
        check('Play here: Videos in the slot, handed the concert', wait_for(lambda: (ev("document.querySelector('.titlebox b')?.textContent", 'tp-frame') or '') == 'Fruits of My Labor', 20))
        check('...the small layout (the slot is short)', ev("document.getElementById('v').classList.contains('is-small')", 'tp-frame'))
        check('...nothing but index.json and the inits fetched before ▶ (Raku\'s kept files may answer them)', not any(c in vsegs or c in asegs for c in blob_calls()[n1:]))
        ev("document.querySelector('.big').click()", 'tp-frame')
        check('▶ in the post: it plays', wait_for(lambda: (ev("document.getElementById('video').currentTime", 'tp-frame') or 0) > 1.5, 15))
        page.screenshot(path=str(OUT / 'video-post-playing.png'))
        card().query_selector('.tp-stop').click()
        check('Stop: the card picture and Play here again', wait_for(lambda: card().query_selector('.tp-play') and not inner('tp-frame'), 10))

        # 8. a signed video (S2PA): Raku checks each piece's signature and the key's listing in the PLC history
        if SIGNED_MEDIA:
            sv = [x['ref']['$link'] for x in signed['muxl']['tracks'][0]['segments']]
            page.goto(RAKU + '?loader=' + LOADER)
            page.wait_for_selector('.addr')
            page.fill('.addr', f'at://{T_HANDLE}/{VIDEO}/signed'); page.press('.addr', 'Enter')
            check('8. a signed video opens, played by Clips', wait_for(lambda: (ev("document.querySelector('.titlebox b')?.textContent") or '') == smeta['title'], 20))
            check('...76 seconds on the bar', wait_for(lambda: ev("document.querySelectorAll('.cell').length") == 76, 10))
            ev("document.querySelector('.big').click()")
            check('...▶: the first seconds marked signed (blue), by Raku\'s check of each piece', wait_for(lambda: ev("[...document.querySelectorAll('.sig')].slice(0, 3).every(c => c.classList.contains('yes'))"), 20),
                  str(ev("[...document.querySelectorAll('.sig')].slice(0, 6).map(c => c.className)")))
            check('...Clips was told who: thunderbirdwine.bsky.social, its key #s2pa', ev("JSON.stringify(window.__videos.signer)") == json.dumps({'cid': ev("window.__videos.signer.cid"), 'ok': True, 'by': T, 'handle': T_HANDLE, 'key': 's2pa'}, separators=(',', ':')), str(ev("JSON.stringify(window.__videos.signer)")))
            ev("document.querySelectorAll('.bar .ctl')[3].click()")
            box = ev("document.querySelector('.sheet .signed').innerText.replace(/\\s+/g, ' ')") or ''
            check('...Credits: "✓ Signed by thunderbirdwine.bsky.social: … seconds checked", the key listed as #s2pa', box.startswith('✓ Signed by thunderbirdwine.bsky.social: ') and 'of 76 seconds checked' in box and '(as #s2pa)' in box, box)
            check('...and names Raku as the page that checked: "checked by Raku as it arrives" (renderer-host 0.2.0: Raku sends host: { name })', 'checked by Raku as it arrives' in box, box)
            check('...a signed video from one place: no source line, no Sources box (Round B)', ev("document.querySelector('.srcs').hidden && document.querySelector('.sheet .sources').hidden"))
            page.screenshot(path=str(OUT / 'signed-credits.png'))
            ev("document.querySelectorAll('.bar .ctl')[3].click()")
            audits = [c for c in calls if 'plc.directory' in c and c.endswith('/log/audit')]
            check('...Raku read thunderbirdwine\'s PLC history once (kept for the other pieces)', len(audits) == 1, str(audits))
            wait_for(lambda: (ev("document.getElementById('video').currentTime") or 0) > 3, 15)
            page.screenshot(path=str(OUT / 'signed-playing.png'))
            ev("document.getElementById('video').pause()")
            page.fill('.addr', f'at://{T_HANDLE}/{VIDEO}/early'); page.press('.addr', 'Enter')
            check('...the same pieces in a record dated before the key was listed', wait_for(lambda: (ev("document.querySelector('.titlebox b')?.textContent") or '') == smeta['title'] and ev("document.querySelectorAll('.cell').length") == 76, 20))
            ev("document.querySelector('.big').click()")
            check('...marked not signed (pink-red): "not-listed"', wait_for(lambda: ev("[...document.querySelectorAll('.sig')].slice(0, 3).every(c => c.classList.contains('no'))"), 20),
                  str(ev("[...document.querySelectorAll('.sig')].slice(0, 6).map(c => c.className)")))
            check('...and it still plays (S9)', wait_for(lambda: (ev("document.getElementById('video').currentTime") or 0) > 2, 15))
            ev("document.querySelectorAll('.bar .ctl')[3].click()")
            box2 = ev("document.querySelector('.sheet .signed').innerText.replace(/\\s+/g, ' ')") or ''
            check('...Credits: "Signatures that don\'t check"', box2.startswith('Signatures that don’t check: none of 76 seconds checked'), box2)
            page.screenshot(path=str(OUT / 'signed-early.png'))
        else:
            print('(8. skipped: no signed video folder given)')

        STANDINS = ('https://pds.fakepds.net/', 'https://plc.directory/')
        errors = [c for c in console if not (c[1].startswith('Failed to load resource') and str(c[2] if len(c) > 2 else '').startswith(STANDINS)) and "directive 'form-src'" not in c[1]]
        check('no errors on Raku\'s page (besides the stand-in servers\' "no such record")', not errors, str(errors[:3]))
        b.close()
finally:
    servers.terminate(); replica.terminate()

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed} passed, {len(results) - passed} failed')
sys.exit(0 if passed == len(results) else 1)
