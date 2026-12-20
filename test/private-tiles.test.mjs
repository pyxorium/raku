// Private tiles (private worlds stage 2, part E1; claude/blocks-private-worlds-stage2e-notes.md, E-1 to E-13; PW8, PW13).
// No browser here: the addresses, the permissions, reading a tile from a space (the builder's and a friend's), the path
// loader (every file checked against its CID), the icon, the lab's test tile, and the wiring in app.js and world-pages.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTarget, opensHere, shareLink, SPACE_REFUSALS } from '../src/address.js';
import { PRIVATE_TILES, PRIVATE_WORLDS, RAKU_SCOPE, WORLD_SCOPE, declaredScope, coversFriendSpace, coversTilePlacing, coversPrivateTiles,
  coversFriendWorlds, coversPrivateWorlds, coversRaku } from '../src/config.js';
import { coversAnyUploads, coversUploads } from '../src/worlds.js';
import { readPrivateTile, spaceTileLoader, privateTileIcon, placeTestTile, listSpaceTiles, manifestCid, PrivateTileError, PRIVATE_TILE_WORDS } from '../src/private-tiles.js';
import { rawCid } from '../src/tile-save.js';

const ME = 'did:plc:rqbqpaaluty5v47jwciowpik';
const FRIEND = 'did:plc:ro563p5faldqu44apudq44k4';
const TB = 'did:plc:6vxjigxrqizmbo56gojxico3';
const W = PRIVATE_WORLDS.space;
const T = PRIVATE_TILES.space;
const WORLD_SPACE = `at:space/${ME}/${W}/3n4idql3zo2wu`;
const TILE_IN_WORLD = `${WORLD_SPACE}/${ME}/ing.dasl.masl/3n4tiletile2k`;
const TILE_SPACE = `at:space/${ME}/${T}/3n4tilespace2`;
const TILE_IN_OWN = `${TILE_SPACE}/${ME}/ing.dasl.masl/3n4tiletile2k`;
const te = new TextEncoder();

