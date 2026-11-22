// Game saves (claude/cosmic-junkyard-v2-plan.md, CJ2-5 to CJ2-11): the plain rules in src/game-saves.js, and the copy
// of Cosmic Junkyard's record check (src/games/cosmicjunkyard-run.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readSaveMessage, gamesForTile, runningTile, canSaveMessage, statusMessage, resultMessage, decideWrite, decideOpen, createSaveBudget, describeRun,
  depthOver, recordShapeOk,
} from '../src/game-saves.js';
import { UP, DOWN } from '../src/renderers.js';
import { GAME_SAVES, GAME_SAVE_LIMITS, rakuSet, savesName } from '../src/config.js';
import { createAccounts } from '../src/auth.js';
import { checkRunRecord } from '../src/games/cosmicjunkyard-run.js';

const CJ = GAME_SAVES.cosmicjunkyard;
const RUNNING = { did: 'did:plc:6vxjigxrqizmbo56gojxico3', rkey: '3mwvoqidyqd24', cid: 'bafyreiabcdefghijklmnopqrstuvwxyz234567abcdefghijklmnop' };
const NOW = new Date('2026-11-19T18:00:10.000Z');
const SENT = { score: 187, day: '2026-11-19', playedAt: '2026-11-19T18:00:00.000Z', tally: { dodged: 30, hit: 5, saucers: 6, aliens: 4 } };
const MOVES = { frame: { width: 48, height: 48 }, steps: 2600, changes: [{ at: 3, go: 'left' }, { at: 40, go: 'stop' }, { at: 90, go: 'right' }] };
const up = (payload) => ({ action: UP, payload });
const write = (over = {}) => readSaveMessage(up({ kind: 'write-record', id: 'run-1', action: 'create', collection: CJ.collection, record: SENT, ...over }));

test('Cosmic Junkyard: its address, its collection, in the "Raku" set (CJ2-6, CJ2-7, CJ2-9)', () => {
  assert.equal(CJ.collection, 'cafe.thunderbird.cosmicjunkyard.run');
  assert.deepEqual({ ...CJ.tile }, { did: 'did:plc:6vxjigxrqizmbo56gojxico3', rkey: '3mwvoqidyqd24' });
  assert.ok(rakuSet().repo.includes(CJ.collection));
  assert.equal(savesName('cosmicjunkyard'), 'Cosmic Junkyard');
  assert.equal(savesName('sevenup'), 'Seven-Up');
  assert.ok(!Object.keys(GAME_SAVES).some((id) => ['sevenup', 'daisy'].includes(id)), 'a game id is not a table id (Always shares one list)');
});

test('reading the messages: write-record and open-record only, on the data channel', () => {
  assert.deepEqual(write(), { kind: 'write', id: 'run-1', action: 'create', collection: CJ.collection, record: SENT });
  assert.equal(write({ id: '' }).id, null);
  assert.equal(write({ id: 'x'.repeat(GAME_SAVE_LIMITS.idChars + 1) }).id, null);
  assert.equal(write({ id: 7 }).id, null);
  assert.deepEqual(readSaveMessage(up({ kind: 'open-record', uri: 'at://x' })), { kind: 'open', uri: 'at://x' });
  assert.equal(readSaveMessage(up({ kind: 'hello', v: 1 })), null);
  assert.equal(readSaveMessage({ action: DOWN, payload: { kind: 'write-record' } }), null);
  assert.equal(readSaveMessage(up([1])), null);
  assert.equal(readSaveMessage(null), null);
});

test('only the game\'s own tile is offered saving, any version (CJ2-9, CJ2-14)', () => {
  assert.deepEqual(gamesForTile(RUNNING.did, RUNNING.rkey), [CJ]);
  assert.deepEqual(gamesForTile(RUNNING.did, '3mwvoqidyqd25'), []);
  assert.deepEqual(gamesForTile('did:plc:someoneelseaaaaaaaaaaaaa', RUNNING.rkey), []);
  assert.deepEqual(canSaveMessage([CJ]), { action: DOWN, payload: { kind: 'can-save', collections: ['cafe.thunderbird.cosmicjunkyard.run'] } });
});

