// Daisy's saved state in Raku (claude/ship-captain-crew-plan.md, DS1 to DS14): knowing the file, the checkpoint, the
// words, and saving in the right order. The match itself and its checks are the house's (daisy-tiles, test/saved.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { standing, withAccount, saverOf, checkpointRecord, checkpointSays, tableInFile, readCheckpoint, markPickedUp, saveMatch, checkpointAccount, DAISY_SAVE_WORDS, MATCH_FILE_NAME } from '../src/tables/daisy-save.js';
import { TABLES, coversCheckpoint, rakuSet, RAKU_SCOPE } from '../src/config.js';
import { buildSavedTile } from '../src/tile-save.js';
import { readTileFile } from '../src/tile-file.js';
import { rawCid } from '../src/tables/pinned.js';
import { createAuth } from '../src/auth.js';

const KEY = '3my4x2bvovy2r', FILE = 'bafkreib', NEW = 'bafkreic';
const ME = { did: 'did:plc:rqbqpaaluty5v47jwciowpik', handle: 'pyxorium.com' };
const DATA = { game: 'daisy', v: 1, seat: 1, match: { matchId: KEY, target: 25, players: [{ did: 'reader:you', handle: 'you', glaze: 'jade' }, { did: 'did:plc:hd2efebmfhpqcusfya4lguce', handle: 'dicesprite.thunderbird.cafe', glaze: 'glow', bot: true }], firstPlayer: 1, commitments: [], lastReveals: [], turns: [] } };

test('the card: who is ahead, always your turn; the honest check line, never "nothing has changed"', () => {
  assert.equal(standing({ seat: 1, scores: [12, 7] }), 'Picking up your match against the bot. You’re up 12 to 7, your turn.');
  assert.equal(standing({ seat: 1, scores: [3, 9] }), 'Picking up your match against the bot. The bot is up 9 to 3, your turn.');
  assert.equal(standing({ seat: 1, scores: [0, 0] }), 'Picking up your match against the bot. It’s 0 all, your turn.');
  assert.doesNotMatch(Object.values(DAISY_SAVE_WORDS).filter((x) => typeof x === 'string').join(' '), /nothing has changed|cheat|tamper/i);
  assert.match(DAISY_SAVE_WORDS.line, /public note/);
});

test('the checkpoint: the match, the file, the time, nothing about the play; what it says about a file', () => {
  const rec = checkpointRecord('cafe.thunderbird.daisy.checkpoint', { matchId: KEY, file: FILE, savedAt: '2026-12-21T12:00:00.000Z' });
  assert.deepEqual(rec, { $type: 'cafe.thunderbird.daisy.checkpoint', matchId: KEY, file: FILE, savedAt: '2026-12-21T12:00:00.000Z' });
  assert.throws(() => checkpointRecord('x', { matchId: '../other', file: FILE }));
  assert.equal(checkpointSays(rec, { matchId: KEY, file: FILE }), 'ok');
  assert.equal(checkpointSays({ ...rec, file: NEW }, { matchId: KEY, file: FILE }), 'older');
  assert.equal(checkpointSays({ ...rec, pickedUpAt: 'x' }, { matchId: KEY, file: FILE }), 'used');
  for (const v of [null, {}, { matchId: 'other', file: FILE }, { matchId: KEY }]) assert.equal(checkpointSays(v, { matchId: KEY, file: FILE }), 'unknown');
});

test('your seat takes the account that saves; the bot\'s seat and the rest are left alone; who saved it is read warily', () => {
  const d = withAccount(DATA, ME);
  assert.deepEqual([d.match.players[0].did, d.match.players[0].handle, d.match.players[0].glaze], [ME.did, ME.handle, 'jade']);
  assert.deepEqual(d.match.players[1], DATA.match.players[1]);
  assert.equal(DATA.match.players[0].handle, 'you');
  assert.deepEqual(saverOf(d), ME);
  assert.equal(saverOf(DATA), null, '"you" is nobody\'s account');
  for (const x of [null, {}, { match: {} }, { seat: 5, match: { players: [] } }]) assert.equal(saverOf(x), null);
  assert.equal(withAccount({ match: {} }, ME), null);
});

