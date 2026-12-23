# Comments on tile posts (claude/raku-comments-plan.md, CM1 to CM9; the approved mockup
# C:\thunderbird-cafe\docs\raku-comments-mockup.html), browser checks in the chat sandbox: the speech bubble in the row's
# first slot with its count (none at zero; a hidden account's comments left out and not even read); the bubble on Tile
# posts opening the post's page and going to the box (the glow, the cursor in it); the comments under a post's page
# (oldest first, name, @handle, time, the words as plain text, "No comments yet.", "Reading comments…"); the first 20
# then "Show more comments"; writing one (the counter in graphemes, Post comment off while empty or over 300, shown at
# once with "Posting…", the record written to the current account; still there after a reload; the count on the list);
# a failed post (taken back out, the words kept, the line); deleting your own (⋯ only on yours, the in-place question,
# Cancel, Delete, the count dropping; a failed delete's note); a post whose tile was revised keeping its comments;
# signed out (the dashed panel, "Sign in to comment", then the box with the cursor in it); a sign-in from before
# comments ("Sign in again to comment" on posting, then the kept words posted; refused: a line says so); signing in in
# this tab (the kept words posted on the way back); the light look and the phone.
# Everything outside is a Playwright route; the sign-in is the stand-in (test/browser/oauth-standin.js). Tiles don't run
# (screens only).
# Usage: python3 test/browser/check_comments.py <work folder>   (servers.mjs already running on 127.0.0.1:5180)
import hashlib, io, json, re, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs, quote
from PIL import Image
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1])
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
POST = 'cafe.thunderbird.tile.post'
LIKE = 'cafe.thunderbird.tile.like'
CMT = 'cafe.thunderbird.tile.comment'
T = 'did:plc:6vxjigxrqizmbo56gojxico3'; T_H = 'thunderbird.cafe'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_H = 'pyxorium.com'
WN = 'did:plc:joer5rzmwgec3dkr4srfmq45'; WN_H = 'thunderbirdwine.bsky.social'
C = 'did:plc:ro563p5faldqu44apudq44k4'; C_H = 'colorado.atprotocol.space'
H = 'did:plc:hiddenaaaaaaaaaaaaaaaaaa'; H_H = 'hidden.fakepds.net'
HANDLES = {T: T_H, P: P_H, WN: WN_H, C: C_H, H: H_H}
PDS = 'https://pds.fakepds.net'
SALT = 'lexicographer.space hide list v1'
FULL = 'repo?collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.sevenup.match&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.tile.comment&collection=cafe.thunderbird.tile.vote&collection=cafe.thunderbird.cosmicjunkyard.run&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.contagion.game&collection=cafe.thunderbird.shipcaptaincrew.game rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=*'
OLD = FULL.replace('&collection=cafe.thunderbird.tile.comment', '')
PROMISE = "Signing in lets Raku save your match results, paused matches and game runs, your block worlds (public or private) and your private tiles, open private worlds and tiles friends share with you, show you in rooms and game lounges, bring your rpg.actor character into games, post tiles from your accounts, heart and comment on tile posts, and vote in polls in articles."
WRITE_FAILED = 'Couldn’t post your comment: your account’s server didn’t answer. Your words are kept; press Post comment to try again.'

blobs = {}
def cid_for(data):
    c = 'bafkrei' + hashlib.sha256(data).hexdigest()[:52]; blobs[c] = data; return c
def png(color, size=(640, 360)):
    b = io.BytesIO(); Image.new('RGB', size, color).save(b, 'PNG'); return b.getvalue()
def tile(name, color):
    page = f'<!doctype html><h1>{name}</h1>'.encode(); banner = png(color)
    res = {'/': {'src': {'$type': 'blob', 'ref': {'$link': cid_for(page)}, 'mimeType': 'text/html', 'size': len(page)}, 'content-type': 'text/html'},
           '/banner.png': {'src': {'$type': 'blob', 'ref': {'$link': cid_for(banner)}, 'mimeType': 'image/png', 'size': len(banner)}, 'content-type': 'image/png'}}
    return {'$type': 'ing.dasl.masl', 'cid': 'bafyreimanifest', 'tile': {'name': name, 'description': name, 'resources': res, 'screenshots': [{'src': '/banner.png'}]}, 'createdAt': '2026-11-01T10:00:00Z'}
