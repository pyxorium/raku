// Private tiles (private worlds stage 2, part E1; claude/blocks-private-worlds-stage2e-notes.md, E-1 to E-13; PW8, PW13):
// any tile (an ing.dasl.masl record) kept in one of Raku's own private spaces opens in Raku for its builder and the people
// they added, from its own files in the space. No DOM here (tested in Node); app.js opens the tab (openPrivateTile) and
// world-pages.js offers the lab's test tile.
//
// Reading: the builder reads with their own sign-in (spaces.js createSpaceCalls); anyone else with a space credential
// (private-worlds.js friendCalls, @atproto/lex-space loaded only then). Every file is checked against its CID before the
// tile gets it (lex-space checks a friend's too; Raku checks again, as for worlds), through a path loader shaped as
// tiles.js createPathLoader, so the loading server and the tile's sandbox are the same as for any tile. Someone the
// builder didn't add sees "This tile is private", the same answer whether it exists or not (PW9, E-13).
//
// The lab's test tile (PW13, E-8, E-9): a small public tile of ours, copied into one of your private worlds' spaces: its
// record read (pinned at its CID), every file read and checked, uploaded again from your account exactly as it is (E-10:
// uploads of any type), and the record written into the space with the new file references. Nothing public names the
// private world, and the copy carries no link back to the original.
import { PRIVATE_TILES, COLLECTION, LIMITS } from './config.js';
import { createSpaceCalls } from './spaces.js';
import { describeTile, blobCidOf, maslResponse, NOT_FOUND } from './tiles.js';
import { rawCid, encodeDagCbor } from './tile-save.js';
import { base32Lower } from './tile-file.js';
import { SignInNeeded } from './auth.js';

/** The plain words (E-2, E-3, E-5, E-13). */
export const PRIVATE_TILE_WORDS = Object.freeze({
  title: 'This tile is private',
  line: 'Only its builder and the people they add can open it. If you were added, sign in to Raku with that account.',
  gone: 'This private tile isn’t there any more, or this account can’t open it.',
  signin: 'Your sign-in is from before private tiles. Sign in again (the account menu) to open them.',
  opening: 'Opening this private tile…',
  tab: 'Private tile',
  note: (who) => `Private tile by ${who} · opens only in Raku, for its builder and the people they’ve added`,
  noSaves: 'This private tile can’t save records yet: saving from private tiles comes later.',
  noWays: 'Ways from private tiles come later.',
  uploads: 'Saving tiles privately wasn’t allowed (it needs uploading files of any type), so Raku can’t copy the tile. Try again and approve it.',
});
// (the same server answers as a private world's: the space or the record not there, or not shared with this account)
const NOT_THERE = new Set(['SpaceNotFound', 'RecordNotFound', 'RepoNotFound', 'NotAuthorized']);

/** Why a private tile couldn't be opened or placed: 'private' (PW9), 'signin', 'unreadable', 'changed', 'too-big',
 *  'uploads' (the sign-in can't upload a tile's files), or 'upstream' (worth trying again). */
export class PrivateTileError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function failWith(err, own) {
  if (err instanceof PrivateTileError || err instanceof SignInNeeded) return err;
  if (err && NOT_THERE.has(err.error)) return new PrivateTileError('private', own ? PRIVATE_TILE_WORDS.gone : PRIVATE_TILE_WORDS.title);
  if (err && (err.status === 403 || err.error === 'InsufficientScope' || err.error === 'ScopeMissing')) return new PrivateTileError('signin', PRIVATE_TILE_WORDS.signin);
  if (err && err.error === 'TooBig') return new PrivateTileError('too-big', 'This tile is too large to open here.');
  if (err && err.error === 'Unverified') return new PrivateTileError('changed', 'The tile’s record didn’t check out against its builder’s key.');
  return new PrivateTileError('upstream', err?.message ? `The tile couldn’t be read: ${err.message}` : 'The tile couldn’t be read.');
}

/**
 * Reads a private tile's record. target: parseTarget's 'private-tile'. did: the signed-in account reading it (the
 * builder's own sign-in reads it as theirs); friend: friendCalls' calls for anyone else (part C), the credential first,
 * so "not added" is known before anything else is asked.
 * → { value, cid, d (describeTile's answer), getBlob(cid, maxBytes) → Uint8Array, own }. PrivateTileError otherwise.
 */