test('the address box (E-1, E-6): a tile in a private world\'s space or a private tile\'s own is a private tile; the rest refused plainly', () => {
  const t = parseTarget(TILE_IN_WORLD);
  assert.deepEqual(t, { ok: true, kind: 'private-tile', authority: ME, spaceType: W, skey: '3n4idql3zo2wu', rkey: '3n4tiletile2k', space: WORLD_SPACE, uri: TILE_IN_WORLD });
  assert.ok(opensHere(t), 'kept by #t= and a reload');
  assert.equal(parseTarget(shareLink(TILE_IN_WORLD)).uri, TILE_IN_WORLD, 'a Raku link carrying it (Copy link)');
  assert.equal(parseTarget(TILE_IN_OWN).kind, 'private-tile');
  assert.equal(parseTarget(TILE_IN_OWN).spaceType, T);
  // another app's space type (stage 0 (c): each would be its own scope)
  assert.equal(parseTarget(`at:space/${ME}/chat.gel.assistant.conversation/3n4aaaaaaaa2k/${ME}/ing.dasl.masl/3n4tiletile2k`).reason, SPACE_REFUSALS.otherApp);
  assert.match(SPACE_REFUSALS.otherApp, /other apps' spaces come later/);
  // one of ours, but not a tile or a world: a private world's signpost
  assert.equal(parseTarget(`${WORLD_SPACE}/${ME}/cafe.thunderbird.way.signpost/3n4idql42ncea.gate-1`).reason, SPACE_REFUSALS.otherRecord);
  // a world record in a tile's space isn't a world (only in a world's)
  assert.equal(parseTarget(`${TILE_SPACE}/${ME}/cafe.thunderbird.blocks.world/3n4tiletile2k`).reason, SPACE_REFUSALS.otherRecord);
  // someone else's record in the builder's space (PW1: only the builder writes there)
  assert.equal(parseTarget(TILE_IN_WORLD.replace(`/${ME}/ing.dasl.masl`, `/${FRIEND}/ing.dasl.masl`)).reason, SPACE_REFUSALS.otherRecord);
  assert.equal(parseTarget(WORLD_SPACE).reason, SPACE_REFUSALS.space);
  assert.match(SPACE_REFUSALS.space, /tiles and block worlds/);
  // none of the refusals says whether anything is there (PW9)
  for (const r of Object.values(SPACE_REFUSALS)) assert.doesNotMatch(r, /not there|doesn.t exist|no such/i);
});

test('the permissions (E-10, E-11): uploads of any type beside the set; the tiles\' spaces in it; older sign-ins keep the rest', () => {
  assert.equal(declaredScope(), `${RAKU_SCOPE} blob:*/* repo:ing.dasl.masl?action=create`, 'since the Wheel: the tile record too');
  assert.equal(WORLD_SCOPE, `${RAKU_SCOPE} blob:*/*`, 'saving a world asks the same now');
  assert.ok(coversAnyUploads(WORLD_SCOPE) && coversUploads(WORLD_SCOPE), 'any type covers the worlds\' two');
  const OLDER = `${RAKU_SCOPE} blob:application/gzip blob:image/jpeg`;
  assert.ok(coversUploads(OLDER), 'a sign-in from before E1 still saves worlds');
  assert.ok(!coversAnyUploads(OLDER), '… but can\'t place a tile (its files may be anything)');
  assert.ok(!coversAnyUploads('atproto blob:image/* blob:text/*'), 'a list of types is never "any"');
  assert.ok(coversAnyUploads('atproto transition:generic'));
  // the set by name: everything; a friend's tile space read only
  assert.ok(coversFriendSpace(RAKU_SCOPE, T) && coversFriendSpace(RAKU_SCOPE, W));
  assert.ok(coversTilePlacing(RAKU_SCOPE, ME) && coversPrivateTiles(RAKU_SCOPE, ME) && coversRaku(RAKU_SCOPE));
  // pyxorium.com's live grant from Dec 12 (before E1): worlds yes, tiles' own spaces no, a tile in a world yes
  const BEFORE = `space:${W}?authority=${ME}&collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost&collection=ing.dasl.masl&manage=create&manage=update&manage=delete space:${W}?authority=*&collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost&collection=ing.dasl.masl&action=read space:cafe.thunderbird.blocks.worldIndex?authority=${ME}&skey=self&collection=cafe.thunderbird.blocks.sharedWorldRef&collection=cafe.thunderbird.blocks.worldRef&manage=create&manage=delete atproto blob:application/gzip blob:image/jpeg`;
  assert.ok(coversPrivateWorlds(BEFORE, ME) && coversFriendWorlds(BEFORE));
  assert.ok(coversTilePlacing(BEFORE, ME), 'the world space already lists ing.dasl.masl (stage 1)');
  assert.ok(coversFriendSpace(BEFORE, W), "so colorado can open a tile in a world shared with it without signing in again");
  assert.ok(!coversFriendSpace(BEFORE, T) && !coversPrivateTiles(BEFORE, ME), 'tiles\' own spaces need the new sign-in');
  assert.ok(!coversAnyUploads(BEFORE));
  assert.ok(!coversTilePlacing(BEFORE, FRIEND), "never another account's world");
});

// ---- a stand-in tile and server ----
async function aTile({ icon = true } = {}) {
  const page = te.encode('<!doctype html><title>Lower tile</title><p>hexagons</p>');
  const js = te.encode('console.log("hello")');
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3]);
  const files = new Map();
  const ref = async (bytes, mimeType) => { const cid = await rawCid(bytes); files.set(cid, bytes); return { $type: 'blob', ref: { $link: cid }, mimeType, size: bytes.length }; };
  const tile = {
    name: 'Lower tile', description: 'Hexagons',
    resources: {
      '/': { src: await ref(page, 'text/html'), 'content-type': 'text/html' },
      '/app.js': { src: await ref(js, 'application/javascript'), 'content-type': 'text/javascript' },
      ...(icon ? { '/icon.png': { src: await ref(png, 'image/png'), 'content-type': 'image/png' } } : {}),
    },
    ...(icon ? { icons: [{ src: '/icon.png', sizes: '64x64' }] } : {}),
    sizing: { width: 640, height: 480 },
  };
  return { tile, files, page, js, png, value: { $type: 'ing.dasl.masl', cid: 'bafyreimanifestcid', tile, createdAt: '2026-12-05T00:00:00.000Z' } };
}

