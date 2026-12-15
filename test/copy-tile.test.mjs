// Copying your own tile to another of your accounts: the engine (claude/raku-copy-tile-plan.md, Dec 15 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyTile, copyPlan, findCopy, blobRefs, blobReaderFor, CopyTileError, COPY_TILE_WORDS } from '../src/copy-tile.js';
import { manifestCid } from '../src/private-tiles.js';
import { rawCid } from '../src/tile-save.js';
import { createAuth, SignInNeeded } from '../src/auth.js';
import { TILE_COPY_SCOPE, coversTileCopy, declaredScope, copyScope, RAKU_SCOPE, WORLD_SCOPE, COLLECTION } from '../src/config.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TB = 'did:plc:6vxjigxrqizmbo56gojxico3';      // thunderbird.cafe: the tile's own account
const PX = 'did:plc:pyxariumpyxariumpyxarium';       // a stand-in for pyxarium.com (Eurosky)
const te = new TextEncoder();
const FROM = { did: TB, handle: 'thunderbird.cafe' };
const TO = { did: PX, handle: 'pyxarium.com' };

const blob = (cid, type, size) => ({ $type: 'blob', ref: { $link: cid }, mimeType: type, size });

// A published tile: a page, a script, the same picture under two paths, and a card picture outside the tile's files
// (as set-tile-screenshot.mjs adds one).
async function sourceTile() {
  const page = te.encode('<!doctype html><title>Lower tile</title>');
  const js = te.encode('console.log("hi")');
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  const card = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 9, 9]);
  const files = new Map();
  for (const b of [page, js, png, card]) files.set(await rawCid(b), b);
  const [cPage, cJs, cPng, cCard] = [...files.keys()];
  const tile = {
    name: 'Lower tile', description: 'A test tile',
    resources: {
      '/': { src: blob(cPage, 'text/html', page.length), 'content-type': 'text/html' },
      '/app.js': { src: blob(cJs, 'application/javascript', js.length), 'content-type': 'application/javascript' },
      '/icon.png': { src: blob(cPng, 'image/png', png.length), 'content-type': 'image/png' },
      '/also/icon.png': { src: blob(cPng, 'image/png', png.length), 'content-type': 'image/png' },
    },
    icons: [{ src: '/icon.png' }],
  };
  const value = { $type: COLLECTION, tile, cid: await manifestCid(tile), screenshot: { image: blob(cCard, 'image/png', card.length) }, createdAt: '2026-10-01T00:00:00.000Z' };
  return { record: { uri: `at://${TB}/${COLLECTION}/3n3xqcog3sc2a`, cid: 'bafyreirecordrecordrecord', value }, files, cids: { cPage, cJs, cPng, cCard } };
}

// Raku's auth, as far as copying uses it; the server stores a file's type as told unless `retype` says otherwise.
function standIn({ covers = true, retype = {}, uploadFails = null, refuseUpload = false, refuseWrite = false, writeFails = false, badCid = false } = {}) {
  const uploads = [], writes = [];
  return {
    uploads, writes,
    coversTileCopy: (did) => covers && did === PX,
    async uploadBlob(did, bytes, type) {
      if (refuseUpload) throw Object.assign(new Error('no'), { code: 'upload-scope' });
      const cid = await rawCid(bytes);
      if (uploadFails && uploadFails(cid, uploads.length)) throw new Error('500');
      uploads.push({ did, cid, type, n: bytes.length });
      return blob(badCid ? 'bafkreiwrongwrongwrongwrongwrongwrongwrongwrongwrongwrongwr' : cid, retype[type] || type, bytes.length);
    },
    async createRecord(did, { collection, record, validate }) {
      if (refuseWrite) throw Object.assign(new Error('no'), { code: 'copy-scope' });
      if (writeFails) throw new Error('500');
      writes.push({ did, collection, record, validate });
      return { uri: `at://${did}/${collection}/3n4copycopy2k`, cid: 'bafyreinewrecord' };
    },
  };
}
const reader = (files, log = []) => async (cid) => { log.push(cid); return files.get(cid) || null; };

