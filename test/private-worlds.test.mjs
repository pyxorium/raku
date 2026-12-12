// Private worlds, stage 2 part A (claude/blocks-private-worlds-notes.md): the grant's space permissions, the at:space/…
// addresses, saving a world privately (its own space, then your list), and the lab switch that shows "Who can see it".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readGrant, spaceAllows, coversPrivateWorlds, coversRaku, coversWorlds, PRIVATE_WORLDS, RAKU_SCOPE, PERMISSION_LINE, SIGNIN_PROMISE, rakuSet, declaredScope } from '../src/config.js';
import { spaceRef, spaceRecordUri, readSpaceUri } from '../src/spaces.js';
import { savePrivately, worldRefRecord, readPrivateWorldUri } from '../src/private-worlds.js';
import { labSwitch } from '../src/lab.js';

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
    assert.equal(g.space.length, 3, scope.slice(0, 40));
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
const LIVE = 'repo?collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.contagion.game&collection=cafe.thunderbird.cosmicjunkyard.run&collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.sevenup.match&collection=cafe.thunderbird.tile.comment&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.way.signpost rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=* space:cafe.thunderbird.blocks.privateWorld?authority=did:plc:rqbqpaaluty5v47jwciowpik&collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost&collection=ing.dasl.masl&manage=create&manage=update&manage=delete space:cafe.thunderbird.blocks.privateWorld?authority=*&collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost&collection=ing.dasl.masl&action=read space:cafe.thunderbird.blocks.worldIndex?authority=did:plc:rqbqpaaluty5v47jwciowpik&skey=self&collection=cafe.thunderbird.blocks.sharedWorldRef&collection=cafe.thunderbird.blocks.worldRef&manage=create&manage=delete atproto blob:application/gzip blob:image/jpeg';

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

test('the declared scope is unchanged (the space permissions travel inside the set): deploy.yml stays as it is', () => {
  assert.equal(declaredScope(), 'atproto include:cafe.thunderbird.authRaku blob:application/gzip blob:image/jpeg');
});

test('the new wording (stage 1): public or private, and worlds friends share with you', () => {
  assert.match(SIGNIN_PROMISE, /block worlds \(public or private\), open private worlds friends share with you, /);
  assert.match(PERMISSION_LINE, /block worlds \(public or private\), opening private worlds friends share with you, /);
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

test('the lab switch (#lab-private=on): remembered, taken out of the address (a #t=… kept), off again with =off', () => {
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const said = [];
  const out = { log: (m) => said.push(m) };
  let replaced = null;
  const hist = { replaceState: (_s, _t, u) => { replaced = u; } };
  const loc = (hash) => ({ hash, pathname: '/', search: '', origin: 'https://raku.lexicographer.space' });
  assert.equal(labSwitch({ settings: PRIVATE_WORLDS.lab, loc: loc(''), hist, storage, out }), false);
  assert.equal(said.length, 0, 'nothing said when it was never on');
  assert.equal(labSwitch({ settings: PRIVATE_WORLDS.lab, loc: loc('#t=at%3A%2F%2Fx&lab-private=on'), hist, storage, out }), true);
  assert.equal(replaced, '/#t=at%3A%2F%2Fx');
  assert.equal(store.get('raku.lab.private'), 'on');
  assert.equal(labSwitch({ settings: PRIVATE_WORLDS.lab, loc: loc(''), hist, storage, out }), true, 'remembered');
  assert.match(said.at(-1), /#lab-private=off/);
  assert.equal(labSwitch({ settings: PRIVATE_WORLDS.lab, loc: loc('#lab-private=off'), hist, storage, out }), false);
  assert.equal(store.has('raku.lab.private'), false);
});
