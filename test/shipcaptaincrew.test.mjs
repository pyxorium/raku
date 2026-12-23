// Ship, Captain, and Crew in Raku (claude/ship-captain-crew-plan.md, stage 4: SC15 to SC20, SC30 to SC33): the strict
// version 2 declaration, the declaration's CID in the record, the streak, the game remembered in this browser, what Raku
// promises. The approved three files are fixtures; the engine runs in a Node worker, as Contagion's tests run theirs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { GAME_SAVES, GAME_KEEP } from '../src/config.js';
import { gamesForTile, decideWrite, savedDays, streakMessage } from '../src/game-saves.js';
import { rawCid, approvedSet, fetchDeclaredSet, askStreak, checkDeclared } from '../src/engine-runner.js';
import { checkDeclaration, gameFields, dayBefore, dayNumber, standardStreak } from '../src/games/declared-game.js';
import { createKeeps, SIGNED_OUT } from '../src/game-keep.js';
import { createDeclaredPlay, neverInFiles } from '../src/declared-play.js';
import { promisesFor, PROMISE_WORDS, createFold, potTop } from '../src/game-promises.js';
import { readStateMessage, STATE_UP } from '../src/save-state.js';

const S = GAME_SAVES.shipcaptaincrew, SET = S.declared.approved[0];
const FX = { engine: 'engine.wasm', declaration: 'declaration.json', lexicon: 'cafe.thunderbird.shipcaptaincrew.game.json' };
const fixture = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/shipcaptaincrew/${name}`, import.meta.url)));
const BYTES = Object.fromEntries(Object.entries(FX).map(([k, f]) => [k, fixture(f)]));
const DECL = JSON.parse(new TextDecoder().decode(BYTES.declaration));
const FILES = Object.fromEntries(Object.keys(FX).map((k) => [SET[k], BYTES[k]]));
const manifest = (over = {}) => ({ resources: Object.fromEntries([['/declaration.json', 'declaration'], ['/engine.wasm', 'engine'], [`/${FX.lexicon}`, 'lexicon']].map(([p, k]) => [p, { src: { ref: { $link: over[k] || SET[k] } } }])) });
const SOURCE = { did: S.tile.did, pds: 'https://pds.fakepds.net', manifest: manifest() };
const store = (byCid = FILES) => ({ async get(pds, did, cid) { const b = byCid[cid]; return b ? b.slice().buffer : null; } });
const makeWorker = () => {
  const w = new Worker(new URL('./fixtures/prism/node-worker.mjs', import.meta.url));
  const shim = { onmessage: null, onerror: null, postMessage: (m, t) => w.postMessage(m, t), terminate: () => w.terminate() };
  w.on('message', (data) => shim.onmessage && shim.onmessage({ data }));
  w.on('error', (err) => shim.onerror && shim.onerror(err));
  return shim;
};
const NOW = new Date('2026-12-22T20:00:00.000Z'), TODAY = '2026-12-22';
const REF = { uri: `at://${S.tile.did}/ing.dasl.masl/${S.tile.rkey}`, cid: 'bafyreiftbwt4frkvqo5fk4w4p2qp5tifwelitnpd5bhv6fzrb7kbloq5qq' };

// A game through the engine's own calls: roll until the crew is in, then the cargo choices given, then stop.
const WORDS = ['roll', 'left', 'right', 'both', 'stop'];
function play(day, choices = ['stop']) {
  const x = new WebAssembly.Instance(new WebAssembly.Module(BYTES.engine), {}).exports;
  const enc = (moves) => { new Uint8Array(x.memory.buffer, x.std_input(), moves.length).set(moves.map((m) => WORDS.indexOf(m))); const [y, m, d] = day.split('-').map(Number); return x.std_check_daily(y, m, d, moves.length) === 1; };
  for (let rolls = 1; rolls <= 3; rolls++) {
    const moves = [...Array(rolls).fill('roll'), ...choices];
    if (enc(moves)) return JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.std_output(), x.std_output_len())));
  }
  return null;
}
const made = (sent, now = NOW) => S.recordFrom(sent, { game: REF, now }).record;
const check = (record, { files = store(), source = SOURCE, game = S, now = NOW } = {}) => checkDeclared(game, record, source, { files, makeWorker, now });

