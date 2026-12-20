// Saving a tile file with its state (tile save state, rung 2, build 3; claude/tile-save-state-notes.md, R2-7, R2-9):
// Raku's writer (withState in src/tile-save.js) against the reference writer (pyxorium/state-counter-tile df74f64,
// scripts/lib/tile-state-file.js, copied unchanged into test/fixtures/tile-state/reference/): the same bytes for the same
// file and data; read back by Raku's reader (status ok) and by the reference's readTileFile; the tile's CID (its
// header's) the same with or without state; saving again keeps one state block; the proof blocks of a Raku-saved tile kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { withState, stateBlockValue, buildSavedTile, encodeDagCbor, rawCid, varint } from '../src/tile-save.js';
import { readTileFile, base32Lower, TILE_STATE } from '../src/tile-file.js';
import { checkState } from '../src/save-state.js';
import * as ref from './fixtures/tile-state/reference/tile-state-file.js';

const FIX = (name) => new Uint8Array(readFileSync(fileURLToPath(new URL(`./fixtures/tile-state/${name}`, import.meta.url))));
const PLAIN = FIX('state-counter.tile');
const WITH42 = FIX('state-counter-42.tile');
const TILE_CID = 'bafyreie5vtukjaeqhpzzabxf66hp7yec53dlw4ivjwcttmic5pkgfw72au';   // the samples' header (state-counter-tile df74f64)
const te = new TextEncoder();
const sha = (b) => new Uint8Array(createHash('sha256').update(b).digest());
const cbCid = (bytes) => new Uint8Array([0x01, 0x71, 0x12, 0x20, ...sha(bytes)]);
const str = (cid) => 'b' + base32Lower(cid);
const same = (a, b, msg) => assert.equal(Buffer.compare(Buffer.from(a), Buffer.from(b)), 0, msg);
const ok = async (p) => { const r = await p; assert.equal(r.ok, true, r.reason || r.why); return r; };
const stateBlocks = async (bytes) => (await ok(ref.readTileFile(bytes))).blocks.filter((b) => b.codec === 0x71 && ref.decodeDagCbor(b.data, { maxDepth: 1000 })?.$type === 'tile-state');

// The kinds of data a tile might hand over, as the reference's tests try them (plus a few more).
const DATA = [
  { v: 1, count: 42 },
  { v: 1, count: 0 },
  {},
  [],
  'just text',
  0,
  -7,
  Number.MAX_SAFE_INTEGER,
  0.1,
  -1.5e300,
  true,
  { 'é': 'ünïcode 🌊', bb: [1, 2, { c: null }], a: false, aa: 'order' },
  { $link: 'bafyreie5vtukjaeqhpzzabxf66hp7yec53dlw4ivjwcttmic5pkgfw72au' },   // a plain map, never a link
  JSON.parse('{"__proto__": {"x": 1}, "y": 2}'),
  { board: Array.from({ length: 200 }, (_, i) => ({ i, f: i / 3, s: `cell ${i}` })) },
];

test('the real samples: Raku writes the reference\'s file byte for byte (plain + 42 = the 42 sample; the 42 sample, just the tile = plain)', async () => {
  const a = await ok(withState(PLAIN, { v: 1, count: 42 }));
  same(a.bytes, WITH42, 'plain + { v: 1, count: 42 } is state-counter-42.tile');
  assert.equal(a.headerCid, TILE_CID);
  assert.equal(a.withState, true);
  const b = await ok(withState(WITH42, null));
  same(b.bytes, PLAIN, '"Just the tile" from the 42 file is state-counter.tile');
  assert.equal(b.withState, false);
  const c = await ok(withState(WITH42, { v: 1, count: 43 }));
  same(c.bytes, (await ok(ref.addState(WITH42, { v: 1, count: 43 }))).bytes, 'saving again: the reference\'s addState');
});

