// Raku's one permission set and its publish script (claude/raku-write-posts-plan.md, WP3 to WP7), against a stand-in
// account server. Adapted from tile-posts' test/publish-lexicons.test.mjs (Nov 8 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runPublish, readLexicons, ACCOUNT, SCHEMA, PUBLISHED_FILE } from '../scripts/publish-lexicons.mjs';
import { TABLES, ROOMS, GAME_SAVES, WORLDS, GATEWAY_SIGNPOSTS, rakuSet, coversRaku, coversWorlds, coversSignposts } from '../src/config.js';
import { POST_COLLECTION } from '../src/tile-posts.js';
import { HEART_COLLECTION } from '../src/hearts.js';
import { COMMENT_COLLECTION } from '../src/comments.js';
import { VOTES } from '../src/config.js';

const PDS = 'https://fibercap.us-west.host.bsky.network';
const ID = 'cafe.thunderbird.authRaku';

test('the set: "Raku", the wording agreed (WP6; hearts added HT15; game runs, Nov 19 2026; comments, Dec 2026; block worlds, Dec 2026; private worlds, Dec 2026; private tiles, Dec 13 2026; votes in Article Polls, Dec 20 2026), repo, rpc and space, no wildcard collections or methods', () => {
  const [l, ...more] = readLexicons();
  assert.equal(more.length, 0);
  assert.equal(l.id, ID);
  const m = l.defs.main;
  assert.equal(m.type, 'permission-set');
  assert.equal(m.title, 'Raku');
  assert.equal(m.detail, 'Lets Raku save your match results, paused matches and game runs, your block worlds (public or private, and where their gateways lead) and your private tiles, open private worlds and tiles friends share with you, show you in rooms and game lounges, post tiles from your account, heart and comment on tile posts, and vote in polls in articles.');
  assert.deepEqual(m.permissions.map((p) => p.resource), ['repo', 'rpc', 'space', 'space', 'space', 'space', 'space', 'space']);
  for (const p of m.permissions) {
    assert.equal(p.type, 'permission');
    for (const v of [...(p.collection || []), ...(p.lxm || [])]) assert.ok(!v.includes('*'), `${v}: no wildcards in a set`);
    // repo and rpc: our own names only. space: the space type must be ours (a PDS silently drops one that isn't);
    // the collections inside may be anyone's (ing.dasl.masl).
    for (const v of p.resource === 'space' ? [p.spaceType] : [...(p.collection || []), ...(p.lxm || [])]) {
      assert.ok(v.startsWith('cafe.thunderbird.'), `${v}: inside the set's own namespace`);
    }
  }
});

// Private worlds (claude/blocks-private-worlds-notes.md, PW1 to PW9; stage 1). The space types are published from
// C:\thunderbird-cafe\thunderbird-blocks\lexicons (before this set); Raku's code learns them in stage 2, so they're
// written out here rather than read from config.js.
const WORLD_SPACE = 'cafe.thunderbird.blocks.privateWorld';
const INDEX_SPACE = 'cafe.thunderbird.blocks.worldIndex';
test('private worlds: your own (save, share, delete; worlds, gateways, a tile), a friend\'s (read only), your own list (key self)', () => {
  const spaces = readLexicons()[0].defs.main.permissions.filter((p) => p.resource === 'space');
  const own = spaces.filter((p) => p.spaceType === WORLD_SPACE && p.authority === 'self');
  const others = spaces.filter((p) => p.spaceType === WORLD_SPACE && p.authority === '*');
  const index = spaces.filter((p) => p.spaceType === INDEX_SPACE);
  assert.deepEqual([own.length, others.length, index.length], [1, 1, 1]);
  // PW1, PW5, PW8: in your own private worlds, the world, its gateways' signposts and a tile; making one, changing who's
  // in it (Share box) and deleting it. Collections listed rather than left to the space type's defaults.
  assert.deepEqual(own[0].collection, ['cafe.thunderbird.blocks.world', 'cafe.thunderbird.way.signpost', 'ing.dasl.masl']);
  assert.deepEqual(own[0].action, ['read', 'create', 'update', 'delete']);
  assert.deepEqual(own[0].manage, ['create', 'update', 'delete']);
  assert.equal(own[0].skey, undefined, 'any world of yours');
  // PW1, PW9: worlds others share with you are read only: no collections, no writes, no managing
  assert.deepEqual(others[0].action, ['read']);
  for (const k of ['collection', 'manage', 'skey']) assert.equal(others[0][k], undefined, k);
  // PW2, PW9: the one list per account, only your own
  assert.equal(index[0].authority, 'self');
  assert.equal(index[0].skey, 'self');
  assert.deepEqual(index[0].collection, ['cafe.thunderbird.blocks.sharedWorldRef', 'cafe.thunderbird.blocks.worldRef']);
  assert.deepEqual(index[0].action, ['read', 'create', 'update', 'delete']);
  assert.deepEqual(index[0].manage, ['create', 'delete'], 'a personal space: made once, never members to change');
});