test('its address, its one approved set (the fixtures are those files), told nothing about who plays', async () => {
  assert.deepEqual(gamesForTile(S.tile.did, S.tile.rkey), [S]);
  for (const k of Object.keys(FX)) assert.equal(await rawCid(BYTES[k]), SET[k], k);
  assert.equal(S.tellsPlayer, false);
  assert.equal(S.declared.lexiconPath, DECL.lexicon.path);
  assert.equal(S.declared.enginePath, DECL.engine.path);
  assert.equal(approvedSet(S, manifest()), SET);
  for (const k of Object.keys(FX)) assert.equal(approvedSet(S, manifest({ [k]: 'bafkreiother' })), null, k);
  assert.equal(approvedSet(GAME_SAVES.contagion, manifest()), null);
});
test('the fixtures are the tile\'s files (when shipcaptaincrew-tile sits beside raku)', { skip: !existsSync(new URL('../../shipcaptaincrew-tile/tile/declaration.json', import.meta.url)) && 'shipcaptaincrew-tile isn\'t beside raku' }, () => {
  for (const f of Object.values(FX)) assert.ok(Buffer.from(fixture(f)).equals(readFileSync(new URL(`../../shipcaptaincrew-tile/tile/${f}`, import.meta.url))), f);
});

test('version 2 is strict: the approved one passes; every entry changed, missing or added is refused', () => {
  assert.equal(checkDeclaration(DECL, S), null);
  const loose = (f) => { const d = structuredClone(DECL); f(d); return checkDeclaration(d, S); };
  const leaves = [];
  const walk = (o, path) => { for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, [...path, k]); else leaves.push([...path, k]); };
  walk(DECL, []);
  assert.ok(leaves.length > 40);
  const at = (d, path) => path.slice(0, -1).reduce((o, k) => o[k], d);
  for (const p of leaves) {
    assert.ok(loose((d) => { delete at(d, p)[p.at(-1)]; }), `without ${p.join('.')}`);
    assert.ok(loose((d) => { at(d, p)[p.at(-1)] = { any: 1 }; }), `${p.join('.')} something else`);
    assert.match(loose((d) => { at(d, p).extra = 'a promise'; }), /doesn't know/, `an entry beside ${p.join('.')}`);
  }
  for (const [why, f] of [['two dailies', (d) => { d.houseRules.daily.atMost = 2; }], ['tomorrow', (d) => { d.houseRules.daily.window.push('tomorrow'); }], ['free saved', (d) => { d.neverSaved = []; }],
    ['told more', (d) => { d.tells.streak.push('days'); }], ['told who', (d) => { d.tells.player = ['handle']; }], ['network', (d) => { d.network = 'some'; }], ['files with progress', (d) => { d.files = 'with progress'; }],
    ['kept longer', (d) => { d.remembers.until.daily = 'for ever'; }], ['a bigger memory', (d) => { d.remembers.maxBytes = 5000; }], ['others\' records', (d) => { d.reads[0].whose = 'anyone\'s'; }],
    ['a bigger engine', (d) => { d.engine.limits.bytes = 65537; }], ['version 1', (d) => { d.declaration = 1; }]]) assert.ok(loose(f), why);
  // and the versions don't stand in for each other
  const contagion = JSON.parse(readFileSync(new URL('./fixtures/contagion/declaration.json', import.meta.url), 'utf8'));
  assert.ok(checkDeclaration(contagion, S));
  assert.equal(checkDeclaration(contagion, GAME_SAVES.contagion), null, 'Contagion\'s passes as before');
  assert.ok(checkDeclaration(DECL, GAME_SAVES.contagion));
});

