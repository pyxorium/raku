// Webquilt posts (claude/raku-webquilt-reader-plan.md, WQ1 to WQ11): standard.site documents, notes and replies made
// with webquilting.net, whose content is ing.webquilt.content (a tree of blocks; every block that isn't text names a
// "patch", a web tile pinned by {uri, cid}). Raku reads only the blocks and draws them its own way, as text nodes and
// pictures (quilt-page.js). The record's own `html` (a blob) and `css` are never read, fetched or used.
//
// No DOM here (tested in Node): reading a record, its blocks and their facets, telling the patches Raku draws (Image,
// Embed) from the rest, and the sites.webquilting.net address rule (WQ3).

import { WEBQUILT, STANDARD } from './config.js';

const CID = /^b[a-z2-7]{20,200}$/;
const RKEY = /^[A-Za-z0-9._~:-]{1,512}$/;
const DID = /^did:(plc:[a-z2-7]{24}|web:[a-zA-Z0-9.%:-]+)$/;
const ADULT = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore']);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/** The three kinds of record the reader opens (WQ1, WQ2). */
export const QUILT_COLLECTIONS = Object.freeze([WEBQUILT.document, WEBQUILT.note, WEBQUILT.reply]);
export const isQuiltCollection = (c) => QUILT_COLLECTIONS.includes(c);

/** at://<did>/<collection>/<rkey> → { did, collection, rkey } or null (a strong ref's uri). */
export function splitAtUri(uri) {
  const m = typeof uri === 'string' ? uri.match(/^at:\/\/([^/\s]+)\/([^/\s]+)\/([^/\s]+)$/) : null;
  if (!m || !DID.test(m[1]) || !RKEY.test(m[3])) return null;
  return { did: m[1], collection: m[2], rkey: m[3] };
}

/** A blob reference { $type: 'blob', ref: { $link }, mimeType, size } → { cid, mime, size } or null. */
export function blobOf(b) {
  const cid = b && typeof b === 'object' && b.ref && typeof b.ref.$link === 'string' ? b.ref.$link : null;
  if (!cid || !CID.test(cid)) return null;
  const size = Number(b.size);
  return { cid, mime: str(b.mimeType, 100), size: Number.isFinite(size) && size > 0 ? size : 0 };
}

/**
 * A record read from its author's server, as the reader sees it. → null when it isn't one of the three kinds, else
 * { collection, kind: 'document' | 'note' | 'reply', webquilt (its content is ing.webquilt.content), uri, cid, did, rkey,
 *   title, path, site (the publication's at:// address), time (ISO), blocks (the raw tree), contentWarning, adult
 *   (self-labels asking for pictures to be blurred), root, parent (replies: strong refs' uris) }.
 * A standard.site document of any other kind comes back with webquilt: false and its format (Dec 21 2026, standard.js
 * reads it): 'leaflet' (leaflet: its content), 'text' (textContent, whole) or 'none' (the card).
 */
export function readQuilt(rec, { did, collection, rkey }) {
  const v = rec && rec.value;
  if (!v || typeof v !== 'object' || !isQuiltCollection(collection)) return null;
  const kind = collection === WEBQUILT.document ? 'document' : collection === WEBQUILT.note ? 'note' : 'reply';
  const c = v.content && typeof v.content === 'object' ? v.content : null;
  const webquilt = !!c && c.$type === WEBQUILT.content && Array.isArray(c.blocks);
  if (kind !== 'document' && !webquilt) return null;
  const format = webquilt ? 'webquilt'
    : c && c.$type === STANDARD.leafletContent && Array.isArray(c.pages) ? 'leaflet'
      : typeof v.textContent === 'string' && v.textContent.trim() ? 'text' : 'none';
  const selfVals = Array.isArray(v.labels?.values) ? v.labels.values.map((l) => l && l.val).filter((x) => typeof x === 'string') : [];
  const time = [v.publishedAt, v.createdAt].find((t) => typeof t === 'string' && Number.isFinite(Date.parse(t))) || '';
  const ref = (r) => (r && typeof r.uri === 'string' && splitAtUri(r.uri) ? r.uri : null);
  return {
    collection, kind, webquilt, format,
    uri: `at://${did}/${collection}/${rkey}`, cid: typeof rec.cid === 'string' ? rec.cid : '', did, rkey,
    title: str(v.title, 500).trim(),
    path: str(v.path, 256),
    site: typeof v.site === 'string' && /^at:\/\//.test(v.site) ? v.site : (typeof v.site === 'string' && /^https:\/\//.test(v.site) ? v.site : ''),
    time,
    textContent: str(v.textContent, format === 'text' ? STANDARD.maxPlain : 2000),
    leaflet: format === 'leaflet' ? c : null,
    tags: Array.isArray(v.tags) ? v.tags.filter((t) => typeof t === 'string' && t.length <= 64).slice(0, 20) : [],
    blocks: webquilt ? c.blocks : [],
    contentWarning: webquilt ? str(c.contentWarning, 1400).trim() : '',
    adult: selfVals.some((x) => ADULT.has(x)),
    root: kind === 'reply' ? ref(v.root) : null,
    parent: kind === 'reply' ? ref(v.parent) : null,
  };
}

