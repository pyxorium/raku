// Comments on tile posts (claude/raku-comments-plan.md, CM1 to CM9): reading comments, grouping, yours, posting, deleting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createComments, readComment, buildCommentRecord, commentProblem, commentAccounts, CommentError, COMMENT_COLLECTION } from '../src/comments.js';
import { COMMENTS, coversComments, coversHearts, coversPosts, coversRaku, rakuSet, SIGNIN_PROMISE, PERMISSION_LINE } from '../src/config.js';
import { SignInNeeded } from '../src/auth.js';

const A = 'did:plc:6vxjigxrqizmbo56gojxico3';
const B = 'did:plc:rqbqpaaluty5v47jwciowpik';
const C = 'did:plc:ro563p5faldqu44apudq44k4';
const H = 'did:plc:hiddenaaaaaaaaaaaaaaaaaa';
const ME = 'did:plc:joer5rzmwgec3dkr4srfmq45';
const P1 = `at://${A}/cafe.thunderbird.tile.post/3mza1`;
const P2 = `at://${B}/cafe.thunderbird.tile.post/3mzb1`;
const CID = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const NOW = Date.parse('2026-12-06T12:00:00.000Z');
const cm = (did, rkey, subject, text, createdAt, extra = {}) => ({ uri: `at://${did}/${COMMENT_COLLECTION}/${rkey}`, cid: CID,
  value: { $type: COMMENT_COLLECTION, subject: { uri: subject, cid: CID }, text, createdAt, ...extra } });

function world({ relay = [A, B, C, H, ME], comments = {}, relayDown = false, down = [], pageSize = 100 } = {}) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const u = new URL(url);
    const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
    if (u.pathname.endsWith('listReposByCollection')) {
      if (relayDown) return json({ error: 'down' }, 502);
      assert.equal(u.searchParams.get('collection'), COMMENT_COLLECTION);
      return json({ repos: relay.map((did) => ({ did })) });
    }
    if (u.pathname.endsWith('listRecords')) {
      const did = u.searchParams.get('repo');
      if (down.includes(did)) return json({ error: 'InternalServerError' }, 500);
      assert.equal(u.searchParams.get('collection'), COMMENT_COLLECTION);
      const all = comments[did] || [];
      const start = +(u.searchParams.get('cursor') || 0);
      const page = all.slice(start, start + pageSize);
      return json({ records: page, ...(start + pageSize < all.length ? { cursor: String(start + pageSize) } : {}) });
    }
    return json({ error: 'NotFound' }, 404);
  };
  const resolver = { account: async () => ({ pds: 'https://pds.fakepds.net' }) };
  const moderation = { profiles: async () => {}, isAccountHidden: async (did) => did === H };
  return { fetchImpl, calls, resolver, moderation };
}
const fakeAuth = ({ fail = null, failDelete = null, slow = 0 } = {}) => {
  const log = [];
  return {
    log,
    async putRecord(did, x) { log.push(['put', did, x]); if (slow) await new Promise((r) => setTimeout(r, slow)); if (fail) throw fail; return { uri: `at://${did}/${x.collection}/${x.rkey}`, cid: CID }; },
    async call(did, nsid, { body }) { log.push(['del', did, nsid, body]); if (slow) await new Promise((r) => setTimeout(r, slow)); if (failDelete) throw failDelete; return {}; },
  };
};
const make = (w, auth = null, now = () => NOW) => createComments({ resolver: w.resolver, moderation: w.moderation, fetchImpl: w.fetchImpl, auth, now });

test('the permission set includes comments; a sign-in from before comments does not cover them (CM1)', () => {
  assert.equal(COMMENTS.collection, 'cafe.thunderbird.tile.comment');
  assert.ok(rakuSet().repo.includes('cafe.thunderbird.tile.comment'));
  const old = 'atproto repo?collection=cafe.thunderbird.tile.post&collection=cafe.thunderbird.tile.like rpc?lxm=cafe.thunderbird.rooms.join&aud=*';
  assert.ok(coversPosts(old) && coversHearts(old) && !coversComments(old) && !coversRaku(old));
  assert.ok(coversComments('atproto include:cafe.thunderbird.authRaku'));
  assert.ok(coversComments('atproto repo:cafe.thunderbird.tile.comment'));
  assert.ok(!coversComments('atproto repo:cafe.thunderbird.tile.comments'));
});

