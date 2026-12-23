import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccounts, createAuth, clientIdFor, isSignInReturn, cleanHandle, SignInNeeded } from '../src/auth.js';
import { SIGNIN, fullScope, RAKU_SCOPE, coversTable, coversLounge, coversRooms, coversPosts, coversHearts, coversComments, coversVotes, coversGame, coversRaku, readGrant, rakuSet, TABLES, ROOMS, GAME_SAVES, coversWorlds , coversSignposts} from '../src/config.js';

const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';

// The grant Bluesky handed back in the probe (claude/raku-write-posts-plan.md, "Build", Nov 8 2026), on two servers.
// The grant Bluesky handed back in the Nov 8 probe, with hearts' collection added as the set has it since Nov 11 (HT2), and
// Cosmic Junkyard's runs since Nov 19 (claude/cosmic-junkyard-v2-plan.md), comments since Dec 2026 (claude/raku-comments-plan.md, CM1), votes since Dec 20 2026 (claude/webquilt-view-patch-plan.md, PP1).
const PROBE = 'repo?collection=cafe.thunderbird.daisy.lounge&collection=cafe.thunderbird.daisy.match&collection=cafe.thunderbird.daisy.checkpoint&collection=cafe.thunderbird.sevenup.match&collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like&collection=cafe.thunderbird.tile.comment&collection=cafe.thunderbird.tile.vote&collection=cafe.thunderbird.cosmicjunkyard.run&collection=cafe.thunderbird.prism.game&collection=cafe.thunderbird.contagion.game&collection=cafe.thunderbird.shipcaptaincrew.game&collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost rpc?lxm=cafe.thunderbird.daisy.lounge.enter&lxm=cafe.thunderbird.rooms.join&aud=* atproto';

test('the permission (WP3): one set, "Raku", for every sign-in', () => {
  assert.equal(fullScope(), 'atproto include:cafe.thunderbird.authRaku');
  assert.equal(RAKU_SCOPE, fullScope());
  assert.deepEqual(rakuSet(), {
    repo: ['cafe.thunderbird.sevenup.match', 'cafe.thunderbird.daisy.match', 'cafe.thunderbird.daisy.checkpoint', 'cafe.thunderbird.daisy.lounge', 'cafe.thunderbird.tile.post', 'cafe.thunderbird.tile.like', 'cafe.thunderbird.tile.comment', 'cafe.thunderbird.tile.vote', 'cafe.thunderbird.cosmicjunkyard.run', 'cafe.thunderbird.prism.game', 'cafe.thunderbird.contagion.game', 'cafe.thunderbird.shipcaptaincrew.game', 'cafe.thunderbird.blocks.world', 'cafe.thunderbird.way.signpost'],
    rpc: ['cafe.thunderbird.daisy.lounge.enter', 'cafe.thunderbird.rooms.join'],
    // private worlds (Dec 12 2026, stage 1): the set's three space entries (test/publish-lexicons.test.mjs checks them
    // against the lexicon)
    space: [
      { spaceType: 'cafe.thunderbird.blocks.privateWorld', authority: 'self', collection: ['cafe.thunderbird.blocks.world', 'cafe.thunderbird.way.signpost', 'ing.dasl.masl'],
        action: ['read', 'create', 'update', 'delete'], manage: ['create', 'update', 'delete'] },
      { spaceType: 'cafe.thunderbird.blocks.privateWorld', authority: '*', action: ['read'] },
      { spaceType: 'cafe.thunderbird.blocks.worldIndex', authority: 'self', skey: 'self', collection: ['cafe.thunderbird.blocks.sharedWorldRef', 'cafe.thunderbird.blocks.worldRef'],
        action: ['read', 'create', 'update', 'delete'], manage: ['create', 'delete'] },
      // private tiles (part E1, E-11): the same three for tiles
      { spaceType: 'cafe.thunderbird.tile.privateTile', authority: 'self', collection: ['ing.dasl.masl'],
        action: ['read', 'create', 'update', 'delete'], manage: ['create', 'update', 'delete'] },
      { spaceType: 'cafe.thunderbird.tile.privateTile', authority: '*', action: ['read'] },
      { spaceType: 'cafe.thunderbird.tile.privateIndex', authority: 'self', skey: 'self', collection: ['cafe.thunderbird.tile.privateRef', 'cafe.thunderbird.tile.sharedRef'],
        action: ['read', 'create', 'update', 'delete'], manage: ['create', 'delete'] },
    ],
  });
});

