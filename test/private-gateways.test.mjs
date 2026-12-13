// Private worlds, stage 2 part D2 (claude/blocks-private-worlds-notes.md, PW5, D2-1 to D2-6): gateways in private
// worlds. Their signposts in the world's own space (the builder's sign-in, or a friend's space credential); a private
// world as a destination (privateWorld, one of the builder's own) and never from a public world or in a public
// signpost; the trip's address and arrival; Save and go back into the space; copies carry no links.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseTarget, shareLink } from '../src/address.js';
import { createWayReader, keepDoor, chosenDoor } from '../src/ways.js';
import { LEADS_WORDS, GATES_UNLINKED, judgeLink, namesPrivate, privateDestination, signpostCalls, spaceOfWorld, tripTo, keptArrival,
  ownPrivateWorldGates } from '../src/private-gateways.js';
import { destinationFor } from '../src/gateway-pages.js';
import { NOTES } from '../src/portals.js';
import { rawCid } from '../src/tables/pinned.js';
import { createWorldSaver } from '../src/world-save-ui.js';

const ME = 'did:plc:rqbqpaaluty5v47jwciowpik';           // pyxorium.com
const FRIEND = 'did:plc:ro563p5faldqu44apudq44k4';       // colorado.atprotocol.space
const OTHER = 'did:plc:6vxjigxrqizmbo56gojxico3';        // thunderbird.cafe
const W = 'cafe.thunderbird.blocks.privateWorld', WORLD = 'cafe.thunderbird.blocks.world', SIGN = 'cafe.thunderbird.way.signpost';
const priv = (did, skey, rkey) => `at:space/${did}/${W}/${skey}/${did}/${WORLD}/${rkey}`;
const A = priv(ME, '3n4aaaaaaaa22', '3n4aaaaaaaa23');            // "Private test 1b orig o2wu" (stand-in keys)
const B = priv(ME, '3n4bbbbbbbb22', '3n4bbbbbbbb23');            // "Private copy test"
const THEIRS = priv(FRIEND, '3n4ccccccccc2', '3n4ccccccccc3');   // someone else's private world
const PUBLIC = `at://${ME}/${WORLD}/3n4j43cung2an`;              // "Public copy test" (D1, kept for D2)
const spaceOf = (uri) => uri.split('/').slice(0, 4).join('/');

test('the words (D2-1, D2-3, D2-4)', () => {
  assert.equal(LEADS_WORDS.publicToPrivate, 'A public world can’t lead into a private one. Make a public copy of that world first, or link from a private world.');
  assert.equal(LEADS_WORDS.notYours, 'You can only link to your own private worlds.');
  assert.equal(LEADS_WORDS.seen, 'Anyone who can open this world will see this gateway, even if they can’t open where it leads.');
  assert.equal(GATES_UNLINKED, 'Its gateways lead nowhere until you link them.');
  assert.equal(NOTES.privateLater, undefined, 'the placeholder is gone');
});

test('Leads to…: what a pasted link means (D2-3)', () => {
  const j = (text, fromPrivate, did = ME) => judgeLink({ t: parseTarget(text), text, fromPrivate, did });
  // from a public world: never into a private one, however it's written
  assert.deepEqual(j(B, false), { refuse: LEADS_WORDS.publicToPrivate });
  assert.deepEqual(j(shareLink(B, 'https://raku.lexicographer.space'), false), { refuse: LEADS_WORDS.publicToPrivate }, 'a Raku link');
  assert.deepEqual(j(`at:space/${ME}/${W}/3n4bbbbbbbb22`, false), { refuse: LEADS_WORDS.publicToPrivate }, 'a space on its own');
  assert.deepEqual(j(THEIRS, false), { refuse: LEADS_WORDS.publicToPrivate });
  // from a private world: your own private worlds only
  assert.deepEqual(j(B, true), { use: 'private' });
  assert.deepEqual(j(shareLink(B, 'https://raku.lexicographer.space'), true), { use: 'private' });
  assert.deepEqual(j(THEIRS, true), { refuse: LEADS_WORDS.notYours }, 'even if it is shared with you');
  assert.match(j(`at:space/${ME}/${W}/3n4bbbbbbbb22`, true).refuse, /a space, not something in it/);
  // public worlds and tiles: as before, from either
  for (const fromPrivate of [false, true]) {
    assert.deepEqual(j(PUBLIC, fromPrivate), { use: 'other' });
    assert.deepEqual(j('at://thunderbird.cafe/ing.dasl.masl/3n3zem5m6qktq', fromPrivate), { use: 'other' });
  }
});

