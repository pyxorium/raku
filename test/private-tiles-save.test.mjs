// Private tiles, part E2 (claude/blocks-private-worlds-stage2e2-scope.md, E2-1 to E2-13): saving a tile opened from a
// file into a private tile space of your own, the list (privateRef), deleting, "Shared with me" for tiles (sharedRef),
// the E1-F2 check, savedFrom, the Share box's tile words, and the wiring in app.js, shelf-pages.js and account-menu.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTarget } from '../src/address.js';
import { PRIVATE_TILES, RAKU_SCOPE, coversTileSharing, coversPrivateTiles } from '../src/config.js';
import { savePrivateTile, fileUploads, publicOverlap, cleanSavedFrom, savedFromOf, privateRefRecord, listPrivateTiles, deletePrivateTile,
  privateTileIconUrl, rememberSharedTile, listSharedTiles, forgetSharedTile, peekSharedTile, sharedTileRefRecord, privateTileTarget,
  manifestCid, readPrivateTile, spaceTileLoader, PrivateTileError, SAVE_TILE_WORDS } from '../src/private-tiles.js';
import { TILE_SHARE_WORDS } from '../src/private-tile-pages.js';
import { WORLD_SHARE_WORDS } from '../src/share-box.js';
import { rawCid } from '../src/tile-save.js';

const ME = 'did:plc:rqbqpaaluty5v47jwciowpik';
const FRIEND = 'did:plc:ro563p5faldqu44apudq44k4';
const TB = 'did:plc:6vxjigxrqizmbo56gojxico3';
const T = PRIVATE_TILES.space;
const te = new TextEncoder();
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

// a tile as a .tile file holds it (readTileFile's answer): src { $link } only, files by path, savedFrom in the manifest
async function aFile({ savedFrom = true, icon = true } = {}) {
  const page = te.encode('<!doctype html><title>Pine</title><p>a pine</p>');
  const js = te.encode('console.log("pine")');
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 9, 9, 9]);
  const files = new Map([['/', page], ['/index.html', page], ['/app.js', js]]);
  const res = async (bytes, type) => ({ src: { $link: await rawCid(bytes) }, 'content-type': type });
  const manifest = {
    name: 'Ponderosa Pine', description: 'A pine on Genesee Mountain',
    resources: { '/': await res(page, 'text/html; charset=utf-8'), '/index.html': await res(page, 'text/html'), '/app.js': await res(js, 'text/javascript') },
    sizing: { width: 640, height: 480 },
  };
  if (icon) { files.set('/icon.png', png); manifest.resources['/icon.png'] = await res(png, 'image/png'); manifest.icons = [{ src: '/icon.png', sizes: '64x64' }]; }
  if (savedFrom) manifest.savedFrom = { uri: `at://${TB}/ing.dasl.masl/3n3vbeimuc2ai`, did: TB, record: { $link: 'bafyreie53mdiemdgacmbkpcwzya7norqrezkivmedaa5lfynh4my6curgy' }, savedAt: '2026-12-13T10:00:00.000Z', savedBy: 'Raku', junk: { deep: 'x'.repeat(5000) } };
  return { manifest, files, savedFrom: savedFrom ? { uri: manifest.savedFrom.uri, proof: false } : null, page, js, png };
}

