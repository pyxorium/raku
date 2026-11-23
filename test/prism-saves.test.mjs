// Saving Prism games (claude/prism-tile-plan.md, stage 4: P2, P3, P6 to P9, P14): the record Raku writes
// (src/games/prism-game.js), the check in the game's own engine (src/engine-runner.js, src/engine-worker.js, run here in
// a Node worker thread), and once a day per account (savedBefore in src/game-saves.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { GAME_SAVES, rakuSet, savesName } from '../src/config.js';
import { gamesForTile, decideWrite, readSaveMessage, savedBefore, runningSource, describeRecord } from '../src/game-saves.js';
import { UP } from '../src/renderers.js';
import { rawCid, fetchEngine, runInWorker, checkWithEngine } from '../src/engine-runner.js';
import { hostRecord, checkPrismRecord, checkInEngine, denverDay, dayBefore, label, describeGame, oncePer, onceSince, onceTaken, PRISM_COLLECTION } from '../src/games/prism-game.js';
import { loadEngine } from '../src/games/prism-engine.js';
import { recordFromGame } from '../src/games/prism-record.js';

const P = GAME_SAVES.prism;
const fixture = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/prism/${name}`, import.meta.url)));
const ENGINE = fixture('engine.wasm');
const ENGINE_CID = 'bafkreierrxyrejorlhz5svmjoytchpk7cdcxifubhplz44lhj6u4l6uhra';
const TILE_DID = 'did:plc:6vxjigxrqizmbo56gojxico3';
const RUNNING = { did: TILE_DID, rkey: '3n2ww7ntilcx6', cid: 'bafyreiebxsnm22rgoulab6f6utyzzochp3kgpingvtz2c3tkuvie6aytpa' };
const GAME_REF = { uri: `at://${TILE_DID}/ing.dasl.masl/3n2ww7ntilcx6`, cid: RUNNING.cid };
const NOW = new Date('2026-11-22T20:00:00.000Z');          // 1 pm in Denver, Nov 22
// Free play, seed 2: a rainbow row on the 9th placement, the board full on the 12th, score 15 (the tile's browser check).
const PAIRS = [[0, 11], [1, 10], [1, 5], [0, 2], [1, 0], [0, 7], [0, 8], [0, 1], [3, 9], [0, 3], [0, 6], [1, 4]];
const FREE_MOVES = PAIRS.map(([d, c]) => d * 12 + c);

// Plays a game to its end, always the first legal place for the first die that has one.
async function play(start) {
  const e = await loadEngine(ENGINE);
  start(e);
  for (;;) {
    const s = e.state();
    if (s.over) return { engine: e, state: s };
    let placed = false;
    for (let i = 0; i < s.pool.length && !placed; i++) { const cells = e.legalCells(i); if (cells.length) placed = e.place(i, cells[0]); }
    assert.ok(placed, 'a game with no legal move should have ended');
  }
}
async function freeSent(seed = 2, moves = FREE_MOVES) {
  const e = await loadEngine(ENGINE);
  const st = e.replay({ seed }, moves);
  assert.ok(st, 'the free game replays');
  return recordFromGame({ mode: 'free', seed }, st);
}
async function dailySent(day = denverDay(NOW)) {
  const { state } = await play((e) => e.startDaily(day));
  return recordFromGame({ mode: 'daily', day }, state);
}
const made = (sent, now = NOW) => hostRecord(sent, { game: GAME_REF, now });

// The engine file the tile lists, and Raku's file store as a stand-in.
const manifest = (cid = ENGINE_CID) => ({ resources: { '/': { src: { $link: 'bafkreipage' } }, '/engine.wasm': { src: { $link: cid } } } });
const SOURCE = { did: TILE_DID, pds: 'https://pds.fakepds.net', manifest: manifest() };
function store(byCid) {
  const asked = [];
  return { asked, async get(pds, did, cid, budget) { asked.push({ pds, did, cid, left: budget.left }); const b = byCid[cid]; return b ? b.slice().buffer : null; } };
}
const nodeWorker = () => {
  const w = new Worker(new URL('./fixtures/prism/node-worker.mjs', import.meta.url));
  const shim = { terminated: false, onmessage: null, onerror: null,
    postMessage: (m, transfer) => w.postMessage(m, transfer),
    terminate: () => { shim.terminated = true; return w.terminate(); } };
  w.on('message', (data) => shim.onmessage && shim.onmessage({ data }));
  w.on('error', (err) => shim.onerror && shim.onerror(err));
  return shim;
};

