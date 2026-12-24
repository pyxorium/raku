// "In port" (claude/ship-captain-crew-plan.md, round 3: SC41 to SC63): lists read, everyone's games replayed with the
// game's own engine, streaks, the order, what's hidden until you've saved, and that nothing reaches the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { GAME_SAVES, IN_PORT } from '../src/config.js';
import { fetchDeclaredSet, checkPastGames } from '../src/engine-runner.js';
import { dayBefore } from '../src/games/declared-game.js';
import { parseListLink, createBlueskyLists, createListChoice, readPerson, dayView, shuffleKey, createInPort } from '../src/in-port.js';
import { notesFor, waitingLine } from '../src/in-port-panel.js';
import { promisesFor, PROMISE_WORDS } from '../src/game-promises.js';
import { createDeclaredPlay } from '../src/declared-play.js';
import { createKeeps } from '../src/game-keep.js';

const S = GAME_SAVES.shipcaptaincrew, SET = S.declared.approved[0];
const FX = { engine: 'engine.wasm', declaration: 'declaration.json', lexicon: 'cafe.thunderbird.shipcaptaincrew.game.json' };
const BYTES = Object.fromEntries(Object.entries(FX).map(([k, f]) => [k, new Uint8Array(readFileSync(new URL(`./fixtures/shipcaptaincrew/${f}`, import.meta.url)))]));
const BY_CID = Object.fromEntries(Object.keys(FX).map((k) => [SET[k], BYTES[k]]));
const files = { async get(pds, did, cid) { const b = BY_CID[cid]; return b ? b.slice().buffer : null; } };
const SOURCE = { did: S.tile.did, pds: 'https://pds.fakepds.net', manifest: { resources: Object.fromEntries([['/declaration.json', 'declaration'], ['/engine.wasm', 'engine'], [`/${FX.lexicon}`, 'lexicon']].map(([p, k]) => [p, { src: { ref: { $link: SET[k] } } }])) } };
let workers = 0;
const makeWorker = () => {
  workers += 1;
  const w = new Worker(new URL('./fixtures/prism/node-worker.mjs', import.meta.url));
  const shim = { onmessage: null, onerror: null, postMessage: (m, t) => w.postMessage(m, t), terminate: () => w.terminate() };
  w.on('message', (data) => shim.onmessage && shim.onmessage({ data }));
  w.on('error', (err) => shim.onerror && shim.onerror(err));
  return shim;
};
const set = await fetchDeclaredSet(S, SOURCE, { files });
const NOW = new Date('2026-12-23T20:00:00.000Z'), TODAY = '2026-12-23', YDAY = '2026-12-22';
const REF = { uri: `at://${S.tile.did}/ing.dasl.masl/${S.tile.rkey}`, cid: 'bafyreiftbwt4frkvqo5fk4w4p2qp5tifwelitnpd5bhv6fzrb7kbloq5qq' };
const WORDS = ['roll', 'left', 'right', 'both', 'stop'];
function play(day, choices = ['stop']) {
  const x = new WebAssembly.Instance(new WebAssembly.Module(BYTES.engine), {}).exports;
  for (let rolls = 1; rolls <= 3; rolls++) {
    const moves = [...Array(rolls).fill('roll'), ...choices];
    new Uint8Array(x.memory.buffer, x.std_input(), moves.length).set(moves.map((m) => WORDS.indexOf(m)));
    if (x.std_check_daily(...day.split('-').map(Number), moves.length) === 1) return JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.std_output(), x.std_output_len())));
  }
  return null;
}
const saved = (day, over = {}, choices) => ({ $type: S.collection, game: REF, engine: SET.engine, declaration: SET.declaration, ...play(day, choices), createdAt: `${day}T20:00:00.000Z`, ...over });
const past = (records) => checkPastGames({ game: S, set, records, today: TODAY, source: SOURCE, files, makeWorker });
const back = (n) => { let d = TODAY; while (n--) d = dayBefore(d); return d; };

