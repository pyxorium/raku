// The picture of someone's Atmochi room, for the frame in Dango Blocks (claude/dango-blocks-plan.md, DG23, DG30; Atmochi's maker
// said yes on Dec 27 2026): /banner.png in the web tile Atmochi publishes from their account ("Share as a Web Tile").
//   - Which tile: no record points to it, so the account's tile records are looked through, newest first, for one with
//     Atmochi's six files, a description naming atmochi.pet, and /banner.png described as "<the pet> in its room". Never by its
//     name alone. Several: the one Atmochi wrote last (it rewrites the same record whenever the room changes, and the old
//     picture is gone at once, so the record is always read as it is now; only its address is remembered, for this visit).
//   - The checks any file from someone's account gets: its size, its hash against the record, that it is a PNG of a sensible
//     size; and accounts and tiles hidden in Raku are left out.
//   - The picture is a wide card: the room on the left, the pet's name on the right. Only the room is hung (P.room), cut out by
//     `cut` (pet-sheet.js's cutPicture, which needs a browser); a card of another size, or one that can't be cut, is hung whole.
//   - Only public records are read, by the account's DID alone: a private world's address never leaves this browser.
//   - It never keeps the game waiting for long, and never fails it: no picture is null, and the tile hangs its own dango.
// No DOM here (tested in Node).
import { PET_TILE } from './config.js';
import { fetchLimited } from './net.js';
import { pngSize } from './sprite-games.js';
import { rawCid } from './tables/pinned.js';

const P = PET_TILE.picture;

/** Is this tile record's value one that Atmochi published? */
export function isAtmochiTile(value) {
  const t = value && value.tile;
  const files = t && t.resources;
  if (!files || typeof files !== 'object' || !P.files.every((f) => Object.hasOwn(files, f))) return false;
  if (typeof t.description !== 'string' || !t.description.includes('atmochi.pet')) return false;
  return Array.isArray(t.screenshots) && t.screenshots.some((s) => s && s.src === P.path && typeof s.label === 'string' && / in its room$/.test(s.label));
}
const wroteAt = (value) => Date.parse(value && value.createdAt) || 0;
const pictureCid = (value) => {
  const src = value.tile.resources[P.path] && value.tile.resources[P.path].src;
  return src && src.ref && typeof src.ref.$link === 'string' ? src.ref.$link : null;
};

/** createRoomPictures({ resolver, moderation, cut(bytes, box) → bytes }) → { of(did) → { bytes: ArrayBuffer } | null }. of never throws. */
export function createRoomPictures({ resolver, moderation, cut = null, fetchImpl = globalThis.fetch }) {
  const known = new Map();       // did → the tile's key, this visit
  const reading = new Map();     // did → a read on its way (your own home is asked for twice at once)

  async function find(did) {
    if (known.has(did)) {
      try {
        const rec = await resolver.tileRecord(did, known.get(did));
        if (isAtmochiTile(rec.value)) return { rkey: known.get(did), value: rec.value };
      } catch { /* deleted, or not answering: look again */ }
      known.delete(did);
    }
    let best = null, cursor = null;
    for (let i = 0; i < P.pages; i++) {
      const page = await resolver.listTiles(did, cursor);
      for (const r of page.records) if (isAtmochiTile(r.value) && (!best || wroteAt(r.value) > wroteAt(best.value))) best = { rkey: r.rkey, value: r.value };
      cursor = page.cursor;
      if (!cursor) break;
    }
    if (best) known.set(did, best.rkey);
    return best;
  }
  async function read(did) {
    if (await moderation.isAccountHidden(did)) return null;
    const tile = await find(did);
    if (!tile || await moderation.isHidden(did, tile.rkey)) return null;
    const cid = pictureCid(tile.value);
    if (!cid) return null;
    const { pds } = await resolver.account(did);
    const got = await fetchLimited(`${pds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(cid)}`,
      { timeoutMs: P.fetchMs, maxBytes: P.maxBytes, fetchImpl });
    if (!got.ok || (await rawCid(got.bytes)) !== cid) return null;
    const size = pngSize(got.bytes);
    if (!size || size.width > P.maxSide || size.height > P.maxSide) return null;
    let bytes = got.bytes;
    if (cut && size.width === P.card.width && size.height === P.card.height) bytes = await cut(got.bytes, P.room).catch(() => got.bytes);
    return { bytes: bytes.slice().buffer };
  }
  return {
    of(did) {
      if (!reading.has(did)) reading.set(did, read(did).catch(() => null).finally(() => reading.delete(did)));
      return reading.get(did);
    },
  };
}

/** A picture if it comes within ms, else null; never throws. */
export function inTime(picture, ms = P.waitMs) {
  let clock;
  return Promise.race([Promise.resolve(picture).catch(() => null), new Promise((ok) => { clock = setTimeout(() => ok(null), ms); })])
    .finally(() => clearTimeout(clock));
}