test('the tile running: a tab\'s (what it opened) or a tile post\'s place now (Play here, PG1)', () => {
  const D = RUNNING.did, CID = RUNNING.cid;
  // a tab: its keep, a tile with the version it ran
  assert.deepEqual(runningTile({ keep: { kind: 'tile', did: D, rkey: RUNNING.rkey, name: 'x', by: '', cid: CID } }), RUNNING);
  assert.equal(runningTile({ keep: { kind: 'tile', did: D, rkey: RUNNING.rkey } }), null, 'no version: no saving');
  assert.equal(runningTile({ keep: { kind: 'table' } }), null);
  assert.equal(runningTile({ keep: null }), null);
  assert.equal(runningTile(null), null);
  // a tile post: the place it is at now (the post's own tile, the version it was posted with)
  const place = (uri, did, cid) => ({ uri, did, d: { cid, name: 'Cosmic Junkyard' }, name: 'Cosmic Junkyard' });
  const trail = (...places) => ({ get here() { return places[places.length - 1]; } });
  const post = (...places) => ({ post: true, keep: undefined, trail: trail(...places) });
  const own = place(`at://${D}/ing.dasl.masl/${RUNNING.rkey}`, D, CID);
  assert.deepEqual(runningTile(post(own)), RUNNING);
  assert.deepEqual(gamesForTile(runningTile(post(own)).did, runningTile(post(own)).rkey), [CJ], 'the game at its own address may save from a post');
  // ...its address may name the account by handle: the did is the place's own
  assert.deepEqual(runningTile(post(place(`at://thunderbird.cafe/ing.dasl.masl/${RUNNING.rkey}`, D, CID))), RUNNING);
  // ...a place reached by a way: that place, with the version read on arrival; elsewhere, no game of its own
  const away = place(`at://${D}/ing.dasl.masl/3elsewhereaaa`, D, 'bafyreielsewhere');
  assert.deepEqual(runningTile(post(own, away)), { did: D, rkey: '3elsewhereaaa', cid: 'bafyreielsewhere' });
  assert.deepEqual(gamesForTile(D, '3elsewhereaaa'), []);
  // ...and back again: the game's own tile once more
  assert.deepEqual(runningTile(post(own, away, own)), RUNNING);
  // nothing usable: no saving
  assert.equal(runningTile(post(place(`at://${D}/ing.dasl.masl/${RUNNING.rkey}`, D, null))), null, 'no version');
  assert.equal(runningTile(post(place(`at://${D}/app.bsky.feed.post/${RUNNING.rkey}`, D, CID))), null, 'not a tile');
  assert.equal(runningTile(post(place(`at://${D}/ing.dasl.masl/`, D, CID))), null);
  assert.equal(runningTile({ post: true, trail: trail() }), null);
  assert.equal(runningTile({ post: true }), null);
  // a post never reads a keep (a post's pane has none; a stray one is ignored)
  assert.equal(runningTile({ post: true, keep: { kind: 'tile', did: D, rkey: RUNNING.rkey, cid: CID }, trail: trail() }), null);
});

test('the answers, as the tile reads them', () => {
  assert.deepEqual(statusMessage('run-1', 'asking'), { action: DOWN, payload: { kind: 'write-record-status', id: 'run-1', state: 'asking' } });
  assert.throws(() => statusMessage('run-1', 'done'));
  assert.deepEqual(resultMessage('run-1', { ok: true, uri: 'at://a/b/c', handle: 'h.test' }).payload, { kind: 'write-record-result', id: 'run-1', ok: true, uri: 'at://a/b/c', handle: 'h.test' });
  assert.deepEqual(resultMessage('run-1', { ok: false, error: 'declined' }).payload, { kind: 'write-record-result', id: 'run-1', ok: false, error: 'declined' });
  assert.throws(() => resultMessage('run-1', { ok: false, error: 'nope' }));
});