test('a daily is saved with the engine\'s and the declaration\'s CIDs (SC16); the prompt speaks the engine\'s words', async () => {
  const sent = play(TODAY);
  assert.ok(sent);
  const r = await check(made(sent));
  assert.ok(r.record, r.problem);
  assert.deepEqual(Object.keys(r.record).slice(0, 4), ['$type', 'game', 'engine', 'declaration']);
  assert.equal(r.record.engine, SET.engine);
  assert.equal(r.record.declaration, SET.declaration);
  assert.deepEqual(gameFields(r.record, 2), sent);
  assert.equal(r.rules.label(), 'Ship, Captain, and Crew · daily, Dec 22');
  assert.match(r.rules.describe(), /Isn't told who you are/);
  assert.equal(r.rules.oncePer(r.record), TODAY);
  assert.equal(r.rules.onceTaken('a.test', r.record), '@a.test has already saved the daily Ship, Captain, and Crew game for Dec 22. One daily game a day is saved to each account.');
  assert.ok((await check(made(play(dayBefore(TODAY))))).record, 'yesterday\'s too');
});
test('refused: a changed score, a free game, an old day, the host\'s fields, another set', async () => {
  const sent = play(TODAY), no = async (rec, opts) => { const r = await check(rec, opts); assert.equal(r.record, undefined); return r; };
  assert.match((await no({ ...made(sent), score: sent.score + 1 })).problem, /doesn't match what its moves give/);
  const { day, ...rest } = sent;
  assert.equal((await no(made({ ...rest, mode: 'free', seed: 5 }))).error, 'invalid', 'free play is never saved');
  assert.match((await no({ ...made(sent), mode: 'free' })).problem, /house rules/);
  assert.match((await no(made(play('2026-12-20')))).problem, /today or yesterday/);
  for (const k of ['declaration', 'engine', 'game']) assert.match(S.recordFrom({ ...sent, [k]: 'x' }, { game: REF }).problem, /only the host fills in/);
  assert.equal(decideWrite({ id: 'a', action: 'create', collection: S.collection, record: sent }, { did: S.tile.did, rkey: '3n5copy', cid: REF.cid }).error, 'not-allowed');
  assert.equal((await no(made(sent), { source: { ...SOURCE, manifest: manifest({ engine: 'bafkreiother' }) } })).error, 'not-allowed');
});

test('the streak: counted by the engine from the days, two numbers out (SC30\'s rule)', async () => {
  const set = await fetchDeclaredSet(S, SOURCE, { files: store() });
  const ask = (days) => askStreak({ makeWorker, set, days: days.map(dayNumber), today: [2026, 12, 22] });
  const run = (from, n) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 11, from + i)).toISOString().slice(0, 10));
  assert.deepEqual(await ask([]), { ok: true, current: 0, longest: 0 });
  assert.deepEqual(await ask(run(13, 10)), { ok: true, current: 10, longest: 10 });
  assert.deepEqual(await ask(run(12, 10)), { ok: true, current: 10, longest: 10 }, 'today isn\'t missed until it\'s over');
  assert.deepEqual(await ask([...run(1, 10), ...run(12, 11)]), { ok: true, current: 18, longest: 18 }, 'a missed day takes 3 off');
  assert.deepEqual(await ask([TODAY, TODAY]), { ok: true, current: 1, longest: 1 }, 'a day twice counts once');
  const limits = { bytes: 65536, memoryBytes: 1048576 };
  assert.equal((await standardStreak(BYTES.engine, { days: Array(4001).fill(1), today: [2026, 12, 22] }, limits)).ok, false, 'past its cap');
  assert.equal((await standardStreak(BYTES.engine, { days: Array.from({ length: 4000 }, (_, i) => 16000 + i), today: [2026, 12, 22] }, limits)).ok, true);
  assert.match((await standardStreak(new Uint8Array(readFileSync(new URL('./fixtures/contagion/engine.wasm', import.meta.url))), { days: [], today: [2026, 12, 22] }, limits)).problem, /no std_days_cap/);
  assert.deepEqual(streakMessage({ current: 3, longest: 9, days: ['x'] }).payload, { kind: 'streak', current: 3, longest: 9 }, 'nothing but the numbers');
});
test('the days read: the player\'s own dailies of this tile only, every page; a failed read is null, not an empty list', async () => {
  const rec = (day, over = {}) => ({ uri: 'at://x', value: { day, game: { uri: REF.uri, cid: 'any version' }, ...over } });
  const pages = [[rec(TODAY), rec('2026-12-23'), rec('2026-02-30'), rec('2026-12-19', { game: { uri: 'at://did:plc:other/ing.dasl.masl/x' } })], [rec('2026-12-20'), rec(TODAY), { uri: 'x' }]];
  const asked = [];
  const fetchImpl = async (url) => { asked.push(url); const i = Number(new URL(url).searchParams.get('cursor') || 0); return new Response(JSON.stringify({ records: pages[i], ...(pages[i + 1] ? { cursor: String(i + 1) } : {}) }), { headers: { 'content-type': 'application/json' } }); };
  const o = { pds: 'https://pds.fakepds.net', did: 'did:plc:alice', game: S, today: TODAY };
  assert.deepEqual(await savedDays({ ...o, fetchImpl }), ['2026-12-20', TODAY]);
  assert.equal(asked.length, 2);
  assert.equal(await savedDays({ ...o, fetchImpl: async () => new Response('{}', { status: 500 }) }), null);
  assert.equal(await savedDays({ ...o, fetchImpl: async (u) => (new URL(u).searchParams.get('cursor') ? new Response('{}', { status: 500 }) : fetchImpl(u)) }), null, 'half read is not read');
});

