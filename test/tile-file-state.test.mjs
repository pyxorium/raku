// Tile files with their saved state (tile save state, rung 2, build 2; claude/tile-save-state-notes.md): Raku's reader
// (src/tile-file.js) finds the first tile-state block, checks it against the file's own header and says what Raku may
// hand the tile: { status: 'ok', data } or 'none', 'other-tile', 'too-big', 'not-json', 'other-version'. The cases are
// the reference's (pyxorium/state-counter-tile, test/tile-state-file.test.mjs), with files made by a small writer of
// this test's own, plus the two real samples (test/fixtures/tile-state, from state-counter-tile df74f64) and the worker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { readTileFile, readTileFileInWorker, base32Lower, headerCidOf, stateFromBlocks, TILE_STATE, TILE_STATE_STATUSES } from '../src/tile-file.js';
import { SAVE_STATE_WORDS } from '../src/save-state.js';

const te = new TextEncoder();
const sha = (b) => new Uint8Array(createHash('sha256').update(b).digest());
const cidBytes = (data, codec = 0x55) => new Uint8Array([0x01, codec, 0x12, 0x20, ...sha(data)]);
const cidStr = (bytes) => 'b' + base32Lower(bytes);

// ---- a small DAG-CBOR writer: maps in canonical key order, text, ints, 64-bit floats, bytes, lists, links ----
const LINK = Symbol('link');
const link = (bytes) => ({ [LINK]: bytes });
function head(major, n, out) {
  if (n < 24) out.push((major << 5) | n);
  else if (n < 0x100) out.push((major << 5) | 24, n);
  else if (n < 0x10000) out.push((major << 5) | 25, n >> 8, n & 0xff);
  else out.push((major << 5) | 26, (n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
}
function enc(v, out = []) {
  if (v === null) out.push(0xf6);
  else if (v === true) out.push(0xf5);
  else if (v === false) out.push(0xf4);
  else if (typeof v === 'number') {
    if (Number.isSafeInteger(v)) { if (v >= 0) head(0, v, out); else head(1, -1 - v, out); }
    else { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); out.push(0xfb, ...b); }
  } else if (typeof v === 'string') { const b = te.encode(v); head(3, b.length, out); for (const x of b) out.push(x); }
  else if (v instanceof Uint8Array) { head(2, v.length, out); for (const x of v) out.push(x); }
  else if (Array.isArray(v)) { head(4, v.length, out); for (const x of v) enc(x, out); }
  else if (v[LINK]) { head(6, 42, out); const b = new Uint8Array([0, ...v[LINK]]); head(2, b.length, out); out.push(...b); }
  else {
    const ks = Object.keys(v).map((k) => [te.encode(k), k]).sort((a, b) => a[0].length - b[0].length || Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0])));
    head(5, ks.length, out);
    for (const [kb, k] of ks) { head(3, kb.length, out); for (const x of kb) out.push(x); enc(v[k], out); }
  }
  return out;
}
const bytesOf = (v) => new Uint8Array(enc(v));
function varint(n) { const o = []; while (n >= 0x80) { o.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } o.push(n); return o; }
const section = (cid, data) => { const o = new Uint8Array(varint(cid.length + data.length).length + cid.length + data.length); const v = varint(cid.length + data.length); o.set(v); o.set(cid, v.length); o.set(data, v.length + cid.length); return o; };
const join = (parts) => { const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o; };

const PAGE = te.encode('<!doctype html><p>hi</p>');
const JS = te.encode('console.log(1)');
function plainFile(name = 'Tiny') {
  const header = bytesOf({ version: 1, roots: [], name, description: 'A test tile',
    resources: { '/': { src: link(cidBytes(PAGE)), 'content-type': 'text/html' }, '/a.js': { src: link(cidBytes(JS)), 'content-type': 'text/javascript' } } });
  return { header, bytes: join([new Uint8Array(varint(header.length)), header, section(cidBytes(PAGE), PAGE), section(cidBytes(JS), JS)]) };
}
const tileCid = (header) => cidStr(cidBytes(header, 0x71));
// A tile-state block's CAR section: { $type, version, tile, data } with anything overridden or left out.
function stateBlock({ tile, data = { v: 1, count: 42 }, version = 1, type = 'tile-state', drop = [], extra = {} } = {}) {
  const v = { $type: type, version, data, ...extra };
  if (tile !== undefined) v.tile = link(tile);
  for (const k of drop) delete v[k];
  const body = bytesOf(v);
  return section(cidBytes(body, 0x71), body);
}
const rawBlock = (body) => section(cidBytes(body, 0x71), body);
function withState(opts = {}, base = plainFile()) {
  return join([base.bytes, stateBlock({ tile: cidBytes(base.header, 0x71), ...opts })]);
}
const read = async (bytes) => { const r = await readTileFile(bytes); assert.equal(r.ok, true, r.reason); return r; };

