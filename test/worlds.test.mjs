// Block worlds as records (src/worlds.js, auth.js's uploads; claude/classicube-round7-notes.md, stage 3: W1 to W10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WORLDS, WORLD_SCOPE, RAKU_SCOPE, declaredScope, oauthMetadata, coversWorlds } from '../src/config.js';
import { LICENCES, offeredLicence, licenceName, copiesAllowed, readWorldSaved, titleFromName, cleanTitle, clip, sizeLine, bytesLine,
  tooBigWords, worldRecord, grantedUploads, coversUploads, createLicenceMemory } from '../src/worlds.js';
import { createAuth } from '../src/auth.js';

const lexicon = JSON.parse(readFileSync(new URL('./fixtures/cafe.thunderbird.blocks.world.json', import.meta.url), 'utf8'));
const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const gz = (n = 100) => { const b = new Uint8Array(n); b[0] = 0x1f; b[1] = 0x8b; return b; };
const jpeg = (n = 50) => { const b = new Uint8Array(n); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; return b; };
const saved = (over = {}) => ({ kind: 'world-saved', name: 'hilltop.cw', bytes: gz().buffer, size: { x: 320, y: 96, z: 320 },
  poster: { bytes: jpeg().buffer, type: 'image/jpeg', width: 960, height: 540 }, ...over });

test('the limits (W4, measured Dec 7) and the collection: as the lexicon says', () => {
  assert.equal(WORLDS.collection, lexicon.id);
  assert.equal(WORLDS.maxBytes, lexicon.defs.main.record.properties.world.maxSize, '5 MB, the record\'s own limit');
  assert.equal(WORLDS.maxBlocks, 512 * 128 * 512);
  assert.equal(WORLDS.posterMaxBytes, lexicon.defs.poster.properties.image.maxSize);
  assert.equal(WORLDS.titleMax, lexicon.defs.main.record.properties.title.maxGraphemes);
  for (const t of WORLDS.uploads) assert.ok(lexicon.defs.main.record.properties.world.accept.includes(t) || lexicon.defs.poster.properties.image.accept.includes(t), t);
});

test('the licences on offer (W3): CC0, CC BY, CC BY-SA, all rights reserved, each with one line; values as the lexicon knows them', () => {
  assert.deepEqual(LICENCES.map((l) => l.name), ['CC0', 'CC BY 4.0', 'CC BY-SA 4.0', 'All rights reserved']);
  const known = lexicon.defs.contentRights.properties.license.knownValues;
  for (const l of LICENCES) { assert.ok(known.includes(l.value), l.value); assert.ok(l.line.length > 20 && l.line.endsWith('.'), l.name); }
  // W2: copies only under the three open licences; any other value (another tool's, or unknown) reads as "no copies"
  assert.deepEqual(LICENCES.map((l) => copiesAllowed(l.value)), [true, true, true, false]);
  assert.equal(copiesAllowed('place.stream.metadata.contentRights#cc-by-nc_4__0'), false);
  assert.equal(licenceName('place.stream.metadata.contentRights#cc-by-nc_4__0'), 'CC BY-NC 4.0', 'read correctly');
  assert.equal(copiesAllowed('https://example.com/my-licence'), false);
  assert.equal(licenceName(undefined), 'No licence given');
  assert.equal(offeredLicence('cc0'), null);
});

test('a saved world, checked (W4): a gzip .cw with its size; the poster kept only when it is a small JPEG', () => {
  const r = readWorldSaved(saved());
  assert.equal(r.world.name, 'hilltop.cw');
  assert.ok(r.world.bytes instanceof Uint8Array && r.world.bytes.length === 100);
  assert.deepEqual(r.world.size, { x: 320, y: 96, z: 320 });
  assert.equal(r.world.blocks, 320 * 96 * 320);
  assert.deepEqual([r.world.poster.width, r.world.poster.height, r.world.poster.bytes.length], [960, 540, 50]);
  assert.ok(readWorldSaved(saved({ bytes: gz() })).world, 'a Uint8Array is fine too');
  assert.equal(readWorldSaved(saved({ poster: undefined })).world.poster, null, 'no poster (no frame in time): saved without one');
  assert.equal(readWorldSaved(saved({ poster: { bytes: new Uint8Array([0x89, 0x50, 0x4e]).buffer, width: 9, height: 9 } })).world.poster, null, 'not a JPEG');
  assert.equal(readWorldSaved(saved({ poster: { bytes: jpeg(WORLDS.posterMaxBytes + 1).buffer, width: 9, height: 9 } })).world.poster, null, 'too big');
  assert.equal(readWorldSaved(saved({ poster: { bytes: jpeg().buffer, width: 0, height: 9 } })).world.poster, null, 'no size');
  // not a world: let go
  assert.ok(readWorldSaved(saved({ bytes: new Uint8Array([1, 2, 3]).buffer })).error, 'not gzip');
  assert.ok(readWorldSaved(saved({ size: { x: 1, y: 1 } })).error, 'no size');
  assert.ok(readWorldSaved(saved({ size: { x: 1.5, y: 1, z: 1 } })).error);
  assert.ok(readWorldSaved(saved({ name: '' })).error);
  assert.ok(readWorldSaved({ kind: 'hello' }).error);
  assert.ok(readWorldSaved(saved({ bytes: 'abc' })).error);
});

