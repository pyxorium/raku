// Saving Contagion games (claude/contagion-tile-plan.md, stage 4: CT2, CT6, CT7, CT9, CT12): the first game that declares
// itself. Raku keeps no copy of its rules: the tile's declaration, lexicon copy and engine (approved together by their
// CIDs) are fetched and checked (src/engine-runner.js fetchDeclaredSet, checkDeclared), the record's shape checked by the
// lexicon and its house rules by the declaration (src/games/declared-game.js), and the engine asked the standard question
// in a worker (src/engine-worker.js, run here in a Node worker thread).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { GAME_SAVES, rakuSet, savesName, CONTAGION_COLLECTION } from '../src/config.js';
import { gamesForTile, decideWrite, savedBefore } from '../src/game-saves.js';
import { rawCid, fetchDeclaredSet, askInWorker, checkDeclared } from '../src/engine-runner.js';
import { checkDeclaration, checkShape, checkHouseRules, essentials, gameFields, standardCheck, rulesFor, dayIn, dayBefore, RAKU_CEILINGS } from '../src/games/declared-game.js';
import { hostMessage, OFFERS, BLIND_OFFERS } from '../src/sprite-games.js';

const C = GAME_SAVES.contagion;
const fixture = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/contagion/${name}`, import.meta.url)));
const ENGINE = fixture('engine.wasm');
const DECLARATION = fixture('declaration.json');
const LEXICON = fixture('cafe.thunderbird.contagion.game.json');
const DECL = JSON.parse(new TextDecoder().decode(DECLARATION));
const LEX = JSON.parse(new TextDecoder().decode(LEXICON));
const TILE_DID = 'did:plc:6vxjigxrqizmbo56gojxico3';
const RKEY = '3n33t44ehtksx';
const RUNNING = { did: TILE_DID, rkey: RKEY, cid: 'bafyreifof7imxh4jtvlfhgu7swxfkts7an432q5tc6gztqo2odgmafsb5i' };
const GAME_REF = { uri: `at://${TILE_DID}/ing.dasl.masl/${RKEY}`, cid: RUNNING.cid };
const NOW = new Date('2026-11-24T20:00:00.000Z');          // 1 pm in Denver, Nov 24
const TODAY = '2026-11-24';
const SET = C.declared.approved[0];

// Plays a game through the engine's own calls (no copy of its rules here): keeps the first type offered, rolls
// `rolls` times, then banks. → the result the game would send (its std_result).
const MOVES = ['roll', 'bank', 'defense', 'home', 'hospital', 'water'];
function playGame({ day, seed }, { rolls = 2 } = {}) {
  const x = new WebAssembly.Instance(new WebAssembly.Module(ENGINE), {}).exports;
  if (day) { const [y, m, d] = day.split('-').map(Number); x.start_daily(y, m, d); } else x.start_free(seed >>> 0);
  let rolled = 0;
  while (x.phase() !== 2) {
    if (x.phase() === 0) { const mask = x.eligible_mask(); x.move([2, 3, 4, 5].find((c) => mask & (1 << c))); }
    else x.move(rolled++ < rolls ? 0 : 1);
  }
  const len = x.std_result();
  return JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.std_output(), len)));
}
const made = (sent, now = NOW) => C.recordFrom(sent, { game: GAME_REF, now });

// The tile's files as its manifest lists them, and Raku's file store as a stand-in.
const manifest = (over = {}) => ({ resources: {
  '/': { src: { $link: 'bafkreipage' } },
  '/engine.wasm': { src: { ref: { $link: over.engine || SET.engine } } },
  '/declaration.json': { src: { ref: { $link: over.declaration || SET.declaration } } },
  '/cafe.thunderbird.contagion.game.json': { src: { ref: { $link: over.lexicon || SET.lexicon } } },
} });
const SOURCE = { did: TILE_DID, pds: 'https://pds.fakepds.net', manifest: manifest() };
function store(byCid) {
  const asked = [];
  return { asked, async get(pds, did, cid, budget) { asked.push({ pds, did, cid, left: budget.left }); const b = byCid[cid]; return b ? b.slice().buffer : null; } };
}
const FILES = { [SET.engine]: ENGINE, [SET.declaration]: DECLARATION, [SET.lexicon]: LEXICON };
const nodeWorker = () => {
  const w = new Worker(new URL('./fixtures/prism/node-worker.mjs', import.meta.url));
  const shim = { onmessage: null, onerror: null, postMessage: (m, t) => w.postMessage(m, t), terminate: () => w.terminate() };
  w.on('message', (data) => shim.onmessage && shim.onmessage({ data }));
  w.on('error', (err) => shim.onerror && shim.onerror(err));
  return shim;
};
const check = (record, { files = store(FILES), source = SOURCE, game = C, now = NOW } = {}) => checkDeclared(game, record, source, { files, makeWorker: nodeWorker, now });

