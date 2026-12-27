// A pet that comes along in a block world (Dango Blocks, stage 4: claude/dango-blocks-plan.md, DG4 to DG6, DG18 to DG21,
// DG42; the messages: blocks-tiles build/page-dango/tile-host.src.js, at the top). Raku reads the signed-in account's own
// Atmochi pet and its room (dev.arigonzalez.atmochi.pet/self and .room/self) and hands them to Dango Blocks in its
// welcome, with the world saved as the pet's home when there is one.
//   - Only to Dango Blocks (isPetTile): a tile that ships the Dango generator, published by one of the two accounts that
//     publish it (thunderbird.cafe; colorado.atprotocol.space for test copies). So a copy published by anyone else is
//     never told who is signed in, and a republished or a test copy needs no change here.
//   - Only the account's own pet (DG6), read without any permission: the records are public. Nothing is written to them.
//   - "Character in tiles" set to Off keeps its promise ("Tiles that ask hear that no one is signed in"): no pet.
//   - The picture of the pet's room (DG23; Atmochi's maker said yes, Dec 27 2026) comes with it when there is one
//     (room-picture.js); without one the tile hangs its own dango.
// The tile takes its welcome only in its first 0.6 s, so app.js reads all this before the tile starts.
// No DOM here (tested in Node).
import { PET_TILE, SPRITE_GAMES } from './config.js';
import { fetchJson } from './net.js';
import { ownPet, pngSize, spriteSizes } from './sprite-games.js';
import { inTime as pictureInTime } from './room-picture.js';

/** Is this tile Dango Blocks? did: the account whose record it is; manifest: the record's own. */
export function isPetTile(did, manifest) {
  const files = manifest && manifest.resources;
  return !!files && typeof files === 'object' && PET_TILE.accounts.includes(did) && Object.hasOwn(files, PET_TILE.file);
}
/** Does a world naming this tile play in Dango Blocks when a gateway leads there from a Dango world, so the pet comes
 *  along (the owner, Dec 26)? Thunderbird Blocks and Mandala Blocks: Dango Blocks carries their packs and blocks. */
export const petTileCarries = (tileUri) => PET_TILE.carries.includes(tileUri);

const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');

/** The pet's room as the tile takes it: each filled place with the item and variant its `owned` id has in the pet's
 *  inventory; a place whose item isn't there is left out. room, inventory: as the records have them, whatever they are. */
export function roomSlots(room, inventory, max = PET_TILE.slotsMax) {
  const owned = new Map();
  for (const i of Array.isArray(inventory) ? inventory : []) if (i && typeof i.id === 'string' && typeof i.item === 'string') owned.set(i.id, i);
  const out = [];
  for (const s of room && Array.isArray(room.slots) ? room.slots : []) {
    const i = s && typeof s.slot === 'string' ? owned.get(s.owned) : null;
    if (!i) continue;
    out.push({ place: text(s.slot, 64), item: text(i.item, 64), ...(typeof i.variant === 'string' ? { variant: text(i.variant, 64) } : {}) });
    if (out.length >= max) break;
  }
  return out;
}

/** The welcome's `pet` from the pet's record, its sheet's bytes and the room's record (null: no room to show). null when
 *  the sheet isn't one the tile can use. */
export function petMessage(value, sheetBytes, room) {
  const s = (value && value.spriteSheet) || {};
  const png = pngSize(sheetBytes);
  if (!png || !spriteSizes(s, png)) return null;
  const sheet = { bytes: sheetBytes.slice().buffer };
  for (const k of ['columns', 'rows', 'frameWidth', 'frameHeight', 'animationSpeed']) if (Number.isInteger(s[k])) sheet[k] = s[k];
  return { name: text(value.name, 64), color: text(value.color, 32), hatchedAt: text(value.hatchedAt, 64), sheet, room: { slots: roomSlots(room, value.inventory) } };
}

/** An account's own pet, ready for the welcome, or null when it has none. Throws when its records can't be read; a room
 *  that can't be read is an error too, since the home would be rolled with an empty house. */
export async function readPet({ resolver, did, fetchImpl = globalThis.fetch }) {
  const [pet, room] = await Promise.all([ownPet({ resolver, did, fetchImpl }), readRoom({ resolver, did, fetchImpl })]);
  return pet ? petMessage(pet.value, pet.bytes, room) : null;
}
async function readRoom({ resolver, did, fetchImpl }) {
  const { pds } = await resolver.account(did);
  const r = await fetchJson(`${pds}/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(did)}&collection=${PET_TILE.room.collection}&rkey=${PET_TILE.room.rkey}`,
    { timeoutMs: SPRITE_GAMES.lookupMs, maxBytes: 256 * 1024, fetchImpl });
  if (r.status === 400 || r.status === 404) return null;
  if (!r.ok || !r.json || !r.json.value) throw new Error('the pet’s room couldn’t be read');
  return r.json.value;
}