test('a link to a list: bsky.app, any app with the same path, at://; nothing else', () => {
  assert.deepEqual(parseListLink(' https://bsky.app/profile/Pyxorium.com/lists/3kabc '), { actor: 'pyxorium.com', rkey: '3kabc' });
  assert.deepEqual(parseListLink('bsky.app/profile/did:plc:rqbqpaaluty5v47jwciowpik/lists/3kabc/?x=1'), { actor: 'did:plc:rqbqpaaluty5v47jwciowpik', rkey: '3kabc' });
  assert.deepEqual(parseListLink('at://did:plc:rqbqpaaluty5v47jwciowpik/app.bsky.graph.list/3kabc'), { actor: 'did:plc:rqbqpaaluty5v47jwciowpik', rkey: '3kabc' });
  for (const bad of ['', null, 'hello', 'https://bsky.app/profile/a.test', 'https://bsky.app/profile/a.test/feed/x', 'javascript:alert(1)', 'https://bsky.app/profile/%E0%A4%A/lists/x', 'at://a.test/app.bsky.feed.post/x']) assert.equal(parseListLink(bad), null, String(bad));
});

const D = (n) => `did:plc:${String(n).padStart(24, 'a').replace(/[0189]/g, 'b')}`;
const CURATE = 'app.bsky.graph.defs#curatelist';
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
test('lists: only ordinary ones offered; the first 100 people; a moderation list, a missing one and no answer told apart', async () => {
  const asked = [];
  const fetchImpl = async (url) => {
    const u = new URL(url), q = u.searchParams; asked.push(u.pathname + u.search);
    if (u.pathname.endsWith('getLists')) return json(q.get('cursor') ? { lists: [{ uri: 'at://x/l/2', name: 'Two', purpose: CURATE }] } : { cursor: 'c', lists: [{ uri: 'at://x/l/1', name: 'One', purpose: CURATE, listItemCount: 5 }, { uri: 'at://x/l/m', name: 'Blocked', purpose: 'app.bsky.graph.defs#modlist' }] });
    if (q.get('list').endsWith('/mod')) return json({ list: { uri: 'x', name: 'M', purpose: 'app.bsky.graph.defs#modlist' }, items: [] });
    if (q.get('list').endsWith('/none')) return json({ error: 'InvalidRequest' }, 400);
    if (q.get('list').endsWith('/down')) return json({}, 502);
    return json({ list: { uri: q.get('list'), name: ' Game night ', purpose: CURATE, listItemCount: 240 }, items: [{ subject: { did: D(1), handle: 'one.test' } }, { subject: { did: D(1), handle: 'one.test' } }, { subject: { did: D(2), handle: 'handle.invalid' } }, { subject: { did: 'nonsense', handle: 'x' } }, null] });
  };
  const names = createBlueskyLists({ didFor: async (a) => { if (a === 'gone.test') throw new Error('no'); return D(9); }, fetchImpl });
  assert.deepEqual(await names.listsOf(D(9)), [{ ref: 'at://x/l/1', name: 'One', count: 5 }, { ref: 'at://x/l/2', name: 'Two', count: null }]);
  assert.deepEqual(await names.find('bsky.app/profile/a.test/lists/ok'), { ref: `at://${D(9)}/app.bsky.graph.list/ok`, name: 'Game night' });
  assert.deepEqual((await names.people('at://x/ok')), { name: 'Game night', total: 240, people: [{ did: D(1), handle: 'one.test' }, { did: D(2), handle: '' }] });
  assert.ok(asked.at(-1).includes('limit=100'));
  for (const [text, code] of [['nope', 'link'], ['bsky.app/profile/gone.test/lists/x', 'gone'], ['bsky.app/profile/a.test/lists/mod', 'kind'], ['bsky.app/profile/a.test/lists/none', 'gone'], ['bsky.app/profile/a.test/lists/down', 'network']]) await assert.rejects(names.find(text), { code }, text);
});

function memory() { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, m }; }
test('the list picked: per account, in this browser; for this visit when nothing can be kept', () => {
  const st = memory(), c = createListChoice(st); let told = 0; c.onChange(() => { told++; });
  assert.equal(c.get(D(1)), null);
  c.set(D(1), { ref: 'at://a/b/c', name: 'One' });
  assert.deepEqual([createListChoice(st).get(D(1)), c.get(D(2)), c.get(null), told], [{ ref: 'at://a/b/c', name: 'One' }, null, null, 1]);
  st.setItem(IN_PORT.key, '[broken'); assert.equal(c.get(D(1)), null);
  const shut = createListChoice({ getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } });
  shut.set(D(1), { ref: 'at://a/b/c', name: 'One' }); assert.equal(shut.get(D(1)).name, 'One');
});

