// Votes in Article Polls (claude/webquilt-view-patch-plan.md, round 3, PP1 to PP12): the record, the fingerprint and the
// record key, which patch may vote, the polls' places, counting, and saving yours.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createVotes, readVote, buildVoteRecord, readPoll, fingerprint, voteKey, articlePoll, pollPlaces, patchesInOrder, isArticleUri,
  VoteError, VOTE_COLLECTION } from '../src/votes.js';
import { VOTES, coversVotes, rakuSet, SIGNIN_PROMISE, PERMISSION_LINE } from '../src/config.js';
import { quiltBlocks } from '../src/webquilt.js';
import { SignInNeeded } from '../src/auth.js';

const CAFE = 'did:plc:6vxjigxrqizmbo56gojxico3';
const A = 'did:plc:rqbqpaaluty5v47jwciowpik';
const B = 'did:plc:ro563p5faldqu44apudq44k4';
const H = 'did:plc:hiddenaaaaaaaaaaaaaaaaaa';
const ME = 'did:plc:joer5rzmwgec3dkr4srfmq45';
const POST = 'at://did:plc:ro563p5faldqu44apudq44k4/site.standard.document/3n4ztsdzomr7l';
const CID = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const TEA = { question: 'Tea or coffee?', explanation: 'For the café\'s winter menu.', choices: ['Tea', 'Coffee', 'Both'] };

test('the record: the vote lexicon\'s collection, in the "Raku" set; old sign-ins don\'t cover it; the words name voting', () => {
  assert.equal(VOTE_COLLECTION, 'cafe.thunderbird.tile.vote');
  assert.ok(rakuSet().repo.includes(VOTE_COLLECTION));
  assert.ok(coversVotes('atproto repo:cafe.thunderbird.tile.vote') && !coversVotes('atproto repo:cafe.thunderbird.tile.like'));
  assert.match(SIGNIN_PROMISE, /vote in polls in articles\.$/);
  assert.match(PERMISSION_LINE, /voting in polls in articles$/);
  assert.equal(VOTES.author, CAFE, 'thunderbird.cafe');
});

test('the fingerprint and record key: the worked example in tile-posts\' README (another app can check its own)', async () => {
  const fp = await fingerprint(readPoll(TEA));
  assert.equal(fp, 'd461fe4803bdf5644b1f83cd1ba5d5b0');
  assert.equal(await voteKey(POST, 1, fp), 'a5de30f5b4c31b677060951e81f598c9');
  // a missing explanation is empty text; any change to the words starts afresh; Closed isn't part of it
  assert.notEqual(await fingerprint(readPoll({ ...TEA, explanation: undefined })), fp);
  assert.notEqual(await fingerprint(readPoll({ ...TEA, choices: ['Tea', 'Coffee', 'Both '] })), fp, 'exactly as stored, no trimming');
  assert.equal(await fingerprint(readPoll({ ...TEA, closed: true })), fp);
  assert.notEqual(await voteKey(POST, 2, fp), await voteKey(POST, 1, fp), 'the second poll has its own key');
});

test('readPoll: as the patch reads it; ready means a question and 2 to 6 choices, each with something in it', () => {
  assert.deepEqual(readPoll(TEA), { ...TEA, closed: false, ready: true });
  for (const a of [{}, null, { question: 'Q', choices: ['A'] }, { question: ' ', choices: ['A', 'B'] }, { question: 'Q', choices: ['A', ''] },
    { question: 'Q', choices: ['A', 3] }, { question: 'Q', choices: Array(7).fill('x') }, { question: 'Q'.repeat(1401), choices: ['A', 'B'] }]) {
    assert.equal(readPoll(a).ready, false, JSON.stringify(a)?.slice(0, 60));
  }
  assert.equal(readPoll({ ...TEA, closed: 'yes' }).closed, false);
});

const pollRecord = ({ name = 'Article Poll', categories = ['webquilt-patch'] } = {}) => ({ uri: `at://${CAFE}/ing.dasl.masl/3poll`, cid: CID,
  value: { tile: { name, categories, 'ing.webquilt.patch': { tier: 'static', surfaces: ['view'] }, resources: { '/': {} } } } });

test('only thunderbird.cafe\'s Article Poll may vote; a copy under another account is a copy; other patches are not polls (PP8, PP11)', () => {
  assert.equal(articlePoll(CAFE, pollRecord()), 'ours');
  assert.equal(articlePoll(B, pollRecord()), 'copy', 'republished from another account: the card, nothing saved');
  assert.equal(articlePoll(CAFE, pollRecord({ name: 'Badge Flipper' })), null);
  assert.equal(articlePoll(CAFE, pollRecord({ categories: [] })), null);
  assert.equal(articlePoll(CAFE, null), null);
});

