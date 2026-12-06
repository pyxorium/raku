// Comments on tile posts (claude/raku-comments-plan.md, CM1 to CM9): cafe.thunderbird.tile.comment records (the lexicon
// in pyxorium/tile-posts: subject, a strongRef to the post; text, plain, 300 graphemes; createdAt; optional langs) in
// each commenter's own repo. No DOM here (tested in Node); comment-list.js draws them under a post's page, heart-row.js
// the speech bubble and its count.
//
// Reading, as hearts are (HT1, HT8, HT9): Bluesky's relay is asked which accounts hold comments
// (com.atproto.sync.listReposByCollection), each one's comments are read from its own server (listRecords, a few
// accounts at a time), and one pass groups every post's comments at once (whole comments, not just counts: a post's page
// shows them). Hidden accounts (the hide list, Bluesky's moderation) are left out silently and not read; comments on
// anything but a tile post are ignored. Kept a few minutes, as Tile posts and hearts.
//
// Yours: the current account's comments are read straight from its own server and merged in by address, so a first
// comment shows before the relay lists your account, and one you deleted is gone at once. A new comment shows at once
// ("Posting…") and is saved in the background; if saving fails it is taken back out and the words are handed back
// (CommentError). Only a comment's writer can delete it (CM5).

import { COMMENTS } from './config.js';
import { fetchJson, NetError } from './net.js';
import { DID_PLC, DID_WEB } from './address.js';
import { newTid } from './tables/daisy-shared/tid.js';
import { SignInNeeded } from './auth.js';
import { heartAccounts, isPostUri } from './hearts.js';
import { cutText, postTime } from './tile-posts.js';
import { graphemeCount } from './tile-post-write.js';

export const COMMENT_COLLECTION = COMMENTS.collection;
const RKEY = /^[A-Za-z0-9._~:-]{1,512}$/;
const CID = /^b[a-z2-7]{20,200}$/;
const isDid = (s) => typeof s === 'string' && (DID_PLC.test(s) || DID_WEB.test(s));
const byteCount = (s) => new TextEncoder().encode(String(s ?? '')).length;

/**
 * One record from listRecords (or getRecord), checked. → null when it isn't a comment Raku shows, else
 * { did, rkey, uri, cid, subject, text, langs, createdAt, time } (subject: the tile post's address; text cut to 300).
 */
export function readComment(rec, did, now = Date.now()) {
  if (!rec || typeof rec !== 'object' || typeof rec.uri !== 'string') return null;
  const m = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(rec.uri);
  if (!m || m[1] !== did || m[2] !== COMMENT_COLLECTION || !RKEY.test(m[3])) return null;
  const v = rec.value;
  if (!v || typeof v !== 'object' || (v.$type !== undefined && v.$type !== COMMENT_COLLECTION)) return null;
  const s = v.subject;
  if (!s || typeof s !== 'object' || typeof s.cid !== 'string' || !CID.test(s.cid) || !isPostUri(s.uri)) return null;
  if (typeof v.text !== 'string' || v.text.length > COMMENTS.textBytes || !v.text.trim()) return null;
  const rkey = m[3];
  return {
    did, rkey, uri: rec.uri, cid: typeof rec.cid === 'string' ? rec.cid : null,
    subject: s.uri,
    text: cutText(v.text, COMMENTS.textMax),
    langs: Array.isArray(v.langs) ? v.langs.filter((l) => typeof l === 'string' && l.length <= 32).slice(0, 3) : [],
    createdAt: typeof v.createdAt === 'string' ? v.createdAt : null,
    time: postTime(v, rkey, now),
  };
}

/** Why a comment can't be posted as written ('' when it can): empty, or over 300 characters (graphemes) or 3000 bytes. */
export function commentProblem(text) {
  const t = String(text ?? '').trim();
  if (!t) return 'Write something first.';
  if (graphemeCount(t) > COMMENTS.textMax) return `A comment is at most ${COMMENTS.textMax} characters.`;
  if (byteCount(t) > COMMENTS.textBytes) return 'This comment is too long.';
  return '';
}

/** The record for a comment on a post (CM3). post: { uri, cid } (the post record's own address and version). → record | null */
export function buildCommentRecord(post, text, langs = [], createdAt = new Date().toISOString()) {
  if (!post || !isPostUri(post.uri) || typeof post.cid !== 'string' || !CID.test(post.cid)) return null;
  if (commentProblem(text)) return null;
  const record = { $type: COMMENT_COLLECTION, subject: { uri: post.uri, cid: post.cid }, text: String(text).trim(), createdAt };
  const l = (Array.isArray(langs) ? langs : []).filter((x) => typeof x === 'string' && x && x.length <= 32).slice(0, 3);
  if (l.length) record.langs = l;
  return record;
}