test('past games replayed (SC49, SC58): any real day up to today; every kind of tampering fails', async () => {
  const good = [saved(TODAY), saved(YDAY), saved(back(400)), saved(back(5), { game: { ...REF, cid: 'bafyreiolderversionofthetile' } })];
  assert.deepEqual(await past(good), [true, true, true, true]);
  const { engine, declaration, ...unnamed } = saved(back(2));
  assert.deepEqual(await past([unnamed]), [true], 'no engine named: replayed all the same');
  const g = saved(back(3));
  const bad = { 'a changed score': { ...g, score: g.score + 1 }, 'an engine Raku has not approved': { ...g, engine: 'bafkreiother22222222222222' }, 'another day\'s moves': { ...g, day: back(4) },
    'a day that isn\'t': { ...g, day: '2026-02-30' }, 'a day to come': saved('2026-12-24'), 'a free game': { ...g, mode: 'free' }, 'an extra field': { ...g, note: 'x' }, 'a missing one': (({ order, ...r }) => r)(g),
    'a very big one': { ...g, moves: Array(4000).fill('roll') }, 'moves that aren\'t': { ...g, moves: ['roll', 'win'] }, 'another order': { ...g, order: g.order === 'pair' ? 'odd' : 'pair' }, 'no moves': { ...g, moves: null } };
  const r = await past([...Object.values(bad), g]);
  Object.keys(bad).forEach((k, i) => assert.equal(r[i], false, k));
  assert.equal(r.at(-1), true, 'one bad game says nothing about the next');
});
test('an earlier approved engine: replayed with that one, fetched by its CID; unfetchable is "can\'t tell", not "false"', async () => {
  const older = 'bafkreiolderapprovedengine2222', game = { ...S, declared: { ...S.declared, approved: [{ ...SET, engine: older }, SET] } };
  const ask = (get) => checkPastGames({ game, set, records: [saved(YDAY, { engine: older }), saved(TODAY)], today: TODAY, source: SOURCE, files: { get }, makeWorker });
  assert.equal(await ask(async () => null), null);
  assert.equal(await ask(async () => BYTES.engine.slice().buffer), null, 'bytes that aren\'t that CID\'s');
});
test('hundreds of games: a few workers, not one each', async () => {
  workers = 0;
  const r = await past(Array.from({ length: 450 }, (_, i) => saved(back(i))));
  assert.ok(r.every(Boolean)); assert.equal(workers, 3);
});
test('an engine that never answers: can\'t tell', async () => {
  const quiet = { ...set, declaration: { ...set.declaration, engine: { ...set.declaration.engine, limits: { ...set.declaration.engine.limits, milliseconds: 5 } } } };
  assert.equal(await checkPastGames({ game: S, set: quiet, records: [saved(TODAY)], today: TODAY, makeWorker: () => ({ postMessage() {}, terminate() {} }) }), null);
});

// ---- people ----
const server = (repos) => async (url) => {
  const u = new URL(url), did = u.searchParams.get('repo'), all = repos[did];
  if (all === 'down') return json({}, 502);
  const at = Number(u.searchParams.get('cursor') || 0), some = (all || []).slice(at, at + 100);
  return json({ records: some.map((value, i) => ({ uri: `at://${did}/${S.collection}/r${String(at + i).padStart(4, '0')}`, cid: 'x', value })), ...((all || []).length > at + 100 ? { cursor: String(at + 100) } : {}) });
};
const person = (records, extra = null) => readPerson({ did: D(1), pds: 'https://pds.fakepds.net', game: S, set, today: TODAY, source: SOURCE, files, makeWorker, extra, fetchImpl: server({ [D(1)]: records }) });

