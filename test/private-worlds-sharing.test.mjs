// Private worlds, stage 2 part C (claude/blocks-private-worlds-notes.md): sharing. The permissions it needs, the member
// calls (the Share box), a friend opening a world with a space credential (a stand-in for space-friend.js; the real one
// was run against Bluesky's own PDS code in the chat), "Shared with me", and the friend's save sheet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { coversSharing, coversFriendWorlds, coversSharedList, PRIVATE_WORLDS, RAKU_SCOPE, rakuSet, declaredScope } from '../src/config.js';
import { spaceRef, createSpaceCalls } from '../src/spaces.js';
import { loadPrivateWorld, PrivateWorldError, PRIVATE_WORDS, listWorldMembers, addWorldMembers, removeWorldMember, REMOVED_WORDS,
  listSharedWorlds, rememberSharedWorld, forgetSharedWorld, sharedWorldRefRecord, peekSharedWorld, friendCalls } from '../src/private-worlds.js';
import { parseTarget, shareLink } from '../src/address.js';
import { rawCid } from '../src/tables/pinned.js';

const ME = 'did:plc:rqbqpaaluty5v47jwciowpik';           // pyxorium.com, the builder
const FRIEND = 'did:plc:ro563p5faldqu44apudq44k4';       // colorado.atprotocol.space
const OTHER = 'did:plc:joer5rzmwgec3dkr4srfmq45';        // thunderbirdwine.bsky.social
const W = PRIVATE_WORLDS.space, I = PRIVATE_WORLDS.index;
const LIVE_WORLD = `at:space/${ME}/${W}/3n4idql3zo2wu/${ME}/cafe.thunderbird.blocks.world/3n4idql42ncea`;
const SPACE = `at:space/${ME}/${W}/3n4idql3zo2wu`;

// The live grant's shape (part A's finding): your own spaces as authority=<your DID>; the friends' entry with collections.
const liveFor = (did) => `atproto repo?collection=cafe.thunderbird.blocks.world space:${W}?authority=${did}&collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost&collection=ing.dasl.masl&manage=create&manage=update&manage=delete space:${W}?authority=*&collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost&collection=ing.dasl.masl&action=read space:${I}?authority=${did}&skey=self&collection=cafe.thunderbird.blocks.sharedWorldRef&collection=cafe.thunderbird.blocks.worldRef&manage=create&manage=delete`;

test('the permissions: sharing (manage=update), reading friends’ worlds (authority=*, read), keeping Shared with me; none before Dec 12', () => {
  for (const [scope, did] of [[liveFor(ME), ME], [liveFor(FRIEND), FRIEND], [RAKU_SCOPE, ME]]) {
    assert.ok(coversSharing(scope, did), `share ${did}`);
    assert.ok(coversFriendWorlds(scope), `read friends ${did}`);
    assert.ok(coversSharedList(scope, did), `shared list ${did}`);
  }
  assert.ok(!coversSharing(liveFor(ME), FRIEND), "another account's DID is never yours");
  const before = 'atproto repo?collection=cafe.thunderbird.blocks.world';
  assert.ok(!coversSharing(before, ME) && !coversFriendWorlds(before) && !coversSharedList(before, ME));
  assert.ok(!coversSharing(`space:${W}?manage=create`, ME), 'making a space is not changing its members');
  // and nothing new to declare: the set already holds all three (stage 1)
  assert.equal(declaredScope(), 'atproto include:cafe.thunderbird.authRaku blob:application/gzip blob:image/jpeg');
  assert.equal(rakuSet().space.length, 3);
});

