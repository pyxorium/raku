// Raku's approvals as public records (claude/ship-captain-crew-plan.md, SC17, SC21, SC34): made from the built-in list,
// fitting their lexicon; the committed copy matches the list (a deploy fails when it doesn't); the publish and the check
// against a stand-in account server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { approvalRecords, promisesOf, readLexicon, readCopy, differences, runPublish, runCheck } from '../scripts/publish-approvals.mjs';
import { checkShape } from '../src/games/declared-game.js';
import { GAME_SAVES, APPROVALS } from '../src/config.js';

const LEX = readLexicon(), RECORDS = approvalRecords();
const promiseWords = LEX.defs.main.record.properties.promises.items.knownValues;

test('one record per game, saying only what is true of it (SC21): the ladder', () => {
  assert.deepEqual(Object.keys(RECORDS), Object.keys(GAME_SAVES));
  const v = (id) => RECORDS[id].versions[0];
  assert.deepEqual(Object.keys(v('cosmicjunkyard')), ['approvedAt'], 'no engine, no declaration');
  assert.deepEqual(Object.keys(v('prism')), ['engine', 'approvedAt'], 'an engine, no declaration');
  assert.deepEqual(Object.keys(v('contagion')), ['engine', 'declaration', 'lexicon', 'approvedAt']);
  const counts = Object.values(RECORDS).map((r) => r.promises.length);
  assert.deepEqual(counts, [2, 4, 6, 10], 'each game promises what the one before did, and more');
  for (const r of Object.values(RECORDS)) for (const p of r.promises) assert.ok(promiseWords.includes(p), p);
  const text = LEX.defs.main.record.properties.promises.description;
  for (const w of promiseWords) assert.ok(text.includes(`${w}: `), `${w} is explained in the lexicon`);
  assert.ok(!promisesOf({ ...GAME_SAVES.contagion, tellsPlayer: true }).includes('not-told-who-you-are'));
});

test('every record fits the lexicon', () => {
  const local = structuredClone(LEX);
  for (const p of [local.defs.main.record.properties]) for (const x of Object.values(p)) delete x.maxGraphemes;
  for (const [id, r] of Object.entries(RECORDS)) assert.equal(checkShape(local, r), null, id);
  assert.match(checkShape(local, { ...RECORDS.prism, extra: 1 }), /unknown field/);
});

test('a version with no approval date is an error; a withdrawn one stays listed, oldest first', () => {
  assert.throws(() => approvalRecords(GAME_SAVES, { approvedAt: {} }), /no approval date/);
  const old = { engine: 'bafkreiold', approvedAt: '2026-11-20T00:00:00.000Z', withdrawnAt: '2026-11-21T00:00:00.000Z' };
  const r = approvalRecords(GAME_SAVES, { withdrawn: { prism: [old] } });
  assert.deepEqual(r.prism.versions[0], old);
  assert.equal(r.prism.versions.length, 2);
});

test("the committed approvals-published.json matches Raku's built-in list (publish, then commit the copy)", () => {
  assert.deepEqual(differences(readCopy()), [], 'node scripts/publish-approvals.mjs, then commit approvals-published.json');
});

function server() {
  const repo = new Map(), posts = [];
  const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  const flip = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v);
  return { repo, posts, fetchImpl: async (url, init = {}) => {
    const u = new URL(url), q = u.searchParams;
    if (u.host === 'plc.directory') return json({ alsoKnownAs: ['at://thunderbird.cafe'], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.fakepds.net' }] });
    if (init.method === 'POST') posts.push(u.pathname);
    if (u.pathname.endsWith('createSession')) return json({ did: APPROVALS.did, accessJwt: 'jwt' });
    if (u.pathname.endsWith('putRecord')) { const b = JSON.parse(init.body); repo.set(`${b.collection}/${b.rkey}`, b.record); return json({ uri: `at://${b.repo}/${b.collection}/${b.rkey}`, cid: 'bafyreiapproval' }); }
    if (u.pathname.endsWith('getRecord')) { const v = repo.get(`${q.get('collection')}/${q.get('rkey')}`); return v ? json({ value: flip(v) }) : json({ error: 'RecordNotFound' }, 400); }
    if (u.pathname.endsWith('listRecords')) return json({ records: [...repo].filter(([k]) => k.startsWith(`${q.get('collection')}/`)).map(([k, value]) => ({ uri: `at://${APPROVALS.did}/${k}`, value: flip(value) })) });
    return json({}, 404);
  } };
}
const never = () => assert.fail('nothing to ask or write');

test('publishing: dry run writes nothing; then the lexicon and four records, a copy kept; the check passes and catches a change', async () => {
  const s = server(), quiet = () => {}, env = { BSKY_APP_PASSWORD: 'x' };
  let copy = {};
  const dry = await runPublish({ fetchImpl: s.fetchImpl, log: quiet, dryRun: true, readPublished: () => ({}), writePublished: never, ask: never, askHidden: never });
  assert.equal(dry.due.length, 5);
  assert.deepEqual(s.posts, []);
  const no = await runPublish({ fetchImpl: s.fetchImpl, log: quiet, env, readPublished: () => ({}), writePublished: never, ask: async () => 'n' });
  assert.equal(no.changed, false);
  assert.equal(s.repo.size, 0);
  await runPublish({ fetchImpl: s.fetchImpl, log: quiet, env, readPublished: () => copy, writePublished: (o) => { copy = structuredClone(o); }, ask: async () => 'y' });
  assert.equal(s.repo.size, 5);
  assert.deepEqual(differences(copy), []);
  assert.equal((await runPublish({ fetchImpl: s.fetchImpl, log: quiet, env: {}, readPublished: () => copy, writePublished: never, ask: never, askHidden: never })).changed, false);
  assert.equal((await runCheck({ fetchImpl: s.fetchImpl, log: quiet })).ok, true);
  // a new engine in Raku's list, not yet published: the test above would fail, and so does the check
  const changed = structuredClone(RECORDS); changed.prism.versions[0].engine = 'bafkreinew';
  assert.deepEqual(differences(copy, changed), ['prism (changed)']);
  assert.match((await runCheck({ fetchImpl: s.fetchImpl, log: quiet, records: changed })).problems[0], /prism: the live record differs/);
  s.repo.delete(`${APPROVALS.collection}/contagion`);
  assert.match((await runCheck({ fetchImpl: s.fetchImpl, log: quiet })).problems[0], /contagion: no live record/);
});
