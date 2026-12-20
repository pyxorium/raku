# The Article Poll in a webquilt post, in a browser, end to end (claude/webquilt-view-patch-plan.md, round 3, PP1 to
# PP12): the poll's own built files (test/fixtures/article-poll) served as thunderbird.cafe's patch tile by a stand-in
# server and run through the loader replica (the loading server's own data.js); votes in the voters' repos on a
# stand-in server; the relay listing who holds votes; the stand-in sign-in (test/browser/oauth-standin.js).
#
# Signed in: the poll sits in the article with no card (seamless, Raku's colours), the counts arrive (each account once,
# its newest vote; a vote for the poll's old wording left out); a choice is saved at once as a cafe.thunderbird.tile.vote
# record under its key (article, place, fingerprint), the counts and "Your vote" follow; another choice overwrites the
# same record; "Take back my vote" deletes it. The second poll in the same article votes as poll 2. Closed: the final
# counts, nothing saved. Signed out: the counts show; a choice opens "Sign in to vote" (the permission line names
# voting); signing in casts the vote with no second tap. A sign-in from before votes: "Sign in again to vote", then the
# vote. A copy of the poll republished under another account: the card, and nothing it sends is saved, even played.
# "Start tiles in articles" off: the poll's card, Play here, and voting still works there.
#
# Usage: python3 test/browser/check_article_poll.py <work folder> <tiles-loading-server folder>
#   (needs Playwright with Chromium, esbuild, node_modules with @dasl/tile-loader and rooms-lab; port 80 free for the
#   loader replica)
import base64, copy, hashlib, io, json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs, quote
from PIL import Image
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve(); W.mkdir(parents=True, exist_ok=True)
TLS = Path(sys.argv[2]).resolve()
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU_SRC = Path(__file__).resolve().parents[2]
FIX = RAKU_SRC / 'test' / 'fixtures'
POLLDIR = FIX / 'article-poll'
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
PDS = 'https://pds.fakepds.net'
DOC = 'site.standard.document'
VOTE = 'cafe.thunderbird.tile.vote'
CAFE = 'did:plc:6vxjigxrqizmbo56gojxico3'; CAFE_H = 'thunderbird.cafe'
ME = 'did:plc:joer5rzmwgec3dkr4srfmq45'; ME_H = 'thunderbirdwine.bsky.social'
AUTHOR = 'did:plc:ro563p5faldqu44apudq44k4'; AUTHOR_H = 'colorado.atprotocol.space'
PYX = 'did:plc:rqbqpaaluty5v47jwciowpik'; PYX_H = 'pyxorium.com'
HANDLES = {ME: ME_H, AUTHOR: AUTHOR_H, CAFE: CAFE_H, PYX: PYX_H}
FULL = ('repo?collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.sevenup.match'
        '&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.tile.comment&collection=cafe.thunderbird.tile.vote'
        '&collection=cafe.thunderbird.cosmicjunkyard.run&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.contagion.game'
        '&collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=* atproto')
OLD = FULL.replace('&collection=cafe.thunderbird.tile.vote', '')

def raw_cid(data):
    mh = bytes([0x01, 0x55, 0x12, 0x20]) + hashlib.sha256(data).digest()
    return 'b' + base64.b32encode(mh).decode().lower().rstrip('=')
def hex32(text): return hashlib.sha256(text.encode('utf-8')).hexdigest()[:32]
US = '\u001f'
def fingerprint(a): return hex32(US.join([a['question'], a.get('explanation', ''), *a['choices']]))
def vkey(subject, place, fp): return hex32(US.join([subject, str(place), fp]))
blobs = {}
def blobref(did, data, mime):
    c = raw_cid(data); blobs[(did, c)] = data
    return {'$type': 'blob', 'ref': {'$link': c}, 'mimeType': mime, 'size': len(data)}