test('Contagion: its address, its collection in the "Raku" set, its one approved set, told nothing about who plays', async () => {
  assert.equal(C.collection, 'cafe.thunderbird.contagion.game');
  assert.equal(CONTAGION_COLLECTION, C.collection);
  assert.deepEqual({ ...C.tile }, { did: TILE_DID, rkey: RKEY });
  assert.ok(rakuSet().repo.includes(C.collection));
  const lex = JSON.parse(readFileSync(new URL('../lexicons/cafe.thunderbird.authRaku.json', import.meta.url), 'utf8'));
  assert.ok(lex.defs.main.permissions[0].collection.includes(C.collection), 'the permission set on disk lists it too');
  assert.equal(savesName('contagion'), 'Contagion');
  assert.deepEqual(gamesForTile(TILE_DID, RKEY), [C]);
  assert.deepEqual(gamesForTile(TILE_DID, '3n2ww7ntilcx6'), [GAME_SAVES.prism], 'Prism unchanged');
  assert.equal(C.declared.approved.length, 1);
  assert.equal(await rawCid(ENGINE), SET.engine);
  assert.equal(await rawCid(DECLARATION), SET.declaration);
  assert.equal(await rawCid(LEXICON), SET.lexicon);
  assert.equal(C.tellsPlayer, false);
  assert.equal(DECL.identity, 'none', 'the declaration says so too');
  assert.ok(!C.engine && !C.oncePer && !C.label && !C.describe, 'Raku keeps no rules, words or record check of its own for it');
  // a game not told who plays is offered neither the player nor the character (CT9)
  assert.deepEqual(hostMessage().payload.offers, [...OFFERS]);
  assert.deepEqual(hostMessage({ blind: true }).payload.offers, ['save', 'open-record']);
  assert.deepEqual([...BLIND_OFFERS], ['save', 'open-record']);
});

test('the fixtures are the published tile\'s files (when contagion-tile sits beside raku)', { skip: !existsSync(new URL('../../contagion-tile/tile/declaration.json', import.meta.url)) && 'contagion-tile isn\'t beside raku' }, () => {
  for (const [fx, file] of [['engine.wasm', 'engine.wasm'], ['declaration.json', 'declaration.json'], ['cafe.thunderbird.contagion.game.json', 'cafe.thunderbird.contagion.game.json']]) {
    assert.ok(Buffer.from(fixture(fx)).equals(readFileSync(new URL(`../../contagion-tile/tile/${file}`, import.meta.url))), fx);
  }
});

test('the declaration: the approved one is within Raku\'s ceilings; each loosening is refused (CT12)', () => {
  assert.equal(checkDeclaration(DECL, C), null);
  const loose = (f) => { const d = structuredClone(DECL); f(d); return checkDeclaration(d, C); };
  assert.match(loose((d) => { d.houseRules.daily.atMost = 2; }), /at most one a day/);
  assert.match(loose((d) => { d.houseRules.daily.window = ['today', 'yesterday', 'tomorrow']; }), /window/);
  assert.match(loose((d) => { d.engine.limits.bytes = 128 * 1024; }), /limits/);
  assert.match(loose((d) => { d.engine.limits.milliseconds = 5000; }), /limits/);
  assert.match(loose((d) => { d.engine.limits.memoryBytes = 8 * 1024 * 1024; }), /limits/);
  assert.match(loose((d) => { d.network = 'some'; }), /network/);
  assert.match(loose((d) => { d.identity = 'player'; }), /identity/);
  assert.match(loose((d) => { d.writes.collection = 'app.bsky.feed.post'; }), /writes/);
  assert.match(loose((d) => { d.writes.perSave = 2; }), /writes/);
  assert.match(loose((d) => { d.writes.maxBytes = 1024 * 1024; }), /writes/);
  assert.match(loose((d) => { d.reads.push({ collection: 'app.bsky.graph.follow', whose: 'anyone', by: 'the host', why: 'x' }); }), /reads/);
  assert.match(loose((d) => { d.lexicon.id = 'app.bsky.feed.post'; }), /lexicon/);
  assert.match(loose((d) => { delete d.houseRules.modes.daily; }), /house rules/);
  assert.match(loose((d) => { d.engine.essentials.free.call = 'eval'; }), /essentials/);
  assert.match(loose((d) => { d.declaration = 2; }), /version 1/);
});