// Private tiles (part E1, E-11): their own space types (published from pyxorium/tile-posts, before this set), the same
// three entries as private worlds'. Written out here rather than read from config.js, as the worlds' are.
const TILE_SPACE = 'cafe.thunderbird.tile.privateTile';
const TILE_INDEX = 'cafe.thunderbird.tile.privateIndex';
test("private tiles: your own (make, share, delete; the tile), a friend's (read only), your own list (key self)", () => {
  const spaces = readLexicons()[0].defs.main.permissions.filter((p) => p.resource === 'space');
  const own = spaces.filter((p) => p.spaceType === TILE_SPACE && p.authority === 'self');
  const others = spaces.filter((p) => p.spaceType === TILE_SPACE && p.authority === '*');
  const index = spaces.filter((p) => p.spaceType === TILE_INDEX);
  assert.deepEqual([own.length, others.length, index.length], [1, 1, 1]);
  assert.deepEqual(own[0].collection, ['ing.dasl.masl']);
  assert.deepEqual(own[0].action, ['read', 'create', 'update', 'delete']);
  assert.deepEqual(own[0].manage, ['create', 'update', 'delete']);
  assert.equal(own[0].skey, undefined, 'any tile of yours');
  assert.deepEqual(others[0].action, ['read']);
  for (const k of ['collection', 'manage', 'skey']) assert.equal(others[0][k], undefined, k);
  assert.equal(index[0].authority, 'self');
  assert.equal(index[0].skey, 'self');
  assert.deepEqual(index[0].collection, ['cafe.thunderbird.tile.privateRef', 'cafe.thunderbird.tile.sharedRef']);
  assert.deepEqual(index[0].manage, ['create', 'delete']);
  // the same entries as config.js's rakuSet() (Raku reads a grant by them)
  const set = rakuSet().space.filter((p) => p.spaceType.startsWith('cafe.thunderbird.tile.'));
  assert.deepEqual(set, [own[0], others[0], index[0]].map(({ type, resource, ...rest }) => rest));
});

test("today's Raku reads a grant from the grown set as before: the space permissions are passed over, everything else still covered", () => {
  // the expanded form an account's server hands back (checked Dec 12 2026 with @atproto/oauth-scopes 0.6.0)
  const granted = ['repo?' + rakuSet().repo.map((c) => `collection=${c}`).join('&'), 'rpc?' + rakuSet().rpc.map((x) => `lxm=${x}`).join('&') + '&aud=*',
    `space:${WORLD_SPACE}?collection=cafe.thunderbird.blocks.world&collection=cafe.thunderbird.way.signpost&collection=ing.dasl.masl&manage=create&manage=update&manage=delete`,
    `space:${WORLD_SPACE}?authority=*&action=read`,
    `space:${INDEX_SPACE}?skey=self&collection=cafe.thunderbird.blocks.sharedWorldRef&collection=cafe.thunderbird.blocks.worldRef&manage=create&manage=delete`].join(' ');
  assert.equal(coversRaku(granted), true);
  assert.equal(coversWorlds(granted), true);
  assert.equal(coversSignposts(granted), true);
});