function standIn({ value, files, records = [], fail = null, uploadType = (t) => t, scope = `${RAKU_SCOPE} blob:*/*` }) {
  const calls = [];
  const puts = [];
  const uploads = [];
  return {
    calls, puts, uploads,
    coversAnyUploads: () => /blob:\*\/\*/.test(scope),
    async call(did, nsid, { body } = {}) {
      calls.push(nsid);
      if (fail) throw Object.assign(new Error(fail), { status: 400, error: fail });
      if (nsid.startsWith('com.atproto.space.getRecord?')) return { uri: TILE_IN_WORLD, cid: 'bafyreitilerecord', value };
      if (nsid.startsWith('com.atproto.space.listRecords?')) return { records };
      if (nsid === 'com.atproto.space.putRecord') { puts.push(body); return { uri: `${body.space}/${body.repo}/${body.collection}/${body.rkey}`, cid: 'bafyreiputcid' }; }
      throw new Error(`unexpected ${nsid}`);
    },
    async callBytes(did, nsid) {
      calls.push(nsid);
      if (fail) throw Object.assign(new Error(fail), { status: 400, error: fail });
      const cid = new URLSearchParams(nsid.split('?')[1]).get('cid');
      return files.get(cid) || null;
    },
    async uploadBlob(did, bytes, type) {
      uploads.push({ did, type, bytes });
      const cid = await rawCid(bytes);
      return { $type: 'blob', ref: { $link: cid }, mimeType: uploadType(type), size: bytes.length };
    },
  };
}
const target = () => parseTarget(TILE_IN_WORLD);

test("the builder reads a private tile from the space with their own sign-in: the record described as any tile's", async () => {
  const t = await aTile();
  const auth = standIn(t);
  const got = await readPrivateTile({ auth, did: ME, target: target() });
  assert.equal(got.own, true);
  assert.equal(got.d.name, 'Lower tile');
  assert.equal(got.d.files, 3);
  assert.equal(got.cid, 'bafyreitilerecord');
  assert.match(auth.calls[0], /^com\.atproto\.space\.getRecord\?space=at%3Aspace%2F.*&repo=did%3Aplc%3Arqbq.*&collection=ing\.dasl\.masl&rkey=3n4tiletile2k$/);
  const cid = t.tile.resources['/'].src.ref.$link;
  assert.deepEqual(await got.getBlob(cid, 1000), t.page);
  assert.match(auth.calls.at(-1), /^com\.atproto\.space\.getBlob\?/);
});

test('"This tile is private" (PW9, E-13): not there, not added, nobody signed in: the same words; the builder hears "isn’t there any more"', async () => {
  const t = await aTile();
  await assert.rejects(readPrivateTile({ auth: standIn({ ...t, fail: 'RecordNotFound' }), did: ME, target: target() }),
    (e) => e instanceof PrivateTileError && e.code === 'private' && e.message === PRIVATE_TILE_WORDS.gone);
  await assert.rejects(readPrivateTile({ auth: standIn(t), did: FRIEND, target: target() }),
    (e) => e.code === 'private' && e.message === PRIVATE_TILE_WORDS.title, 'a friend without a credential');
  await assert.rejects(readPrivateTile({ auth: standIn(t), did: null, target: target() }), (e) => e.message === PRIVATE_TILE_WORDS.title);
  // a friend: the credential first; refused → "This tile is private", nothing else asked
  const asked = [];
  const friend = { async authorize() { asked.push('authorize'); throw Object.assign(new Error('nope'), { error: 'SpaceNotFound' }); },
    async getRecord() { asked.push('getRecord'); }, async getBlob() { asked.push('getBlob'); } };
  await assert.rejects(readPrivateTile({ auth: standIn(t), did: FRIEND, target: target(), friend }), (e) => e.code === 'private' && e.message === PRIVATE_TILE_WORDS.title);
  assert.deepEqual(asked, ['authorize']);
  assert.equal(PRIVATE_TILE_WORDS.title, 'This tile is private');
  // a record that isn't a tile
  await assert.rejects(readPrivateTile({ auth: standIn({ ...t, value: { $type: 'ing.dasl.masl', tile: {} } }), did: ME, target: target() }), (e) => e.code === 'unreadable');
});