// a stand-in PDS: spaces and records per account, uploads per account
function server() {
  const spaces = new Map();     // space → { type, policy, records: Map(`${repo} ${collection} ${rkey}` → value), members: Map(did → {read}) }
  const blobs = new Map();      // `${did} ${cid}` → bytes
  const log = [];
  function account(did, { scope = `${RAKU_SCOPE} blob:*/*`, fail = {} } = {}) {
    return {
      log,
      coversAnyUploads: () => /blob:\*\/\*/.test(scope),
      coversPrivateTiles: () => coversPrivateTiles(scope, did),
      async uploadBlob(d, bytes, type) {
        log.push(`upload ${type}`);
        if (fail.upload) throw new Error(fail.upload);
        const cid = await rawCid(bytes);
        blobs.set(`${d} ${cid}`, bytes);
        return { $type: 'blob', ref: { $link: cid }, mimeType: type === 'text/javascript' ? 'application/javascript' : type, size: bytes.length };
      },
      async call(d, nsid, { body } = {}) {
        const [name, qs] = nsid.split('?');
        const q = Object.fromEntries(new URLSearchParams(qs || ''));
        log.push(name.replace('com.atproto.', ''));
        const sp = (s) => { const x = spaces.get(s); if (!x) throw Object.assign(new Error('SpaceNotFound'), { error: 'SpaceNotFound', status: 400 }); return x; };
        switch (name) {
          case 'com.atproto.space.createSpace': {
            const s = `at:space/${d}/${body.spaceType}/${body.skey}`;
            if (spaces.has(s)) throw Object.assign(new Error('SpaceAlreadyExists'), { error: 'SpaceAlreadyExists' });
            spaces.set(s, { type: body.spaceType, policy: body.policy, records: new Map(), members: new Map() });
            return { space: s };
          }
          case 'com.atproto.space.deleteSpace': sp(body.space); spaces.delete(body.space); return {};
          case 'com.atproto.space.putRecord': {
            if (fail.put && body.collection === fail.put) throw new Error('put refused');
            assert.equal(body.repo, d, 'only your own repo');
            sp(body.space).records.set(`${d} ${body.collection} ${body.rkey}`, structuredClone(body.record));
            return { uri: `${body.space}/${d}/${body.collection}/${body.rkey}`, cid: 'bafyreiput' };
          }
          case 'com.atproto.space.deleteRecord': sp(body.space).records.delete(`${d} ${body.collection} ${body.rkey}`); return {};
          case 'com.atproto.space.getRecord': {
            const v = sp(q.space).records.get(`${q.repo} ${q.collection} ${q.rkey}`);
            if (!v) throw Object.assign(new Error('RecordNotFound'), { error: 'RecordNotFound' });
            return { uri: `${q.space}/${q.repo}/${q.collection}/${q.rkey}`, cid: 'bafyreiget', value: structuredClone(v) };
          }
          case 'com.atproto.space.listRecords': {
            const x = sp(q.space);
            const records = [...x.records].filter(([k]) => k.startsWith(`${q.repo} ${q.collection} `)).map(([k, value]) => ({ rkey: k.split(' ')[2], value: structuredClone(value) }));
            return { records };
          }
          case 'com.atproto.memberspace.putMembers': for (const m of body.members) sp(body.space).members.set(m.did, m); return {};
          default: throw new Error(`unexpected ${name}`);
        }
      },
      async callBytes(d, nsid) {
        const q = Object.fromEntries(new URLSearchParams(nsid.split('?')[1]));
        log.push('space.getBlob');
        spaces.get(q.space) || (() => { throw Object.assign(new Error('SpaceNotFound'), { error: 'SpaceNotFound' }); })();
        return blobs.get(`${q.repo} ${q.cid}`) || null;
      },
    };
  }
  // a friend's reader as space-friend.js gives it: the maker's repo, only if added
  const friendOf = (did, target) => ({
    async authorize() { const x = spaces.get(target.space); if (!x || !x.members.get(did)?.read) throw Object.assign(new Error('SpaceNotFound'), { error: 'SpaceNotFound' }); },
    async getRecord({ collection, rkey }) {
      const v = spaces.get(target.space).records.get(`${target.authority} ${collection} ${rkey}`);
      if (!v) throw Object.assign(new Error('RecordNotFound'), { error: 'RecordNotFound' });
      return { cid: 'bafyreiget', value: structuredClone(v) };
    },
    async getBlob({ cid }) { return blobs.get(`${target.authority} ${cid}`) || null; },
    forget() {},
  });
  return { spaces, blobs, log, account, friendOf };
}
let n = 0;
const newKey = () => `3n4e2tile${String(++n).padStart(4, '0')}`;
const NOW = () => '2026-12-13T12:00:00.000Z';