// A stand-in for auth.call: the member calls, listRecords/putRecord/createSpace/deleteRecord on your list.
function standIn({ members = [], shared = [], fail = null } = {}) {
  const calls = [];
  const lists = new Map([[`${FRIEND} ${spaceRef({ authority: FRIEND, spaceType: I, skey: 'self' })}`, shared]]);
  const spaces = new Set();
  return {
    calls, members, lists,
    coversSharedList: () => true,
    async call(did, nsid, { method = 'POST', body } = {}) {
      calls.push({ did, nsid, method, body });
      const no = (error) => { throw Object.assign(new Error(error), { status: 400, error }); };
      if (fail && fail(nsid)) no(fail(nsid));
      if (nsid.startsWith('com.atproto.memberspace.listMembers?')) {
        const cursor = new URLSearchParams(nsid.split('?')[1]).get('cursor');
        return cursor ? { members: members.slice(2) } : { members: members.slice(0, 2), ...(members.length > 2 ? { cursor: 'c1' } : {}) };
      }
      if (nsid === 'com.atproto.memberspace.putMembers' || nsid === 'com.atproto.memberspace.removeMembers') return {};
      if (nsid.startsWith('com.atproto.space.getDelegationToken?')) return { token: 'delegation-token' };
      if (nsid === 'com.atproto.space.createSpace') {
        const s = spaceRef({ authority: did, spaceType: body.spaceType, skey: body.skey });
        if (spaces.has(s) || lists.has(`${did} ${s}`)) no('SpaceAlreadyExists');
        spaces.add(s); lists.set(`${did} ${s}`, []); return { space: s };
      }
      if (nsid.startsWith('com.atproto.space.listRecords?')) {
        const q = new URLSearchParams(nsid.split('?')[1]);
        const l = lists.get(`${did} ${q.get('space')}`);
        if (!l) no('SpaceNotFound');
        return { records: l.filter((r) => r.collection === q.get('collection')) };
      }
      if (nsid === 'com.atproto.space.putRecord') {
        const l = lists.get(`${did} ${body.space}`);
        if (!l) no('SpaceNotFound');
        const i = l.findIndex((r) => r.rkey === body.rkey);
        const rec = { collection: body.collection, rkey: body.rkey, cid: 'bafyreientry', value: body.record };
        if (i >= 0) l[i] = rec; else l.push(rec);
        return { uri: `${body.space}/${did}/${body.collection}/${body.rkey}`, cid: 'bafyreientry' };
      }
      if (nsid === 'com.atproto.space.deleteRecord') return {};
      no('MethodNotImplemented');
    },
  };
}

