// Private worlds (claude/blocks-private-worlds-notes.md, PW1 to PW13; stage 2): saving a block world into a space of its
// own, and keeping your list of private worlds. No DOM here (tested in Node); world-save-ui.js asks "Who can see it" (PW7)
// and calls savePrivately.
//
// A private world (PW1, PW2, PW10): one memberspace per world, its builder the authority, nobody else in it until the
// Share box adds them (part C); no publicRead, never allowedApps. Its key is a TID; the world record inside has its own.
// Your list (PW2, PW11, PW12): one personalspace per account (cafe.thunderbird.blocks.worldIndex, key self), made the
// first time it's needed, holding a worldRef per private world you built, keyed by the world's space key, so saving the
// same world again updates its one entry.
// The world's file and picture go up as ordinary uploads (the two upload permissions cover them); used only by space
// records, they stay private (stage 0 (a): sync.getBlob answers "Blob not found").
import { PRIVATE_WORLDS, WORLDS } from './config.js';
import { createSpaceCalls, spaceRef, readSpaceUri } from './spaces.js';
import { readWorldRecord, worldFileName, tooBigWords } from './worlds.js';
import { readNamedGateways } from './portals.js';
import { rawCid } from './tables/pinned.js';
import { SignInNeeded } from './auth.js';

/** Why a private world couldn't be opened: code 'private' ("This world is private": not yours, or not there, or no
 *  longer shared; the server doesn't say which, PW9), 'signin' (your sign-in is from before private worlds), 'too-big',
 *  'unreadable', 'changed', or 'upstream' (worth trying again). */
export class PrivateWorldError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
/** The plain words for "This world is private" (PW9), shown to anyone who can't open it. */
export const PRIVATE_WORDS = Object.freeze({
  title: 'This world is private',
  line: 'Only its builder and the people they add can open it. If you were added, sign in to Raku with that account.',
  gone: 'This private world isn’t there any more, or this account can’t open it.',
  signin: 'Your sign-in is from before private worlds. Sign in again (the account menu) to open them.',
});
const NOT_THERE = new Set(['SpaceNotFound', 'RecordNotFound', 'RepoNotFound', 'NotAuthorized']);

/** The list entry for a private world (cafe.thunderbird.blocks.worldRef): a copy of what My worlds shows. */
export function worldRefRecord({ uri, record, createdAt, updatedAt = null }) {
  const r = { $type: PRIVATE_WORLDS.ref, world: uri, title: record.title };
  if (record.poster) r.poster = record.poster;
  if (record.tile) r.tile = { uri: record.tile.uri, cid: record.tile.cid };
  r.createdAt = createdAt;
  if (updatedAt) r.updatedAt = updatedAt;
  return r;
}

/**
 * Saves a world record privately. auth, did: the signed-in account. record: the world record as worldRecord() made it
 * (its blobs uploaded already). before: the private world saved earlier ({ skey, rkey, createdAt }) to save again, or
 * null for a new one. newKey: makes a TID.
 * → { uri (the record's at:space/… address), cid, space, skey, rkey }.
 * A new world's space is made first; if writing the world into it then fails, the empty space is taken away again
 * (best effort) so no empty private world is left behind. The list entry is written last: if only that fails, the world
 * is saved and the error says so (listed: false), for the sheet to mention.
 */
export async function savePrivately({ auth, did, record, before = null, newKey, indexKnown = null }) {
  const calls = createSpaceCalls(auth, did);
  const P = PRIVATE_WORLDS;
  const skey = before ? before.skey : newKey();
  const rkey = before ? before.rkey : newKey();
  let space;
  if (before) space = spaceRef({ authority: did, spaceType: P.space, skey });
  else space = await calls.createSpace({ spaceType: P.space, skey, policy: { ...P.worldPolicy } });
  let wrote;
  try {
    wrote = await calls.putRecord({ space, collection: WORLDS.collection, rkey, record });
  } catch (err) {
    if (!before) { try { await calls.deleteSpace(space); } catch { /* left for later: an empty space shows nowhere */ } }
    throw err;
  }
  let listed = true;
  try {
    if (!indexKnown || !indexKnown.has(did)) {
      await calls.createSpace({ spaceType: P.index, skey: P.indexKey, policy: { ...P.indexPolicy }, alreadyOk: true });
      indexKnown?.add(did);
    }
    const index = spaceRef({ authority: did, spaceType: P.index, skey: P.indexKey });
    await calls.putRecord({ space: index, collection: P.ref, rkey: skey,
      record: worldRefRecord({ uri: wrote.uri, record, createdAt: before ? before.createdAt || record.createdAt : record.createdAt, updatedAt: record.updatedAt || null }) });
  } catch (err) {
    console.warn('[raku] a private world was saved, but its entry in your list wasn’t', err);
    listed = false;
  }
  return { uri: wrote.uri, cid: wrote.cid, space, skey, rkey, listed };
}

/** Is this address a private world's record (at:space/…/cafe.thunderbird.blocks.privateWorld/…/cafe.thunderbird.blocks.world/…)? */
export function readPrivateWorldUri(uri) {
  const r = readSpaceUri(uri);
  return r && r.spaceType === PRIVATE_WORLDS.space && r.collection === WORLDS.collection && r.author === r.authority ? r : null;
}

/**
 * Opens one of your own private worlds (part B: the reader is the world's builder; a friend's comes in part C).
 * target: parseTarget's 'private-world'. did: the signed-in account that built it. handle: its handle.
 * → { title, tileUri, info } shaped as app.js's loadWorld, with info.private and info.skey, so the save sheet saves it
 * back into its own space. PrivateWorldError otherwise.
 */