test('saving a tile file privately (E2-5, E2-8, E2-9): every file uploaded once as it is, a new memberspace, the record with the server refs, the list entry', async () => {
  const s = server();
  const auth = s.account(ME);
  const f = await aFile();
  const steps = [];
  const out = await savePrivateTile({ auth, did: ME, file: f, newKey, now: NOW, onProgress: (a, b) => steps.push(`${a}/${b}`) });
  // three distinct files (/ and /index.html are the same bytes): uploaded once each, with the file's own type
  assert.deepEqual(s.log.filter((x) => x.startsWith('upload')), ['upload text/html', 'upload text/javascript', 'upload image/png']);
  assert.deepEqual(steps, ['0/3', '1/3', '2/3', '3/3']);
  // the uploads come before any space is made (nothing left behind if one fails)
  assert.ok(s.log.indexOf('upload image/png') < s.log.indexOf('space.createSpace'));
  const t = parseTarget(out.uri);
  assert.equal(t.kind, 'private-tile');
  assert.equal(t.spaceType, T);
  assert.equal(t.authority, ME);
  const sp = s.spaces.get(out.space);
  assert.equal(sp.type, T);
  assert.deepEqual(sp.policy, { $type: 'com.atproto.memberspace.policy' }, 'memberspace; never allowedApps, no publicRead');
  const rec = sp.records.get(`${ME} ing.dasl.masl ${out.rkey}`);
  assert.equal(rec.$type, 'ing.dasl.masl');
  assert.equal(rec.tile.name, 'Ponderosa Pine');
  assert.equal(rec.tile.savedFrom, undefined, 'the file\'s savedFrom isn\'t left in the tile itself');
  assert.equal(rec.tile.resources['/app.js'].src.mimeType, 'application/javascript', 'the server\'s reference, as it gave it');
  assert.equal(rec.tile.resources['/app.js'].src.ref.$link, f.manifest.resources['/app.js'].src.$link);
  assert.equal(rec.tile.resources['/app.js']['content-type'], 'text/javascript', 'the file\'s own headers kept');
  assert.equal(rec.cid, await manifestCid(rec.tile), 'the manifest address recomputed (E2-8)');
  assert.equal(rec.createdAt, NOW());
  // savedFrom beside the tile, only its known fields (E2-3)
  assert.deepEqual(rec.savedFrom, { uri: `at://${TB}/ing.dasl.masl/3n3vbeimuc2ai`, did: TB, record: { $link: 'bafyreie53mdiemdgacmbkpcwzya7norqrezkivmedaa5lfynh4my6curgy' }, savedAt: '2026-12-13T10:00:00.000Z', savedBy: 'Raku' });
  // the list (E2-9): a personalspace, the entry keyed by the tile's space key, its icon the same blob
  const index = s.spaces.get(`at:space/${ME}/${PRIVATE_TILES.index}/self`);
  assert.deepEqual(index.policy, { $type: 'com.atproto.personalspace.policy' });
  const ref = index.records.get(`${ME} ${PRIVATE_TILES.ref} ${out.skey}`);
  assert.equal(ref.tile, out.uri);
  assert.equal(ref.name, 'Ponderosa Pine');
  assert.equal(ref.description, 'A pine on Genesee Mountain');
  assert.deepEqual(ref.icon, rec.tile.resources['/icon.png'].src);
  assert.equal(ref.createdAt, NOW());
  assert.equal(out.listed, true);
  // the builder opens it from the space, every file checked through the loader
  const got = await readPrivateTile({ auth, did: ME, target: t });
  assert.equal(got.d.name, 'Ponderosa Pine');
  assert.deepEqual(savedFromOf(got.value).did, TB);
  const loader = spaceTileLoader({ getBlob: got.getBlob, manifest: got.d.manifest });
  const r = await loader.resolvePath('/');
  assert.equal(r.ok, true);
  assert.deepEqual(new Uint8Array(r.body), f.page);
  // nothing written anywhere public: only space calls and uploads
  assert.ok(s.log.every((x) => x.startsWith('upload') || x.startsWith('space.')), s.log.join(','));
});

test('saving the same file twice makes a second private tile (E2-12); no savedFrom, no icon: neither is written', async () => {
  const s = server();
  const auth = s.account(ME);
  const f = await aFile({ savedFrom: false, icon: false });
  const a = await savePrivateTile({ auth, did: ME, file: f, newKey, now: NOW });
  const b = await savePrivateTile({ auth, did: ME, file: f, newKey, now: NOW });
  assert.notEqual(a.uri, b.uri);
  assert.equal(s.spaces.get(a.space).records.get(`${ME} ing.dasl.masl ${a.rkey}`).savedFrom, undefined);
  const list = await listPrivateTiles({ auth, did: ME });
  assert.equal(list.length, 2);
  assert.equal(list[0].icon, null);
});