# ---- the patch tiles: thunderbird.cafe's Article Poll, and a copy under pyxorium.com ----
TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'}
ICON = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'
def poll_tile(did):
    res = {}
    for f in sorted(POLLDIR.iterdir()):
        if f.suffix not in TYPES: continue
        path = '/' if f.name == 'index.html' else '/' + f.name
        res[path] = {'src': blobref(did, f.read_bytes(), TYPES[f.suffix]), 'content-type': TYPES[f.suffix]}
    res['/icon.svg'] = {'src': blobref(did, ICON, 'image/svg+xml'), 'content-type': 'image/svg+xml'}
    ext = {'tier': 'static', 'render': '/render.js', 'style': '/style.css', 'surfaces': ['view'], 'reads': ['post'],
           'attributes': {'type': 'object', 'properties': {'question': {'type': 'string'}, 'explanation': {'type': 'string'},
                                                           'choices': {'type': 'array', 'items': {'type': 'string'}}, 'closed': {'type': 'boolean'}}}}
    return {'$type': 'ing.dasl.masl', 'tile': {'name': 'Article Poll', 'description': 'A poll in an article.', 'categories': ['webquilt-patch'],
            'icons': [{'src': '/icon.svg', 'sizes': 'any', 'purpose': 'monochrome'}], 'ing.webquilt.patch': ext, 'resources': res,
            'sizing': {'fit': 'height', 'height': 420}}}
PATCHES = {   # (did, rkey): (cid, record)
    (CAFE, '3n6poll'): ('bafyreipollpublishedversion', poll_tile(CAFE)),
    (PYX, '3n6copy'): ('bafyreipollcopiedversion', poll_tile(PYX)),
}
POLL_URI = f'at://{CAFE}/ing.dasl.masl/3n6poll'
COPY_URI = f'at://{PYX}/ing.dasl.masl/3n6copy'

# ---- the articles ----
TEA = {'question': 'Tea or coffee?', 'explanation': "For the café's winter menu.", 'choices': ['Tea', 'Coffee', 'Both']}
DAY = {'question': 'Best day for the walk?', 'explanation': '', 'choices': ['Saturday', 'Sunday']}
def block(did, rkey, attrs):
    return {'patch': {'uri': f'at://{did}/ing.dasl.masl/{rkey}', 'cid': PATCHES[(did, rkey)][0]}, 'attrs': attrs}
para = lambda t: {'type': 'paragraph', 'text': t}
base = json.loads((FIX / 'webquilt' / 'quilt-post.json').read_text(encoding='utf-8'))
def make_post(rkey, title, blocks):
    p = copy.deepcopy(base)
    p['uri'] = f'at://{AUTHOR}/{DOC}/{rkey}'; p['cid'] = f'bafyrei{rkey}post'
    p['value']['title'] = title; p['value']['path'] = f'/{rkey}'
    p['value']['content']['blocks'] = blocks
    return p
POST = make_post('polls', 'Two polls', [para('A poll about drinks.'), block(CAFE, '3n6poll', TEA), para('And one about the walk.'), block(CAFE, '3n6poll', DAY)])
CLOSED = make_post('closed', 'A closed poll', [para('This one is over.'), block(CAFE, '3n6poll', {**TEA, 'closed': True})])
COPIED = make_post('copied', 'A copy', [para('A copy of the poll from another account.'), block(PYX, '3n6copy', TEA)])
records = {}
def put(uri, cid, value):
    _, _, rest = uri.partition('at://'); did, coll, rkey = rest.split('/'); records[(did, coll, rkey)] = (cid, value)