test("the set covers exactly what Raku writes and asks passes for (config.js), and nothing more", () => {
  const m = readLexicons()[0].defs.main;
  const repo = m.permissions.find((p) => p.resource === 'repo');
  const rpc = m.permissions.find((p) => p.resource === 'rpc');
  const lounges = Object.values(TABLES).filter((t) => t.lounge);
  assert.deepEqual([...repo.collection].sort(), [...Object.values(TABLES).flatMap((t) => [t.collection, ...(t.checkpoint ? [t.checkpoint.collection] : [])]), ...lounges.map((t) => t.lounge.collection), POST_COLLECTION, HEART_COLLECTION, COMMENT_COLLECTION, VOTES.collection,
    ...Object.values(GAME_SAVES).map((g) => g.collection), WORLDS.collection, GATEWAY_SIGNPOSTS].sort());
  assert.deepEqual([...rpc.lxm].sort(), [...lounges.map((t) => t.lounge.enter), ROOMS.join].sort());
  // and the same lists config.js reads a grant against
  assert.deepEqual([...repo.collection].sort(), [...rakuSet().repo].sort());
  assert.deepEqual([...rpc.lxm].sort(), [...rakuSet().rpc].sort());
  // WP4: one include for two relays, so any audience (the passes are still asked for each exact relay)
  assert.equal(rpc.aud, '*');
  assert.equal(rpc.inheritAud, undefined);
});

function server({ password = 'abcd-efgh-ijkl-mnop', sessionDid = ACCOUNT, mangle = false } = {}) {
  const repo = new Map();
  const calls = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ path: u.pathname, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null, auth: init.headers?.Authorization });
    if (u.host === 'plc.directory') return json({ id: ACCOUNT, alsoKnownAs: ['at://thunderbird.cafe'], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] });
    if (u.pathname.endsWith('createSession')) {
      const b = JSON.parse(init.body);
      if (b.password !== password) return json({ error: 'AuthenticationRequired', message: 'Invalid identifier or password' }, 401);
      return json({ did: sessionDid, accessJwt: 'jwt' });
    }
    if (u.pathname.endsWith('putRecord')) {
      const b = JSON.parse(init.body);
      repo.set(`${b.collection}/${b.rkey}`, mangle ? { ...b.record, defs: {} } : b.record);
      return json({ uri: `at://${b.repo}/${b.collection}/${b.rkey}`, cid: 'bafyreilexicon' });
    }
    if (u.pathname.endsWith('getRecord')) {
      const v = repo.get(`${u.searchParams.get('collection')}/${u.searchParams.get('rkey')}`);
      if (!v) return json({ error: 'RecordNotFound' }, 400);
      return json({ uri: 'x', cid: 'bafyreilexicon', value: Object.fromEntries(Object.entries(v).reverse()) });
    }
    return json({ error: 'NotFound' }, 404);
  };
  return { fetchImpl, calls, repo };
}
const quiet = () => {};

test('a dry run shows what would be published and writes nothing', async () => {
  const s = server();
  let wrote = false;
  const r = await runPublish({ fetchImpl: s.fetchImpl, log: quiet, dryRun: true, env: {}, readPublished: () => ({}), writePublished: () => { wrote = true; },
    ask: () => assert.fail('no questions in a dry run'), askHidden: () => assert.fail('no password in a dry run') });
  assert.deepEqual(r.due, [ID]);
  assert.equal(wrote, false);
  assert.ok(!s.calls.some((c) => c.method === 'POST'));
});