test('saving refuses before anything is written: no permission, a file that doesn\'t match, an upload stored differently; a record refused takes the space away again', async () => {
  const f = await aFile();
  let s = server();
  const older = s.account(ME, { scope: `${RAKU_SCOPE} blob:application/gzip blob:image/jpeg` });
  await assert.rejects(savePrivateTile({ auth: older, did: ME, file: f, newKey }), (e) => e instanceof PrivateTileError && e.code === 'uploads' && e.message === SAVE_TILE_WORDS.notAllowed);
  assert.equal(s.log.length, 0, 'nothing asked of the server');
  // a file whose bytes don't match its address (the reader checks too; checked again here)
  s = server();
  const bad = { ...f, files: new Map(f.files) };
  bad.files.set('/app.js', te.encode('changed'));
  await assert.rejects(savePrivateTile({ auth: s.account(ME), did: ME, file: bad, newKey }), (e) => e.code === 'changed');
  assert.equal(s.log.length, 0);
  // the server gives back another address
  s = server();
  const odd = s.account(ME);
  odd.uploadBlob = async () => ({ $type: 'blob', ref: { $link: 'bafkreiwrongwrongwrongwrongwrongwrongwrongwrongwrongwrongwr' }, mimeType: 'text/html', size: 1 });
  await assert.rejects(savePrivateTile({ auth: odd, did: ME, file: f, newKey }), (e) => e.code === 'changed');
  assert.equal(s.spaces.size, 0);
  // the record refused: the empty space is deleted again
  s = server();
  await assert.rejects(savePrivateTile({ auth: s.account(ME, { fail: { put: 'ing.dasl.masl' } }), did: ME, file: f, newKey }));
  assert.equal(s.spaces.size, 0);
  assert.ok(s.log.includes('space.deleteSpace'));
  // only the list entry refused: saved, said
  s = server();
  const out = await savePrivateTile({ auth: s.account(ME, { fail: { put: PRIVATE_TILES.ref } }), did: ME, file: f, newKey });
  assert.equal(out.listed, false);
});

test('the E1-F2 check (E2-4): files already in your public tiles are counted and named; a check that can\'t finish says the general line', async () => {
  const f = await aFile();
  const ups = await fileUploads(f);
  assert.equal(ups.length, 3);
  const cids = ups.map((u) => u.cid);
  const pub = (name, ...cs) => ({ rkey: name, value: { tile: { name, resources: Object.fromEntries([['/', cs[0]], ...cs.map((c, i) => [`/f${i}`, c])].map(([k, c]) => [k, { src: { ref: { $link: c } } }])) } } });
  const none = await publicOverlap({ cids, listPublic: async () => ({ records: [pub('Other', 'bafkreiother')], cursor: null }) });
  assert.deepEqual(none, { count: 0, names: [], more: false });
  const some = await publicOverlap({ cids, listPublic: async (c) => (c ? { records: [pub('Two Tiles Talking', cids[0])], cursor: null } : { records: [pub('Pine card', cids[1]), pub('Elsewhere', cids[1]), pub('Third', cids[1])], cursor: 'next' }) });
  assert.equal(some.count, 2);
  assert.deepEqual(some.names, ['Pine card', 'Elsewhere']);
  assert.equal(some.more, true);
  assert.equal(SAVE_TILE_WORDS.overlap(2, 3, ['Two Tiles Talking'], false), '2 of 3 files are already public in your tile “Two Tiles Talking”, so they stay public. The tile’s record and its other files stay private.');
  assert.equal(SAVE_TILE_WORDS.overlap(1, 5, ['A', 'B'], true), '1 of 5 files is already public in your tiles “A”, “B” and others, so it stays public. The tile’s record and its other files stay private.');
  assert.equal(await publicOverlap({ cids, listPublic: async () => { throw new Error('down'); } }), null);
  assert.equal(await publicOverlap({ cids, listPublic: async () => ({ records: [], cursor: 'more' }), pages: 1 }), null, 'unfinished and nothing found: unknown');
  assert.equal(SAVE_TILE_WORDS.overlapUnknown, 'Files you’ve already published in a public tile stay public.');
});