function memory() { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, m }; }
const state = (moves, free = null, day = TODAY) => ({ v: 1, mode: 'daily', daily: { day, moves, saved: false }, free });
test('remembering (SC33): a slot each, the daily until its day ends, a free game longer, gone with another engine', () => {
  let t = NOW;
  const storage = memory(), k = createKeeps(storage, { now: () => t });
  const base = { gameId: S.id, engine: SET.engine, declaration: DECL };
  assert.ok(k.works());
  assert.ok(k.write({ ...base, slot: 'did:plc:a', data: state(['roll'], { seed: 5, moves: [] }) }));
  assert.deepEqual(k.read({ ...base, slot: 'did:plc:a' }), state(['roll'], { seed: 5, moves: [] }));
  assert.equal(k.read({ ...base, slot: 'did:plc:b' }), null);
  assert.equal(k.read({ ...base, slot: null }), null);
  k.write({ ...base, slot: null, data: state(['roll']) });
  assert.ok(storage.m.has(`${GAME_KEEP.prefix}${S.id}:${SIGNED_OUT}`));
  t = new Date('2026-12-23T06:59:00Z');                     // 11:59 pm in Denver
  assert.ok(k.read({ ...base, slot: null }));
  t = new Date('2026-12-23T07:01:00Z');                     // the day is over
  storage.setItem('raku-other', 'x');
  k.sweep();
  assert.ok(!storage.m.has(`${GAME_KEEP.prefix}${S.id}:${SIGNED_OUT}`), 'swept without being played');
  assert.ok(!storage.m.get(`${GAME_KEEP.prefix}${S.id}:did:plc:a`).includes(TODAY + '","moves'), 'the daily is out of it');
  assert.equal(storage.getItem('raku-other'), 'x');
  assert.deepEqual(k.read({ ...base, slot: 'did:plc:a' }), { ...state([]), daily: null, free: { seed: 5, moves: [] } });
  assert.equal(k.read({ ...base, slot: 'did:plc:a', engine: 'bafkreinew' }), null, 'another engine');
  assert.equal(k.read({ ...base, slot: 'did:plc:a' }), null, 'and it is forgotten');
  assert.equal(k.write({ ...base, slot: null, data: state(Array(400).fill('roll')) }), false, 'past what it declares');
  for (const bad of [null, 'x', { v: 1, daily: { day: TODAY, x: 1n } }]) assert.equal(k.write({ ...base, slot: null, data: bad }), false);
  const shut = createKeeps({ getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); }, get length() { throw new Error('no'); } });
  assert.equal(shut.works(), false); shut.sweep(); assert.equal(shut.read({ ...base, slot: null }), null);
  assert.deepEqual(readStateMessage({ action: STATE_UP, payload: { type: 'keep', data: 1 } }), { type: 'keep', data: 1 });
});

test('what Raku promises (SC32): six, in order; without what isn\'t so; nothing for version 1', () => {
  const w = PROMISE_WORDS;
  assert.deepEqual(promisesFor(DECL), [w.notTold, w.network, w.asks, w.replays, w.streak, w.remembers]);
  assert.equal(promisesFor(DECL, { always: true })[2], w.always);
  assert.ok(!promisesFor(DECL, { keeps: false }).includes(w.remembers));
  assert.deepEqual(promisesFor({ ...DECL, declaration: 1 }), []);
  assert.equal(w.line, 'Saves one game a day.');
  assert.ok(neverInFiles(Object.values(GAME_SAVES), manifest()) && !neverInFiles(Object.values(GAME_SAVES), { resources: {} }) && !neverInFiles(Object.values(GAME_SAVES), undefined));
});