test('a private destination is one of your own private worlds, with its gateway (D2-2)', () => {
  assert.deepEqual(privateDestination({ uri: B, entrance: 'gate-1', owner: ME }), { privateWorld: B, entrance: 'gate-1' });
  assert.deepEqual(privateDestination({ uri: B, owner: ME }), { privateWorld: B }, 'its start point');
  assert.throws(() => privateDestination({ uri: THEIRS, owner: ME }), { message: LEADS_WORDS.notYours });
  assert.throws(() => privateDestination({ uri: PUBLIC, owner: ME }), /isn't a private world/);
  assert.deepEqual(destinationFor({ privateUri: B, entrance: 'gate-2', owner: ME }), { privateWorld: B, entrance: 'gate-2' });
  assert.deepEqual(destinationFor({ worldUri: PUBLIC, entrance: 'gate-1' }), { world: PUBLIC, entrance: 'gate-1' }, 'public ones as before');
  assert.throws(() => destinationFor({ privateUri: THEIRS, owner: ME }));
});

test('namesPrivate: a public signpost never names a private world (D1-8)', () => {
  assert.equal(namesPrivate([{ world: PUBLIC, entrance: 'gate-1' }, { tile: 'at://x/ing.dasl.masl/y' }]), false);
  assert.equal(namesPrivate([{ privateWorld: B }]), true);
  assert.equal(namesPrivate([{ world: B }]), true, 'an at:space/… address in any field');
  assert.equal(namesPrivate([{ label: 'x', tile: ` ${B}` }]), true);
  assert.equal(namesPrivate([]), false);
});

// ---- the way reader: privateWorld doors ----
function reader() {
  const resolver = {
    async record(did, col, rkey) { if (col === WORLD) return { value: { title: 'Public copy test', world: {}, tile: null } }; throw Object.assign(new Error('x'), { code: 'not-found' }); },
    async checkedHandle() { return 'pyxorium.com'; },
  };
  const hidden = new Set();
  const moderation = { async isAccountHidden(did) { return hidden.has(did); }, async isHidden() { return false; } };
  return { w: createWayReader({ resolver, moderation, readWorld: () => ({ world: { title: 'Public copy test', tile: null } }), defaultTile: 'at://t/ing.dasl.masl/blocks' }), hidden };
}

test('the way reader: a privateWorld door only from a private world’s own signpost, only its builder’s own world', async () => {
  const { w, hidden } = reader();
  const [pub] = await w.doors([{ privateWorld: B, entrance: 'gate-1' }]);
  assert.equal(pub.broken, 'A public gateway can’t lead into a private world.', 'read from a public signpost');
  const inSpace = { owner: ME, titleOf: (u) => (u === B ? 'Private copy test' : null) };
  const [d] = await w.doors([{ privateWorld: B, entrance: 'gate-1', label: 'In' }], inSpace);
  assert.deepEqual([d.privateWorld, d.did, d.rkey, d.space, d.entrance, d.name, d.label, d.tile, d.by],
    [B, ME, '3n4bbbbbbbb23', spaceOf(B), 'gate-1', 'Private copy test', 'In', 'at://t/ing.dasl.masl/blocks', null]);
  const [nameless] = await w.doors([{ privateWorld: B }], { owner: ME });
  assert.equal(nameless.name, 'A private world', 'a friend never reads its title');
  const [theirs] = await w.doors([{ privateWorld: THEIRS }], inSpace);
  assert.equal(theirs.broken, 'This way points at someone else’s private world.');
  const [junk] = await w.doors([{ privateWorld: 'at:space/nope' }], inSpace);
  assert.match(junk.broken, /isn't a world/);
  hidden.add(ME);
  const [hid] = await w.doors([{ privateWorld: B }], inSpace);
  assert.equal(hid.hidden, true);
  // a public world from a private world's signpost: as before
  hidden.clear();
  const [p] = await w.doors([{ world: PUBLIC, entrance: 'gate-1' }], inSpace);
  assert.equal(p.world, PUBLIC);
  // kept in a tab's history and picked by "Go to"
  assert.equal(keepDoor(d).privateWorld, B);
  assert.equal(chosenDoor({ to: [{ privateWorld: B }], doors: [d] }, B), d);
  // lookUpRead: a signpost already read from a space
  const v = await w.lookUpRead({ state: 'open', note: '', to: [{ privateWorld: B }, { world: PUBLIC }] }, { owner: ME });
  assert.deepEqual(v.doors.map((x) => x.privateWorld || x.world), [B, PUBLIC]);
  assert.deepEqual((await w.lookUpRead({ state: 'dormant', note: '', to: [] }, { owner: ME })).doors, []);
});

// ---- signposts in a space ----
function spaceAuth({ signposts = {}, fail = null } = {}) {
  const calls = [];
  return {
    calls,
    async call(did, nsid, { body } = {}) {
      calls.push({ did, nsid, body });
      if (fail) throw fail;
      if (nsid.startsWith('com.atproto.space.getRecord?')) {
        const q = new URLSearchParams(nsid.split('?')[1]);
        const v = signposts[`${q.get('space')} ${q.get('rkey')}`];
        if (!v) throw Object.assign(new Error('Could not locate record'), { status: 400, error: 'RecordNotFound' });
        return { uri: `${q.get('space')}/${did}/${q.get('collection')}/${q.get('rkey')}`, cid: 'bafyreisign', value: v };
      }
      if (nsid === 'com.atproto.space.putRecord') return { uri: `${body.space}/${body.repo}/${body.collection}/${body.rkey}`, cid: 'bafyreinew' };
      throw new Error(`unexpected ${nsid}`);
    },
  };
}

test('the builder’s signposts: read from and written into the world’s own space, never their public repo (D2-2)', async () => {
  const key = '3n4aaaaaaaa23.gate-1';
  const auth = spaceAuth({ signposts: { [`${spaceOf(A)} ${key}`]: { $type: SIGN, to: [{ privateWorld: B, entrance: 'gate-2' }], note: 'Mind the step', updatedAt: 'x' } } });
  const w = { did: ME, uri: A };
  assert.equal(spaceOfWorld(w), spaceOf(A));
  const sp = await signpostCalls({ auth, w });
  const s = await sp.read(key);
  assert.deepEqual([s.state, s.note, s.to], ['open', 'Mind the step', [{ privateWorld: B, entrance: 'gate-2' }]]);
  assert.equal((await sp.read('3n4aaaaaaaa23.gate-9')).state, 'dormant', 'missing: leads nowhere yet');
  const get = auth.calls[0];
  assert.match(get.nsid, /^com\.atproto\.space\.getRecord\?/);
  const q = new URLSearchParams(get.nsid.split('?')[1]);
  assert.deepEqual([q.get('space'), q.get('repo'), q.get('collection'), q.get('rkey')], [spaceOf(A), ME, SIGN, key]);
  await sp.write(key, [{ world: PUBLIC, entrance: 'gate-1' }], s.value);
  const put = auth.calls.at(-1);
  assert.equal(put.nsid, 'com.atproto.space.putRecord');
  assert.deepEqual([put.body.space, put.body.repo, put.body.collection, put.body.rkey], [spaceOf(A), ME, SIGN, key]);
  assert.deepEqual(put.body.record.to, [{ world: PUBLIC, entrance: 'gate-1' }]);
  assert.equal(put.body.record.$type, SIGN);
  assert.equal(put.body.record.note, 'Mind the step', 'its other fields kept');
  assert.ok(!auth.calls.some((c) => c.nsid.startsWith('com.atproto.repo.')), 'nothing in the public repo');
  await assert.rejects(sp.write(key, [{ privateWorld: THEIRS }]), { message: LEADS_WORDS.notYours });
  const err = await signpostCalls({ auth: spaceAuth({ fail: Object.assign(new Error('down'), { status: 502 }) }), w });
  assert.equal((await err.read(key)).state, 'error');
});

test('a friend reads a shared world’s signposts with the space credential, and can’t write them', async () => {
  const got = [];
  const friendCalls = async ({ did, target }) => ({
    async getRecord({ collection, rkey }) { got.push({ did, space: target.space, collection, rkey }); return { uri: 'x', cid: 'y', value: { to: [{ world: PUBLIC }], updatedAt: 'x' } }; },
  });
  const w = { did: ME, uri: A, sharedWith: FRIEND, private: true };
  const sp = await signpostCalls({ auth: spaceAuth(), w, friendCalls });
  const s = await sp.read('3n4aaaaaaaa23.gate-1');
  assert.equal(s.state, 'open');
  assert.deepEqual(got, [{ did: FRIEND, space: spaceOf(A), collection: SIGN, rkey: '3n4aaaaaaaa23.gate-1' }]);
  await assert.rejects(sp.write('3n4aaaaaaaa23.gate-1', []), /Only its builder/);
});

test('Leads to… reads one of your own private worlds’ gateways from its space (the record’s names)', async () => {
  const auth = { async call(did, nsid) {
    assert.match(nsid, /^com\.atproto\.space\.getRecord\?/);
    return { uri: B, cid: 'c', value: { $type: WORLD, title: 'Private copy test', world: { $type: 'blob', ref: { $link: 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy' }, mimeType: 'application/gzip', size: 10 },
      size: { x: 320, y: 96, z: 320 }, contentRights: { license: 'place.stream.metadata.contentRights#cc-by_4__0' },
      tile: { uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n3zem5m6qktq', cid: 'bafyreitile' },
      gateways: [{ id: 'gate-1', box: { min: [1, 2, 3], max: [1, 4, 5] }, axis: 'ns', label: 'Back door' }], lastGateway: 1, createdAt: '2026-12-12T08:00:00.000Z' } };
  } };
  const out = await ownPrivateWorldGates({ auth, did: ME, target: parseTarget(B) });
  assert.equal(out.title, 'Private copy test');
  assert.deepEqual(out.gates.gateways.map((g) => [g.id, g.label]), [['gate-1', 'Back door']]);
});

test('the trip (D2-6): the destination’s own address, the arrival kept for Go and Forward, never for Reload', () => {
  const from = { exit: 'gate-1', world: A };
  assert.deepEqual(tripTo({ privateWorld: B, entrance: 'gate-2', name: 'A private world' }, from), { uri: B, state: { from, arrive: 'gate-2' } });
  const door = { world: PUBLIC, did: ME, rkey: '3n4j43cung2an', tile: 'at://t/ing.dasl.masl/blocks', entrance: null, name: 'Public copy test' };
  assert.deepEqual(tripTo(door, from), { uri: PUBLIC, state: { from, arrive: null, door } });
  assert.deepEqual(tripTo({ tile: 'at://x/ing.dasl.masl/maze', entrance: 'obelisk' }, from).uri, 'at://x/ing.dasl.masl/maze');
  assert.equal(tripTo({ broken: 'x' }, from), null);
  const st = { from, arrive: 'gate-2' };
  assert.deepEqual(keptArrival(st, 'go', false), { entrance: 'gate-2' });
  assert.deepEqual(keptArrival(st, 'forward', false), { entrance: 'gate-2' });
  assert.equal(keptArrival(st, 'go', true), null, 'Reload: the start point');
  assert.equal(keptArrival(st, 'back', false), null, 'Back has its own rule (the gateway you left by)');
  assert.equal(keptArrival(null, 'go', false), null);
  assert.equal(keptArrival({ door: {} }, 'go', false), null, 'an ordinary way’s door: unchanged');
});

// ---- Save and go: a private world saved back into its own space ----
test('Save and go (G7) saves a private world back into its own space; Save and join (rooms) still doesn’t', async () => {
  const GZ = new Uint8Array([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3, 9, 9]);
  const calls = [], puts = [];
  const blob = async (b, type) => ({ $type: 'blob', ref: { $link: await rawCid(b) }, mimeType: type, size: b.length });
  const auth = {
    coversWorlds: () => false, coversUploads: () => true, coversPrivateWorlds: (did) => did === ME,
    async uploadBlob(did, bytes, type) { return blob(bytes, type); },
    async putRecord(did, x) { puts.push(x); return { uri: 'at://public', cid: 'c' }; },
    async call(did, nsid, { body } = {}) {
      calls.push({ nsid, body });
      if (nsid === 'com.atproto.space.createSpace') throw Object.assign(new Error('x'), { error: 'SpaceAlreadyExists' });
      if (nsid === 'com.atproto.space.putRecord') return { uri: `${body.space}/${body.repo}/${body.collection}/${body.rkey}`, cid: 'bafyreinew' };
      throw new Error(`unexpected ${nsid}`);
    },
  };
  const savedInfo = [];
  const saver = createWorldSaver({ auth, host: null, storage: { getItem: () => null, setItem() {} }, tileRef: () => ({ uri: 'at://t/ing.dasl.masl/blocks', cid: 'bafy' }),
    onSaved: (x) => savedInfo.push(x), now: () => '2026-12-13T01:00:00.000Z', indexKnown: new Set([ME]) });
  const t = parseTarget(A);
  saver.opened({ uri: A, cid: 'c0', did: ME, rkey: t.rkey, name: 'private_test', title: 'Private test 1b orig o2wu', license: 'place.stream.metadata.contentRights#cc-by_4__0',
    createdAt: '2026-12-12T08:00:00.000Z', basedOn: null, gates: { gateways: [], lastGateway: 0, named: true }, private: true, skey: t.skey });
  const found = { world: { name: 'private_test', bytes: GZ, size: { x: 64, y: 64, z: 64 }, gateways: [{ box: { min: [1, 2, 3], max: [1, 4, 5] }, axis: 'ns' }] } };
  const account = { did: ME, handle: 'pyxorium.com' };
  assert.equal(await saver.saveQuietly(found, account), null, 'without allowPrivate (Save and join): not saved quietly');
  assert.equal(calls.length, 0);
  const out = await saver.saveQuietly(found, account, { allowPrivate: true });
  assert.equal(out.uri, A, 'the same record, in the same space');
  const put = calls.find((c) => c.nsid === 'com.atproto.space.putRecord' && c.body.collection === WORLD);
  assert.deepEqual([put.body.space, put.body.rkey], [spaceOf(A), t.rkey]);
  assert.equal(put.body.record.title, 'Private test 1b orig o2wu');
  assert.equal(put.body.record.gateways[0].id, 'gate-1');
  assert.equal(puts.length, 0, 'nothing public written');
  assert.deepEqual([savedInfo[0].private, savedInfo[0].skey, savedInfo[0].uri], [true, t.skey, A]);
  // someone else's account: never quietly
  assert.equal(await saver.saveQuietly(found, { did: FRIEND, handle: 'colorado' }, { allowPrivate: true }), null);
});

// ---- the wiring (source checks, as the other private-world tests) ----
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

test('app.js: a private world’s gateway reads its signpost from its space and goes to the destination’s own address', () => {
  const src = read('../src/app.js');
  assert.doesNotMatch(src, /NOTES\.privateLater/);
  assert.match(src, /const view = await \(w\.private \? privateLookUp\(w, key\) : ways\.lookUp\(w\.did, key\)\)/);
  assert.match(src, /const sp = await signpostCalls\(\{ auth, w, friendCalls \}\);/);
  assert.match(src, /return ways\.lookUpRead\(s, \{ owner: w\.did \}\);/);
  assert.match(src, /if \(!w\.private\) \{ tabs\.go\(tab\.id, wayUri\(w\.did, key\), \{ door: keepDoor\(door\), from \}\); return; \}/, 'public worlds as before');
  assert.match(src, /const t = tripTo\(door\.world \? keepDoor\(door\) : door, from\);/);
  assert.match(src, /tabs\.go\(tab\.id, t\.uri, t\.state\);/);
  assert.match(src, /const arrival = arrivalFor\(tab\) \|\| keptArrival\(stateAt\(tab\), tab\.moved, !!p\.freshRecord\);/);
  assert.match(src, /async function openPrivateWorld\(p, tab, target, arrival = null\)/);
  assert.match(src, /openPrivateWorld\(p, tab, target, arrival\);/);
  assert.match(src, /saveQuietly\(found, account, \{ allowPrivate: true \}\)/, 'Save and go');
  // a friend arriving by gateway goes through openPrivateWorld, which adds it to Shared with me (D2-5)
  assert.match(src, /rememberSharedWorld\(\{ auth, did: reader\.did, target/);
});

test('Leads to… for private worlds: signposts in the space, your private worlds first, the line, and the refusals (D2-1 to D2-3)', () => {
  const src = read('../src/gateway-pages.js');
  assert.match(src, /const judged = judgeLink\(\{ t, text: input, fromPrivate: !!priv, did \}\);/);
  assert.match(src, /if \(judged\.refuse\) \{ status\.textContent = judged\.refuse; return; \}/);
  assert.match(src, /h\('optgroup', \{ label: 'Private' \}, \.\.\.opts\(mine\)\), h\('optgroup', \{ label: 'Public' \}, \.\.\.opts\(pub\)\)/);
  assert.match(src, /mine = priv \? own\.filter\(\(w\) => w\.private\) : \[\]/, 'a public world lists no private worlds');
  assert.match(src, /h\('p', \{ class: 'small world-gate-seen', hidden: true \}, LEADS_WORDS\.seen\)/);
  assert.match(src, /if \(namesPrivate\(to\)\) \{ status\.textContent = LEADS_WORDS\.publicToPrivate; return; \}/, 'never written publicly');
  assert.match(src, /await \(await signposts\(\)\)\.write\(key, to, now\.value \|\| null\);/);
  const pages = read('../src/world-pages.js');
  assert.match(pages, /ctx\.ways \? btn\('Gateways', askGateways\) : null/);
  assert.match(pages, /privateWorld: \{ uri: e\.uri \}/);
});

test('copies carry no gateway links (D2-4): the line on Make public copy and on a copy or new world saved', () => {
  assert.match(read('../src/world-pages.js'), /out\.record\.gateways\.length \? h\('p', \{ class: 'small' \}, GATES_UNLINKED\) : null/);
  assert.match(read('../src/world-save-ui.js'), /!before && \(mode\.kind === 'copy' \|\| mine\) && record\.gateways && record\.gateways\.length \? h\('p', \{ class: 'small' \}, GATES_UNLINKED\) : null/);
  assert.doesNotMatch(read('../src/private-worlds.js'), /GATEWAY_SIGNPOSTS/, 'no copy reads or writes signposts');
});