test('the words name commenting (plan item 6)', () => {
  assert.match(SIGNIN_PROMISE, /post tiles from your accounts, heart and comment on tile posts, and vote in polls in articles\.$/);
  assert.match(PERMISSION_LINE, /posting tiles from your account, hearting and commenting on tile posts, and voting in polls in articles$/);
  assert.deepEqual([COMMENTS.shown, COMMENTS.textMax, COMMENTS.textBytes, COMMENTS.maxAccounts, COMMENTS.keepMs], [20, 300, 3000, 500, 5 * 60 * 1000]);
});

test('a comment record (CM3): subject, text, createdAt; langs only when given', () => {
  assert.deepEqual(buildCommentRecord({ uri: P1, cid: CID }, '  Lovely maze.  ', [], '2026-12-06T10:00:00.000Z'),
    { $type: 'cafe.thunderbird.tile.comment', subject: { uri: P1, cid: CID }, text: 'Lovely maze.', createdAt: '2026-12-06T10:00:00.000Z' });
  assert.deepEqual(buildCommentRecord({ uri: P1, cid: CID }, 'Hi', ['en', 'fr', 'de', 'es'], '2026-12-06T10:00:00.000Z').langs, ['en', 'fr', 'de']);
  assert.equal(buildCommentRecord({ uri: P1, cid: 'nope' }, 'Hi'), null, 'the post\'s exact version');
  assert.equal(buildCommentRecord({ uri: `at://${A}/ing.dasl.masl/3mza1`, cid: CID }, 'Hi'), null, 'tile posts only, this round');
  assert.equal(buildCommentRecord({ uri: 'at://thunderbird.cafe/cafe.thunderbird.tile.post/3mza1', cid: CID }, 'Hi'), null, 'by DID only');
  assert.equal(buildCommentRecord({ uri: P1, cid: CID }, '   '), null, 'empty');
});

test('the 300 limit: counted in graphemes, as a reader sees them; and 3000 bytes', () => {
  assert.equal(commentProblem(''), 'Write something first.');
  assert.equal(commentProblem('a'.repeat(300)), '');
  assert.match(commentProblem('a'.repeat(301)), /at most 300/);
  assert.equal(commentProblem('👍🏽'.repeat(300)), '', 'a thumbs-up with its skin tone is one character');
  assert.match(commentProblem('👍🏽'.repeat(301)), /at most 300/);
  assert.match(commentProblem('👨‍👩‍👧‍👦'.repeat(200)), /too long/, '200 characters, but over 3000 bytes');
});

test('reading a comment: only tile posts, only the account\'s own, well formed; long text cut to 300', () => {
  const ok = readComment(cm(B, '3mzc1', P1, 'Nice', '2026-12-05T10:00:00.000Z'), B, NOW);
  assert.deepEqual({ ...ok }, { did: B, rkey: '3mzc1', uri: `at://${B}/${COMMENT_COLLECTION}/3mzc1`, cid: CID, subject: P1, text: 'Nice', langs: [],
    createdAt: '2026-12-05T10:00:00.000Z', time: Date.parse('2026-12-05T10:00:00.000Z') });
  assert.equal(readComment(cm(B, '3mzc1', P1, 'Nice', '2026-12-05T10:00:00.000Z'), A), null, 'another account\'s address');
  assert.equal(readComment(cm(B, '3mzc1', `at://${A}/app.bsky.feed.post/3x`, 'Nice', '2026-12-05T10:00:00.000Z'), B), null, 'not a tile post');
  assert.equal(readComment(cm(B, '3mzc1', P1, 'Nice', '2026-12-05T10:00:00.000Z', { $type: 'cafe.thunderbird.tile.like' }), B), null, 'another kind');
  assert.equal(readComment(cm(B, '3mzc1', P1, 42, '2026-12-05T10:00:00.000Z'), B), null, 'text not a string');
  assert.equal(readComment(cm(B, '3mzc1', P1, '  ', '2026-12-05T10:00:00.000Z'), B), null, 'nothing to show');
  assert.equal(readComment(cm(B, '3mzc1', P1, 'x'.repeat(3001), '2026-12-05T10:00:00.000Z'), B), null, 'over maxLength');
  assert.equal(readComment({ ...cm(B, '3mzc1', P1, 'Hi', 'x'), uri: `at://${B}/cafe.thunderbird.tile.like/3mzc1` }, B), null);
  const long = readComment(cm(B, '3mzc1', P1, 'y'.repeat(400), '2026-12-05T10:00:00.000Z'), B, NOW);
  assert.equal(long.text, `${'y'.repeat(300)}…`);
  // a bad createdAt falls back to the key's time
  const bad = readComment(cm(B, '3mzocwdz6gc2a', P1, 'Hi', 'not a date'), B, NOW);
  assert.ok(bad.time > Date.UTC(2023, 0, 1) && bad.time < NOW, String(bad.time));
});