test('Prism: its address, its collection in the "Raku" set, its one approved engine (P2, P7)', async () => {
  assert.equal(P.collection, 'cafe.thunderbird.prism.game');
  assert.equal(PRISM_COLLECTION, P.collection);
  assert.deepEqual({ ...P.tile }, { did: TILE_DID, rkey: '3n2ww7ntilcx6' });
  assert.ok(rakuSet().repo.includes(P.collection));
  const lex = JSON.parse(readFileSync(new URL('../lexicons/cafe.thunderbird.authRaku.json', import.meta.url), 'utf8'));
  assert.ok(lex.defs.main.permissions[0].collection.includes(P.collection), 'the permission set on disk lists it too');
  assert.equal(savesName('prism'), 'Prism');
  assert.deepEqual(gamesForTile(TILE_DID, '3n2ww7ntilcx6'), [P]);
  assert.deepEqual(gamesForTile(TILE_DID, '3mwvoqidyqd24'), [GAME_SAVES.cosmicjunkyard], 'Cosmic Junkyard unchanged');
  assert.deepEqual([...P.engine.approved], [ENGINE_CID]);
  assert.equal(await rawCid(ENGINE), ENGINE_CID, 'the test engine is the approved one, byte for byte');
  assert.equal(P.engine.path, '/engine.wasm');
  assert.equal(P.engine.maxBytes, 64 * 1024);
  assert.equal(P.engine.timeoutMs, 1000);
});