test('too big (W4): the file over 5 MB, or more than 512 x 128 x 512 blocks, said plainly', () => {
  const file = readWorldSaved(saved({ bytes: gz(WORLDS.maxBytes + 1) }));
  assert.equal(file.tooBig, 'file');
  assert.equal(tooBigWords(file), 'Its file is 5.0 MB; Raku saves world files up to 5.0 MB.');
  assert.ok(readWorldSaved(saved({ bytes: gz(WORLDS.maxBytes) })).world, 'exactly 5 MB is fine');
  const blocks = readWorldSaved(saved({ size: { x: 512, y: 256, z: 512 } }));
  assert.equal(blocks.tooBig, 'blocks');
  assert.equal(tooBigWords(blocks), 'It has 67,108,864 blocks (512 × 256 × 512 blocks); Raku saves worlds up to 33,554,432 blocks, for example 512 × 128 × 512.');
  assert.ok(readWorldSaved(saved({ size: { x: 512, y: 128, z: 512 } })).world, 'the limit itself is fine');
  assert.ok(readWorldSaved(saved({ size: { x: 1024, y: 32, z: 1024 } })).world, 'any shape with that many blocks');
});

test('the title (W5): from the game\'s file name, editable, at most 100 characters as a reader counts them', () => {
  assert.equal(titleFromName('hilltop.cw'), 'hilltop');
  assert.equal(titleFromName('my_big   castle.cw'), 'my big castle');
  assert.equal(titleFromName('.cw'), 'My world');
  assert.equal(titleFromName('x'.repeat(150) + '.cw').length, 100);
  assert.equal(cleanTitle('  Soria   Moria \n'), 'Soria Moria');
  assert.equal(cleanTitle('   '), '');
  assert.equal([...new Intl.Segmenter().segment(clip('👍🏽'.repeat(120), 100))].length, 100, 'graphemes, not code units');
  assert.equal(sizeLine({ x: 320, y: 96, z: 320 }), '320 × 96 × 320 blocks');
  assert.equal(bytesLine(212851), '213 KB');
  assert.equal(bytesLine(2200000), '2.2 MB');
});