test('the plan: every file once, from anywhere in the record, named by its path; plain words, no addresses', async () => {
  const s = await sourceTile();
  const p = copyPlan(s.record);
  assert.equal(p.name, 'Lower tile');
  assert.equal(p.author, TB);
  assert.equal(p.rkey, '3n3xqcog3sc2a');
  assert.deepEqual(p.files.map((f) => f.name), ['the page (/)', '/app.js', '/icon.png', 'a picture']);
  assert.equal(p.files.length, 4, 'the picture under two paths counts once');
  assert.equal(p.totalBytes, p.files.reduce((n, f) => n + f.size, 0));
  assert.equal(blobRefs(s.record.value).length, 4);
  for (const w of Object.values(COPY_TILE_WORDS)) {
    const text = typeof w === 'function' ? w('x', 'y') : w;
    assert.doesNotMatch(text, /bafk|bafy|CID|did:/, 'no addresses on screen');
  }
  assert.throws(() => copyPlan({ uri: `at://${TB}/cafe.thunderbird.blocks.world/3n3x`, value: s.record.value }), (e) => e.code === 'not-a-tile');
  assert.throws(() => copyPlan({ uri: s.record.uri, value: { tile: { resources: {} } } }), (e) => e.code === 'not-a-tile');
  assert.throws(() => copyPlan(s.record, { maxBytes: 10 }), (e) => e.code === 'too-big');
});

test('a copy: each file read, checked and uploaded once with its type; the same record at a new address, fresh createdAt, nothing pointing back', async () => {
  const s = await sourceTile();
  const auth = standIn();
  const steps = [];
  const out = await copyTile({ record: s.record, from: FROM, to: TO, auth, readBlob: reader(s.files), now: () => '2026-12-15T20:00:00.000Z',
    onProgress: (e) => steps.push(`${e.index}/${e.total} ${e.status}`),
    readBack: async () => JSON.parse(JSON.stringify({ createdAt: 'x', tile: { resources: auth.writes[0].record.tile.resources, icons: auth.writes[0].record.tile.icons, description: 'A test tile', name: 'Lower tile' }, cid: auth.writes[0].record.cid, screenshot: auth.writes[0].record.screenshot, $type: COLLECTION })) });
  assert.deepEqual(out, { uri: `at://${PX}/${COLLECTION}/3n4copycopy2k`, cid: 'bafyreinewrecord', name: 'Lower tile', newVersion: false, checked: true });
  assert.deepEqual(auth.uploads.map((u) => [u.did, u.type]), [[PX, 'text/html'], [PX, 'application/javascript'], [PX, 'image/png'], [PX, 'image/png']]);
  assert.deepEqual(steps, ['1/4 reading', '1/4 uploading', '1/4 done', '2/4 reading', '2/4 uploading', '2/4 done', '3/4 reading', '3/4 uploading', '3/4 done', '4/4 reading', '4/4 uploading', '4/4 done']);
  assert.equal(auth.writes.length, 1);
  const w = auth.writes[0];
  assert.deepEqual([w.did, w.collection, w.validate], [PX, COLLECTION, false]);
  assert.deepEqual(w.record.tile, s.record.value.tile, 'the same tile');
  assert.equal(w.record.cid, s.record.value.cid, 'the same manifest address');
  assert.deepEqual(w.record.screenshot, s.record.value.screenshot);
  assert.equal(w.record.createdAt, '2026-12-15T20:00:00.000Z');
  assert.doesNotMatch(JSON.stringify(w.record), /at:\/\/|3n3xqcog3sc2a|did:plc/, 'nothing pointing back');
  assert.equal(s.record.value.createdAt, '2026-10-01T00:00:00.000Z', 'the original record untouched');
});

