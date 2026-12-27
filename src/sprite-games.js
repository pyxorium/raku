// Sprite games (claude/raku-sprite-games-plan.md, SG1 to SG8): Raku hands a game tile the signed-in account's rpg.actor
// character. The plain rules, no DOM (tested in Node, test/sprite-games.test.mjs); app.js does the messages and the
// account menu the switch.
//
// The messages are Cosmic Junkyard's (its published code, and rpg-sprite-wish-demo-project.md), on the tiles spec's data
// channel, the same envelopes as the renderers':
//   tile → Raku   tiles-protocol-up-data-payload    { kind: "hello", v: 1 }          when it loads
//   tile → Raku   tiles-protocol-up-data-payload    { kind: "sprite-request" }       its "Load my sprite" button
//   Raku → tile   tiles-protocol-down-data-payload  { kind: "sprite-status", state }  ready | loading | no-sprite | error | cancelled
//   Raku → tile   tiles-protocol-down-data-payload  { kind: "sprite", v: 1, image (a PNG Blob), frameWidth, frameHeight,
//                                                     sheetWidth, sheetHeight, handle }
// Any tile that says the hello is answered (SG7): with the character when an account is signed in and its "Show my
// character in games" is on (SG4), else with "ready", which shows the game's button; the button opens Raku's account
// menu (SG2, SG3). The character comes from rpg.actor's Compendium tile (SG1), read again only when it has changed
// (SG6), else from the account's own actor.rpg.sprite record. Nothing here writes anywhere.
//
// The Game Host Kit's version 1 (https://tangled.org/colorado.atprotocol.space/game-host-kit, PROTOCOL.md;
// claude/raku-kit-round-notes.md, RK1 to RK9) adds, all optional for games:
//   Raku → tile   { kind: "host", v: 1, offers: [...] }          first, answering every hello: what Raku does (RK5:
//                                                                 the same whether or not anyone is signed in)
//   Raku → tile   { kind: "player", v: 1, did, handle }          after it, and again whenever it changes; did: null
//                                                                 when no one is signed in or "Show my character in
//                                                                 games" is off for the account (HK5)
//   Raku → tile   sprite gains did, from ("compendium" | "record") and entry (the character's entry as its source has
//                 it, untouched: HK6)
//   tile → Raku   { kind: "open-profile", did }                  "show this person": Raku's link message, with the
//                                                                 posts' "Open in" choices (RK4)
// A hello may name a later version (v 2 or more): Raku still answers with its own (v 1), as the kit says.
//
// Atmochi pets (claude/raku-atmochi-sprites-plan.md, AS1 to AS9): each account chooses its "Character in tiles":
// rpg.actor (as above, the default), Atmochi (the account's own dev.arigonzalez.atmochi.pet/self, its sheet trimmed of
// the empty band above the pet and drawn twice as big, so a game sizes it and its hitbox like an rpg.actor character),
// or Off (no one is playing, HK5). A pet goes without from and entry (AS9: those are rpg.actor's in the kit). No silent
// fallback: a chosen pet that isn't there is the game's status, never the other character (AS4).

import { UP, DOWN } from './renderers.js';
import { fetchJson, fetchLimited, NetError } from './net.js';
import { SPRITE_GAMES } from './config.js';
import { rawCid } from './tables/pinned.js';

export const STATES = Object.freeze(['ready', 'loading', 'no-sprite', 'error', 'cancelled']);
/** The kit's protocol version Raku speaks, and what it offers every game (RK5: whoever is signed in). */
export const KIT_VERSION = 1;
export const OFFERS = Object.freeze(['player', 'character', 'save', 'open-record', 'open-profile']);

/** A DID as the kit takes it (its host helper's own test). */
export const isDid = (s) => typeof s === 'string' && s.length <= 2048 && /^did:[a-z]+:[A-Za-z0-9._:%-]+$/.test(s);