test("reading a grant: every form a server writes, the probe's grouped form too", () => {
  assert.ok(coversRaku(PROBE));
  assert.ok(coversTable(PROBE, TABLES.sevenup) && coversTable(PROBE, TABLES.daisy) && coversLounge(PROBE, TABLES.daisy) && coversRooms(PROBE) && coversPosts(PROBE));
  assert.ok(coversRaku(RAKU_SCOPE), 'the set by name, before a server expands it');
  assert.ok(coversRaku('atproto repo:cafe.thunderbird.sevenup.match repo:cafe.thunderbird.daisy.match repo:cafe.thunderbird.daisy.checkpoint repo:cafe.thunderbird.daisy.lounge?action=create&action=delete repo:cafe.thunderbird.tile.post repo:cafe.thunderbird.tile.like repo:cafe.thunderbird.tile.comment repo:cafe.thunderbird.tile.vote repo:cafe.thunderbird.cosmicjunkyard.run repo:cafe.thunderbird.prism.game repo:cafe.thunderbird.contagion.game repo:cafe.thunderbird.shipcaptaincrew.game repo:cafe.thunderbird.blocks.world repo:cafe.thunderbird.way.signpost rpc:cafe.thunderbird.daisy.lounge.enter?aud=did:web:relay.daisy.thunderbird.cafe%23daisy_relay rpc:cafe.thunderbird.rooms.join?aud=*'), 'the colon forms');
  assert.ok(coversRaku('atproto repo:* rpc:*?aud=*'), 'wildcards');
  assert.ok(coversRaku('atproto transition:generic'), 'an old-style wide grant');
  assert.ok(!coversRaku('atproto include:cafe.thunderbird.daisy.authPlay'), 'a sign-in from before WP5');
  assert.ok(!coversRaku(PROBE.replace('&collection=cafe.thunderbird.tile.post', '')), 'no tile posts');
  assert.ok(!coversRaku(PROBE.replace('&collection=cafe.thunderbird.tile.like', '')), 'a sign-in from before hearts (HT14)');
  // comments (CM1): a sign-in from before comments still hearts and posts, but asks again before commenting
  const beforeComments = PROBE.replace('&collection=cafe.thunderbird.tile.comment', '');
  assert.ok(!coversRaku(beforeComments) && !coversComments(beforeComments), 'a sign-in from before comments');
  assert.ok(coversHearts(beforeComments) && coversPosts(beforeComments) && coversComments(PROBE));
  assert.ok(coversComments('atproto include:cafe.thunderbird.authRaku') && coversComments('atproto repo:cafe.thunderbird.tile.comment'));
  assert.ok(!coversComments('atproto repo:cafe.thunderbird.tile.comments'), 'exact names only');
  // votes in Article Polls (PP5): a sign-in from before votes still comments, hearts and posts, but asks again before voting
  const beforeVotes = PROBE.replace('&collection=cafe.thunderbird.tile.vote', '');
  assert.ok(!coversRaku(beforeVotes) && !coversVotes(beforeVotes), 'a sign-in from before votes');
  assert.ok(coversComments(beforeVotes) && coversHearts(beforeVotes) && coversPosts(beforeVotes) && coversVotes(PROBE));
  assert.ok(coversVotes('atproto include:cafe.thunderbird.authRaku') && coversVotes('atproto repo:cafe.thunderbird.tile.vote'));
  assert.ok(!coversVotes('atproto repo:cafe.thunderbird.tile.votes'), 'exact names only');
  assert.ok(!coversRaku(PROBE.replace('&collection=cafe.thunderbird.cosmicjunkyard.run', '')), 'a sign-in from before game runs');
  // Prism (claude/prism-tile-plan.md, P2): a sign-in from before Prism joined "Raku" still saves Cosmic Junkyard runs, but
  // not Prism games (one short Authorize first, as for game runs)
  const beforePrism = PROBE.replace('&collection=cafe.thunderbird.prism.game', '');
  assert.ok(!coversRaku(beforePrism), 'a sign-in from before Prism');
  assert.ok(!coversGame(beforePrism, GAME_SAVES.prism) && coversGame(PROBE, GAME_SAVES.prism));
  assert.ok(coversGame(beforePrism, GAME_SAVES.cosmicjunkyard), 'Cosmic Junkyard still saves with a sign-in from before Prism');
  // Contagion (claude/contagion-tile-plan.md, stage 4): likewise, a sign-in from before it joined approves "Raku" again
  const beforeContagion = PROBE.replace('&collection=cafe.thunderbird.contagion.game', '');
  assert.ok(!coversRaku(beforeContagion), 'a sign-in from before Contagion');
  assert.ok(!coversGame(beforeContagion, GAME_SAVES.contagion) && coversGame(PROBE, GAME_SAVES.contagion));
  assert.ok(coversGame(beforeContagion, GAME_SAVES.prism), 'Prism still saves with a sign-in from before Contagion');
  // block worlds (claude/classicube-round7-notes.md, W8 to W10): a sign-in from before worlds still does everything else
  const beforeWorlds = PROBE.replace('&collection=cafe.thunderbird.blocks.world', '');
  assert.ok(!coversRaku(beforeWorlds) && !coversWorlds(beforeWorlds), 'a sign-in from before worlds');
  assert.ok(coversWorlds(PROBE) && coversWorlds(RAKU_SCOPE) && coversGame(beforeWorlds, GAME_SAVES.contagion) && coversComments(beforeWorlds));
  assert.ok(!coversWorlds('atproto repo:cafe.thunderbird.blocks.worlds'), 'exact names only');
  // gateways' signposts (round 9, G5): a sign-in from before still saves worlds, but asks again before linking a gateway
  const beforeSignposts = PROBE.replace('&collection=cafe.thunderbird.way.signpost', '');
  assert.ok(!coversRaku(beforeSignposts) && !coversSignposts(beforeSignposts) && coversWorlds(beforeSignposts), 'a sign-in from before gateways');
  assert.ok(coversSignposts(PROBE) && coversSignposts(RAKU_SCOPE) && !coversSignposts('atproto repo:cafe.thunderbird.way.place'));
  assert.ok(!coversGame(PROBE.replace('&collection=cafe.thunderbird.cosmicjunkyard.run', ''), GAME_SAVES.cosmicjunkyard) && coversGame(PROBE, GAME_SAVES.cosmicjunkyard));
  assert.ok(coversPosts(PROBE.replace('&collection=cafe.thunderbird.cosmicjunkyard.run', '')) && coversHearts(PROBE.replace('&collection=cafe.thunderbird.cosmicjunkyard.run', '')), 'posts and hearts still work for a sign-in from before game runs');
  assert.ok(!coversPosts(PROBE.replace('&collection=cafe.thunderbird.tile.post', '')));
  assert.ok(!coversRaku(PROBE.replace('&lxm=cafe.thunderbird.rooms.join', '')), 'no rooms pass');
  assert.ok(!coversRaku(''), 'nothing');
  assert.ok(!coversRaku('atproto include:cafe.thunderbird.someoneElse'), 'a set Raku does not know counts for nothing');
  assert.ok(!coversTable('atproto repo?collection=cafe.thunderbird.sevenup.matches', TABLES.sevenup), 'exact names only');
  assert.ok(!coversRooms('atproto rpc?lxm=cafe.thunderbird.rooms.joined&aud=*'));
  assert.ok(!coversPosts('atproto repo:cafe.thunderbird.tile.posts'));
  // the older per-game forms still read correctly
  assert.ok(coversTable('atproto repo:cafe.thunderbird.sevenup.match', TABLES.sevenup));
  assert.ok(coversTable('atproto repo:cafe.thunderbird.sevenup.match?action=create&action=update', TABLES.sevenup));
  assert.ok(coversTable('atproto include:cafe.thunderbird.daisy.authPlay', TABLES.daisy));
  assert.ok(!coversTable('atproto repo:cafe.thunderbird.daisy.match', TABLES.sevenup));
  assert.ok(!coversTable('', TABLES.sevenup));
  assert.ok(coversLounge(`atproto ${TABLES.daisy.lounge.scope}`, TABLES.daisy));
  assert.ok(coversRooms(`atproto ${ROOMS.scope}`));
  const g = readGrant(PROBE);
  assert.deepEqual([...g.repo].sort(), [...rakuSet().repo].sort());
  assert.deepEqual([...g.rpc].sort(), [...rakuSet().rpc].sort());
});

