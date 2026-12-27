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
import { readWorldRecord, worldFileName, tooBigWords, cleanTitle } from './worlds.js';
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
  if (record.home === true) r.home = true;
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

/** The calls for reading a friend's private world as `did` (part C): @atproto/lex-space, loaded only now (its own
 *  chunk), with this account's delegation token. load: the module (the tests hand in a stand-in). */
export async function friendCalls({ auth, did, target, load = () => import('./space-friend.js'), options = {} }) {
  const { friendSpace } = await load();
  const own = createSpaceCalls(auth, did);
  return friendSpace({ ...options, did, space: target.space, getToken: (sp) => own.getDelegationToken(sp) });
}

/**
 * Opens a private world. target: parseTarget's 'private-world'. did: the signed-in account reading it. handle: its
 * handle. The builder reads with their own sign-in (part B); anyone else needs `friend`, the calls friendCalls made
 * (part C): a member gets the world, anyone else "This world is private" (PW9: the same answer whether it exists or
 * not). builderHandle: the builder's handle, for a friend's save sheet and the tab.
 * → { title, tileUri, info } shaped as app.js's loadWorld, with info.private and info.skey, so the builder's save sheet
 * saves it back into its own space (a friend's says copies come later, part D); info.did is always the builder's.
 * PrivateWorldError otherwise.
 */