const FIX = (name) => new Uint8Array(readFileSync(fileURLToPath(new URL(`./fixtures/tile-state/${name}`, import.meta.url))));
const SAMPLE_TILE = 'bafyreie5vtukjaeqhpzzabxf66hp7yec53dlw4ivjwcttmic5pkgfw72au';

test('the real samples: the 42 file hands over { v: 1, count: 42 }; the plain one has no state; both the same tile', async () => {
  const r42 = await read(FIX('state-counter-42.tile'));
  assert.deepEqual(r42.state, { status: 'ok', data: { v: 1, count: 42 } });
  const r0 = await read(FIX('state-counter.tile'));
  assert.deepEqual(r0.state, { status: 'none' });
  assert.equal(r42.files.size, 6);
  assert.deepEqual([...r42.files.keys()], [...r0.files.keys()]);
  // the tile CID the samples name (the CID of the header's bytes, as Robin's CARTileLoader computes it)
  const b = FIX('state-counter-42.tile');
  let n = 0, mul = 1, at = 0; for (;;) { const x = b[at++]; n += (x & 0x7f) * mul; if (x < 0x80) break; mul *= 128; }
  assert.equal(await headerCidOf(b.subarray(at, at + n)), SAMPLE_TILE);
  // a state block is no proof (part 2a's flag)
  assert.equal(r42.savedFrom.proof, false);
});

test("a plain file: no state; with state: the tile's own files unchanged and the data handed over", async () => {
  const base = plainFile();
  assert.deepEqual((await read(base.bytes)).state, { status: 'none' });
  const r = await read(withState());
  assert.deepEqual(r.state, { status: 'ok', data: { v: 1, count: 42 } });
  assert.deepEqual([...r.files.keys()], ['/', '/a.js']);
  assert.deepEqual(r.files.get('/'), PAGE);
  assert.equal(await headerCidOf(base.header), tileCid(base.header));
});

test('state for another tile opens fresh (other-tile); so does a block that names no tile, or names it as text', async () => {
  const other = plainFile('Another tile');
  assert.equal((await read(join([plainFile().bytes, stateBlock({ tile: cidBytes(other.header, 0x71) })]))).state.status, 'other-tile');
  assert.equal((await read(join([plainFile().bytes, stateBlock({})]))).state.status, 'other-tile');
  const base = plainFile();
  assert.equal((await read(join([base.bytes, stateBlock({ extra: { tile: tileCid(base.header) } })]))).state.status, 'other-tile');
  // the tile's CID as a raw block's (not the header's DAG-CBOR CID): another tile too
  assert.equal((await read(join([base.bytes, stateBlock({ tile: cidBytes(base.header, 0x55) })]))).state.status, 'other-tile');
});

test('a state block over 1 MB opens fresh (too-big); one just under is handed over', async () => {
  const pad = (n) => ({ v: 1, count: 42, pad: 'x'.repeat(n) });
  assert.equal((await read(withState({ data: pad(TILE_STATE.maxBytes) }))).state.status, 'too-big');
  const under = await read(withState({ data: pad(TILE_STATE.maxBytes - 200) }));
  assert.equal(under.state.status, 'ok');
  assert.equal(under.state.data.pad.length, TILE_STATE.maxBytes - 200);
});

test('a block over 1 MB is judged by its type alone, read without recursion (2 MB of nesting)', async () => {
  const base = plainFile();
  const deep = new Uint8Array(2 * 1024 * 1024).fill(0x81);   // a list holding a list holding a list…
  deep[deep.length - 1] = 0xf6;
  const body = join([new Uint8Array([0xa3]),
    new Uint8Array(enc('data')), deep, new Uint8Array(enc('$type')), new Uint8Array(enc('tile-state')), new Uint8Array(enc('version')), new Uint8Array([0x01])]);
  assert.equal((await read(join([base.bytes, rawBlock(body)]))).state.status, 'too-big');
  // the same 2 MB under another type: passed over
  const other = join([new Uint8Array([0xa2]), new Uint8Array(enc('data')), deep, new Uint8Array(enc('$type')), new Uint8Array(enc('proof'))]);
  assert.equal((await read(join([base.bytes, rawBlock(other)]))).state.status, 'none');
});