for p in (POST, CLOSED, COPIED): put(p['uri'], p['cid'], p['value'])
pubs = json.loads((FIX / 'webquilt' / 'publications.json').read_text(encoding='utf-8'))
put(pubs['mine']['uri'], pubs['mine']['cid'], pubs['mine']['value'])
for (did, rkey), (cid, value) in PATCHES.items(): put(f'at://{did}/ing.dasl.masl/{rkey}', cid, value)
FP_TEA, FP_DAY = fingerprint(TEA), fingerprint(DAY)
FP_OLD = fingerprint({**TEA, 'question': 'Tea or coffee, really?'})
def vrec(did, rkey, subject, place, fp, choice, at='2026-12-20T10:00:00.000Z'):
    return {'uri': f'at://{did}/{VOTE}/{rkey}', 'cid': 'bafyreivoteaaaaaaaaaaaaaaaa', 'value': {'$type': VOTE, 'subject': subject, 'poll': place, 'fingerprint': fp, 'choice': choice, 'createdAt': at}}
VOTES0 = {
    PYX: [vrec(PYX, 'p1', POST['uri'], 1, FP_TEA, 0, '2026-12-20T09:00:00.000Z'), vrec(PYX, 'p2', POST['uri'], 1, FP_TEA, 1, '2026-12-20T11:00:00.000Z'),   # newest: Coffee
          vrec(PYX, 'p3', CLOSED['uri'], 1, FP_TEA, 0)],
    CAFE: [vrec(CAFE, 'c1', POST['uri'], 1, FP_TEA, 0), vrec(CAFE, 'c2', POST['uri'], 1, FP_OLD, 2), vrec(CAFE, 'c3', CLOSED['uri'], 1, FP_TEA, 0)],
}
votes = {}
writes = []
def reset():
    votes.clear(); votes.update({k: [copy.deepcopy(x) for x in v] for k, v in VOTES0.items()}); writes.clear()
reset()