const patchBlock = (did, rkey, attrs = TEA, slots) => ({ patch: { uri: `at://${did}/ing.dasl.masl/${rkey}`, cid: CID }, attrs, ...(slots ? { slots } : {}) });

test('the polls\' places: 1, 2… in document order (each block, then its slots), only thunderbird.cafe\'s Article Polls (PP2)', async () => {
  const blocks = [
    { type: 'paragraph', text: 'Hello' },
    patchBlock(B, 'copy1'),                                            // a copy: not counted
    patchBlock(CAFE, 'poll'),                                          // 1
    patchBlock(CAFE, 'callout', {}, [{ name: 'content', blocks: [patchBlock(CAFE, 'poll')] }]),   // its slot holds 2
    { type: 'quote', slots: [{ name: 'content', blocks: [patchBlock(CAFE, 'poll')] }] },          // 3
    patchBlock(CAFE, 'poll'),                                          // 4
  ];
  const nodes = quiltBlocks(blocks);
  const order = patchesInOrder(nodes).map((n) => n.patch.rkey);
  assert.deepEqual(order, ['copy1', 'poll', 'callout', 'poll', 'poll', 'poll']);
  const places = await pollPlaces(nodes, async (n) => n.patch.rkey === 'poll');
  assert.deepEqual([...places.values()], [1, 2, 3, 4]);
  // a paragraph added above, or a picture removed, doesn't move a poll's place
  const more = quiltBlocks([{ type: 'paragraph', text: 'New first line' }, ...blocks.slice(2)]);
  const again = await pollPlaces(more, async (n) => n.patch.rkey === 'poll');
  assert.deepEqual([...again.values()], [1, 2, 3, 4]);
  // a record that couldn't be read counts as not a poll
  const sad = await pollPlaces(nodes, async () => { throw new Error('down'); });
  assert.equal(sad.size, 0);
});

const vote = (did, rkey, { subject = POST, poll = 1, fp = FP, choice = 0, at = '2026-12-20T10:00:00.000Z', ...extra } = {}) =>
  ({ uri: `at://${did}/${VOTE_COLLECTION}/${rkey}`, cid: CID, value: { $type: VOTE_COLLECTION, subject, poll, fingerprint: fp, choice, createdAt: at, ...extra } });
let FP;
let REF;
test.before(async () => { FP = await fingerprint(readPoll(TEA)); REF = { subject: POST, place: 1, fingerprint: FP, size: 3 }; });

test('reading a vote: the account\'s own, an article, a poll place, a fingerprint, a choice 0 to 5', () => {
  assert.deepEqual(readVote(vote(A, 'k1', { choice: 2 }), A), { did: A, rkey: 'k1', subject: POST, poll: 1, fingerprint: FP, choice: 2, at: Date.parse('2026-12-20T10:00:00.000Z') });
  assert.equal(readVote(vote(A, 'k1'), B), null, 'another account\'s record');
  assert.equal(readVote(vote(A, 'k1', { subject: 'at://did:plc:x/app.bsky.feed.post/1' }), A), null);
  assert.equal(readVote(vote(A, 'k1', { choice: 6 }), A), null);
  assert.equal(readVote(vote(A, 'k1', { poll: 0 }), A), null);
  assert.equal(readVote(vote(A, 'k1', { fp: 'nothex' }), A), null);
  assert.equal(readVote({ ...vote(A, 'k1'), value: { ...vote(A, 'k1').value, $type: 'cafe.thunderbird.tile.like' } }, A), null);
  assert.ok(isArticleUri(POST) && !isArticleUri(`${POST}/x`));
});

test('a vote record: the lexicon\'s shape (subject an address, no version)', () => {
  const r = buildVoteRecord(REF, 1, '2026-12-20T12:00:00.000Z');
  assert.deepEqual(r, { $type: VOTE_COLLECTION, subject: POST, poll: 1, fingerprint: FP, choice: 1, createdAt: '2026-12-20T12:00:00.000Z' });
  assert.equal(buildVoteRecord(REF, 3), null, 'only the poll\'s own choices');
  assert.equal(buildVoteRecord({ ...REF, subject: 'at://x' }, 0), null);
  // the lexicon in pyxorium/tile-posts names exactly these fields
  assert.deepEqual(Object.keys(r).filter((k) => k !== '$type').sort(), ['choice', 'createdAt', 'fingerprint', 'poll', 'subject']);
});