/** A step that failed: 'scope' (the sign-in predates comments), 'signin' (it ran out), 'write' (not saved), 'bad' (not postable). */
export class CommentError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Asks the relay which accounts hold comments, 100 at a time (as hearts). → { dids, ok } */
export const commentAccounts = ({ fetchImpl = globalThis.fetch, limits = COMMENTS } = {}) => heartAccounts({ fetchImpl, limits });

function limiter(max) {
  const queue = [];
  let running = 0;
  const pump = () => {
    while (running < max && queue.length) {
      const { job, ok, no } = queue.shift();
      running++;
      job().then(ok, no).finally(() => { running--; pump(); });
    }
  };
  return (job) => new Promise((ok, no) => { queue.push({ job, ok, no }); pump(); });
}

const order = (a, b) => (a.time - b.time) || (a.rkey < b.rkey ? -1 : a.rkey > b.rkey ? 1 : 0) || (a.did < b.did ? -1 : a.did > b.did ? 1 : 0);

function asError(err, what) {
  if (err instanceof CommentError) return err;
  if (err && (err.code === 'scope' || err.status === 403 || /scope/i.test(String(err.error || '')))) return new CommentError('scope', "This sign-in doesn't allow comments yet.");
  if (err instanceof SignInNeeded) return new CommentError('signin', 'This account is no longer signed in here.');
  return new CommentError('write', what);
}

/**
 * What Raku keeps for comments while it's open.
 *   resolver: { account(did) → { pds } }   moderation: { profiles(dids), isAccountHidden(did) }
 *   auth: { putRecord(did, …), call(did, nsid, { body }) } (writing; reading needs no sign-in)
 */