test('the line folded (SC40): kept in this browser, every open line follows; the pot\'s place for each layout', () => {
  const storage = memory(), f = createFold(storage);
  let told = 0; const off = f.onChange(() => { told++; });
  assert.equal(f.on, false, 'shown in full the first time');
  f.set(true);
  assert.deepEqual([f.on, told, createFold(storage).on], [true, 1, true]);
  off(); f.set(false);
  assert.deepEqual([told, createFold(storage).on, storage.length], [1, false, 0]);
  const shut = createFold({ getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } });
  shut.set(true); assert.equal(shut.on, true, 'for this visit');
  assert.deepEqual([potTop(S.pot, 674), potTop(S.pot, 521), potTop(S.pot, 520)], [58, 58, 40]);
});

// ---- the game open, and the accounts (declared-play.js) ----
const A = 'did:plc:a', B = 'did:plc:b';
function table({ current = null, days = {}, storage = memory(), session = memory() } = {}) {
  let who = current; const fns = [], sent = [], restarts = [];
  const auth = { current: () => (who ? { did: who, handle: who } : null), onChange: (f) => fns.push(f), accounts: { hasAlways: () => false } };
  const keeps = createKeeps(storage, { now: () => NOW });
  const line = { on: null, checked(f) { this.on = f; }, redraw() {}, remove() { this.gone = true; } };
  const play = createDeclaredPlay({ auth, files: store(), makeWorker, keeps, session, pdsFor: async () => 'https://pds.fakepds.net', send: (p, m) => sent.push(m.payload),
    gamesIn: () => [S], sourceOf: () => SOURCE, restart: (p) => restarts.push(p), readDays: async ({ did }) => (days[did] === undefined ? [] : days[did]), makeLine: () => line, now: () => NOW });
  const pane = { gameSave: null };
  const slot = (did) => keeps.read({ gameId: S.id, slot: did, engine: SET.engine });
  const put = (did, data) => keeps.write({ gameId: S.id, slot: did, engine: SET.engine, declaration: DECL, data });
  return { play, pane, sent, restarts, line, storage, session, slot, put, days, become(did) { who = did; fns.forEach((f) => f({})); },
    ask(on) { pane.gameSave = { budget: { busy: on ? 'x' : null } }; }, async open() { play.start(pane); play.stateHello(pane); await pane.declared.ready; await new Promise((r) => setTimeout(r)); } };
}
const settled = async (t, n) => { for (let i = 0; i < 200 && t.sent.filter((m) => m.kind === 'streak').length < n; i++) await new Promise((r) => setTimeout(r, 10)); return t.sent.filter((m) => m.kind === 'streak'); };

