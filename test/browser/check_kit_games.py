# The Game Host Kit in Raku (claude/raku-kit-round-notes.md, RK1 to RK9), in a browser, through a replica of the tile
# loading server: the kit's demo tile (its examples/tile/: the example game with game-client.js beside it, unchanged)
# and the real Cosmic Junkyard page, with stand-ins for rpg.actor (its Compendium: a character with stats) and an account
# server. Checked: every hello is answered with what Raku offers (host), then who's playing (player), the character (now
# with did, from and the whole entry) and, for Cosmic Junkyard at its own address, can-save; the demo hides Save and says
# this page doesn't save its scores (RK9); who's playing follows the switch and a change of account, and is told only on
# a change; the demo's "My profile" opens Raku's link message with the posts' "Open in" choices (RK4), opened only by a
# click; an open-profile without a proper DID does nothing; saying hello again keeps a load's allowances (at most 6
# characters), and only reloading the tile starts afresh (RK3); a record too big or too deep is refused as invalid
# before anyone is asked (RK3); Cosmic Junkyard, unchanged, still gets its character and can-save.
#
# Usage: python3 test/browser/check_kit_games.py <work folder> <tiles-loading-server folder> <cosmic-junkyard tile folder>
#          <game-host-kit folder>
#   (needs Playwright with Chromium, esbuild (NODE_PATH or /opt/npm-tools), node_modules with @dasl/tile-loader and
#   rooms-lab, and port 80 free for the loader replica)
import base64, hashlib, io, json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
from PIL import Image

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
LOADING_SERVER = Path(sys.argv[2]).resolve()
CJ = Path(sys.argv[3]).resolve()
KIT = Path(sys.argv[4]).resolve()
RAKU_SRC = Path(__file__).resolve().parents[2]
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
RPG = 'https://rpg.actor'
T = 'did:plc:6vxjigxrqizmbo56gojxico3'; T_H = 'thunderbird.cafe'        # in the Compendium (with stats)
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_H = 'pyxorium.com'            # not in it: its own record
K = 'did:plc:ro563p5faldqu44apudq44k4'; K_H = 'colorado.atprotocol.space'   # the kit's account: the demo
COMP = 'did:plc:kwgllf365cwmxbnxitx4pjdj'; COMP_RKEY = '3n2gvvgkkok2i'
TILE = 'ing.dasl.masl'
CJ_RKEY = '3mwvoqidyqd24'
DEMO_RKEY = '3n2xkitdemotest'
FULL = 'repo?collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.sevenup.match&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.cosmicjunkyard.run&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.contagion.game&collection=cafe.thunderbird.shipcaptaincrew.game rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=*'

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
blobs = {}
def blob(did, data, ctype='application/octet-stream'):
    c = raw_cid(data); blobs[(did, c)] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': ctype, 'size': len(data)}
def res(did, data, ctype): return {'src': blob(did, data, ctype), 'content-type': ctype}
def sheet(colour):
    im = Image.new('RGBA', (144, 192), (0, 0, 0, 0))
    for r in range(4):
        for c in range(3):
            for y in range(8, 44):
                for x in range(12, 36): im.putpixel((c * 48 + x, r * 48 + y), colour)
    b = io.BytesIO(); im.save(b, 'PNG'); return b.getvalue()

# ---- the tiles: the kit's demo (its files exactly as in examples/tile/), the real Cosmic Junkyard ----
demo_dir = KIT / 'examples' / 'tile'
demo_res = {'/': res(K, (demo_dir / 'index.html').read_bytes(), 'text/html'),
            '/game-client.js': res(K, (demo_dir / 'game-client.js').read_bytes(), 'text/javascript'),
            '/icon.png': res(K, (demo_dir / 'icon.png').read_bytes(), 'image/png')}
