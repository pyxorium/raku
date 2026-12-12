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