// ---------- facets (ing.webquilt.richtext.facet: ranges of the text's UTF-8 bytes, end exclusive) ----------

const FACET = 'ing.webquilt.richtext.facet#';
/**
 * A native block's text with its facets, as pieces to draw: [{ text, bold, italic, code, strike, link, mention }].
 * Overlapping facets are split at every edge, so each piece carries every feature over it. A facet whose edges fall
 * inside a character, or outside the text, is left out. link: an http(s) or at:// address; mention: a DID.
 */
export function quiltSegments(text, facets) {
  const t = typeof text === 'string' ? text : '';
  const bytes = new TextEncoder().encode(t);
  const ranges = [];
  const edge = (i) => i === 0 || i === bytes.length || (i > 0 && i < bytes.length && (bytes[i] & 0xc0) !== 0x80);
  for (const f of Array.isArray(facets) ? facets.slice(0, 500) : []) {
    const s = Number(f?.index?.byteStart);
    const e = Number(f?.index?.byteEnd);
    if (!Number.isInteger(s) || !Number.isInteger(e) || s < 0 || e > bytes.length || s >= e || !edge(s) || !edge(e)) continue;
    const feat = {};
    for (const x of Array.isArray(f.features) ? f.features : []) {
      const ty = x && typeof x.$type === 'string' && x.$type.startsWith(FACET) ? x.$type.slice(FACET.length) : null;
      if (ty === 'bold' || ty === 'italic' || ty === 'code') feat[ty] = true;
      else if (ty === 'strikethrough') feat.strike = true;
      else if (ty === 'link' && typeof x.uri === 'string' && /^(https?:\/\/|at:\/\/)\S+$/i.test(x.uri) && x.uri.length <= 2048) feat.link = x.uri;
      else if (ty === 'mention' && typeof x.did === 'string' && DID.test(x.did)) feat.mention = x.did;
      // (emote: the text under it is drawn as it is)
    }
    if (Object.keys(feat).length) ranges.push({ s, e, feat });
  }
  const cuts = new Set([0, bytes.length]);
  for (const r of ranges) { cuts.add(r.s); cuts.add(r.e); }
  const at = [...cuts].sort((a, b) => a - b);
  const dec = new TextDecoder();
  const out = [];
  for (let i = 0; i < at.length - 1; i++) {
    const a = at[i];
    const b = at[i + 1];
    const piece = { text: dec.decode(bytes.slice(a, b)) };
    for (const r of ranges) if (r.s <= a && r.e >= b) Object.assign(piece, r.feat);
    const prev = out[out.length - 1];
    const same = prev && ['bold', 'italic', 'code', 'strike', 'link', 'mention'].every((k) => prev[k] === piece[k]);
    if (same) prev.text += piece.text; else out.push(piece);
  }
  return out.filter((p) => p.text);
}

// ---------- blocks ----------

/**
 * The block tree, read into what Raku draws. → [node], each one of:
 *   { t: 'p', segs } · { t: 'h', level (1 to 6), segs } · { t: 'code', text } · { t: 'quote', kids } · { t: 'hr' }
 *   { t: 'list', ordered, items: [[node]] }
 *   { t: 'patch', patch: { uri, cid, did, rkey }, attrs, slots: { name: [node] }, align }
 * Empty paragraphs are left out (WQ6); an unknown native type with text is drawn as a paragraph, with only slots as its
 * slots' blocks. At most WEBQUILT.maxBlocks blocks in all, and WEBQUILT.maxDepth slots deep.
 */
export function quiltBlocks(blocks, limits = WEBQUILT) {
  const budget = { left: limits.maxBlocks };
  return readList(blocks, 0, budget, limits);
}