test('every kind of data: the same bytes as the reference, read back by both readers, the same tile CID', async () => {
  for (const data of DATA) {
    const label = JSON.stringify(data).slice(0, 60);
    const mine = await ok(withState(PLAIN, data));
    same(mine.bytes, (await ok(ref.addState(PLAIN, data))).bytes, `the reference's bytes for ${label}`);
    same(mine.bytes.subarray(0, PLAIN.length), PLAIN, `the tile part untouched for ${label}`);
    const raku = await readTileFile(mine.bytes);
    assert.equal(raku.ok, true, raku.reason);
    assert.equal(raku.state.status, 'ok', label);
    assert.deepEqual(raku.state.data, JSON.parse(JSON.stringify(data)), label);
    const theirs = await ok(ref.readTileFile(mine.bytes));
    assert.equal(theirs.state.status, 'ok', label);
    assert.equal(theirs.headerCid, TILE_CID, label);
  }
});

test('the block itself: { $type: "tile-state", version: 1, tile: <the header CID>, data } in DAG-CBOR\'s key order', async () => {
  const body = stateBlockValue(TILE_CID, { v: 1, count: 42 });
  const ours = ref.decodeDagCbor(body);
  assert.deepEqual(Object.keys(ours), ['data', 'tile', '$type', 'version']);
  assert.equal(ours.$type, TILE_STATE.type);
  assert.equal(ours.version, 1);
  assert.ok(ours.tile instanceof ref.Link);
  assert.equal(ours.tile.cid, TILE_CID);
  same(body, ref.encodeBlockValue({ $type: 'tile-state', version: 1, data: { v: 1, count: 42 }, tile: new ref.Link(TILE_CID) }));
});