test("a friend reads with the space credential: the record and the files from the builder's repo", async () => {
  const t = await aTile();
  const asked = [];
  const friend = {
    async authorize() { asked.push('authorize'); },
    async getRecord({ collection, rkey }) { asked.push(`record ${collection} ${rkey}`); return { uri: TILE_IN_WORLD, cid: 'bafyreitilerecord', value: t.value }; },
    async getBlob({ cid }) { asked.push(`blob ${cid}`); return t.files.get(cid); },
  };
  const got = await readPrivateTile({ auth: standIn(t), did: FRIEND, target: target(), friend });
  assert.equal(got.own, false);
  assert.deepEqual(asked, ['authorize', 'record ing.dasl.masl 3n4tiletile2k']);
  const js = t.tile.resources['/app.js'].src.ref.$link;
  assert.deepEqual(await got.getBlob(js, 1000), t.js);
});

test('the path loader: each file from the space, checked against its CID, read once, the tile\'s allowance kept', async () => {
  const t = await aTile();
  const reads = [];
  const seen = [];
  const getBlob = async (cid, maxBytes) => { reads.push([cid, maxBytes]); return t.files.get(cid); };
  const loader = spaceTileLoader({ getBlob, manifest: t.tile, onFile: (path, ok) => seen.push([path, ok]) });
  const r = await loader.resolvePath('/');
  assert.equal(r.ok, true);
  assert.deepEqual(new Uint8Array(r.body), t.page);
  assert.equal(r.headers['content-type'], 'text/html');
  await loader.resolvePath('/');
  assert.equal(reads.length, 1, 'read once');
  assert.equal(loader.budget.left, 500 * 1024 * 1024 - t.page.length);
  assert.equal((await loader.resolvePath('/nope')).ok, false);
  assert.deepEqual(seen, [['/', true], ['/', true], ['/nope', false]]);
  // a file that doesn't match its CID is never handed over
  const bad = spaceTileLoader({ getBlob: async () => te.encode('something else'), manifest: t.tile });
  assert.equal((await bad.resolvePath('/')).ok, false);
  // a refused read is a missing file, said through onFile
  const errs = [];
  const refused = spaceTileLoader({ getBlob: async () => { throw new Error('gone'); }, manifest: t.tile, onFile: (p, ok, err) => errs.push([p, ok, err?.message]) });
  assert.equal((await refused.resolvePath('/')).ok, false);
  assert.deepEqual(errs, [['/', false, 'gone']]);
});

test('the icon (E-2): from the space, checked, at most 512 KB; none when it doesn\'t check out', async () => {
  const t = await aTile();
  const getBlob = async (cid) => t.files.get(cid);
  assert.deepEqual(await privateTileIcon({ getBlob, manifest: t.tile }), t.png);
  assert.equal(await privateTileIcon({ getBlob: async () => te.encode('nope'), manifest: t.tile }), null);
  assert.equal(await privateTileIcon({ getBlob, manifest: (await aTile({ icon: false })).tile }), null);
  assert.equal(await privateTileIcon({ getBlob, manifest: t.tile, maxBytes: 4 }), null);
});

// ---- the lab's test tile (PW13, E-8, E-9) ----
async function publicTile() {
  const t = await aTile();
  return { ...t, readPublic: {
    reads: [],
    async record() { this.reads.push('record'); return { uri: PRIVATE_TILES.testTile.uri, cid: PRIVATE_TILES.testTile.cid, value: t.value }; },
    async blob(cid) { this.reads.push(`blob ${cid}`); return t.files.get(cid); },
  } };
}
const worldTarget = () => parseTarget(`${WORLD_SPACE}/${ME}/cafe.thunderbird.blocks.world/3n4idql42ncea`);
let n = 0;
const newKey = () => `3n4testtile${String(n++).padStart(2, 'a')}`.slice(0, 13);