test('savedFrom (E2-3): only its known fields, each checked; the line says "not verified"', () => {
  assert.equal(cleanSavedFrom(null), null);
  assert.equal(cleanSavedFrom({ uri: 'https://example.com/x' }), null);
  assert.equal(cleanSavedFrom({ uri: 'at:space/did:plc:x/a.b.c/k/did:plc:x/ing.dasl.masl/r' }), null, 'never a private address');
  assert.deepEqual(cleanSavedFrom({ uri: `at://${TB}/ing.dasl.masl/3n3vbeimuc2ai`, did: 'did:plc:someoneelse', record: { $link: 'nope' }, savedAt: 'soon', savedBy: 'x'.repeat(100), extra: 1 }),
    { uri: `at://${TB}/ing.dasl.masl/3n3vbeimuc2ai`, did: TB }, 'the did from the address, not as the file says');
  assert.equal(SAVE_TILE_WORDS.from('@thunderbird.cafe'), 'From a file of @thunderbird.cafe’s tile (not verified)');
});

test('the list (E2-6, E2-9): newest first, only your own tiles from their own space; the icon checked; Delete takes the space, then the entry (E2-11)', async () => {
  const s = server();
  const auth = s.account(ME);
  const f = await aFile();
  const a = await savePrivateTile({ auth, did: ME, file: f, newKey, now: () => '2026-12-13T10:00:00.000Z' });
  const b = await savePrivateTile({ auth, did: ME, file: f, newKey, now: () => '2026-12-13T11:00:00.000Z' });
  // a stray entry pointing at someone else's tile, and one whose key doesn't match: left out
  const index = s.spaces.get(`at:space/${ME}/${PRIVATE_TILES.index}/self`);
  index.records.set(`${ME} ${PRIVATE_TILES.ref} 3n4stray00001`, privateRefRecord({ uri: `at:space/${FRIEND}/${T}/3n4stray00001/${FRIEND}/ing.dasl.masl/3n4x`, name: 'Not mine', createdAt: NOW() }));
  index.records.set(`${ME} ${PRIVATE_TILES.ref} 3n4other0001`, privateRefRecord({ uri: a.uri, name: 'Wrong key', createdAt: NOW() }));
  const list = await listPrivateTiles({ auth, did: ME });
  assert.deepEqual(list.map((e) => e.skey), [b.skey, a.skey]);
  assert.equal(list[0].target.kind, 'private-tile');
  const url = await privateTileIconUrl({ auth, did: ME, entry: list[0], makeUrl: (blob) => `blob:${blob.type}` });
  assert.equal(url, 'blob:image/png');
  // no list yet: empty
  assert.deepEqual(await listPrivateTiles({ auth: server().account(ME), did: ME }), []);
  // Delete
  s.log.length = 0;
  await deletePrivateTile({ auth, did: ME, entry: list[0] });
  assert.deepEqual(s.log, ['space.deleteSpace', 'space.deleteRecord']);
  assert.ok(!s.spaces.has(b.space));
  assert.deepEqual((await listPrivateTiles({ auth, did: ME })).map((e) => e.skey), [a.skey]);
  // a space already gone: the entry still goes
  s.spaces.delete(a.space);
  await deletePrivateTile({ auth, did: ME, entry: list[1] });
  assert.deepEqual(await listPrivateTiles({ auth, did: ME }), []);
});