test('a server that files a type differently: the copy is a new version, its manifest address worked out again, and said', async () => {
  const s = await sourceTile();
  const auth = standIn({ retype: { 'application/javascript': 'text/javascript' } });
  const out = await copyTile({ record: s.record, from: FROM, to: TO, auth, readBlob: reader(s.files) });
  assert.equal(out.newVersion, true);
  const rec = auth.writes[0].record;
  assert.equal(rec.tile.resources['/app.js'].src.mimeType, 'text/javascript', 'the server\'s reference, as it gave it');
  assert.notEqual(rec.cid, s.record.value.cid);
  assert.equal(rec.cid, await manifestCid(rec.tile));
  assert.match(COPY_TILE_WORDS.newVersion('pyxarium.com'), /new version/);
});

test('stops: a file that doesn\'t match, a server that stores one under another address, before writing any record', async () => {
  const s = await sourceTile();
  const bad = new Map(s.files); bad.set(s.cids.cJs, te.encode('something else'));
  const a1 = standIn();
  await assert.rejects(copyTile({ record: s.record, from: FROM, to: TO, auth: a1, readBlob: reader(bad) }), (e) => e.code === 'changed' && e.file.name === '/app.js' && !e.retryable);
  assert.equal(a1.uploads.length, 1, 'only the page went up');
  assert.equal(a1.writes.length, 0);
  const a2 = standIn({ badCid: true });
  await assert.rejects(copyTile({ record: s.record, from: FROM, to: TO, auth: a2, readBlob: reader(s.files) }), (e) => e.code === 'stored-differently' && /differently/.test(e.message));
  assert.equal(a2.writes.length, 0);
});

test('a failed file: the error says which, keeps what went up, and trying again carries on from there', async () => {
  const s = await sourceTile();
  const flaky = new Map(s.files); flaky.delete(s.cids.cPng);
  const auth = standIn();
  let err;
  await copyTile({ record: s.record, from: FROM, to: TO, auth, readBlob: reader(flaky) }).catch((e) => { err = e; });
  assert.ok(err instanceof CopyTileError);
  assert.equal(err.code, 'read');
  assert.ok(err.retryable);
  assert.equal(err.file.name, '/icon.png');
  assert.equal(err.message, COPY_TILE_WORDS.read('/icon.png', 'thunderbird.cafe'));
  assert.equal(err.uploaded.size, 2);
  const log = [];
  const out = await copyTile({ record: s.record, from: FROM, to: TO, auth, readBlob: reader(s.files, log), uploaded: err.uploaded });
  assert.deepEqual(log, [s.cids.cPng, s.cids.cCard], 'the first two weren\'t read again');
  assert.equal(auth.uploads.length, 4, 'nor uploaded again');
  assert.match(out.uri, /3n4copycopy2k$/);

  const up = standIn({ uploadFails: (cid, n) => n === 1 });
  await assert.rejects(copyTile({ record: s.record, from: FROM, to: TO, auth: up, readBlob: reader(s.files) }), (e) => e.code === 'upload' && e.retryable && e.message === COPY_TILE_WORDS.upload('/app.js', 'pyxarium.com'));
  const wf = standIn({ writeFails: true });
  await assert.rejects(copyTile({ record: s.record, from: FROM, to: TO, auth: wf, readBlob: reader(s.files) }), (e) => e.code === 'write' && e.retryable && e.uploaded.size === 4);
});

test('Stop: between files; nothing more read or written', async () => {
  const s = await sourceTile();
  const auth = standIn();
  const stop = new AbortController();
  await assert.rejects(copyTile({ record: s.record, from: FROM, to: TO, auth, readBlob: reader(s.files), signal: stop.signal,
    onProgress: (e) => { if (e.index === 1 && e.status === 'done') stop.abort(); } }), (e) => e.code === 'stopped' && e.uploaded.size === 1);
  assert.equal(auth.uploads.length, 1);
  assert.equal(auth.writes.length, 0);
  assert.match(COPY_TILE_WORDS.leftOver, /harmless/);
});