export async function readPrivateTile({ auth, did, target, friend = null }) {
  const own = !!did && did === target.authority;
  if (!did || (!own && !friend)) throw new PrivateTileError('private', PRIVATE_TILE_WORDS.title);
  const calls = own ? createSpaceCalls(auth, did) : friend;
  const space = target.space;
  if (!own) { try { await friend.authorize(); } catch (err) { throw failWith(err, own); } }
  let rec;
  try { rec = await calls.getRecord({ space, collection: COLLECTION, rkey: target.rkey }); } catch (err) { throw failWith(err, own); }
  if (!rec || !rec.value || typeof rec.value !== 'object') throw new PrivateTileError('unreadable', 'Raku can’t open this tile: its record isn’t one it can read.');
  const d = describeTile({ value: rec.value, cid: rec.cid });
  if (!d.ok) throw new PrivateTileError('unreadable', d.reason);
  const getBlob = async (cid, maxBytes) => {
    try { return await calls.getBlob({ space, cid, maxBytes }); } catch (err) { throw failWith(err, own); }
  };
  return { value: rec.value, cid: rec.cid, d, getBlob, own };
}

/**
 * A path loader for a private tile: the object @dasl/tile-loader's Tile asks for each file, as createPathLoader's, with
 * the files from the space (getBlob), each checked against its CID (a file that doesn't match isn't handed over), kept
 * for this tile while it runs (a CID asked twice is read once), and the tile's whole allowance (LIMITS.maxBytes) kept.
 * onFile(path, ok, err) and onData(path, bytes) as createPathLoader's.
 */
export function spaceTileLoader({ getBlob, manifest, limits = LIMITS, onFile = () => {}, onData = null }) {
  const budget = { left: limits.maxBytes };
  const kept = new Map();      // cid → Promise<Uint8Array | null>
  const fetchOnce = (cid) => {
    let p = kept.get(cid);
    if (!p) {
      p = (async () => {
        const bytes = await getBlob(cid, Math.max(0, budget.left));
        if (!bytes || (await rawCid(bytes)) !== cid) return null;
        budget.left -= bytes.byteLength;
        return bytes;
      })();
      kept.set(cid, p);
      p.catch(() => kept.delete(cid));
    }
    return p;
  };
  return {
    budget,
    async resolvePath(path) {
      const entry = manifest?.resources?.[path] || (path === '/' ? manifest?.resources?.['/index.html'] : null);
      const cid = blobCidOf(entry);
      if (!cid) { onFile(path, false, null); return NOT_FOUND; }
      try {
        const bytes = await fetchOnce(cid);
        if (!bytes) { onFile(path, false, null); return NOT_FOUND; }
        const data = bytes.slice().buffer;               // a fresh copy each time (the loader may hand the buffer on)
        if (onData) { try { onData(path, data); } catch { /* only a note */ } }
        onFile(path, true, null);
        return maslResponse(entry, data);
      } catch (err) {
        onFile(path, false, err);
        return NOT_FOUND;
      }
    },
  };
}

/** The bytes of a private tile's icon (its manifest's first icon), checked against its CID, at most iconBytes; null when
 *  there's none or it can't be read. */
export async function privateTileIcon({ getBlob, manifest, maxBytes = PRIVATE_TILES.iconBytes }) {
  const icons = Array.isArray(manifest?.icons) ? manifest.icons : [];
  const entry = icons.length ? manifest.resources?.[icons[0].src] : null;
  const cid = blobCidOf(entry);
  if (!cid) return null;
  try {
    const bytes = await getBlob(cid, maxBytes);
    if (!bytes || bytes.byteLength > maxBytes || (await rawCid(bytes)) !== cid) return null;
    return bytes;
  } catch { return null; }
}

// ---- the lab's test tile (PW13, E-8, E-9) ----

/** A tile's manifest address (the record's `cid`): the DAG-CBOR CIDv1 of its `tile`, as the Foundry and appmosphe.re
 *  write it (its blob references included, so it follows the file types the server reports). */
export async function manifestCid(tile) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', encodeDagCbor(tile)));
  return 'b' + base32Lower(new Uint8Array([0x01, 0x71, 0x12, 0x20, ...hash]));
}

const sameRef = (a, b) => blobCidOf({ src: a }) === blobCidOf({ src: b }) && a?.mimeType === b?.mimeType && Number(a?.size) === Number(b?.size);