test('the permission: the checkpoint joined "Raku"; an older sign-in doesn\'t cover it, "Play Daisy" neither', () => {
  assert.ok(rakuSet().repo.includes('cafe.thunderbird.daisy.checkpoint'));
  assert.ok(coversCheckpoint(RAKU_SCOPE, TABLES.daisy));
  assert.ok(!coversCheckpoint('atproto repo:cafe.thunderbird.daisy.match', TABLES.daisy));
  assert.ok(!coversCheckpoint('atproto include:cafe.thunderbird.daisy.authPlay', TABLES.daisy));
  assert.ok(!coversCheckpoint(RAKU_SCOPE, TABLES.sevenup), 'Seven-Up has none');
});

const enc = new TextEncoder();
async function house(text = 'the house') {
  const files = { '/': enc.encode(`<p>${text}</p>`), '/house.js': enc.encode(text) };
  const cids = {}, resources = {};
  for (const [p, b] of Object.entries(files)) { cids[await rawCid(b)] = b; resources[p] = { src: { $type: 'blob', ref: { $link: await rawCid(b) }, mimeType: 'text/html', size: b.length }, 'content-type': 'text/html' }; }
  return { tile: { name: 'Daisy house', resources }, getFile: async (cid) => cids[cid].buffer.slice(0) };
}
const REC = 'bafyreidwwralslcgks5hwet7adtcthwti74k7vo47bcuipbwcqmspqk5zu';
async function houseFile(h, rkey = 'h1') {
  const r = await buildSavedTile({ source: { did: ME.did, rkey, tile: h.tile, recordCid: REC, name: 'Daisy house' }, getFile: h.getFile });
  assert.ok(r.ok, r.reason);
  return r.bytes;
}
const tableOf = (rkey, more = {}) => ({ id: 'daisy', checkpoint: { collection: 'cafe.thunderbird.daisy.checkpoint' }, house: { uri: `at://${ME.did}/ing.dasl.masl/${rkey}`, cid: REC }, earlier: [], ...more });

function fakes({ covers = true, current = ME, put = async () => ({ uri: 'x', cid: 'y' }) } = {}) {
  const log = [];
  const auth = {
    list: () => (current ? [current] : []), current: () => current, known: () => true, restore: async () => true,
    coversCheckpoint: () => covers, scopeFor: () => 'raku', whenReady: async () => {},
    openWindow: () => { log.push('window'); return {}; }, signIn: async () => { covers = true; return current.did; },
    putRecord: async (did, x) => { log.push(['put', did, x]); return put(did, x); },
  };
  return { log, auth };
}
const run = (over = {}, f = fakes()) => new Promise((resolve) => {
  const h = over.houseFile;
  saveMatch({ auth: f.auth, table: tableOf('h1'), host: null, houseFile: h, driver: { account: null, askMatch: async () => ({ ok: true, data: DATA }), hold: (on) => f.log.push(['hold', on]), moved: (again) => { f.log.push(['moved']); f.again = again; }, ...over.driver },
    say: (t) => f.log.push(['say', t]), download: (bytes, name) => f.log.push(['download', name, bytes]), onDone: (ok) => resolve({ ok, log: f.log, auth: f.auth }) });
});

test('saving: the checkpoint names the very file handed over, and is written first; Raku knows that file again', async () => {
  const h = await house();
  const { ok, log } = await run({ houseFile: () => houseFile(h) });
  assert.equal(ok, true);
  const kinds = log.map((x) => x[0]);
  assert.ok(kinds.indexOf('hold') < kinds.indexOf('put') && kinds.indexOf('put') < kinds.indexOf('download'));
  assert.equal(kinds.at(-1), 'moved', 'the match ends here once the file is handed over');
  const [, did, put] = log.find((x) => x[0] === 'put');
  const [, name, bytes] = log.find((x) => x[0] === 'download');
  assert.equal(name, MATCH_FILE_NAME);
  assert.equal(did, ME.did);
  assert.equal(put.rkey, KEY); assert.equal(put.collection, 'cafe.thunderbird.daisy.checkpoint');
  assert.equal(put.record.file, await rawCid(bytes));
  assert.deepEqual(Object.keys(put.record), ['$type', 'matchId', 'file', 'savedAt']);
  const r = await readTileFile(bytes);
  assert.equal(r.state.status, 'ok');
  assert.deepEqual(saverOf(r.state.data), ME);
  const rec = async () => ({ cid: REC, value: { tile: h.tile } });
  const found = await tableInFile(r, { tables: { daisy: tableOf('h1') }, tileRecord: rec });
  assert.equal(found.house.cid, REC);
  // an earlier house on the list (DS14); one Raku doesn't know; the right name on other files; a plain house file
  const later = tableOf('h2', { earlier: [tableOf('h1').house] });
  assert.equal((await tableInFile(r, { tables: { daisy: later }, tileRecord: rec })).house.uri, tableOf('h1').house.uri);
  assert.equal(await tableInFile(r, { tables: { daisy: tableOf('h2') }, tileRecord: rec }), null);
  const other = await house('something else');
  assert.equal(await tableInFile(r, { tables: { daisy: tableOf('h1') }, tileRecord: async () => ({ cid: REC, value: { tile: other.tile } }) }), null);
  assert.equal(await tableInFile(r, { tables: { daisy: tableOf('h1') }, tileRecord: async () => ({ cid: 'bafyother', value: { tile: h.tile } }) }), null);
  assert.equal(await tableInFile(await readTileFile(await houseFile(h)), { tables: { daisy: tableOf('h1') }, tileRecord: rec }), null, 'no match in it: a tile file as before');
  await assert.rejects(tableInFile(r, { tables: { daisy: tableOf('h1') }, tileRecord: async () => { throw new Error('down'); } }));
});