export async function loadPrivateWorld({ auth, did, handle = null, target, onTitle = () => {}, friend = null, builderHandle = null }) {
  const own = !!did && did === target.authority;
  if (!did || (!own && !friend)) throw new PrivateWorldError('private', PRIVATE_WORDS.title);
  const calls = own ? createSpaceCalls(auth, did) : friend;
  const space = target.space;
  const fail = (err) => {
    if (err && NOT_THERE.has(err.error)) throw new PrivateWorldError('private', own ? PRIVATE_WORDS.gone : PRIVATE_WORDS.title);
    if (err && (err.status === 403 || err.error === 'InsufficientScope' || err.error === 'ScopeMissing')) throw new PrivateWorldError('signin', PRIVATE_WORDS.signin);
    if (err instanceof SignInNeeded) throw err;
    if (err && err.error === 'TooBig') throw new PrivateWorldError('too-big', 'This world is too big to open here.');
    if (err && err.error === 'Unverified') throw new PrivateWorldError('changed', 'The world’s record didn’t check out against its builder’s key.');
    throw new PrivateWorldError('upstream', err?.message ? `The world couldn’t be read: ${err.message}` : 'The world couldn’t be read.');
  };
  // (a friend: the credential first, so "not added" is known before anything else is asked)
  if (!own) { try { await friend.authorize(); } catch (err) { fail(err); } }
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
  const builder = target.authority;
  return { title: w.title, tileUri: w.tile || WORLDS.tile,
    info: { uri: target.uri, cid: rec.cid, did: builder, rkey: target.rkey, name: worldFileName(w.title), title: w.title, license: w.license,
      handle: own ? handle || did : builderHandle || builder, createdAt: w.createdAt, basedOn: w.basedOn, pack: w.pack, bytes: bytes.slice().buffer,
      gates: readNamedGateways(rec.value), poster: w.poster, recipe: w.recipe, home: w.home, tileRef: w.tileRef || null, private: true, skey: target.skey,
      ...(own ? {} : { sharedWith: did }) } };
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
      out.push({ skey: rec.rkey, uri: v.world, title: v.title.slice(0, 300), poster: pc, createdAt: v.createdAt || null, updatedAt: v.updatedAt || null, home: v.home === true,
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

// ---- Copies, Edit (part D1, Dec 12; claude/blocks-private-worlds-notes.md, "Part D1 as built") ----

/** Is this basedOn a private world's address (at:space/…)? A world based on someone's private world is always private
 *  (D1): no "Who can see it" choice, no Make public copy ("only they can make it public"). */
export const basedOnPrivate = (basedOn) => !!basedOn && typeof basedOn.uri === 'string' && basedOn.uri.startsWith('at:space/');

/** One of your own private worlds' record, read from its space (Edit, Make public copy). entry: listPrivateWorlds'.
 *  → { value, cid, world (readWorldRecord's world) }; PrivateWorldError when it can't be read. */
export async function readOwnPrivateWorld({ auth, did, entry }) {
  const calls = createSpaceCalls(auth, did);
  let rec;
  try { rec = await calls.getRecord({ space: entry.target.space, collection: WORLDS.collection, rkey: entry.target.rkey }); } catch (err) {
    if (err && NOT_THERE.has(err.error)) throw new PrivateWorldError('private', PRIVATE_WORDS.gone);
    throw err;
  }
  const r = readWorldRecord(rec && rec.value);
  if (!r.world) throw new PrivateWorldError('unreadable', 'Raku can’t read this world’s record.');
  return { value: rec.value, cid: rec.cid, world: r.world };
}

/**
 * Edit (D1): a private world's title and licence, written back into its own space (the same record, updatedAt now),
 * and its entry in your list kept in step (savePrivately with `before`). A new licence applies to copies made from now
 * on. → savePrivately's answer ({ uri, cid, listed, … }) and the record written.
 */
export async function editPrivateWorld({ auth, did, entry, value, title, license, now = () => new Date().toISOString(), indexKnown = null }) {
  const t = cleanTitle(title);
  if (!t) throw new Error('Give the world a title.');
  const record = { ...value, title: t, contentRights: { ...(value.contentRights || {}), license }, updatedAt: now() };
  if (record.poster && typeof record.poster === 'object') record.poster = { ...record.poster, alt: `A view in the block world “${t}”.` };
  const out = await savePrivately({ auth, did, record, indexKnown,
    before: { skey: entry.skey, rkey: entry.target.rkey, createdAt: entry.createdAt || value.createdAt } });
  return { ...out, record };
}

/**
 * A private world's record written back into its own space as it is given (part D2: a gateway renamed from My worlds'
 * Gateways), its list entry kept in step. value: the whole record. → savePrivately's answer and the record written.
 */
export async function savePrivateWorldValue({ auth, did, entry, value, indexKnown = null }) {
  const record = { ...value, $type: WORLDS.collection };
  const out = await savePrivately({ auth, did, record, indexKnown,
    before: { skey: entry.skey, rkey: entry.target.rkey, createdAt: entry.createdAt || value.createdAt } });
  return { ...out, record };
}

/**
 * Make a public copy (PW4, D1): a new ordinary cafe.thunderbird.blocks.world record in your repo, at a new address;
 * the private world stays as it is. Its file and picture are read from the private world's space (checked against their
 * CIDs) and uploaded again as ordinary uploads, so they become public by being used in a public record (stage 0 (a)).
 * The copy doesn't name the private world (no at:space/… address in a public record); a basedOn naming a public world
 * is kept (its credit). A world based on someone else's private world is refused ('copy-private'). license: the copy's.
 * → { uri, cid, rkey, record }.
 */
export async function makePublicCopy({ auth, did, entry, license, newKey, now = () => new Date().toISOString(), read = null }) {
  const got = read || await readOwnPrivateWorld({ auth, did, entry });
  const { value, world } = got;
  if (basedOnPrivate(world.basedOn)) throw new PrivateWorldError('copy-private', 'This world is based on someone else’s private world: only they can make it public.');
  const calls = createSpaceCalls(auth, did);
  const space = entry.target.space;
  const fileBytes = await calls.getBlob({ space, cid: world.file.cid, maxBytes: WORLDS.maxBytes });
  if ((await rawCid(fileBytes)) !== world.file.cid) throw new PrivateWorldError('changed', 'The world’s file didn’t match its record.');
  let posterBytes = null;
  if (world.poster) {
    posterBytes = await calls.getBlob({ space, cid: world.poster, maxBytes: WORLDS.posterMaxBytes }).catch(() => null);
    if (posterBytes && (await rawCid(posterBytes)) !== world.poster) posterBytes = null;
  }
  const fileRef = await auth.uploadBlob(did, fileBytes, 'application/gzip');
  const posterRef = posterBytes ? await auth.uploadBlob(did, posterBytes, 'image/jpeg') : null;
  const record = { ...value, $type: WORLDS.collection, world: fileRef, contentRights: { ...(value.contentRights || {}), license }, createdAt: now() };
  delete record.updatedAt;
  delete record.home;                                       // (your home stays the private one: a copy is an ordinary world)
  if (posterRef && value.poster) record.poster = { ...value.poster, image: posterRef };
  else delete record.poster;
  if (!world.basedOn) delete record.basedOn;
  else record.basedOn = { uri: world.basedOn.uri, cid: world.basedOn.cid };
  const rkey = newKey();
  const { uri, cid } = await auth.putRecord(did, { collection: WORLDS.collection, rkey, record });
  return { uri, cid, rkey, record };
}

// ---- Sharing (part C: PW3, PW9, PW12) ----

/** The people a private world is shared with (its memberspace's member list, read-only members; the builder isn't
 *  listed): [did], at most `pages` pages of 100. */
export async function listWorldMembers({ auth, did, space, pages = 5 }) {
  const calls = createSpaceCalls(auth, did);
  const out = [];
  let cursor;
  for (let i = 0; i < pages; i++) {
    const got = await calls.listMembers({ space, limit: 100, cursor });
    for (const m of (got && Array.isArray(got.members) ? got.members : [])) {
      if (m && typeof m.did === 'string' && m.did !== did && m.read && !out.includes(m.did)) out.push(m.did);
    }
    cursor = got && typeof got.cursor === 'string' && got.cursor ? got.cursor : null;
    if (!cursor) break;
  }
  return out;
}
/** Adds people to a private world, read-only (PW1: they open and play it, they don't save over it). */
export function addWorldMembers({ auth, did, space, dids }) {
  const calls = createSpaceCalls(auth, did);
  return calls.putMembers({ space, members: dids.filter((d) => d !== did).map((d) => ({ did: d, read: true, write: false })) });
}
/** Takes someone off a private world. They may still open it within the hour (a credential already issued). Anyone
 *  listening (onMemberRemoved: a room's building together, private worlds stage 3, S3-8) hears it once it's done. */
export async function removeWorldMember({ auth, did, space, member }) {
  const out = await createSpaceCalls(auth, did).removeMembers({ space, dids: [member] });
  for (const fn of [...removedListeners]) { try { fn({ did, space, member }); } catch (err) { console.warn('[raku] after removing someone', err); } }
  return out;
}
const removedListeners = new Set();
/** S3-8: hear when someone is taken off one of your private worlds (by any Share box); → a function that stops it. */
export function onMemberRemoved(fn) { removedListeners.add(fn); return () => removedListeners.delete(fn); }
/** The words said on removing someone (PW3): never "at once". */
export const REMOVED_WORDS = 'They can’t open it once their current access runs out, within the hour.';

const sharedIndex = (did) => spaceRef({ authority: did, spaceType: PRIVATE_WORLDS.index, skey: PRIVATE_WORLDS.indexKey });

/** Your "Shared with me" entries (sharedWorldRef in your list space), most recently opened first:
 *  [{ rkey, uri, sharedBy, title, firstOpenedAt, lastOpenedAt, target }]. Entries whose address isn't a private world
 *  of the account named as sharedBy are left out. No list yet = empty. */
export async function listSharedWorlds({ auth, did, pages = 5 }) {
  const calls = createSpaceCalls(auth, did);
  const out = [];
  let cursor;
  for (let i = 0; i < pages; i++) {
    let got;
    try { got = await calls.listRecords({ space: sharedIndex(did), collection: PRIVATE_WORLDS.shared, limit: 100, cursor }); } catch (err) {
      if (err && NOT_THERE.has(err.error)) return out;
      throw err;
    }
    for (const rec of (got && Array.isArray(got.records) ? got.records : [])) {
      const v = rec && rec.value;
      const t = v && readPrivateWorldUri(v.world);
      if (!t || t.authority !== v.sharedBy || t.authority === did || typeof rec.rkey !== 'string') continue;
      out.push({ rkey: rec.rkey, uri: v.world, sharedBy: v.sharedBy, title: cleanTitle(v.title),
        firstOpenedAt: v.firstOpenedAt || null, lastOpenedAt: v.lastOpenedAt || null,
        target: { ok: true, kind: 'private-world', authority: t.authority, skey: t.skey, rkey: t.rkey, space: t.space, uri: v.world } });
    }
    cursor = got && typeof got.cursor === 'string' && got.cursor ? got.cursor : null;
    if (!cursor) break;
  }
  const when = (x) => x.lastOpenedAt || x.firstOpenedAt || '';
  return out.sort((a, b) => (when(a) < when(b) ? 1 : when(a) > when(b) ? -1 : 0));
}

/** The "Shared with me" entry for a world (cafe.thunderbird.blocks.sharedWorldRef). No picture: a blob from another
 *  account can't be named in your records (PW12); Raku fetches it with the credential. */
export function sharedWorldRefRecord({ uri, sharedBy, title, firstOpenedAt, lastOpenedAt }) {
  const r = { $type: PRIVATE_WORLDS.shared, world: uri, sharedBy, firstOpenedAt };
  const t = cleanTitle(title);
  if (t) r.title = t;                                   // (the world record's limits: 100 graphemes, as the lexicon)
  if (lastOpenedAt) r.lastOpenedAt = lastOpenedAt;
  return r;
}

/**
 * The first time a friend's Raku opens a shared world and it answers (PW9): an entry in the friend's own list, found
 * again rather than written twice (the same world address), its title and lastOpenedAt kept up to date. Best effort:
 * opening never waits on it or fails because of it. → 'added' | 'updated' | 'skipped' (a sign-in without the list).
 */
export async function rememberSharedWorld({ auth, did, target, title, now = () => new Date().toISOString(), newKey, indexKnown = null }) {
  if (!did || did === target.authority) return 'skipped';
  if (auth.coversSharedList && !auth.coversSharedList(did)) return 'skipped';
  const calls = createSpaceCalls(auth, did);
  if (!indexKnown || !indexKnown.has(did)) {
    await calls.createSpace({ spaceType: PRIVATE_WORLDS.index, skey: PRIVATE_WORLDS.indexKey, policy: { ...PRIVATE_WORLDS.indexPolicy }, alreadyOk: true });
    indexKnown?.add(did);
  }
  const all = await listSharedWorlds({ auth, did });
  const found = all.find((e) => e.uri === target.uri);
  const stamp = now();
  const record = sharedWorldRefRecord({ uri: target.uri, sharedBy: target.authority, title,
    firstOpenedAt: found ? found.firstOpenedAt || stamp : stamp, lastOpenedAt: stamp });
  await calls.putRecord({ space: sharedIndex(did), collection: PRIVATE_WORLDS.shared, rkey: found ? found.rkey : newKey(), record });
  return found ? 'updated' : 'added';
}

/** Takes a world off your "Shared with me" (only your entry: the world is its builder's). */
export function forgetSharedWorld({ auth, did, rkey }) {
  return createSpaceCalls(auth, did).deleteRecord({ space: sharedIndex(did), collection: PRIVATE_WORLDS.shared, rkey });
}

/** A shared world's title and picture as its builder last saved it, read with the credential (friend: friendCalls).
 *  → { title, poster: blob: URL or null }, or null when it no longer answers (removed, deleted). */
export async function peekSharedWorld({ friend, entry, makeUrl = (b) => URL.createObjectURL(b) }) {
  let rec;
  try { await friend.authorize(); rec = await friend.getRecord({ collection: WORLDS.collection, rkey: entry.target.rkey }); } catch { return null; }
  const r = readWorldRecord(rec && rec.value);
  if (!r.world) return null;
  let poster = null;
  if (r.world.poster) {
    const bytes = await friend.getBlob({ cid: r.world.poster, maxBytes: WORLDS.posterMaxBytes }).catch(() => null);
    if (bytes && (await rawCid(bytes)) === r.world.poster) poster = makeUrl(new Blob([bytes], { type: 'image/jpeg' }));
  }
  return { title: r.world.title, poster };
}