test('on this computer a loopback sign-in back to 127.0.0.1; elsewhere the description file', () => {
  const local = clientIdFor({ hostname: '127.0.0.1', port: '5180' });
  assert.match(local, /^http:\/\/localhost\?redirect_uri=http%3A%2F%2F127\.0\.0\.1%3A5180%2F&scope=/);
  assert.ok(decodeURIComponent(local).endsWith(`scope=${fullScope()} blob:*/* repo:ing.dasl.masl?action=create`), "since worlds (W10): everything Raku may ask for (uploads of any type since E-10; the tile record since the Wheel)");
  assert.equal(clientIdFor({ hostname: 'raku.lexicographer.space', port: '' }), SIGNIN.clientId);
});

test('a sign-in return is told apart from Raku\'s own tabs in the address', () => {
  assert.ok(isSignInReturn({ search: '', hash: '#state=abc&iss=https%3A%2F%2Fbsky.social&code=xyz' }));
  assert.ok(isSignInReturn({ search: '?state=abc&error=access_denied', hash: '' }));
  assert.ok(!isSignInReturn({ search: '', hash: '#t=raku%3Atable%2Fdaisy&a=0' }));
  assert.ok(!isSignInReturn({ search: '?loader=x', hash: '' }));
});

test('what someone types to sign in', () => {
  assert.equal(cleanHandle(' @Thunderbird.Cafe '), 'thunderbird.cafe');
  assert.equal(cleanHandle(A), A);
  assert.equal(cleanHandle('nodots'), null);
  assert.equal(cleanHandle('https://bsky.social'), null);
  assert.equal(cleanHandle(''), null);
});