test('the copies of the tile\'s engine loader and record check are unchanged (when the prism-tile folder is beside)', (t) => {
  const dir = process.env.PRISM_DIR || fileURLToPath(new URL('../../prism-tile/', import.meta.url));
  if (!existsSync(`${dir}/engine/engine.js`)) { t.skip(`prism-tile isn't at ${dir}`); return; }
  const body = (f) => readFileSync(f, 'utf8').split('\n').filter((l) => !/^\/\/ (COPY|engine\.wasm's bytes; refuses|against its engine|Edit it there)/.test(l)).join('\n');
  assert.equal(body(new URL('../src/games/prism-engine.js', import.meta.url)), readFileSync(`${dir}/engine/engine.js`, 'utf8'));
  assert.equal(body(new URL('../src/games/prism-record.js', import.meta.url)), readFileSync(`${dir}/tile/prism-record.js`, 'utf8'));
  assert.deepEqual(new Uint8Array(readFileSync(`${dir}/engine/engine.wasm`)), ENGINE);
});

test('the record Raku writes: the game\'s own fields, its address and version, exactly the lexicon (P6, P9)', async () => {
  const sent = await freeSent();
  const r = made(sent);
  assert.equal(r.problem, undefined);
  assert.deepEqual(Object.keys(r.record), ['$type', 'game', 'mode', 'seed', 'moves', 'board', 'filled', 'empty', 'rainbowRows', 'score', 'createdAt']);
  assert.equal(r.record.$type, 'cafe.thunderbird.prism.game');
  assert.deepEqual(r.record.game, GAME_REF);
  assert.equal(r.record.score, 15);
  assert.equal(r.record.rainbowRows, 1);
  assert.equal(r.record.createdAt, NOW.toISOString());
  assert.notEqual(r.record.moves, sent.moves, 'its own copy');
  // refused: anything the lexicon doesn't allow
  const bad = (over, problem) => assert.equal(made({ ...sent, ...over }).problem, problem, JSON.stringify(over));
  bad({ extra: 1 }, 'unknown field extra');
  bad({ $type: 'x' }, 'unknown field $type');
  bad({ game: { uri: 'at://x', cid: 'y' } }, 'unknown field game');
  bad({ engine: ENGINE_CID }, 'unknown field engine');
  bad({ seed: -1 }, 'seed');
  bad({ seed: 2 ** 32 }, 'seed');
  bad({ seed: 1.5 }, 'seed');
  bad({ day: '2026-11-22' }, 'day');                         // a free-play game claiming a day
  bad({ mode: 'practice' }, 'mode');
  bad({ moves: [] }, 'moves');
  bad({ moves: [...FREE_MOVES, ...FREE_MOVES, 0] }, 'moves');
  bad({ moves: [48] }, 'moves');
  bad({ board: sent.board.slice(1) }, 'board');
  bad({ board: [...sent.board.slice(1), 'pink-3'] }, 'board');
  bad({ board: [...sent.board.slice(1), null] }, 'board');
  bad({ filled: 13 }, 'filled');
  bad({ empty: 1 }, 'empty');                                  // filled + empty must be 12
  bad({ rainbowRows: 4 }, 'rainbowRows');
  bad({ score: 22 }, 'score');
  assert.equal(made(null).problem, 'not an object');
  assert.equal(checkPrismRecord({ ...r.record, engine: ENGINE_CID }), null, 'the engine field Raku adds fits');
  assert.equal(checkPrismRecord({ ...r.record, engine: 'not a cid' }), 'engine');
});

test('a daily game: today\'s or yesterday\'s Denver day only, and never a seed (P9, P14)', async () => {
  assert.equal(denverDay(NOW), '2026-11-22');
  assert.equal(denverDay(new Date('2026-11-23T06:59:00Z')), '2026-11-22', 'still Nov 22 in Denver');
  assert.equal(denverDay(new Date('2026-11-23T07:00:00Z')), '2026-11-23');
  assert.equal(dayBefore('2026-03-01'), '2026-02-28');
  assert.equal(dayBefore('2026-01-01'), '2025-12-31');
  const today = await dailySent('2026-11-22');
  assert.equal(made(today).problem, undefined);
  assert.deepEqual(Object.keys(made(today).record), ['$type', 'game', 'mode', 'day', 'moves', 'board', 'filled', 'empty', 'rainbowRows', 'score', 'createdAt']);
  assert.equal(made(await dailySent('2026-11-21')).problem, undefined, 'yesterday\'s');
  assert.match(made(await dailySent('2026-11-20')).problem, /^day/, 'two days ago');
  assert.match(made(await dailySent('2026-11-23')).problem, /^day/, 'tomorrow');
  assert.equal(made({ ...today, seed: 5 }).problem, 'seed', 'a daily game carrying a seed');
  assert.equal(made({ ...today, day: '2026-02-30' }).problem, 'day');
  assert.equal(made({ ...today, day: '2026-11-22T00' }).problem, 'day');
  // just after midnight in Denver, yesterday's game still saves
  assert.equal(made(await dailySent('2026-11-22'), new Date('2026-11-23T07:30:00Z')).problem, undefined);
});

test('decideWrite: only Prism\'s own tile, only into its collection; the record checked before anything else', async () => {
  const sent = await freeSent();
  const msg = readSaveMessage({ action: UP, payload: { kind: 'write-record', id: 'save-1', action: 'create', collection: P.collection, record: sent } });
  const d = decideWrite(msg, RUNNING, { now: NOW });
  assert.equal(d.game, P);
  assert.equal(d.record.score, 15);
  assert.equal(d.record.engine, undefined, 'the engine is added only once it has checked the game');
  assert.equal(decideWrite(msg, { ...RUNNING, rkey: '3mwvoqidyqd24' }).error, 'not-allowed', 'Cosmic Junkyard\'s tile can\'t save Prism games');
  assert.equal(decideWrite({ ...msg, collection: GAME_SAVES.cosmicjunkyard.collection }, RUNNING).error, 'not-allowed', 'nor Prism\'s a run');
  assert.equal(decideWrite({ ...msg, record: { ...sent, score: 'x' } }, RUNNING, { now: NOW }).error, 'invalid');
});

test('in the engine: the moves must replay to exactly the board and score, a finished game (P3, P6)', async () => {
  const sent = await freeSent();
  const rec = made(sent).record;
  assert.deepEqual(await checkInEngine(ENGINE, rec), { ok: true });
  assert.deepEqual(await checkInEngine(ENGINE, made(await dailySent()).record), { ok: true });
  // a tampered score, board, rainbow count
  assert.equal((await checkInEngine(ENGINE, { ...rec, score: 16 })).ok, false);
  assert.equal((await checkInEngine(ENGINE, { ...rec, rainbowRows: 2 })).ok, false);
  const board = [...rec.board]; board[0] = board[0] === 'red-1' ? 'red-2' : 'red-1';
  assert.equal((await checkInEngine(ENGINE, { ...rec, board })).ok, false);
  // a free-play game's board claimed as a daily game: the day's dice aren't seed 2's
  const claimed = { ...rec, mode: 'daily', day: '2026-11-22' }; delete claimed.seed;
  assert.equal((await checkInEngine(ENGINE, claimed)).ok, false);
  // another seed's dice
  assert.equal((await checkInEngine(ENGINE, { ...rec, seed: 3 })).ok, false);
  // a game not finished: the last move left off (and the board and score made to match it)
  const e = await loadEngine(ENGINE);
  const part = e.replay({ seed: 2 }, FREE_MOVES.slice(0, 11));
  assert.equal(part, null, 'the engine itself replays only finished games');
  e.start(2); for (const m of FREE_MOVES.slice(0, 11)) e.place(Math.floor(m / 12), m % 12);
  const unfinished = made(recordFromGame({ mode: 'free', seed: 2 }, e.state())).record;
  assert.equal((await checkInEngine(ENGINE, unfinished)).ok, false);
});

test('in the engine: one that asks for imports, or starts with too much memory, is refused', async () => {
  const rec = made(await freeSent()).record;
  // (module (import "env" "f" (func)))
  const imports = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 2, 9, 1, 3, 0x65, 0x6e, 0x76, 1, 0x66, 0, 0]);
  assert.deepEqual(await checkInEngine(imports, rec), { ok: false, problem: 'the engine asks for imports' });
  // (module (memory (export "memory") 32)): 2 MB to start
  const big = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 5, 3, 1, 0, 32, 7, 10, 1, 6, 0x6d, 0x65, 0x6d, 0x6f, 0x72, 0x79, 2, 0]);
  assert.deepEqual(await checkInEngine(big, rec), { ok: false, problem: 'the engine asks for too much memory' });
  assert.equal((await checkInEngine(new Uint8Array([1, 2, 3]), rec)).ok, false, 'not wasm at all');
});