# ---- Raku, bundled; its servers; the loader replica ----
COPY = W / 'raku'
if COPY.exists(): shutil.rmtree(COPY)
shutil.copytree(RAKU_SRC, COPY, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist', 'shots'), symlinks=True)
os.symlink(RAKU_SRC / 'node_modules', COPY / 'node_modules')
site = W / 'site' / 'assets'; site.mkdir(parents=True, exist_ok=True)
esbuild = shutil.which('esbuild') or str(RAKU_SRC / 'node_modules' / '.bin' / 'esbuild')
if not os.path.exists(esbuild): esbuild = '/opt/npm-tools/node_modules/.bin/esbuild'
env = {**os.environ, 'NODE_PATH': f"{RAKU_SRC / 'node_modules'}:/opt/npm-tools/node_modules"}
subprocess.run([esbuild, str(COPY / 'src' / 'main.js'), '--bundle', '--format=esm', f'--outdir={site}', '--log-level=error', '--loader:.woff2=file',
                f'--alias:@atproto/oauth-client-browser={COPY / "test" / "browser" / "oauth-standin.js"}', "--define:__RAKU_BUILD__=\"test-1\""],
               check=True, env=env, cwd=str(COPY))
servers = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'servers.mjs'), str(W), str(COPY)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
replica = subprocess.Popen(['node', str(COPY / 'test' / 'browser' / 'loader-replica.mjs'), str(TLS), '80'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
time.sleep(1.5)

state = {'fail_put': False}
def grant_allows(scope, coll): return coll in scope or 'transition:generic' in scope
def route(r):
    url = r.request.url
    u = urlparse(url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    by_handle = {v: k for k, v in HANDLES.items()}
    if u.hostname == 'plc.directory':
        did = u.path.strip('/')
        if did not in HANDLES: return js({'message': 'not found'}, 404)
        return js({'id': did, 'alsoKnownAs': [f'at://{HANDLES[did]}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': PDS}]})
    if u.hostname == 'public.api.bsky.app':
        if u.path.endswith('resolveHandle'):
            did = by_handle.get(q.get('handle'))
            return js({'did': did}) if did else js({'error': 'InvalidRequest'}, 400)
        prof = lambda d: {'did': d, 'handle': HANDLES.get(d, 'handle.invalid'), 'displayName': HANDLES.get(d, 'x').split('.')[0].title(), 'labels': []}
        if u.path.endswith('getProfiles'): return js({'profiles': [prof(d) for d in parse_qs(u.query).get('actors', [])]})
        if u.path.endswith('getProfile'): return js(prof(q.get('actor')))
        return js({})
    if u.hostname == 'cdn.bsky.app':
        b = io.BytesIO(); Image.new('RGB', (8, 8), (63, 184, 168)).save(b, 'PNG')
        return r.fulfill(status=200, headers={**cors, 'content-type': 'image/png'}, body=b.getvalue())
    if u.hostname == 'lexicographer.space':
        return js({'version': 1, 'salt': 'x', 'accounts': [], 'tiles': []})
    if u.hostname == 'relay1.us-east.bsky.network':
        if u.path.endswith('listReposByCollection') and q.get('collection') == VOTE:
            return js({'repos': [{'did': d} for d, v in votes.items() if v]})
        return js({'repos': []})
    if u.hostname == 'pds.fakepds.net':
        repo = q.get('repo') or q.get('did'); repo = by_handle.get(repo, repo)
        if u.path.endswith('putRecord'):
            body = json.loads(r.request.post_data or '{}'); scope = q.get('standin_scope', '')
            writes.append(('put', q.get('standin_did'), body))
            if state['fail_put']: return js({'error': 'InternalServerError', 'message': 'The server answered 502'}, 502)
            if not grant_allows(scope, body.get('collection')): return js({'error': 'ScopeMissingError', 'message': 'Missing required scope'}, 403)
            if body.get('collection') == VOTE:
                lst = [x for x in votes.get(body['repo'], []) if not x['uri'].endswith('/' + body['rkey'])]
                lst.append({'uri': f"at://{body['repo']}/{VOTE}/{body['rkey']}", 'cid': 'bafyreiwrittenaaaaaaaaaaaa', 'value': body['record']})
                votes[body['repo']] = lst
            return js({'uri': f"at://{body['repo']}/{body['collection']}/{body['rkey']}", 'cid': 'bafyreiwrittenaaaaaaaaaaaa'})
        if u.path.endswith('deleteRecord'):
            body = json.loads(r.request.post_data or '{}'); scope = q.get('standin_scope', '')
            writes.append(('del', q.get('standin_did'), body))
            if not grant_allows(scope, body.get('collection')): return js({'error': 'ScopeMissingError', 'message': 'Missing required scope'}, 403)
            votes[body['repo']] = [x for x in votes.get(body['repo'], []) if not x['uri'].endswith('/' + body['rkey'])]
            return js({})
        if u.path.endswith('getRecord'):
            got = records.get((repo, q.get('collection'), q.get('rkey')))
            if not got: return js({'error': 'RecordNotFound'}, 400)
            return js({'uri': f"at://{repo}/{q.get('collection')}/{q.get('rkey')}", 'cid': got[0], 'value': got[1]})
        if u.path.endswith('listRecords'):
            if q.get('collection') == VOTE: return js({'records': votes.get(repo, [])})
            return js({'records': [{'uri': f'at://{d}/{c}/{k}', 'cid': v[0], 'value': v[1]} for (d, c, k), v in records.items() if d == repo and c == q.get('collection')]})
        if u.path.endswith('getBlob'):
            bb = blobs.get((repo, q.get('cid')))
            if bb is None: return r.fulfill(status=404, headers=cors, body='')
            return r.fulfill(status=200, headers={**cors, 'content-type': 'application/octet-stream'}, body=bb)
    r.fulfill(status=404, headers=cors, body='')

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond)))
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
def section(name, fn):
    try: fn()
    except Exception as e: check(f'{name}: ran to the end', False, f'stopped: {str(e).splitlines()[0][:160]}')
