# Saving block worlds to your account (claude/classicube-round7-notes.md, stage 3: W1 to W5, W8, W10), in a browser: the
# real Thunderbird Blocks tile run in Raku through a replica of the tile loading server, worlds saved in the game itself
# (its pause menu, Save level, a name, Save), with a stand-in account server that, as Bluesky's does, stores each upload
# with the type it reads from the bytes (a .cw: application/gzip; the poster: image/jpeg) and refuses a record whose
# file reference names another type, and refuses uploads the sign-in doesn't allow.
# Checked: Raku's welcome says worlds: true; a world saved in the game brings up Raku's sheet over the tile: the poster,
# the size, the title from the file name, the four licences (asked the first time, none chosen), the public note; signed
# in with "Raku" only, the button says "Sign in again to allow saving worlds" and approving in the small window asks for
# the set and the two upload permissions together; then the world's file (unchanged, gzip) and its poster are uploaded
# and the record written (cafe.thunderbird.blocks.world: the title, the blob references as the server gave them, the size,
# the licence, the tile it came from, createdAt); saving the same world again in the game: the licence remembered (with
# Change), Save updates the same record (createdAt kept, updatedAt added), Save as a new world writes another; a world past
# the block limit is refused plainly, nothing uploaded; signed out, the sheet signs you in (asking for both at once) and
# saves; none of it on the Messages pill; no errors.
# Round 8 (packs, B4): the record names the pack the world was saved in (the lexicon's open union, #builtInPack); a pack
# picked in the game (pack-chosen) is kept in this browser (localStorage) and handed back in the next load's welcome, so
# the game starts in it although the tile's own storage starts empty; a pack of the player's own forgets it.
#
# Usage: python3 test/browser/check_world_save.py <work folder> <tiles-loading-server folder> <Thunderbird Blocks tile folder>
#   (the tile folder: C:\thunderbird-cafe\thunderbird-blocks\tile-next; needs Playwright with Chromium, esbuild,
#   node_modules with @dasl/tile-loader and rooms-lab, and port 80 free for the loader replica)
import base64, gzip, hashlib, json, os, shutil, subprocess, sys, time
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
TILE = 'ing.dasl.masl'
TB_RKEY = '3n3zem5m6qktq'; TB_CID = 'bafyreithunderbirdblockstest'
WORLD = 'cafe.thunderbird.blocks.world'
RAKU_GRANT = ('repo?collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.sevenup.match'
              '&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.tile.comment&collection=cafe.thunderbird.tile.vote'
              '&collection=cafe.thunderbird.cosmicjunkyard.run&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.contagion.game'
              '&collection=cafe.thunderbird.blocks.world rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=*')

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
blobs = {}
def blob(did, data, ctype='application/octet-stream'):
    c = raw_cid(data); blobs[(did, c)] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': ctype, 'size': len(data)}
tb_man = json.loads((TB / 'manifest.json').read_text())
for path, r in tb_man['resources'].items():
    r['src'] = blob(T, (TB / ('index.html' if path == '/' else path.lstrip('/'))).read_bytes())
records = {(T, TILE, TB_RKEY): (TB_CID, {'$type': TILE, 'tile': tb_man})}

# ---- the stand-in account server: uploads stored by what the bytes are (as Bluesky's PDS, file-type's sniff) ----
stored = {}          # (did, cid) -> (mime, bytes)
uploads, puts = [], []
def sniff(b):
    if b[:2] == b'\x1f\x8b': return 'application/gzip'
    if b[:3] == b'\xff\xd8\xff': return 'image/jpeg'
    if b[:8] == b'\x89PNG\r\n\x1a\n': return 'image/png'
    return None
def allows_upload(scope, mime):
    toks = scope.split()
    acc = [t[5:] for t in toks if t.startswith('blob:')]
    for t in toks:
        if t.startswith('blob?'): acc += parse_qs(t[5:]).get('accept', [])
    return any(a == '*/*' or a == mime or (a.endswith('/*') and mime.startswith(a[:-1])) for a in acc)
def blob_refs(v):
    if isinstance(v, dict):
        if v.get('$type') == 'blob': yield v
        for x in v.values(): yield from blob_refs(x)
    elif isinstance(v, list):
        for x in v: yield from blob_refs(x)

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