/** The tiles (ing.dasl.masl) a space of yours holds, newest key first: [{ rkey, uri, name }]. At most a few pages. */
export async function listSpaceTiles({ auth, did, target, pages = 3 }) {
  const calls = createSpaceCalls(auth, did);
  const out = [];
  let cursor;
  for (let i = 0; i < pages; i++) {
    let got;
    try { got = await calls.listRecords({ space: target.space, collection: COLLECTION, limit: 100, cursor }); } catch (err) {
      if (err && NOT_THERE.has(err.error)) return out;
      throw err;
    }
    for (const rec of (got && Array.isArray(got.records) ? got.records : [])) {
      const rkey = typeof rec?.rkey === 'string' ? rec.rkey : typeof rec?.uri === 'string' ? rec.uri.split('/').pop() : null;
      if (!rkey) continue;
      const d = describeTile({ value: rec.value });
      out.push({ rkey, name: d.ok ? d.name : 'A tile', uri: `${target.space}/${did}/${COLLECTION}/${rkey}` });
    }
    cursor = got && typeof got.cursor === 'string' && got.cursor ? got.cursor : null;
    if (!cursor) break;
  }
  return out.sort((a, b) => (a.rkey < b.rkey ? 1 : a.rkey > b.rkey ? -1 : 0));
}

/**
 * Places the lab's test tile in one of your private worlds' spaces (PW13). target: the world's 'private-world' target
 * (your own). readPublic: { record() → { cid, value } (the test tile's public record), blob(cid, maxBytes) → Uint8Array }.
 * A tile already in the space is found rather than placed twice. → { uri, rkey, name, found }.
 * Refuses (PrivateTileError) a record that has changed since it was pinned ('changed'), one too large ('too-big'), a
 * file that doesn't match ('changed'), and a sign-in that can't upload any type ('uploads').
 */
export async function placeTestTile({ auth, did, target, readPublic, newKey, now = () => new Date().toISOString(), test = PRIVATE_TILES.testTile }) {
  if (!did || target.authority !== did) throw new PrivateTileError('private', 'You can only place a tile in your own private worlds.');
  const already = await listSpaceTiles({ auth, did, target });
  if (already.length) return { ...already[0], found: true };
  if (!auth.coversAnyUploads(did)) throw new PrivateTileError('uploads', PRIVATE_TILE_WORDS.uploads);

  const rec = await readPublic.record();
  if (!rec || rec.cid !== test.cid) throw new PrivateTileError('changed', 'The test tile has changed since Raku pinned it, so it wasn’t copied.');
  const d = describeTile(rec);
  if (!d.ok) throw new PrivateTileError('unreadable', d.reason);
  if (d.unknownSizes || d.declaredBytes > test.maxBytes) throw new PrivateTileError('too-big', 'The test tile is larger than Raku copies.');

  // every file, read once and checked, then uploaded again from this account exactly as it is
  const uploaded = new Map();     // cid → the server's blob reference
  for (const entry of Object.values(d.manifest.resources)) {
    const cid = blobCidOf(entry);
    if (!cid) throw new PrivateTileError('unreadable', 'The test tile doesn’t say where one of its files is.');
    if (uploaded.has(cid)) continue;
    const bytes = await readPublic.blob(cid, test.maxBytes);
    if (!bytes || (await rawCid(bytes)) !== cid) throw new PrivateTileError('changed', 'One of the test tile’s files didn’t match its record.');
    const type = typeof entry.src?.mimeType === 'string' && entry.src.mimeType ? entry.src.mimeType : (entry['content-type'] || 'application/octet-stream');
    let ref;
    try { ref = await auth.uploadBlob(did, bytes, type); } catch (err) {
      if (err && err.code === 'upload-scope') throw new PrivateTileError('uploads', PRIVATE_TILE_WORDS.uploads);
      throw err;
    }
    if (blobCidOf({ src: ref }) !== cid) throw new PrivateTileError('changed', 'The server stored one of the test tile’s files differently.');
    uploaded.set(cid, ref);
  }

  // the record: the same tile, each file pointing at this account's upload; its manifest address recomputed only if a
  // reference changed (a server may report another file type); a fresh createdAt; nothing pointing back
  const tile = { ...d.manifest, resources: {} };
  let changed = false;
  for (const [path, entry] of Object.entries(d.manifest.resources)) {
    const ref = uploaded.get(blobCidOf(entry));
    if (!sameRef(ref, entry.src)) changed = true;
    tile.resources[path] = { ...entry, src: ref };
  }
  const record = { $type: COLLECTION };
  for (const [k, v] of Object.entries(rec.value)) if (!['tile', 'createdAt', 'cid', '$type'].includes(k)) record[k] = v;
  record.tile = tile;
  if (typeof rec.value.cid === 'string') record.cid = changed ? await manifestCid(tile) : rec.value.cid;
  record.createdAt = now();
  const rkey = newKey();
  const out = await createSpaceCalls(auth, did).putRecord({ space: target.space, collection: COLLECTION, rkey, record });
  return { uri: out?.uri || `${target.space}/${did}/${COLLECTION}/${rkey}`, rkey, name: d.name, found: false };
}