test('data that is not plain JSON opens fresh (not-json): bytes, a link, too deep, no data', async () => {
  assert.equal((await read(withState({ data: { v: 1, count: new Uint8Array([4, 2]) } }))).state.status, 'not-json');
  assert.equal((await read(withState({ data: { v: 1, at: link(cidBytes(PAGE)) } }))).state.status, 'not-json');
  let deep = 1; for (let i = 0; i < 65; i++) deep = [deep];
  assert.equal((await read(withState({ data: deep }))).state.status, 'not-json');
  let ok = 1; for (let i = 0; i < 64; i++) ok = [ok];
  assert.equal((await read(withState({ data: ok }))).state.status, 'ok');
  assert.equal((await read(withState({ drop: ['data'] }))).state.status, 'not-json');
});

test('another version opens fresh (other-version); a missing version too', async () => {
  assert.equal((await read(withState({ version: 2 }))).state.status, 'other-version');
  assert.equal((await read(withState({ drop: ['version'] }))).state.status, 'other-version');
});

test('the first tile-state block counts, even when a later one is good', async () => {
  const base = plainFile();
  const good = stateBlock({ tile: cidBytes(base.header, 0x71), data: { v: 1, count: 7 } });
  const bad = stateBlock({ tile: cidBytes(base.header, 0x71), version: 2 });
  assert.equal((await read(join([base.bytes, bad, good]))).state.status, 'other-version');
  assert.deepEqual((await read(join([base.bytes, good, bad]))).state, { status: 'ok', data: { v: 1, count: 7 } });
});

test('other DAG-CBOR blocks are passed over: a proof, another $type, a $type that is not text, ones that do not decode', async () => {
  const base = plainFile();
  const good = stateBlock({ tile: cidBytes(base.header, 0x71) });
  const blocks = [
    rawBlock(bytesOf({ did: 'did:plc:x', rev: '3abc', sig: new Uint8Array(64) })),                // a commit-like proof
    rawBlock(bytesOf({ $type: 'something-else', version: 1, data: 1 })),
    rawBlock(bytesOf({ $type: 7, version: 1, data: 1 })),
    rawBlock(new Uint8Array([0xff, 0x00, 0x13])),                                                  // not CBOR at all
    rawBlock(bytesOf([1, 2, 3])),                                                                  // a list, not a map
    // of the type, but not DAG-CBOR: another tag inside, or bytes left over: passed over (the reference's asStateBlock)
    rawBlock(join([new Uint8Array([0xa2]), new Uint8Array(enc('data')), new Uint8Array([0xd8, 43, 0x01]), new Uint8Array(enc('$type')), new Uint8Array(enc('tile-state'))])),
    rawBlock(join([bytesOf({ $type: 'tile-state', version: 1 }), new Uint8Array([0x00])])),
  ];
  const r = await read(join([base.bytes, ...blocks, good]));
  assert.deepEqual(r.state, { status: 'ok', data: { v: 1, count: 42 } });
  assert.deepEqual([...r.files.keys()], ['/', '/a.js']);
});

test('a damaged state block refuses the whole file (as any damaged block)', async () => {
  const f = withState().slice();
  f[f.length - 3] ^= 1;
  const r = await readTileFile(f);
  assert.equal(r.ok, false);
  assert.match(r.reason, /doesn't match its address/);
});

test("data comes back exactly, as ordinary objects; Raku's header limits don't apply to it", async () => {
  const data = { v: 1, n: -3, f: 0.25, big: 1e300, s: 'naïve ☕', nested: { a: [1, [2, { b: null }]] }, t: true, $link: 'just a key', __proto__x: 1 };
  const r = await read(withState({ data }));
  assert.deepEqual(r.state, { status: 'ok', data });
  assert.equal(Object.getPrototypeOf(r.state.data), Object.prototype);
  assert.equal(Object.getPrototypeOf(r.state.data.nested), Object.prototype);
  // "__proto__" as a key: just a key
  const odd = await read(withState({ data: JSON.parse('{"__proto__": {"x": 1}, "v": 1}') }));
  assert.equal(odd.state.status, 'ok');
  assert.equal(({}).x, undefined);
  assert.deepEqual(Object.keys(odd.state.data).sort(), ['__proto__', 'v']);
  // a list of 10,000 and a map of 3,000 keys (more than the header's limits allow): handed over
  const many = { list: Array.from({ length: 10000 }, (_, i) => i), map: Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [`k${i}`, i])) };
  const m = await read(withState({ data: many }));
  assert.equal(m.state.status, 'ok');
  assert.equal(m.state.data.list.length, 10000);
  assert.equal(Object.keys(m.state.data.map).length, 3000);
});