demo_manifest = json.loads((demo_dir / 'manifest.json').read_text())
cj_res = {'/': res(T, (CJ / 'index.html').read_bytes(), 'text/html'), '/sprite.png': res(T, (CJ / 'sprite.png').read_bytes(), 'image/png')}
RED = sheet((220, 40, 40, 255)); BLUE = sheet((40, 80, 220, 255))
red_cid = raw_cid(RED)
ENTRY = {'did': T, 'handle': T_H, 'stale': False, 'stats': {'hp': 12, 'str': 7}, 'class': 'Wanderer',
         'sprite': {'cid': red_cid, 'geometry': {'columns': 3, 'rows': 4, 'frames': 12, 'frameWidth': 48, 'frameHeight': 48, 'width': 144, 'height': 192},
                    'asset': {'cid': red_cid, 'path': 'sprites/red.png', 'contentType': 'image/png', 'bytes': len(RED), 'width': 144, 'height': 192}}}
CATALOG = json.dumps({'schema': 'rpg.actor.sprite-compendium/4', 'version': 'test', 'records': [ENTRY]}).encode()
comp_res = {'/catalog.json': res(COMP, CATALOG, 'application/json'), '/sprites/red.png': res(COMP, RED, 'image/png'), '/': res(COMP, b'<!doctype html>compendium', 'text/html')}
OWN = {'$type': 'actor.rpg.sprite', 'spriteSheet': blob(P, BLUE, 'image/png'), 'width': 144, 'height': 192, 'frameWidth': 48, 'frameHeight': 48, 'columns': 3, 'rows': 4}
records = {
    (K, TILE, DEMO_RKEY): ('bafyreikitdemotile', {'$type': TILE, 'tile': {**demo_manifest, 'icons': [{'src': '/icon.png', 'sizes': '256x256'}], 'resources': demo_res}}),
    (T, TILE, CJ_RKEY): ('bafyreicosmicjunkyardversiontwo', {'$type': TILE, 'tile': {'name': 'Cosmic Junkyard', 'resources': cj_res, 'sizing': {'width': 360, 'height': 530}}}),
    (COMP, TILE, COMP_RKEY): ('bafyreicompendium', {'$type': TILE, 'tile': {'name': 'rpg.actor Compendium', 'resources': comp_res}}),
    (P, 'actor.rpg.sprite', 'self'): ('bafyreiownsprite', OWN),
}
calls = []

COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(RAKU_SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(RAKU_SRC / 'node_modules', COPY / 'node_modules')
site = W / 'site' / 'assets'; site.mkdir(parents=True, exist_ok=True)
esbuild = shutil.which('esbuild') or '/opt/npm-tools/node_modules/.bin/esbuild'
env = {**os.environ, 'NODE_PATH': f"{RAKU_SRC / 'node_modules'}:/opt/npm-tools/node_modules"}
subprocess.run([esbuild, str(COPY / 'src' / 'main.js'), '--bundle', '--format=esm', f'--outdir={site}', '--log-level=error',
                f'--alias:@atproto/oauth-client-browser={COPY / "test" / "browser" / "oauth-standin.js"}', "--define:__RAKU_BUILD__=\"test-1\""],
               check=True, env=env, cwd=str(COPY))
servers = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'servers.mjs'), str(W), str(COPY)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
replica = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'loader-replica.mjs'), str(LOADING_SERVER)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
time.sleep(1.5)