test('accounts on this browser: several, one current; Always per account and game', () => {
  const s = memStore();
  const acc = createAccounts(s);
  assert.equal(acc.current(), null);
  acc.add(A, 'a.example'); acc.setCurrent(A);
  acc.add(B, 'b.example'); acc.setCurrent(B);
  assert.deepEqual(acc.list().map((a) => a.did), [B, A]);
  assert.equal(acc.current(), B);
  assert.ok(acc.setAlways(B, 'daisy', true));
  assert.ok(acc.hasAlways(B, 'daisy') && !acc.hasAlways(B, 'sevenup') && !acc.hasAlways(A, 'daisy'));
  assert.deepEqual(acc.alwaysList(), [{ did: B, tableId: 'daisy' }]);
  acc.remove(B);
  assert.equal(acc.current(), A, 'signing out the current account moves to the next');
  assert.ok(!acc.hasAlways(B, 'daisy'), "a signed-out account's Always choices go with it");
  s.setItem(SIGNIN.accountsKey, '{not json');
  assert.deepEqual(createAccounts(s).list(), [], 'a broken entry reads as none');
  assert.deepEqual(createAccounts(null).list(), [], 'no storage at all: nothing remembered, nothing breaks');
});

// A stand-in for the library: sessions with a token scope, popups, restore, revoke.
function fakeLib({ grant = (scope) => scope, callback = null, inWindow = false } = {}) {
  class LoginContinuedInParentWindowError extends Error {}
  const calls = [];
  const store = new Map();
  const session = (did, scope) => ({
    did, scope,
    getTokenInfo: async () => ({ scope: grant(scope) }),
    fetchHandler: async (path, init) => {
      if (path.startsWith('/xrpc/com.atproto.server.getServiceAuth')) {     // the lounge's pass (step 5b)
        calls.push({ did, path });
        return new Response(JSON.stringify({ token: `pass:${did}` }), { status: 200 });
      }
      calls.push({ did, path, body: JSON.parse(init.body) });
      if (store.get(did)?.expired) return new Response(JSON.stringify({ error: 'InvalidToken' }), { status: 401 });
      return new Response(JSON.stringify({ uri: `at://${did}/x/${JSON.parse(init.body).rkey}`, cid: 'bafy' }), { status: 200 });
    },
  });
  const client = {
    async init() { if (inWindow) throw new LoginContinuedInParentWindowError(); return callback ? { session: session(callback.did, callback.scope), state: callback.state } : undefined; },
    async signInPopup(input, opts) { calls.push({ popup: input, scope: opts.scope }); const did = input === 'b.example' ? B : A; const s = session(did, opts.scope); store.set(did, s); return s; },
    async signInRedirect(input, opts) { calls.push({ redirect: input, scope: opts.scope, state: opts.state }); },
    async restore(did) { if (!store.has(did) || store.get(did).gone) throw new Error('no session'); return store.get(did); },
    async revoke(did) { calls.push({ revoke: did }); store.delete(did); },
  };
  return { lib: { BrowserOAuthClient: { load: async (o) => { calls.push({ load: o }); return client; } }, LoginContinuedInParentWindowError }, calls, store };
}
const handleFor = async (did) => ({ [A]: 'a.example', [B]: 'b.example' })[did];