test('the record\'s shape, from the lexicon (CT6): what the game makes fits; what doesn\'t is caught', () => {
  const good = made(playGame({ day: TODAY })).record;
  assert.equal(checkShape(LEX, good), null, JSON.stringify(good));
  assert.equal(checkShape(LEX, { ...good, engine: SET.engine }), null, 'with the engine Raku adds');
  for (let seed = 1; seed < 200; seed++) assert.equal(checkShape(LEX, made(playGame({ seed }, { rolls: seed % 5 })).record), null);
  const bad = (r, why) => assert.ok(checkShape(LEX, r), why);
  bad({ ...good, extra: 1 }, 'an extra field');
  bad({ ...good, usedTypes: [] }, "House Dice's usedTypes");
  bad({ ...good, moves: [...good.moves, 'jump'] }, 'a word that is no move');
  bad({ ...good, moves: [2] }, 'a move as a number');
  bad({ ...good, grid: good.grid.slice(1) }, 'a short grid');
  bad({ ...good, grid: good.grid.map(() => 'contamination') }, 'contamination left on the grid');
  bad({ ...good, kept: { ...good.kept, extra: 0 } }, 'an extra tally');
  bad({ ...good, kept: { ...good.kept, defense: -1 } }, 'a negative tally');
  bad({ ...good, pass: 'yes' }, 'a pass that isn\'t a boolean');
  bad({ ...good, score: 99 }, 'a score past the lexicon');
  bad({ ...good, createdAt: 'yesterday' }, 'a bad time');
  bad({ ...good, game: { uri: 'https://example.com', cid: good.game.cid } }, 'a game that isn\'t a tile');
  const { ending, ...noEnding } = good;
  bad(noEnding, 'no ending');
  bad({ ...good, $type: 'cafe.thunderbird.prism.game' }, 'another $type');
});

test('what Raku takes from the tile: only the game\'s own fields; the host\'s are refused', () => {
  const sent = playGame({ seed: 7 });
  const { record } = made(sent);
  assert.deepEqual(Object.keys(record).slice(0, 2), ['$type', 'game']);
  assert.equal(record.$type, C.collection);
  assert.deepEqual(record.game, GAME_REF);
  assert.equal(record.createdAt, NOW.toISOString());
  assert.deepEqual(gameFields(record), sent);
  for (const k of ['$type', 'game', 'engine', 'createdAt']) assert.match(made({ ...sent, [k]: 'x' }).problem, /only the host fills in/);
  assert.equal(decideWrite({ id: 's1', action: 'create', collection: C.collection, record: sent }, RUNNING).game, C);
  assert.equal(decideWrite({ id: 's1', action: 'create', collection: C.collection, record: sent }, { ...RUNNING, rkey: '3n2xcopyelse' }).error, 'not-allowed', 'a copy at another address');
  assert.equal(decideWrite({ id: 's1', action: 'create', collection: 'cafe.thunderbird.prism.game', record: sent }, RUNNING).error, 'not-allowed', 'another game\'s collection');
});