HANDLES = {T: T_H, P: P_H, K: K_H, COMP: 'rpg.actor'}
def route(r):
    url = r.request.url
    calls.append(url)
    u = urlparse(url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    if u.hostname == 'plc.directory':
        did = u.path.strip('/')
        if did not in HANDLES: return js({'message': 'not found'}, 404)
        return js({'id': did, 'alsoKnownAs': [f'at://{HANDLES[did]}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': RPG if did == COMP else PDS}]})
    if u.hostname == 'public.api.bsky.app':
        if u.path.endswith('resolveHandle'):
            did = {v: k for k, v in HANDLES.items()}.get(q.get('handle'))
            return js({'did': did}) if did else js({'error': 'InvalidRequest'}, 400)
        if u.path.endswith('getProfile') or u.path.endswith('getProfiles'): return js({'did': q.get('actor') or q.get('actors'), 'labels': []})
        return js({})
    if u.hostname == 'lexicographer.space' and u.path == '/hidden-tiles.json':
        return js({'version': 1, 'salt': 'lexicographer.space hide list v1', 'accounts': [], 'tiles': []})
    if u.hostname in ('pds.fakepds.net', 'rpg.actor'):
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
def seed(accounts, off=()):
    acc = [{'did': d, 'handle': HANDLES[d]} for d in accounts]
    return (f"try {{ if (!sessionStorage.getItem('seeded')) {{ localStorage.setItem('raku-accounts', {json.dumps(json.dumps(acc))});"
            f" localStorage.setItem('raku-account', {json.dumps(json.dumps(accounts[0] if accounts else None))});"
            f" localStorage.setItem('standin-sessions', {json.dumps(json.dumps({d: {'scope': FULL} for d in accounts}))});"
            f" localStorage.setItem('raku-character-off', {json.dumps(json.dumps(list(off)))}); sessionStorage.setItem('seeded', '1'); }} }} catch {{}}")