test('the Share box’s calls: who has access (paged; read-only members, the builder left out), add read-only, remove', async () => {
  const auth = standIn({ members: [{ did: FRIEND, read: true, write: false }, { did: ME, read: true, write: true }, { did: OTHER, read: true, write: false }, { did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', read: false, write: false }] });
  assert.deepEqual(await listWorldMembers({ auth, did: ME, space: SPACE }), [FRIEND, OTHER]);
  assert.ok(auth.calls[0].nsid.includes(`space=${encodeURIComponent(SPACE)}`) && auth.calls[0].method === 'GET');
  assert.ok(auth.calls[1].nsid.includes('cursor=c1'), 'the next page');
  await addWorldMembers({ auth, did: ME, space: SPACE, dids: [FRIEND, ME] });
  assert.deepEqual(auth.calls.at(-1), { did: ME, nsid: 'com.atproto.memberspace.putMembers', method: 'POST',
    body: { space: SPACE, members: [{ did: FRIEND, read: true, write: false }] } }, 'PW1: read-only; never yourself');
  await removeWorldMember({ auth, did: ME, space: SPACE, member: FRIEND });
  assert.deepEqual(auth.calls.at(-1).body, { space: SPACE, dids: [FRIEND] });
  assert.match(REMOVED_WORDS, /within the hour/);
  assert.doesNotMatch(REMOVED_WORDS, /at once|immediately/);
});

test('Copy link (PW9): a Raku link holding the world’s at:space/… address, nothing else', () => {
  const link = shareLink(LIVE_WORLD);
  assert.equal(parseTarget(link).uri, LIVE_WORLD);
  assert.doesNotMatch(link, /token|credential|member/i);
});

test('a delegation token from the friend’s own server, for the space only', async () => {
  const auth = standIn();
  assert.equal(await createSpaceCalls(auth, FRIEND).getDelegationToken(SPACE), 'delegation-token');
  assert.deepEqual(auth.calls[0], { did: FRIEND, nsid: `com.atproto.space.getDelegationToken?space=${encodeURIComponent(SPACE)}`, method: 'GET', body: undefined });
  const bad = { call: async () => ({}) };
  await assert.rejects(createSpaceCalls(bad, FRIEND).getDelegationToken(SPACE), (e) => e.error === 'NoToken');
});

// A stand-in for space-friend.js's calls (the credential and the signed reads of the builder's repo).
const GZ = new Uint8Array([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3, 1, 2, 3, 4]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
async function friendStandIn({ refuse = null, failRead = null } = {}) {
  const fileCid = await rawCid(GZ), posterCid = await rawCid(JPEG);
  const log = [];
  const value = { $type: 'cafe.thunderbird.blocks.world', title: 'Private test 1', world: { $type: 'blob', ref: { $link: fileCid }, mimeType: 'application/gzip', size: GZ.length },
    poster: { image: { $type: 'blob', ref: { $link: posterCid }, mimeType: 'image/jpeg', size: JPEG.length }, aspectRatio: { width: 16, height: 9 }, alt: 'A view' },
    size: { x: 320, y: 96, z: 320 }, contentRights: { license: 'place.stream.metadata.contentRights#cc_by_4__0' }, createdAt: '2026-12-12T09:00:00.000Z' };
  return {
    log,
    async authorize() { log.push('authorize'); if (refuse) throw Object.assign(new Error(refuse), { error: refuse, status: 400 }); },
    async getRecord({ collection, rkey }) { log.push(`record ${collection} ${rkey}`); if (failRead) throw Object.assign(new Error(failRead), { error: failRead }); return { uri: LIVE_WORLD, cid: 'bafyreiworld', value }; },
    async getBlob({ cid }) { log.push(`blob ${cid === fileCid ? 'file' : cid === posterCid ? 'poster' : cid}`); return cid === posterCid ? JPEG : GZ; },
    forget() { log.push('forget'); },
  };
}

test("a friend opens a shared world: the credential first, then the builder's record and file; read-only, the builder's world", async () => {
  const friend = await friendStandIn();
  const titles = [];
  const got = await loadPrivateWorld({ auth: standIn(), did: FRIEND, handle: 'colorado.atprotocol.space', target: parseTarget(LIVE_WORLD),
    friend, builderHandle: 'pyxorium.com', onTitle: (t) => titles.push(t) });
  assert.deepEqual(friend.log, ['authorize', 'record cafe.thunderbird.blocks.world 3n4idql42ncea', 'blob file']);
  assert.deepEqual(titles, ['Private test 1']);
  const i = got.info;
  assert.deepEqual([i.did, i.handle, i.sharedWith, i.private, i.skey, i.uri], [ME, 'pyxorium.com', FRIEND, true, '3n4idql3zo2wu', LIVE_WORLD]);
  assert.deepEqual([...new Uint8Array(i.bytes)], [...GZ]);
});

test('someone not added, or a world that isn’t there: "This world is private" (PW9), and nothing else is asked', async () => {
  for (const refuse of ['SpaceNotFound', 'NotAuthorized']) {
    const friend = await friendStandIn({ refuse });
    await assert.rejects(loadPrivateWorld({ auth: standIn(), did: OTHER, target: parseTarget(LIVE_WORLD), friend }),
      (e) => e instanceof PrivateWorldError && e.code === 'private' && e.message === PRIVATE_WORDS.title);
    assert.deepEqual(friend.log, ['authorize']);
  }
  // no friend calls at all (nobody signed in who may read friends' worlds): the same answer
  await assert.rejects(loadPrivateWorld({ auth: standIn(), did: OTHER, target: parseTarget(LIVE_WORLD) }), (e) => e.message === PRIVATE_WORDS.title);
  // an older sign-in (no read on others' spaces): said plainly
  await assert.rejects(loadPrivateWorld({ auth: standIn(), did: OTHER, target: parseTarget(LIVE_WORLD), friend: await friendStandIn({ refuse: 'InsufficientScope' }) }), (e) => e.code === 'signin');
  // a record that didn't check out against the builder's key; a file too big
  await assert.rejects(loadPrivateWorld({ auth: standIn(), did: FRIEND, target: parseTarget(LIVE_WORLD), friend: await friendStandIn({ failRead: 'Unverified' }) }), (e) => e.code === 'changed');
  await assert.rejects(loadPrivateWorld({ auth: standIn(), did: FRIEND, target: parseTarget(LIVE_WORLD), friend: await friendStandIn({ failRead: 'TooBig' }) }), (e) => e.code === 'too-big');
});

test('friendCalls loads space-friend.js only when asked, with this account’s delegation token', async () => {
  const auth = standIn();
  let asked = null;
  const load = async () => ({ friendSpace: (o) => { asked = o; return { tag: 'friend' }; } });
  const f = await friendCalls({ auth, did: FRIEND, target: parseTarget(LIVE_WORLD), load });
  assert.equal(f.tag, 'friend');
  assert.equal(asked.did, FRIEND);
  assert.equal(asked.space, SPACE);
  assert.equal(await asked.getToken(SPACE), 'delegation-token');
  // app.js and world-pages.js import it only dynamically (its own chunk): never at start
  for (const f2 of ['src/app.js', 'src/world-pages.js', 'src/private-worlds.js', 'src/main.js']) {
    const src = readFileSync(fileURLToPath(new URL(`../${f2}`, import.meta.url)), 'utf8');
    assert.doesNotMatch(src, /^import[^;]*(space-friend|@atproto\/lex-space)/m, f2);
  }
  assert.match(readFileSync(fileURLToPath(new URL('../src/private-worlds.js', import.meta.url)), 'utf8'), /import\('\.\/space-friend\.js'\)/);
});

test('Shared with me: the first open adds an entry (your list made if needed), later opens update it, never a second one', async () => {
  const auth = standIn();
  const target = parseTarget(LIVE_WORLD);
  let n = 0; const newKey = () => `3n4sharedkey${n++}`;
  const t1 = '2026-12-12T21:00:00.000Z', t2 = '2026-12-12T22:00:00.000Z';
  assert.equal(await rememberSharedWorld({ auth, did: FRIEND, target, title: 'Private test 1', now: () => t1, newKey }), 'added');
  assert.ok(auth.calls.some((c) => c.nsid === 'com.atproto.space.createSpace' && c.body.spaceType === I && c.body.skey === 'self'
    && c.body.policy.$type === 'com.atproto.personalspace.policy'), 'your list: a personalspace, key self');
  assert.equal(await rememberSharedWorld({ auth, did: FRIEND, target, title: 'Renamed', now: () => t2, newKey }), 'updated');
  const list = await listSharedWorlds({ auth, did: FRIEND });
  assert.equal(list.length, 1);
  assert.deepEqual([list[0].rkey, list[0].title, list[0].sharedBy, list[0].firstOpenedAt, list[0].lastOpenedAt], ['3n4sharedkey0', 'Renamed', ME, t1, t2]);
  assert.deepEqual(list[0].target, { ok: true, kind: 'private-world', authority: ME, skey: '3n4idql3zo2wu', rkey: '3n4idql42ncea', space: SPACE, uri: LIVE_WORLD });
  // the builder opening their own: nothing; a sign-in without the list: nothing
  assert.equal(await rememberSharedWorld({ auth, did: ME, target, title: 'x', newKey }), 'skipped');
  assert.equal(await rememberSharedWorld({ auth: { ...auth, coversSharedList: () => false }, did: FRIEND, target, title: 'x', newKey }), 'skipped');
});

test('the Shared with me entry matches the sharedWorldRef lexicon: world, sharedBy, firstOpenedAt; title and lastOpenedAt optional; no picture', () => {
  const r = sharedWorldRefRecord({ uri: LIVE_WORLD, sharedBy: ME, title: 'T', firstOpenedAt: '2026-12-12T21:00:00.000Z', lastOpenedAt: '2026-12-12T22:00:00.000Z' });
  assert.deepEqual(Object.keys(r), ['$type', 'world', 'sharedBy', 'firstOpenedAt', 'title', 'lastOpenedAt']);
  assert.equal(r.$type, 'cafe.thunderbird.blocks.sharedWorldRef');
  // (the lexicon, published from C:\thunderbird-cafe\thunderbird-blocks\lexicons\ in stage 1: required world, sharedBy,
  // firstOpenedAt; title at most 100 graphemes; lastOpenedAt; nothing else)
  const props = ['world', 'sharedBy', 'title', 'firstOpenedAt', 'lastOpenedAt'];
  for (const k of Object.keys(r)) if (k !== '$type') assert.ok(props.includes(k), k);
  const min = sharedWorldRefRecord({ uri: LIVE_WORLD, sharedBy: ME, title: '', firstOpenedAt: 'x' });
  assert.deepEqual(Object.keys(min), ['$type', 'world', 'sharedBy', 'firstOpenedAt'], 'no empty title');
  const long = sharedWorldRefRecord({ uri: LIVE_WORLD, sharedBy: ME, title: 'é'.repeat(140), firstOpenedAt: 'x' });
  assert.ok([...new Intl.Segmenter().segment(long.title)].length <= 100, 'title within 100 graphemes');
});

test('Shared with me: listed newest opened first; entries naming the wrong sharer, your own worlds or malformed ones left out', async () => {
  const entry = (rkey, uri, sharedBy, lastOpenedAt, title = rkey) => ({ collection: PRIVATE_WORLDS.shared, rkey, value: { $type: PRIVATE_WORLDS.shared, world: uri, sharedBy, title, firstOpenedAt: '2026-12-12T08:00:00Z', ...(lastOpenedAt ? { lastOpenedAt } : {}) } });
  const other = `at:space/${OTHER}/${W}/3n4bbbbbbbbb2/${OTHER}/cafe.thunderbird.blocks.world/3n4bbbbbbbbc2`;
  const mine = `at:space/${FRIEND}/${W}/3n4cccccccc22/${FRIEND}/cafe.thunderbird.blocks.world/3n4cccccccd22`;
  const auth = standIn({ shared: [entry('a', LIVE_WORLD, ME, '2026-12-12T10:00:00Z'), entry('b', other, OTHER, '2026-12-12T12:00:00Z'),
    entry('c', LIVE_WORLD, OTHER, null), entry('d', mine, FRIEND, null), entry('e', 'at://nope', ME, null), { collection: PRIVATE_WORLDS.shared, rkey: 'f', value: null }] });
  assert.deepEqual((await listSharedWorlds({ auth, did: FRIEND })).map((e) => e.rkey), ['b', 'a']);
  assert.deepEqual(await listSharedWorlds({ auth: standIn(), did: OTHER }), [], 'no list yet: empty');
  await forgetSharedWorld({ auth, did: FRIEND, rkey: 'a' });
  assert.deepEqual(auth.calls.at(-1).body, { space: `at:space/${FRIEND}/${I}/self`, repo: FRIEND, collection: PRIVATE_WORLDS.shared, rkey: 'a' });
});

test('Shared with me: the title and picture as the builder last saved them, read with the credential; nothing when it no longer opens', async () => {
  const friend = await friendStandIn();
  const got = await peekSharedWorld({ friend, entry: { target: parseTarget(LIVE_WORLD) }, makeUrl: (b) => `blob:${b.size}` });
  assert.deepEqual(got, { title: 'Private test 1', poster: `blob:${JPEG.length}` });
  assert.ok(friend.log.includes('blob poster'));
  assert.equal(await peekSharedWorld({ friend: await friendStandIn({ refuse: 'SpaceNotFound' }), entry: { target: parseTarget(LIVE_WORLD) } }), null);
});

test('the friend’s side in app.js: each signed-in account that may read friends’ worlds is tried, the current one first; the world goes into Shared with me', () => {
  const src = readFileSync(fileURLToPath(new URL('../src/app.js', import.meta.url)), 'utf8');
  const fn = src.slice(src.indexOf('async function openPrivateWorld'), src.indexOf("addEventListener('message'"));
  assert.match(fn, /\[cur, \.\.\.auth\.list\(\)\.filter\(\(a\) => a\.did !== cur\?\.did\)\]/);
  assert.match(fn, /coversFriendWorlds/);
  assert.match(fn, /friend\.forget\(\)/);
  assert.match(fn, /rememberSharedWorld\(/);
  assert.match(fn, /PRIVATE_WORDS\.signin/, 'signed in, but every sign-in is from before private worlds');
});

test("the save sheet: a friend's Save in a shared private world says copies come later; nothing written (PW1, part D)", () => {
  const src = readFileSync(fileURLToPath(new URL('../src/world-save-ui.js', import.meta.url)), 'utf8');
  assert.match(src, /if \(origin && origin\.private && origin\.did !== account\.did\) return \{ kind: 'privatelater', from: origin \};/);
  assert.match(src, /Saving copies of private worlds comes later/);
  assert.match(src, /Nothing is saved into their world\./);
});