test('fetching the engine: only an approved CID, from the tile\'s own account, at most 64 KB, its bytes hashed (P7)', async () => {
  const files = store({ [ENGINE_CID]: ENGINE });
  const got = await fetchEngine(P.engine, SOURCE, { files });
  assert.equal(got.cid, ENGINE_CID);
  assert.deepEqual(got.bytes, ENGINE);
  assert.deepEqual(files.asked, [{ pds: 'https://pds.fakepds.net', did: TILE_DID, cid: ENGINE_CID, left: 64 * 1024 }]);
  // another engine (a rules change Raku hasn't approved)
  const other = await rawCid(fixture('bonus4.wasm'));
  const r1 = await fetchEngine(P.engine, { ...SOURCE, manifest: manifest(other) }, { files: store({ [other]: fixture('bonus4.wasm') }) });
  assert.equal(r1.error, 'not-allowed');
  assert.match(r1.problem, /isn't one Raku has approved/);
  // no engine listed
  assert.equal((await fetchEngine(P.engine, { ...SOURCE, manifest: { resources: { '/': {} } } }, { files })).error, 'not-allowed');
  assert.equal((await fetchEngine(P.engine, null, { files })).error, 'not-allowed');
  // bytes that don't hash to the CID listed (a server handing back something else)
  const wrong = await fetchEngine(P.engine, SOURCE, { files: store({ [ENGINE_CID]: fixture('bonus4.wasm') }) });
  assert.deepEqual(wrong, { problem: "the engine's bytes don't match its CID", error: 'invalid' });
  // couldn't fetch
  assert.equal((await fetchEngine(P.engine, SOURCE, { files: store({}) })).error, 'failed');
  assert.equal((await fetchEngine(P.engine, SOURCE, { files: { async get() { throw new Error('net'); } } })).error, 'failed');
});

test('in a worker: the very worker file, ended afterwards; an engine that never ends is stopped at the time limit', { timeout: 20000 }, async () => {
  const rec = made(await freeSent()).record;
  let w;
  const make = () => (w = nodeWorker());
  assert.deepEqual(await runInWorker({ makeWorker: make, game: 'prism', bytes: ENGINE, record: rec, timeoutMs: 5000 }), { ok: true });
  assert.ok(w.terminated, 'ended');
  const r = await runInWorker({ makeWorker: make, game: 'prism', bytes: ENGINE, record: { ...rec, score: 3 }, timeoutMs: 5000 });
  assert.equal(r.ok, false);
  assert.match(r.problem, /doesn't match/);
  assert.equal((await runInWorker({ makeWorker: make, game: 'tetris', bytes: ENGINE, record: rec, timeoutMs: 5000 })).problem, 'no engine check for this game');
  const t0 = Date.now();
  const endless = await runInWorker({ makeWorker: make, game: 'prism', bytes: fixture('endless.wasm'), record: rec, timeoutMs: 1000 });
  assert.deepEqual(endless, { ok: false, problem: 'the engine took too long' });
  assert.ok(Date.now() - t0 < 4000, 'stopped about when the time limit ran out');
  assert.ok(w.terminated, 'the endless one ended');
  assert.deepEqual(await runInWorker({ makeWorker: () => { throw new Error('no workers'); }, game: 'prism', bytes: ENGINE, record: rec, timeoutMs: 1000 }), { ok: false, problem: "couldn't start the engine" });
});

test('checkWithEngine: the record gains engine (the CID it was checked with); any other engine is refused', { timeout: 20000 }, async () => {
  const rec = made(await freeSent()).record;
  const ok = await checkWithEngine(P, rec, SOURCE, { files: store({ [ENGINE_CID]: ENGINE }), makeWorker: nodeWorker });
  assert.deepEqual(Object.keys(ok.record), ['$type', 'game', 'engine', 'mode', 'seed', 'moves', 'board', 'filled', 'empty', 'rainbowRows', 'score', 'createdAt']);
  assert.equal(ok.record.engine, ENGINE_CID);
  assert.equal(checkPrismRecord(ok.record), null);
  const tampered = await checkWithEngine(P, { ...rec, score: 16 }, SOURCE, { files: store({ [ENGINE_CID]: ENGINE }), makeWorker: nodeWorker });
  assert.equal(tampered.error, 'invalid');
  // the engine decides: approve bonus4 in a copy of Prism's entry, and the real game's score no longer checks
  const b4 = fixture('bonus4.wasm'), b4cid = await rawCid(b4);
  const P4 = { ...P, engine: { ...P.engine, approved: [b4cid] } };
  const r4 = await checkWithEngine(P4, rec, { ...SOURCE, manifest: manifest(b4cid) }, { files: store({ [b4cid]: b4 }), makeWorker: nodeWorker });
  assert.equal(r4.error, 'invalid', 'a rainbow row worth 4 gives 16, not 15');
  const endless = fixture('endless.wasm'), ecid = await rawCid(endless);
  const PE = { ...P, engine: { ...P.engine, approved: [ecid] } };
  const re = await checkWithEngine(PE, rec, { ...SOURCE, manifest: manifest(ecid) }, { files: store({ [ecid]: endless }), makeWorker: nodeWorker });
  assert.deepEqual(re, { problem: 'the engine took too long', error: 'invalid' });
  // games without an engine pass straight through (Cosmic Junkyard)
  const cj = { a: 1 };
  assert.equal((await checkWithEngine(GAME_SAVES.cosmicjunkyard, cj, null, {})).record, cj);
});

test('the source of the running tile: a tab\'s started tile, a tile post\'s place now', () => {
  const m = manifest();
  assert.deepEqual(runningSource({ saveSource: { did: TILE_DID, rkey: 'r', pds: 'https://p.example.com', tile: m, recordCid: 'x', name: 'Prism' } }), { did: TILE_DID, pds: 'https://p.example.com', manifest: m });
  assert.equal(runningSource({ saveSource: null }), null);
  const here = { uri: `at://${TILE_DID}/ing.dasl.masl/3n2ww7ntilcx6`, did: TILE_DID, pds: 'https://p.example.com', d: { manifest: m, cid: 'c' } };
  assert.deepEqual(runningSource({ post: true, trail: { here } }), { did: TILE_DID, pds: 'https://p.example.com', manifest: m });
  assert.equal(runningSource({ post: true, trail: { here: { ...here, pds: null } } }), null);
  assert.equal(runningSource(null), null);
});

// listRecords, as an account server answers (newest first), from a stand-in with pages.
function repo(records, { pageSize = 100, fail = false } = {}) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (fail) return new Response('{"error":"InternalServerError"}', { status: 500, headers: { 'content-type': 'application/json' } });
    const u = new URL(url);
    const start = Number(u.searchParams.get('cursor') || 0);
    const limit = Number(u.searchParams.get('limit'));
    const page = records.slice(start, start + Math.min(limit, pageSize));
    const body = { records: page };
    if (start + page.length < records.length) body.cursor = String(start + page.length);
    return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  };
  return { calls, fetchImpl };
}
const rec = (n, value) => ({ uri: `at://did:plc:me/cafe.thunderbird.prism.game/3m${n}`, cid: 'bafyreix', value: { $type: PRISM_COLLECTION, ...value } });
const daily = (n, day, createdAt = `${day}T20:00:00.000Z`) => rec(n, { mode: 'daily', day, createdAt });
const free = (n, createdAt) => rec(n, { mode: 'free', seed: n, createdAt });