def seed(accounts, scopes, extra=''):
    acc = [{'did': d, 'handle': HANDLES[d]} for d in accounts]
    sess = {d: {'scope': s} for d, s in scopes.items()}
    return (f"try {{ if (!sessionStorage.getItem('seeded')) {{ localStorage.setItem('raku-accounts', {json.dumps(json.dumps(acc))});"
            f" localStorage.setItem('raku-account', {json.dumps(json.dumps(accounts[0] if accounts else None))});"
            f" localStorage.setItem('standin-sessions', {json.dumps(json.dumps(sess))}); {extra} sessionStorage.setItem('seeded', '1'); }} }} catch {{}}")

F = '.pane.front'
PALETTE = """(n) => { const p = document.createElement('span'); p.hidden = true; document.body.append(p); p.style.color = `var(${n})`;
  const c = getComputedStyle(p).color; p.remove(); return c; }"""
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1'])
        def new_ctx(scheme='dark', init='', height=1000):
            c = b.new_context(viewport={'width': 1280, 'height': height}, color_scheme=scheme)
            if init: c.add_init_script(init)
            for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                         'https://cdn.bsky.app/**', 'https://appmosphe.re/**', 'https://typeahead.waow.tech/**', 'https://relay1.us-east.bsky.network/**']:
                c.route(host, route)
            return c
        def poll_frames(page):
            """Each poll's own frame (inside the loader's frame, inside the article), in page order."""
            out = []
            for f in page.frames:
                pf = f.parent_frame
                if not pf or '.tiles.lex.localhost' not in (urlparse(f.url).hostname or '') or '.tiles.lex.localhost' not in (urlparse(pf.url).hostname or ''): continue
                try:
                    if not f.evaluate("!!document.getElementById('ap-root')"): continue
                    top = pf.frame_element().evaluate("e => e.getBoundingClientRect().top + window.scrollY")
                    seam = pf.frame_element().evaluate("e => !!e.closest('.wq-seam')")
                except Exception: continue
                out.append((top, seam, f))
            return [(s, f) for _, s, f in sorted(out, key=lambda x: x[0])]
        def go(page, post):
            page.goto(RAKU + '?loader=' + LOADER + '#t=' + quote(post['uri'], safe='') + '&a=0')
        def shown(f):
            return f.evaluate("[...document.querySelectorAll('.ap-vote')].map(b => [b.querySelector('.ap-label').textContent, b.querySelector('.ap-count')?.textContent ?? null, b.getAttribute('aria-pressed') === 'true'])")
        def click(f, i): f.evaluate(f"document.querySelector('.ap-vote[data-ap-index=\"{i}\"]').click()")
        def vote_writes(kind=None): return [w for w in writes if (kind is None or w[0] == kind) and w[2].get('collection') == VOTE]
        K1 = vkey(POST['uri'], 1, FP_TEA); K2 = vkey(POST['uri'], 2, FP_DAY)

        # ======== signed in: seamless, the counts, voting, changing, taking back; the second poll ========
        def sec_signed_in(scheme):
            reset()
            ctx = new_ctx(scheme, seed([ME], {ME: FULL})); page = ctx.new_page(); errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            go(page, POST)
            frames = wait_for(lambda: (lambda x: x if len(x) == 2 else None)(poll_frames(page)), 25, page=page)
            if scheme == 'dark':
                check('two polls in the article, each in its own frame, with no card (seamless)', frames and all(s for s, _ in frames) and not page.query_selector(f'{F} .wq-view .tp-card'))
            f1, f2 = frames[0][1], frames[1][1]
            got = wait_for(lambda: (lambda s: s if s[0][1] == '1' else None)(shown(f1)), 15, page=page)
            if scheme == 'dark':
                check('the counts arrive: each account once, its newest vote; a vote for the old wording left out', got == [['Tea', '1', False], ['Coffee', '1', False], ['Both', '0', False]], str(got))
                check('...the second poll has its own counts (none)', wait_for(lambda: shown(f2) == [['Saturday', '0', False], ['Sunday', '0', False]], 10, page=page), str(shown(f2)))
                check('...the public line, in the owner\'s words', 'Votes are kept on your public atproto account' in f1.inner_text('.ap-public'))
            pal = page.evaluate(PALETTE, '--glaze-btn')
            check(f"Raku's colours inside the poll ({scheme})", f1.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--wq-color-accent').trim()") == pal and f1.evaluate("document.documentElement.dataset.host") == 'seamless')
            seam_h = lambda: page.evaluate(f"(() => {{ const s = document.querySelectorAll('{F} .wq-seam')[0]; return s ? Math.round(s.getBoundingClientRect().height) : -1; }})()")
            root_h = lambda: f1.evaluate("Math.ceil(document.getElementById('ap-root').getBoundingClientRect().height)")
            check(f'the frame follows the height the poll reports ({scheme})', wait_for(lambda: abs(seam_h() - max(160, root_h())) <= 1, 10, page=page), f'{seam_h()} vs {root_h()}')
            page.screenshot(path=str(OUT / f'poll-{scheme}.png'))
            if scheme != 'dark': ctx.close(); return
            # a vote
            click(f1, 1)
            put = wait_for(lambda: vote_writes('put'), 10, page=page)
            check('a choice is saved at once, as the signed-in account', put and put[0][1] == ME)
            body = put[0][2] if put else {}
            check('...a cafe.thunderbird.tile.vote record under its key (article, place, fingerprint)', body.get('rkey') == K1 and body.get('repo') == ME, f"{body.get('rkey')} vs {K1}")
            rec = body.get('record', {})
            check('...the record as the lexicon has it', {k: rec.get(k) for k in ['$type', 'subject', 'poll', 'fingerprint', 'choice']} == {'$type': VOTE, 'subject': POST['uri'], 'poll': 1, 'fingerprint': FP_TEA, 'choice': 1} and isinstance(rec.get('createdAt'), str), str(rec))
            check('...the counts and "Your vote" follow', wait_for(lambda: shown(f1) == [['Tea', '1', False], ['Coffee', '2', True], ['Both', '0', False]], 10, page=page), str(shown(f1)))
            page.screenshot(path=str(OUT / 'poll-voted-dark.png'))
            # changing it
            click(f1, 2)
            check('another choice overwrites the same record', wait_for(lambda: [w[2]['rkey'] for w in vote_writes('put')] == [K1, K1] and vote_writes('put')[1][2]['record']['choice'] == 2, 10, page=page))
            check('...the counts move', wait_for(lambda: shown(f1) == [['Tea', '1', False], ['Coffee', '1', False], ['Both', '1', True]], 10, page=page), str(shown(f1)))
            # taking it back
            f1.evaluate("document.querySelector('.ap-undo').click()")
            check('"Take back my vote" deletes the record', wait_for(lambda: [w[2]['rkey'] for w in vote_writes('del')] == [K1], 10, page=page), str(vote_writes('del')))
            check('...no mark, and the count goes', wait_for(lambda: shown(f1) == [['Tea', '1', False], ['Coffee', '1', False], ['Both', '0', False]], 10, page=page), str(shown(f1)))
            # the second poll
            click(f2, 1)
            p2 = wait_for(lambda: [w for w in vote_writes('put') if w[2]['record']['poll'] == 2], 10, page=page)
            check('the second poll in the same article votes as poll 2, under its own key', p2 and p2[0][2]['rkey'] == K2 and p2[0][2]['record']['fingerprint'] == FP_DAY)
            # a save that fails
            state['fail_put'] = True
            click(f1, 0)
            check("a save that fails: the poll says so and puts it back", wait_for(lambda: f1.inner_text('.ap-note-line') == 'Couldn’t save your vote. Try again.' and not any(s[2] for s in shown(f1)), 10, page=page), f1.inner_text('.ap-note-line'))
            state['fail_put'] = False
            # the look changed while the poll runs (round 3 live test): it takes the new colours, keeping its counts
            page.click('.account-btn'); page.wait_for_selector('.account-menu:not([hidden])')
            page.click('[data-focus-key="look-light"]')
            page.keyboard.press('Escape')
            light = {k: page.evaluate(PALETTE, v) for k, v in {'accent': '--glaze-btn', 'text': '--text'}.items()}
            got = wait_for(lambda: (lambda g: g if g['accent'] == light['accent'] and g['text'] == light['text'] else None)(
                f1.evaluate("({ accent: getComputedStyle(document.documentElement).getPropertyValue('--wq-color-accent').trim(), text: getComputedStyle(document.querySelector('.ap-q')).color })")), 10, page=page)
            check('the look changed to Light while the poll runs: it takes the light colours at once', got and page.evaluate("document.documentElement.dataset.look") == 'light', f'{got} vs {light}')
            check('...and keeps its counts and your vote', shown(f1)[1:] == [['Coffee', '1', False], ['Both', '0', False]] and shown(f1)[0][1] is not None, str(shown(f1)))
            page.screenshot(path=str(OUT / 'poll-look-changed-light.png'))
            check("Raku's own page stays where it was; no errors", page.url.startswith(RAKU) and not errs, str(errs))
            ctx.close()
        for scheme in ['dark', 'light']: section(f'signed in ({scheme})', lambda: sec_signed_in(scheme))

        # ======== closed ========
        def sec_closed():
            reset()
            ctx = new_ctx('dark', seed([ME], {ME: FULL})); page = ctx.new_page()
            go(page, CLOSED)
            fr = wait_for(lambda: poll_frames(page), 25, page=page)
            f = fr[0][1] if fr else None
            got = wait_for(lambda: (lambda s: s if s and s[0][1] == '2' else None)(shown(f)), 15, page=page) if f else None
            check('closed: "Closed", the final counts', got and f.evaluate("document.querySelector('.ap-closed').textContent") == 'Closed' and f.evaluate("document.querySelector('.ap-tally').textContent") == 'Final count: 2 votes', str(got))
            check('...the closed line, in the owner\'s words', f and f.inner_text('.ap-public') == 'The poll is now closed, thank you for voting.')
            f.evaluate("for (const b of document.querySelectorAll('.ap-vote')) { b.disabled = false; } document.querySelector('.ap-vote').click()")
            time.sleep(1.5)
            check('...even a vote sent anyway saves nothing', not vote_writes(), str(writes))
            ctx.close()
        section('closed', sec_closed)

        # ======== signed out: "Sign in to vote", then the vote ========
        def sec_signed_out():
            reset()
            ctx = new_ctx('dark'); page = ctx.new_page()
            go(page, POST)
            fr = wait_for(lambda: (lambda x: x if len(x) == 2 else None)(poll_frames(page)), 25, page=page)
            f = fr[0][1]
            check('signed out: the counts show', wait_for(lambda: shown(f)[1][1] == '1', 15, page=page), str(shown(f)))
            check('...and the line to sign in', f.inner_text('.ap-signin') == 'Choose an answer to sign in and vote.')
            click(f, 2)
            page.wait_for_selector('.rk-dialog h2', timeout=10000)
            check('a choice opens "Sign in to vote", the permission line naming voting',
                  page.inner_text('.rk-dialog h2') == 'Sign in to vote' and 'voting in polls in articles' in page.inner_text('.rk-dialog .rk-details') and not vote_writes())
            page.screenshot(path=str(OUT / 'poll-signin-dark.png'))
            page.fill('.rk-dialog .signin-handle', ME_H)
            with ctx.expect_page() as pop: page.click('.rk-dialog .signin-row button.primary')
            put = wait_for(lambda: vote_writes('put'), 15, page=page)
            check('signing in casts the vote, with no second tap', put and put[0][1] == ME and put[0][2]['record']['choice'] == 2 and page.is_hidden('.rk-dialog'), str(put))
            check('...the poll shows it as yours', wait_for(lambda: shown(f)[2] == ['Both', '1', True], 10, page=page), str(shown(f)))
            ctx.close()
        section('signed out', sec_signed_out)

        # ======== a sign-in from before votes: "Sign in again to vote" ========
        def sec_again():
            reset()
            ctx = new_ctx('dark', seed([ME], {ME: OLD})); page = ctx.new_page()
            go(page, POST)
            fr = wait_for(lambda: (lambda x: x if len(x) == 2 else None)(poll_frames(page)), 25, page=page)
            f = fr[0][1]
            wait_for(lambda: shown(f)[1][1] == '1', 15, page=page)
            click(f, 0)
            page.wait_for_selector('.rk-dialog h2', timeout=10000)
            check('a sign-in from before votes: "Sign in again to vote", the handle filled in, nothing saved yet',
                  page.inner_text('.rk-dialog h2') == 'Sign in again to vote' and page.input_value('.rk-dialog .signin-handle') == ME_H and not vote_writes())
            with ctx.expect_page() as pop: page.click('.rk-dialog .signin-row button.primary')
            put = wait_for(lambda: vote_writes('put'), 15, page=page)
            check('...approved: the vote is cast', put and put[0][2]['record']['choice'] == 0 and put[0][2]['rkey'] == K1, str(put))
            ctx.close()
        section('signing in again', sec_again)

        # ======== a copy from another account: the card, nothing saved ========
        def sec_copy():
            reset()
            ctx = new_ctx('dark', seed([ME], {ME: FULL})); page = ctx.new_page()
            go(page, COPIED)
            card = f'{F} .wq-view .tp-card'
            ok = wait_for(lambda: page.is_visible(f'{card} .tp-play'), 20, page=page)
            check('a copy republished under another account keeps the card with Play here', ok and not page.query_selector(f'{F} .wq-seam'))
            page.click(f'{card} .tp-play')
            fr = wait_for(lambda: poll_frames(page), 20, page=page)
            f = fr[0][1] if fr else None
            check('...played, it draws itself', f and wait_for(lambda: len(shown(f)) == 3, 10, page=page))
            check('...but gets no counts', f and all(s[1] is None for s in shown(f)), str(shown(f) if f else ''))
            if f: click(f, 1)
            time.sleep(1.5)
            check('...and a vote from it is never saved', not vote_writes() and not page.query_selector('.rk-dialog:not([hidden]) h2'), str(writes))
            ctx.close()
        section('a copy', sec_copy)

        # ======== "Start tiles in articles" off: the card, Play here, voting ========
        def sec_switched_off():
            reset()
            ctx = new_ctx('dark', seed([ME], {ME: FULL}) + "try { localStorage.setItem('raku-article-tiles', 'off'); } catch {}"); page = ctx.new_page()
            go(page, POST)
            card = f'{F} .wq-view .tp-card'
            ok = wait_for(lambda: page.is_visible(f'{card} .tp-play'), 20, page=page)
            check('switched off: the poll\'s card with Play here', ok and not page.query_selector(f'{F} .wq-seam') and page.inner_text(f'{card} .card-title') == 'Article Poll')
            page.click(f'{card} .tp-play')
            fr = wait_for(lambda: poll_frames(page), 20, page=page)
            f = fr[0][1] if fr else None
            check('...played in its card: the counts', f and wait_for(lambda: shown(f)[1][1] == '1', 15, page=page), str(shown(f) if f else ''))
            if f: click(f, 0)
            put = wait_for(lambda: vote_writes('put'), 10, page=page)
            check('...and voting works there too', put and put[0][2]['rkey'] == K1)
            ctx.close()
        section('switched off', sec_switched_off)
        b.close()
finally:
    servers.terminate(); replica.terminate()

bad = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(bad)} of {len(results)} checks passed', flush=True)
sys.exit(1 if bad else 0)
