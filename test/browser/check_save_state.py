# Saving a tile's state, rung 1 (src/save-state.js; claude/tile-save-state-notes.md, SS1 to SS15), in the chat sandbox:
# a tile post's two "open in a new tab" arrows carrying a playing tile's state into the new tab. With the real State
# Counter (test/fixtures/state-counter: its tile files as published from pyxarium.com, Dec 18 2026) and small stand-in
# tiles, all running through the loader replica: the hello answered with start null; both arrows moving the count (the
# post stopping, the new tab's tile picking it up, "Your progress isn't saved when you close this."); the state handed
# over once (leaving the tab and coming Back starts fresh); a tile opened in a tab on its own starting fresh; the ways a
# move fails (no answer in time, an answer too big, one that isn't JSON, one too late): the post plays on and the new tab
# says "This tile started over."; a tile that never says hello untouched (no question, no start, no line); one move at a
# time; nothing of this on the Messages pill.
# Usage: python3 test/browser/check_save_state.py <work folder>   (servers.mjs and the loader replica already running,
# as for check_posts.py: node test/browser/loader-replica.mjs <tiles-loading-server folder>, on port 80)
import hashlib, io, json, sys, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from PIL import Image
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1])
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
LOADER = 'http://load.tiles.lex.localhost/.well-known/web-tiles/'
COLL = 'cafe.thunderbird.tile.post'
A = 'did:plc:6vxjigxrqizmbo56gojxico3'; A_H = 'thunderbird.cafe'
P = 'did:plc:rqbqpaaluty5v47jwciowpik'; P_H = 'pyxorium.com'
HANDLES = {A: A_H, P: P_H}
PDS = 'https://pds.fakepds.net'
COUNTER = Path(__file__).resolve().parent.parent / 'fixtures' / 'state-counter'

blobs = {}
def cid_for(data):
    c = 'bafkrei' + hashlib.sha256(data).hexdigest()[:52].replace('0', 'a').replace('1', 'b').replace('8', 'c').replace('9', 'd'); blobs[c] = data; return c
def png(color, size=(1280, 720)):
    b = io.BytesIO(); Image.new('RGB', size, color).save(b, 'PNG'); return b.getvalue()
def blob(data, ctype):
    return {'src': {'$type': 'blob', 'ref': {'$link': cid_for(data)}, 'mimeType': ctype, 'size': len(data)}, 'content-type': ctype}
def record(name, res, color):
    res['/banner.png'] = blob(png(color), 'image/png')
    return {'$type': 'ing.dasl.masl', 'cid': 'bafyreimanifest', 'tile': {'name': name, 'description': f'{name}, for the check', 'resources': res, 'screenshots': [{'src': '/banner.png'}]}, 'createdAt': '2026-12-18T10:00:00Z'}
# The real counter: its own files.
TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'}
counter_res = {('/' if f.name == 'index.html' else '/' + f.name): blob(f.read_bytes(), TYPES[f.suffix]) for f in sorted(COUNTER.iterdir())}
# Stand-ins: each says hello (but 'plain') and answers Raku's question its own way; all show what Raku sent them.
STAND_JS = b'''
const UP = 'tiles-protocol-up-state-payload', DOWN = 'tiles-protocol-down-state-payload';
const mode = document.body.dataset.mode, got = [];
addEventListener('message', (e) => {
  if (e.source !== parent) return;
  const d = e.data; if (!d || d.action !== DOWN) return;
  got.push(d.payload); document.getElementById('got').textContent = JSON.stringify(got);
  const p = d.payload;
  if (p.type !== 'save') return;
  const send = (data) => parent.postMessage({ action: UP, payload: { type: 'state', id: p.id, data } }, '*');
  if (mode === 'huge') send({ s: 'x'.repeat(1100000) });
  else if (mode === 'odd') send(new Map([['count', 3]]));
  else if (mode === 'late') setTimeout(() => send({ v: 1, count: 1 }), 1600);
  else if (mode === 'plain') send({ v: 1, count: 1 });
});
if (mode !== 'plain') parent.postMessage({ action: UP, payload: { type: 'hello', version: 1 } }, '*');
'''
def stand(name, mode, color):
    page = f'<!doctype html><meta charset=utf-8><body data-mode="{mode}" style="font:16px sans-serif;background:#f4efe4;margin:0;padding:12px"><h1 id=h>{name}</h1><pre id=got>[]</pre><script src="/stand.js"></script>'.encode()
    return record(name, {'/': blob(page, 'text/html'), '/stand.js': blob(STAND_JS, 'text/javascript')}, color)
