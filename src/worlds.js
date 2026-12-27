// Block worlds as records (claude/classicube-round7-notes.md, W1 to W10, Dec 2026): what Raku checks in a world a
// block-building tile hands it (world-saved), the licences on offer, the record it writes
// (cafe.thunderbird.blocks.world, published from thunderbird.cafe), and the upload permission it asks for only when a
// world is first saved (W10). No DOM here (tested in Node); world-save-ui.js draws the sheet, app.js wires it to tiles.
import { WORLDS, PET_TILE } from './config.js';
import { packName } from './blocks.js';
import { readGatewayList, readCw } from './portals.js';

const LICENCE = 'place.stream.metadata.contentRights#';
/** The licences Raku offers (W3), in the order shown, each with its one line. */
export const LICENCES = Object.freeze([
  { value: `${LICENCE}cc0_1__0`, name: 'CC0', line: 'Anyone may copy, change and share it, with or without credit.', copies: true },
  { value: `${LICENCE}cc-by_4__0`, name: 'CC BY 4.0', line: 'Anyone may copy, change and share it, crediting you.', copies: true },
  { value: `${LICENCE}cc-by-sa_4__0`, name: 'CC BY-SA 4.0', line: 'Anyone may copy and change it, crediting you, and share their copy under the same licence.', copies: true },
  { value: `${LICENCE}all-rights-reserved`, name: 'All rights reserved', line: 'Others can visit it and build while they visit, but Raku won’t save them a copy.', copies: false },
]);
// The other values the lexicon knows (other tools may write them): read correctly, treated as "no copies" (W3).
const OTHER_NAMES = { 'cc-by-nc_4__0': 'CC BY-NC 4.0', 'cc-by-nc-sa_4__0': 'CC BY-NC-SA 4.0', 'cc-by-nd_4__0': 'CC BY-ND 4.0', 'cc-by-nc-nd_4__0': 'CC BY-NC-ND 4.0' };

/** One of Raku's four (W3)? */
export const offeredLicence = (value) => LICENCES.find((l) => l.value === value) || null;
/** A licence value's name, whatever wrote it (an unknown one shown as it is, shortened). */
export function licenceName(value) {
  const l = offeredLicence(value);
  if (l) return l.name;
  const tail = typeof value === 'string' && value.startsWith(LICENCE) ? value.slice(LICENCE.length) : null;
  if (tail && OTHER_NAMES[tail]) return OTHER_NAMES[tail];
  return typeof value === 'string' && value ? value.slice(0, 60) : 'No licence given';
}
/** Does the licence let Raku save someone a copy (W2)? Only CC0, CC BY and CC BY-SA; anything else: no. */
export const copiesAllowed = (value) => !!offeredLicence(value)?.copies;

const bytesOf = (b) => (b instanceof ArrayBuffer ? new Uint8Array(b) : ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : null);
const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

/**
 * A world-saved payload, checked before anyone is asked (W4). →
 *   { world: { name, bytes (Uint8Array), size: { x, y, z }, blocks, poster: { bytes, width, height } | null, pack: name | null } }
 *   { tooBig: 'file' | 'blocks', bytes, blocks, size }   (a real world, past Raku's limits: the sheet says so plainly)
 *   { error }                                             (not a world: quietly let go)
 * The poster is optional (the tile leaves it out when no frame came in time); a poster that isn't a small JPEG is dropped.
 * pack (round 8): the pack the world was saved in, as the tile names it; null when it names none (a pack of the player's own).
 * recipe (Mandala Blocks stage 4): where a world the tile rolled came from (readRecipe), or null.
 * home (Dango Blocks stage 4, DG18): the tile says it is the player's pet's home.
 */