test('not saved: mid-turn, before, over, no answer; a checkpoint that couldn\'t be written hands over no file', async () => {
  const h = await house();
  for (const why of ['mid-turn', 'before', 'over', 'no-answer']) {
    const { ok, log } = await run({ houseFile: () => houseFile(h), driver: { askMatch: async () => ({ ok: false, why }) } });
    assert.equal(ok, false);
    assert.equal(log.at(-1)[1], DAISY_SAVE_WORDS[why]);
    assert.ok(!log.some((x) => x[0] === 'put' || x[0] === 'download'));
  }
  const down = await run({ houseFile: () => houseFile(h) }, fakes({ put: async () => { throw new Error('500'); } }));
  assert.equal(down.ok, false);
  assert.ok(!down.log.some((x) => x[0] === 'download' || x[0] === 'moved'));
  assert.deepEqual(down.log.filter((x) => x[0] === 'hold').at(-1), ['hold', false], 'the match goes on at the table');
});

test('a sign-in from before the checkpoint joined "Raku": the small window opens straight from the press, then it saves', async () => {
  const h = await house();
  const f = fakes({ covers: false });
  const p = run({ houseFile: () => houseFile(h) }, f);
  assert.equal(f.log[0], 'window', 'before anything that waits');
  assert.equal((await p).ok, true);
});

test('picking up: the account must be the saver\'s; the mark keeps the rest and carries the CID it was read at', async () => {
  let asked = null;
  await new Promise((r) => checkpointAccount({ auth: { ...fakes().auth, list: () => [ME, { did: 'did:plc:other', handle: 'o.test' }], current: () => ({ did: 'did:plc:other', handle: 'o.test' }) }, table: tableOf('h1'), host: null, want: ME, title: '', lede: '', onReady: (a) => { asked = a; r(); } }));
  assert.deepEqual(asked, ME, 'the saver\'s, not the current one');
  const table = tableOf('h1');
  const value = checkpointRecord(table.checkpoint.collection, { matchId: KEY, file: FILE });
  const resolver = { record: async (did, c, k) => { assert.deepEqual([did, c, k], [ME.did, table.checkpoint.collection, KEY]); return { cid: 'bafyread', value }; } };
  const read = await readCheckpoint({ resolver, table, saver: ME, matchId: KEY, file: FILE });
  assert.equal(read.says, 'ok');
  const f = fakes();
  await markPickedUp({ auth: f.auth, table, account: ME, matchId: KEY, read, now: () => 'T' });
  assert.deepEqual(f.log[0][2], { collection: table.checkpoint.collection, rkey: KEY, record: { ...value, pickedUpAt: 'T' }, swapRecord: 'bafyread', validate: false });
  const gone = await readCheckpoint({ resolver: { record: async () => { throw Object.assign(new Error('x'), { code: 'not-found' }); } }, table, saver: ME, matchId: KEY, file: FILE });
  assert.equal(gone.says, 'unknown');
  await assert.rejects(readCheckpoint({ resolver: { record: async () => { throw Object.assign(new Error('x'), { code: 'timeout' }); } }, table, saver: ME, matchId: KEY, file: FILE }));
});

test('the earlier list is empty for now (the first house couldn\'t save)', () => { assert.deepEqual([...TABLES.daisy.earlier], []); assert.equal(typeof createAuth, 'function'); });