export async function loadPrivateWorld({ auth, did, handle = null, target, onTitle = () => {} }) {
  if (!did || did !== target.authority) throw new PrivateWorldError('private', PRIVATE_WORDS.title);
  const calls = createSpaceCalls(auth, did);
  const space = target.space;
  const fail = (err) => {
    if (err && NOT_THERE.has(err.error)) throw new PrivateWorldError('private', PRIVATE_WORDS.gone);
    if (err && (err.status === 403 || err.error === 'InsufficientScope' || err.error === 'ScopeMissing')) throw new PrivateWorldError('signin', PRIVATE_WORDS.signin);
    if (err instanceof SignInNeeded) throw err;
    throw new PrivateWorldError('upstream', err?.message ? `The world couldn’t be read: ${err.message}` : 'The world couldn’t be read.');
  };
  let rec;
  try { rec = await calls.getRecord({ space, collection: WORLDS.collection, rkey: target.rkey }); } catch (err) { fail(err); }
  const r = readWorldRecord(rec && rec.value);
  if (r.tooBig) throw new PrivateWorldError('too-big', `This world is too big to open here. ${tooBigWords(r)}`);
  if (!r.world) throw new PrivateWorldError('unreadable', 'Raku can’t open this world: its record isn’t one it can read.');
  onTitle(r.world.title);
  let bytes;
  try { bytes = await calls.getBlob({ space, cid: r.world.file.cid, maxBytes: WORLDS.maxBytes }); } catch (err) { fail(err); }
  if ((await rawCid(bytes)) !== r.world.file.cid) throw new PrivateWorldError('changed', 'The world’s file didn’t match its record.');
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) throw new PrivateWorldError('changed', 'The world’s file isn’t one the game can open.');
  const w = r.world;
  return { title: w.title, tileUri: w.tile || WORLDS.tile,
    info: { uri: target.uri, cid: rec.cid, did, rkey: target.rkey, name: worldFileName(w.title), title: w.title, license: w.license,
      handle: handle || did, createdAt: w.createdAt, basedOn: w.basedOn, pack: w.pack, bytes: bytes.slice().buffer,
      gates: readNamedGateways(rec.value), poster: w.poster, recipe: w.recipe, private: true, skey: target.skey } };
}

/** Your list of private worlds you built (the worldRef entries), newest first: [{ skey, uri, title, poster (cid),
 *  createdAt, updatedAt, target }]. An entry whose address isn't one of your private worlds is left out. A list that was
 *  never made (no private worlds yet) is an empty list. At most `pages` pages of 100. */
export async function listPrivateWorlds({ auth, did, pages = 5 }) {
  const calls = createSpaceCalls(auth, did);
  const space = spaceRef({ authority: did, spaceType: PRIVATE_WORLDS.index, skey: PRIVATE_WORLDS.indexKey });
  const out = [];
  let cursor;
  for (let i = 0; i < pages; i++) {
    let got;
    try { got = await calls.listRecords({ space, collection: PRIVATE_WORLDS.ref, limit: 100, cursor }); } catch (err) {
      if (err && NOT_THERE.has(err.error)) return out;
      throw err;
    }
    for (const rec of (got && Array.isArray(got.records) ? got.records : [])) {
      const v = rec && rec.value;
      const t = v && readPrivateWorldUri(v.world);
      if (!t || t.authority !== did || t.skey !== rec.rkey || typeof v.title !== 'string') continue;
      const pc = v.poster && v.poster.image && v.poster.image.ref && typeof v.poster.image.ref.$link === 'string' ? v.poster.image.ref.$link : null;
      out.push({ skey: rec.rkey, uri: v.world, title: v.title.slice(0, 300), poster: pc, createdAt: v.createdAt || null, updatedAt: v.updatedAt || null,
        target: { ok: true, kind: 'private-world', authority: t.authority, skey: t.skey, rkey: t.rkey, space: t.space, uri: v.world } });
    }
    cursor = got && typeof got.cursor === 'string' && got.cursor ? got.cursor : null;
    if (!cursor) break;
  }
  const when = (x) => x.updatedAt || x.createdAt || '';
  return out.sort((a, b) => (when(a) < when(b) ? 1 : when(a) > when(b) ? -1 : 0));
}

/** A private world's picture from your own space, checked against its CID, as a blob: URL; null when there's none. */
export async function privatePosterUrl({ auth, did, entry, makeUrl = (b) => URL.createObjectURL(b) }) {
  if (!entry.poster) return null;
  const calls = createSpaceCalls(auth, did);
  const bytes = await calls.getBlob({ space: entry.target.space, cid: entry.poster, maxBytes: WORLDS.posterMaxBytes }).catch(() => null);
  if (!bytes || (await rawCid(bytes)) !== entry.poster) return null;
  return makeUrl(new Blob([bytes], { type: 'image/jpeg' }));
}

/** Deletes one of your private worlds: its whole space (the world, anything else in it), then its entry in your list.
 *  The space first, so a world is never left without its builder knowing; an entry left behind is skipped next time
 *  (its space answers SpaceNotFound) and removed here when it can be. */
export async function deletePrivateWorld({ auth, did, entry }) {
  const calls = createSpaceCalls(auth, did);
  try { await calls.deleteSpace(entry.target.space); } catch (err) { if (!(err && err.error === 'SpaceNotFound')) throw err; }
  const index = spaceRef({ authority: did, spaceType: PRIVATE_WORLDS.index, skey: PRIVATE_WORLDS.indexKey });
  await calls.deleteRecord({ space: index, collection: PRIVATE_WORLDS.ref, rkey: entry.skey });
}