export function readWorldSaved(p, limits = WORLDS) {
  if (!p || p.kind !== 'world-saved') return { error: 'not world-saved' };
  const name = typeof p.name === 'string' ? p.name.slice(0, 200) : '';
  const bytes = bytesOf(p.bytes);
  if (!name || !bytes) return { error: 'no name or bytes' };
  if (bytes.length < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) return { error: 'not a gzip .cw' };
  const s = p.size;
  if (!s || !whole(s.x, 1, 32767) || !whole(s.y, 1, 32767) || !whole(s.z, 1, 32767)) return { error: 'no size' };
  const size = { x: s.x, y: s.y, z: s.z };
  const blocks = size.x * size.y * size.z;
  if (bytes.length > limits.maxBytes) return { tooBig: 'file', bytes: bytes.length, blocks, size };
  if (blocks > limits.maxBlocks) return { tooBig: 'blocks', bytes: bytes.length, blocks, size };
  let poster = null;
  const pb = p.poster && bytesOf(p.poster.bytes);
  if (pb && pb.length >= 3 && pb.length <= limits.posterMaxBytes && pb[0] === 0xff && pb[1] === 0xd8 && pb[2] === 0xff
      && whole(p.poster.width, 1, 8192) && whole(p.poster.height, 1, 8192)) {
    poster = { bytes: pb, width: p.poster.width, height: p.poster.height };
  }
  // round 9: the world's gateways as the tile found them when it saved ([{ box, axis }]; Raku names them when it writes)
  // Mandala Blocks stage 4 (S4-3): the recipe of a world the tile rolled itself, or null (a world it was handed, or one
  // whose recipe fails readRecipe: the world still saves)
  return { world: { name, bytes, size, blocks, poster, pack: packName(p.pack), gateways: readGatewayList(p.gateways), recipe: readRecipe(p.recipe), home: p.home === true } };
}

// ---------- recipes (Mandala Blocks stage 4, claude/mandala-blocks-notes.md, S4-1, S4-3, S4-4) ----------
// A rolled world's recipe: { generator, version, seed?, choices? }, the lexicon's #recipe. The lexicon can't limit
// `choices` (type unknown), so Raku does, before writing and when reading: at most 16 keys, keys up to 32 characters,
// values strings up to 64 characters or whole numbers.
export const RECIPE_LIMITS = Object.freeze({ generatorMax: 64, versionMax: 1000000, seedMax: 2147483647, keys: 16, keyMax: 32, valueMax: 64 });
const plainObject = (o) => !!o && typeof o === 'object' && !Array.isArray(o) && [Object.prototype, null].includes(Object.getPrototypeOf(o));
/** A recipe checked: a clean copy (only the four fields), or null when it isn't one Raku writes (S4-3: left out, the
 *  world still saves). */
export function readRecipe(r, lim = RECIPE_LIMITS) {
  if (!plainObject(r)) return null;
  const g = r.generator;
  if (typeof g !== 'string' || !g.trim() || g.length > lim.generatorMax || /[\u0000-\u001f]/.test(g)) return null;
  if (!whole(r.version, 1, lim.versionMax)) return null;
  const out = { generator: g, version: r.version };
  if (r.seed !== undefined) { if (!whole(r.seed, 0, lim.seedMax)) return null; out.seed = r.seed; }
  if (r.choices !== undefined) {
    if (!plainObject(r.choices)) return null;
    const keys = Object.keys(r.choices);
    if (keys.length > lim.keys) return null;
    const choices = {};
    for (const k of keys) {
      const v = r.choices[k];
      if (!k || k.length > lim.keyMax) return null;
      if (typeof v === 'string') { if (v.length > lim.valueMax) return null; } else if (!Number.isSafeInteger(v)) return null;
      choices[k] = v;
    }
    out.choices = choices;
  }
  return out;
}
// The words for the generators Raku knows (S4-4): Mandala Blocks' and Dango Blocks' version 1, as their New world screens
// say them (mandala.js and dango.js CHOICES; test/fixtures/mandala-v1-titles.json and dango-v1-titles.json hold their own
// title() for every choice, and the tests compare). A line has the words in this order.
const RECIPE_WORDS = Object.freeze({
  mandala: Object.freeze({
    1: Object.freeze({
      family: Object.freeze({ terraces: 'Terraces', garden: 'Petal garden', amphitheatre: 'Amphitheatre', starfort: 'Star fort', lotus: 'Lotus pond', rivers: 'Rivers' }),
      points: (v) => (Number.isInteger(v) ? `${v} points` : String(v)),
      palette: Object.freeze({ desert: 'Desert stone', jade: 'Jade', snow: 'Snow', sunset: 'Sunset' }),
    }),
  }),
  dango: Object.freeze({
    1: Object.freeze({
      land: Object.freeze({ meadow: 'Meadow', woods: 'Woods', cove: 'Cove' }),
      colour: Object.freeze({ dango: 'Dango', lavender: 'Lavender', mint: 'Mint', peach: 'Peach', sky: 'Sky', butter: 'Butter', rose: 'Rose', ink: 'Ink' }),
    }),
  }),
});
/** A recipe's line on a world's card (S4-4): "Rivers · 8 points · Desert stone · seed 4422" for Mandala Blocks'
 *  version 1 (a value Raku doesn't know shown as it is); "Rolled by mandala v2 · seed 4422" for a generator or version
 *  Raku doesn't know; '' for no recipe. */
