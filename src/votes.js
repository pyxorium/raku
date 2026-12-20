// Votes in Article Polls (claude/webquilt-view-patch-plan.md, round 3, PP1 to PP12): cafe.thunderbird.tile.vote records
// (the lexicon in pyxorium/tile-posts) in each voter's own repo. The Article Poll is a webquilting patch from
// thunderbird.cafe that puts a poll in an article; it can't write anything, so Raku saves the reader's vote and counts
// everyone's. No DOM here (tested in Node); quilt-page.js hands the poll its counts and takes its votes.
//
// What a vote points at (PP2): the article by address only (no version), which poll (its place among the article's
// Article Polls, since webquilting's blocks have no lasting id), and a fingerprint of the question, explanation and
// choices, so a changed poll starts afresh. One per account per poll (PP3): the record key is made from those three, so
// voting again overwrites, and taking it back deletes. The lexicon's description and tile-posts' README say how the
// fingerprint and key are made, with a worked example.
//
// Counting, as hearts are (PP7): the relay says which accounts hold votes, each one's votes are read from its own
// server, hidden accounts are left out and not read; each account counts once (its newest vote for that poll); only
// votes whose fingerprint matches the poll as it stands now, and whose choice is one of its choices. Yours is read from
// your own server and shown at once when you tap (the last choice saved, as hearts).

import { VOTES } from './config.js';
import { fetchJson, NetError } from './net.js';
import { DID_PLC, DID_WEB } from './address.js';
import { SignInNeeded } from './auth.js';

export const VOTE_COLLECTION = VOTES.collection;
const RKEY = /^[A-Za-z0-9._~:-]{1,512}$/;
const HEX32 = /^[0-9a-f]{32}$/;
const isDid = (s) => typeof s === 'string' && (DID_PLC.test(s) || DID_WEB.test(s));
const DOC_URI = /^at:\/\/(did:[a-z]+:[^/]+)\/site\.standard\.document\/([A-Za-z0-9._~:-]{1,512})$/;
const US = '\u001f';

/** Is this the address of an article (a standard.site document, by DID)? */
export const isArticleUri = (uri) => typeof uri === 'string' && DOC_URI.test(uri) && isDid(DOC_URI.exec(uri)[1]);