test('the pass: every post\'s comments grouped and sorted oldest first; hidden accounts not read; other subjects ignored', async () => {
  const w = world({ comments: {
    A: [],
    [B]: [cm(B, '3mzc2', P1, 'second', '2026-12-05T11:00:00.000Z'), cm(B, '3mzc9', P2, 'on P2', '2026-12-05T09:00:00.000Z')],
    [C]: [cm(C, '3mzc1', P1, 'first', '2026-12-05T10:00:00.000Z'), cm(C, '3mzc3', P1, 'third', '2026-12-05T12:00:00.000Z'),
      cm(C, '3mzc4', `at://${A}/ing.dasl.masl/3x`, 'on a tile', '2026-12-05T12:00:00.000Z')],
    [H]: [cm(H, '3mzc5', P1, 'hidden', '2026-12-05T10:30:00.000Z')],
  } });
  const c = make(w);
  assert.equal(c.count(P1), null, 'not counted yet');
  assert.equal(c.list(P1), null);
  const v = await c.pass();
  assert.equal(v.ok, true);
  assert.deepEqual(c.list(P1).map((x) => x.text), ['first', 'second', 'third']);
  assert.deepEqual(c.list(P2).map((x) => x.text), ['on P2']);
  assert.equal(c.count(P1), 3);
  assert.equal(c.count(`at://${C}/cafe.thunderbird.tile.post/none`), 0);
  assert.ok(!w.calls.some((u) => u.includes(encodeURIComponent(H)) && u.includes('listRecords')), 'a hidden account is not read');
  // kept: a second pass asks nothing; fresh asks again
  const n = w.calls.length;
  await c.pass();
  assert.equal(w.calls.length, n);
  await c.pass({ fresh: true });
  assert.ok(w.calls.length > n);
});

test('ties sort by key; the relay down still answers (ok: false); an account down is counted unreachable', async () => {
  const w = world({ relay: [B, C], down: [C], comments: { [B]: [cm(B, '3mzcb', P1, 'b', '2026-12-05T10:00:00.000Z'), cm(B, '3mzca', P1, 'a', '2026-12-05T10:00:00.000Z')] } });
  const v = await make(w).pass();
  assert.equal(v.unreachable, 1);
  const c = make(w);
  await c.pass();
  assert.deepEqual(c.list(P1).map((x) => x.text), ['a', 'b']);
  const down = make(world({ relayDown: true }));
  const d = await down.pass();
  assert.equal(d.ok, false);
  assert.equal(down.count(P1), 0, 'counted as none, not stuck waiting');
});

test('the relay asked for comments, a page at a time (commentAccounts)', async () => {
  const w = world({ relay: [A, B] });
  const r = await commentAccounts({ fetchImpl: w.fetchImpl });
  assert.deepEqual(r, { dids: [A, B], ok: true });
  assert.match(w.calls[0], /collection=cafe\.thunderbird\.tile\.comment/);
});

test('yours merged in by address: a first comment shows before the relay lists your account; yours as your server has them', async () => {
  const w = world({ relay: [B], comments: {
    [B]: [cm(B, '3mzc1', P1, 'theirs', '2026-12-05T10:00:00.000Z')],
    [ME]: [cm(ME, '3mzc2', P1, 'mine', '2026-12-05T11:00:00.000Z')],
  } });
  const c = make(w);
  await c.pass();
  assert.deepEqual(c.list(P1, ME).map((x) => x.text), ['theirs'], 'the relay doesn\'t know ME yet');
  await c.readYours(ME);
  assert.deepEqual(c.list(P1, ME).map((x) => x.text), ['theirs', 'mine']);
  assert.equal(c.count(P1, ME), 2);
  assert.equal(c.count(P1, null), 1, 'signed out: what the pass found');
  // the relay lists ME too: never twice
  const w2 = world({ relay: [B, ME], comments: { [B]: [], [ME]: [cm(ME, '3mzc2', P1, 'mine', '2026-12-05T11:00:00.000Z')] } });
  const c2 = make(w2);
  await c2.pass();
  await c2.readYours(ME);
  assert.equal(c2.count(P1, ME), 1);
});