function world({ relay = [A, B, H, ME], votes = {}, relayDown = false, down = [] } = {}) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const u = new URL(url);
    const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
    if (u.pathname.endsWith('listReposByCollection')) {
      if (relayDown) return json({ error: 'down' }, 502);
      assert.equal(u.searchParams.get('collection'), VOTE_COLLECTION);
      return json({ repos: relay.map((did) => ({ did })) });
    }
    if (u.pathname.endsWith('listRecords')) {
      const did = u.searchParams.get('repo');
      if (down.includes(did)) return json({ error: 'InternalServerError' }, 500);
      assert.equal(u.searchParams.get('collection'), VOTE_COLLECTION);
      return json({ records: votes[did] || [] });
    }
    return json({ error: 'NotFound' }, 404);
  };
  const resolver = { account: async () => ({ pds: 'https://pds.fakepds.net' }) };
  const moderation = { profiles: async () => {}, isAccountHidden: async (did) => did === H };
  return { fetchImpl, calls, resolver, moderation };
}
const fakeAuth = ({ fail = null, slow = 0 } = {}) => {
  const log = [];
  return {
    log,
    async putRecord(did, x) { log.push(['put', did, x]); if (slow) await new Promise((r) => setTimeout(r, slow)); if (fail) throw fail; return {}; },
    async call(did, nsid, { body }) { log.push(['del', did, body]); if (fail) throw fail; return {}; },
  };
};

test('counting (PP7): distinct accounts, each its newest vote; hidden accounts left out and not read; only the poll as it stands', async () => {
  const other = await fingerprint(readPoll({ ...TEA, question: 'Tea or coffee, really?' }));
  const w = world({ votes: {
    [A]: [vote(A, 'a1', { choice: 0, at: '2026-12-20T09:00:00.000Z' }), vote(A, 'a2', { choice: 1, at: '2026-12-20T11:00:00.000Z' })],   // newest: Coffee
    [B]: [vote(B, 'b1', { choice: 2 }), vote(B, 'b2', { choice: 0, poll: 2 }), vote(B, 'b3', { choice: 0, fp: other })],
    [H]: [vote(H, 'h1', { choice: 0 })],
    [ME]: [vote(ME, 'm1', { choice: 5 })],                                                                                              // not one of this poll's choices
  } });
  const v = createVotes({ resolver: w.resolver, moderation: w.moderation, fetchImpl: w.fetchImpl });
  assert.equal(v.counts(REF), null, 'not counted yet');
  await v.pass();
  assert.deepEqual(v.counts(REF), [0, 1, 1]);
  assert.deepEqual(v.counts({ ...REF, place: 2 }), [1, 0, 0], 'the second poll is its own');
  assert.ok(!w.calls.some((u) => u.includes(encodeURIComponent(H))), 'a hidden account isn\'t read');
  // the question changed: old votes left out
  assert.deepEqual(v.counts({ ...REF, fingerprint: other }), [1, 0, 0]);
});

test('yours: read from your own server, never counted twice; a tap shows at once and saves the record by its key', async () => {
  const w = world({ votes: { [A]: [vote(A, 'a1', { choice: 0 })], [ME]: [vote(ME, 'old', { choice: 0 })] } });
  const auth = fakeAuth();
  const v = createVotes({ resolver: w.resolver, moderation: w.moderation, auth, fetchImpl: w.fetchImpl });
  await v.pass();
  await v.readYours(ME);
  assert.equal(v.choiceOf(ME, REF), 0);
  assert.deepEqual(v.counts(REF, ME), [2, 0, 0], 'yours once');
  const saved = v.set(ME, REF, 2);
  assert.equal(v.choiceOf(ME, REF), 2, 'shown at once');
  assert.deepEqual(v.counts(REF, ME), [1, 0, 1]);
  assert.equal(await saved, 2);
  const key = await voteKey(POST, 1, FP);
  const put = auth.log.find((x) => x[0] === 'put');
  assert.equal(put[2].collection, VOTE_COLLECTION);
  assert.equal(put[2].rkey, key, 'one per account per poll: the key from article, place and fingerprint');
  assert.deepEqual({ ...put[2].record, createdAt: 'x' }, { $type: VOTE_COLLECTION, subject: POST, poll: 1, fingerprint: FP, choice: 2, createdAt: 'x' });
  assert.deepEqual(auth.log.filter((x) => x[0] === 'del').map((x) => x[2].rkey), ['old'], 'the older record for this poll goes');
  // changing again overwrites the same key, deleting nothing more
  await v.set(ME, REF, 1);
  assert.deepEqual(auth.log.filter((x) => x[0] === 'put').map((x) => x[2].rkey), [key, key]);
  assert.equal(auth.log.filter((x) => x[0] === 'del').length, 1);
  assert.deepEqual(v.counts(REF, ME), [1, 1, 0]);
});