test('a reload carries on; each account its own; a move made before the answer wins', async () => {
  const t = table({ current: A });
  t.put(A, state(['roll'])); t.put(B, state(['roll', 'roll']));
  await t.open();
  assert.deepEqual(t.sent, [{ type: 'start', data: state(['roll']) }]);
  assert.equal(typeof t.line.on, 'function', 'the line speaks once the files are checked');
  t.play.keepState(t.pane, state(['roll', 'roll', 'stop']));
  assert.deepEqual(t.slot(A).daily.moves, ['roll', 'roll', 'stop']);
  assert.deepEqual(t.slot(B).daily.moves, ['roll', 'roll']);
  const early = table({ current: A }); early.put(A, state(['roll', 'left']));
  early.play.start(early.pane); early.play.stateHello(early.pane); early.play.keepState(early.pane, state(['roll']));
  await early.pane.declared.ready; await new Promise((r) => setTimeout(r));
  assert.deepEqual(early.sent, [{ type: 'start', data: null }]);
  assert.deepEqual(early.slot(A).daily.moves, ['roll']);
});
test('signing in brings the game along; switching or signing out restarts; while a save is asked about it waits', async () => {
  const t = table(); await t.open();
  t.play.keepState(t.pane, state(['roll']));
  t.become(A);
  assert.deepEqual([t.slot(A)?.daily.moves, t.slot(null), t.restarts.length], [['roll'], null, 0], 'signed in: along, no restart');
  t.become(B);
  assert.equal(t.restarts.length, 1, 'another account: restarted');
  assert.equal(t.slot(B), null);
  const s = table({ current: A }); await s.open(); s.play.keepState(s.pane, state(['roll', 'stop']));
  s.ask(true); s.become(B);
  assert.equal(s.restarts.length, 0, 'mid-save: not yet');
  s.ask(false);
  await s.play.saved(s.pane, { uri: `at://${B}/${S.collection}/x`, record: { day: TODAY } });
  s.play.keepState(s.pane, { ...state(['roll', 'stop']) });
  assert.ok(s.slot(B), 'saved there: this game is that account\'s');
  assert.equal(s.restarts.length, 0);
  const n = table({ current: A }); await n.open(); n.ask(true); n.become(B); n.ask(false); n.play.notSaved(n.pane);
  assert.equal(n.restarts.length, 1, 'not saved: the other account\'s own game');
  const o = table({ current: A }); await o.open(); o.become(null);
  assert.equal(o.restarts.length, 1, 'signed out');
  const e = table(); e.put(A, state(['roll'])); await e.open(); e.become(A);
  assert.equal(e.restarts.length, 1, 'nothing played yet, but the account has a game: that one');
});
test('a sign-in "in this tab" (a reload) brings a signed-out game along, once, and only when it was asked for', async () => {
  const storage = memory(), session = memory();
  const before = table({ storage, session }); await before.open();
  before.play.keepState(before.pane, state(['roll']));
  assert.ok(before.play.survivesReload(before.pane, null));
  before.play.leaving(before.pane);
  const after = table({ current: A, storage, session }); await after.open();
  assert.deepEqual(after.sent[0].data, state(['roll']));
  assert.equal(after.slot(null), null);
  const s2 = memory(), plainly = table({ storage: s2 }); plainly.put(null, state(['roll']));
  const other = table({ current: B, storage: s2 }); await other.open();
  assert.equal(other.sent[0].data, null, 'no carrying without it');
});
test('the streak told on hello and before a save is answered; signed out or unread, nothing, and old numbers taken back', async () => {
  const t = table({ current: A, days: { [A]: ['2026-12-20', '2026-12-21'] } }); await t.open();
  t.play.gameHello(t.pane);
  assert.deepEqual(await settled(t, 1), [{ kind: 'streak', current: 2, longest: 2 }]);
  await t.play.saved(t.pane, { uri: `at://${A}/${S.collection}/x`, record: { day: TODAY } });       // (the server doesn't list it yet)
  assert.deepEqual((await settled(t, 2))[1], { kind: 'streak', current: 3, longest: 3 });
  t.days[A] = null;                                          // the read fails: what was read, and the new day
  await t.play.saved(t.pane, { uri: `at://${A}/${S.collection}/x`, record: { day: TODAY } });
  assert.deepEqual((await settled(t, 3))[2], { kind: 'streak', current: 3, longest: 3 });
  t.play.gameHello(t.pane);
  assert.deepEqual((await settled(t, 4))[3], { kind: 'streak', current: null, longest: null }, 'can\'t be read now: taken back');
  const o = table(); await o.open(); o.play.gameHello(o.pane);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(o.sent.filter((m) => m.kind === 'streak').length, 0, 'signed out: none, not a 0');
});
test('a version Raku hasn\'t approved gets none of it', () => {
  const t = table(); const other = { gameSave: null };
  const play = createDeclaredPlay({ auth: { current: () => null, onChange() {}, accounts: {} }, files: store(), makeWorker, keeps: createKeeps(memory()), send() {}, gamesIn: () => [S], sourceOf: () => ({ ...SOURCE, manifest: manifest({ engine: 'bafkreiother' }) }), restart() {}, makeLine: () => assert.fail('no line') });
  play.start(other);
  assert.equal(other.declared ?? null, null);
  assert.equal(play.stateHello(other), false);
  assert.ok(t);
});