TILES = {
    (P, 'counter'): record('State Counter', counter_res, (239, 233, 220)),
    (A, 'mute'): stand('Mute tile', 'mute', (90, 90, 140)),
    (A, 'huge'): stand('Huge state', 'huge', (140, 90, 90)),
    (A, 'odd'): stand('Odd state', 'odd', (90, 140, 90)),
    (A, 'late'): stand('Late answer', 'late', (140, 140, 90)),
    (A, 'plain'): stand('Plain tile', 'plain', (120, 120, 120)),
}
TCID = lambda rkey: 'bafyreitile' + hashlib.sha256(rkey.encode()).hexdigest()[:40].replace('0', 'a').replace('1', 'b').replace('8', 'c').replace('9', 'd')
def tpost(did, rkey, text, hours_ago, tile_did, tile_rkey):
    return {'uri': f'at://{did}/{COLL}/{rkey}', 'cid': 'bafyreipost' + rkey,
            'value': {'$type': COLL, 'text': text, 'tile': {'uri': f'at://{tile_did}/ing.dasl.masl/{tile_rkey}', 'cid': TCID(tile_rkey)},
                      'createdAt': time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime(time.time() - hours_ago * 3600))}}
POSTS = {A: [tpost(A, '3mzs1', 'The counter', 1, P, 'counter'), tpost(A, '3mzs2', 'A mute tile', 2, A, 'mute'), tpost(A, '3mzs3', 'A huge state', 3, A, 'huge'),
             tpost(A, '3mzs4', 'An odd state', 4, A, 'odd'), tpost(A, '3mzs5', 'A late answer', 5, A, 'late'), tpost(A, '3mzs6', 'A plain tile', 6, A, 'plain')]}
COUNTER_URI = f'at://{P}/ing.dasl.masl/counter'