test('save, open, save again: one state block each time, always the newest, the tile CID never changing', async () => {
  let file = PLAIN;
  for (let n = 1; n <= 4; n++) {
    file = (await ok(withState(file, { v: 1, count: n }))).bytes;
    assert.equal((await stateBlocks(file)).length, 1, `one state block after save ${n}`);
    const r = await readTileFile(file);
    assert.equal(r.ok, true, r.reason);
    assert.deepEqual(r.state, { status: 'ok', data: { v: 1, count: n } });
    assert.equal((await ok(ref.readTileFile(file))).headerCid, TILE_CID);
  }
  file = (await ok(withState(file, null))).bytes;
  assert.equal((await stateBlocks(file)).length, 0);
  same(file, PLAIN);
  // a file carrying a state block that isn't the last (another writer's), and one for another tile: both go
  const other = await ref.makeStateBlock({ tile: 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', data: { v: 9 } });
  const odd = ref.concat([PLAIN.subarray(0, PLAIN.length), other.bytes]);
  const fixed = await ok(withState(odd, { v: 1, count: 5 }));
  assert.equal((await stateBlocks(fixed.bytes)).length, 1);
  assert.deepEqual((await readTileFile(fixed.bytes)).state, { status: 'ok', data: { v: 1, count: 5 } });
});

test('a Raku-saved tile with its proof: progress added and replaced, the proof blocks and savedFrom kept, the header untouched', async () => {
  const PAGE = te.encode('<!doctype html><h1>A saved tile</h1>');
  const tile = { name: 'Counter', resources: { '/': { src: { $type: 'blob', ref: { $link: await rawCid(PAGE) }, mimeType: 'text/html', size: PAGE.length }, 'content-type': 'text/html' } } };
  const recordBytes = te.encode('the record');
  const commit = encodeDagCbor({ did: 'did:plc:x', version: 3, sig: new Uint8Array([1, 2, 3]) });
  const header = encodeDagCbor({ roots: [{ $link: str(cbCid(commit)) }], version: 1 });
  const parts = [...varint(header.length), ...header];
  for (const d of [commit, recordBytes]) { const c = cbCid(d); parts.push(...varint(c.length + d.length), ...c, ...d); }
  const saved = await ok(buildSavedTile({
    source: { did: 'did:plc:x', rkey: 'r', tile, recordCid: str(cbCid(recordBytes)), name: 'Counter' },
    getFile: async () => PAGE.slice().buffer, fetchProof: async () => new Uint8Array(parts).buffer, now: () => new Date('2026-12-20T12:00:00Z'),
  }));
  const plainBack = await readTileFile(saved.bytes);
  const once = await ok(withState(saved.bytes, { v: 1, count: 3 }));
  const twice = await ok(withState(once.bytes, { v: 1, count: 4 }));
  for (const [file, count] of [[once.bytes, 3], [twice.bytes, 4]]) {
    const r = await readTileFile(file);
    assert.equal(r.ok, true, r.reason);
    assert.deepEqual(r.state, { status: 'ok', data: { v: 1, count } });
    assert.deepEqual(r.savedFrom, plainBack.savedFrom, 'savedFrom and the proof as before');
    assert.equal(r.savedFrom.proof, true);
    same(file.subarray(0, saved.bytes.length), saved.bytes, 'the saved tile in front, untouched');
    assert.equal((await ok(ref.readTileFile(file))).headerCid, (await ok(ref.readTileFile(saved.bytes))).headerCid);
  }
  same((await ok(withState(twice.bytes, null))).bytes, saved.bytes, '"Just the tile" gives back the saved tile, proof and all');
});

test('what can\'t go in: not plain JSON, over 1 MB as a block, a file that isn\'t one', async () => {
  for (const bad of [new Map(), new Date(), () => 1, NaN, Infinity, { a: undefined }, [1, , 3], Object.create({ x: 1 })]) {
    assert.deepEqual(await withState(PLAIN, bad), { ok: false, why: 'not-json' }, String(bad));
  }
  let deep = 1; for (let i = 0; i < TILE_STATE.maxJsonDepth + 1; i++) deep = [deep];
  assert.deepEqual(await withState(PLAIN, deep), { ok: false, why: 'not-json' });
  const loop = {}; loop.self = loop;
  assert.deepEqual(await withState(PLAIN, loop), { ok: false, why: 'not-json' });
  assert.deepEqual(await withState(PLAIN, 'x'.repeat(TILE_STATE.maxBytes)), { ok: false, why: 'too-big' });
  // under 1 MB as JSON (what rung 1's check measures), over it as DAG-CBOR (floats take 9 bytes): too big all the same,
  // as the reader would say too-big
  const floats = Array.from({ length: 120000 }, () => 0.1);
  assert.equal(checkState(floats).ok, true);
  assert.deepEqual(await withState(PLAIN, floats), { ok: false, why: 'too-big' });
  assert.equal((await ref.addState(PLAIN, floats)).ok, false);
  for (const junk of [new Uint8Array(0), new Uint8Array([0xff, 0xff, 0xff]), PLAIN.subarray(0, PLAIN.length - 10), new Uint8Array([5, 1, 2])]) {
    assert.deepEqual(await withState(junk, { v: 1 }), { ok: false, why: 'unreadable' });
  }
});

test("the worker's answer is taken warily: the whole file must come back, each file's place inside it", async () => {
  const { readTileFileInWorker } = await import('../src/tile-file.js');
  const asFile = (bytes) => ({ size: bytes.length, name: 'x.tile', arrayBuffer: async () => bytes.slice().buffer });
  const fake = (answer) => () => { const w = { onmessage: null, postMessage: () => w.onmessage({ data: { ok: true, name: 'x', manifest: {}, totalBytes: 0, state: { status: 'none' }, ...answer } }), terminate() {} }; return w; };
  const run = (answer) => readTileFileInWorker(asFile(new Uint8Array(8)), { makeWorker: fake(answer) });
  assert.equal((await run({ bytes: new ArrayBuffer(8), files: [['/', 0, 8]] })).ok, true);
  for (const answer of [
    { files: [['/', 0, 8]] },                                   // no bytes
    { bytes: new ArrayBuffer(8), files: [['/', 4, 8]] },        // past the end
    { bytes: new ArrayBuffer(8), files: [['/', -1, 2]] },
    { bytes: new ArrayBuffer(8), files: [['/', 0.5, 2]] },
    { bytes: new ArrayBuffer(8), files: [['/', new ArrayBuffer(2)]] },   // the old shape
    { bytes: new ArrayBuffer(8), files: 'no' },
  ]) assert.equal((await run(answer)).ok, false, JSON.stringify(answer.files));
});