# Inside a tile: a second listener on its data channel (the same data.js module the game uses), keeping every payload
# Raku sends, so the check can see exactly what the game heard. Installed once per tile load.
LISTEN = '''async () => {
  if (window.__heard) return true;
  window.__heard = [];
  const d = await import('/.well-known/web-tiles/data.js');
  d.addDataHandler((m) => { window.__heard.push(m && typeof m === 'object' ? JSON.parse(JSON.stringify(m, (k, v) => (v instanceof Blob ? `blob:${v.type}` : v))) : m); });
  window.__send = (p) => d.sendData(p);
  return true;
}'''
DEMO_URI = f'at://{K_H}/{TILE}/{DEMO_RKEY}'
CJ_URI = f'at://{T_H}/{TILE}/{CJ_RKEY}'
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1'])
        HOSTS = ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://rpg.actor/**', 'https://lexicographer.space/**',
                 'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**']
        def new_page(script):
            ctx = b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark')
            for host in HOSTS: ctx.route(host, route)
            if script: ctx.add_init_script(script)
            page = ctx.new_page()
            errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            popups = []
            page.on('popup', lambda p: popups.append(p.url))
            POKE['page'] = page
            return ctx, page, errs, popups
        def game(page):
            for f in page.frames:
                if f.url.endswith('.tiles.lex.localhost/') and f.parent_frame and '.tiles.lex.localhost' in f.parent_frame.url:
                    if f.parent_frame.parent_frame == page.main_frame and f.parent_frame.frame_element().evaluate('e => e.closest(".pane").classList.contains("front")'):
                        return f
            return None
        def open_tile(page, uri):
            page.fill('.addr', uri); page.press('.addr', 'Enter')
        def demo(page, sel, what='text'):
            f = game(page)
            if not f: return None
            if what == 'shown': return f.evaluate(f'() => {{ const e = document.querySelector({json.dumps(sel)}); return !!e && !e.hidden && getComputedStyle(e).display !== "none"; }}')
            return f.inner_text(sel)
        def heard(page, kind=None):
            f = game(page)
            if not f: return []
            h = f.evaluate('() => window.__heard || []')
            return [m for m in h if not kind or (isinstance(m, dict) and m.get('kind') == kind)]
        def listen(page): return wait_for(lambda: game(page) and game(page).evaluate(LISTEN), 10)
        def send(page, payload): game(page).evaluate('(p) => window.__send(p)', payload)
        def link_msg(page):
            if not page.is_visible('.link-msg'): return None
            return {'url': page.inner_text('.link-msg-url'), 'from': page.inner_text('.link-msg-from') if page.is_visible('.link-msg-from') else '',
                    'label': page.get_attribute('select.link-msg-app', 'aria-label') if page.is_visible('select.link-msg-app') else None}

        # ---- signed out: host, player (no one), "ready"; the demo shows what's offered ----
        ctx, page, errs, popups = new_page(seed([]))
        page.goto(RAKU + '?loader=' + LOADER); page.wait_for_selector('.addr')
        open_tile(page, DEMO_URI)
        check('the demo tile runs in Raku through the loader, and hears who’s playing: no one ("Playing as a guest")',
              wait_for(lambda: demo(page, '#who') == 'Playing as a guest', 25), str(demo(page, '#who')))
        check('...the character button shows (Raku offers "character")', demo(page, '#charBtn', 'shown'))
        check('...no profile button with no one playing', not demo(page, '#profileBtn', 'shown'))
        check('...Save hidden: Raku saves for other games, not this one (RK9)', not demo(page, '#saveBtn', 'shown'))
        check('...and the demo says so: "This page doesn’t save scores from this game."', demo(page, '#saveNote', 'shown'))
        check('...answered, not logged (no Messages pill)', not page.is_visible('.pane.front .panel-pill'))
        listen(page)
        time.sleep(0.3)                                   # (our data.js replays the last message to a late listener)
        game(page).evaluate('() => { window.__heard.length = 0; }')
        send(page, {'kind': 'hello', 'v': 1})
        wait_for(lambda: heard(page, 'sprite-status'), 5)
        h = heard(page)
        kinds = [m.get('kind') for m in h if isinstance(m, dict)]
        check('a hello is answered in the kit’s order: host, player, then the character’s status (no can-save for this tile)',
              kinds[:3] == ['host', 'player', 'sprite-status'] and 'can-save' not in kinds, str(kinds))
        host = next((m for m in h if m.get('kind') == 'host'), {})
        check('...host: version 1, offering player, character, save, open-record and open-profile, signed out too (RK5)',
              host == {'kind': 'host', 'v': 1, 'offers': ['player', 'character', 'save', 'open-record', 'open-profile']}, str(host))
        check('...player: no one', next((m for m in h if m.get('kind') == 'player'), None) == {'kind': 'player', 'v': 1, 'did': None})
        game(page).evaluate('() => { window.__heard.length = 0; }')
        send(page, {'kind': 'hello', 'v': 2})
        check('a game speaking a later version is still answered, with Raku’s own (v 1)', wait_for(lambda: [m.get('v') for m in heard(page, 'host')] == [1], 5), str(heard(page)))
        check('no errors on the page (signed out)', not errs, str(errs))
        ctx.close()

        # ---- signed in: thunderbird.cafe (in the Compendium, with stats), pyxorium.com (its own record) ----
        calls.clear()
        ctx, page, errs, popups = new_page(seed([T, P]))
        page.goto(RAKU + '?loader=' + LOADER); page.wait_for_selector('.addr')
        open_tile(page, DEMO_URI)
        check('signed in: the demo hears who’s playing ("Playing as @thunderbird.cafe")', wait_for(lambda: demo(page, '#who') == f'Playing as @{T_H}', 25), str(demo(page, '#who')))
        check('...the character arrives with the entry’s stats (passed on untouched: "hp 12 · str 7")', wait_for(lambda: demo(page, '#stats') == 'hp 12 · str 7', 10), str(demo(page, '#stats')))
        red = game(page).evaluate('''() => { const c = document.getElementById('char'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 60 && d[i + 2] < 60) n++; return n; }''')
        check('...and draws its first frame (red pixels, the frame size as given)', red and red > 50, str(red))
        check('...the profile button shows', demo(page, '#profileBtn', 'shown'))
        page.screenshot(path=str(OUT / 'kit-demo-playing.png'))
        listen(page)
        time.sleep(0.3)
        game(page).evaluate('() => { window.__heard.length = 0; }')
        send(page, {'kind': 'hello', 'v': 1})
        wait_for(lambda: heard(page, 'sprite'), 8)
        sp = (heard(page, 'sprite') or [{}])[0]
        check('the character: did, from "compendium" and the whole Compendium entry, as it is (HK6)',
              sp.get('did') == T and sp.get('from') == 'compendium' and sp.get('entry') == ENTRY and sp.get('handle') == T_H and sp.get('image') == 'blob:image/png', json.dumps(sp)[:300])
        pl = heard(page, 'player')
        check('...player: the account’s DID and handle', pl and pl[0] == {'kind': 'player', 'v': 1, 'did': T, 'handle': T_H}, str(pl))

        # open-profile: Raku's link message, the posts' "Open in" choices (RK4), nothing opened without a click
        game(page).click('#profileBtn')
        m = wait_for(lambda: link_msg(page), 5)
        check('"My profile": Raku’s link message, at the person’s profile in the posts’ app (Bluesky)', m and m['url'] == f'https://bsky.app/profile/{T_H}', str(m))
        check('...saying which game asked, and whom', m and m['from'] == f'"{demo_manifest["name"]}" asked to show @{T_H}’s profile.'.replace('’s profile', "'s profile"), str(m))
        check('...with "Open profiles in"', m and m['label'] == 'Open profiles in', str(m))
        check('...nothing opened yet (a click on Raku’s own dialog opens it)', not popups, str(popups))
        page.screenshot(path=str(OUT / 'kit-profile-message.png'))
        page.select_option('select.link-msg-app', 'blacksky')
        check('...choosing Blacksky: the address follows', page.inner_text('.link-msg-url') == f'https://blacksky.community/profile/{T_H}')
        check('...and it’s the same choice as posts’ (one remembered choice)', page.evaluate("() => localStorage.getItem('raku-post-app')") == 'blacksky')
        page.click('.link-msg .actions button:has-text("Cancel")')
        check('...Cancel closes it, nothing opened', wait_for(lambda: not page.is_visible('.link-msg'), 3) and not popups)
        page.evaluate("() => localStorage.setItem('raku-post-app', 'bluesky')")
        time.sleep(1.1)
        for bad in ['https://bsky.app/profile/x', 'player.test', 'did:plc:a b', 'javascript:alert(1)']:
            send(page, {'kind': 'open-profile', 'did': bad})
        time.sleep(0.8)
        check('an open-profile without a proper DID: nothing', not page.is_visible('.link-msg'))
        send(page, {'kind': 'open-profile', 'did': P})
        m = wait_for(lambda: link_msg(page), 5)
        check('another player’s DID: their profile, by its checked handle', m and m['url'] == f'https://bsky.app/profile/{P_H}', str(m))
        page.click('.link-msg .actions button:has-text("Cancel")')
        send(page, {'kind': 'open-profile', 'did': T})
        time.sleep(0.6)
        check('...another within a second of the last: ignored', not page.is_visible('.link-msg'))
        time.sleep(1.1)
        send(page, {'kind': 'open-profile', 'did': T}); send(page, {'kind': 'open-profile', 'did': T})
        shown = wait_for(lambda: link_msg(page), 5)
        page.click('.link-msg .actions button:has-text("Cancel")')
        time.sleep(0.8)
        check('...two at once: one message (at most one a second)', shown and not page.is_visible('.link-msg'))

        # who's playing follows "Character in tiles" (Off: no one) and the account, and is told only on a change
        game(page).evaluate('() => { window.__heard.length = 0; }')
        page.click('.account-btn')
        page.click('.account-menu .acct-character .rk-seg-btn:text-is("Off")')
        check('"Character in tiles" Off: the game hears no one is playing (HK5)', wait_for(lambda: demo(page, '#who') == 'Playing as a guest', 5), str(demo(page, '#who')))
        check('...told once', [m for m in heard(page, 'player')] == [{'kind': 'player', 'v': 1, 'did': None}], str(heard(page, 'player')))
        check('...the profile button goes', not demo(page, '#profileBtn', 'shown'))
        page.click('.account-menu .acct-character .rk-seg-btn:text-is("rpg.actor")')
        check('rpg.actor again: the account again', wait_for(lambda: demo(page, '#who') == f'Playing as @{T_H}', 5), str(demo(page, '#who')))
        page.click(f'.account-menu .acct-row:has-text("@{P_H}")')
        check('switching account: the game hears the new player', wait_for(lambda: demo(page, '#who') == f'Playing as @{P_H}', 8), str(demo(page, '#who')))
        wait_for(lambda: any(m.get('did') == P for m in heard(page, 'sprite')), 8)
        own = [m for m in heard(page, 'sprite') if m.get('did') == P]
        check('...and its character from its own record, the record as the entry (from "record")',
              own and own[-1].get('from') == 'record' and (own[-1].get('entry') or {}).get('spriteSheet', {}).get('ref') == OWN['spriteSheet']['ref'], json.dumps(own[-1] if own else None)[:300])
        check('...no stats shown for a record without them', demo(page, '#stats') == '', str(demo(page, '#stats')))
        players = [m.get('did') for m in heard(page, 'player')]
        check('...each change told once: no one, the account, the other account', players == [None, T, P], str(players))
        page.keyboard.press('Escape')

        # saying hello again keeps the load's allowances; only reloading starts afresh (RK3)
        game(page).evaluate('() => { window.__heard.length = 0; }')
        for i in range(10): send(page, {'kind': 'hello', 'v': 1})
        time.sleep(3)
        hs = heard(page)
        hosts = len([m for m in hs if m.get('kind') == 'host']); sprites = len([m for m in hs if m.get('kind') == 'sprite'])
        check('ten hellos more: each answered (host), but no more characters than are left of the load’s 6 (4 already sent)', hosts == 10 and 0 < sprites <= 2, f'host {hosts}, sprites {sprites}')
        page.click('button[aria-label="Reload this tile"]')
        wait_for(lambda: demo(page, '#who') == f'Playing as @{P_H}', 25)
        listen(page)
        send(page, {'kind': 'hello', 'v': 1})
        check('reloading the tile: a new load, the character handed over again', wait_for(lambda: heard(page, 'sprite'), 8), str(heard(page)))

        # Cosmic Junkyard, unchanged: its character, can-save, and a record too big or too deep refused before asking
        page.click('.account-btn'); page.click(f'.account-menu .acct-row:has-text("@{T_H}")'); page.keyboard.press('Escape')
        open_tile(page, CJ_URI)
        check('Cosmic Junkyard, unchanged: its character ("Playing as @thunderbird.cafe")', wait_for(lambda: game(page) and game(page).inner_text('#status') == f'Playing as @{T_H}', 25),
              str(game(page) and game(page).inner_text('#status')))
        listen(page)
        send(page, {'kind': 'hello', 'v': 1})
        check('...and can-save for its own collection', wait_for(lambda: [m.get('collections') for m in heard(page, 'can-save')] == [['cafe.thunderbird.cosmicjunkyard.run']], 8), str(heard(page)))
        deep = {'score': 1}
        for _ in range(40): deep = {'a': deep}
        send(page, {'kind': 'write-record', 'id': 'deep-1', 'action': 'create', 'collection': 'cafe.thunderbird.cosmicjunkyard.run', 'record': deep})
        send(page, {'kind': 'write-record', 'id': 'big-1', 'action': 'create', 'collection': 'cafe.thunderbird.cosmicjunkyard.run', 'record': {'score': 1, 'pad': 'x' * (70 * 1024)}})
        got = wait_for(lambda: (lambda r: r if len(r) >= 2 else None)(heard(page, 'write-record-result')), 5) or []
        check('a record 40 deep, and one over 64 KB: both refused as invalid (RK3)', sorted((m.get('id'), m.get('ok'), m.get('error')) for m in got) == [('big-1', False, 'invalid'), ('deep-1', False, 'invalid')], str(got))
        check('...before anyone is asked (no save dialog)', not page.is_visible('.pane.front .rk-record') and not any(m.get('kind') == 'write-record-status' for m in heard(page)), str(heard(page, 'write-record-status')))
        check('no errors on the page (signed in)', not errs, str(errs))
        ctx.close()
        b.close()
finally:
    servers.terminate(); replica.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