/** The worlds marked as home (DG18) among an account's saved worlds, the one saved last first: [{ uri, at, title, private? }].
 *  The first is the one that opens, and the one My worlds marks; there is more than one only when a mark was left behind.
 *  publicPage(cursor) → { records: [{ uri, value }], cursor }; privates: private-worlds.js's list entries. */
export async function findHomes({ publicPage, privates = [], pages = PET_TILE.homePages }) {
  const found = privates.filter((e) => e && e.home === true).map((e) => ({ uri: e.uri, at: e.updatedAt || e.createdAt || '', title: text(e.title, 300), private: true }));
  let cursor = null;
  for (let i = 0; i < pages; i++) {
    const got = await publicPage(cursor);
    for (const r of got.records) if (r.value.home === true) found.push({ uri: r.uri, at: r.value.updatedAt || r.value.createdAt || '', title: text(r.value.title, 300) });
    cursor = got.cursor;
    if (!cursor || !got.records.length) break;
  }
  const when = (x) => Date.parse(x.at) || 0;
  return found.sort((a, b) => when(b) - when(a));
}
/** The home itself, the first of findHomes: { uri, private? } or null. */
export async function findHome(from) {
  const [home] = await findHomes(from);
  return home ? { uri: home.uri, ...(home.private ? { private: true } : {}) } : null;
}

/** Whether the pet comes along (DG21, "Pet: on" / "Pet: off" in the game), in this browser; on unless turned off. */
export function createPetMemory({ storage = null, key = PET_TILE.offKey } = {}) {
  let off = false;                                          // this visit's, when the browser keeps nothing
  return {
    get on() { try { const v = storage?.getItem(key); if (v != null) return v !== '1'; } catch { /* fine */ } return !off; },
    set(on) { off = !on; try { if (off) storage?.setItem(key, '1'); else storage?.removeItem(key); } catch { /* fine: this visit only */ } },
  };
}
/** pet-switched { on } → true / false, or null when it isn't one. */
export const readPetSwitched = (p) => (p && p.kind === 'pet-switched' && typeof p.on === 'boolean' ? p.on : null);

export const PET_NOTES = Object.freeze({
  pet: 'Your pet couldn’t be read just now. Reload to try again.',
  home: 'Your saved home couldn’t be opened just now. Reload to try again.',
  // "Character in tiles" set to Off (the owner's words, Dec 27 2026)
  off: (name) => `${name || 'Your pet'} stayed home: “Character in tiles” is Off. To bring it along, choose Atmochi in the account menu.`,
});

/**
 * What Dango Blocks is handed for this account: { did, pet, home, note }. home: the info of its saved home, only when
 * asked for and it has a pet; note: what Raku says when something couldn't be read. Never throws, and never
 * waits longer than PET_TILE.waitMs in all: the tile then starts without what hadn't come, and says so.
 * readPet() → pet | null; readHome() → info | null; readPicture() → { bytes } | null, the picture of the pet's room, which may
 * keep the rest waiting only pictureMs, and whose absence is never worth a note.
 */
export async function gatherCompanion({ did, readPet: getPet, readHome = null, readPicture = null, waitMs = PET_TILE.waitMs, pictureMs = PET_TILE.picture.waitMs }) {
  let clock;
  const late = new Promise((_, no) => { clock = setTimeout(() => no(new Error('too slow')), waitMs); });
  late.catch(() => {});
  const inTime = (p) => Promise.race([p, late]);
  const out = { did, pet: null, home: null, note: null };
  const home = readHome ? Promise.resolve().then(readHome) : null;
  home?.catch(() => {});
  const picture = readPicture ? Promise.resolve().then(readPicture).catch(() => null) : null;
  try {
    try { out.pet = await inTime(Promise.resolve().then(getPet)); } catch { out.note = PET_NOTES.pet; return out; }
    if (out.pet && home) { try { out.home = await inTime(home); } catch { out.note = PET_NOTES.home; } }
    const got = out.pet && picture ? await inTime(pictureInTime(picture, pictureMs)).catch(() => null) : null;
    if (got) out.pet = { ...out.pet, picture: got };
    return out;
  } finally { clearTimeout(clock); }
}