export function recipeLine(recipe) {
  const r = readRecipe(recipe);
  if (!r) return '';
  const seed = r.seed !== undefined ? `seed ${r.seed}` : '';
  const words = Object.hasOwn(RECIPE_WORDS, r.generator) ? RECIPE_WORDS[r.generator][r.version] : null;
  if (!words) return [`Rolled by ${r.generator} v${r.version}`, seed].filter(Boolean).join(' · ');
  const c = r.choices || {};
  const say = (table, v) => (v === undefined ? '' : typeof table === 'function' ? table(v) : Object.hasOwn(table, v) ? table[v] : String(v));
  const line = [...Object.keys(words).map((k) => say(words[k], c[k])), seed].filter(Boolean).join(' · ');
  return line || `Rolled by ${r.generator} v${r.version}`;
}

/** At most `max` characters as a reader counts them (graphemes). */
export function clip(text, max) {
  const t = String(text || '');
  try {
    const parts = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t)].map((s) => s.segment);
    return parts.length > max ? parts.slice(0, max).join('') : t;
  } catch { return [...t].slice(0, max).join(''); }
}
/** The sheet's title to start from: the game's file name without .cw, tidied (W5). */
export function titleFromName(name) {
  const t = String(name || '').replace(/\.(cw|dat|lvl|fcm|mine|mclevel)$/i, '').replace(/[_\s]+/g, ' ').trim();
  return clip(t || 'My world', WORLDS.titleMax);
}
/** A title as typed, ready for the record: spaces tidied, at most 100 characters; '' when empty. */
export const cleanTitle = (t) => clip(String(t || '').replace(/\s+/g, ' ').trim(), WORLDS.titleMax);