test('signing in, whatever for, asks for the one set; the probe-shaped grant covers every game, the lounge, rooms and posts', async () => {
  const f = fakeLib({ grant: (scope) => (scope === RAKU_SCOPE ? PROBE : scope) });
  const auth = createAuth(async () => f.lib, { storage: memStore(), loc: { hostname: 'raku.lexicographer.space', port: '' }, handleFor });
  assert.deepEqual(await auth.start(), {});
  assert.equal(f.calls[0].load.clientId, SIGNIN.clientId);
  for (const scope of [auth.scopeFor(null, 'daisy'), auth.scopeFor(A, 'sevenup'), auth.scopeFor(null, null), auth.loungeScopeFor(null, 'daisy'), auth.roomsScopeFor(null)]) assert.equal(scope, RAKU_SCOPE);
  const did = await auth.signIn('a.example', auth.scopeFor(auth.didForHandle('a.example'), 'daisy'));
  assert.equal(did, A);
  assert.equal(auth.current().handle, 'a.example');
  assert.ok(auth.covers(A, 'daisy') && auth.covers(A, 'sevenup') && auth.coversLounge(A, 'daisy') && auth.coversRooms(A) && auth.coversPosts(A) && auth.coversAll(A));
  assert.ok(f.calls.filter((c) => c.popup).every((c) => c.scope === RAKU_SCOPE), 'every window asked for the one set');
  await auth.signIn('b.example', auth.scopeFor(null, null));
  assert.equal(auth.current().did, B, 'the newest sign-in is current');
  assert.deepEqual(auth.list().map((a) => [a.handle, a.current]), [['b.example', true], ['a.example', false]]);
  auth.switchTo(A);
  assert.equal(auth.current().did, A, 'switching needs no window');
});

test('a grant missing something (refused, or older) is told apart, so Raku asks for "Raku" again', async () => {
  const f = fakeLib({ grant: () => 'atproto include:cafe.thunderbird.daisy.authPlay' });
  const auth = createAuth(async () => f.lib, { storage: memStore(), loc: { hostname: 'raku.lexicographer.space', port: '' }, handleFor });
  await auth.start();
  await auth.signIn('a.example', RAKU_SCOPE);
  assert.ok(auth.covers(A, 'daisy'));
  assert.ok(!auth.coversPosts(A) && !auth.coversAll(A) && !auth.coversRooms(A));
});

test('saving: the record goes to the account\'s own repo; a sign-in that ran out says so', async () => {
  const f = fakeLib();
  const auth = createAuth(async () => f.lib, { storage: memStore(), loc: { hostname: '127.0.0.1', port: '5180' }, handleFor });
  await auth.start();
  await auth.signIn('a.example', auth.scopeFor(null, 'sevenup'));
  const r = await auth.putRecord(A, { collection: 'cafe.thunderbird.sevenup.match', rkey: '3my27cwible2m', record: { x: 1 } });
  assert.equal(r.uri, `at://${A}/x/3my27cwible2m`);
  const sent = f.calls.find((c) => c.path);
  assert.deepEqual(sent.body, { repo: A, collection: 'cafe.thunderbird.sevenup.match', rkey: '3my27cwible2m', record: { x: 1 } });
  f.store.get(A).expired = true;
  await assert.rejects(auth.putRecord(A, { collection: 'c', rkey: 'k', record: {} }), SignInNeeded);
  assert.equal(auth.current(), null, 'forgotten on this browser');
});

test('the end of a sign-in: in the small window, and back in this tab', async () => {
  const w = fakeLib({ inWindow: true });
  const inWindow = createAuth(async () => w.lib, { storage: memStore(), loc: { hostname: '127.0.0.1', port: '5180' } });
  assert.deepEqual(await inWindow.start(), { finishedInWindow: true });
  const back = fakeLib({ callback: { did: B, scope: RAKU_SCOPE, state: 'save' } });
  const auth = createAuth(async () => back.lib, { storage: memStore(), loc: { hostname: '127.0.0.1', port: '5180' }, handleFor });
  assert.deepEqual(await auth.start(), { returned: { did: B, state: 'save' } });
  assert.equal(auth.current().handle, 'b.example');
  assert.ok(auth.covers(B, 'daisy'));
});