function readList(blocks, depth, budget, limits) {
  const out = [];
  if (!Array.isArray(blocks) || depth > limits.maxDepth) return out;
  for (const b of blocks) {
    if (budget.left <= 0) break;
    budget.left -= 1;
    const n = readBlock(b, depth, budget, limits);
    if (n) out.push(n);
  }
  return out;
}

function slotsOf(b, depth, budget, limits) {
  const slots = {};
  for (const s of Array.isArray(b.slots) ? b.slots.slice(0, 50) : []) {
    if (!s || typeof s.name !== 'string' || !s.name || s.name.length > 128 || slots[s.name]) continue;
    slots[s.name] = readList(s.blocks, depth + 1, budget, limits);
  }
  return slots;
}
const allSlots = (slots) => Object.values(slots).flat();

function readBlock(b, depth, budget, limits) {
  if (!b || typeof b !== 'object') return null;
  if (b.patch && typeof b.patch === 'object') {
    const p = splitAtUri(b.patch.uri);
    if (!p || p.collection !== 'ing.dasl.masl') return null;
    return {
      t: 'patch', patch: { uri: b.patch.uri, cid: typeof b.patch.cid === 'string' ? b.patch.cid : '', did: p.did, rkey: p.rkey },
      attrs: b.attrs && typeof b.attrs === 'object' ? b.attrs : {}, slots: slotsOf(b, depth, budget, limits),
      align: b.align === 'wide' || b.align === 'full' ? b.align : '',
    };
  }
  const type = typeof b.type === 'string' ? b.type : '';
  const text = str(b.text, limits.maxText);
  const segs = () => quiltSegments(text, b.facets);
  switch (type) {
    case 'paragraph':
      return text.trim() ? { t: 'p', segs: segs() } : null;
    case 'heading': {
      if (!text.trim()) return null;
      const lv = Number(b.attrs?.level);
      return { t: 'h', level: Number.isInteger(lv) && lv >= 1 && lv <= 6 ? lv : 2, segs: segs() };
    }
    case 'code':
      return text ? { t: 'code', text } : null;
    case 'horizontal-rule':
      return { t: 'hr' };
    case 'quote': {
      const kids = allSlots(slotsOf(b, depth, budget, limits));
      if (text.trim()) kids.unshift({ t: 'p', segs: segs() });
      return kids.length ? { t: 'quote', kids } : null;
    }
    case 'list': {
      const a = b.attrs && typeof b.attrs === 'object' ? b.attrs : {};
      const ordered = a.ordered === true || ['ordered', 'number', 'numbered', 'decimal'].includes(a.style || a.type || a.listType || a.kind);
      const items = [];
      for (const k of allSlots(slotsOf(b, depth, budget, limits))) items.push(k.t === 'item' ? k.kids : [k]);
      return items.length ? { t: 'list', ordered, items } : null;
    }
    case 'list-item': {
      const kids = allSlots(slotsOf(b, depth, budget, limits));
      if (text.trim()) kids.unshift({ t: 'p', segs: segs() });
      return kids.length ? { t: 'item', kids } : null;
    }
    default: {
      if (text.trim()) return { t: 'p', segs: segs() };
      const kids = allSlots(slotsOf(b, depth, budget, limits));
      return kids.length ? { t: 'quote', kids, plain: true } : null;
    }
  }
}

// ---------- patches (WQ5, WQ7) ----------

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
/**
 * What Raku draws for a patch block, given the patch tile's record (null when it couldn't be read). Image and Embed are
 * webquilt.ing's own patches (WEBQUILT.author), told by the tile's name and the block's settings (each has more than one
 * version, at different addresses). → { kind: 'image', blob: { cid, mime, size }, alt, width, height, caption: [node] }
 * | { kind: 'embed', url, host, title, caption, height, playable } | { kind: 'tile', actor, rkey, pin, title, caption, height }
 * | { kind: 'unknown', name, icon (the patch tile's icon, a blob CID, or '') }.
 */