test('stateFromBlocks on its own: none for no blocks; the six statuses all have Raku words (but none, which says nothing)', async () => {
  assert.deepEqual(stateFromBlocks([], 'bafyrei'), { status: 'none' });
  assert.deepEqual(TILE_STATE_STATUSES, ['ok', 'none', 'other-tile', 'too-big', 'not-json', 'other-version']);
  assert.equal(typeof SAVE_STATE_WORDS.file, 'string');
  assert.match(SAVE_STATE_WORDS.file, /isn’t saved when you close this/);
  for (const s of ['other-tile', 'too-big', 'not-json', 'other-version']) assert.match(SAVE_STATE_WORDS[`file-${s}`], /started over\.$/, s);
});

test("a state block doesn't count as a saved tile's proof; a real proof block beside it still does", async () => {
  const proof = bytesOf({ did: 'did:plc:x', rev: '3abc' });
  const header = bytesOf({ version: 1, roots: [], name: 'Tiny', savedFrom: { uri: 'at://did:plc:x/ing.dasl.masl/3abc', proof: link(cidBytes(proof, 0x71)) },
    resources: { '/': { src: link(cidBytes(PAGE)), 'content-type': 'text/html' } } });
  const base = { header, bytes: join([new Uint8Array(varint(header.length)), header, section(cidBytes(PAGE), PAGE)]) };
  const st = stateBlock({ tile: cidBytes(header, 0x71) });
  assert.equal((await read(join([base.bytes, st]))).savedFrom.proof, false);
  const both = await read(join([base.bytes, rawBlock(proof), st]));
  assert.equal(both.savedFrom.proof, true);
  assert.equal(both.state.status, 'ok');
});

test("through Raku's own worker (tile-file-worker.js): the state comes back beside the files; odd answers count as none", async () => {
  // The worker module, run with a stand-in `self`: what it posts is what the page gets.
  const posted = [];
  globalThis.self = { postMessage: (m) => posted.push(m) };
  await import('../src/tile-file-worker.js');
  const worker = globalThis.self;
  const makeWorker = () => {
    const w = {
      onmessage: null, onerror: null,
      postMessage: async (msg) => { posted.length = 0; await worker.onmessage({ data: msg }); w.onmessage({ data: structuredClone(posted[0]) }); },
      terminate: () => {},
    };
    return w;
  };
  const asFile = (bytes, name = 'x.tile') => ({ size: bytes.length, name, arrayBuffer: async () => bytes.slice().buffer });
  let r = await readTileFileInWorker(asFile(FIX('state-counter-42.tile')), { makeWorker });
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(r.state, { status: 'ok', data: { v: 1, count: 42 } });
  assert.equal(r.files.size, 6);
  // build 3: the whole file comes back once, the files as views into it (a file tab keeps it to save the tile again)
  assert.deepEqual(r.bytes, FIX('state-counter-42.tile'));
  for (const d of r.files.values()) assert.equal(d.buffer, r.bytes.buffer);
  r = await readTileFileInWorker(asFile(FIX('state-counter.tile')), { makeWorker });
  assert.deepEqual(r.state, { status: 'none' });
  r = await readTileFileInWorker(asFile(withState({ version: 2 })), { makeWorker });
  assert.deepEqual(r.state, { status: 'other-version' });
  // a worker answer with an unknown status, or ok without data: none
  const fake = (state) => () => { const w = { onmessage: null, postMessage: () => w.onmessage({ data: { ok: true, name: 'x', manifest: {}, bytes: new ArrayBuffer(8), files: [], totalBytes: 0, state } }), terminate() {} }; return w; };
  assert.deepEqual((await readTileFileInWorker(asFile(new Uint8Array(8)), { makeWorker: fake({ status: 'hacked', data: 1 }) })).state, { status: 'none' });
  assert.deepEqual((await readTileFileInWorker(asFile(new Uint8Array(8)), { makeWorker: fake({ status: 'ok' }) })).state, { status: 'none' });
  assert.deepEqual((await readTileFileInWorker(asFile(new Uint8Array(8)), { makeWorker: fake({ status: 'too-big', data: 1 }) })).state, { status: 'too-big' });
  assert.deepEqual((await readTileFileInWorker(asFile(new Uint8Array(8)), { makeWorker: fake(undefined) })).state, { status: 'none' });
  delete globalThis.self;
});