test('only your own tile, to another of your accounts, with the permission: checked before anything is read', async () => {
  const s = await sourceTile();
  const log = [];
  const auth = standIn();
  await assert.rejects(copyTile({ record: s.record, from: TO, to: FROM, auth, readBlob: reader(s.files, log) }), (e) => e.code === 'not-yours');
  await assert.rejects(copyTile({ record: s.record, from: FROM, to: FROM, auth, readBlob: reader(s.files, log) }), (e) => e.code === 'same');
  await assert.rejects(copyTile({ record: s.record, from: FROM, to: TO, auth: standIn({ covers: false }), readBlob: reader(s.files, log) }), (e) => e.code === 'permission' && e.message === COPY_TILE_WORDS.permission);
  assert.deepEqual(log, []);
  // the server refusing it after all: an upload, or the record
  await assert.rejects(copyTile({ record: s.record, from: FROM, to: TO, auth: standIn({ refuseUpload: true }), readBlob: reader(s.files) }), (e) => e.code === 'permission');
  await assert.rejects(copyTile({ record: s.record, from: FROM, to: TO, auth: standIn({ refuseWrite: true }), readBlob: reader(s.files) }), (e) => e.code === 'permission' && e.uploaded.size === 4);
  const out = standIn();
  out.uploadBlob = async () => { throw new SignInNeeded('gone'); };
  await assert.rejects(copyTile({ record: s.record, from: FROM, to: TO, auth: out, readBlob: reader(s.files) }), (e) => e.code === 'signed-out' && /pyxarium\.com/.test(e.message));
});

test('read back: a copy that doesn\'t come back the same is reported, not hidden', async () => {
  const s = await sourceTile();
  const auth = standIn();
  const out = await copyTile({ record: s.record, from: FROM, to: TO, auth, readBlob: reader(s.files), readBack: async () => ({ ...auth.writes[0].record, cid: 'bafyreisomethingelse' }) });
  assert.equal(out.checked, false);
  const out2 = await copyTile({ record: s.record, from: FROM, to: TO, auth: standIn(), readBlob: reader(s.files), readBack: async () => { throw new Error('offline'); } });
  assert.equal(out2.checked, false);
  const out3 = await copyTile({ record: s.record, from: FROM, to: TO, auth: standIn(), readBlob: reader(s.files) });
  assert.equal(out3.checked, null, 'not asked');
});

test('already there: the same manifest address, or the same files (a copy made a new version); pages; none; can\'t tell', async () => {
  const s = await sourceTile();
  const other = { uri: `at://${PX}/${COLLECTION}/3n4other2k`, value: { tile: { resources: {} }, cid: 'bafyreiother' } };
  const sameCid = { uri: `at://${PX}/${COLLECTION}/3n4same2k`, value: { ...s.record.value, createdAt: '2026-12-14T10:00:00.000Z' } };
  const pages = [{ records: [other], cursor: 'c2' }, { records: [sameCid] }];
  assert.deepEqual(await findCopy({ record: s.record, listTiles: async (c) => pages[c ? 1 : 0] }), { uri: sameCid.uri, createdAt: '2026-12-14T10:00:00.000Z' });
  const retyped = { uri: `at://${PX}/${COLLECTION}/3n4retype2k`, value: { ...s.record.value, cid: 'bafyreirecomputed' } };
  assert.equal((await findCopy({ record: s.record, listTiles: async () => ({ records: [retyped] }) })).uri, retyped.uri);
  assert.equal(await findCopy({ record: s.record, listTiles: async () => ({ records: [other] }) }), null);
  assert.equal(await findCopy({ record: s.record, listTiles: async () => ({ records: [{ uri: s.record.uri, value: s.record.value }] }) }), null, 'not the tile itself');
  assert.equal(await findCopy({ record: s.record, listTiles: async () => { throw new Error('offline'); } }), null);
});

test('reading files: Raku\'s kept files first, through the tile\'s own allowance', async () => {
  const s = await sourceTile();
  const asked = [];
  const files = { async get(pds, did, cid, budget) { asked.push([pds, did, cid]); budget.left -= 1; const b = s.files.get(cid); return b ? b.slice().buffer : null; } };
  const read = blobReaderFor({ files, pds: 'https://fibercap.us-west.host.bsky.network', did: TB });
  const got = await read(s.cids.cPage);
  assert.ok(got instanceof Uint8Array);
  assert.equal(await rawCid(got), s.cids.cPage);
  assert.equal(await read('bafkreinotthere'), null);
  assert.deepEqual(asked[0], ['https://fibercap.us-west.host.bsky.network', TB, s.cids.cPage]);
});