/** "320 × 96 × 320 blocks" */
export const sizeLine = (size) => `${size.x} × ${size.y} × ${size.z} blocks`;
/** "2.2 MB", "212 KB" */
export function bytesLine(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1e3))} KB`;
}
/** W4's plain words for a world past the limits. */
export function tooBigWords(r, limits = WORLDS) {
  if (r.tooBig === 'file') return `Its file is ${bytesLine(r.bytes)}; Raku saves world files up to ${bytesLine(limits.maxBytes)}.`;
  return `It has ${r.blocks.toLocaleString('en-US')} blocks (${sizeLine(r.size)}); Raku saves worlds up to ${limits.maxBlocks.toLocaleString('en-US')} blocks, for example 512 × 128 × 512.`;
}

/**
 * The record (cafe.thunderbird.blocks.world, W8). world and poster: the blob references uploadBlob gave back (they carry
 * the type the account server stored). For a world saved again (W5), createdAt stays and updatedAt is now.
 * pack (round 8): the pack's name, written as the lexicon's open union (#builtInPack); left out when there is none.
 * gates (round 9): the gateways' names, written as `gateways` and `lastGateway` (worlds saved before round 9 have neither).
 * recipe (Mandala Blocks stage 4): where a rolled world came from, written when readRecipe passes it; left out otherwise.
 */
/** MT6: the tile a save in place names: the record's own when the world came from another tile (a session's trip across
 *  tiles), else the tile running (its newest version). */
export function keptTile(before, running) {
  return before && before.tileRef && running && before.tileRef.uri !== running.uri ? before.tileRef : running;
}
/** Dango Blocks stage 4: the tile a save made in Dango Blocks names. As keptTile, but Dango Blocks itself for the pet's
 *  home, and for another tile's world once it holds blocks only Dango Blocks has pictures for (its furniture, its lands:
 *  PET_TILE.blocks), which would show wrongly in the tile it came from. bytes: the .cw file. */
export async function petTileRef(before, running, bytes) {
  const kept = keptTile(before, running);
  if (kept === running) return running;
  if (before.home) return running;
  const cw = await readCw(bytes);
  if (!cw) return kept;
  const { from, to } = PET_TILE.blocks;
  for (let i = 0; i < cw.blocks.length; i++) if (cw.blocks[i] >= from && cw.blocks[i] <= to && !(cw.blocks2 && cw.blocks2[i])) return running;
  return kept;
}
export function worldRecord({ title, world, poster = null, posterSize = null, size, license, tile = null, basedOn = null, pack = null, gates = null, recipe = null, home = false, createdAt, updatedAt = null }) {
  const r = { $type: WORLDS.collection, title: cleanTitle(title), world, size: { x: size.x, y: size.y, z: size.z }, contentRights: { license } };
  if (poster && posterSize) r.poster = { image: poster, aspectRatio: { width: posterSize.width, height: posterSize.height }, alt: `A view in the block world “${r.title}”.` };
  if (tile) r.tile = { uri: tile.uri, cid: tile.cid };
  if (basedOn) r.basedOn = { uri: basedOn.uri, cid: basedOn.cid };
  if (packName(pack)) r.pack = { $type: `${WORLDS.collection}#builtInPack`, name: pack };
  // round 9 (G2): the gateways' names (portals.js nameGateways: { gateways: [{ id, box, axis, label }], lastGateway })
  if (gates) {
    r.gateways = gates.gateways.map((g) => ({ id: g.id, box: { min: [...g.box.min], max: [...g.box.max] }, axis: g.axis, ...(g.label ? { label: g.label } : {}) }));
    r.lastGateway = gates.lastGateway;
  }
  const rc = readRecipe(recipe);
  if (rc) r.recipe = rc;
  if (home === true) r.home = true;                         // Dango Blocks stage 4 (DG18): the builder's pet's home
  r.createdAt = createdAt;
  if (updatedAt) r.updatedAt = updatedAt;
  return r;
}

// ---------- the upload permission (W10) ----------
// What a sign-in's granted permissions allow for uploads: a list of accepted types (e.g. "image/jpeg", "image/" plus a
// star, or star/star, which an old wide grant counts as). Reads the forms a server writes: blob:<type>,
// blob?accept=<type>&accept=<type>, transition:generic.
export function grantedUploads(scope) {
  const out = [];
  for (const tok of String(scope || '').split(/\s+/).filter(Boolean)) {
    if (tok === 'transition:generic') { out.push('*/*'); continue; }
    const m = /^blob(?::([^?]*))?(?:\?(.*))?$/.exec(tok);
    if (!m) continue;
    if (m[1]) out.push(decodeURIComponent(m[1]));
    for (const a of new URLSearchParams(m[2] || '').getAll('accept')) out.push(a);
  }
  return out;
}
const typeMatches = (pattern, type) => pattern === '*/*' || pattern === type || (pattern.endsWith('/*') && type.startsWith(pattern.slice(0, -1)));
/** Does a sign-in's grant allow uploading every one of these types? */
export function coversUploads(scope, types = WORLDS.uploads) {
  const g = grantedUploads(scope);
  return types.every((t) => g.some((p) => typeMatches(p, t)));
}
/** Part E1 (E-10): may this sign-in upload files of any type (a tile's files, placed or saved privately)? Only star/star
 *  (or an old wide grant) does: a list of types can't cover a tile, whose files may be anything. */
export function coversAnyUploads(scope) { return grantedUploads(scope).includes('*/*'); }