b32 = lambda s: s.replace('0', 'a').replace('1', 'b').replace('8', 'c').replace('9', 'd')
TCID = lambda rkey: 'bafyreitile' + b32(hashlib.sha256(rkey.encode()).hexdigest()[:40])
PCID = lambda rkey: 'bafyreipost' + b32(hashlib.sha256(rkey.encode()).hexdigest()[:40])
TILES = {(T, 'maze'): tile('The Escher maze', (60, 160, 150)), (P, 'cube'): tile('Cube', (90, 60, 160))}
NOW = time.time()
def iso(h): return time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime(NOW - h * 3600))
def tpost(did, rkey, text, h, tdid, trkey, tcid=None):
    return {'uri': f'at://{did}/{POST}/{rkey}', 'cid': PCID(rkey), 'value': {'$type': POST, 'tile': {'uri': f'at://{tdid}/ing.dasl.masl/{trkey}', 'cid': tcid or TCID(trkey)}, 'text': text, 'createdAt': iso(h)}}
POSTS = {T: [tpost(T, '3mza1', 'The maze, from thunderbird.cafe', 1, T, 'maze'),
             tpost(T, '3mza2', 'An older post: its tile has since been revised', 6, T, 'maze', tcid='bafyreioldversionaaaaaaaaaaaaaaaaaaaaaaaaaaaa')],
         P: [tpost(P, '3mzp1', 'A cube from pyxorium', 2, P, 'cube'), tpost(P, '3mzp2', 'Nobody has commented on this one', 3, T, 'maze')]}
U1 = f'at://{T}/{POST}/3mza1'; U2 = f'at://{P}/{POST}/3mzp1'; U3 = f'at://{P}/{POST}/3mzp2'; U4 = f'at://{T}/{POST}/3mza2'
RK = {U1: '3mza1', U2: '3mzp1', U3: '3mzp2', U4: '3mza2'}
def comment(did, rkey, uri, text, h):
    return {'uri': f'at://{did}/{CMT}/{rkey}', 'cid': 'bafyreicomment' + b32(hashlib.sha256(rkey.encode()).hexdigest()[:30]),
            'value': {'$type': CMT, 'subject': {'uri': uri, 'cid': PCID(RK[uri])}, 'text': text, 'createdAt': iso(h)}}
# On the maze post (U1): C twice and P once, oldest first C, P, C; H (hidden) once. On the cube post (U2): 24 from C and
# WN (more than 20). On the revised post (U4): one from P. U3: none.
COMMENTS0 = {
    C: [comment(C, '3cc1', U1, 'First! The maze looks great.', 5), comment(C, '3cc2', U1, '<b>not bold</b> & plain text', 1.5)]
       + [comment(C, f'3cd{i:02d}'.replace('0', 'a').replace('1', 'b').replace('8', 'c').replace('9', 'd'), U2, f'Cube comment {i + 1}', 30 - i) for i in range(0, 24, 2)],
    P: [comment(P, '3cp1', U1, 'Second, from pyxorium.', 3), comment(P, '3cp2', U4, 'Still here after the tile changed.', 5.5)],
    WN: [comment(WN, f'3ce{i:02d}'.replace('0', 'a').replace('1', 'b').replace('8', 'c').replace('9', 'd'), U2, f'Cube comment {i + 1}', 30 - i) for i in range(1, 24, 2)],
    H: [comment(H, '3ch1', U1, 'From a hidden account', 2)],
}
comments = {k: list(v) for k, v in COMMENTS0.items()}
HIDE_LIST = json.dumps({'version': 1, 'salt': SALT, 'accounts': [hashlib.sha256(f'{SALT}\n{H}'.encode()).hexdigest()], 'tiles': []})
state = {'fail_put': False, 'fail_del': False, 'slow_put': 0, 'slow_read': 0}
writes = []   # ('put'|'del', did, scope, body)

def grant_allows(scope, collection):
    for tok in scope.split():
        m = re.match(r'^(repo)(?::([^?]*))?(?:\?(.*))?$', tok)
        if not m: continue
        names = [m.group(2)] if m.group(2) else parse_qs(m.group(3) or '').get('collection', [])
        if '*' in names or collection in names: return True
    return False