test('a write, decided: Raku fills in the game and the version running; the game\'s own fields only', () => {
  const d = decideWrite(write(), RUNNING, { now: NOW });
  assert.equal(d.game, CJ);
  assert.deepEqual(d.record, { $type: CJ.collection, game: { uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3mwvoqidyqd24', cid: RUNNING.cid }, ...SENT, createdAt: NOW.toISOString() });
  assert.equal(checkRunRecord(d.record), null);
  // a game naming another game, or its own version, doesn't get to: those aren't its fields
  assert.equal(decideWrite(write({ record: { ...SENT, game: { uri: 'at://x/ing.dasl.masl/y', cid: 'bafyreixx' } } }), RUNNING, { now: NOW }).error, 'invalid');
  assert.equal(decideWrite(write({ record: { ...SENT, $type: CJ.collection } }), RUNNING, { now: NOW }).error, 'invalid');
  // with moves
  const m = decideWrite(write({ record: { ...SENT, moves: MOVES } }), RUNNING, { now: NOW });
  assert.deepEqual(m.record.moves, MOVES);
  assert.match(describeRun(m.record), /3 changes of direction/);
  assert.doesNotMatch(describeRun(d.record), /moves/);
});

test('refused: another tile, another collection, not create, a bad record, a stale or future time', () => {
  assert.equal(decideWrite(write(), { ...RUNNING, rkey: 'other' }, { now: NOW }).error, 'not-allowed');
  assert.equal(decideWrite(write(), null, { now: NOW }).error, 'not-allowed');
  assert.equal(decideWrite(write(), { ...RUNNING, cid: undefined }, { now: NOW }).error, 'not-allowed');
  assert.equal(decideWrite(write({ collection: 'cafe.thunderbird.tile.post' }), RUNNING, { now: NOW }).error, 'not-allowed');
  assert.equal(decideWrite(write({ action: 'update' }), RUNNING, { now: NOW }).error, 'invalid');
  assert.equal(decideWrite(write({ id: '' }), RUNNING, { now: NOW }).error, 'invalid');
  for (const bad of [{ ...SENT, score: 1.5 }, { ...SENT, score: 99999 }, { ...SENT, day: '2026-13-01' }, { ...SENT, extra: true },
    { ...SENT, tally: { ...SENT.tally, hit: -1 } }, { ...SENT, moves: { ...MOVES, changes: [{ at: 5, go: 'jump' }] } },
    { ...SENT, moves: { ...MOVES, changes: [{ at: 9, go: 'left' }, { at: 4, go: 'right' }] } }, { ...SENT, moves: { ...MOVES, frame: { width: 0, height: 48 } } },
    { ...SENT, playedAt: '2026-11-17T18:00:00.000Z' }, { ...SENT, playedAt: '2026-11-19T19:00:00.000Z' }, 'a string', null]) {
    assert.equal(decideWrite(write({ record: bad }), RUNNING, { now: NOW }).error, 'invalid', JSON.stringify(bad));
  }
});

test('"See it" opens only an address Raku wrote for this tile (CJ2-11)', () => {
  const written = new Set(['at://did:plc:me/cafe.thunderbird.cosmicjunkyard.run/3m2a']);
  assert.equal(decideOpen({ kind: 'open', uri: 'at://did:plc:me/cafe.thunderbird.cosmicjunkyard.run/3m2a' }, written), 'at://did:plc:me/cafe.thunderbird.cosmicjunkyard.run/3m2a');
  assert.equal(decideOpen({ kind: 'open', uri: 'at://did:plc:me/app.bsky.feed.post/3m2a' }, written), null);
  assert.equal(decideOpen({ kind: 'open', uri: 'https://example.com' }, written), null);
});

test('one save at a time, at most perLoad a load', () => {
  const b = createSaveBudget(2);
  assert.ok(b.start('a'));
  assert.ok(!b.start('b'), 'one at a time');
  b.end();
  assert.ok(b.start('b'));
  b.end();
  assert.ok(!b.start('c'), 'the allowance is spent');
});

test('"Always" for a game is kept per account and game, and listed with the tables\'', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  const a = createAccounts(storage);
  a.add('did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', 'a.test');
  a.add('did:plc:bbbbbbbbbbbbbbbbbbbbbbbb', 'b.test');
  a.setAlways('did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', 'cosmicjunkyard', true);
  a.setAlways('did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', 'sevenup', true);
  assert.ok(a.hasAlways('did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', 'cosmicjunkyard'));
  assert.ok(!a.hasAlways('did:plc:bbbbbbbbbbbbbbbbbbbbbbbb', 'cosmicjunkyard'));
  assert.deepEqual(a.alwaysList().map((e) => e.tableId).sort(), ['cosmicjunkyard', 'sevenup']);
  a.remove('did:plc:aaaaaaaaaaaaaaaaaaaaaaaa');
  assert.deepEqual(a.alwaysList(), []);
});

// ---------- the Game Host Kit's stress-round rules (claude/raku-kit-round-notes.md, RK3) ----------

const deep = (n) => { let v = { score: 1 }; for (let i = 1; i < n; i += 1) v = { a: v }; return v; };

test('a record over 64 KB, or nested deeper than 32, is refused as invalid before the game’s own check (RK3)', () => {
  assert.equal(GAME_SAVE_LIMITS.recordChars, 64 * 1024);
  assert.equal(GAME_SAVE_LIMITS.recordDepth, 32);
  assert.equal(recordShapeOk(SENT), true);
  assert.equal(recordShapeOk(deep(32)), true);
  assert.equal(recordShapeOk(deep(33)), false);
  assert.equal(recordShapeOk(deep(40)), false);
  assert.equal(recordShapeOk(deep(2000)), false);                     // without overflowing the stack
  assert.equal(recordShapeOk({ pad: 'x'.repeat(70 * 1024) }), false);
  assert.equal(recordShapeOk({ pad: 'x'.repeat(60 * 1024) }), true);
  const loop = { score: 1 }; loop.self = loop;                          // a window message can carry a loop
  assert.equal(recordShapeOk(loop), false);
  for (const bad of [null, 'a string', [1, 2], 7]) assert.equal(recordShapeOk(bad), false);
  // through decideWrite: invalid, with the reason, before recordFrom ever sees it
  const big = decideWrite(write({ record: { ...SENT, pad: 'x'.repeat(70 * 1024) } }), RUNNING, { now: NOW });
  assert.deepEqual(big, { error: 'invalid', problem: 'too big or too deep' });
  assert.equal(decideWrite(write({ record: deep(2000) }), RUNNING, { now: NOW }).problem, 'too big or too deep');
  // the order: another tile is still not-allowed first, whatever the record
  assert.equal(decideWrite(write({ record: deep(2000) }), { ...RUNNING, rkey: 'other' }, { now: NOW }).error, 'not-allowed');
  assert.equal(depthOver({ a: [{ b: 1 }] }, 2), true);
  assert.equal(depthOver({ a: [{ b: 1 }] }, 3), false);
});