export function createComments({ resolver, moderation, auth = null, fetchImpl = globalThis.fetch, now = () => Date.now(), limits = COMMENTS } = {}) {
  let kept = null;              // { at, value: { byPost: Map(uri → [comment]), ok, accounts, unreachable } }
  let loading = null;
  const yours = new Map();      // did → Map(comment uri → comment)   (read from the account's own server)
  const saving = new Map();     // comment uri → comment              (shown at once, "Posting…")
  const going = new Set();      // comment uris being deleted          (faded while the server is asked)
  const gone = new Set();       // comment uris deleted here           (left out of a pass read before the delete)
  const listeners = new Set();
  const changed = () => { for (const f of listeners) { try { f(); } catch { /* a drawn list gone */ } } };

  /** One account's comments, from its own server, a page at a time. → [comment] */
  async function accountComments(did) {
    const { pds } = await resolver.account(did);
    const out = [];
    let cursor = null;
    for (let page = 0; page < limits.pages; page++) {
      let url = `${pds}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(did)}&collection=${encodeURIComponent(limits.collection)}&limit=${limits.pageSize}`;
      if (cursor) url += `&cursor=${encodeURIComponent(cursor)}`;
      const r = await fetchJson(url, { timeoutMs: limits.accountMs, maxBytes: 4 * 1024 * 1024, fetchImpl });
      if (r.status === 400 && /RepoNotFound|RepoTakendown|RepoDeactivated/.test(r.json?.error || '')) return out;
      if (!r.ok || !Array.isArray(r.json?.records)) throw new NetError('upstream', "The account's server didn't list its comments.");
      for (const rec of r.json.records) { const x = readComment(rec, did, now()); if (x) out.push(x); }
      cursor = typeof r.json.cursor === 'string' && r.json.cursor && r.json.records.length ? r.json.cursor : null;
      if (!cursor) break;
    }
    return out;
  }

  /** Everyone's comments, grouped per post (as whole comments). → { byPost, ok, accounts, unreachable } */
  async function pass({ fresh = false } = {}) {
    if (!fresh && kept && now() - kept.at < limits.keepMs) return kept.value;
    if (loading) return loading;
    loading = (async () => {
      const relay = await commentAccounts({ fetchImpl, limits });
      const dids = relay.dids;
      await moderation.profiles(dids).catch(() => null);      // 25 to a request: their names and avatars for the rows too
      const run = limiter(limits.atOnce);
      const byPost = new Map();
      let unreachable = 0;
      await Promise.all(dids.map((did) => run(async () => {
        try {
          if (await moderation.isAccountHidden(did)) return;    // left out, silently, and not read (HT8)
          for (const x of await accountComments(did)) {
            if (!byPost.has(x.subject)) byPost.set(x.subject, []);
            byPost.get(x.subject).push(x);
          }
        } catch { unreachable++; }
      })));
      for (const list of byPost.values()) list.sort(order);
      const value = { byPost, ok: relay.ok, accounts: dids.length, unreachable };
      kept = { at: now(), value };
      if (fresh) gone.clear();                                 // a fresh pass no longer holds what was deleted here
      return value;
    })().finally(() => { loading = null; });
    const v = await loading;
    changed();
    return v;
  }

  /** The current account's comments, read straight from its server. → Map(comment uri → comment) | null */
  async function readYours(did, { fresh = false } = {}) {
    if (!isDid(did)) return null;
    if (!fresh && yours.has(did)) return yours.get(did);
    const map = new Map();
    for (const x of await accountComments(did)) map.set(x.uri, x);
    yours.set(did, map);
    changed();
    return map;
  }

  /**
   * A post's comments as shown now, oldest first: the pass's, with the current account's merged in by address (yours as
   * its own server has them), the ones being posted, and none deleted here. Each: a comment, plus saving / going.
   * → [comment] | null (null: not read yet)
   */
  function list(postUri, did = null) {
    const mine = isDid(did) ? yours.get(did) : null;
    if (!kept && !mine && ![...saving.values()].some((c) => c.subject === postUri)) return null;
    const out = new Map();
    for (const c of (kept && kept.value.byPost.get(postUri)) || []) {
      if (mine && c.did === did) continue;                     // yours come from your own server
      out.set(c.uri, c);
    }
    if (mine) for (const c of mine.values()) if (c.subject === postUri) out.set(c.uri, c);
    for (const c of saving.values()) if (c.subject === postUri) out.set(c.uri, c);
    for (const u of gone) out.delete(u);
    return [...out.values()].map((c) => ({ ...c, saving: saving.has(c.uri), going: going.has(c.uri) })).sort(order);
  }

  /** How many comments a post has, as shown now. null: not counted yet. */
  function count(postUri, did = null) {
    if (!kept) return null;
    const l = list(postUri, did);
    return l ? l.length : 0;
  }

  const counted = () => !!kept;

  /**
   * Posts a comment as `did` on `post` ({ uri, cid }): shown at once (saving), then written. → the comment once saved.
   * On failure it is taken back out and a CommentError rejects (the box keeps the words and says why).
   */
  async function post(did, target, text, langs = []) {
    const record = buildCommentRecord(target, text, langs, new Date(now()).toISOString());
    if (!record) throw new CommentError('bad', commentProblem(text) || "This post can't take comments.");
    if (!auth) throw new CommentError('signin', 'Sign in to comment.');
    const rkey = newTid(now());
    const uri = `at://${did}/${limits.collection}/${rkey}`;
    const c = { did, rkey, uri, cid: null, subject: target.uri, text: record.text, langs: record.langs || [], createdAt: record.createdAt, time: now() };
    saving.set(uri, c);
    changed();
    try {
      const r = await auth.putRecord(did, { collection: limits.collection, rkey, record, validate: false });
      const done = { ...c, cid: r && typeof r.cid === 'string' ? r.cid : null };
      if (!yours.has(did)) yours.set(did, new Map());
      yours.get(did).set(uri, done);
      return done;
    } catch (err) {
      throw asError(err, "Couldn't post your comment.");
    } finally {
      saving.delete(uri);
      changed();
    }
  }

  /** Deletes your own comment (CM5): faded while the server is asked, then gone. Rejects with a CommentError. */
  async function remove(did, uri) {
    const m = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(String(uri || ''));
    if (!m || m[1] !== did || m[2] !== limits.collection) throw new CommentError('bad', 'Only your own comments can be deleted.');
    if (!auth) throw new CommentError('signin', 'Sign in to delete your comment.');
    going.add(uri);
    changed();
    try {
      await auth.call(did, 'com.atproto.repo.deleteRecord', { body: { repo: did, collection: limits.collection, rkey: m[3] } });
      gone.add(uri);
      const mine = yours.get(did);
      if (mine) mine.delete(uri);
    } catch (err) {
      throw asError(err, "Couldn't delete your comment.");
    } finally {
      going.delete(uri);
      changed();
    }
  }

  /** Called whenever a comment or a count may have changed (lists and bubbles redraw). → stop listening */
  function onChange(f) { listeners.add(f); return () => listeners.delete(f); }

  /** Something outside changed (signed out, another account current): lists and bubbles redraw. */
  const redraw = () => changed();

  return { pass, readYours, list, count, counted, post, remove, onChange, redraw, get cached() { return kept ? kept.value : null; } };
}