test('one person: score, streak today and as it was yesterday; a missed day; a failed game breaks the streak, unshown', async () => {
  const run = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => saved(back(from - i)));
  let p = await person([...run(9, 0)]);
  assert.deepEqual([p.scores.get(TODAY), p.streaks], [play(TODAY).score, { [TODAY]: 10, [YDAY]: 9 }]);
  p = await person([...run(9, 4), ...run(2, 0)]);                 // (day 3 missed: 6, less 3, and 3 more)
  assert.deepEqual(p.streaks, { [TODAY]: 6, [YDAY]: 5 });
  const cheat = saved(back(3)); cheat.score += 1;
  p = await person([...run(9, 4), cheat, ...run(2, 0)]);
  assert.deepEqual([p.streaks[TODAY], [...p.failed]], [6, [[back(3), 1]]], 'the game that fails counts for nothing');
  assert.deepEqual((await person([])).days, []);
  assert.equal(await person('down'), null);
  assert.deepEqual((await person([saved(TODAY, { game: { uri: 'at://did:plc:other/ing.dasl.masl/x', cid: REF.cid } }), { junk: 1 }])).days, [], 'another tile\'s games aren\'t this one\'s');
  assert.equal((await person([saved(TODAY, { day: '2026-12-25' })])).failed.size, 0, 'a day to come: not looked at');
  assert.equal((await person([saved(YDAY)], { uri: 'at://x/new', value: saved(TODAY) })).streaks[TODAY], 2, 'one just saved, not listed yet');
});
test('two games for a day (SC59): the first saved, of those that check out; the day counts once', async () => {
  const days = Array.from({ length: 40 }, (_, i) => back(i)), day = days.find((d) => play(d, ['both', 'stop']) && play(d, ['both', 'stop']).score !== play(d).score);
  const late = saved(day, { createdAt: `${day}T22:00:00.000Z` }), early = saved(day, { createdAt: `${day}T21:00:00.000Z` }, ['both', 'stop']);
  let p = await person([late, early]);
  assert.equal(p.scores.get(day), early.score); assert.equal(p.days.length, 1);
  p = await person([late, { ...early, score: early.score + 1 }]);
  assert.equal(p.scores.get(day), late.score); assert.equal(p.failed.get(day), 1);
});

test('a day: the same order for everyone with the list, whoever is looking; a new one each day; who is at sea', () => {
  const games = (scores, days, more = {}) => ({ has: new Set(days), scores: new Map(Object.entries(scores)), days, failed: new Map(), streaks: { [TODAY]: 3, [YDAY]: 2 }, ...more });
  const all = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ did: D(n), handle: `h${n}`, games: games({ [TODAY]: n, [YDAY]: 9 }, [YDAY, TODAY]) }));
  const order = (people, day = TODAY) => dayView(people, day).rows.map((r) => r.did);
  const a = order(all.map((p, i) => ({ ...p, you: i === 0 }))), b = order([...all].reverse().map((p) => ({ ...p, you: p.did === D(5) })));
  assert.deepEqual(a, b);
  assert.deepEqual(order(all.slice(2)), a.filter((d) => all.slice(2).some((p) => p.did === d)), 'someone missing moves no one else');
  const orders = new Set(Array.from({ length: 10 }, (_, i) => [...all].sort((x, y) => (shuffleKey(back(i), x.did) < shuffleKey(back(i), y.did) ? -1 : 1)).map((p) => p.did).join()));
  assert.ok(orders.size > 8);
  assert.ok(![...a.map((d) => all.find((p) => p.did === d).games.scores.get(TODAY))].every((s, i, l) => !i || l[i - 1] >= s), 'not by score');
  const v = dayView([{ did: D(1), you: true, games: games({ [TODAY]: 5 }, [TODAY]) }, { did: D(2), games: games({ [YDAY]: 4 }, [YDAY]) }, { did: D(3), games: games({}, []) }, { did: D(4), games: null },
    { did: D(5), games: games({}, [back(6)], { has: new Set([back(6), TODAY]), failed: new Map([[TODAY, 1], [back(9), 2]]) }) }], TODAY);
  assert.deepEqual({ ...v, rows: v.rows.length }, { rows: 1, others: 0, atSea: 1, failed: 1, failedPast: 2, unread: 1 }, 'never played: not counted; unread and failed: never "at sea"');
});
test('the words: never "all check out" when one didn\'t; no scores or names before you\'ve saved', () => {
  const v = { rows: [1], others: 1, atSea: 0, failed: 0, failedPast: 0, unread: 0 }, t = (x, l) => notesFor({ ...v, ...x }, l).map((n) => n.text);
  assert.deepEqual(t({}), ['Raku replayed each game here, and they all check out.']);
  assert.deepEqual(t({ failed: 1 }), ['One game didn’t check out, so it isn’t shown.']);
  assert.ok(!t({ failedPast: 1 }).join().includes('all check out'));
  assert.deepEqual(t({ unread: 1 }, { total: 240, most: 100 }).slice(1), ['Raku couldn’t reach one person’s server, so someone may be missing.', 'This list has 240 people. Raku checked the first 100.']);
  assert.deepEqual(t({ rows: [] }, { total: 5, most: 100 }), [], 'a short list with someone left out: nothing about the first 100');
  assert.equal(waitingLine(3), '3 people on your list have played. Save your game to see their scores.');
  assert.match(waitingLine(1), /^1 person on your list has played\. Save your game to see their score\.$/);
  const w = PROMISE_WORDS;
  assert.equal(promisesFor(set.declaration, { scores: true }).at(-1), w.scores);
  assert.ok(!promisesFor(set.declaration).includes(w.scores));
});