export function quiltPatch(node, tileRecord, author = WEBQUILT.author) {
  const tile = tileRecord && tileRecord.value && typeof tileRecord.value.tile === 'object' ? tileRecord.value.tile : null;
  const name = tile && typeof tile.name === 'string' ? tile.name.trim().slice(0, 80) : '';
  const ours = !!tile && node.patch.did === author && Array.isArray(tile.categories) && tile.categories.includes('webquilt-patch');
  const a = node.attrs || {};
  if (ours && name === 'Image') {
    const blob = blobOf(a.image);
    if (blob && (!blob.mime || IMAGE_TYPES.includes(blob.mime))) {
      const dim = (x) => (Number.isInteger(x) && x >= 1 && x <= 20000 ? x : 0);
      return { kind: 'image', blob, alt: str(a.alt, 2000), width: dim(a.width), height: dim(a.height), caption: node.slots.caption || [] };
    }
  }
  if (ours && name === 'Embed' && typeof a.url === 'string' && a.url.length <= 2048) {
    let u = null;
    try { u = new URL(a.url); } catch { u = null; }
    if (u && u.protocol === 'https:') {
      return { kind: 'embed', url: u.toString(), host: u.hostname.replace(/^www\./, ''), title: str(a.title, 300).trim(), caption: str(a.caption, 600).trim(),
        height: embedHeight(a.height), playable: canPlayHere(u.toString()) };
    }
  }
  // Web Tile (WQ13): a tile named by its at:// address (a DID or a handle), pinned when the block gives a record CID
  // (attrs.cid, or ?cid= on the address; ?manifestCid= isn't a record CID, so it pins nothing here).
  if (ours && name === 'Web Tile') {
    const t = webTileOf(a);
    if (t) return { kind: 'tile', ...t };
  }
  // A patch with a view mode (claude/webquilt-view-patch-plan.md, VP4, VP5): any author's patch tile whose manifest says
  // it can show itself (ing.webquilt.patch.surfaces holds "view"; a working name, Chuck's to change) and has a page.
  if (canShowItself(tile)) {
    const ext = tile['ing.webquilt.patch'];
    return { kind: 'view', name, icon: patchIconCid(tileRecord), attrs: a, schema: viewSchema(tile), pictures: viewPictures(a),
      tier: typeof ext.tier === 'string' ? ext.tier : '', height: manifestHeight(tile) };
  }
  return { kind: 'unknown', name, icon: patchIconCid(tileRecord) };
}

/** VP4: does this patch tile say it can draw itself in another host? (a webquilt patch, "view" in its surfaces, a "/") */
export function canShowItself(tile) {
  if (!tile || typeof tile !== 'object' || !Array.isArray(tile.categories) || !tile.categories.includes('webquilt-patch')) return false;
  const ext = tile['ing.webquilt.patch'];
  const surfaces = ext && typeof ext === 'object' && Array.isArray(ext.surfaces) ? ext.surfaces : [];
  const page = tile.resources && typeof tile.resources === 'object' && (tile.resources['/'] || tile.resources['/index.html']);
  return surfaces.includes(WEBQUILT.viewSurface) && !!page;
}

// The patch's own settings schema, handed back to it in init as webquilting does (an object, else an empty schema).
function viewSchema(tile) {
  const at = tile['ing.webquilt.patch']?.attributes;
  return at && typeof at === 'object' && !Array.isArray(at) ? at : { type: 'object', properties: {} };
}

/**
 * The pictures a view patch's settings name, in order, once each: [{ cid, mime, size }] (blob refs anywhere in attrs,
 * up to WEBQUILT.viewDepth deep; only picture kinds or none given; at most WEBQUILT.viewPictures).
 */
export function viewPictures(attrs, limits = WEBQUILT) {
  const out = [];
  const seen = new Set();
  const walk = (v, depth) => {
    if (out.length >= limits.viewPictures || depth > limits.viewDepth || !v || typeof v !== 'object') return;
    if (v.$type === 'blob') {
      const b = blobOf(v);
      if (b && !seen.has(b.cid) && (!b.mime || IMAGE_TYPES.includes(b.mime))) { seen.add(b.cid); out.push(b); }
      return;
    }
    for (const x of Array.isArray(v) ? v : Object.values(v)) walk(x, depth + 1);
  };
  walk(attrs, 0);
  return out;
}

/**
 * VP4: the messages a view patch is sent, in webquilting's own shapes (@webquilting/patch-kit 0.4.0, wq: 0). theme
 * (round 2, SV2; a working name): Raku's colours under webquilting's theme names, only when the patch sits in the
 * article itself (seamless); a patch in a card gets none, as before.
 */