test('the test tile: Two Tiles Talking\'s lower tile, pinned', () => {
  assert.deepEqual({ ...PRIVATE_TILES.testTile }, { uri: `at://${TB}/ing.dasl.masl/3n3xqcog3sc2a`, cid: 'bafyreie53mdiemdgacmbkpcwzya7norqrezkivmedaa5lfynh4my6curgy',
    name: 'Lower tile (Two Tiles Talking)', maxBytes: 25 * 1024 * 1024 });
});

test('placing the test tile: every file read and checked, uploaded again exactly as it is, the record written into the world\'s space; nothing public', async () => {
  const p = await publicTile();
  const auth = standIn({ value: null, files: new Map() });
  const out = await placeTestTile({ auth, did: ME, target: worldTarget(), readPublic: p.readPublic, newKey: () => '3n4placedtil2', now: () => '2026-12-13T09:00:00.000Z' });
  assert.equal(out.found, false);
  assert.equal(out.name, 'Lower tile');
  assert.equal(out.uri, `${WORLD_SPACE}/${ME}/ing.dasl.masl/3n4placedtil2`);
  assert.equal(parseTarget(out.uri).kind, 'private-tile', 'its address opens as a private tile');
  // uploads: the exact bytes, their own types (E-10: no gzip), each once
  assert.deepEqual(auth.uploads.map((u) => u.type), ['text/html', 'application/javascript', 'image/png']);
  assert.deepEqual(auth.uploads[0].bytes, p.page);
  assert.ok(auth.uploads.every((u) => u.did === ME));
  // the record: into the world's own space, the builder's repo; the same tile, the new refs (same CIDs); cid kept as the
  // refs didn't change; a fresh createdAt; nothing naming the original or any at:// address
  assert.equal(auth.puts.length, 1);
  const put = auth.puts[0];
  assert.deepEqual([put.space, put.repo, put.collection, put.rkey], [WORLD_SPACE, ME, 'ing.dasl.masl', '3n4placedtil2']);
  assert.equal(put.record.$type, 'ing.dasl.masl');
  assert.equal(put.record.cid, 'bafyreimanifestcid');
  assert.equal(put.record.createdAt, '2026-12-13T09:00:00.000Z');
  assert.deepEqual(put.record.tile, p.tile);
  assert.doesNotMatch(JSON.stringify(put.record), /at:\/\/|3n3xqcog3sc2a|did:plc:6vxj/);
  // and nothing written anywhere public: only space calls
  assert.ok(auth.calls.every((c) => c.startsWith('com.atproto.space.')), auth.calls.join(' '));
  assert.ok(!auth.calls.some((c) => /repo\.(putRecord|createRecord)/.test(c)));
});

test('placing it again finds the one already there; a changed record, a mismatched file or an older sign-in places nothing', async () => {
  const p = await publicTile();
  const there = standIn({ value: null, files: new Map(), records: [{ rkey: '3n4placedtil2', value: p.value }] });
  const again = await placeTestTile({ auth: there, did: ME, target: worldTarget(), readPublic: p.readPublic, newKey });
  assert.deepEqual(again, { rkey: '3n4placedtil2', name: 'Lower tile', uri: `${WORLD_SPACE}/${ME}/ing.dasl.masl/3n4placedtil2`, found: true });
  assert.equal(there.uploads.length + there.puts.length, 0);
  assert.deepEqual(p.readPublic.reads, [], 'not even read');

  const changed = await publicTile();
  changed.readPublic.record = async () => ({ cid: 'bafyreisomethingnewer', value: changed.value });
  const a1 = standIn({ value: null, files: new Map() });
  await assert.rejects(placeTestTile({ auth: a1, did: ME, target: worldTarget(), readPublic: changed.readPublic, newKey }), (e) => e.code === 'changed' && /pinned/.test(e.message));
  assert.equal(a1.uploads.length + a1.puts.length, 0);

  const mismatch = await publicTile();
  mismatch.readPublic.blob = async () => te.encode('not the file');
  const a2 = standIn({ value: null, files: new Map() });
  await assert.rejects(placeTestTile({ auth: a2, did: ME, target: worldTarget(), readPublic: mismatch.readPublic, newKey }), (e) => e.code === 'changed');
  assert.equal(a2.uploads.length + a2.puts.length, 0);

  const older = standIn({ value: null, files: new Map(), scope: `${RAKU_SCOPE} blob:application/gzip blob:image/jpeg` });
  const p2 = await publicTile();
  await assert.rejects(placeTestTile({ auth: older, did: ME, target: worldTarget(), readPublic: p2.readPublic, newKey }), (e) => e.code === 'uploads' && e.message === PRIVATE_TILE_WORDS.uploads);
  assert.deepEqual(p2.readPublic.reads, [], 'asked before reading anything');

  await assert.rejects(placeTestTile({ auth: standIn({ value: null, files: new Map() }), did: FRIEND, target: worldTarget(), readPublic: p2.readPublic, newKey }),
    (e) => e.code === 'private', "never in someone else's world");
});