/**
 * A message from a tile, read: { kind: 'hello' }, { kind: 'request' } or { kind: 'profile', did }, or null when it isn't
 * one of these (an open-profile without a proper DID is nothing).
 */
export function readSpriteGameMessage(d) {
  if (!d || d.action !== UP || !d.payload || typeof d.payload !== 'object' || Array.isArray(d.payload)) return null;
  const p = d.payload;
  if (p.kind === 'hello' && Number.isInteger(p.v) && p.v >= 1) return { kind: 'hello' };
  if (p.kind === 'sprite-request') return { kind: 'request' };
  if (p.kind === 'open-profile' && isDid(p.did)) return { kind: 'profile', did: p.did };
  return null;
}

/** The first answer to every hello (the kit's host message). blind: a game that is not told who is playing (a game that
 *  declares identity none, claude/contagion-tile-plan.md, CT9): offered neither the player nor the character. */
export const BLIND_OFFERS = Object.freeze(OFFERS.filter((o) => !['player', 'character', 'open-profile'].includes(o)));
export const hostMessage = ({ blind = false } = {}) => ({ action: DOWN, payload: { kind: 'host', v: KIT_VERSION, offers: [...(blind ? BLIND_OFFERS : OFFERS)] } });

/**
 * Who's playing, as a game hears it: the account when one is signed in and its switch is on (SG4), else no one (HK5).
 * account: { did, handle } | null.
 */
export function playerMessage(account, on) {
  if (!account || !on || !isDid(account.did)) return { action: DOWN, payload: { kind: 'player', v: KIT_VERSION, did: null } };
  const handle = typeof account.handle === 'string' && account.handle ? account.handle : null;
  return { action: DOWN, payload: { kind: 'player', v: KIT_VERSION, did: account.did, handle } };
}
/** What a game was last told about who's playing (so it hears again only on a change). */
export const playerKey = (m) => `${m.payload.did || ''}|${m.payload.handle || ''}`;

export function statusMessage(state) {
  if (!STATES.includes(state)) throw new Error(`not a sprite status: ${state}`);
  return { action: DOWN, payload: { kind: 'sprite-status', state } };
}

/**
 * The character, as Cosmic Junkyard takes it, plus the kit's did, from and entry (HK6). image: a Blob (or a
 * data:image/… string). entry: the character's entry as its source has it (the Compendium's catalog, or the account's
 * own record), passed on untouched.
 */
export function spriteMessage({ image, frameWidth, frameHeight, sheetWidth, sheetHeight, handle = null, did = null, from = null, entry = null }) {
  const payload = { kind: 'sprite', v: 1, image, frameWidth, frameHeight, sheetWidth, sheetHeight };
  if (typeof handle === 'string' && handle) payload.handle = handle;
  if (isDid(did)) payload.did = did;
  if (from === 'compendium' || from === 'record') payload.from = from;
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) payload.entry = entry;
  return { action: DOWN, payload };
}

// ---------- the sprite itself ----------