test('taking it back deletes your record; quick taps save only the last choice', async () => {
  const w = world({ votes: {} });
  const auth = fakeAuth({ slow: 20 });
  const v = createVotes({ resolver: w.resolver, moderation: w.moderation, auth, fetchImpl: w.fetchImpl });
  await v.pass();
  await v.readYours(ME);
  const p1 = v.set(ME, REF, 0);
  v.set(ME, REF, 1);
  v.set(ME, REF, 2);
  assert.equal(await p1, 2, 'the last choice');
  assert.deepEqual(auth.log.filter((x) => x[0] === 'put').map((x) => x[2].record.choice), [0, 2], 'the first, then only the last');
  await v.set(ME, REF, null);
  const key = await voteKey(POST, 1, FP);
  assert.deepEqual(auth.log.filter((x) => x[0] === 'del').map((x) => x[2].rkey), [key]);
  assert.equal(v.choiceOf(ME, REF), null);
  assert.deepEqual(v.counts(REF, ME), [0, 0, 0]);
});

test('closed: nothing is saved (PP7); a bad choice is refused', async () => {
  const w = world();
  const auth = fakeAuth();
  const v = createVotes({ resolver: w.resolver, moderation: w.moderation, auth, fetchImpl: w.fetchImpl });
  await assert.rejects(v.set(ME, REF, 1, { closed: true }), (e) => e instanceof VoteError && e.code === 'closed');
  await assert.rejects(v.set(ME, REF, 3), (e) => e.code === 'write');
  assert.equal(auth.log.length, 0);
});

test('a failed save puts the vote back and says why: scope, signed out, or not saved', async () => {
  for (const [fail, code] of [[Object.assign(new Error('x'), { status: 403 }), 'scope'], [new SignInNeeded('x'), 'signin'], [new Error('boom'), 'write']]) {
    const w = world({ votes: { [ME]: [vote(ME, 'old', { choice: 0 })] } });
    const v = createVotes({ resolver: w.resolver, moderation: w.moderation, auth: fakeAuth({ fail }), fetchImpl: w.fetchImpl });
    await v.readYours(ME);
    await assert.rejects(v.set(ME, REF, 2), (e) => e instanceof VoteError && e.code === code);
    assert.equal(v.choiceOf(ME, REF), 0, 'back as the server has it');
  }
});

test('a vote kept while signing in in this tab is cast once, only for its own poll (PP5)', () => {
  const w = world();
  const v = createVotes({ resolver: w.resolver, moderation: w.moderation, fetchImpl: w.fetchImpl });
  v.keepAfterSignIn({ subject: POST, place: 1, fingerprint: FP, choice: 2 });
  assert.equal(v.claimAfterSignIn({ ...REF, place: 2 }), null, 'another poll');
  assert.equal(v.claimAfterSignIn(REF), 2);
  assert.equal(v.claimAfterSignIn(REF), null, 'once');
  v.keepAfterSignIn({ subject: POST, place: 1, fingerprint: FP, choice: 7 });
  assert.equal(v.claimAfterSignIn(REF), null, 'not one of its choices');
});

test('the relay down: counts from nothing, still votable; an account\'s server down: the rest still count', async () => {
  const w = world({ relayDown: true });
  const v = createVotes({ resolver: w.resolver, moderation: w.moderation, fetchImpl: w.fetchImpl });
  const r = await v.pass();
  assert.equal(r.ok, false);
  assert.deepEqual(v.counts(REF), [0, 0, 0]);
  const w2 = world({ votes: { [A]: [vote(A, 'a1', { choice: 1 })], [B]: [vote(B, 'b1')] }, down: [B] });
  const v2 = createVotes({ resolver: w2.resolver, moderation: w2.moderation, fetchImpl: w2.fetchImpl });
  const r2 = await v2.pass();
  assert.equal(r2.unreachable, 1);
  assert.deepEqual(v2.counts(REF), [0, 1, 0]);
});

// The article page (source checks; the browser check plays it): the poll's talk only for thunderbird.cafe's own poll,
// copies keep the card, the poll goes seamless whatever its tier.
test('the article page: votes only from thunderbird.cafe\'s poll; a copy keeps the card (PP8)', () => {
  const page = readFileSync(new URL('../src/quilt-page.js', import.meta.url), 'utf8');
  assert.match(page, /const talk = poll === 'ours' && ctx\.votes \? pollTalk\(view, v, n\) : \{\};/);
  assert.match(page, /const flat = poll === 'ours' \? !!ctx\.articleTiles\?\.on : poll === 'copy' \? false : seamless\(v, ctx\.articleTiles\?\.on\);/);
  assert.match(page, /rec\.cid !== n\.patch\.cid\) return drawUnknown/, 'only the exact version the post pins');
  const talk = page.slice(page.indexOf('function pollTalk('), page.indexOf('const lookNow'));
  assert.match(talk, /payload\.type !== 'vote'/);
  assert.match(talk, /if \(!ref \|\| p\.closed/, 'closed: nothing saved');
  assert.match(talk, /ctx\.voteSignIn\.signIn\(/);
  assert.match(talk, /ctx\.voteSignIn\.again\(/);
});