test('the permission: the tile record beside the set, create only; read in every form; declared since the Wheel', () => {
  assert.equal(TILE_COPY_SCOPE, 'repo:ing.dasl.masl?action=create');
  assert.ok(coversTileCopy(`${WORLD_SCOPE} ${TILE_COPY_SCOPE}`));
  assert.ok(coversTileCopy('atproto repo?collection=ing.dasl.masl&action=create'), 'the grouped form');
  assert.ok(coversTileCopy('transition:generic'));
  assert.ok(!coversTileCopy(WORLD_SCOPE) && !coversTileCopy(RAKU_SCOPE), 'today\'s sign-ins don\'t cover it');
  assert.equal(declaredScope(), `${WORLD_SCOPE} ${TILE_COPY_SCOPE}`, 'declared (deploy.yml checks it word for word)');
  assert.equal(copyScope(), declaredScope());
  const yml = readFileSync(fileURLToPath(new URL('../.github/workflows/deploy.yml', import.meta.url)), 'utf8');
  assert.ok(yml.includes(`m.scope !== '${declaredScope()}'`), 'deploy.yml expects the same scope');
});

// auth.createRecord against a stand-in library (as worlds.test.mjs does for uploads)
function writeLib({ refuse = false, grant = (s) => s } = {}) {
  const calls = [];
  const session = (did, scope) => ({
    did, getTokenInfo: async () => ({ scope: grant(scope) }),
    async fetchHandler(path, init) {
      calls.push({ path, body: JSON.parse(init.body) });
      if (refuse) return new Response(JSON.stringify({ error: 'ScopeMissingError', message: 'Missing required scope' }), { status: 403 });
      return new Response(JSON.stringify({ uri: `at://${did}/${COLLECTION}/3n4fromserver2`, cid: 'bafyreiw' }), { status: 200 });
    },
  });
  const client = { async init() {}, async restore() { throw new Error('none'); }, async revoke() {},
    async signInPopup(input, opts) { return session(PX, opts.scope); }, async signInRedirect() {} };
  return { lib: { BrowserOAuthClient: { load: async () => client }, LoginContinuedInParentWindowError: class extends Error {} }, calls };
}
const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('auth.createRecord: a new record, the server choosing its key; a refusal takes away only copying', async () => {
  const f = writeLib();
  const auth = createAuth(async () => f.lib, { storage: memStore(), loc: { hostname: 'raku.lexicographer.space', port: '' }, handleFor: async () => 'pyxarium.com' });
  await auth.start();
  await auth.signIn('pyxarium.com', `${WORLD_SCOPE} ${TILE_COPY_SCOPE}`);
  assert.ok(auth.coversTileCopy(PX));
  const r = await auth.createRecord(PX, { collection: COLLECTION, record: { a: 1 }, validate: false });
  assert.deepEqual(r, { uri: `at://${PX}/${COLLECTION}/3n4fromserver2`, cid: 'bafyreiw' });
  assert.equal(f.calls[0].path, '/xrpc/com.atproto.repo.createRecord');
  assert.deepEqual(f.calls[0].body, { repo: PX, collection: COLLECTION, record: { a: 1 }, validate: false });

  const g = writeLib({ refuse: true });
  const a2 = createAuth(async () => g.lib, { storage: memStore(), loc: { hostname: 'raku.lexicographer.space', port: '' }, handleFor: async () => 'pyxarium.com' });
  await a2.start();
  await a2.signIn('pyxarium.com', `${WORLD_SCOPE} ${TILE_COPY_SCOPE}`);
  await assert.rejects(a2.createRecord(PX, { collection: COLLECTION, record: {} }), (e) => e.code === 'copy-scope');
  assert.ok(!a2.coversTileCopy(PX), 'asks again next time');
  assert.ok(a2.coversAnyUploads(PX) && a2.coversWorlds(PX), 'the rest of the sign-in kept');

  const h = writeLib();
  const a3 = createAuth(async () => h.lib, { storage: memStore(), loc: { hostname: 'raku.lexicographer.space', port: '' }, handleFor: async () => 'pyxarium.com' });
  await a3.start();
  await a3.signIn('pyxarium.com', WORLD_SCOPE);
  assert.ok(!a3.coversTileCopy(PX), 'uploads alone aren\'t enough');
});