test('Shared with me for tiles (E2-7): only from a tile\'s own space; found again, not written twice; never your own; Remove from my list; the peek', async () => {
  const s = server();
  const me = s.account(ME);
  const f = await aFile();
  const out = await savePrivateTile({ auth: me, did: ME, file: f, newKey, now: NOW });
  const target = parseTarget(out.uri);
  s.spaces.get(out.space).members.set(FRIEND, { did: FRIEND, read: true, write: false });
  const friend = s.account(FRIEND);
  assert.equal(await rememberSharedTile({ auth: friend, did: FRIEND, target, name: 'Ponderosa Pine', newKey, now: () => '2026-12-13T12:00:00.000Z' }), 'added');
  assert.equal(await rememberSharedTile({ auth: friend, did: FRIEND, target, name: 'Pine, renamed', newKey, now: () => '2026-12-13T13:00:00.000Z' }), 'updated');
  const list = await listSharedTiles({ auth: friend, did: FRIEND });
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Pine, renamed');
  assert.equal(list[0].firstOpenedAt, '2026-12-13T12:00:00.000Z');
  assert.equal(list[0].lastOpenedAt, '2026-12-13T13:00:00.000Z');
  assert.equal(list[0].sharedBy, ME);
  // the maker's own open, a tile in a world's space (the lab's test tile), a sign-in without the tiles' list: skipped
  assert.equal(await rememberSharedTile({ auth: me, did: ME, target, name: 'x', newKey }), 'skipped');
  const inWorld = parseTarget(`at:space/${ME}/cafe.thunderbird.blocks.privateWorld/3n4idql3zo2wu/${ME}/ing.dasl.masl/3n4jw2lyszsa3`);
  assert.equal(await rememberSharedTile({ auth: friend, did: FRIEND, target: inWorld, name: 'x', newKey }), 'skipped');
  assert.equal(await rememberSharedTile({ auth: s.account(FRIEND, { scope: 'atproto' }), did: FRIEND, target, name: 'x', newKey }), 'skipped');
  // the entry is valid by the lexicon's shape
  assert.deepEqual(sharedTileRefRecord({ uri: out.uri, sharedBy: ME, name: '', firstOpenedAt: NOW() }), { $type: PRIVATE_TILES.shared, tile: out.uri, sharedBy: ME, firstOpenedAt: NOW() });
  // the peek: name and icon with the credential; not added: null ("No longer opens")
  const peek = await peekSharedTile({ friend: s.friendOf(FRIEND, target), entry: list[0], makeUrl: (b) => `blob:${b.type}` });
  assert.deepEqual(peek, { name: 'Ponderosa Pine', icon: 'blob:image/png' });
  s.spaces.get(out.space).members.delete(FRIEND);
  assert.equal(await peekSharedTile({ friend: s.friendOf(FRIEND, target), entry: list[0] }), null);
  await forgetSharedTile({ auth: friend, did: FRIEND, rkey: list[0].rkey });
  assert.deepEqual(await listSharedTiles({ auth: friend, did: FRIEND }), []);
  assert.equal(privateTileTarget(inWorld.uri), null, 'only a tile\'s own space counts');
});

test('the Share box\'s tile words (E2-10) and the permission to change who can open a tile', () => {
  assert.equal(TILE_SHARE_WORDS.people, 'People you add can open it and play, with their own Raku sign-in, in Raku only.');
  assert.match(TILE_SHARE_WORDS.link, /only for people you added; anyone else sees “This tile is private”/);
  assert.match(WORLD_SHARE_WORDS.people, /They can’t save over it\./, 'the worlds\' words as before');
  for (const k of Object.keys(WORLD_SHARE_WORDS)) assert.ok(k in TILE_SHARE_WORDS, k);
  assert.ok(coversTileSharing(RAKU_SCOPE, ME));
  const BEFORE_E1 = `space:cafe.thunderbird.blocks.privateWorld?authority=${ME}&manage=create&manage=update&manage=delete atproto`;
  assert.ok(!coversTileSharing(BEFORE_E1, ME));
  assert.equal(SAVE_TILE_WORDS.delete('Pine'), 'Delete “Pine” from your account? This can’t be undone.');
});

// ---- the wiring ----
const APP = read('../src/app.js');
const fn = (src, name) => { const i = src.indexOf(`function ${name}(`); assert.ok(i > 0, name); const j = src.indexOf('\n  }\n', i); return src.slice(i, j); };