test('the house rules, from the declaration: modes, and the daily window (today or yesterday in Denver)', () => {
  const daily = made(playGame({ day: TODAY })).record;
  const free = made(playGame({ seed: 9 })).record;
  assert.equal(checkHouseRules(DECL, daily, NOW), null);
  assert.equal(checkHouseRules(DECL, free, NOW), null);
  assert.match(checkHouseRules(DECL, { ...daily, seed: 5 }, NOW), /never carries seed/);
  assert.match(checkHouseRules(DECL, { ...free, day: TODAY }, NOW), /never carries day/);
  assert.match(checkHouseRules(DECL, { ...daily, day: undefined }, NOW), /needs day/);
  assert.match(checkHouseRules(DECL, { ...daily, mode: 'weekly' }, NOW), /mode/);
  assert.equal(dayIn('America/Denver', NOW), TODAY);
  assert.equal(checkHouseRules(DECL, made(playGame({ day: dayBefore(TODAY) })).record, NOW), null, 'yesterday');
  assert.match(checkHouseRules(DECL, made(playGame({ day: '2026-11-21' })).record, NOW), /today or yesterday/);
  assert.match(checkHouseRules(DECL, made(playGame({ day: '2026-11-25' })).record, NOW), /today or yesterday/, 'tomorrow');
});