// ---- an open game ----
function open({ repos, listed = [D(2), D(3)], who = D(1), hidden = [], cache = new Map(), storage = memory(), wait = async () => {} } = {}) {
  let me = who, t = NOW; const fns = new Set(), asked = [];
  const choice = createListChoice(storage), given = listed;
  const fetchImpl = server(repos);
  const port = createInPort({ game: S, set, source: SOURCE, files, makeWorker, cache, choice, now: () => t,
    names: { people: async () => { asked.push('list'); const listed = await wait(asked.filter((x) => x === 'list').length) ?? given; return { name: 'Game night', total: listed.length, people: listed.map((did) => ({ did, handle: `${did.at(-1)}.test` })) }; } },
    moderation: { profiles: async (dids) => new Map(dids.map((d) => [d, { hidden: hidden.includes(d) }])), onHideList: async (d) => d === D(7) },
    auth: { current: () => (me ? { did: me, handle: 'me.test' } : null), onChange: (f) => { fns.add(f); return () => fns.delete(f); } },
    pdsFor: async () => 'https://pds.fakepds.net', fetchImpl: async (u) => { asked.push(new URL(u).searchParams.get('repo')); return fetchImpl(u); } });
  return { port, asked, choice, become(d) { me = d; [...fns].forEach((f) => f()); }, at(x) { t = new Date(x); }, async ready() { for (let i = 0; i < 400 && port.state().status === 'loading'; i++) await new Promise((r) => setTimeout(r, 10)); return port.state(); } };
}
const LIST = { ref: 'at://a/app.bsky.graph.list/x', name: 'Game night' };