test('posting: shown at once (saving), then saved; the record written to your own repo', async () => {
  const w = world({ relay: [] });
  const auth = fakeAuth({ slow: 20 });
  const c = make(w, auth);
  await c.pass();
  let changes = 0;
  c.onChange(() => changes++);
  const p = c.post(ME, { uri: P1, cid: CID }, '  Hello there  ');
  const shown = c.list(P1, ME);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].saving, true);
  assert.equal(shown[0].text, 'Hello there');
  assert.equal(c.count(P1, ME), 1);
  const done = await p;
  assert.equal(done.cid, CID);
  const after = c.list(P1, ME);
  assert.equal(after.length, 1);
  assert.equal(after[0].saving, false);
  assert.ok(changes >= 2);
  const [kind, did, x] = auth.log[0];
  assert.deepEqual([kind, did, x.collection, x.validate], ['put', ME, 'cafe.thunderbird.tile.comment', false]);
  assert.match(x.rkey, /^[234567a-z]{13}$/);
  assert.deepEqual(x.record, { $type: 'cafe.thunderbird.tile.comment', subject: { uri: P1, cid: CID }, text: 'Hello there', createdAt: new Date(NOW).toISOString() });
  assert.equal(after[0].uri, `at://${ME}/cafe.thunderbird.tile.comment/${x.rkey}`);
});

test('posting fails: taken back out, and the error says why (scope / signin / write / bad)', async () => {
  const w = world({ relay: [] });
  const cases = [
    [new Error('down'), 'write'],
    [Object.assign(new Error('no'), { code: 'scope' }), 'scope'],
    [Object.assign(new Error('no'), { status: 403 }), 'scope'],
    [new SignInNeeded('ran out'), 'signin'],
  ];
  for (const [fail, code] of cases) {
    const c = make(w, fakeAuth({ fail }));
    await c.pass();
    await assert.rejects(c.post(ME, { uri: P1, cid: CID }, 'Hi'), (err) => err instanceof CommentError && err.code === code);
    assert.equal(c.list(P1, ME).length, 0, `${code}: taken back out`);
  }
  const c = make(w, fakeAuth());
  await assert.rejects(c.post(ME, { uri: P1, cid: CID }, 'x'.repeat(301)), (err) => err.code === 'bad' && /300/.test(err.message));
  await assert.rejects(c.post(ME, { uri: P1, cid: null }, 'Hi'), (err) => err.code === 'bad');
  await assert.rejects(make(w).post(ME, { uri: P1, cid: CID }, 'Hi'), (err) => err.code === 'signin', 'no auth');
});

test('deleting your own (CM5): faded while asked, then gone and the count drops; a failure keeps it; only yours', async () => {
  const w = world({ relay: [B, ME], comments: {
    [B]: [cm(B, '3mzc1', P1, 'theirs', '2026-12-05T10:00:00.000Z')],
    [ME]: [cm(ME, '3mzc2', P1, 'mine', '2026-12-05T11:00:00.000Z')],
  } });
  const auth = fakeAuth({ slow: 20 });
  const c = make(w, auth);
  await c.pass();
  const mine = `at://${ME}/${COMMENT_COLLECTION}/3mzc2`;
  assert.equal(c.count(P1, ME), 2, 'before your own server is read, the pass\'s copy of yours');
  const p = c.remove(ME, mine);
  assert.equal(c.list(P1, ME).find((x) => x.uri === mine).going, true);
  await p;
  assert.deepEqual(c.list(P1, ME).map((x) => x.text), ['theirs']);
  assert.equal(c.count(P1, ME), 1);
  assert.equal(c.count(P1, null), 1, 'gone for everyone shown here, until a fresh pass');
  assert.deepEqual(auth.log[0], ['del', ME, 'com.atproto.repo.deleteRecord', { repo: ME, collection: COMMENT_COLLECTION, rkey: '3mzc2' }]);
  await assert.rejects(c.remove(ME, `at://${B}/${COMMENT_COLLECTION}/3mzc1`), (err) => err.code === 'bad', 'not yours');
  // a failed delete: still there
  const c2 = make(w, fakeAuth({ failDelete: new Error('down') }));
  await c2.pass();
  await assert.rejects(c2.remove(ME, mine), (err) => err.code === 'write' && /delete/.test(err.message));
  assert.equal(c2.count(P1, ME), 2);
  assert.equal(c2.list(P1, ME).find((x) => x.uri === mine).going, false);
});

test('the pass keeps whole comments a few minutes (keepMs), then reads again', async () => {
  let t = NOW;
  const w = world({ relay: [B], comments: { [B]: [cm(B, '3mzc1', P1, 'one', '2026-12-05T10:00:00.000Z')] } });
  const c = make(w, null, () => t);
  await c.pass();
  const n = w.calls.length;
  t += COMMENTS.keepMs - 1;
  await c.pass();
  assert.equal(w.calls.length, n);
  t += 2;
  await c.pass();
  assert.ok(w.calls.length > n);
});