test('the record (W8): the blob references as the server gave them, the size, the licence, the tile; a world saved again keeps createdAt', () => {
  const world = { $type: 'blob', ref: { $link: 'bafkreiworld' }, mimeType: 'application/gzip', size: 100 };
  const poster = { $type: 'blob', ref: { $link: 'bafkreiposter' }, mimeType: 'image/jpeg', size: 50 };
  const tile = { uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n3zem5m6qktq', cid: 'bafyreitile' };
  const r = worldRecord({ title: '  Hill  top ', world, poster, posterSize: { width: 960, height: 540 }, size: { x: 320, y: 96, z: 320, extra: 1 },
    license: LICENCES[1].value, tile, createdAt: '2026-12-07T10:00:00.000Z' });
  assert.deepEqual(r, { $type: 'cafe.thunderbird.blocks.world', title: 'Hill top', world, size: { x: 320, y: 96, z: 320 },
    contentRights: { license: 'place.stream.metadata.contentRights#cc-by_4__0' },
    poster: { image: poster, aspectRatio: { width: 960, height: 540 }, alt: 'A view in the block world “Hill top”.' },
    tile, createdAt: '2026-12-07T10:00:00.000Z' });
  // every field is one the lexicon has, and every required one is there
  const props = lexicon.defs.main.record.properties;
  for (const k of Object.keys(r)) if (k !== '$type') assert.ok(props[k], k);
  for (const k of lexicon.defs.main.record.required) assert.ok(k in r, k);
  for (const k of Object.keys(r.poster)) assert.ok(lexicon.defs.poster.properties[k], k);
  const again = worldRecord({ title: 'Hill top', world, size: { x: 1, y: 1, z: 1 }, license: LICENCES[0].value, createdAt: '2026-12-07T10:00:00.000Z', updatedAt: '2026-12-07T11:00:00.000Z' });
  assert.equal(again.createdAt, '2026-12-07T10:00:00.000Z');
  assert.equal(again.updatedAt, '2026-12-07T11:00:00.000Z');
  assert.equal(again.poster, undefined, 'no poster: none written');
  assert.equal(again.tile, undefined);
});

test('the upload permission (W10): asked beside "Raku" only for worlds; declared in the sign-in description', () => {
  assert.equal(WORLD_SCOPE, `${RAKU_SCOPE} blob:*/*`);
  assert.equal(declaredScope(), `${WORLD_SCOPE} repo:ing.dasl.masl?action=create`, 'since the Wheel, the tile record too');
  assert.equal(oauthMetadata().scope, declaredScope());
  // the forms a server writes
  assert.ok(coversUploads('atproto blob:application/gzip blob:image/jpeg'));
  assert.ok(coversUploads('atproto blob?accept=application/gzip&accept=image/jpeg'), 'the grouped form');
  assert.ok(coversUploads('atproto blob:*/*'), "the Foundry's wide one");
  assert.ok(coversUploads('atproto blob:application/* blob:image/*'));
  assert.ok(coversUploads('atproto transition:generic'));
  assert.ok(!coversUploads('atproto blob:image/jpeg'), 'the world itself too');
  assert.ok(!coversUploads('atproto blob:application/gzip'), 'and its picture');
  assert.ok(!coversUploads(RAKU_SCOPE));
  assert.ok(!coversUploads(''));
  assert.deepEqual(grantedUploads('atproto blob:image%2Fjpeg repo:x'), ['image/jpeg']);
  assert.ok(coversWorlds('atproto repo:cafe.thunderbird.blocks.world') && !coversWorlds('atproto repo:cafe.thunderbird.blocks.worlds'));
});

test('the licence each account chose last is remembered (W3), only Raku\'s four', () => {
  const s = memStore();
  const m = createLicenceMemory(s);
  assert.equal(m.get('did:plc:a'), null, 'the first save asks');
  m.set('did:plc:a', LICENCES[2].value);
  m.set('did:plc:b', 'made-up');
  assert.equal(createLicenceMemory(s).get('did:plc:a'), LICENCES[2].value);
  assert.equal(m.get('did:plc:b'), null);
  s.setItem(WORLDS.licenceKey, '{broken');
  assert.equal(m.get('did:plc:a'), null, 'a broken entry reads as none');
});

// ---- auth.js: uploads, and keeping the upload permission when signing in again for anything else ----
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
function uploadLib({ grant = (scope) => scope, refuse = false } = {}) {
  const calls = [];
  const session = (did, scope) => ({
    did,
    getTokenInfo: async () => ({ scope: grant(scope) }),
    fetchHandler: async (path, init) => {
      calls.push({ path, type: init.headers['content-type'], body: init.body });
      if (refuse) return new Response(JSON.stringify({ error: 'ScopeMissingError', message: 'Missing required scope' }), { status: 403 });
      const n = init.body.length;
      return new Response(JSON.stringify({ blob: { $type: 'blob', ref: { $link: `bafkrei${n}` }, mimeType: init.body[0] === 0x1f ? 'application/gzip' : 'image/jpeg', size: n } }), { status: 200 });
    },
  });
  const client = {
    async init() {}, async restore() { throw new Error('none'); }, async revoke() {},
    async signInPopup(input, opts) { calls.push({ popup: input, scope: opts.scope }); return session(A, opts.scope); },
    async signInRedirect(input, opts) { calls.push({ redirect: input, scope: opts.scope }); },
  };
  return { lib: { BrowserOAuthClient: { load: async () => client }, LoginContinuedInParentWindowError: class extends Error {} }, calls };
}

test('uploading (W8): the bytes as they are, with their type; the server\'s blob reference handed back as it is', async () => {
  const f = uploadLib();
  const auth = createAuth(async () => f.lib, { storage: memStore(), loc: { hostname: 'raku.lexicographer.space', port: '' }, handleFor: async () => 'a.example' });
  await auth.start();
  await auth.signIn('a.example', WORLD_SCOPE);
  assert.ok(auth.coversUploads(A) && auth.coversWorlds(A), 'the set by name, and the two upload permissions');
  const ref = await auth.uploadBlob(A, gz(), 'application/gzip');
  assert.deepEqual(ref, { $type: 'blob', ref: { $link: 'bafkrei100' }, mimeType: 'application/gzip', size: 100 });
  const up = f.calls.find((c) => c.path);
  assert.equal(up.path, '/xrpc/com.atproto.repo.uploadBlob');
  assert.equal(up.type, 'application/gzip');
  assert.ok(up.body instanceof Uint8Array && up.body[0] === 0x1f, 'the .cw as it is: never labelled');
});

test('a refused upload says so and asks for the permission again (W10)', async () => {
  const f = uploadLib({ refuse: true });
  const auth = createAuth(async () => f.lib, { storage: memStore(), loc: { hostname: 'raku.lexicographer.space', port: '' }, handleFor: async () => 'a.example' });
  await auth.start();
  await auth.signIn('a.example', WORLD_SCOPE);
  await assert.rejects(auth.uploadBlob(A, gz(), 'application/gzip'), (e) => e.code === 'upload-scope' && /Sign in again to allow it/.test(e.message));
  assert.ok(!auth.coversUploads(A));
});

test('signing in again for anything else keeps the upload permission, when the account has it (as the Foundry keeps the importer\'s)', async () => {
  const f = uploadLib();
  const auth = createAuth(async () => f.lib, { storage: memStore(), loc: { hostname: 'raku.lexicographer.space', port: '' }, handleFor: async () => 'a.example' });
  await auth.start();
  await auth.signIn('a.example', RAKU_SCOPE);
  assert.equal(f.calls.at(-1).scope, RAKU_SCOPE, 'an ordinary sign-in asks only "Raku"');
  await auth.signIn('a.example', WORLD_SCOPE);
  await auth.signIn('a.example', RAKU_SCOPE);                 // e.g. "Sign in again to heart"
  assert.equal(f.calls.at(-1).scope, WORLD_SCOPE, 'kept');
  await auth.signInHere('a.example', RAKU_SCOPE, 'signin');
  assert.equal(f.calls.at(-1).scope, WORLD_SCOPE, 'in this tab too');
  await auth.signInHere('a.example', 'atproto include:cafe.thunderbird.daisy.authPlay', 'x');
  assert.equal(f.calls.at(-1).scope, 'atproto include:cafe.thunderbird.daisy.authPlay', 'anything not "Raku" is asked as it is');
});

// ---- step 4: opening a world, its name in the game, the copy rules (W2, W4, W5) ----
import { readWorldRecord, worldFileName, copyRule, dateLine } from '../src/worlds.js';
import { welcomeMessage } from '../src/blocks.js';
import { parseTarget, worldsPageUri } from '../src/address.js';

const fileRef = (size = 1000) => ({ $type: 'blob', ref: { $link: 'bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }, mimeType: 'application/gzip', size });
const rec = (over = {}) => ({ $type: 'cafe.thunderbird.blocks.world', title: 'Hilltop', world: fileRef(), size: { x: 64, y: 32, z: 64 },
  contentRights: { license: LICENCES[1].value }, createdAt: '2026-12-07T10:00:00.000Z', ...over });

test('a world record, read before its file is fetched (W4): the limits from the record\'s own numbers', () => {
  const r = readWorldRecord(rec({ tile: { uri: 'at://did:plc:x/ing.dasl.masl/3n3zem5m6qktq', cid: 'bafyrei' }, basedOn: { uri: 'at://did:plc:y/cafe.thunderbird.blocks.world/3k', cid: 'bafyreib' },
    poster: { image: { $type: 'blob', ref: { $link: 'bafkreiposterposterposterposter' }, mimeType: 'image/jpeg', size: 5 }, aspectRatio: { width: 16, height: 9 } } }));
  assert.equal(r.world.title, 'Hilltop');
  assert.deepEqual(r.world.size, { x: 64, y: 32, z: 64 });
  assert.equal(r.world.file.cid, 'bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert.equal(r.world.tile, 'at://did:plc:x/ing.dasl.masl/3n3zem5m6qktq', 'the tile it names (opened at its current version: option A)');
  assert.deepEqual(r.world.basedOn, { uri: 'at://did:plc:y/cafe.thunderbird.blocks.world/3k', cid: 'bafyreib' });
  assert.equal(r.world.poster, 'bafkreiposterposterposterposter');
  assert.equal(readWorldRecord(rec()).world.tile, null, 'none named: Thunderbird Blocks');
  assert.equal(readWorldRecord(rec({ tile: { uri: 'https://example.com/x' } })).world.tile, null, 'only a tile address');
  assert.equal(readWorldRecord(rec({ world: fileRef(WORLDS.maxBytes + 1) })).tooBig, 'file');
  assert.equal(readWorldRecord(rec({ size: { x: 512, y: 256, z: 512 } })).tooBig, 'blocks');
  assert.ok(readWorldRecord(rec({ size: { x: 1, y: 1 } })).error);
  assert.ok(readWorldRecord(rec({ world: { ref: { $link: 'not a cid' } } })).error);
  assert.ok(readWorldRecord(null).error);
  assert.equal(readWorldRecord(rec({ title: '' })).world.title, 'Untitled world');
  assert.equal(readWorldRecord(rec({ contentRights: undefined })).world.license, '', 'no licence: read as none (no copies)');
});

test('an opened world\'s file name in the game: its title in the letters the game\'s files may have', () => {
  assert.equal(worldFileName('Hilltop by the lake'), 'Hilltop by the lake.cw');
  assert.equal(worldFileName('Sória Mória: castle!'), 'Soria Moria castle.cw');
  assert.equal(worldFileName('城'), 'world.cw');
  assert.equal(worldFileName('x'.repeat(60)), 'x'.repeat(40) + '.cw');
});

test('copies (W2): CC0 and CC BY allowed (CC BY credited), CC BY-SA allowed and locked, anything else not', () => {
  assert.deepEqual(copyRule(LICENCES[0].value), { allowed: true, credit: false, lock: null });
  assert.deepEqual(copyRule(LICENCES[1].value), { allowed: true, credit: true, lock: null });
  assert.deepEqual(copyRule(LICENCES[2].value), { allowed: true, credit: true, lock: LICENCES[2].value });
  assert.deepEqual(copyRule(LICENCES[3].value), { allowed: false });
  assert.deepEqual(copyRule('place.stream.metadata.contentRights#cc-by-nc_4__0'), { allowed: false });
  assert.deepEqual(copyRule(''), { allowed: false });
  assert.equal(dateLine('2026-12-07T10:00:00.000Z'), 'Dec 7, 2026');
  assert.equal(dateLine('nonsense'), '');
});

test('the welcome hands over a world the tab opened (step 4); without one it is as before', () => {
  const b = new ArrayBuffer(4);
  assert.deepEqual(welcomeMessage({ world: { name: 'Hilltop.cw', bytes: b } }).payload, { kind: 'welcome', v: 1, host: 'raku', worlds: true, world: { name: 'Hilltop.cw', bytes: b } });
  assert.deepEqual(welcomeMessage({ world: null }).payload, { kind: 'welcome', v: 1, host: 'raku', worlds: true });
});

test('addresses: an account\'s worlds page, and a world by its record address', () => {
  assert.deepEqual(parseTarget('raku:worlds/thunderbird.cafe'), { ok: true, kind: 'worlds', actor: 'thunderbird.cafe', uri: 'raku:worlds/thunderbird.cafe' });
  assert.equal(worldsPageUri('did:plc:x'), 'raku:worlds/did:plc:x');
  const w = parseTarget('at://thunderbird.cafe/cafe.thunderbird.blocks.world/3n4abcdefgh2k');
  assert.deepEqual([w.kind, w.collection, w.rkey], ['record', WORLDS.collection, '3n4abcdefgh2k']);
  assert.equal(WORLDS.tile, 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n3zem5m6qktq', 'Thunderbird Blocks, for a world naming no tile');
});

// ---- step 5: world posts (W6) ----
import { worldRefOf, readTilePost, songRefOf } from '../src/tile-posts.js';
import { buildPostRecord } from '../src/tile-post-write.js';

const TBU = 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n3zem5m6qktq';
const WU = 'at://did:plc:6vxjigxrqizmbo56gojxico3/cafe.thunderbird.blocks.world/3n4own2world2';
const C1 = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const C2 = 'bafyreibbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

test('a world post (W6): the post\'s record is the world, its tile Thunderbird Blocks; the post lexicon unchanged', () => {
  assert.deepEqual(worldRefOf({ uri: WU, cid: C2 }), { did: 'did:plc:6vxjigxrqizmbo56gojxico3', collection: WORLDS.collection, rkey: '3n4own2world2', uri: WU, cid: C2 });
  assert.equal(worldRefOf({ uri: WU.replace('did:plc:6vxjigxrqizmbo56gojxico3', 'thunderbird.cafe'), cid: C2 }), null, 'by DID only');
  assert.equal(worldRefOf({ uri: WU, cid: 'nope' }), null);
  assert.equal(songRefOf({ uri: WU, cid: C2 }), null, 'not a song');
  const made = buildPostRecord({ tile: { uri: TBU, cid: C1 }, record: { uri: WU, cid: C2 }, text: 'My hill', createdAt: '2026-12-07T12:00:00.000Z' });
  assert.ok(made.ok, made.why);
  assert.deepEqual(made.record, { $type: 'cafe.thunderbird.tile.post', tile: { uri: TBU, cid: C1 }, record: { uri: WU, cid: C2 }, text: 'My hill', createdAt: '2026-12-07T12:00:00.000Z' });
  assert.equal(buildPostRecord({ tile: { uri: TBU, cid: C1 }, record: { uri: 'at://did:plc:x/app.bsky.feed.post/3k', cid: C2 } }).ok, false, 'anything else still refused');
  const post = readTilePost({ uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/cafe.thunderbird.tile.post/3n4post2post2', cid: C1, value: made.record }, 'did:plc:6vxjigxrqizmbo56gojxico3');
  assert.equal(post.world.uri, WU);
  assert.equal(post.record, null, 'not a song post');
});

// ---- round 8: the world's pack (claude/classicube-round8-notes.md, B4 and "Open": the pack field DECIDED) ----
test("world-saved's pack is kept with the world; none named (a pack of the player's own) is none", () => {
  const gzw = new Uint8Array([0x1f, 0x8b, 8, 0]).buffer;
  const base = { kind: 'world-saved', name: 'w.cw', bytes: gzw, size: { x: 4, y: 4, z: 4 } };
  assert.equal(readWorldSaved({ ...base, pack: 'winter' }).world.pack, 'winter');
  assert.equal(readWorldSaved(base).world.pack, null);
  assert.equal(readWorldSaved({ ...base, pack: 'Not a name' }).world.pack, null);
});

test("the record's pack: the lexicon's open union (#builtInPack), left out when there is none", () => {
  const world = { $type: 'blob', ref: { $link: 'bafkreiworld' }, mimeType: 'application/gzip', size: 100 };
  const r = worldRecord({ title: 'Snow', world, size: { x: 1, y: 1, z: 1 }, license: LICENCES[0].value, pack: 'winter', createdAt: '2026-12-07T10:00:00.000Z' });
  assert.deepEqual(r.pack, { $type: 'cafe.thunderbird.blocks.world#builtInPack', name: 'winter' });
  const props = lexicon.defs.main.record.properties;
  assert.equal(props.pack.type, 'union');
  assert.ok(props.pack.refs.includes('#builtInPack'));
  assert.ok(lexicon.defs.builtInPack.properties.name.knownValues.includes('winter'));
  assert.ok(!lexicon.defs.main.record.required.includes('pack'));
  for (const k of Object.keys(r.pack)) if (k !== '$type') assert.ok(lexicon.defs.builtInPack.properties[k], k);
  assert.equal(worldRecord({ title: 'Snow', world, size: { x: 1, y: 1, z: 1 }, license: LICENCES[0].value, pack: null, createdAt: 'x' }).pack, undefined);
  assert.equal(worldRecord({ title: 'Snow', world, size: { x: 1, y: 1, z: 1 }, license: LICENCES[0].value, createdAt: 'x' }).pack, undefined);
});

test("opening a world: its record's pack read as a name; a member Raku doesn't know yet (a pack record, later) is none", () => {
  assert.equal(readWorldRecord(rec({ pack: { $type: 'cafe.thunderbird.blocks.world#builtInPack', name: 'winter' } })).world.pack, 'winter');
  assert.equal(readWorldRecord(rec()).world.pack, null, 'a world from before round 8');
  assert.equal(readWorldRecord(rec({ pack: { $type: 'cafe.thunderbird.blocks.pack#ref', uri: 'at://x/y/z' } })).world.pack, null);
  assert.equal(readWorldRecord(rec({ pack: { name: 'winter' } })).world.pack, null, 'no $type: not the union');
  assert.equal(readWorldRecord(rec({ pack: 'winter' })).world.pack, null);
});

// ---- Dec 7 (round 8 live test): a world's #t= link (shared, or Raku reloaded) opens the world ----
import { opensHere } from '../src/address.js';
import { createTabs } from '../src/tabs.js';

test("a world's address opens in a tab from a link, as typing it does; its whole collection still doesn't", () => {
  const world = 'at://did:plc:rqbqpaaluty5v47jwciowpik/cafe.thunderbird.blocks.world/3n43jhsyw6clh';
  assert.equal(opensHere(parseTarget(world), {}), true);
  assert.equal(opensHere(parseTarget('at://did:plc:rqbqpaaluty5v47jwciowpik/cafe.thunderbird.blocks.world'), {}), false);
  const tabs = createTabs({ renderers: {} });
  assert.equal(tabs.fromHash('#t=' + encodeURIComponent(world) + '&a=0'), true);
  assert.equal(tabs.active.history[tabs.active.at], world, 'the tab keeps the world, not a new tab');
  assert.equal(tabs.toHash(), '#t=' + encodeURIComponent(world) + '&a=0');
});

// ---------- recipes (Mandala Blocks stage 4, claude/mandala-blocks-notes.md, S4-1, S4-3, S4-4) ----------
import { readRecipe, recipeLine, RECIPE_LIMITS, worldRecord as recordOf } from '../src/worlds.js';
const titles = JSON.parse(readFileSync(new URL('./fixtures/mandala-v1-titles.json', import.meta.url), 'utf8'));
const START = { generator: 'mandala', version: 1, seed: 4422, choices: { family: 'rivers', points: 8, palette: 'desert' } };
const cw = () => { const b = new Uint8Array(64); b[0] = 0x1f; b[1] = 0x8b; return b.buffer; };

test("the lexicon's #recipe (S4-1): optional, generator and version required, the seed's range the tile's; Raku's limits for choices", () => {
  const rec = lexicon.defs.main.record;
  assert.ok(!rec.required.includes('recipe'));
  assert.deepEqual(rec.properties.recipe, { ...rec.properties.recipe, type: 'ref', ref: '#recipe' });
  const r = lexicon.defs.recipe;
  assert.deepEqual(r.required, ['generator', 'version']);
  assert.equal(r.properties.generator.maxLength, RECIPE_LIMITS.generatorMax);
  assert.equal(r.properties.version.maximum, RECIPE_LIMITS.versionMax);
  assert.deepEqual([r.properties.seed.minimum, r.properties.seed.maximum], [0, RECIPE_LIMITS.seedMax]);
  assert.equal(r.properties.choices.type, 'unknown');
  assert.ok(lexicon.defs.builtInPack.properties.name.knownValues.includes('mandala'), "Mandala Blocks' pack (S4-2)");
});

test('a recipe, checked (S4-1): a clean copy of the four fields; anything outside the limits is no recipe', () => {
  assert.deepEqual(readRecipe(START), START);
  assert.deepEqual(readRecipe({ ...START, extra: 1, choices: { ...START.choices } }), START, 'only the four fields');
  assert.deepEqual(readRecipe({ generator: 'snowflake', version: 3 }), { generator: 'snowflake', version: 3 }, 'seed and choices optional');
  assert.deepEqual(readRecipe({ ...START, seed: 0 }).seed, 0);
  assert.deepEqual(readRecipe({ ...START, seed: 2147483647 }).seed, 2147483647);
  const sixteen = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`k${i}`, i]));
  assert.ok(readRecipe({ ...START, choices: sixteen }), '16 keys');
  assert.ok(readRecipe({ ...START, choices: { ['k'.repeat(32)]: 'v'.repeat(64) } }), 'a 32-letter key, a 64-letter value');
  for (const [why, bad] of [
    ['nothing', null], ['a string', 'mandala'], ['an array', [START]],
    ['no generator', { version: 1, seed: 1 }], ['an empty generator', { ...START, generator: '  ' }], ['a long generator', { ...START, generator: 'g'.repeat(65) }],
    ['a generator with a line break', { ...START, generator: 'a\nb' }],
    ['no version', { generator: 'mandala' }], ['version 0', { ...START, version: 0 }], ['version 1.5', { ...START, version: 1.5 }], ['version "1"', { ...START, version: '1' }],
    ['seed -1', { ...START, seed: -1 }], ['seed 2147483648', { ...START, seed: 2147483648 }], ['seed "4422"', { ...START, seed: '4422' }], ['seed 1.5', { ...START, seed: 1.5 }],
    ['choices a string', { ...START, choices: 'rivers' }], ['choices an array', { ...START, choices: ['rivers'] }],
    ['17 keys', { ...START, choices: { ...sixteen, k16: 1 } }], ['a 33-letter key', { ...START, choices: { ['k'.repeat(33)]: 1 } }],
    ['a 65-letter value', { ...START, choices: { family: 'v'.repeat(65) } }], ['a decimal value', { ...START, choices: { points: 8.5 } }],
    ['a true value', { ...START, choices: { walls: true } }], ['an object value', { ...START, choices: { family: { id: 'rivers' } } }],
  ]) assert.equal(readRecipe(bad), null, why);
});

test("the recipe line (S4-4): Mandala Blocks' own title for every family, point count and palette (mandala.js, version 1)", () => {
  assert.equal(titles.lines.length, 72);
  for (const { recipe, title } of titles.lines) assert.equal(recipeLine(recipe), title, JSON.stringify(recipe));
  assert.equal(recipeLine(START), 'Rivers · 8 points · Desert stone · seed 4422');
});

test('the recipe line (S4-4): a value Raku does not know shown as it is; an unknown generator or version: "Rolled by"; none: no line', () => {
  assert.equal(recipeLine({ ...START, choices: { family: 'snowflake', points: 12, palette: 'dusk' } }), 'snowflake · 12 points · dusk · seed 4422');
  assert.equal(recipeLine({ ...START, version: 2 }), 'Rolled by mandala v2 · seed 4422');
  assert.equal(recipeLine({ generator: 'maze', version: 1, seed: 7, choices: { size: 'big' } }), 'Rolled by maze v1 · seed 7');
  assert.equal(recipeLine({ generator: 'maze', version: 4 }), 'Rolled by maze v4');
  assert.equal(recipeLine({ generator: 'mandala', version: 1 }), 'Rolled by mandala v1', 'nothing to say but the generator');
  assert.equal(recipeLine({ generator: 'constructor', version: 1, seed: 1 }), 'Rolled by constructor v1 · seed 1', 'not fooled by Object.prototype');
  assert.equal(recipeLine(null), '');
  assert.equal(recipeLine({ ...START, seed: -5 }), '', 'a recipe Raku would not write: no line');
});

test("world-saved's recipe kept with the world (S4-3); none, or one that fails, is none", () => {
  const base = { kind: 'world-saved', name: 'Rivers - 8 points - Desert stone - seed 4422.cw', bytes: cw(), size: { x: 256, y: 64, z: 256 } };
  assert.deepEqual(readWorldSaved({ ...base, recipe: START }).world.recipe, START);
  assert.equal(readWorldSaved(base).world.recipe, null);
  const bad = readWorldSaved({ ...base, recipe: { ...START, seed: 2 ** 40 } });
  assert.ok(bad.world, 'the world is still a world');
  assert.equal(bad.world.recipe, null, 'its recipe is left out');
});

test("the record's recipe (S4-1): written after lastGateway when it passes, left out otherwise; read back when opening", () => {
  const args = { title: 'Rivers', world: { $type: 'blob', ref: { $link: 'bafkreiworld' }, mimeType: 'application/gzip', size: 9 }, size: { x: 256, y: 64, z: 256 },
    license: LICENCES[0].value, createdAt: '2026-12-09T00:00:00.000Z' };
  const r = recordOf({ ...args, recipe: { ...START, extra: 'x' } });
  assert.deepEqual(r.recipe, START);
  for (const k of Object.keys(r)) if (k !== '$type') assert.ok(lexicon.defs.main.record.properties[k], k);
  for (const k of Object.keys(r.recipe)) assert.ok(lexicon.defs.recipe.properties[k], k);
  assert.ok(Object.keys(r).indexOf('recipe') < Object.keys(r).indexOf('createdAt'));
  assert.ok(!('recipe' in recordOf(args)), 'no recipe: none written');
  assert.ok(!('recipe' in recordOf({ ...args, recipe: { generator: 'mandala' } })), 'a recipe without a version: none written');
  const value = { ...r, world: { ...r.world, ref: { $link: 'bafkreiaaaaaaaaaaaaaaaaaaaaaaaaa' } } };
  assert.deepEqual(readWorldRecord(value).world.recipe, START);
  assert.equal(readWorldRecord({ ...value, recipe: undefined }).world.recipe, null);
  assert.equal(readWorldRecord({ ...value, recipe: { ...START, version: 'one' } }).world.recipe, null);
});