test('publishing: one record keyed by the NSID, read back, lexicons-published.json written, the TXT reminder', async () => {
  const s = server();
  let saved = null;
  const lines = [];
  const r = await runPublish({ fetchImpl: s.fetchImpl, log: (l) => lines.push(l), env: { BSKY_APP_PASSWORD: 'abcd-efgh-ijkl-mnop' }, readPublished: () => ({}),
    writePublished: (o) => { saved = o; }, ask: async () => 'y', askHidden: () => assert.fail('the password came from the environment'), now: () => '2026-11-08T12:00:00.000Z' });
  assert.equal(r.changed, true);
  const put = s.calls.find((c) => c.path.endsWith('putRecord'));
  assert.deepEqual([put.body.collection, put.body.rkey, put.body.repo, put.body.record.$type, put.auth], [SCHEMA, ID, ACCOUNT, SCHEMA, 'Bearer jwt']);
  const entry = saved.lexicons[ID];
  assert.equal(entry.uri, `at://${ACCOUNT}/${SCHEMA}/${ID}`);
  assert.equal(entry.text, JSON.stringify(readLexicons()[0]));
  assert.ok(lines.some((l) => l.includes('TXT record _lexicon ')), 'it reminds about the TXT record');

  const r2 = await runPublish({ fetchImpl: server().fetchImpl, log: quiet, env: {}, readPublished: () => saved, writePublished: () => assert.fail('nothing to write'),
    ask: () => assert.fail('nothing to ask'), askHidden: () => assert.fail('nothing to ask') });
  assert.equal(r2.changed, false);
  const old = { lexicons: { [ID]: { ...entry, text: '{"old":1}' } } };
  const r3 = await runPublish({ fetchImpl: server().fetchImpl, log: quiet, dryRun: true, env: {}, readPublished: () => old, ask: quiet, askHidden: quiet });
  assert.deepEqual(r3.due, [ID]);
});

test('the password asked for (hidden) when the environment has none; "no" stops before writing', async () => {
  const s = server();
  let asked = 0;
  const r = await runPublish({ fetchImpl: s.fetchImpl, log: quiet, env: {}, readPublished: () => ({}), writePublished: () => assert.fail('stopped'),
    askHidden: async () => { asked++; return 'abcd-efgh-ijkl-mnop'; }, ask: async () => 'n' });
  assert.equal(asked, 1);
  assert.equal(r.changed, false);
  assert.ok(!s.calls.some((c) => c.path.endsWith('putRecord')));
});