HANDLES = {T: T_H}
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
        if u.path.endswith('getProfile') or u.path.endswith('getProfiles'): return js({'did': q.get('actor') or q.get('actors'), 'handle': T_H, 'labels': []})
        return js({})
    if u.hostname == 'lexicographer.space' and u.path == '/hidden-tiles.json':
        return js({'version': 1, 'salt': 'lexicographer.space hide list v1', 'accounts': [], 'tiles': []})
    if u.hostname == 'pds.fakepds.net':
        did = q.get('standin_did'); scope = q.get('standin_scope', '')
        if u.path.endswith('uploadBlob'):
            data = r.request.post_data_buffer or b''
            mime = sniff(data) or 'application/octet-stream'
            uploads.append({'did': did, 'mime': mime, 'len': len(data), 'head': data[:4]})
            if not allows_upload(scope, mime): return js({'error': 'ScopeMissingError', 'message': f'Missing required scope blob:{mime}'}, 403)
            c = raw_cid(data); stored[(did, c)] = (mime, data)
            return js({'blob': {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': mime, 'size': len(data)}})
        if u.path.endswith('putRecord'):
            body = json.loads(r.request.post_data or '{}')
            puts.append({'did': did, 'scope': scope, 'body': body})
            if f'collection={body.get("collection")}' not in scope and f'repo:{body.get("collection")}' not in scope:
                return js({'error': 'ScopeMissingError', 'message': 'Missing required scope'}, 403)
            for ref in blob_refs(body.get('record')):
                got = stored.get((did, ref['ref']['$link']))
                if not got: return js({'error': 'BlobNotFound', 'message': 'Could not find blob'}, 400)
                if got[0] != ref.get('mimeType'): return js({'error': 'InvalidMimeType', 'message': 'Referenced Mimetype does not match stored blob'}, 400)
            return js({'uri': f"at://{body['repo']}/{body['collection']}/{body['rkey']}", 'cid': 'bafyreiwritten' + body['rkey'][-6:]})
        if u.path.endswith('getLatestCommit'): return js({'cid': 'bafyreicommit', 'rev': '3n2juc3idnk2c'})
        if u.path.endswith('getRecord'):
            key = (q.get('repo'), q.get('collection'), q.get('rkey'))
            if key[0] in HANDLES.values(): key = ({v: k for k, v in HANDLES.items()}[key[0]], key[1], key[2])
            got = records.get(key)
            if not got: return js({'error': 'RecordNotFound'}, 400)
            return js({'uri': f"at://{key[0]}/{key[1]}/{key[2]}", 'cid': got[0], 'value': got[1]})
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
PAGES = []
def wait_for(fn, timeout=10.0, step=0.15):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v: return v
        except Exception: pass
        for p in PAGES:
            try: p.evaluate('1')
            except Exception: pass
        time.sleep(step)
    return None
def seed(accounts, scope):
    acc = [{'did': d, 'handle': HANDLES[d]} for d in accounts]
    return (f"try {{ if (!sessionStorage.getItem('seeded')) {{ localStorage.setItem('raku-accounts', {json.dumps(json.dumps(acc))});"
            f" localStorage.setItem('raku-account', {json.dumps(json.dumps(accounts[0] if accounts else None))});"
            f" localStorage.setItem('standin-sessions', {json.dumps(json.dumps({d: {'scope': scope} for d in accounts}))});"
            f" sessionStorage.setItem('seeded', '1'); }} }} catch {{}}")

TB_URI = f'at://{T_H}/{TILE}/{TB_RKEY}'
SHEET = '.pane.front .rk-world-dialog'
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        def new_page(script):
            ctx = b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark')
            for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                         'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**']:
                ctx.route(host, route)
            ctx.add_init_script(script)
            page = ctx.new_page(); errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            PAGES.append(page)
            return ctx, page, errs
        def tileframe(page):
            for f in page.frames:
                if f.url.endswith('.tiles.lex.localhost/') and f.parent_frame and '.tiles.lex.localhost' in f.parent_frame.url:
                    try:
                        if f.parent_frame.frame_element().evaluate('e => e.closest(".pane").classList.contains("front")'): return f
                    except Exception: pass
            return None
        def start(page):
            page.goto(RAKU + '?loader=' + LOADER); page.wait_for_selector('.addr')
            page.fill('.addr', TB_URI); page.press('.addr', 'Enter')
            ok = wait_for(lambda: tileframe(page) and tileframe(page).evaluate('!!(window.Module && window.CCFS && Module.canvas && Module.canvas.width > 0)'), 60)
            time.sleep(4)
            return ok
        def save_in_game(page, name=None, overwrite=False, menu_open=False):
            """The game's own way: Escape (the pause menu; after a save the game leaves it open), Save level..., a name
            (or the one it offers), Save."""
            f = tileframe(page)
            box = f.frame_element().bounding_box()
            cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
            f.evaluate("() => { window.focus(); document.getElementById('canvas').focus(); }")
            if not menu_open: page.keyboard.press('Escape'); time.sleep(1.2)
            page.mouse.click(cx + 160, cy + 50); time.sleep(1.2)                       # Save level...
            if name is not None:
                for _ in range(24): page.keyboard.press('Backspace')
                page.keyboard.type(name); time.sleep(0.3)
            page.mouse.click(cx, cy + 20); time.sleep(0.8)                              # Save
            if overwrite: page.mouse.click(cx, cy + 20); time.sleep(0.8)                # (the file is there: "Overwrite existing?")
        def sheet_text(page): return page.inner_text(SHEET) if page.is_visible(SHEET) else ''
        def world_puts(): return [p for p in puts if p['body'].get('collection') == WORLD]

        # ---- 1. signed in with "Raku" only (a sign-in from before worlds' uploads) ----
        ctx, page, errs = new_page(seed([T], RAKU_GRANT + ' atproto'))
        check('Thunderbird Blocks runs in Raku', start(page))
        state = tileframe(page).evaluate('Module.tileRaku.state()')
        check("Raku's welcome now says worlds: true (the game's save screen has no \"this visit only\" note)", state == 0)
        save_in_game(page, 'hilltop')
        check('a world saved in the game brings up Raku\'s sheet over the tile', wait_for(lambda: page.is_visible(SHEET), 15))
        txt = sheet_text(page)
        check('...titled for the current account', 'Save this world to @thunderbird.cafe?' in txt, txt[:120])
        check('...with the poster (the view when it was saved)', page.evaluate(f"(() => {{ const i = document.querySelector('{SHEET} img.rk-world-poster'); return !!i && i.complete && i.naturalWidth > 100; }})()"))
        check('...and the size (Soria Moria: 320 x 96 x 320)', '320 × 96 × 320 blocks' in txt, txt[:300])
        check('...the title from the game\'s file name, editable', page.input_value(f'{SHEET} input.rk-world-title') == 'hilltop')
        radios = page.eval_on_selector_all(f'{SHEET} .rk-world-licences input[type=radio]', 'els => els.map((e) => e.checked)')
        check('...the four licences, asked the first time with none chosen (W3: no silent default)', radios == [False] * 4, str(radios))
        page.screenshot(path=str(W / 'world-sheet.png'))
        for words in ['CC0', 'CC BY 4.0', 'CC BY-SA 4.0', 'All rights reserved', 'Saved worlds are public', 'a request Raku honours, not a lock']:
            check(f'...says "{words}"', words in txt)
        btn = page.inner_text(f'{SHEET} .actions button.primary')
        check('...signed in without the upload permission: "Sign in again to allow saving worlds" (W10)', btn == 'Sign in again to allow saving worlds', btn)
        check('...and says why', 'needs one more permission' in txt)
        page.click(f'{SHEET} .actions button.primary'); time.sleep(0.5)
        check('saving without a licence asks for one first', 'Choose a licence.' in sheet_text(page) and not uploads)
        page.click(f'{SHEET} .rk-world-licences:not(.rk-world-who) .rk-world-licence-row:nth-of-type(2) input'); time.sleep(0.3)   # CC BY 4.0
        page.fill(f'{SHEET} input.rk-world-title', 'Hilltop by the lake')
        page.click(f'{SHEET} .actions button.primary')
        check('approving in the small window, then: "World saved"', wait_for(lambda: 'World saved' in sheet_text(page), 20), sheet_text(page)[:200])
        calls = page.evaluate("JSON.parse(localStorage.getItem('standin-calls') || '[]')")
        asked = [c.get('scope') for c in calls if c.get('scope')]
        check('...the window asked for "Raku" and the two upload permissions together',
              any(a == 'atproto include:cafe.thunderbird.authRaku blob:application/gzip blob:image/jpeg' for a in asked), str(asked)[:300])
        ups = list(uploads)
        check('the world\'s file went up as it is: stored as application/gzip (the server read the bytes)', ups and ups[0]['mime'] == 'application/gzip' and ups[0]['head'][:2] == b'\x1f\x8b', str(ups[:1]))
        check('...then its poster: image/jpeg', len(ups) >= 2 and ups[1]['mime'] == 'image/jpeg', str(ups[1:2]))
        wp = world_puts()
        check('one world record written', len(wp) == 1, str(len(wp)))
        rec = wp[0]['body']['record'] if wp else {}
        check('...in the account\'s own repo, cafe.thunderbird.blocks.world', bool(wp) and wp[0]['body']['repo'] == T and wp[0]['did'] == T)
        check('...its title as typed', rec.get('title') == 'Hilltop by the lake', rec.get('title'))
        check('...the file reference as the server gave it (the server checked its type matches)', rec.get('world', {}).get('mimeType') == 'application/gzip')
        check('...the poster with its shape and an alt', rec.get('poster', {}).get('image', {}).get('mimeType') == 'image/jpeg'
              and rec.get('poster', {}).get('aspectRatio', {}).get('width', 0) > 0 and 'Hilltop by the lake' in rec.get('poster', {}).get('alt', ''), json.dumps(rec.get('poster'))[:200])
        check('...the size', rec.get('size') == {'x': 320, 'y': 96, 'z': 320}, str(rec.get('size')))
        check('...the licence chosen (CC BY 4.0)', rec.get('contentRights') == {'license': 'place.stream.metadata.contentRights#cc-by_4__0'}, str(rec.get('contentRights')))
        check('...the tile it was saved from (its address and version)', rec.get('tile') == {'uri': f'at://{T}/{TILE}/{TB_RKEY}', 'cid': TB_CID}, str(rec.get('tile')))
        check('...createdAt, no updatedAt, no basedOn', 'createdAt' in rec and 'updatedAt' not in rec and 'basedOn' not in rec)
        check('...the pack it was saved in (round 8: Storybook, the tile\'s own default)',
              rec.get('pack') == {'$type': f'{WORLD}#builtInPack', 'name': 'storybook'}, str(rec.get('pack')))
        # the file Raku uploaded is the game's own save, unchanged: it opens as ClassiCube's world format
        raw = stored.get((T, rec.get('world', {}).get('ref', {}).get('$link')))
        try: nbt = gzip.decompress(raw[1]) if raw else b''
        except Exception: nbt = b''
        check('...and the uploaded file is the game\'s own world, unchanged (gzip NBT, "ClassicWorld")', b'ClassicWorld' in nbt[:40])
        page.screenshot(path=str(W / 'world-saved.png'))
        page.click(f'{SHEET} .actions button.primary'); time.sleep(0.3)
        check('Close closes the sheet', not page.is_visible(SHEET))

        # ---- 2. the same world saved again in the game: the licence remembered; Save updates the record ----
        time.sleep(2.2)
        save_in_game(page, None, overwrite=True, menu_open=True)
        check('saving the same world again brings the sheet back', wait_for(lambda: page.is_visible(SHEET), 15))
        txt = sheet_text(page)
        check('...naming the world saved earlier in this visit', 'Save “Hilltop by the lake” again to @thunderbird.cafe?' in txt, txt[:120])
        page.screenshot(path=str(W / 'world-sheet-again.png'))
        check('...the licence remembered, with Change (not asked again)', 'Licence: CC BY 4.0' in txt and page.is_visible(f'{SHEET} .rk-world-licence button.linkish')
              and not page.is_visible(f'{SHEET} .rk-world-licences'), txt[:400])
        labels = page.eval_on_selector_all(f'{SHEET} .actions button', 'els => els.map((e) => e.textContent)')
        check('...Save and Save as a new world (the upload permission is there now)', labels[:2] == ['Save', 'Save as a new world'], str(labels))
        page.click(f'{SHEET} .actions button.primary')
        check('Save: "World saved again"', wait_for(lambda: 'World saved again' in sheet_text(page), 20), sheet_text(page)[:200])
        wp = world_puts()
        check('...the same record updated (the same key), createdAt kept, updatedAt added',
              len(wp) == 2 and wp[1]['body']['rkey'] == wp[0]['body']['rkey'] and wp[1]['body']['record']['createdAt'] == wp[0]['body']['record']['createdAt']
              and 'updatedAt' in wp[1]['body']['record'], str([p['body']['rkey'] for p in wp]))
        page.click(f'{SHEET} .actions button.primary'); time.sleep(2.2)
        save_in_game(page, None, overwrite=True, menu_open=True)
        wait_for(lambda: page.is_visible(SHEET), 15)
        page.click(f'{SHEET} .rk-world-licence button.linkish'); time.sleep(0.3)
        radios = page.eval_on_selector_all(f'{SHEET} .rk-world-licences input[type=radio]', 'els => els.map((e) => e.checked)')
        check('Change shows the four again, the remembered one chosen', radios == [False, True, False, False], str(radios))
        page.click(f'{SHEET} .rk-world-licences:not(.rk-world-who) .rk-world-licence-row:nth-of-type(4) input'); time.sleep(0.3)  # all rights reserved
        page.click(f'{SHEET} .actions button:text-is("Save as a new world")')
        check('Save as a new world: another record, its own key, the new licence', wait_for(lambda: len(world_puts()) == 3, 20)
              and world_puts()[2]['body']['rkey'] != world_puts()[0]['body']['rkey']
              and world_puts()[2]['body']['record']['contentRights']['license'].endswith('#all-rights-reserved')
              and 'updatedAt' not in world_puts()[2]['body']['record'])
        page.click(f'{SHEET} .actions button.primary'); time.sleep(2.2)

        # ---- 3. too big (W4): refused plainly, nothing uploaded ----
        n_up = len(uploads)
        tileframe(page).evaluate("""() => { const b = new Uint8Array(64); b[0] = 0x1f; b[1] = 0x8b;
          parent.postMessage({ action: 'tiles-protocol-up-blocks-payload', payload: { kind: 'world-saved', name: 'huge.cw', bytes: b.buffer, size: { x: 512, y: 256, z: 512 } } }, '*'); }""")
        check('a world past the block limit: the sheet says so plainly', wait_for(lambda: 'too big to save' in sheet_text(page), 10)
              and '67,108,864 blocks' in sheet_text(page) and '512 × 128 × 512' in sheet_text(page), sheet_text(page)[:300])
        check('...and nothing is uploaded', len(uploads) == n_up)
        page.keyboard.press('Escape'); time.sleep(0.3)
        # a tile can't pop the sheet up over and over: a second made-up save straight after is let go
        for _ in range(2):
            tileframe(page).evaluate("""() => { const b = new Uint8Array(64); b[0] = 0x1f; b[1] = 0x8b;
              parent.postMessage({ action: 'tiles-protocol-up-blocks-payload', payload: { kind: 'world-saved', name: 'spam.cw', bytes: b.buffer, size: { x: 9, y: 9, z: 9 } } }, '*'); }""")
            time.sleep(0.2)
            page.keyboard.press('Escape'); time.sleep(0.2)
        # not-a-world: let go quietly
        tileframe(page).evaluate("() => parent.postMessage({ action: 'tiles-protocol-up-blocks-payload', payload: { kind: 'world-saved', name: 'x.cw', bytes: [1, 2] } }, '*')")
        time.sleep(1)
        check('something that isn\'t a world is let go (no sheet)', not page.is_visible(SHEET))
        check('none of it on the Messages pill', not page.is_visible('.pane.front .panel-pill'))
        check('no errors on the page', not errs, str(errs)[:300])
        ctx.close()

        # ---- 4. signed out: the sheet signs you in, asking for both at once, and saves ----
        n = len(world_puts())
        ctx, page, errs = new_page(seed([], ''))
        start(page)
        save_in_game(page, 'meadow')
        check('signed out: the sheet asks you to sign in, saying saving worlds needs the upload permission too',
              wait_for(lambda: 'Sign in to save it' in sheet_text(page), 15) and 'upload the world' in sheet_text(page), sheet_text(page)[:300])
        page.fill(f'{SHEET} input.signin-handle', T_H); page.click(f'{SHEET} form.signin-form button.primary')
        check('...signed in, the sheet goes on to the title and licence', wait_for(lambda: 'Save this world to @thunderbird.cafe?' in sheet_text(page), 20), sheet_text(page)[:200])
        calls = page.evaluate("JSON.parse(localStorage.getItem('standin-calls') || '[]')")
        check('...that sign-in asked for "Raku" and the uploads together (one window)',
              any(c.get('scope') == 'atproto include:cafe.thunderbird.authRaku blob:application/gzip blob:image/jpeg' for c in calls), str([c.get('scope') for c in calls])[:300])
        labels = page.eval_on_selector_all(f'{SHEET} .actions button', 'els => els.map((e) => e.textContent)')
        check('...and its button says Save to my account', labels[:1] == ['Save to my account'], str(labels))
        page.click(f'{SHEET} .rk-world-licences:not(.rk-world-who) .rk-world-licence-row:nth-of-type(1) input'); time.sleep(0.2)
        page.click(f'{SHEET} .actions button.primary')
        check('...saved (CC0)', wait_for(lambda: 'World saved' in sheet_text(page), 20) and len(world_puts()) == n + 1
              and world_puts()[-1]['body']['record']['title'] == 'meadow' and world_puts()[-1]['body']['record']['contentRights']['license'].endswith('#cc0_1__0'))
        check('no errors on the page', not errs, str(errs)[:300])
        ctx.close()

        # ---- 5. round 8 (B4): the chosen pack kept in this browser, handed back in the welcome; a world saved in it ----
        def game_pack(page):
            return tileframe(page).evaluate("""() => { try { const t = new TextDecoder().decode(CCFS.readFile('options.txt'));
              const l = t.split('\\n').find((x) => x.startsWith('defaulttexpack=')); return l ? l.slice(15).trim() : null; } catch (e) { return 'unreadable'; } }""")
        remembered = lambda page: page.evaluate("localStorage.getItem('raku-blocks-pack-thunderbird')")
        n = len(world_puts())
        ctx, page, errs = new_page(seed([T], RAKU_GRANT + ' blob:application/gzip blob:image/jpeg atproto'))   # (signed in with both: the stand-in reads the plain permissions)
        start(page)
        check('packs: nothing remembered yet, the game in its own default', remembered(page) is None and game_pack(page) in (None, 'Storybook.zip'), f'{remembered(page)} {game_pack(page)}')
        # what the game calls when the player picks Winter in "Change texture pack" (the menu itself: check_round8.py)
        tileframe(page).evaluate("() => Module.tilePackChosen('Winter.zip')")
        check('picking Winter in the game: Raku keeps it in this browser', wait_for(lambda: remembered(page) == 'winter', 5), str(remembered(page)))
        save_in_game(page, 'snowfield')
        check('a world saved in Winter brings the sheet', wait_for(lambda: page.is_visible(SHEET), 15))
        page.click(f'{SHEET} .rk-world-licences:not(.rk-world-who) .rk-world-licence-row:nth-of-type(1) input'); time.sleep(0.2)
        page.click(f'{SHEET} .actions button.primary')
        check('...saved', wait_for(lambda: 'World saved' in sheet_text(page), 20) and len(world_puts()) == n + 1, f'{len(world_puts()) - n} records; {sheet_text(page)[:160]}')
        rec = world_puts()[-1]['body']['record'] if len(world_puts()) > n else {}
        check("...its record names Winter (the lexicon's open union)", rec.get('pack') == {'$type': f'{WORLD}#builtInPack', 'name': 'winter'}, str(rec.get('pack')))
        page.click(f'{SHEET} .actions button.primary'); time.sleep(0.3)
        page.reload(); page.wait_for_selector('.addr')
        page.fill('.addr', TB_URI); page.press('.addr', 'Enter')
        check('reloaded: the game starts again', wait_for(lambda: tileframe(page) and tileframe(page).evaluate('!!(window.Module && window.CCFS && Module.canvas && Module.canvas.width > 0)'), 60))
        time.sleep(2)
        check('...in Winter: the welcome handed back the pack chosen last', game_pack(page) == 'Winter.zip', str(game_pack(page)))
        tileframe(page).evaluate("() => Module.tilePackChosen('my-own-pack.zip')")
        check('a pack of the player\'s own (pack-chosen null): forgotten', wait_for(lambda: remembered(page) == '', 5), str(remembered(page)))
        check('none of it on the Messages pill', not page.is_visible('.pane.front .panel-pill'))
        check('no errors on the page', not errs, str(errs)[:300])
        ctx.close(); b.close()
finally:
    servers.terminate(); replica.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