export function viewInit(attrs, schema, scheme, theme = null) {
  const m = { wq: 0, type: 'init', attrs: attrs && typeof attrs === 'object' ? attrs : {}, schema, surface: WEBQUILT.viewSurface,
    ui: { colorScheme: scheme === 'dark' ? 'dark' : 'light' } };
  if (theme && typeof theme === 'object' && Object.keys(theme).length) m.theme = theme;
  return m;
}

// ---------- seamless view patches (claude/webquilt-view-patch-plan.md, round 2, SV1 to SV7) ----------

/** The height a patch's manifest gives (wq publish writes sizing: { fit, height }), within embedHeight, or 0. */
export function manifestHeight(tile, limits = WEBQUILT.embedHeight) {
  const v = tile && tile.sizing && typeof tile.sizing === 'object' ? tile.sizing.height : null;
  return Number.isFinite(v) && v > 0 ? Math.round(Math.min(limits.max, Math.max(limits.min, v))) : 0;
}

/** SV4, SV7: does this view patch sit in the article with no card? (tier static, the switch on) */
export function seamless(v, on, limits = WEBQUILT) {
  return !!on && !!v && v.kind === 'view' && v.tier === limits.seamTier;
}

/** SV3: a patch's size message ({ wq: 0, type: "size", height }; a working name) → its height in whole pixels, or null. */
export function readSize(payload) {
  if (!payload || typeof payload !== 'object' || payload.wq !== 0 || payload.type !== 'size') return null;
  const v = payload.height;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.ceil(v) : null;
}

/** The frame's height for a reported one, within embedHeight (160 to 1200). */
export function seamHeight(reported, limits = WEBQUILT.embedHeight) {
  return Math.round(Math.min(limits.max, Math.max(limits.min, Number(reported) || 0)));
}

/**
 * SV2: Raku's colours as a theme. read(name) gives the colour a name in Raku's palette has now (e.g. "rgb(23, 20, 17)");
 * each of webquilting's names takes the one WEBQUILT.theme maps it to; a name with nothing to give is left out.
 */