// ---------- the licence each account chose last (W3: asked the first time, then remembered) ----------
export function createLicenceMemory(storage, key = WORLDS.licenceKey) {
  const read = () => { try { const v = JSON.parse(storage.getItem(key)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
  return {
    get(did) { const v = read()[did]; return offeredLicence(v) ? v : null; },
    set(did, value) { if (!offeredLicence(value)) return; const all = read(); all[did] = value; try { storage.setItem(key, JSON.stringify(all)); } catch { /* full or refused */ } },
  };
}

// ---------- opening a world (step 4: W2, W4, W5) ----------
/**
 * A world record as read from its account, checked before its file is fetched (W4: Raku checks the limits first). →
 *   { world: { title, size, blocks, license, file: { cid, size }, poster: cid | null, tile: at-uri | null, basedOn, pack, createdAt } }
 * pack (round 8): a built-in pack's name, or null (none named, or a union member Raku doesn't know yet, e.g. a pack record).
 * recipe (Mandala Blocks stage 4): the record's recipe (readRecipe), or null.
 *   { tooBig, bytes, blocks, size }   (past Raku's limits, from the record's own numbers)
 *   { error }                          (not a world Raku can open)
 */
export function readWorldRecord(v, limits = WORLDS) {
  if (!v || typeof v !== 'object') return { error: 'no record' };
  const s = v.size;
  if (!s || !whole(s.x, 1, 32767) || !whole(s.y, 1, 32767) || !whole(s.z, 1, 32767)) return { error: 'no size' };
  const size = { x: s.x, y: s.y, z: s.z };
  const blocks = size.x * size.y * size.z;
  const w = v.world;
  const cid = w && w.ref && typeof w.ref.$link === 'string' ? w.ref.$link : null;
  if (!cid || !/^b[a-z2-7]{20,}$/.test(cid)) return { error: 'no file' };
  const fileSize = Number.isInteger(w.size) && w.size > 0 ? w.size : null;
  if (fileSize && fileSize > limits.maxBytes) return { tooBig: 'file', bytes: fileSize, blocks, size };
  if (blocks > limits.maxBlocks) return { tooBig: 'blocks', bytes: fileSize || 0, blocks, size };
  const pc = v.poster && v.poster.image && v.poster.image.ref && typeof v.poster.image.ref.$link === 'string' ? v.poster.image.ref.$link : null;
  const tile = v.tile && typeof v.tile.uri === 'string' && /^at:\/\/[^/]+\/ing\.dasl\.masl\/[^/]+$/.test(v.tile.uri) ? v.tile.uri : null;
  // MT6 (private worlds stage 3 took it on): the record's own tile as a strongRef, so a save in place from another tile
  // (a session's gateway trip across tiles) keeps naming the tile the world was made in
  const tileRef = tile && typeof v.tile.cid === 'string' && /^b[a-z2-7]{20,}$/.test(v.tile.cid) ? { uri: tile, cid: v.tile.cid } : null;
  const basedOn = v.basedOn && typeof v.basedOn.uri === 'string' && typeof v.basedOn.cid === 'string' ? { uri: v.basedOn.uri, cid: v.basedOn.cid } : null;
  const license = v.contentRights && typeof v.contentRights.license === 'string' ? v.contentRights.license : '';
  const pack = v.pack && v.pack.$type === `${WORLDS.collection}#builtInPack` ? packName(v.pack.name) : null;
  return { world: { title: cleanTitle(v.title) || 'Untitled world', size, blocks, license, file: { cid, size: fileSize }, poster: pc, tile, tileRef, basedOn, pack,
    recipe: readRecipe(v.recipe), home: v.home === true, createdAt: typeof v.createdAt === 'string' ? v.createdAt : null, updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : null } };
}

/** The name the game gives an opened world's file (and offers when it's saved again): its title, in the letters the
 *  game's files may have, at most 40, ending .cw. */
export function worldFileName(title) {
  const t = String(title || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 _.-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
  return `${t || 'world'}.cw`;
}

/**
 * What a copy of someone else's world may be (W2), by its licence:
 *   all rights reserved, or any other value → { allowed: false }
 *   CC0 → { allowed: true, credit: false, lock: null }
 *   CC BY → { allowed: true, credit: true, lock: null }       ("based on … by @handle")
 *   CC BY-SA → { allowed: true, credit: true, lock: CC BY-SA } (the copy's licence locked)
 */
export function copyRule(license) {
  const l = offeredLicence(license);
  if (!l || !l.copies) return { allowed: false };
  if (l.value.endsWith('#cc-by-sa_4__0')) return { allowed: true, credit: true, lock: l.value };
  return { allowed: true, credit: l.value.endsWith('#cc-by_4__0'), lock: null };
}

/** "Dec 7, 2026" */
export const dateLine = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