/** A PNG's size from its header, or null when the bytes aren't a PNG. */
export function pngSize(bytes) {
  const b = bytes;
  if (!b || b.length < 24) return null;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!sig.every((v, i) => b[i] === v)) return null;
  if (String.fromCharCode(b[12], b[13], b[14], b[15]) !== 'IHDR') return null;
  const at = (i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
  const width = at(16), height = at(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

const whole = (n, max) => Number.isInteger(n) && n > 0 && n <= max;

/**
 * The sizes a game gets, from a record's (or the catalog's) layout and the picture's own size: { frameWidth,
 * frameHeight, sheetWidth, sheetHeight }, or null when they don't fit together. The sheet's size is the picture's;
 * the frame's is the layout's (some sheets have extra pixels per frame: rpg.actor's help says use the listed layout),
 * else the picture split into its columns and rows (3 × 4 when it names none).
 */
export function spriteSizes(layout, png, maxSide = SPRITE_GAMES.maxSide) {
  if (!png || !whole(png.width, maxSide) || !whole(png.height, maxSide)) return null;
  const g = layout && typeof layout === 'object' ? layout : {};
  const columns = g.columns ?? 3, rows = g.rows ?? 4;
  if (!whole(columns, 64) || !whole(rows, 64)) return null;
  const frameWidth = g.frameWidth ?? png.width / columns;
  const frameHeight = g.frameHeight ?? png.height / rows;
  if (!whole(frameWidth, maxSide) || !whole(frameHeight, maxSide)) return null;
  if (frameWidth * columns > png.width || frameHeight * rows > png.height) return null;
  return { frameWidth, frameHeight, sheetWidth: png.width, sheetHeight: png.height };
}

/**
 * An account's entry in the Compendium's catalog → { cid, path, layout, stale, entry } or null when it has none (not
 * there, no sprite, its picture unavailable). entry: the catalog's own entry for the account, untouched (HK6).
 */
export function catalogEntry(catalog, did) {
  const list = catalog && Array.isArray(catalog.records) ? catalog.records : [];
  const r = list.find((x) => x && x.did === did);
  const a = r && r.sprite && r.sprite.asset;
  if (!a || typeof a.cid !== 'string' || typeof a.path !== 'string' || !a.path) return null;
  const layout = (r.sprite && r.sprite.geometry) || r.geometry || null;
  return { cid: a.cid, path: a.path.startsWith('/') ? a.path : `/${a.path}`, layout, stale: r.stale === true, entry: r };
}

/** A catalog Raku can read: rpg.actor's sprite-compendium schema with its list of characters. */
export function isCatalog(json) {
  return !!json && typeof json === 'object' && typeof json.schema === 'string' && json.schema.startsWith('rpg.actor.sprite-compendium/')
    && Array.isArray(json.records);
}

const blobOf = (entry) => (entry && entry.src && entry.src.ref && typeof entry.src.ref.$link === 'string' ? entry.src.ref.$link : null);

// ---------- the Compendium (SG1, SG6) ----------

/**
 * createCompendium({ resolver, fetchImpl, now }) reads rpg.actor's Compendium tile, kept in memory:
 *   catalog() → { catalog, resources, did, pds }   the catalog and the tile's files, read again only when rpg.actor's
 *                                                  account has changed (getLatestCommit) and, then, only when the
 *                                                  catalog's own file has changed; at most every checkGapMs
 *   spriteFor(did) → { bytes, layout } | null     an account's sprite from it (null: not in it)
 */
export function createCompendium({ resolver, fetchImpl = globalThis.fetch, now = () => Date.now(), limits = SPRITE_GAMES }) {
  const { did, rkey, catalogPath } = limits.compendium;
  let kept = null;              // { rev, recordCid, catalogCid, catalog, resources, pds }
  let checkedAt = -Infinity;
  let reading = null;

  async function look() {
    const { pds } = await resolver.account(did);
    const commit = await fetchJson(`${pds}/xrpc/com.atproto.sync.getLatestCommit?did=${encodeURIComponent(did)}`,
      { timeoutMs: limits.lookupMs, maxBytes: 64 * 1024, fetchImpl });
    const rev = commit.ok && commit.json && typeof commit.json.rev === 'string' ? commit.json.rev : null;
    if (kept && rev && kept.rev === rev && kept.pds === pds) return kept;
    const rec = await fetchJson(`${pds}/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(did)}&collection=ing.dasl.masl&rkey=${encodeURIComponent(rkey)}`,
      { timeoutMs: limits.lookupMs, maxBytes: limits.recordBytes, fetchImpl });
    const resources = rec.ok && rec.json && rec.json.value && rec.json.value.tile && rec.json.value.tile.resources;
    if (!resources || typeof resources !== 'object') throw new NetError('upstream', "rpg.actor's Compendium couldn't be read.");
    const catalogCid = blobOf(resources[catalogPath]);
    if (!catalogCid) throw new NetError('upstream', "rpg.actor's Compendium has no catalog.");
    if (kept && kept.catalogCid === catalogCid && kept.pds === pds) {
      kept = { ...kept, rev, recordCid: rec.json.cid || null, resources };
      return kept;
    }
    const got = await fetchLimited(`${pds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(catalogCid)}`,
      { timeoutMs: limits.catalogMs, maxBytes: limits.catalogBytes, fetchImpl });
    if (!got.ok) throw new NetError('upstream', "rpg.actor's Compendium catalog couldn't be downloaded.");
    if ((await rawCid(got.bytes)) !== catalogCid) throw new NetError('changed', "rpg.actor's Compendium catalog didn't match its record.");
    let catalog = null;
    try { catalog = JSON.parse(new TextDecoder().decode(got.bytes)); } catch { /* not JSON */ }
    if (!isCatalog(catalog)) throw new NetError('upstream', "rpg.actor's Compendium catalog isn't one Raku can read.");
    kept = { rev, recordCid: rec.json.cid || null, catalogCid, catalog, resources, pds };
    return kept;
  }

  async function catalog() {
    if (kept && now() - checkedAt < limits.checkGapMs) return kept;
    if (!reading) {
      reading = look().then((k) => { checkedAt = now(); return k; }).finally(() => { reading = null; });
    }
    return reading;
  }

  async function spriteFor(account) {
    const k = await catalog();
    const e = catalogEntry(k.catalog, account);
    if (!e) return null;
    const cid = blobOf(k.resources[e.path]);
    if (!cid || cid !== e.cid) return null;            // its picture isn't in the package as listed: not in it
    const got = await fetchLimited(`${k.pds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(cid)}`,
      { timeoutMs: limits.lookupMs, maxBytes: limits.spriteBytes, fetchImpl });
    if (!got.ok) throw new NetError('upstream', "The character's picture couldn't be downloaded from the Compendium.");
    if ((await rawCid(got.bytes)) !== cid) throw new NetError('changed', "The character's picture didn't match the Compendium.");
    return { bytes: got.bytes, layout: e.layout, from: 'compendium', entry: e.entry };
  }

  return { catalog, spriteFor, get kept() { return kept; } };
}

// ---------- an account's own record (SG1: when the Compendium hasn't got it) ----------

/** An account's own actor.rpg.sprite/self → { bytes, layout } | null (no record). */
export async function ownSprite({ resolver, did, fetchImpl = globalThis.fetch, limits = SPRITE_GAMES }) {
  const { pds } = await resolver.account(did);
  const rec = await fetchJson(`${pds}/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(did)}&collection=${limits.spriteCollection}&rkey=${limits.spriteRkey}`,
    { timeoutMs: limits.lookupMs, maxBytes: 256 * 1024, fetchImpl });
  if (rec.status === 400 || rec.status === 404) return null;
  const v = rec.ok && rec.json && rec.json.value;
  if (!v || typeof v !== 'object') throw new NetError('upstream', "Your account's server didn't answer properly.");
  const cid = blobOf({ src: v.spriteSheet });
  if (!cid) return null;
  const got = await fetchLimited(`${pds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(cid)}`,
    { timeoutMs: limits.lookupMs, maxBytes: limits.spriteBytes, fetchImpl });
  if (!got.ok) throw new NetError('upstream', "Your character's picture couldn't be downloaded.");
  if ((await rawCid(got.bytes)) !== cid) throw new NetError('changed', "Your character's picture didn't match its record.");
  const layout = { columns: v.columns, rows: v.rows, frameWidth: v.frameWidth, frameHeight: v.frameHeight };
  return { bytes: got.bytes, layout, from: 'record', entry: v };
}

// ---------- an account's own Atmochi pet (claude/raku-atmochi-sprites-plan.md) ----------

/** The sheet's picture in an Atmochi record: value.spriteSheet.spriteSheet (one level deeper than actor.rpg.sprite's). */
const petBlobOf = (v) => {
  const sheet = v && v.spriteSheet && typeof v.spriteSheet === 'object' ? v.spriteSheet : null;
  return sheet ? blobOf({ src: sheet.spriteSheet }) : null;
};
const petName = (v) => (v && typeof v.name === 'string' && v.name.trim() ? v.name.trim().slice(0, 64) : null);

/** An account's Atmochi record → its value, or null when it has none. */
async function petRecord({ resolver, did, fetchImpl, limits }) {
  const { pds } = await resolver.account(did);
  const rec = await fetchJson(`${pds}/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(did)}&collection=${encodeURIComponent(limits.pet.collection)}&rkey=${encodeURIComponent(limits.pet.rkey)}`,
    { timeoutMs: limits.lookupMs, maxBytes: 256 * 1024, fetchImpl });
  if (rec.status === 400 || rec.status === 404) return { pds, value: null };
  const v = rec.ok && rec.json && rec.json.value;
  if (!v || typeof v !== 'object') throw new NetError('upstream', "Your account's server didn't answer properly.");
  return { pds, value: v };
}

/**
 * An account's own Atmochi pet → { bytes (its sheet, as stored), layout, name, value (its record) } | null (no pet, or a pet with no sheet
 * yet). The picture is checked against its record's CID, as an rpg.actor character's is.
 */
export async function ownPet({ resolver, did, fetchImpl = globalThis.fetch, limits = SPRITE_GAMES }) {
  const { pds, value: v } = await petRecord({ resolver, did, fetchImpl, limits });
  const cid = petBlobOf(v);
  if (!cid) return null;
  const got = await fetchLimited(`${pds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(cid)}`,
    { timeoutMs: limits.lookupMs, maxBytes: limits.spriteBytes, fetchImpl });
  if (!got.ok) throw new NetError('upstream', "Your pet's picture couldn't be downloaded.");
  if ((await rawCid(got.bytes)) !== cid) throw new NetError('changed', "Your pet's picture didn't match its record.");
  const g = v.spriteSheet;
  const layout = { columns: g.columns, rows: g.rows, frameWidth: g.frameWidth, frameHeight: g.frameHeight };
  return { bytes: got.bytes, layout, name: petName(v), value: v };
}

/** Whether an account has an Atmochi pet, and its name, from its record alone (the menu's line, AS3). */
export async function peekPet({ resolver, did, fetchImpl = globalThis.fetch, limits = SPRITE_GAMES }) {
  const { value: v } = await petRecord({ resolver, did, fetchImpl, limits });
  return petBlobOf(v) ? { name: petName(v) } : null;
}

/**
 * The trim (AS: "Sizing"): the rows of a sheet's frames to keep, from the picture's own transparent pixels.
 * alpha: one byte per pixel, row by row (width × height). The rows above the highest opaque pixel in any frame are cut
 * from every frame; the bottom stays (the feet line, and a bounce frame's low pixel), as does the full width (the pet
 * stays centred). → { top, frameHeight } (top: rows cut from each frame), or null when nothing is opaque (no pet).
 */
export function petCrop(alpha, { width, height, columns, rows, frameWidth, frameHeight }) {
  if (!alpha || !whole(width, SPRITE_GAMES.maxSide) || !whole(height, SPRITE_GAMES.maxSide) || alpha.length < width * height) return null;
  if (!whole(columns, 64) || !whole(rows, 64) || !whole(frameWidth, width) || !whole(frameHeight, height)) return null;
  if (frameWidth * columns > width || frameHeight * rows > height) return null;
  let top = frameHeight;                                   // the highest opaque row seen in any frame (frame rows)
  for (let r = 0; r < rows && top > 0; r += 1) {
    for (let y = 0; y < top; y += 1) {
      const row = (r * frameHeight + y) * width;
      let seen = false;
      for (let x = 0; x < frameWidth * columns; x += 1) if (alpha[row + x] > 0) { seen = true; break; }
      if (seen) { top = y; break; }
    }
  }
  if (top >= frameHeight) return null;
  return { top, frameHeight: frameHeight - top };
}

/**
 * createCharacters({ resolver, fetchImpl, petPicture }) → { forAccount(did, source) }: the character a game gets,
 * checked: { bytes (a PNG), sizes, from: 'compendium' | 'record' | null, entry, name (a pet's) } | null (none). Throws when it can't
 * be read. source: 'rpgactor' (the Compendium, else the account's own record) or 'atmochi' (the account's pet, its
 * sheet made ready by petPicture(bytes, layout) → { bytes, layout } | null, the browser's part: pet-sheet.js).
 */
export function createCharacters({ resolver, fetchImpl = globalThis.fetch, now, compendium = null, limits = SPRITE_GAMES, petPicture = null }) {
  const comp = compendium || createCompendium({ resolver, fetchImpl, now, limits });
  function checked(s) {
    if (!s) return null;
    const png = pngSize(s.bytes);
    const sizes = png && spriteSizes(s.layout, png, limits.maxSide);
    if (!sizes) throw new NetError('not-a-sprite', "That character's picture isn't a sprite sheet Raku can hand over.");
    return { bytes: s.bytes, sizes, from: s.from ?? null, entry: s.entry ?? null };
  }
  async function pet(did) {
    const p = await ownPet({ resolver, did, fetchImpl, limits });
    if (!p) return null;
    const png = pngSize(p.bytes);
    if (!png || !spriteSizes(p.layout, png, limits.maxSide)) throw new NetError('not-a-sprite', "That pet's picture isn't a sprite sheet Raku can hand over.");
    if (!petPicture) throw new NetError('not-a-sprite', "Raku can't get a pet's picture ready here.");
    const ready = await petPicture(p.bytes, p.layout);
    if (!ready) return null;                                 // a sheet with nothing on it: no pet
    const c = checked({ bytes: ready.bytes, layout: ready.layout, from: null, entry: null });   // (AS9: no from, no entry)
    return { ...c, name: p.name };
  }
  async function forAccount(did, source = 'rpgactor') {
    if (source === 'atmochi') return pet(did);
    let s = null;
    try { s = await comp.spriteFor(did); } catch { s = null; }     // the Compendium unreadable: the record, as when it isn't there
    if (s) { try { return checked(s); } catch { /* a bad sheet there: try the record */ } }
    return checked(await ownSprite({ resolver, did, fetchImpl, limits }));
  }
  return { forAccount, compendium: comp };
}

// ---------- "Character in tiles" (AS1 to AS5; was the switch, SG4) ----------

/** The characters an account can choose, in the menu's order (AS1). Names appear only here and where one is chosen (AS8). */
export const CHARACTER_SOURCES = Object.freeze([
  Object.freeze({ id: 'rpgactor', label: 'rpg.actor' }),
  Object.freeze({ id: 'atmochi', label: 'Atmochi' }),
]);
export const CHOICES = Object.freeze([...CHARACTER_SOURCES.map((c) => c.id), 'off']);
const isChoice = (c) => CHOICES.includes(c);

/**
 * Each account's "Character in tiles", kept in localStorage: { did: 'rpgactor' | 'atmochi' | 'off' }; rpg.actor unless
 * chosen otherwise (AS2). The old switch's list (accounts with it off) is moved in once, as Off, then removed (AS5).
 *   get(did) → the choice ('off' for no account); isOn(did) → anything but Off (who's playing, HK5); set(did, choice);
 *   onChange(fn(did, choice)).
 */
export function createCharacterChoice({ storage = null, key = SPRITE_GAMES.choiceKey, oldKey = SPRITE_GAMES.switchKey } = {}) {
  const listeners = new Set();
  let memory = {};                                          // this visit's, when the browser keeps nothing
  const read = () => {
    try {
      const raw = storage?.getItem(key);
      if (raw == null) return { ...memory };
      const v = JSON.parse(raw);
      if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
      return Object.fromEntries(Object.entries(v).filter(([d, c]) => typeof d === 'string' && d && isChoice(c)));
    } catch { return { ...memory }; }
  };
  const write = (all) => {
    memory = { ...all };
    try { storage?.setItem(key, JSON.stringify(all)); } catch { /* fine: this visit only */ }
  };
  // AS5: the old switch's list, once.
  try {
    const old = storage?.getItem(oldKey);
    if (old != null) {
      let list = [];
      try { const v = JSON.parse(old); if (Array.isArray(v)) list = v.filter((x) => typeof x === 'string' && x); } catch { /* nothing to move */ }
      const all = read();
      for (const did of list) if (!all[did]) all[did] = 'off';
      write(all);
      storage.removeItem?.(oldKey);
    }
  } catch { /* fine */ }
  const get = (did) => (did ? read()[did] || 'rpgactor' : 'off');
  return {
    get,
    isOn(did) { return !!did && get(did) !== 'off'; },
    set(did, choice) {
      if (!did || !isChoice(choice) || get(did) === choice) return;
      const all = read();
      if (choice === 'rpgactor') delete all[did]; else all[did] = choice;
      write(all);
      for (const fn of listeners) { try { fn(did, choice); } catch { /* fine */ } }
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/**
 * What Raku last found for an account's chosen character, for the menu's line (AS3): kept by did and choice, memory
 * only. note: { kind: 'checking' } | { kind: 'found', name } | { kind: 'none' } | { kind: 'error' }.
 */
export function createCharacterNotes() {
  const notes = new Map();
  const listeners = new Set();
  const k = (did, choice) => `${did}|${choice}`;
  return {
    get(did, choice) { return notes.get(k(did, choice)) || null; },
    set(did, choice, note) {
      const was = notes.get(k(did, choice));
      if (was && JSON.stringify(was) === JSON.stringify(note)) return;
      notes.set(k(did, choice), note);
      for (const fn of listeners) { try { fn(did, choice); } catch { /* fine */ } }
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/** The menu's line under "Character in tiles" (AS3): what the chosen option gives, from the latest note (or none yet). */
export function choiceLine(choice, note) {
  const kind = note && note.kind;
  if (choice === 'off') return 'Tiles that ask hear that no one is signed in.';
  if (choice === 'atmochi') {
    if (kind === 'found') return note.name ? `Playing as ${note.name}.` : 'Playing as your Atmochi pet.';
    if (kind === 'none') return 'No Atmochi pet on this account yet. Hatch one at atmochi.pet.';
    if (kind === 'error') return 'Your Atmochi pet couldn\u2019t be read just now.';
    return 'Checking for your Atmochi pet\u2026';
  }
  if (kind === 'none') return 'No rpg.actor character on this account yet. Make one at rpg.actor.';
  if (kind === 'error') return 'Your rpg.actor character couldn\u2019t be read just now.';
  return 'Playing as your rpg.actor character.';
}

/** How many characters one tile may be sent per load (SG7). */
export function createAnswerBudget({ max = SPRITE_GAMES.answersMax } = {}) {
  let used = 0;
  return { take() { if (used >= max) return false; used += 1; return true; } };
}

/**
 * What Raku answers a hello, or does for the button (SG2 to SG4), given who's signed in:
 *   answerHello(account, on) → 'feed' (send the character) | 'ready' (show the game's button)
 *   answerRequest(account, on) → 'signin' | 'switch' | 'accounts': which part of the account menu opens
 */
export const answerHello = (account, on) => (account && on ? 'feed' : 'ready');
export const answerRequest = (account, on) => (!account ? 'signin' : !on ? 'switch' : 'accounts');