test('a server that reports another file type: the reference as the server gave it, and the manifest address recomputed', async () => {
  const p = await publicTile();
  const auth = standIn({ value: null, files: new Map(), uploadType: (t) => (t === 'application/javascript' ? 'text/javascript' : t) });
  await placeTestTile({ auth, did: ME, target: worldTarget(), readPublic: p.readPublic, newKey: () => '3n4placedtil3' });
  const rec = auth.puts[0].record;
  assert.equal(rec.tile.resources['/app.js'].src.mimeType, 'text/javascript');
  assert.equal(rec.cid, await manifestCid(rec.tile));
  assert.notEqual(rec.cid, 'bafyreimanifestcid');
  assert.match(rec.cid, /^bafyrei[a-z2-7]{52}$/, 'a DAG-CBOR CIDv1');
});

test('listing a space\'s tiles: newest key first, names from their records', async () => {
  const p = await publicTile();
  const auth = standIn({ value: null, files: new Map(), records: [{ rkey: '3n4aaaaaaaa2k', value: p.value }, { uri: `${WORLD_SPACE}/${ME}/ing.dasl.masl/3n4zzzzzzzz2k`, value: { tile: {} } }] });
  const list = await listSpaceTiles({ auth, did: ME, target: worldTarget() });
  assert.deepEqual(list.map((x) => [x.rkey, x.name]), [['3n4zzzzzzzz2k', 'A tile'], ['3n4aaaaaaaa2k', 'Lower tile']]);
  assert.deepEqual(await listSpaceTiles({ auth: standIn({ value: null, files: new Map(), fail: 'SpaceNotFound' }), did: ME, target: worldTarget() }), []);
});

// ---- the wiring (read from the source: app.js needs a browser) ----
const APP = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const fn = (src, name) => { const i = src.indexOf(`function ${name}(`); assert.ok(i > 0, name); const j = src.indexOf('\n  }\n', i); return src.slice(i, j); };

test('app.js: a private tile opens in its tab from its space, the builder first, then friends who may read that space type', () => {
  assert.match(APP, /target\.kind === 'private-tile'\) \{ openPrivateTile\(p, tab, target\); return; \}/);
  assert.match(APP, /r\.kind === 'private-tile'\) \{ tabs\.go\(tabs\.active\.id, r\.uri\); return; \}/, 'the address box');
  const open = fn(APP, 'openPrivateTile');
  assert.ok(open.indexOf('auth.list().find((a) => a.did === target.authority)') < open.indexOf('coversFriendSpace(a.did, target.spaceType)'));
  assert.match(open, /friendCalls\(\{ auth, did: a\.did, target \}\)/);
  assert.match(open, /p\.keep = null;/, 'no Post, no Keep, no Save as a file (E-4)');
  assert.match(open, /PRIVATE_TILE_WORDS\.title/);
  assert.doesNotMatch(open, /rememberSharedWorld|sharedWorldRef/, 'no Shared with me for tiles in E1 (E-7)');
  assert.match(open, /moderation\.isAccountHidden\(target\.authority\)/);
});