test('the essentials (CT14): the moves as their positions in the lexicon\'s list of words', () => {
  const r = made(playGame({ seed: 11 }, { rolls: 3 })).record;
  const ask = essentials(DECL, LEX, r);
  assert.equal(ask.call, 'std_check_free');
  assert.deepEqual(ask.args, [11, r.moves.length]);
  assert.deepEqual(ask.moves, r.moves.map((w) => MOVES.indexOf(w)));
  assert.deepEqual(LEX.defs.main.record.properties.moves.items.enum, MOVES);
  const d = essentials(DECL, LEX, made(playGame({ day: TODAY })).record);
  assert.deepEqual(d.args.slice(0, 3), [2026, 11, 24]);
  assert.match(essentials(DECL, LEX, { ...r, moves: ['jump'] }).problem, /isn't one/);
});

test('the engine, asked the standard question in its own worker: its full result, label and line', async () => {
  const r = made(playGame({ day: TODAY })).record;
  const limits = { bytes: 64 * 1024, memoryBytes: 1024 * 1024 };
  const a = await askInWorker({ makeWorker: nodeWorker, bytes: ENGINE, ask: essentials(DECL, LEX, r), limits, timeoutMs: 1000 });
  assert.equal(a.ok, true, a.problem);
  assert.deepEqual(a.result, gameFields(r));
  assert.equal(a.label, 'Contagion · daily, Nov 24');
  assert.match(a.line, /^Contagion · daily, Nov 24: (contained, score \d+|containment failed)$/);
  // in Node directly too (the same function the worker runs)
  assert.deepEqual((await standardCheck(ENGINE, essentials(DECL, LEX, r), limits)).result, a.result);
  // refusals inside the worker
  const illegal = { ...r, moves: ['bank', ...r.moves] };
  const no = await askInWorker({ makeWorker: nodeWorker, bytes: ENGINE, ask: essentials(DECL, LEX, illegal), limits, timeoutMs: 1000 });
  assert.equal(no.ok, false);
  assert.match(no.problem, /move 1, bank/, 'the engine\'s own reason');
  const imp = await askInWorker({ makeWorker: nodeWorker, bytes: fixture('imports.wasm'), ask: essentials(DECL, LEX, r), limits, timeoutMs: 1000 });
  assert.match(imp.problem, /imports/);
  const free = made(playGame({ seed: 3 })).record;
  const t0 = Date.now();
  const endless = await askInWorker({ makeWorker: nodeWorker, bytes: fixture('endless.wasm'), ask: essentials(DECL, LEX, free), limits, timeoutMs: 500 });
  assert.match(endless.problem, /took too long/);
  assert.ok(Date.now() - t0 < 5000);
  const small = await standardCheck(ENGINE, essentials(DECL, LEX, r), { bytes: 1024, memoryBytes: limits.memoryBytes });
  assert.match(small.problem, /too big/);
  const tight = await standardCheck(ENGINE, essentials(DECL, LEX, r), { bytes: limits.bytes, memoryBytes: 64 * 1024 });
  assert.match(tight.problem, /too much memory/);
});

test('checkDeclared: an approved set and an honest game: saved with its engine, the prompt\'s words from the engine and the declaration', async () => {
  const files = store(FILES);
  const r = made(playGame({ day: TODAY })).record;
  const got = await check(r, { files });
  assert.ok(got.record, got.problem);
  assert.equal(got.record.engine, SET.engine);
  assert.deepEqual(Object.keys(got.record).slice(0, 3), ['$type', 'game', 'engine']);
  assert.deepEqual(gameFields(got.record), gameFields(r));
  assert.deepEqual(files.asked.map((a) => a.cid), [SET.declaration, SET.engine, SET.lexicon], 'the declaration first, then the engine and lexicon it names');
  assert.ok(files.asked.every((a) => a.did === TILE_DID && a.pds === SOURCE.pds), 'from the tile\'s own account');
  assert.equal(got.rules.label(got.record), 'Contagion · daily, Nov 24');
  assert.match(got.rules.describe(got.record), /No network\. Saves one game record\. Doesn't see your account\.$/);
  assert.match(got.rules.describe(got.record), /^The engine's own check: Contagion · daily, Nov 24: /);
  assert.equal(got.rules.oncePer(got.record), TODAY);
  const free = await check(made(playGame({ seed: 12345 })).record);
  assert.ok(free.record);
  assert.equal(free.rules.label(), 'Contagion · free play');
  assert.equal(free.rules.oncePer(free.record), null, 'free play: any number');
  assert.equal(got.rules.onceTaken('alice.test', got.record), '@alice.test has already saved the daily Contagion game for Nov 24. One daily game a day is saved to each account; free play games can be saved any time.');
});

test('checkDeclared refuses: a set not approved, tampered bytes, a loosened declaration, a tampered result, an illegal move, mode fields, a day out of range', async () => {
  const r = made(playGame({ seed: 77 }, { rolls: 3 })).record;
  const daily = made(playGame({ day: TODAY })).record;
  const err = async (rec, opts, error, why) => {
    const got = await check(rec, opts);
    assert.equal(got.record, undefined, why);
    assert.equal(got.error, error, `${why}: ${got.problem}`);
    return got.problem;
  };
  // the approved set, each file
  const otherEngine = fixture('fullset4.wasm');
  const oe = await rawCid(otherEngine);
  assert.match(await err(r, { source: { ...SOURCE, manifest: manifest({ engine: oe }) }, files: store({ ...FILES, [oe]: otherEngine }) }, 'not-allowed', 'another engine'), /engine .* isn't the one approved/);
  const looseBytes = new TextEncoder().encode(new TextDecoder().decode(DECLARATION).replace('"atMost": 1', '"atMost": 2'));
  const ld = await rawCid(looseBytes);
  const files = store({ ...FILES, [ld]: looseBytes });
  assert.match(await err(r, { source: { ...SOURCE, manifest: manifest({ declaration: ld }) }, files }, 'not-allowed', 'another declaration'), /declaration .* isn't one Raku has approved/);
  assert.ok(!files.asked.length, 'a declaration not approved is never fetched');
  const lb = new TextEncoder().encode(new TextDecoder().decode(LEXICON).replace('"maximum": 20', '"maximum": 99'));
  const lc = await rawCid(lb);
  assert.match(await err(r, { source: { ...SOURCE, manifest: manifest({ lexicon: lc }) }, files: store({ ...FILES, [lc]: lb }) }, 'not-allowed', 'another lexicon copy'), /lexicon copy .* isn't the one approved/);
  // tampered bytes behind an approved CID
  const flipped = ENGINE.slice(); flipped[100] ^= 1;
  assert.match(await err(r, { files: store({ ...FILES, [SET.engine]: flipped }) }, 'invalid', 'tampered engine bytes'), /don't match its CID/);
  assert.match(await err(r, { files: store({ ...FILES, [SET.declaration]: looseBytes }) }, 'invalid', 'tampered declaration bytes'), /don't match its CID/);
  // a loosened declaration, even if someone approved it: Raku's ceilings refuse it (CT12)
  const careless = { ...C, declared: { ...C.declared, approved: [{ ...SET, declaration: ld }] } };
  assert.match(await err(r, { game: careless, source: { ...SOURCE, manifest: manifest({ declaration: ld }) }, files: store({ ...FILES, [ld]: looseBytes }) }, 'invalid', 'two dailies a day'), /more than Raku allows .*at most one a day/);
  // a tampered result: the engine's answer doesn't match
  assert.match(await err({ ...r, score: r.score + 1 }, {}, 'invalid', 'a changed score'), /doesn't match what its moves give/);
  assert.match(await err({ ...r, fullSetBonus: !r.fullSetBonus }, {}, 'invalid', 'a changed bonus'), /doesn't match/);
  assert.match(await err({ ...r, resourceCount: 0, kept: { ...r.kept, home: 0, hospital: 0, water: 0 } }, {}, 'invalid', 'a changed tally'), /doesn't match/);
  // an illegal move: the engine's own reason
  const twice = await (async () => {
    for (let seed = 1; seed < 3000; seed++) {
      const x = playGame({ seed }, { rolls: 4 });
      const h = x.moves.indexOf('home');
      if (h >= 0) return { ...x, moves: [...x.moves.slice(0, h + 2), 'home', ...x.moves.slice(h + 2)] };
    }
    return null;
  })();
  assert.match(await err(made(twice).record, {}, 'invalid', 'home kept twice'), /the engine says no: /);
  assert.match(await err({ ...r, moves: ['bank', ...r.moves] }, {}, 'invalid', 'a bank before a keep'), /the engine says no: a move the rules don't allow there \(move 1, bank\)/);
  // mode fields and the day window: the house rules
  assert.match(await err({ ...daily, seed: 5 }, {}, 'invalid', 'a daily carrying a seed'), /house rules \(daily never carries seed\)|lexicon/);
  assert.match(await err({ ...r, day: TODAY }, {}, 'invalid', 'free play carrying a day'), /house rules \(free never carries day\)/);
  assert.match(await err(made(playGame({ day: '2026-11-20' })).record, {}, 'invalid', 'a day out of range'), /today or yesterday/);
  // the shape
  assert.match(await err({ ...r, extra: true }, {}, 'invalid', 'an extra field'), /doesn't fit the lexicon \(unknown field extra\)/);
  // an engine that never ends, if one were ever approved: ended at the declared time
  const endless = fixture('endless.wasm');
  const ec = await rawCid(endless);
  const risky = { ...C, declared: { ...C.declared, approved: [{ ...SET, engine: ec }] } };
  assert.match(await err(r, { game: risky, source: { ...SOURCE, manifest: manifest({ engine: ec }) }, files: store({ ...FILES, [ec]: endless }) }, 'invalid', 'an endless engine'), /took too long/);
});

test('once a day (from the declaration): a second daily for the same day is found in the account\'s repo', async () => {
  const first = await check(made(playGame({ day: TODAY })).record);
  const game = { ...C, ...first.rules };
  const listed = [{ uri: `at://did:plc:alice/${C.collection}/3n33aaaa`, value: first.record }];
  const fetchImpl = async () => new Response(JSON.stringify({ records: listed }), { headers: { 'content-type': 'application/json' } });
  const found = await savedBefore({ pds: 'https://pds.fakepds.net', did: 'did:plc:alice', game, key: TODAY, fetchImpl });
  assert.equal(found.found, listed[0].uri);
  const none = await savedBefore({ pds: 'https://pds.fakepds.net', did: 'did:plc:alice', game, key: dayBefore(TODAY), fetchImpl });
  assert.equal(none.found, null);
});

test('Raku\'s ceilings themselves', () => {
  assert.equal(RAKU_CEILINGS.engineBytes, 64 * 1024);
  assert.equal(RAKU_CEILINGS.engineMemoryBytes, 1024 * 1024);
  assert.equal(RAKU_CEILINGS.engineMs, 1000);
  assert.equal(RAKU_CEILINGS.dailyAtMost, 1);
  assert.deepEqual([...RAKU_CEILINGS.dailyWindow], ['today', 'yesterday']);
  assert.ok(DECL.writes.maxBytes <= RAKU_CEILINGS.recordBytes);
  assert.equal(rulesFor(C, DECL, { label: 'L', line: 'X' }).label(), 'L');
});