test('once a day (P8): Raku looks in the player\'s own repo for a daily game for that day', async () => {
  const look = (records, opts = {}, key = '2026-11-22') => { const r = repo(records, opts); return savedBefore({ pds: 'https://pds.fakepds.net', did: 'did:plc:me', game: P, key, fetchImpl: r.fetchImpl }).then((x) => ({ ...x, calls: r.calls })); };
  const found = await look([free(9, '2026-11-22T21:00:00Z'), daily(8, '2026-11-22'), daily(7, '2026-11-21')]);
  assert.equal(found.found, 'at://did:plc:me/cafe.thunderbird.prism.game/3m8');
  assert.match(found.calls[0], /^https:\/\/pds\.fakepds\.net\/xrpc\/com\.atproto\.repo\.listRecords\?repo=did%3Aplc%3Ame&collection=cafe\.thunderbird\.prism\.game&limit=100$/);
  assert.equal((await look([daily(7, '2026-11-21'), free(6, '2026-11-21T10:00:00Z')])).found, null, 'yesterday\'s doesn\'t count for today');
  assert.equal((await look([])).found, null, 'nothing saved yet');
  // yesterday's game saved just after midnight (Denver) still counts for yesterday
  assert.equal((await look([daily(9, '2026-11-21', '2026-11-22T07:10:00Z')], {}, '2026-11-21')).found, 'at://did:plc:me/cafe.thunderbird.prism.game/3m9');
  // many free-play games first: it reads on, a page at a time
  const many = Array.from({ length: 250 }, (_, i) => free(1000 - i, '2026-11-22T22:00:00Z'));
  const deep = await look([...many, daily(5, '2026-11-22')], { pageSize: 100 });
  assert.equal(deep.found, 'at://did:plc:me/cafe.thunderbird.prism.game/3m5');
  assert.equal(deep.calls.length, 3);
  assert.match(deep.calls[1], /&cursor=100$/);
  // it stops once records are older than the day could be saved
  const old = await look([...Array.from({ length: 100 }, (_, i) => free(900 - i, '2026-11-21T22:00:00Z')), ...Array.from({ length: 100 }, (_, i) => free(500 - i, '2026-11-20T22:00:00Z'))]);
  assert.equal(old.found, null);
  assert.equal(old.calls.length, 1, 'no second page: everything on it was from before Nov 22');
  // couldn't tell: then Raku doesn't save
  assert.equal((await look([], { fail: true })).unknown, true);
  const endless = Array.from({ length: 1200 }, (_, i) => free(5000 - i, '2026-11-22T23:00:00Z'));
  assert.equal((await look(endless)).unknown, true, 'past ten pages it stops rather than guess');
  const bad = repo([]); bad.fetchImpl = async () => new Response('not json');
  assert.equal((await savedBefore({ pds: 'https://pds.fakepds.net', did: 'did:plc:me', game: P, key: '2026-11-22', fetchImpl: bad.fetchImpl })).unknown, true);
  assert.equal((await savedBefore({ pds: 'https://10.0.0.1', did: 'did:plc:me', game: P, key: '2026-11-22', fetchImpl: repo([]).fetchImpl })).unknown, true, 'a private address is refused (net.js)');
  assert.equal(onceSince('2026-11-22'), Date.parse('2026-11-22T00:00:00Z'));
  assert.equal(oncePer({ mode: 'daily', day: '2026-11-22' }), '2026-11-22');
  assert.equal(oncePer({ mode: 'free', seed: 4 }), null, 'free play: any number');
});

test('the words: labels, what the record holds, why a second daily game isn\'t saved (P9)', async () => {
  const d = made(await dailySent()).record, f = made(await freeSent()).record;
  assert.equal(label(d), 'Prism · daily, Nov 22');
  assert.equal(label(f), 'Prism · free play');
  assert.equal(P.label, label);
  assert.equal(describeGame(f), "It shows your score (15) for a free play game (dice of its own), your board and your 12 moves, so anyone can replay the game with Prism's own engine to check its score.");
  assert.match(describeGame(d), /^It shows your score \(-?\d+\) for the daily game for Nov 22 \(the same dice for everyone\), your board and your \d+ moves?, so anyone/);
  assert.equal(describeRecord(P, f), describeGame(f));
  assert.match(describeRecord(GAME_SAVES.cosmicjunkyard, { score: 3, day: '2026-11-22' }), /^It shows your score \(3\), the day's course/, 'Cosmic Junkyard\'s words unchanged');
  assert.equal(onceTaken('alice.test', d), '@alice.test has already saved the daily Prism game for Nov 22. One daily game a day is saved to each account; free play games can be saved any time.');
});