test('app.js: startTile runs a private tile through the space loader, its icon from the space, its ways not hosted, the note at the bottom', () => {
  const start = fn(APP, 'startTile');
  assert.match(start, /spaceTile = p\.spaceTile/);
  assert.match(start, /p\.spaceTile = spaceTile;/, 'kept across clearPane');
  assert.match(start, /spaceTile \? \(o\) => spaceTileLoader\(\{ getBlob: spaceTile\.getBlob/);
  assert.match(start, /if \(spaceTile\) loadPrivateIcon\(/);
  assert.match(start, /if \(!spaceTile && d\.manifest\.resources\?\.\['\/ways\.json'\]\) hostWays\(/);
  assert.match(start, /PRIVATE_TILE_WORDS\.note\(spaceTile\.by\)/);
  assert.match(start, /p\.saveSource = keep && keep\.kind === 'tile'/, 'no keep: no Save as a file');
  assert.match(fn(APP, 'clearPane'), /p\.spaceTile = null;/);
  assert.equal(PRIVATE_TILE_WORDS.note('@pyxorium.com'), 'Private tile by @pyxorium.com · opens only in Raku, for its builder and the people they’ve added');
});

test("app.js: a private tile's saves (games' records, a block world) and ways are refused before anything else answers them", () => {
  const i = APP.indexOf('if (pane.spaceTile && fromPrivateTile(pane, d)) return;');
  assert.ok(i > 0);
  const loop = APP.slice(i - 200, i + 600);
  assert.ok(loop.indexOf('fromPrivateTile') < loop.indexOf('fromRenderer') && loop.indexOf('fromPrivateTile') < loop.indexOf('readBlocksMessage'));
  const refuse = fn(APP, 'fromPrivateTile');
  assert.match(refuse, /resultMessage\(saving\.id, \{ ok: false, error: 'not-allowed' \}\)/);
  assert.match(refuse, /blocks\.kind === 'world-saved'/);
  assert.match(refuse, /d\.action === WAY_UP/);
  assert.match(refuse, /PRIVATE_TILE_WORDS\.noSaves/);
  assert.match(refuse, /PRIVATE_TILE_WORDS\.noWays/);
});

test('world-pages.js: Add test tile only with the lab on, then Open test tile; the friend reader knows the tiles\' space type', () => {
  const src = readFileSync(new URL('../src/world-pages.js', import.meta.url), 'utf8');
  assert.match(src, /const lab = !!\(ctx\.labTiles && ctx\.labTiles\.on\);/);
  assert.match(src, /lab \? \(placed \? btn\('Open test tile'/);
  assert.match(src, /placeTestTile\(\{ auth, did, target: e\.target, readPublic, newKey: newTid \}\)/);
  // (live test step 1, Dec 13: a sign-in from the account menu asks only for "Raku", so the button asks for the upload
  // permission itself, its small window opened first from the click, as the world save sheet does)
  const ask = src.slice(src.indexOf('function askTestTile()'), src.indexOf('async function placeIt()'));
  assert.match(ask, /if \(auth\.coversAnyUploads\(did\)\) \{ placeIt\(\); return; \}/);
  assert.ok(ask.indexOf('auth.openWindow()') < ask.indexOf('auth.signIn('), 'the window first, from the click');
  assert.match(ask, /, WORLD_SCOPE, \{ signal: waiting\.signal \}\)/);
  assert.doesNotMatch(PRIVATE_TILE_WORDS.uploads, /account menu/, 'never points at the account menu, which doesn\'t ask for uploads');
  assert.match(src, /com\.atproto\.sync\.getBlob/, 'the public original read from its own server');
  assert.match(APP, /auth, hearts, heartSignIn, comments, commentSignIn, votes, voteSignIn, labTiles,/, 'handed to the pages');
  const friend = readFileSync(new URL('../src/space-friend.js', import.meta.url), 'utf8');
  assert.match(friend, /l\.space\('tid', PRIVATE_TILES\.space, \[loose\(COLLECTION\)\]\)/);
  assert.match(friend, /maxBytes = LIMITS\.maxBytes/);
  assert.match(friend, /SPACE_TYPES\[String\(ref\.spaceType\)\]/);
});