test('nothing is asked of anyone before there is a list; then the count; today\'s scores wait for your own save (SC44)', async () => {
  const repos = { [D(1)]: [saved(YDAY)], [D(2)]: [saved(TODAY)], [D(3)]: [saved(YDAY)] }, o = open({ repos });
  o.port.start(); await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual([o.port.state().status, o.asked, o.port.count()], ['no-list', [], 0]);
  o.choice.set(D(1), LIST);
  let s = await o.ready();
  assert.deepEqual([s.status, s.saved, o.port.count(), s.view(s.today).others, s.view(s.yesterday).rows.length], ['ready', false, 1, 1, 2]);
  o.port.saved({ uri: `at://${D(1)}/${S.collection}/new`, record: saved(TODAY) });
  assert.equal(o.port.state().saved, true, 'at once');
  o.port.refresh();                                      // (the panel opened while the reading after the save is on its way: it still counts)
  for (let i = 0; i < 300 && o.port.state().view(TODAY).rows.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
  s = o.port.state();
  const v = s.view(TODAY);
  o.port.refresh();
  assert.deepEqual([v.rows.length, v.rows.find((r) => r.you).streak, v.atSea, o.port.count()], [2, 2, 1, 1], 'you, though your server doesn\'t list it yet');
  o.become(D(4)); assert.deepEqual([o.port.state().status, o.port.count(), o.port.state().saved], ['no-list', 0, false], 'another account: its own list, its own game');
  o.become(null); assert.equal(o.port.state().status, 'signed-out');
  o.port.end();
});
test('readings that overlap: one at a time unless a save asks for another; an earlier one that ends late changes nothing', async () => {
  const cache = new Map(), storage = memory(); let slow; const first = new Promise((r) => { slow = r; });
  const o = open({ repos: { [D(1)]: [saved(TODAY)], [D(2)]: [saved(TODAY)], [D(3)]: [saved(TODAY)] }, cache, storage, wait: (n) => (n === 1 ? first.then(() => [D(2)]) : [D(2), D(3)]) });
  o.choice.set(D(1), LIST); o.port.start(); o.port.refresh(); o.port.refresh();
  assert.equal(o.asked.filter((x) => x === 'list').length, 1, 'asked once');
  o.port.refresh({ fresh: true });
  assert.equal((await o.ready()).view(TODAY).others, 2);
  slow(); await new Promise((r) => setTimeout(r, 400));
  assert.equal(o.port.count(), 2);
  o.port.refresh(); assert.equal(o.port.count(), 2, 'nor what is kept');
  o.port.end();
});
test('hidden accounts left out (SC60); you on your own list are there once; an unread server said; your own unread: scores stay hidden', async () => {
  const repos = Object.fromEntries([1, 2, 3, 5, 7].map((n) => [D(n), [saved(TODAY)]])); repos[D(4)] = 'down';
  const o = open({ repos, listed: [D(1), D(2), D(3), D(4), D(5), D(7)], hidden: [D(3)] });
  o.choice.set(D(1), LIST); o.port.start();
  const v = (await o.ready()).view(TODAY);
  assert.deepEqual(v.rows.map((r) => r.did).sort(), [D(1), D(2), D(5)].sort());
  assert.deepEqual([v.unread, v.others, o.asked.includes(D(3)), o.asked.includes(D(7))], [1, 2, false, false]);
  o.port.end();
  const p = open({ repos: { [D(1)]: 'down', [D(2)]: [saved(TODAY)] } }); p.choice.set(D(1), LIST); p.port.start();
  assert.equal((await p.ready()).saved, null); p.port.end();
});
test('two games open share one reading; after midnight in Denver it is another day', async () => {
  const cache = new Map(), storage = memory(), repos = { [D(1)]: [saved(TODAY)], [D(2)]: [saved(TODAY)] };
  const a = open({ repos, cache, storage }); a.choice.set(D(1), LIST); a.port.start(); await a.ready();
  const b = open({ repos, cache, storage }); b.port.start();
  assert.deepEqual([b.port.state().status, b.asked], ['ready', []]);
  a.at('2026-12-24T07:01:00Z');
  assert.deepEqual([a.port.state().status, a.port.count(), a.port.state().saved], ['loading', 0, false]);
  await new Promise((r) => setTimeout(r, 5));
  const s = await a.ready();
  assert.deepEqual([s.today, s.view(s.today).rows.length, s.view(s.yesterday).rows.length], ['2026-12-24', 0, 2]);
  a.port.end(); b.port.end();
});
test('the game is told nothing: not the list, a name, a score, or that there is a list', async () => {
  const run = async (withList) => {
    const o = open({ repos: { [D(1)]: [saved(YDAY)], [D(2)]: [saved(TODAY)], [D(3)]: [saved(TODAY)] } });
    if (withList) o.choice.set(D(1), LIST);
    const sent = [], auth = { current: () => ({ did: D(1), handle: 'me.test' }), onChange() {}, accounts: { hasAlways: () => false } };
    const play1 = createDeclaredPlay({ auth, files, makeWorker, keeps: createKeeps(memory(), { now: () => NOW }), pdsFor: async () => 'https://pds.fakepds.net', send: (p, m) => sent.push(m), gamesIn: () => [S], sourceOf: () => SOURCE,
      restart() {}, readDays: async () => [YDAY], makeLine: () => ({ checked() {}, add() {}, redraw() {}, remove() {} }), now: () => NOW,
      makePort: withList === null ? null : (given) => { assert.ok(!('send' in given)); o.port.start(); return { saved: o.port.saved, panel: {} }; } });
    const pane = {}; play1.start(pane); play1.stateHello(pane); await pane.declared.ready; play1.gameHello(pane);
    for (let i = 0; i < 300 && sent.length < 2; i++) await new Promise((r) => setTimeout(r, 10));      // (the first streak told, in both)
    if (withList) { await o.ready(); assert.equal(o.port.count(), 2); }
    await play1.saved(pane, { uri: `at://${D(1)}/${S.collection}/x`, record: saved(TODAY) });
    await new Promise((r) => setTimeout(r, 300)); o.port.end();
    return sent;
  };
  const [without, plain, listed] = [await run(null), await run(false), await run(true)];
  assert.deepEqual(plain, without, 'as before there was an "In port"');
  assert.ok(plain.length >= 2);
  assert.deepEqual(listed, plain, 'the very same messages, list or no list');
});