/** The first 32 hex characters of the SHA-256 of a text (UTF-8). */
export async function hex32(text) {
  const bytes = new TextEncoder().encode(String(text));
  const d = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
  return [...d.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The poll in a block's attrs, as the patch reads it (its render.js poll()): { question, explanation, choices, closed,
 * ready }. The strings exactly as stored; ready: a question and 2 to 6 choices, each a string with something in it.
 */
export function readPoll(attrs, limits = VOTES) {
  const a = attrs && typeof attrs === 'object' ? attrs : {};
  const text = (v) => (typeof v === 'string' ? v : '');
  const question = text(a.question);
  const explanation = text(a.explanation);
  const raw = Array.isArray(a.choices) ? a.choices : [];
  const ready = question.trim().length > 0 && question.length <= limits.questionMax && explanation.length <= limits.explanationMax
    && raw.length >= limits.minChoices && raw.length <= limits.maxChoices
    && raw.every((c) => typeof c === 'string' && c.trim().length > 0 && c.length <= limits.choiceMax);
  return { question, explanation, choices: raw.slice(0, limits.maxChoices).map(text), closed: a.closed === true, ready };
}

/** The poll's fingerprint (PP2): question, explanation and each choice joined by U+001F, as stored. */
export function fingerprint(poll) {
  return hex32([poll.question, poll.explanation || '', ...poll.choices].join(US));
}

/** A vote's record key (PP3): the article, the poll's place and the fingerprint joined by U+001F. */
export function voteKey(subject, place, fp) {
  return hex32([subject, String(place), fp].join(US));
}

/**
 * Is this patch tile thunderbird.cafe's Article Poll (PP8, PP11)? Only by its author (the record's own account) and its
 * manifest's name, any version. → 'ours' | 'copy' (the name, another account: a republished copy) | null (not a poll).
 */
export function articlePoll(patchDid, tileRecord, limits = VOTES) {
  const tile = tileRecord && tileRecord.value && typeof tileRecord.value.tile === 'object' ? tileRecord.value.tile : null;
  if (!tile || !Array.isArray(tile.categories) || !tile.categories.includes('webquilt-patch')) return null;
  const name = typeof tile.name === 'string' ? tile.name.trim() : '';
  if (name !== limits.name) return null;
  return patchDid === limits.author ? 'ours' : 'copy';
}

/**
 * Each patch block in document order (each block, then the blocks in its slots), from quiltBlocks' tree: what the
 * vote's `poll` counts over. → [node]
 */
export function patchesInOrder(nodes) {
  const out = [];
  const walk = (list) => {
    for (const n of Array.isArray(list) ? list : []) {
      if (!n || typeof n !== 'object') continue;
      if (n.t === 'patch') { out.push(n); for (const kids of Object.values(n.slots || {})) walk(kids); }
      else if (n.t === 'quote' || n.t === 'item') walk(n.kids);
      else if (n.t === 'list') for (const kids of n.items || []) walk(kids);
    }
  };
  walk(nodes);
  return out;
}

/**
 * The polls' places (PP2): 1 for the first Article Poll in the article, 2 for the second… counting only blocks whose
 * patch is thunderbird.cafe's Article Poll. isPoll(node) → promise of true/false. → Map(node → place)
 */
export async function pollPlaces(nodes, isPoll, limits = VOTES) {
  const candidates = patchesInOrder(nodes).filter((n) => n.patch && n.patch.did === limits.author);
  const flags = await Promise.all(candidates.map((n) => Promise.resolve().then(() => isPoll(n)).catch(() => false)));
  const places = new Map();
  let place = 0;
  candidates.forEach((n, i) => { if (flags[i] && place < limits.maxPolls) places.set(n, ++place); });
  return places;
}

/** One record from listRecords, checked. → { did, rkey, subject, poll, fingerprint, choice, at } | null */
export function readVote(rec, did) {
  if (!rec || typeof rec !== 'object' || typeof rec.uri !== 'string') return null;
  const m = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(rec.uri);
  if (!m || m[1] !== did || m[2] !== VOTE_COLLECTION || !RKEY.test(m[3])) return null;
  const v = rec.value;
  if (!v || typeof v !== 'object' || (v.$type !== undefined && v.$type !== VOTE_COLLECTION)) return null;
  if (!isArticleUri(v.subject) || !Number.isInteger(v.poll) || v.poll < 1 || v.poll > VOTES.maxPolls) return null;
  if (typeof v.fingerprint !== 'string' || !HEX32.test(v.fingerprint)) return null;
  if (!Number.isInteger(v.choice) || v.choice < 0 || v.choice >= VOTES.maxChoices) return null;
  const t = typeof v.createdAt === 'string' ? Date.parse(v.createdAt) : NaN;
  return { did, rkey: m[3], subject: v.subject, poll: v.poll, fingerprint: v.fingerprint, choice: v.choice, at: Number.isFinite(t) ? t : 0 };
}

/** The record for a vote. poll: { subject, place, fingerprint, size (the number of choices) }. */
export function buildVoteRecord(poll, choice, createdAt = new Date().toISOString()) {
  if (!poll || !isArticleUri(poll.subject) || !Number.isInteger(poll.place) || poll.place < 1 || poll.place > VOTES.maxPolls) return null;
  if (!HEX32.test(poll.fingerprint || '') || !Number.isInteger(choice) || choice < 0 || choice >= Math.min(poll.size, VOTES.maxChoices)) return null;
  return { $type: VOTE_COLLECTION, subject: poll.subject, poll: poll.place, fingerprint: poll.fingerprint, choice, createdAt };
}

const pollId = (subject, place) => `${subject} ${place}`;
// One poll as it stands: its votes are counted only with this fingerprint (a changed poll starts afresh).
const askedId = (subject, place, fp) => `${subject} ${place} ${fp}`;

/** A step that failed: 'scope' (the sign-in predates votes), 'signin' (it ran out), 'closed', 'write' (not saved). */
export class VoteError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Asks the relay which accounts hold votes, 100 at a time. → { dids, ok } */
export async function voteAccounts({ fetchImpl = globalThis.fetch, limits = VOTES } = {}) {
  const dids = [];
  let cursor = null;
  try {
    for (let page = 0; page < Math.ceil(limits.maxAccounts / limits.relayPage) + 1; page++) {
      let url = `${limits.relay}/xrpc/com.atproto.sync.listReposByCollection?collection=${encodeURIComponent(limits.collection)}&limit=${limits.relayPage}`;
      if (cursor) url += `&cursor=${encodeURIComponent(cursor)}`;
      const r = await fetchJson(url, { timeoutMs: limits.relayMs, maxBytes: 1024 * 1024, fetchImpl });
      if (!r.ok || !Array.isArray(r.json?.repos)) throw new NetError('upstream', "The relay didn't list the accounts.");
      for (const x of r.json.repos) if (x && isDid(x.did) && !dids.includes(x.did)) dids.push(x.did);
      cursor = typeof r.json.cursor === 'string' && r.json.cursor && r.json.repos.length ? r.json.cursor : null;
      if (!cursor || dids.length >= limits.maxAccounts) break;
    }
    return { dids: dids.slice(0, limits.maxAccounts), ok: true };
  } catch {
    return { dids, ok: false };
  }
}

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

// Each account's newest vote per poll as asked (its fingerprint): Map(askedId → vote) from a list of its votes.
function newestByPoll(list) {
  const out = new Map();
  for (const v of list) {
    const k = askedId(v.subject, v.poll, v.fingerprint);
    const had = out.get(k);
    if (!had || v.at > had.at || (v.at === had.at && v.rkey > had.rkey)) out.set(k, v);
  }
  return out;
}

/**
 * What Raku keeps for votes while it's open.
 *   resolver: { account(did) → { pds } }   moderation: { profiles(dids), isAccountHidden(did) }
 *   auth: { putRecord(did, …), call(did, nsid, { body }) } (writing; reading needs no sign-in)
 * A poll is named as { subject, place, fingerprint, size } (size: how many choices it has).
 */
export function createVotes({ resolver, moderation, auth = null, fetchImpl = globalThis.fetch, now = () => Date.now(), limits = VOTES } = {}) {
  let kept = null;              // { at, value: { byPoll: Map(askedId → Map(did → vote)), ok } }
  let loading = null;
  const yours = new Map();      // did → [vote…] (everything the account holds, read from its own server)
  const wanted = new Map();     // `${did} ${pollId}` → { choice, fingerprint }   (the last choice, shown at once)
  const saving = new Map();
  const listeners = new Set();
  const changed = () => { for (const f of listeners) { try { f(); } catch { /* a poll gone */ } } };
  let afterSignIn = null;       // a vote kept while signing in in this tab, cast when its poll draws (claimAfterSignIn)

  async function accountVotes(did) {
    const { pds } = await resolver.account(did);
    const out = [];
    let cursor = null;
    for (let page = 0; page < limits.pages; page++) {
      let url = `${pds}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(did)}&collection=${encodeURIComponent(limits.collection)}&limit=${limits.pageSize}`;
      if (cursor) url += `&cursor=${encodeURIComponent(cursor)}`;
      const r = await fetchJson(url, { timeoutMs: limits.accountMs, maxBytes: 2 * 1024 * 1024, fetchImpl });
      if (r.status === 400 && /RepoNotFound|RepoTakendown|RepoDeactivated/.test(r.json?.error || '')) return out;
      if (!r.ok || !Array.isArray(r.json?.records)) throw new NetError('upstream', "The account's server didn't list its votes.");
      for (const rec of r.json.records) { const x = readVote(rec, did); if (x) out.push(x); }
      cursor = typeof r.json.cursor === 'string' && r.json.cursor && r.json.records.length ? r.json.cursor : null;
      if (!cursor) break;
    }
    return out;
  }

  /** Everyone's votes (PP7): each account's newest per poll; hidden accounts left out, not read. */
  async function pass({ fresh = false } = {}) {
    if (!fresh && kept && now() - kept.at < limits.keepMs) return kept.value;
    if (loading) return loading;
    loading = (async () => {
      const relay = await voteAccounts({ fetchImpl, limits });
      const dids = relay.dids;
      await moderation.profiles(dids).catch(() => null);
      const run = limiter(limits.atOnce);
      const byPoll = new Map();
      let unreachable = 0;
      await Promise.all(dids.map((did) => run(async () => {
        try {
          if (await moderation.isAccountHidden(did)) return;
          for (const [k, v] of newestByPoll(await accountVotes(did))) {
            if (!byPoll.has(k)) byPoll.set(k, new Map());
            byPoll.get(k).set(did, v);
          }
        } catch { unreachable++; }
      })));
      const value = { byPoll, ok: relay.ok, accounts: dids.length, unreachable };
      kept = { at: now(), value };
      return value;
    })().finally(() => { loading = null; });
    const v = await loading;
    changed();
    return v;
  }

  /** The current account's votes, read straight from its server. */
  async function readYours(did, { fresh = false } = {}) {
    if (!isDid(did)) return null;
    if (!fresh && yours.has(did)) return yours.get(did);
    const list = await accountVotes(did);
    yours.set(did, list);
    changed();
    return list;
  }

  // `did`'s records for this poll (any fingerprint), from its own server as read.
  const mineFor = (did, poll) => (yours.get(did) || []).filter((v) => v.subject === poll.subject && v.poll === poll.place);

  /** The choice `did` has in this poll as shown now (the last choice, else its newest matching vote). null: none. */
  function choiceOf(did, poll) {
    if (!isDid(did)) return null;
    const k = `${did} ${pollId(poll.subject, poll.place)}`;
    if (wanted.has(k)) { const w = wanted.get(k); return w.fingerprint === poll.fingerprint ? w.choice : null; }
    if (yours.has(did)) {
      const newest = newestByPoll(mineFor(did, poll)).get(askedId(poll.subject, poll.place, poll.fingerprint));
      return newest && newest.choice < poll.size ? newest.choice : null;
    }
    const v = kept ? kept.value.byPoll.get(askedId(poll.subject, poll.place, poll.fingerprint))?.get(did) : null;   // not read yet: the pass's
    return v && v.choice < poll.size ? v.choice : null;
  }

  /**
   * The counts shown for a poll: one per choice; each account once (its newest vote), only matching the fingerprint;
   * yours as shown now, never twice. null: not counted yet.
   */
  function counts(poll, did = null) {
    if (!kept) return null;
    const out = Array(poll.size).fill(0);
    const by = kept.value.byPoll.get(askedId(poll.subject, poll.place, poll.fingerprint));
    if (by) for (const [voter, v] of by) {
      if (isDid(did) && voter === did) continue;
      if (v.choice < poll.size) out[v.choice]++;
    }
    const mine = isDid(did) ? choiceOf(did, poll) : null;
    if (mine !== null) out[mine]++;
    return out;
  }

  const counted = () => !!kept;

  async function write(did, poll, choice) {
    if (!yours.has(did)) await readYours(did);
    const rkey = await voteKey(poll.subject, poll.place, poll.fingerprint);
    const mine = mineFor(did, poll);
    try {
      if (choice !== null) {
        const record = buildVoteRecord(poll, choice);
        if (!record) throw new VoteError('write', "This poll can't take that vote.");
        await auth.putRecord(did, { collection: limits.collection, rkey, record, validate: false });
      }
      // one per account per poll: any other record of yours for this poll goes (taking back: all of them)
      for (const v of mine) {
        if (choice !== null && v.rkey === rkey) continue;
        await auth.call(did, 'com.atproto.repo.deleteRecord', { body: { repo: did, collection: limits.collection, rkey: v.rkey } });
      }
      const rest = (yours.get(did) || []).filter((v) => !(v.subject === poll.subject && v.poll === poll.place));
      if (choice !== null) rest.push({ did, rkey, subject: poll.subject, poll: poll.place, fingerprint: poll.fingerprint, choice, at: now() });
      yours.set(did, rest);
    } catch (err) {
      if (err instanceof VoteError) throw err;
      if (err && (err.code === 'scope' || err.status === 403 || /scope/i.test(String(err.error || '')))) throw new VoteError('scope', "This sign-in doesn't allow votes yet.");
      if (err instanceof SignInNeeded) throw new VoteError('signin', 'This account is no longer signed in here.');
      throw new VoteError('write', "Couldn't save your vote.");
    }
  }

  /**
   * Votes in a poll as `did` (choice) or takes the vote back (null): shown at once; saved in the background, only the
   * last choice (PP3, as hearts). closed: nothing is saved (PP7). → a promise of the saved choice; on failure the vote
   * goes back as the server has it and the promise rejects with a VoteError.
   */
  function set(did, poll, choice, { closed = false } = {}) {
    if (closed) return Promise.reject(new VoteError('closed', 'This poll is closed.'));
    if (choice !== null && (!Number.isInteger(choice) || choice < 0 || choice >= poll.size)) return Promise.reject(new VoteError('write', "This poll can't take that vote."));
    const k = `${did} ${pollId(poll.subject, poll.place)}`;
    wanted.set(k, { choice, fingerprint: poll.fingerprint });
    changed();
    if (saving.has(k)) return saving.get(k);
    const p = (async () => {
      let last;
      try {
        for (;;) {
          last = wanted.get(k);
          await write(did, poll, last.choice);
          if (wanted.get(k) === last) break;
        }
        wanted.delete(k);
        return last.choice;
      } catch (err) {
        wanted.delete(k);
        throw err;
      } finally {
        saving.delete(k);
        changed();
      }
    })();
    saving.set(k, p);
    return p;
  }

  /** Called whenever a count or a vote may have changed. → stop listening */
  function onChange(f) { listeners.add(f); return () => listeners.delete(f); }
  const redraw = () => changed();

  /** A vote kept while signing in in this tab (PP5): { subject, place, fingerprint, choice }. */
  function keepAfterSignIn(v) { afterSignIn = v && typeof v === 'object' ? { ...v } : null; }
  /** The kept vote, if it is for this poll (taken once). */
  function claimAfterSignIn(poll) {
    const v = afterSignIn;
    if (!v || v.subject !== poll.subject || v.place !== poll.place || v.fingerprint !== poll.fingerprint) return null;
    afterSignIn = null;
    return Number.isInteger(v.choice) && v.choice >= 0 && v.choice < poll.size ? v.choice : null;
  }

  return { pass, readYours, choiceOf, counts, counted, set, onChange, redraw, keepAfterSignIn, claimAfterSignIn,
    get cached() { return kept ? kept.value : null; } };
}
