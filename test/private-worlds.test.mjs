// Private worlds, stage 2 part A (claude/blocks-private-worlds-notes.md): the grant's space permissions, the at:space/…
// addresses, saving a world privately (its own space, then your list), and the lab switch that shows "Who can see it".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readGrant, spaceAllows, coversPrivateWorlds, coversRaku, coversWorlds, PRIVATE_WORLDS, RAKU_SCOPE, PERMISSION_LINE, SIGNIN_PROMISE, rakuSet, declaredScope } from '../src/config.js';
import { spaceRef, spaceRecordUri, readSpaceUri } from '../src/spaces.js';
import { savePrivately, worldRefRecord, readPrivateWorldUri } from '../src/private-worlds.js';

const ME = 'did:plc:rqbqpaaluty5v47jwciowpik';           // pyxorium.com
const FRIEND = 'did:plc:ro563p5faldqu44apudq44k4';       // colorado.atprotocol.space
const W = PRIVATE_WORLDS.space, I = PRIVATE_WORLDS.index;
// The expanded form a PDS hands back for the grown set (stage 1's check, with @atproto/oauth-scopes 0.6.0)
const EXPANDED = [
  'repo?' + rakuSet().repo.map((c) => `collection=${c}`).join('&'),
  'rpc?' + rakuSet().rpc.map((x) => `lxm=${x}`).join('&') + '&aud=*',
  `space:${W}?collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost&collection=ing.dasl.masl&manage=create&manage=update&manage=delete`,
  `space:${W}?authority=*&action=read`,
  `space:${I}?skey=self&collection=cafe.thunderbird.blocks.sharedWorldRef&collection=cafe.thunderbird.blocks.worldRef&manage=create&manage=delete`,
].join(' ');
const BEFORE = EXPANDED.split(' ').filter((t) => !t.startsWith('space:')).join(' ');   // a sign-in from before Dec 12

test('reading a grant: space permissions, in the set by name and in the expanded form, with the PDS defaults', () => {
  for (const scope of [`atproto ${EXPANDED}`, RAKU_SCOPE]) {
    const g = readGrant(scope);
    assert.equal(g.space.length, scope === RAKU_SCOPE ? 6 : 3, scope.slice(0, 40));   // (the set by name: the tiles' three too, since E1)
    assert.ok(spaceAllows(g, { spaceType: W, manage: 'create' }));
    assert.ok(spaceAllows(g, { spaceType: W, collection: 'ing.dasl.masl', action: 'create' }), 'a tile in your own world (PW13)');
    assert.ok(spaceAllows(g, { spaceType: W, authority: '*', action: 'read' }), "a friend's world, read");
    assert.ok(!spaceAllows(g, { spaceType: W, authority: '*', action: 'create' }), "a friend's world: no writing");
    assert.ok(!spaceAllows(g, { spaceType: W, authority: '*', manage: 'update' }), "a friend's world: no managing");
    assert.ok(spaceAllows(g, { spaceType: I, skey: 'self', collection: PRIVATE_WORLDS.ref, action: 'update' }));
    assert.ok(!spaceAllows(g, { spaceType: I, skey: 'self', manage: 'update' }), 'your list: never members to change');
    assert.ok(!spaceAllows(g, { spaceType: I, skey: 'other' }), 'only the list keyed self');
    assert.ok(coversPrivateWorlds(scope) && coversRaku(scope) && coversWorlds(scope));
  }
  // the defaults: no action = every action but read_self; no collection = the type's own; no manage = none
  const d = readGrant(`space:${W}`).space[0];
  assert.deepEqual(d, { spaceType: W, authority: 'self', skey: '*', collection: ['*'], action: ['read', 'create', 'update', 'delete'], manage: [] });
  assert.ok(!coversPrivateWorlds(`space:${W} space:${I}?skey=self`), 'no manage=create: no new spaces');
});