export function rakuTheme(read, map = WEBQUILT.theme) {
  const out = {};
  for (const [wq, ours] of Object.entries(map)) {
    let v = '';
    try { v = String(read(ours) || '').trim(); } catch { v = ''; }
    if (v && v.length <= 64 && !/[;{}<>]|url\(|var\(/i.test(v)) out[wq] = v;
  }
  return out;
}

/**
 * SV6: at most `max` seamless patches running on a page. ask(id, start) runs start() now when there's room (true), or
 * keeps it waiting (false); done(id) frees its place (or drops it from the waiting), and the longest waiting one still
 * wanted starts. Waiting ones can say they're no longer wanted with done(id).
 */
export function createSeamPool({ max = WEBQUILT.seamMax } = {}) {
  const running = new Set();
  const waiting = new Map();          // id → start, in the order asked
  const next = () => {
    for (const [id, start] of waiting) {
      if (running.size >= max) return;
      waiting.delete(id);
      running.add(id);
      start();
    }
  };
  return {
    ask(id, start) {
      if (running.has(id)) return true;
      if (running.size < max) { waiting.delete(id); running.add(id); start(); return true; }
      waiting.set(id, start);
      return false;
    },
    done(id) {
      waiting.delete(id);
      if (running.delete(id)) next();
    },
    get running() { return running.size; },
    get waiting() { return waiting.size; },
  };
}
export function viewMedia(cid, blob) {
  return { wq: 0, type: 'media', blobs: { [cid]: blob } };
}

const TILE_AT = /^at:\/\/([^/?#\s]+)\/ing\.dasl\.masl\/([A-Za-z0-9._~:-]{1,512})\/?(?:\?([^#\s]*))?$/;
const ACTOR = /^(did:(plc:[a-z2-7]{24}|web:[a-zA-Z0-9.%:-]+)|[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+)$/i;
/** A Web Tile block's settings → { actor, rkey, pin, title, caption, height } or null. */
export function webTileOf(a) {
  const m = typeof a?.uri === 'string' && a.uri.length <= 512 ? a.uri.trim().match(TILE_AT) : null;
  if (!m || !ACTOR.test(m[1]) || m[2] === '.' || m[2] === '..') return null;
  const q = new URLSearchParams(m[3] || '');
  const pin = [a.cid, q.get('cid')].find((c) => typeof c === 'string' && CID.test(c)) || '';
  return { actor: m[1].toLowerCase().startsWith('did:') ? m[1] : m[1].toLowerCase(), rkey: m[2], pin,
    title: str(a.title, 140).trim(), caption: str(a.caption, 240).trim(), height: embedHeight(a.height) };
}

/** A patch tile's own icon (its manifest's first icon), as a blob CID, or ''. */
export function patchIconCid(tileRecord) {
  const tile = tileRecord?.value?.tile;
  const icons = Array.isArray(tile?.icons) ? tile.icons : [];
  const entry = icons[0] && typeof icons[0].src === 'string' ? tile.resources?.[icons[0].src] : null;
  const b = blobOf(entry?.src);
  return b ? b.cid : '';
}

/** WQ12: may this Embed page play in Raku? Only https pages on WEBQUILT.playHosts (the exact host, no others). */
export function canPlayHere(url, hosts = WEBQUILT.playHosts) {
  let u;
  try { u = new URL(url); } catch { return false; }
  return u.protocol === 'https:' && !u.username && !u.password && (u.port === '' || u.port === '443') && hosts.includes(u.hostname.toLowerCase());
}
/** The frame's height: the post's, kept between WEBQUILT.embedHeight.min and max (420 when it names none). */
export function embedHeight(h, limits = WEBQUILT.embedHeight) {
  const n = Number(h);
  return Number.isFinite(n) && n > 0 ? Math.round(Math.min(limits.max, Math.max(limits.min, n))) : limits.fallback;
}

/** WQ5: shown at once, or behind "Show photo (… MB)" (too large, or the browser's data saver is on). */
export function photoChoice(size, { saveData = false, limit = WEBQUILT.photoBytes } = {}) {
  return saveData || (size && size > limit) ? 'ask' : 'show';
}

// ---------- addresses (WQ3) ----------

/**
 * https://sites.webquilting.net/@<handle>/<slug> → { actor, path: '/<slug>' } or null. Read without fetching the page:
 * the document is found by its path in the handle's site.standard.document records (findByPath).
 */
export function sitesLink(s, host = WEBQUILT.sitesHost) {
  let u;
  try { u = new URL(String(s || '').trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname.toLowerCase() !== host) return null;
  const m = u.pathname.match(/^\/@([^/]+)\/([^/]+)\/?$/);
  if (!m) return null;
  let actor, slug;
  try { actor = decodeURIComponent(m[1]); slug = decodeURIComponent(m[2]); } catch { return null; }
  if (!actor || !slug || slug.length > 200 || /[\s/]/.test(slug)) return null;
  return { actor, path: `/${slug}` };
}

/** The webquilt document with this path among listRecords' records (a webquilt one first), or null. */
export function findByPath(records, path) {
  // (a trailing slash doesn't make another post: "/blog/x/" is "/blog/x", Dec 21 2026)
  const norm = (x) => (typeof x === 'string' ? x.replace(/\/+$/, '') : null);
  const want = norm(path);
  const same = (Array.isArray(records) ? records : []).filter((r) => r && r.value && want && norm(r.value.path) === want && typeof r.uri === 'string');
  return same.find((r) => r.value.content && r.value.content.$type === WEBQUILT.content) || same[0] || null;
}

/** The post's own web address: its publication's url and its path (https only), or ''. */
export function siteAddress(publicationUrl, path) {
  if (typeof publicationUrl !== 'string' || !/^https:\/\//i.test(publicationUrl)) return '';
  try {
    const base = new URL(publicationUrl);
    if (!path) return base.toString();
    if (typeof path !== 'string' || !path.startsWith('/')) return '';
    return `${base.toString().replace(/\/+$/, '')}${path}`;
  } catch { return ''; }
}

/** The date a post shows (WQ8): in the reader's own time zone. → { text: 'December 19, 2026', title: the date and time } */
export function quiltDate(iso, locale = undefined, timeZone = undefined) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return { text: '', title: '' };
  const d = new Date(t);
  return {
    text: d.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric', timeZone }),
    title: d.toLocaleString(locale, { dateStyle: 'full', timeStyle: 'short', timeZone }),
  };
}

/** The tab's title (WQ4): a document's title, else "Note by @handle" / "Reply by @handle". */
export function quiltTabTitle(q, handle) {
  if (!q) return 'Webquilt post';
  if (q.kind === 'document' && q.title) return q.title;
  const who = handle ? `@${handle}` : 'someone';
  return q.kind === 'note' ? `Note by ${who}` : q.kind === 'reply' ? `Reply by ${who}` : `Post by ${who}`;
}