// ---------- stage 2: the Wheel ----------
import { parseTarget, discoverUri, DISCOVER_SOURCES } from '../src/address.js';
import { SOURCES } from '../src/discover.js';
import { sizeText, WHEEL_WORDS } from '../src/wheel-page.js';

test('the Wheel: a place in Discover (raku:discover/wheel), under Make a tile, with its wheel icon', () => {
  assert.deepEqual(parseTarget('raku:discover/wheel'), { ok: true, kind: 'discover', source: 'wheel', uri: discoverUri('wheel') });
  assert.deepEqual(DISCOVER_SOURCES.slice(-2), ['make', 'wheel']);
  assert.equal(SOURCES.wheel.label, 'The Wheel');
  assert.equal(SOURCES.wheel.icon, 'wheel');
  assert.match(readFileSync(fileURLToPath(new URL('../src/discover.js', import.meta.url)), 'utf8'), /srcButton\('make', ' dv-make'\), srcButton\('wheel', ' dv-wheel'\)/, 'right under Make a tile');
  assert.match(readFileSync(fileURLToPath(new URL('../src/icons.js', import.meta.url)), 'utf8'), /\n  wheel: \[/);
});

test('the Wheel\'s words: plain, no addresses; copying explained here, the sign-in promise unchanged', async () => {
  for (const w of Object.values(WHEEL_WORDS)) {
    const text = typeof w === 'function' ? w('x') : w;
    assert.doesNotMatch(text, /bafk|bafy|CID|did:/);
  }
  assert.match(WHEEL_WORDS.copyIntro, /original stays where it is/);
  const { SIGNIN_PROMISE } = await import('../src/config.js');
  assert.doesNotMatch(SIGNIN_PROMISE, /cop(y|ies)/i, 'owner, Dec 15: explained only in the Wheel');
  assert.deepEqual([sizeText(0), sizeText(900), sizeText(541696), sizeText(8.1 * 1024 * 1024)], ['0 bytes', '900 bytes', '529 KB', '8.1 MB']);
});

test('signing in again for anything else keeps copying, when the account may copy (as it keeps uploads)', async () => {
  const asked = [];
  const session = (did, scope) => ({ did, getTokenInfo: async () => ({ scope }), fetchHandler: async () => new Response('{}') });
  const client = { async init() {}, async restore() { throw new Error('none'); }, async revoke() {},
    async signInPopup(input, opts) { asked.push(opts.scope); return session(PX, opts.scope); }, async signInRedirect(input, opts) { asked.push(opts.scope); } };
  const lib = { BrowserOAuthClient: { load: async () => client }, LoginContinuedInParentWindowError: class extends Error {} };
  const auth = createAuth(async () => lib, { storage: memStore(), loc: { hostname: 'raku.lexicographer.space', port: '' }, handleFor: async () => 'pyxarium.com' });
  await auth.start();
  await auth.signIn('pyxarium.com', RAKU_SCOPE);
  assert.equal(asked.at(-1), RAKU_SCOPE, 'an ordinary sign-in asks only "Raku"');
  await auth.signIn('pyxarium.com', copyScope());
  assert.ok(auth.coversTileCopy(PX));
  await auth.signIn('pyxarium.com', RAKU_SCOPE);           // e.g. "Sign in again to heart"
  assert.equal(asked.at(-1), copyScope(), 'kept');
  await auth.signIn('pyxarium.com', WORLD_SCOPE);          // "Sign in again to allow saving worlds"
  assert.equal(asked.at(-1), copyScope(), 'kept there too');
  await auth.signInHere('pyxarium.com', RAKU_SCOPE, 'signin');
  assert.equal(asked.at(-1), copyScope(), 'and in this tab');
});