// The grant pyxorium.com's server (Bluesky's PDS) handed back in the live check, Dec 12 2026, word for word: your own
// spaces written as authority=<your DID>, not self; the friends' entry with the collections and action=read.
const LIVE = 'repo?collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.contagion.game&collection=cafe.thunderbird.shipcaptaincrew.game&collection=cafe.thunderbird.cosmicjunkyard.run&collection=cafe.thunderbird.daisy.checkpoint&collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.sevenup.match&collection=cafe.thunderbird.tile.comment&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.vote&collection=cafe.thunderbird.way.signpost rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=* space:cafe.thunderbird.blocks.privateWorld?authority=did:plc:rqbqpaaluty5v47jwciowpik&collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost&collection=ing.dasl.masl&manage=create&manage=update&manage=delete space:cafe.thunderbird.blocks.privateWorld?authority=*&collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost&collection=ing.dasl.masl&action=read space:cafe.thunderbird.blocks.worldIndex?authority=did:plc:rqbqpaaluty5v47jwciowpik&skey=self&collection=cafe.thunderbird.blocks.sharedWorldRef&collection=cafe.thunderbird.blocks.worldRef&manage=create&manage=delete atproto blob:application/gzip blob:image/jpeg';

test("the live grant (Bluesky's PDS): your own spaces named by your DID count as yours; another account's DID doesn't", () => {
  assert.ok(coversPrivateWorlds(LIVE, ME), 'pyxorium.com, its own grant');
  assert.ok(!coversPrivateWorlds(LIVE, FRIEND), "the same grant read for another account: not that account's spaces");
  assert.ok(!coversPrivateWorlds(LIVE), 'no account given: a DID is never taken for self');
  const g = readGrant(LIVE);
  assert.ok(spaceAllows(g, { spaceType: W, authority: '*', action: 'read' }, ME), "friends' worlds, read");
  assert.ok(!spaceAllows(g, { spaceType: W, authority: '*', action: 'create' }, ME));
  assert.ok(coversRaku(LIVE) && coversWorlds(LIVE));
});

test('a sign-in from before the set grew still covers everything else, but not private worlds ("Sign in again to allow private worlds")', () => {
  assert.ok(coversRaku(BEFORE) && coversWorlds(BEFORE));
  assert.ok(!coversPrivateWorlds(BEFORE));
  assert.ok(!coversPrivateWorlds(`${BEFORE} space:${W}?authority=*&action=read`), "reading friends' worlds alone isn't saving your own");
  assert.ok(!coversPrivateWorlds(`${BEFORE} space:${W}?manage=create`), 'no list');
});

test('the declared scope: the space permissions travel inside the set; since E1 (E-10) uploads of any type beside it, as deploy.yml checks', () => {
  assert.equal(declaredScope(), 'atproto include:cafe.thunderbird.authRaku blob:*/* repo:ing.dasl.masl?action=create');   // (since the Wheel, Dec 15 2026: the tile record too)
});

test('the new wording (stage 1): public or private, and worlds friends share with you', () => {
  assert.match(SIGNIN_PROMISE, /block worlds \(public or private\) and your private tiles, open private worlds and tiles friends share with you, /);
  assert.match(PERMISSION_LINE, /block worlds \(public or private\) and your private tiles, opening private worlds and tiles friends share with you, /);
});

test('at:space/… addresses: made and read back; handles, at://, wrong part counts and bad keys refused', () => {
  const s = spaceRef({ authority: ME, spaceType: W, skey: '3n4abcdefgh2k' });
  assert.equal(s, `at:space/${ME}/${W}/3n4abcdefgh2k`);
  const r = spaceRecordUri({ authority: ME, spaceType: W, skey: '3n4abcdefgh2k', author: ME, collection: 'cafe.thunderbird.blocks.world', rkey: '3n4abcdefgh3k' });
  assert.equal(r, `${s}/${ME}/cafe.thunderbird.blocks.world/3n4abcdefgh3k`);
  assert.deepEqual(readSpaceUri(r), { authority: ME, spaceType: W, skey: '3n4abcdefgh2k', space: s, author: ME, collection: 'cafe.thunderbird.blocks.world', rkey: '3n4abcdefgh3k' });
  assert.deepEqual(readSpaceUri(s), { authority: ME, spaceType: W, skey: '3n4abcdefgh2k', space: s });
  assert.ok(readPrivateWorldUri(r));
  assert.equal(readPrivateWorldUri(r.replace(`/${ME}/cafe`, `/${FRIEND}/cafe`)), null, 'a world record is its builder’s own');
  assert.equal(readPrivateWorldUri(`${s}/${ME}/ing.dasl.masl/3n4abcdefgh3k`), null, 'a tile, not a world');
  for (const bad of [`at://${ME}/space/${W}/x`, `at:space/pyxorium.com/${W}/x`, `at:space/${ME}/${W}`, `at:space/${ME}/${W}/x/${ME}/c.d`, `at:space/${ME}/${W}/..`, '', null]) {
    assert.equal(readSpaceUri(bad), null, String(bad));
  }
});