test("another account's app password, or a record that doesn't read back, stops it", async () => {
  await assert.rejects(runPublish({ fetchImpl: server({ sessionDid: 'did:plc:someoneelseaaaaaaaaaaaaa' }).fetchImpl, log: quiet, env: { BSKY_APP_PASSWORD: 'abcd-efgh-ijkl-mnop' },
    readPublished: () => ({}), writePublished: () => {}, ask: async () => 'y', askHidden: quiet }), /different account/);
  await assert.rejects(runPublish({ fetchImpl: server({ mangle: true }).fetchImpl, log: quiet, env: { BSKY_APP_PASSWORD: 'abcd-efgh-ijkl-mnop' },
    readPublished: () => ({}), writePublished: () => {}, ask: async () => 'y', askHidden: quiet }), /didn't read back/);
  await assert.rejects(runPublish({ fetchImpl: server().fetchImpl, log: quiet, env: { BSKY_APP_PASSWORD: 'wrong' },
    readPublished: () => ({}), writePublished: () => {}, ask: async () => 'y', askHidden: quiet }), /Invalid identifier or password/);
});

test('the committed lexicons-published.json matches the set on disk: nothing due (publish, then commit the record)', async () => {
  const committed = JSON.parse(readFileSync(PUBLISHED_FILE, 'utf8'));
  const r = await runPublish({ fetchImpl: server().fetchImpl, log: () => {}, dryRun: true, env: {}, readPublished: () => committed, ask: () => {}, askHidden: () => {} });
  assert.deepEqual(r.due, [], 'the set changed since it was last published: publish it, then commit lexicons-published.json');
  assert.ok(committed.lexicons[ID].text.includes(HEART_COLLECTION), 'the published set includes hearts (HT2)');
  assert.ok(committed.lexicons[ID].text.includes(COMMENT_COLLECTION), 'the published set includes comments (CM1)');
  assert.ok(committed.lexicons[ID].text.includes(VOTES.collection), 'the published set includes votes (PP1)');
});

test('hearts (HT2): a set published before hearts is due again', async () => {
  const committed = JSON.parse(readFileSync(PUBLISHED_FILE, 'utf8'));
  const before = structuredClone(committed);
  before.lexicons[ID].text = before.lexicons[ID].text.replace(`,"${HEART_COLLECTION}"`, "");
  assert.notEqual(before.lexicons[ID].text, committed.lexicons[ID].text);
  const r = await runPublish({ fetchImpl: server().fetchImpl, log: () => {}, dryRun: true, env: {}, readPublished: () => before, ask: () => {}, askHidden: () => {} });
  assert.deepEqual(r.due, [ID]);
});

test('comments (CM1): a set published before comments is due again', async () => {
  const committed = JSON.parse(readFileSync(PUBLISHED_FILE, 'utf8'));
  const before = structuredClone(committed);
  before.lexicons[ID].text = before.lexicons[ID].text.replace(`,"${COMMENT_COLLECTION}"`, '').replace('hearting and commenting on tile posts', 'hearting tile posts').replace('heart and comment on tile posts', 'heart tile posts');
  assert.notEqual(before.lexicons[ID].text, committed.lexicons[ID].text);
  assert.ok(!before.lexicons[ID].text.includes(COMMENT_COLLECTION));
  const r = await runPublish({ fetchImpl: server().fetchImpl, log: () => {}, dryRun: true, env: {}, readPublished: () => before, ask: () => {}, askHidden: () => {} });
  assert.deepEqual(r.due, [ID]);
});

test('votes (PP1): the set holds cafe.thunderbird.tile.vote and says so; a set published before votes is due again', async () => {
  const m = readLexicons()[0].defs.main;
  assert.ok(m.permissions.find((p) => p.resource === 'repo').collection.includes('cafe.thunderbird.tile.vote'));
  assert.equal(VOTES.collection, 'cafe.thunderbird.tile.vote');
  assert.ok(rakuSet().repo.includes(VOTES.collection));
  const committed = JSON.parse(readFileSync(PUBLISHED_FILE, 'utf8'));
  const before = structuredClone(committed);
  before.lexicons[ID].text = before.lexicons[ID].text.replace(`,"${VOTES.collection}"`, '').replace(', and voting in polls in articles', '').replace(', and vote in polls in articles', '');
  assert.ok(!before.lexicons[ID].text.includes(VOTES.collection));
  const r = await runPublish({ fetchImpl: server().fetchImpl, log: () => {}, dryRun: true, env: {}, readPublished: () => before, ask: () => {}, askHidden: () => {} });
  assert.deepEqual(r.due, [ID]);
});

test('private worlds (PW1 to PW9): a set published before them is due again', async () => {
  const committed = JSON.parse(readFileSync(PUBLISHED_FILE, 'utf8'));
  const before = structuredClone(committed);
  const l = JSON.parse(before.lexicons[ID].text);
  l.defs.main.permissions = l.defs.main.permissions.filter((p) => p.resource !== 'space');
  before.lexicons[ID].text = JSON.stringify(l);
  const r = await runPublish({ fetchImpl: server().fetchImpl, log: () => {}, dryRun: true, env: {}, readPublished: () => before, ask: () => {}, askHidden: () => {} });
  assert.deepEqual(r.due, [ID]);
});