def route(r):
    u = urlparse(r.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    cors = {'access-control-allow-origin': '*'}
    def js(obj, status=200): r.fulfill(status=status, headers={**cors, 'content-type': 'application/json'}, body=json.dumps(obj))
    if u.hostname == 'relay1.us-east.bsky.network': return js({'repos': [{'did': A}] if q.get('collection') == COLL else []})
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
    if u.hostname == 'lexicographer.space': return js({'version': 1, 'salt': 'x', 'accounts': [], 'tiles': []})
    if u.hostname == 'pds.fakepds.net':
        repo = q.get('repo')
        if u.path.endswith('listRecords'):
            return js({'records': POSTS.get(repo, [])[:int(q.get('limit', 50))] if q.get('collection') == COLL else []})
        if u.path.endswith('getRecord'):
            rec = TILES.get((repo, q.get('rkey')))
            if not rec or q.get('collection') != 'ing.dasl.masl': return js({'error': 'RecordNotFound'}, 400)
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
        if page: page.evaluate('1')        # keeps Playwright's routes answering while we wait
        time.sleep(step)
    return None

with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--host-resolver-rules=MAP *.localhost 127.0.0.1'])
    ctx = b.new_context(viewport={'width': 1400, 'height': 900})
    for host in ['https://plc.directory/**', 'https://public.api.bsky.app/**', 'https://pds.fakepds.net/**', 'https://lexicographer.space/**',
                 'https://cdn.bsky.app/**', 'https://relay1.us-east.bsky.network/**', 'https://typeahead.waow.tech/**', 'https://appmosphe.re/**']:
        ctx.route(host, route)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    POSTS_URL = RAKU + '?loader=' + LOADER + '#t=raku%3Adiscover%2Fposts&a=0'
    post = lambda text: f'.tile-post:has(.post-text:text-is("{text}"))'

    def tile_frame(where):
        """The tile's own frame (inside the loader's) in a post (its text) or in the tab in front ('tab')."""
        for f in page.frames:
            pf = f.parent_frame
            if not pf or '.tiles.lex.localhost' not in (urlparse(f.url).hostname or '') or '.tiles.lex.localhost' not in (urlparse(pf.url).hostname or ''): continue
            if pf.parent_frame != page.main_frame: continue
            try:
                el = pf.frame_element()
                if where == 'tab':
                    if el.evaluate('e => !e.closest(".tile-post") && !!e.closest(".pane.front")'): return f
                elif el.evaluate('(e, t) => !!e.closest(".tile-post") && e.closest(".tile-post").querySelector(".post-text").textContent === t', where): return f
            except Exception: pass
        return None
    def counter_state(where):
        f = tile_frame(where)
        if not f: return None
        return f.evaluate('() => ({ count: document.body.dataset.count, picked: document.body.dataset.picked })')
    def got(where):
        f = tile_frame(where)
        return json.loads(f.inner_text('#got')) if f else None
    tabs = lambda: len(page.query_selector_all('.tab'))
    playing = lambda text: page.query_selector(f'{post(text)} iframe.tp-frame') is not None
    def hint():
        el = page.query_selector('.pane.front > .save-state-hint')
        return (el.get_attribute('data-kind'), el.inner_text().strip()) if el else None
    def to_posts():
        page.click('.tab:nth-child(1)')
        wait_for(lambda: page.is_visible(f'{post("The counter")} .tp-play') or playing('The counter'), page=page)
    def close_front_tab():
        page.click('.tab.on .tab-x', force=True)
    def play(text):
        page.click(f'{post(text)} .tp-play')
        return wait_for(lambda: tile_frame(text), 20, page=page)

    page.goto(POSTS_URL); page.wait_for_selector('.discover')
    wait_for(lambda: page.is_visible(f'{post("The counter")} .tp-play'), 20, page=page)

    # ---- the counter in its post: its hello answered with start null ----
    f = play('The counter')
    check('the counter plays in its post', f is not None)
    st = wait_for(lambda: (lambda s: s if s and s['count'] == '0' else None)(counter_state('The counter')), page=page)
    check('...its hello is answered: start null, so a fresh count and no "picked up" line', st == {'count': '0', 'picked': 'no'}, str(st))
    for _ in range(3): f.click('#plus')
    check('...three taps: 3', wait_for(lambda: counter_state('The counter')['count'] == '3', page=page))

    # ---- the card's corner arrow moves it (SS14) ----
    n = tabs()
    page.click(f'{post("The counter")} .card-corner .card-btn')
    check('the corner arrow opens a new tab', wait_for(lambda: tabs() == n + 1, 5, page=page), str(tabs()))
    check('...at the tile\'s address', page.input_value('.addr') in (COUNTER_URI, COUNTER_URI.replace(P, P_H)), page.input_value('.addr'))
    st = wait_for(lambda: (lambda s: s if s and s['count'] == '3' else None)(counter_state('tab')), 20, page=page)
    check('...the new tab\'s counter picks up the count: 3, "picked up from the post" (SS11)', st == {'count': '3', 'picked': 'yes'}, str(counter_state('tab')))
    check('...and says "Your progress isn’t saved when you close this. To keep it, save the tile as a file." (SS4, R2-12)', wait_for(lambda: hint() == ('moved', 'Your progress isn’t saved when you close this. To keep it, save the tile as a file.'), page=page), str(hint()))
    check("...nothing of it on the Messages pill", page.is_hidden('.pane.front .panel-pill'))
    page.screenshot(path=str(OUT / 'save-state-moved.png'))
    to_posts()
    check('...the post\'s copy stopped: Play here is back (SS2)', wait_for(lambda: not playing('The counter') and page.is_visible(f'{post("The counter")} .tp-play'), page=page))

    # ---- handed over once: away and Back starts fresh ----
    page.click('.tab:nth-child(2)')
    wait_for(lambda: counter_state('tab'), page=page)
    page.fill('.addr', 'raku:discover'); page.press('.addr', 'Enter')
    wait_for(lambda: page.query_selector('.pane.front .discover'), page=page)
    page.click('.nav-btn[aria-label="Back"]')
    st = wait_for(lambda: (lambda s: s if s and s['count'] == '0' else None)(counter_state('tab')), 20, page=page)
    check('Back to the tile in that tab: a fresh start, no line (the state was handed over once)', st == {'count': '0', 'picked': 'no'} and hint() is None, f'{counter_state("tab")} {hint()}')
    close_front_tab(); wait_for(lambda: tabs() == n, page=page)

    # ---- a tile opened in a tab on its own ----
    page.fill('.addr', COUNTER_URI); page.press('.addr', 'Enter')
    st = wait_for(lambda: counter_state('tab'), 20, page=page)
    check('the counter opened in a tab on its own: start null, fresh, no line', st == {'count': '0', 'picked': 'no'} and hint() is None, f'{st} {hint()}')
    page.click('.nav-btn[aria-label="Back"]'); wait_for(lambda: page.query_selector('.pane.front .discover'), page=page)

    # ---- the expanded view's arrow moves it too (SS1) ----
    f = play('The counter')
    wait_for(lambda: counter_state('The counter') and counter_state('The counter')['count'] == '0', page=page)
    for _ in range(2): f.click('#plus')
    wait_for(lambda: counter_state('The counter')['count'] == '2', page=page)
    page.click(f'{post("The counter")} .tp-expand')
    wait_for(lambda: page.is_visible('.tp-x-new'), page=page)
    page.click('.tp-x-new')
    check("the expanded view's New tab opens a new tab", wait_for(lambda: tabs() == n + 1, 5, page=page))
    st = wait_for(lambda: (lambda s: s if s and s['count'] == '2' else None)(counter_state('tab')), 20, page=page)
    check('...carrying the count: 2, picked up, with the line', st == {'count': '2', 'picked': 'yes'} and wait_for(lambda: hint() and hint()[0] == 'moved', page=page), f'{counter_state("tab")} {hint()}')
    check('...the expanded view closed', page.query_selector('.tp-x') is None)
    to_posts()
    check('...the post stopped', wait_for(lambda: not playing('The counter'), page=page))
    page.click('.tab:nth-child(2)'); close_front_tab(); wait_for(lambda: tabs() == n, page=page); to_posts()

    # ---- the ways a move fails (SS7, SS15): the post plays on, the new tab starts over and says so ----
    for text, label in [('A mute tile', 'no answer in time'), ('A huge state', 'an answer over 1 MB'), ('An odd state', "an answer that isn't plain JSON"),
                        ('A late answer', 'an answer after the second')]:
        play(text)
        wait_for(lambda: got(text), page=page)
        g0 = got(text)
        t0 = time.time()
        page.eval_on_selector(f'{post(text)} .card-corner .card-btn', 'b => { b.click(); b.click(); }')   # (a second click while asking: no second tab)
        opened = wait_for(lambda: tabs() == n + 1, 5, page=page)
        took = time.time() - t0
        g = wait_for(lambda: got('tab'), 20, page=page)
        check(f'{label}: a new tab, after about a second for the ones that answer nothing usable in time', opened and (took >= 0.9 if text in ('A mute tile', 'A late answer') else True), f'{took:.2f} s')
        check(f'...its tile gets start null and the tab says "This tile started over."', g == [{'type': 'start', 'data': None}] and wait_for(lambda: hint() == ('over', 'This tile started over.'), page=page), f'{g} {hint()}')
        check('...one tab only, for two clicks while asking', tabs() == n + 1, str(tabs()))
        to_posts()
        check(f'...the post plays on, asked once, with the same id it was asked', playing(text) and g0 == [{'type': 'start', 'data': None}]
              and (lambda gg: len(gg) == 2 and gg[1]['type'] == 'save' and isinstance(gg[1]['id'], str))(got(text)), str(got(text)))
        page.click('.tab:nth-child(2)'); close_front_tab(); wait_for(lambda: tabs() == n, page=page); to_posts()
        page.click(f'{post(text)} .tp-stop'); wait_for(lambda: not playing(text), page=page)

    # ---- a tile that never says hello: untouched ----
    play('A plain tile')
    t0 = time.time()
    page.click(f'{post("A plain tile")} .card-corner .card-btn')
    check('a tile that never says hello: the new tab opens at once, as before', wait_for(lambda: tabs() == n + 1, 5, page=page) and time.time() - t0 < 0.8, f'{time.time() - t0:.2f} s')
    g = wait_for(lambda: got('tab') is not None and got('tab'), 2, page=page) or got('tab')
    check('...its tile in the new tab gets nothing from Raku, and no line', g == [] and hint() is None, f'{g} {hint()}')
    to_posts()
    check("...the post's copy was asked nothing and plays on", got('A plain tile') == [] and playing('A plain tile'), str(got('A plain tile')))

    page.screenshot(path=str(OUT / 'save-state.png'))
    check('no page errors', not errors, str(errors[:3]))
    b.close()

print(f'\n{sum(1 for r in results if r[1])} passed, {sum(1 for r in results if not r[1])} failed')
sys.exit(0 if all(r[1] for r in results) else 1)