// A stand-in for auth.call: answers as the PDS's space handlers do (createSpace → { space }, putRecord → { uri, cid };
// SpaceAlreadyExists for a space that's there).
function standIn({ failPut = null, failIndex = false } = {}) {
  const calls = [];
  const spaces = new Set();
  let n = 0;
  return {
    calls, spaces,
    async call(did, nsid, { method = 'POST', body } = {}) {
      calls.push({ did, nsid, method, body });
      const fail = (error) => { throw Object.assign(new Error(error), { status: 400, error }); };
      if (nsid === 'com.atproto.space.createSpace') {
        const space = spaceRef({ authority: did, spaceType: body.spaceType, skey: body.skey });
        if (failIndex && body.spaceType === I) fail('InternalServerError');
        if (spaces.has(space)) fail('SpaceAlreadyExists');
        spaces.add(space); return { space };
      }
      if (nsid === 'com.atproto.space.deleteSpace') { spaces.delete(body.space); return {}; }
      if (nsid === 'com.atproto.space.putRecord') {
        if (!spaces.has(body.space)) fail('SpaceNotFound');
        if (failPut && failPut(body)) fail('InvalidRequest');
        return { uri: `${body.space}/${body.repo}/${body.collection}/${body.rkey}`, cid: `bafyreicid${++n}` };
      }
      fail('MethodNotImplemented');
    },
  };
}
const keys = () => { let i = 0; return () => `3n4aaaaaaaa${'bcdefghijk'[i++]}2`; };
const world = (over = {}) => ({ $type: 'cafe.thunderbird.blocks.world', title: 'Hidden cove', world: { $type: 'blob', ref: { $link: 'bafkreiworld' }, mimeType: 'application/gzip', size: 9 },
  poster: { image: { $type: 'blob', ref: { $link: 'bafkreiposter' }, mimeType: 'image/jpeg', size: 5 }, aspectRatio: { width: 16, height: 9 }, alt: 'A view' },
  size: { x: 64, y: 64, z: 64 }, contentRights: { license: 'place.stream.metadata.contentRights#cc0_1__0' },
  tile: { uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n3zem5m6qktq', cid: 'bafyreitile' }, createdAt: '2026-12-12T20:00:00.000Z', ...over });

test('saving a new world privately: its own memberspace (no public read, no allowed apps), the world, then your list (made once, key self)', async () => {
  const auth = standIn();
  const indexKnown = new Set();
  const out = await savePrivately({ auth, did: ME, record: world(), newKey: keys(), indexKnown });
  const skey = '3n4aaaaaaaab2', rkey = '3n4aaaaaaaac2';
  assert.deepEqual([out.skey, out.rkey, out.listed], [skey, rkey, true]);
  assert.equal(out.uri, `at:space/${ME}/${W}/${skey}/${ME}/cafe.thunderbird.blocks.world/${rkey}`);
  assert.deepEqual(auth.calls.map((c) => c.nsid), ['com.atproto.space.createSpace', 'com.atproto.space.putRecord', 'com.atproto.space.createSpace', 'com.atproto.space.putRecord']);
  const [mk, put, mkIndex, ref] = auth.calls.map((c) => c.body);
  assert.deepEqual(mk, { spaceType: W, skey, policy: { $type: 'com.atproto.memberspace.policy' } }, 'PW1: nobody else, no publicRead, never allowedApps');
  assert.deepEqual([put.repo, put.collection, put.rkey, put.space], [ME, 'cafe.thunderbird.blocks.world', rkey, `at:space/${ME}/${W}/${skey}`]);
  assert.deepEqual(put.record, world(), 'the record as made, blobs and all');
  assert.deepEqual(mkIndex, { spaceType: I, skey: 'self', policy: { $type: 'com.atproto.personalspace.policy' } });
  assert.deepEqual([ref.space, ref.collection, ref.rkey], [`at:space/${ME}/${I}/self`, PRIVATE_WORLDS.ref, skey], 'keyed by the world’s space key (PW12)');
  assert.deepEqual(ref.record, { $type: PRIVATE_WORLDS.ref, world: out.uri, title: 'Hidden cove', poster: world().poster, tile: world().tile, createdAt: '2026-12-12T20:00:00.000Z' });
  // a second world: a new space, the list not made again this load
  auth.calls.length = 0;
  let k = 0; await savePrivately({ auth, did: ME, record: world({ title: 'Second' }), newKey: () => `3n4bbbbbbbb${'bc'[k++]}2`, indexKnown });
  assert.equal(auth.calls.filter((c) => c.nsid === 'com.atproto.space.createSpace' && c.body.spaceType === I).length, 0);
});

test('saving a private world again: the same space and record, no new space; the list entry updated in place (createdAt kept)', async () => {
  const auth = standIn();
  const first = await savePrivately({ auth, did: ME, record: world(), newKey: keys() });
  auth.calls.length = 0;
  const again = await savePrivately({ auth, did: ME, record: world({ title: 'Hidden cove, bigger', updatedAt: '2026-12-12T21:00:00.000Z' }), newKey: () => 'nope',
    before: { skey: first.skey, rkey: first.rkey, createdAt: '2026-12-12T20:00:00.000Z' } });
  assert.equal(again.uri, first.uri);
  // (a fresh load doesn't know the list is made: asking again is answered SpaceAlreadyExists, which counts as made)
  assert.deepEqual(auth.calls.map((c) => [c.nsid, c.body.spaceType || c.body.collection]), [
    ['com.atproto.space.putRecord', 'cafe.thunderbird.blocks.world'], ['com.atproto.space.createSpace', I], ['com.atproto.space.putRecord', PRIVATE_WORLDS.ref]]);
  const ref = auth.calls[2].body;
  assert.equal(ref.rkey, first.skey);
  assert.equal(ref.record.createdAt, '2026-12-12T20:00:00.000Z');
  assert.equal(ref.record.updatedAt, '2026-12-12T21:00:00.000Z');
});

test('a world that fails to go in leaves no empty space behind; a list that fails leaves the world saved (listed: false)', async () => {
  const auth = standIn({ failPut: (b) => b.collection === 'cafe.thunderbird.blocks.world' });
  await assert.rejects(savePrivately({ auth, did: ME, record: world(), newKey: keys() }), /InvalidRequest/);
  assert.equal(auth.calls.at(-1).nsid, 'com.atproto.space.deleteSpace');
  assert.equal(auth.spaces.size, 0);
  const warn = console.warn; console.warn = () => {};
  try {
    const auth2 = standIn({ failIndex: true });
    const out = await savePrivately({ auth: auth2, did: ME, record: world(), newKey: keys() });
    assert.equal(out.listed, false);
    assert.ok(out.uri.startsWith(`at:space/${ME}/${W}/`));
  } finally { console.warn = warn; }
});

test('the list entry: only what My worlds shows', () => {
  const r = worldRefRecord({ uri: 'at:space/x', record: { title: 'T' }, createdAt: '2026-12-12T20:00:00.000Z' });
  assert.deepEqual(r, { $type: PRIVATE_WORLDS.ref, world: 'at:space/x', title: 'T', createdAt: '2026-12-12T20:00:00.000Z' });
});

// ---------- part B: the address box, opening, the list, deleting ----------
import { parseTarget, shareLink, opensHere } from '../src/address.js';
import { loadPrivateWorld, listPrivateWorlds, deletePrivateWorld, PrivateWorldError, PRIVATE_WORDS } from '../src/private-worlds.js';
import { rawCid } from '../src/tables/pinned.js';

const LIVE_WORLD = `at:space/${ME}/${W}/3n4idql3zo2wu/${ME}/cafe.thunderbird.blocks.world/3n4idql42ncea`;

test('the address box and #t= links: a private world opens in a tab; other space addresses are refused plainly', () => {
  const t = parseTarget(LIVE_WORLD);
  assert.deepEqual(t, { ok: true, kind: 'private-world', authority: ME, spaceType: W, skey: '3n4idql3zo2wu', rkey: '3n4idql42ncea',
    space: `at:space/${ME}/${W}/3n4idql3zo2wu`, uri: LIVE_WORLD });
  assert.ok(opensHere(t), 'kept by #t= and a reload');
  assert.equal(parseTarget(shareLink(LIVE_WORLD)).uri, LIVE_WORLD, 'a Raku link carrying it');
  assert.equal(parseTarget(`  ${LIVE_WORLD}  `).kind, 'private-world');
  assert.match(parseTarget(`at:space/${ME}/${W}/3n4idql3zo2wu`).reason, /a space, not something in it/);
  // (part E1: a tile in a private world's space is a private tile, test/private-tiles.test.mjs)
  assert.equal(parseTarget(`at:space/${ME}/${W}/3n4idql3zo2wu/${ME}/ing.dasl.masl/3n4idql42ncea`).kind, 'private-tile');
  assert.match(parseTarget(LIVE_WORLD.replace(`/${ME}/cafe.thunderbird.blocks.world`, `/${FRIEND}/cafe.thunderbird.blocks.world`)).reason, /not other records/);
  assert.equal(parseTarget('at:space/nope').ok, false);
});

// A stand-in for your own space reads (getRecord, getBlob, listRecords, deleteSpace, deleteRecord).
async function reader({ value, file, poster = null, refs = [], fail = null }) {
  const calls = [];
  const fileCid = await rawCid(file);
  return {
    calls, fileCid,
    async call(did, nsid, { method, body } = {}) {
      calls.push(nsid);
      if (fail) throw Object.assign(new Error(fail), { status: 400, error: fail });
      if (nsid.startsWith('com.atproto.space.getRecord?')) return { uri: LIVE_WORLD, cid: 'bafyreiworldcid', value: value(fileCid) };
      if (nsid.startsWith('com.atproto.space.listRecords?')) return { records: refs };
      if (nsid === 'com.atproto.space.deleteSpace' || nsid === 'com.atproto.space.deleteRecord') { calls.push(JSON.stringify(body)); return {}; }
      throw new Error(`unexpected ${nsid}`);
    },
    async callBytes(did, nsid) { calls.push(nsid); if (fail) throw Object.assign(new Error(fail), { status: 400, error: fail }); return nsid.includes('cid=bafkreiposter') ? poster : file; },
  };
}
const GZ = new Uint8Array([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3, 1, 2, 3, 4]);
const worldValue = (cid) => world({ world: { $type: 'blob', ref: { $link: cid }, mimeType: 'application/gzip', size: GZ.length } });

test('opening your own private world: its record and file from its own space, checked, shaped for the tile (private, skey)', async () => {
  const auth = await reader({ value: worldValue, file: GZ });
  const titles = [];
  const got = await loadPrivateWorld({ auth, did: ME, handle: 'pyxorium.com', target: parseTarget(LIVE_WORLD), onTitle: (t) => titles.push(t) });
  assert.deepEqual(titles, ['Hidden cove']);
  assert.equal(got.tileUri, 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n3zem5m6qktq');
  const i = got.info;
  assert.deepEqual([i.uri, i.did, i.rkey, i.skey, i.private, i.handle, i.name, i.license], [LIVE_WORLD, ME, '3n4idql42ncea', '3n4idql3zo2wu', true, 'pyxorium.com', 'Hidden cove.cw', 'place.stream.metadata.contentRights#cc0_1__0']);
  assert.deepEqual([...new Uint8Array(i.bytes)], [...GZ]);
  assert.ok(auth.calls[0].includes(`space=${encodeURIComponent(`at:space/${ME}/${W}/3n4idql3zo2wu`)}`) && auth.calls[0].includes(`repo=${encodeURIComponent(ME)}`));
  assert.ok(auth.calls[1].startsWith('com.atproto.space.getBlob?'), 'the file through space.getBlob, never sync.getBlob');
});

test("opening a private world: someone else's, gone, changed or past the limits are said plainly", async () => {
  const t = parseTarget(LIVE_WORLD);
  await assert.rejects(loadPrivateWorld({ auth: await reader({ value: worldValue, file: GZ }), did: FRIEND, target: t }),
    (e) => e instanceof PrivateWorldError && e.code === 'private' && e.message === PRIVATE_WORDS.title);
  await assert.rejects(loadPrivateWorld({ auth: await reader({ value: worldValue, file: GZ, fail: 'SpaceNotFound' }), did: ME, target: t }),
    (e) => e.code === 'private' && e.message === PRIVATE_WORDS.gone);
  await assert.rejects(loadPrivateWorld({ auth: await reader({ value: () => worldValue('bafkreiclh4mbfwlhj7p3q7crzojdgsrv6esf5wlttek4dw2oyvjqea575e'), file: GZ }), did: ME, target: t }),
    (e) => e.code === 'changed');
  await assert.rejects(loadPrivateWorld({ auth: await reader({ value: (c) => worldValue(c), file: new Uint8Array([1, 2, 3]) }), did: ME, target: t }),
    (e) => e.code === 'changed', 'not a .cw');
  await assert.rejects(loadPrivateWorld({ auth: await reader({ value: (c) => ({ ...worldValue(c), size: { x: 4096, y: 256, z: 4096 } }), file: GZ }), did: ME, target: t }),
    (e) => e.code === 'too-big');
});

test('your list: your own private worlds, newest first; entries that are not yours or malformed left out; no list yet = empty', async () => {
  const ref = (skey, title, updatedAt, uri = `at:space/${ME}/${W}/${skey}/${ME}/cafe.thunderbird.blocks.world/3n4aaaaaaaa22`) =>
    ({ collection: PRIVATE_WORLDS.ref, rkey: skey, cid: 'bafyrei', value: { $type: PRIVATE_WORLDS.ref, world: uri, title, createdAt: '2026-12-12T10:00:00Z', ...(updatedAt ? { updatedAt } : {}),
      poster: { image: { $type: 'blob', ref: { $link: 'bafkreiposter' }, mimeType: 'image/jpeg', size: 5 }, aspectRatio: { width: 16, height: 9 } } } });
  const refs = [ref('3n4aaaaaaaab2', 'Older'), ref('3n4aaaaaaaac2', 'Newer', '2026-12-12T20:00:00Z'),
    ref('3n4aaaaaaaad2', 'Not mine', null, `at:space/${FRIEND}/${W}/3n4aaaaaaaad2/${FRIEND}/cafe.thunderbird.blocks.world/x`),
    ref('3n4aaaaaaaae2', 'Wrong key', null, `at:space/${ME}/${W}/3n4zzzzzzzzz2/${ME}/cafe.thunderbird.blocks.world/x`),
    { collection: PRIVATE_WORLDS.ref, rkey: 'x', value: null }];
  const got = await listPrivateWorlds({ auth: await reader({ value: worldValue, file: GZ, refs }), did: ME });
  assert.deepEqual(got.map((e) => e.title), ['Newer', 'Older']);
  assert.equal(got[0].poster, 'bafkreiposter');
  assert.equal(got[0].target.kind, 'private-world');
  assert.deepEqual(await listPrivateWorlds({ auth: await reader({ value: worldValue, file: GZ, fail: 'SpaceNotFound' }), did: ME }), []);
  await assert.rejects(listPrivateWorlds({ auth: await reader({ value: worldValue, file: GZ, fail: 'InternalServerError' }), did: ME }));
});

test('deleting a private world: its whole space, then its entry in your list', async () => {
  const auth = await reader({ value: worldValue, file: GZ });
  const entry = { skey: '3n4idql3zo2wu', target: parseTarget(LIVE_WORLD) };
  await deletePrivateWorld({ auth, did: ME, entry });
  assert.deepEqual(auth.calls, ['com.atproto.space.deleteSpace', JSON.stringify({ space: `at:space/${ME}/${W}/3n4idql3zo2wu` }),
    'com.atproto.space.deleteRecord', JSON.stringify({ space: `at:space/${ME}/${I}/self`, repo: ME, collection: PRIVATE_WORLDS.ref, rkey: '3n4idql3zo2wu' })]);
});