calls = []
def route(r):
    url = r.request.url; calls.append(url)
    u = urlparse(url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    if u.hostname == 'relay1.us-east.bsky.network':
        if q.get('collection') == CMT: return js({'repos': [{'did': d} for d in comments if comments[d]]})
        if q.get('collection') == LIKE: return js({'repos': []})
        return js({'repos': [{'did': d} for d in POSTS]})
    if u.hostname == 'plc.directory':
        did = u.path.strip('/'); hd = HANDLES.get(did)
        if not hd: return js({'message': 'not found'}, 404)
        return js({'id': did, 'alsoKnownAs': [f'at://{hd}'], 'service': [{'id': '#atproto_pds', 'type': 'AtprotoPersonalDataServer', 'serviceEndpoint': PDS}]})
    if u.hostname == 'public.api.bsky.app':
        if u.path.endswith('resolveHandle'):
            did = {v: k for k, v in HANDLES.items()}.get(q.get('handle'))
            return js({'did': did}) if did else js({'error': 'InvalidRequest'}, 400)
        prof = lambda d: {'did': d, 'handle': HANDLES.get(d, 'handle.invalid'), 'displayName': HANDLES.get(d, 'x').split('.')[0].title(), 'labels': []}
        if u.path.endswith('getProfiles'): return js({'profiles': [prof(d) for d in parse_qs(u.query).get('actors', [])]})
        if u.path.endswith('getProfile'): return js(prof(q.get('actor')))
        return js({'error': 'NotFound'}, 404)
    if u.hostname == 'lexicographer.space' and u.path == '/hidden-tiles.json':
        return r.fulfill(status=200, headers={**cors, 'content-type': 'application/json'}, body=HIDE_LIST)
    if u.hostname == 'pds.fakepds.net':
        repo = q.get('repo')
        if u.path.endswith('putRecord'):
            body = json.loads(r.request.post_data or '{}'); scope = q.get('standin_scope', '')
            writes.append(('put', q.get('standin_did'), scope, body))
            if state['slow_put']: time.sleep(state['slow_put'])
            if state['fail_put']: return js({'error': 'InternalServerError', 'message': 'The server answered 502'}, 502)
            if not grant_allows(scope, body.get('collection')): return js({'error': 'ScopeMissingError', 'message': 'Missing required scope'}, 403)
            if body.get('collection') == CMT:
                comments.setdefault(body['repo'], []).append({'uri': f"at://{body['repo']}/{CMT}/{body['rkey']}", 'cid': 'bafyreiwrittenaaaaaaaaaaaa', 'value': body['record']})
            return js({'uri': f"at://{body['repo']}/{body['collection']}/{body['rkey']}", 'cid': 'bafyreiwrittenaaaaaaaaaaaa'})
        if u.path.endswith('deleteRecord'):
            body = json.loads(r.request.post_data or '{}'); scope = q.get('standin_scope', '')
            writes.append(('del', q.get('standin_did'), scope, body))
            if state['fail_del']: return js({'error': 'InternalServerError', 'message': 'The server answered 502'}, 502)
            if not grant_allows(scope, body.get('collection')): return js({'error': 'ScopeMissingError', 'message': 'Missing required scope'}, 403)
            comments[body['repo']] = [x for x in comments.get(body['repo'], []) if not x['uri'].endswith('/' + body['rkey'])]
            return js({})
        if u.path.endswith('listRecords'):
            if q.get('collection') == POST: return js({'records': POSTS.get(repo, [])})
            if q.get('collection') == CMT:
                if state['slow_read']: time.sleep(state['slow_read'])
                return js({'records': comments.get(repo, [])})
            return js({'records': []})
        if u.path.endswith('getRecord'):
            if q.get('collection') == POST:
                rec = next((x for x in POSTS.get(repo, []) if x['uri'].endswith('/' + q.get('rkey', ''))), None)
                return js(rec) if rec else js({'error': 'RecordNotFound'}, 400)
            rec = TILES.get((repo, q.get('rkey')))
            if not rec: return js({'error': 'RecordNotFound'}, 400)
            return js({'uri': f"at://{repo}/ing.dasl.masl/{q['rkey']}", 'cid': TCID(q['rkey']), 'value': rec})
        if u.path.endswith('getBlob'):
            b = blobs.get(q.get('cid'))
            return r.fulfill(status=200 if b else 404, headers={**cors, 'content-type': 'application/octet-stream'}, body=b or b'')
    r.fulfill(status=404, headers=cors, body='')

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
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
def texts(pg, sel): return pg.eval_on_selector_all(sel, 'els => els.map(e => e.textContent.trim())')
POSTS_URL = RAKU + '#t=raku%3Adiscover%2Fposts&a=0'
enc = lambda s: quote(s, safe='')
PAGE = lambda uri: RAKU + f'#t={enc(uri)}&a=0'
def seed(accounts, scopes, extra=''):
    acc = [{'did': d, 'handle': HANDLES[d]} for d in accounts]
    sess = {d: {'scope': s} for d, s in scopes.items()}
    return (f"try {{ if (!sessionStorage.getItem('seeded')) {{ localStorage.setItem('raku-accounts', {json.dumps(json.dumps(acc))});"
            f" localStorage.setItem('raku-account', {json.dumps(json.dumps(accounts[0] if accounts else None))});"
            f" localStorage.setItem('standin-sessions', {json.dumps(json.dumps(sess))}); {extra} sessionStorage.setItem('seeded', '1'); }} }} catch {{}}")
def card(uri): return f'.tile-post[data-uri="{uri}"]'
def bubble(pg, uri):
    return pg.eval_on_selector(f'{card(uri)} .ha-comment .cm-btn', 'b => ({ n: b.querySelector(".cm-count").textContent, label: b.getAttribute("aria-label"), waiting: b.classList.contains("waiting") })')
def rows(pg):
    return pg.eval_on_selector_all('.cm-sec .cm', '''els => els.map(e => ({ name: e.querySelector('.cm-name')?.textContent || '', handle: e.querySelector('.cm-handle').textContent,
      time: e.querySelector('.cm-time').textContent, text: e.querySelector('.cm-text').textContent, html: e.querySelector('.cm-text').innerHTML,
      saving: e.classList.contains('saving'), menu: !!e.querySelector('.cm-menu-btn'), uri: e.dataset.uri }))''')
def head_n(pg): return pg.inner_text('.cm-sec .cm-head-n')
def reset():
    comments.clear(); comments.update({k: list(v) for k, v in COMMENTS0.items()}); writes.clear()
    state.update({'fail_put': False, 'fail_del': False, 'slow_put': 0, 'slow_read': 0})

with sync_playwright() as pw:
    b = pw.chromium.launch()
    def new_ctx(init='', **kw):
        ctx = b.new_context(**({'viewport': {'width': 1400, 'height': 900}, 'color_scheme': 'dark'} | kw))
        for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                     'https://cdn.bsky.app/**', 'https://relay1.us-east.bsky.network/**', 'https://typeahead.waow.tech/**', 'https://appmosphe.re/**']:
            ctx.route(host, route)
        if init: ctx.add_init_script(init)
        return ctx
    errors = []
    def watch(pg): pg.on('pageerror', lambda e: errors.append(str(e))); return pg
    def open_posts(ctx):
        pg = watch(ctx.new_page())
        pg.goto(POSTS_URL); pg.wait_for_selector('.discover')
        wait_for(lambda: len(pg.query_selector_all('.tile-post')) == 4, page=pg)
        return pg
    def open_page(ctx, uri):
        pg = watch(ctx.new_page())
        pg.goto(PAGE(uri)); pg.wait_for_selector('.tpp-head')
        wait_for(lambda: pg.query_selector('.cm-sec') and pg.is_hidden('.cm-sec .cm-reading'), page=pg)
        return pg

    # ---- Tile posts, signed in as thunderbird.cafe ----
    ctx = new_ctx(seed([T], {T: FULL}))
    page = open_posts(ctx)
    wait_for(lambda: not bubble(page, U1)['waiting'], page=page)
    check('every post has the speech bubble in the row\'s first slot', all(page.eval_on_selector(card(u), 'c => { const s = c.querySelectorAll(".ha-row > *"); return s[0].classList.contains("ha-comment") && !!s[0].querySelector(".cm-btn svg") && s[0].getAttribute("aria-hidden") === null; }') for u in (U1, U2, U3, U4)))
    check('counts: the hidden account\'s comment left out, none at zero', [bubble(page, u)['n'] for u in (U1, U2, U3, U4)] == ['3', '24', '', '1'], str([bubble(page, u) for u in (U1, U2, U3, U4)]))
    check("...a hidden account's comments aren't even read", not any('listRecords' in c and enc(H) in c and CMT in c for c in calls))
    check('...the words for screen readers', bubble(page, U1)['label'] == 'Comment (3 comments)' and bubble(page, U4)['label'] == 'Comment (1 comment)' and bubble(page, U3)['label'] == 'Comment', str(bubble(page, U1)))
    check('...the heart and Share stay where they were', all(page.eval_on_selector(card(u), 'c => !!c.querySelector(".ha-heart .ht-btn") && !!c.querySelector(".ha-share .ps-btn")') for u in (U1, U2)))
    page.screenshot(path=str(OUT / 'c-list-dark.png'))
    # the bubble on Tile posts: the post's page, down to the box
    page.evaluate('''() => { window.__cmFlash = false; new MutationObserver((ms) => { for (const m of ms) if (m.target.classList && m.target.classList.contains('cm-flash')) window.__cmFlash = true; })
      .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] }); }''')
    page.click(f'{card(U1)} .cm-btn')
    page.wait_for_selector('.tpp-head')
    went = wait_for(lambda: page.evaluate('document.activeElement && document.activeElement.classList.contains("cm-words")'), page=page)
    check('the bubble opens the post\'s page and goes to the box: the cursor in it', went and enc(U1) in page.url, page.url)
    check('...with a short glow', page.evaluate('window.__cmFlash === true'))
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / 'c-to-box.png'))
    check('...and the box is on screen', page.eval_on_selector('.cm-box', 'b => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }'))
    # the comments under the page
    rs = rows(page)
    check('the page: "Comments 3", oldest first, the hidden account\'s left out', page.inner_text('.cm-sec .cm-head').startswith('Comments') and head_n(page) == '3'
          and [r['text'] for r in rs] == ['First! The maze looks great.', 'Second, from pyxorium.', '<b>not bold</b> & plain text'], str([r['text'] for r in rs]))
    check('...each row: name, @handle, time', [(r['name'], r['handle']) for r in rs] == [('Colorado', '@' + C_H), ('Pyxorium', '@' + P_H), ('Colorado', '@' + C_H)]
          and [r['time'] for r in rs] == ['5h', '3h', '1h'], str([(r['name'], r['handle'], r['time']) for r in rs]))
    check('...the words as plain text, never HTML', rs[2]['html'] == '&lt;b&gt;not bold&lt;/b&gt; &amp; plain text' and not page.query_selector('.cm-text b'))
    check('...no ⋯ on others\' comments', not any(r['menu'] for r in rs))
    check('...signed in: the box shows, not the signed-out panel; no reading line, no empty line, no Show more',
          page.is_visible('.cm-box') and page.is_hidden('.cm-out') and page.is_hidden('.cm-reading') and page.is_hidden('.cm-empty') and page.is_hidden('.cm-more') and page.is_hidden('.cm-warn'))
    check('..."Comment as @thunderbird.cafe", 0 / 300, Post comment off while empty',
          page.inner_text('.cm-as') == 'Comment as @thunderbird.cafe' and page.inner_text('.cm-box .wp-count') == '0 / 300' and page.is_disabled('.cm-post'))
    # the counter: graphemes; over 300 turns Post off
    page.fill('.cm-words', '👍🏽' * 5)
    check('the counter counts characters as a reader sees them (👍🏽 is one)', page.inner_text('.cm-box .wp-count') == '5 / 300' and page.is_enabled('.cm-post'), page.inner_text('.cm-box .wp-count'))
    page.fill('.cm-words', 'x' * 301)
    check('...over 300: the count marked, Post comment off', page.inner_text('.cm-box .wp-count') == '301 / 300' and page.eval_on_selector('.cm-box .wp-count', 'e => e.classList.contains("over")') and page.is_disabled('.cm-post'))
    page.fill('.cm-words', '   ')
    check('...only spaces: off', page.is_disabled('.cm-post'))
    # posting
    # (a slow route handler holds Playwright back too, so the page notes what it showed while the save was out)
    state['slow_put'] = 1.2
    page.evaluate('''() => { window.__posting = null; new MutationObserver(() => { const l = [...document.querySelectorAll('.cm-sec .cm')].at(-1);
      if (!window.__posting && l && l.classList.contains('saving')) window.__posting = { time: l.querySelector('.cm-time').textContent, text: l.querySelector('.cm-text').textContent,
        box: document.querySelector('.cm-words').value, n: document.querySelector('.cm-head-n').textContent, last: l === document.querySelector('.cm-list').lastElementChild }; })
      .observe(document.querySelector('.cm-sec'), { subtree: true, childList: true, attributes: true, characterData: true }); }''')
    page.fill('.cm-words', 'A new comment from the check.')
    page.click('.cm-post')
    seen = page.evaluate('window.__posting')
    check('posting: shown at once at the bottom, faded with "Posting…", the box emptied, the count 4',
          seen == {'time': 'Posting…', 'text': 'A new comment from the check.', 'box': '', 'n': '4', 'last': True}, str(seen))
    saved = wait_for(lambda: not rows(page)[-1]['saving'], timeout=6, page=page)
    rs = rows(page)
    put = next((x for x in writes if x[0] == 'put'), None)
    rec = put[3].get('record', {}) if put else {}
    check('...then saved: the time "now", the ⋯ on it (yours)', saved and rs[-1]['time'] == 'now' and rs[-1]['menu'], str(rs[-1:]))
    check('...the record: the current account\'s own repo, a TID key, subject (the post and its version), text, createdAt',
          put and put[1] == T and put[3]['repo'] == T and put[3]['collection'] == CMT and re.match(r'^[2-7a-z]{13}$', put[3]['rkey'] or '')
          and rec.get('$type') == CMT and rec.get('subject') == {'uri': U1, 'cid': PCID('3mza1')} and rec.get('text') == 'A new comment from the check.' and set(rec) == {'$type', 'subject', 'text', 'createdAt'},
          json.dumps(put[3] if put else None)[:300])
    state['slow_put'] = 0
    mine = rs[-1]['uri']
    # still there after a reload; the count on Tile posts
    page.reload(); page.wait_for_selector('.tpp-head')
    wait_for(lambda: page.query_selector('.cm-sec') and len(rows(page)) == 4, page=page)
    check('still there after a reload', [r['text'] for r in rows(page)][-1] == 'A new comment from the check.' and head_n(page) == '4', str([r['text'] for r in rows(page)]))
    page.click('.tpp-head .linkish')
    wait_for(lambda: len(page.query_selector_all('.tile-post')) == 4 and bubble(page, U1)['n'] == '4', page=page)
    check('...and Tile posts counts it: 4', bubble(page, U1)['n'] == '4', str(bubble(page, U1)))
    # a failed post
    page.goto(PAGE(U1)); page.wait_for_selector('.tpp-head'); wait_for(lambda: len(rows(page)) == 4, page=page)
    state['fail_put'] = True; writes.clear()
    page.fill('.cm-words', 'This one will fail.')
    page.click('.cm-post')
    failed = wait_for(lambda: page.is_visible('.cm-warn') and len(rows(page)) == 4, page=page)
    check('a failed post: taken back out, the words kept, the line', failed and page.input_value('.cm-words') == 'This one will fail.' and page.inner_text('.cm-warn') == WRITE_FAILED and head_n(page) == '4',
          f"{page.inner_text('.cm-warn')!r} {page.input_value('.cm-words')!r} {len(rows(page))}")
    page.screenshot(path=str(OUT / 'c-failed.png'))
    state['fail_put'] = False
    page.click('.cm-post')
    again = wait_for(lambda: len(rows(page)) == 5 and not rows(page)[-1]['saving'], page=page)
    check('...Post comment again: posted with the kept words, the line gone', again and rows(page)[-1]['text'] == 'This one will fail.' and page.is_hidden('.cm-warn'))
    # deleting your own
    mine_rows = [r for r in rows(page) if r['menu']]
    check('the ⋯ only on your own comments', len(mine_rows) == 2 and all(r['handle'] == '@' + T_H for r in mine_rows), str([(r['handle'], r['menu']) for r in rows(page)]))
    sel = f'.cm[data-uri="{mine}"]'
    page.click(f'{sel} .cm-menu-btn')
    check('...⋯ opens "Delete comment"', page.is_visible(f'{sel} .ps-menu') and page.inner_text(f'{sel} .ps-menu') == 'Delete comment')
    page.click(f'{sel} .cm-del')
    check('...then in place: "Delete this comment? It\'s removed from your account." with Delete and Cancel',
          page.is_visible(f'{sel} .cm-confirm') and page.inner_text(f'{sel} .cm-confirm p') == 'Delete this comment? It’s removed from your account.' and texts(page, f'{sel} .cm-confirm button') == ['Delete', 'Cancel'])
    page.screenshot(path=str(OUT / 'c-confirm.png'))
    page.click(f'{sel} .cm-del-no')
    check('...Cancel: the question goes, nothing deleted', not page.query_selector(f'{sel} .cm-confirm') and not any(x[0] == 'del' for x in writes))
    state['fail_del'] = True
    page.click(f'{sel} .cm-menu-btn'); page.click(f'{sel} .cm-del'); page.click(f'{sel} .cm-del-yes')
    noted = wait_for(lambda: page.query_selector(f'{sel} .cm-note'), page=page)
    check('a failed delete: still there, "Couldn\'t delete your comment. Try again." under it', noted and page.inner_text(f'{sel} .cm-note') == 'Couldn’t delete your comment. Try again.' and head_n(page) == '5')
    state['fail_del'] = False; writes.clear()
    page.click(f'{sel} .cm-menu-btn'); page.click(f'{sel} .cm-del'); page.click(f'{sel} .cm-del-yes')
    deleted = wait_for(lambda: not page.query_selector(sel), page=page)
    d = next((x for x in writes if x[0] == 'del'), None)
    check('Delete: gone, the count drops to 4, that record deleted', deleted and head_n(page) == '4' and d and d[1] == T and d[3] == {'repo': T, 'collection': CMT, 'rkey': mine.rsplit('/', 1)[1]}, str(d))
    # the name opens their tiles
    page.click('.cm-sec .cm:first-child .cm-who')
    check('a commenter\'s name opens their tiles in Raku', wait_for(lambda: enc('raku:tiles/' + C) in page.url or enc('raku:tiles/') in page.url, page=page), page.url)
    check('no page errors (signed in)', not errors, str(errors))
    ctx.close()

    # ---- more than 20; no comments; reading; a revised tile ----
    reset()
    ctx = new_ctx(seed([T], {T: FULL}))
    page = open_page(ctx, U2)
    rs = rows(page)
    check('24 comments: the first 20 (oldest first), then "Show more comments (4)"', len(rs) == 20 and rs[0]['text'] == 'Cube comment 1' and rs[19]['text'] == 'Cube comment 20'
          and page.inner_text('.cm-more') == 'Show more comments (4)' and head_n(page) == '24', f"{len(rs)} {page.inner_text('.cm-more')}")
    page.click('.cm-more')
    check('...Show more: all 24, the button gone', len(rows(page)) == 24 and rows(page)[-1]['text'] == 'Cube comment 24' and page.is_hidden('.cm-more'))
    page.close()
    page = open_page(ctx, U3)
    check('no comments: "No comments yet."', page.is_visible('.cm-empty') and page.inner_text('.cm-empty') == 'No comments yet.' and not rows(page) and head_n(page) == '')
    page.close()
    page = open_page(ctx, U4)
    check('a post whose tile was revised: "This tile can\'t be shown", its comments still shown', wait_for(lambda: page.query_selector('.tp-gone'), page=page)
          and [r['text'] for r in rows(page)] == ['Still here after the tile changed.'], str([r['text'] for r in rows(page)]))
    page.close(); ctx.close()
    # (the slow answer holds Playwright back too: the page notes what it showed while reading)
    ctx = new_ctx(seed([T], {T: FULL}) + ''' window.__reading = null; document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => {
      const r = document.querySelector('.cm-sec .cm-reading');
      if (!window.__reading && r && !r.hidden && getComputedStyle(r).display !== 'none') window.__reading = { text: r.textContent, spin: !!r.querySelector('.tp-spin'),
        rows: document.querySelectorAll('.cm-sec .cm').length, empty: !document.querySelector('.cm-empty').hidden }; })
      .observe(document.body, { subtree: true, childList: true, attributes: true }));''')
    state['slow_read'] = 1.5
    pg = watch(ctx.new_page()); pg.goto(PAGE(U1)); pg.wait_for_selector('.tpp-head')
    wait_for(lambda: pg.evaluate('window.__reading'), timeout=10, page=pg)
    seen = pg.evaluate('window.__reading')
    check('while reading: the spinner and "Reading comments…", no rows, not "No comments yet."', seen == {'text': 'Reading comments…', 'spin': True, 'rows': 0, 'empty': False}, str(seen))
    check('...then the comments', wait_for(lambda: len(rows(pg)) == 3, timeout=15, page=pg))
    state['slow_read'] = 0
    ctx.close()

    # ---- signed out ----
    reset()
    ctx = new_ctx()
    page = open_page(ctx, U1)
    check('signed out: the comments show; in place of the box, the dashed panel', len(rows(page)) == 3 and page.is_hidden('.cm-box') and page.is_visible('.cm-out') and page.is_hidden('.cm-reading')
          and page.inner_text('.cm-out .cm-signin') == 'Sign in to comment' and 'Comments are saved in your own account.' in page.inner_text('.cm-out'))
    page.screenshot(path=str(OUT / 'c-signed-out.png'))
    page.click('.cm-out .cm-signin')
    page.wait_for_selector('.rk-dialog .signin-handle')
    check('..."Sign in to comment", with the lede, the permission line and the promise',
          page.inner_text('.rk-dialog h2') == 'Sign in to comment' and page.inner_text('.rk-dialog .rk-lede') == 'Comments are saved in your own account. Sign in with your atproto account; your Bluesky account works.'
          and 'hearting and commenting on tile posts' in page.inner_text('.rk-dialog .rk-details') and page.inner_text('.rk-dialog .rk-promise') == PROMISE)
    page.screenshot(path=str(OUT / 'c-signin.png'))
    page.fill('.rk-dialog .signin-handle', T_H)
    with ctx.expect_page() as pop: page.click('.rk-dialog .signin-row button.primary')
    boxed = wait_for(lambda: page.is_hidden('.rk-dialog') and page.is_visible('.cm-box') and page.evaluate('document.activeElement && document.activeElement.classList.contains("cm-words")'), timeout=15, page=page)
    check('...once signed in: the box, with the cursor in it; nothing written', boxed and not writes and page.inner_text('.cm-as') == 'Comment as @thunderbird.cafe')
    check('no page errors (signed out)', not errors, str(errors))
    ctx.close()

    # ---- a sign-in from before comments ----
    reset()
    ctx = new_ctx(seed([T], {T: OLD}))
    page = open_page(ctx, U1)
    page.fill('.cm-words', 'Kept through signing in again.')
    page.click('.cm-post')
    page.wait_for_selector('.rk-dialog h2')
    check('an older sign-in: "Sign in again to comment" on posting, the handle filled in, nothing written, the words kept',
          page.inner_text('.rk-dialog h2') == 'Sign in again to comment' and page.input_value('.rk-dialog .signin-handle') == T_H and not writes
          and page.input_value('.cm-words') == 'Kept through signing in again.' and len(rows(page)) == 3 and 'Your words are kept.' in page.inner_text('.rk-dialog .rk-lede'))
    page.screenshot(path=str(OUT / 'c-again.png'))
    with ctx.expect_page() as pop: page.click('.rk-dialog .signin-row button.primary')
    posted = wait_for(lambda: page.is_hidden('.rk-dialog') and len(rows(page)) == 4 and not rows(page)[-1]['saving'], timeout=15, page=page)
    check('...approved again: the kept words posted, with the new grant, the box emptied',
          posted and rows(page)[-1]['text'] == 'Kept through signing in again.' and writes and writes[0][0] == 'put' and CMT in writes[0][2] and page.input_value('.cm-words') == '',
          f"{[r['text'] for r in rows(page)]} {[(x[0], x[2][-80:]) for x in writes[:1]]}")
    ctx.close()
    reset()
    ctx = new_ctx(seed([T], {T: OLD}, "localStorage.setItem('standin-nocomments', '1');"))
    page = open_page(ctx, U1)
    page.fill('.cm-words', 'Not approved.')
    page.click('.cm-post'); page.wait_for_selector('.rk-dialog h2')
    with ctx.expect_page() as pop: page.click('.rk-dialog .signin-row button.primary')
    said = wait_for(lambda: page.is_hidden('.rk-dialog') and page.is_visible('.cm-warn'), timeout=15, page=page)
    check('..."Raku" not approved for comments: nothing written, a line says so, the words kept',
          said and not writes and page.inner_text('.cm-warn') == '“Raku” wasn’t approved, so Raku can’t post comments.' and page.input_value('.cm-words') == 'Not approved.')
    check('no page errors (older sign-in)', not errors, str(errors))
    ctx.close()

    # ---- signing in again in this tab (the small window blocked): the kept words posted on the way back ----
    reset()
    ctx = new_ctx(seed([T], {T: OLD}) + " window.open = () => null;")
    page = open_page(ctx, U1)
    page.fill('.cm-words', 'Posted after a trip in this tab.')
    page.click('.cm-post'); page.wait_for_selector('.rk-dialog h2')
    page.click('.rk-dialog .signin-row button.primary')
    page.wait_for_selector('.signin-blocked')
    check('the small window blocked: "Sign in in this tab instead", saying Raku comes back and posts the comment',
          'Raku comes back to this post and posts your comment.' in page.inner_text('.signin-blocked'))
    page.click('.signin-blocked button:has-text("Sign in in this tab instead")')
    back = wait_for(lambda: page.query_selector('.cm-sec') and any(r['text'] == 'Posted after a trip in this tab.' and not r['saving'] for r in rows(page)), timeout=20, page=page)
    check('...back on the post\'s page, the kept words posted', back and any(x[0] == 'put' and x[3]['record']['text'] == 'Posted after a trip in this tab.' for x in writes) and enc(U1) in page.url,
          f"{page.url} {[r['text'] for r in rows(page)] if page.query_selector('.cm-sec') else 'no section'}")
    ctx.close()

    # ---- the light look and the phone ----
    reset()
    ctx = new_ctx(seed([T], {T: FULL}), color_scheme='light')
    page = open_page(ctx, U1)
    page.fill('.cm-words', 'In the light look.')
    page.screenshot(path=str(OUT / 'c-light.png'), full_page=True)
    col = page.eval_on_selector('.cm-list', 'e => [getComputedStyle(e).backgroundColor, getComputedStyle(document.documentElement).getPropertyValue("--card").trim()]')
    check('light look: the comments on the style\'s own card colour', col[1] != '' and col[0] != 'rgba(0, 0, 0, 0)', str(col))
    ctx.close()
    ctx = new_ctx(seed([T], {T: FULL}), viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
    pg = watch(ctx.new_page()); pg.goto(POSTS_URL); pg.wait_for_selector('.discover')
    wait_for(lambda: len(pg.query_selector_all('.tile-post')) == 4 and bubble(pg, U1)['n'] == '3', page=pg)
    check('phone: the bubble and its count on Tile posts', bubble(pg, U1)['n'] == '3' and pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
    pg.tap(f'{card(U1)} .cm-btn')
    pg.wait_for_selector('.tpp-head'); wait_for(lambda: len(rows(pg)) == 3, page=pg)
    pg.wait_for_timeout(600)
    g = pg.evaluate('''() => { const l = document.querySelector('.cm-list').getBoundingClientRect(), b = document.querySelector('.cm-box').getBoundingClientRect();
      return { wide: document.documentElement.scrollWidth <= innerWidth, list: l.right <= innerWidth + 0.5 && l.left >= -0.5, box: b.right <= innerWidth + 0.5 }; }''')
    check('phone: the page fits (no sideways scroll), the comments and the box within it', all(g.values()), str(g))
    pg.screenshot(path=str(OUT / 'c-phone.png'))
    pg.evaluate('window.scrollTo(0, 0)'); pg.screenshot(path=str(OUT / 'c-phone-full.png'), full_page=True)
    check('no page errors (phone)', not errors, str(errors))
    ctx.close()
    b.close()

fails = [r for r in results if not r[1]]
print(f'\n{len(results) - len(fails)} passed, {len(fails)} failed')
sys.exit(1 if fails else 0)