test('app.js: Save privately… at the end of a file tab\'s bar (E2-1); files only (E2-2); the box, the sign-in from the click, then the tab at its private address (E2-5)', () => {
  const file = fn(APP, 'openFileTile');
  assert.match(file, /class: 'file-save-private', onclick: \(\) => askSavePrivately\(p, tab, f, hint\) \}, SAVE_TILE_WORDS\.button/);
  assert.equal(APP.match(/askSavePrivately\(/g).length, 2, 'offered only from the file tab (E2-2)');
  const ask = fn(APP, 'askSavePrivately');
  assert.match(ask, /cleanSavedFrom\(f\.manifest && f\.manifest\.savedFrom\)/);
  assert.match(ask, /publicOverlap\(\{ cids: ups\.map\(\(u\) => u\.cid\), listPublic: \(c\) => resolver\.listTiles\(cur\.did, c\) \}\)/);
  assert.ok(ask.indexOf('auth.openWindow()') < ask.indexOf('auth.signIn('), 'the small window first, from the click (E1-F1)');
  assert.match(ask, /WORLD_SCOPE, \{ signal: waiting\.signal \}\)/);
  assert.match(ask, /auth\.coversAnyUploads\(did\) && auth\.coversPrivateTiles\(did\)/);
  assert.match(ask, /savePrivateTile\(\{ auth, did, file: f, newKey: newWorldKey/);
  assert.match(ask, /tabs\.go\(tab\.id, out\.uri\);/);
  assert.match(ask, /SAVE_TILE_WORDS\.saved : SAVE_TILE_WORDS\.notListed/);
  assert.equal(SAVE_TILE_WORDS.saved, 'Saved privately. It’s in My tiles, under Private. Share it from there.');
  assert.match(SAVE_TILE_WORDS.line, /only in Raku\. Private, not secret/);
  assert.match(fn(APP, 'clearPane'), /p\.saveBox = null;/);
});

test('app.js: a private tile\'s note says where its file came from; a friend\'s open of a tile from its own space goes into Shared with me', () => {
  const open = fn(APP, 'openPrivateTile');
  assert.match(open, /savedFromOf\(loaded\.value\)/);
  assert.match(open, /if \(!loaded\.own\) \{\n\s+rememberSharedTile\(\{ auth, did: reader\.did, target, name: d\.name/);
  assert.ok(open.indexOf('startTile(p, tab, target.uri') < open.indexOf('rememberSharedTile'), 'never holds the tile back');
  assert.match(fn(APP, 'startTile'), /spaceTile\.from \? h\('span', \{ class: 'private-tile-from' \}, ` · \$\{SAVE_TILE_WORDS\.from\(spaceTile\.from\)\}`\)/);
});

test('your tiles page and the account menu (E2-6): the sections only on your own page; My tiles beside My worlds', () => {
  const shelf = read('../src/shelf-pages.js');
  assert.match(shelf, /const mine = !!\(ctx\.auth && ctx\.auth\.current\(\)\?\.did === did\);/);
  assert.match(shelf, /p\.title = mine \? 'My tiles' : `\$\{who\}'s tiles`;/);
  assert.match(shelf, /head, privateBox, sharedBox, mine \? h\('h2', \{ class: 'world-section tile-public-head' \}, 'Public'\) : null, grid/);
  assert.match(shelf, /if \(mine\) \{[\s\S]*drawPrivateTiles\(ctx, \{ did, privateBox, sharedBox, urls \}\)/);
  const menu = read('../src/account-menu.js');
  assert.ok(menu.indexOf("'My worlds'") < menu.indexOf("'My tiles'"));
  assert.match(APP, /onTiles: \(a\) => goTiles\(a\)/);
  assert.match(fn(APP, 'goTiles'), /accountPageUri\(/);
  const pages = read('../src/private-tile-pages.js');
  assert.match(pages, /canShare: !!auth\.coversTileSharing && auth\.coversTileSharing\(did\), words: TILE_SHARE_WORDS/);
  assert.match(pages, /btn\('Open', \(\) => tabs\.go\(tab\.id, e\.uri\), 'primary'\),\n\s+btn\('Share'/);
  assert.match(pages, /SAVE_TILE_WORDS\.delete\(e\.name\)/);
  assert.match(pages, /peekSharedTile\(\{ friend, entry: e \}\)/);
  assert.doesNotMatch(pages, /import\(.*space-friend/, 'lex-space still only through private-worlds.js friendCalls');
  const wp = read('../src/world-pages.js');
  assert.match(wp, /createShareBox\(\{ auth, resolver, did, say, alive \}/, 'My worlds shares the same box');
});
