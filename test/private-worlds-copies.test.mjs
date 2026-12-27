// Private worlds, stage 2 part D1 (claude/blocks-private-worlds-notes.md): copies, Edit (title and licence) for private
// worlds. Make public copy (a new ordinary world, its file and picture uploaded again, never naming the private world),
// a friend's copy (always private), "Who can see it" on copies, Edit written back into the world's own space.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PRIVATE_WORLDS } from '../src/config.js';
import { spaceRef } from '../src/spaces.js';
import { basedOnPrivate, readOwnPrivateWorld, editPrivateWorld, makePublicCopy, PrivateWorldError } from '../src/private-worlds.js';
import { parseTarget } from '../src/address.js';
import { rawCid } from '../src/tables/pinned.js';

const ME = 'did:plc:rqbqpaaluty5v47jwciowpik';           // pyxorium.com
const FRIEND = 'did:plc:ro563p5faldqu44apudq44k4';       // colorado.atprotocol.space
const W = PRIVATE_WORLDS.space, I = PRIVATE_WORLDS.index;
const SKEY = '3n4idql3zo2wu', RKEY = '3n4idql42ncea';
const LIVE_WORLD = `at:space/${ME}/${W}/${SKEY}/${ME}/cafe.thunderbird.blocks.world/${RKEY}`;
const BY = 'place.stream.metadata.contentRights#cc-by_4__0';
const SA = 'place.stream.metadata.contentRights#cc-by-sa_4__0';
const GZ = new Uint8Array([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3, 1, 2, 3, 4]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const blob = (cid, mimeType, size) => ({ $type: 'blob', ref: { $link: cid }, mimeType, size });

async function setup({ value = {}, fileBytes = GZ, fail = null } = {}) {
  const fileCid = await rawCid(GZ), posterCid = await rawCid(JPG);
  const rec = { $type: 'cafe.thunderbird.blocks.world', title: 'Private test 1', world: blob(fileCid, 'application/gzip', GZ.length),
    poster: { image: blob(posterCid, 'image/jpeg', JPG.length), aspectRatio: { width: 16, height: 9 }, alt: 'A view in the block world “Private test 1”.' },
    size: { x: 320, y: 96, z: 320 }, contentRights: { license: BY },
    tile: { uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n3zem5m6qktq', cid: 'bafyreitile' },
    gateways: [{ id: 'gate-1', box: { min: [1, 2, 3], max: [1, 4, 5] }, axis: 'x' }], lastGateway: 1,
    createdAt: '2026-12-12T08:00:00.000Z', updatedAt: '2026-12-12T09:00:00.000Z', ...value };
  const calls = [];
  const uploads = [];
  const puts = [];
  const auth = {
    calls, uploads, puts,
    async call(did, nsid, { body } = {}) {
      calls.push({ did, nsid, body });
      if (fail === nsid.split('?')[0]) throw Object.assign(new Error('nope'), { status: 400, error: 'InvalidRequest' });
      if (nsid.startsWith('com.atproto.space.getRecord?')) return { uri: LIVE_WORLD, cid: 'bafyreiworldcid', value: rec };
      if (nsid === 'com.atproto.space.createSpace') { const e = new Error('x'); e.error = 'SpaceAlreadyExists'; throw e; }
      if (nsid === 'com.atproto.space.putRecord') return { uri: `${body.space}/${body.repo}/${body.collection}/${body.rkey}`, cid: 'bafyreinew' };
      throw new Error(`unexpected ${nsid}`);
    },
    async callBytes(did, nsid) { calls.push({ did, nsid }); return nsid.includes(`cid=${posterCid}`) ? JPG : fileBytes; },
    async uploadBlob(did, bytes, type) { uploads.push({ did, type, n: bytes.length }); return blob(await rawCid(bytes), type, bytes.length); },
    async putRecord(did, x) { puts.push({ did, ...x }); return { uri: `at://${did}/${x.collection}/${x.rkey}`, cid: 'bafyreipublic' }; },
  };
  const t = parseTarget(LIVE_WORLD);
  const entry = { skey: SKEY, uri: LIVE_WORLD, title: 'Private test 1', createdAt: '2026-12-12T08:00:00.000Z', target: t };
  return { auth, entry, rec, fileCid, posterCid };
}

test('basedOnPrivate: an at:space/… address is a private world’s; at:// and nothing are not', () => {
  assert.equal(basedOnPrivate({ uri: LIVE_WORLD, cid: 'bafy' }), true);
  assert.equal(basedOnPrivate({ uri: `at://${ME}/cafe.thunderbird.blocks.world/x`, cid: 'bafy' }), false);
  assert.equal(basedOnPrivate(null), false);
});

test('Make public copy: a new ordinary world record, its file and picture read from the space (checked) and uploaded again; the private world untouched', async () => {
  const { auth, entry, rec, fileCid, posterCid } = await setup();
  const out = await makePublicCopy({ auth, did: ME, entry, license: BY, newKey: () => '3n4public0001', now: () => '2026-12-12T22:00:00.000Z' });
  assert.equal(out.uri, `at://${ME}/cafe.thunderbird.blocks.world/3n4public0001`, 'a new address');
  assert.deepEqual(auth.uploads, [{ did: ME, type: 'application/gzip', n: GZ.length }, { did: ME, type: 'image/jpeg', n: JPG.length }]);
  const blobReads = auth.calls.filter((c) => c.nsid.startsWith('com.atproto.space.getBlob?'));
  assert.equal(blobReads.length, 2, 'from the private world’s own space');
  assert.ok(blobReads.every((c) => c.nsid.includes(`space=${encodeURIComponent(`at:space/${ME}/${W}/${SKEY}`)}`)));
  assert.ok(!auth.calls.some((c) => c.nsid === 'com.atproto.space.putRecord' || c.nsid === 'com.atproto.space.deleteSpace'), 'nothing written into the space');
  const [put] = auth.puts;
  assert.deepEqual([put.did, put.collection, put.rkey], [ME, 'cafe.thunderbird.blocks.world', '3n4public0001']);
  const r = put.record;
  assert.equal(r.$type, 'cafe.thunderbird.blocks.world');
  assert.equal(r.world.ref.$link, fileCid); assert.equal(r.poster.image.ref.$link, posterCid);
  assert.deepEqual([r.title, r.contentRights.license, r.createdAt, r.updatedAt], ['Private test 1', BY, '2026-12-12T22:00:00.000Z', undefined]);
  assert.deepEqual(r.size, rec.size); assert.deepEqual(r.tile, rec.tile); assert.deepEqual(r.gateways, rec.gateways);
  assert.equal(r.basedOn, undefined, 'the copy doesn’t name its private world');
  assert.ok(!JSON.stringify(r).includes('at:space/'), 'no at:space/… address anywhere in a public record');
});

test('Make public copy: the licence chosen on the confirm step; a basedOn naming a public world is kept (its credit)', async () => {
  const pub = { uri: 'at://did:plc:ro563p5faldqu44apudq44k4/cafe.thunderbird.blocks.world/3n4soria', cid: 'bafyreisoria' };
  const { auth, entry } = await setup({ value: { basedOn: pub } });
  await makePublicCopy({ auth, did: ME, entry, license: SA, newKey: () => 'k' });
  assert.deepEqual(auth.puts[0].record.basedOn, pub);
  assert.equal(auth.puts[0].record.contentRights.license, SA);
});

test('Make public copy of your home in Dango Blocks: an ordinary world, so your home stays the private one', async () => {
  const { auth, entry } = await setup({ value: { home: true } });
  await makePublicCopy({ auth, did: ME, entry, license: BY, newKey: () => 'k' });
  assert.ok(!('home' in auth.puts[0].record));
});

test('Make public copy is refused for a world based on someone else’s private world (“only they can make it public”), before anything is uploaded', async () => {
  const theirs = `at:space/${FRIEND}/${W}/3n4theirs0001/${FRIEND}/cafe.thunderbird.blocks.world/3n4theirs0002`;
  const { auth, entry } = await setup({ value: { basedOn: { uri: theirs, cid: 'bafyreitheirs' } } });
  await assert.rejects(makePublicCopy({ auth, did: ME, entry, license: BY, newKey: () => 'k' }),
    (err) => err instanceof PrivateWorldError && err.code === 'copy-private' && /only they can make it public/.test(err.message));
  assert.equal(auth.uploads.length, 0); assert.equal(auth.puts.length, 0);
});

test('Make public copy: a file that doesn’t match its record is refused; nothing public written', async () => {
  const { auth, entry } = await setup({ fileBytes: new Uint8Array([0x1f, 0x8b, 9, 9]) });
  await assert.rejects(makePublicCopy({ auth, did: ME, entry, license: BY, newKey: () => 'k' }), (err) => err.code === 'changed');
  assert.equal(auth.puts.length, 0);
});

test('Edit: the title and licence written back into the world’s own space (same record), the list entry in step; createdAt kept', async () => {
  const { auth, entry } = await setup();
  const { value } = await readOwnPrivateWorld({ auth, did: ME, entry });
  auth.calls.length = 0;
  const out = await editPrivateWorld({ auth, did: ME, entry, value, title: '  Private   test 2 ', license: SA, now: () => '2026-12-12T23:00:00.000Z' });
  const puts = auth.calls.filter((c) => c.nsid === 'com.atproto.space.putRecord').map((c) => c.body);
  assert.equal(puts.length, 2);
  const [w, ref] = puts;
  assert.deepEqual([w.space, w.collection, w.rkey], [`at:space/${ME}/${W}/${SKEY}`, 'cafe.thunderbird.blocks.world', RKEY], 'the same record');
  assert.deepEqual([w.record.title, w.record.contentRights.license, w.record.createdAt, w.record.updatedAt],
    ['Private test 2', SA, '2026-12-12T08:00:00.000Z', '2026-12-12T23:00:00.000Z']);
  assert.equal(w.record.poster.alt, 'A view in the block world “Private test 2”.');
  assert.equal(w.record.world.ref.$link, value.world.ref.$link, 'the same file');
  assert.deepEqual([ref.space, ref.collection, ref.rkey], [spaceRef({ authority: ME, spaceType: I, skey: 'self' }), PRIVATE_WORLDS.ref, SKEY]);
  assert.deepEqual([ref.record.title, ref.record.world, ref.record.createdAt, ref.record.updatedAt], ['Private test 2', LIVE_WORLD, '2026-12-12T08:00:00.000Z', '2026-12-12T23:00:00.000Z']);
  assert.equal(out.listed, true);
  await assert.rejects(editPrivateWorld({ auth, did: ME, entry, value, title: '   ', license: BY }), /title/);
});

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

test('the save sheet: a friend’s Save in a shared private world is a copy where its licence allows, always private, crediting the builder (D1)', () => {
  const src = read('../src/world-save-ui.js');
  assert.doesNotMatch(src, /privatelater|Saving copies of private worlds comes later/, 'part C’s placeholder is gone');
  assert.match(src, /const fromPrivate = !!origin\.private;/);
  assert.match(src, /rule\.allowed \? \{ kind: 'copy', from: origin, rule, fromPrivate \} : \{ kind: 'nocopy', from: origin, fromPrivate \}/);
  assert.match(src, /const alwaysPrivate = \(mode\) => \(mode\.kind === 'copy' && mode\.fromPrivate\) \|\| \(mode\.kind === 'mine' && basedOnPrivate\(mode\.before\.basedOn\)\);/);
  assert.match(src, /only they can make it public/);
  // a copy names what it came from (the builder's at:space/… address, inside the friend's own space)
  assert.match(src, /const basedOn = mode\.kind === 'copy' \? \{ uri: mode\.from\.uri, cid: mode\.from\.cid \}/);
  // and never goes into a public record
  assert.match(src, /if \(!priv && basedOnPrivate\(basedOn\)\) throw new Error\('a copy of a private world stays private'\);/);
  assert.match(src, /Nothing is saved into their world\./, 'a licence that doesn’t allow copies: said, nothing written');
});

test('the save sheet: Who can see it on every new world, copies included; changing it for a world saved before means a new world', () => {
  const src = read('../src/world-save-ui.js');
  assert.doesNotMatch(src, /if \(mode\.kind !== 'new' \|\| !privateOn\(\)\)/, 'no longer new worlds only');
  assert.match(src, /const whoChanged = \(mode\) => mode\.kind === 'mine' && job && job\.who !== nowWho\(mode\);/);
  assert.match(src, /'Save as a new private world' : 'Save as a new public world'/);
  assert.match(src, /const asNew = before && !changed \? btn\('Save as a new world'/, 'Save (which keeps what it is) not offered then');
  assert.match(src, /if \(mine && !asNew && whoChanged\(mode\)\) asNew = true;/);
  assert.match(src, /'Save a private copy' : 'Save a copy to my account'/);
});

test('My worlds: Edit and Make public copy on each private world; none for a world based on someone else’s private world', () => {
  const src = read('../src/world-pages.js');
  assert.match(src, /btn\('Edit', askEdit\)/);
  assert.match(src, /mayPublish \? btn\('Make public copy', askPublicCopy\) : null/);
  assert.match(src, /const mayPublish = !got \|\| !basedOnPrivate\(got\.world\.basedOn\);/);
  assert.match(src, /Based on a private world by \$\{who\}: only they can make it public\./);
  assert.match(src, /Anyone will be able to open the copy, and its file and picture become public\. Your private world stays private, and the copy doesn’t link back to it\./);
  assert.match(src, /btn\('Open it', \(\) => tabs\.go\(tab\.id, out\.uri\), 'primary'\), post, btn\('Done', drawTools\)/);
  assert.match(src, /A new licence is for copies made from now on; copies already saved keep the licence they were made under\./);
  // (found in the chat's browser check: a public copy made after an Edit must carry the edit, not the record first read)
  assert.match(src, /const readIt = \(\) => \(got \? Promise\.resolve\(got\) : reading \|\|= readOwnPrivateWorld/);
});