test('signing out revokes the sign-in and forgets the account', async () => {
  const f = fakeLib();
  const storage = memStore();
  const auth = createAuth(async () => f.lib, { storage, loc: { hostname: '127.0.0.1', port: '5180' }, handleFor });
  await auth.start();
  await auth.signIn('a.example', 'atproto');
  auth.accounts.setAlways(A, 'daisy', true);
  await auth.signOut(A);
  assert.ok(f.calls.some((c) => c.revoke === A));
  assert.equal(auth.list().length, 0);
  assert.ok(!auth.accounts.hasAlways(A, 'daisy'));
});

test('a library that fails to load: browsing is untouched, signing in says so', async () => {
  const auth = createAuth(async () => { throw new Error('offline'); }, { storage: memStore(), loc: { hostname: '127.0.0.1', port: '5180' } });
  const orig = console.error; console.error = () => {};
  const r = await auth.start();
  console.error = orig;
  assert.ok(r.error);
  await assert.rejects(auth.signIn('a.example', 'atproto'), /still getting ready|isn't working/);
});

test("Daisy's lounge (step 5b): covered by the one set; the relay pass from the account's server", async () => {
  const f = fakeLib({ grant: () => PROBE });
  const auth = createAuth(async () => f.lib, { storage: memStore(), loc: { hostname: 'raku.lexicographer.space', port: '' }, handleFor });
  await auth.start();
  const L = TABLES.daisy.lounge;
  assert.equal(auth.loungeScopeFor(null, 'daisy'), RAKU_SCOPE);
  await auth.signIn('a.example', auth.loungeScopeFor(null, 'daisy'));
  assert.ok(auth.coversLounge(A, 'daisy') && auth.covers(A, 'daisy') && auth.covers(A, 'sevenup'));
  const pass = await auth.getPass(A, 'daisy');
  assert.equal(pass, `pass:${A}`);
  const call = f.calls.find((c) => c.path && c.path.startsWith('/xrpc/com.atproto.server.getServiceAuth'));
  const q = new URLSearchParams(call.path.split('?')[1]);
  assert.equal(q.get('aud'), 'did:web:relay.daisy.thunderbird.cafe#daisy_relay', 'the pass is still addressed to the exact relay (WP4)');
  assert.equal(q.get('lxm'), 'cafe.thunderbird.daisy.lounge.enter');
  assert.ok(Number(q.get('exp')) - Date.now() / 1000 <= 61, 'good for a minute');
  assert.ok(coversLounge(`atproto repo:${L.collection} rpc:${L.enter}?aud=did:web:relay.daisy.thunderbird.cafe%23daisy_relay`, TABLES.daisy));
  assert.ok(!coversLounge(`atproto repo:${L.collection}`, TABLES.daisy), 'the record alone is not enough: the pass is needed too');
  assert.ok(!coversLounge(`atproto ${L.scope}`, TABLES.sevenup), 'Seven-Up has no lounge');
});

test('rooms (rooms step 1, RR4): covered by the one set; the pass is for the rooms relay', async () => {
  const f = fakeLib({ grant: () => PROBE });
  const auth = createAuth(async () => f.lib, { storage: memStore(), loc: { hostname: 'raku.lexicographer.space', port: '' }, handleFor });
  await auth.start();
  assert.equal(auth.roomsScopeFor(null), RAKU_SCOPE);
  await auth.signIn('a.example', auth.roomsScopeFor(null));
  assert.ok(auth.coversRooms(A) && auth.covers(A, 'daisy'));
  assert.equal(await auth.getRoomPass(A), `pass:${A}`);
  const q = new URLSearchParams(f.calls.find((c) => c.path?.startsWith('/xrpc/com.atproto.server.getServiceAuth')).path.split('?')[1]);
  assert.equal(q.get('aud'), 'did:web:relay.rooms.thunderbird.cafe#rooms_relay');
  assert.equal(q.get('lxm'), 'cafe.thunderbird.rooms.join');
  assert.ok(Number(q.get('exp')) - Date.now() / 1000 <= 61, 'a minute at most');
});
