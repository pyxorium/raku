// Any standard.site post (claude/raku-webquilt-reader-plan.md, "Next: reading any standard.site post", Dec 21 2026):
// besides webquilt posts (webquilt.js), Raku reads Leaflet posts from their blocks and plain-text posts (Sequoia, pckt,
// Offprint, GreenGale: the record's textContent) into the same nodes quilt-page.js draws, and plays a tile wherever a
// post names one on a line of its own. WhiteWind (markdown in its own collection) gets the "Open on its site" card for
// now. Also here: web links to posts on those platforms (pasted into the address box), and pub search (Nate's search
// engine for standard.site writing, https://pub-search.waow.tech), which the Posts side of search asks.
//
// No DOM here (tested in Node). Nothing from a post ever runs: text is read as text; a tile plays only through Raku's
// own loader and its own rule (a tile that says it only draws itself starts in the article while "Start tiles in
// articles" is on; anything else gets the card with Play here).

import { quiltSegments, blobOf } from './webquilt.js';
import { STANDARD, PUB_SEARCH } from './config.js';
import { fetchJson, NetError } from './net.js';

const DID = /^did:(plc:[a-z2-7]{24}|web:[a-zA-Z0-9.%:-]+)$/;
const RKEY = /^[A-Za-z0-9._~:-]{1,512}$/;
const CID = /^b[a-z2-7]{20,200}$/;
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

// ---------- tiles named in a post ----------

// A tile's at:// address: an account (a DID or a handle), ing.dasl.masl, a record key; optionally ?cid=<record CID>.
const ACTOR = '(?:did:(?:plc:[a-z2-7]{24}|web:[a-zA-Z0-9.%-]+)|[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+)';
const TILE_SRC = `at:\\/\\/(${ACTOR})\\/ing\\.dasl\\.masl\\/([A-Za-z0-9._~:-]{1,512})(?:\\?cid=(b[a-z2-7]{20,200}))?`;
const TILE_ALONE = new RegExp(`^<?${TILE_SRC}>?$`);
const TILE_ANY = new RegExp(TILE_SRC, 'g');
// what may trail an address in a sentence ("…/3n4xmhhqp2cnx." ) and isn't part of it
const TRAIL = /[.,;:!?)\]}'"”’»]+$/;

const tileOf = (actor, rkey, pin) => {
  if (!actor || !rkey || rkey === '.' || rkey === '..' || !RKEY.test(rkey)) return null;
  return { t: 'tile', actor: actor.startsWith('did:') ? actor : actor.toLowerCase(), rkey, pin: pin && CID.test(pin) ? pin : '' };
};

/** A line that is only a tile's address (trailing punctuation allowed) → { t: 'tile', actor, rkey, pin } or null. */
export function tileLine(line) {
  const s = String(line || '').trim().replace(TRAIL, '');
  if (s.length > 700) return null;
  const m = s.match(TILE_ALONE);
  return m ? tileOf(m[1], m[2], m[3]) : null;
}

/** Every tile address in a piece of text (e.g. inside a component tag), in order, once each. → [tile node] */
export function tilesIn(text) {
  const out = [];
  const seen = new Set();
  for (const m of String(text || '').slice(0, 20000).matchAll(TILE_ANY)) {
    const rkey = m[2].replace(TRAIL, '');
    const t = tileOf(m[1], rkey, m[3]);
    if (t && !seen.has(`${t.actor} ${t.rkey}`)) { seen.add(`${t.actor} ${t.rkey}`); out.push(t); }
  }
  return out;
}

// ---------- which kind of post ----------

/** The word above a post's title. */
export function formatWord(format) {
  return format === 'leaflet' ? 'Leaflet post' : format === 'webquilt' ? 'Webquilt post' : 'Post';
}

// ---------- Leaflet ----------

const LF = 'pub.leaflet.blocks.';
const LF_FACET = 'pub.leaflet.richtext.facet#';

/** Leaflet's facets in webquilt's shape (quiltSegments reads both): bold, italic, code, strikethrough, link, mentions. */
function leafletFacets(facets) {
  return (Array.isArray(facets) ? facets.slice(0, 500) : []).map((f) => ({
    index: f?.index,
    features: (Array.isArray(f?.features) ? f.features : []).map((x) => {
      const ty = x && typeof x.$type === 'string' && x.$type.startsWith(LF_FACET) ? x.$type.slice(LF_FACET.length) : '';
      if (ty === 'link') return { $type: 'ing.webquilt.richtext.facet#link', uri: x.uri };
      if (ty === 'didMention') return { $type: 'ing.webquilt.richtext.facet#mention', did: x.did };
      if (ty === 'atMention') return { $type: 'ing.webquilt.richtext.facet#link', uri: x.atURI };
      if (['bold', 'italic', 'code', 'strikethrough'].includes(ty)) return { $type: `ing.webquilt.richtext.facet#${ty}` };
      return null;
    }).filter(Boolean),
  }));
}

/**
 * A Leaflet post's content (pub.leaflet.content: pages of blocks) → the nodes quilt-page.js draws: paragraphs, headings,
 * quotes, code, rules, lists; and
 *   { t: 'img', blob, alt, width, height }      a picture, from the author's own server
 *   { t: 'bsky', uri, cid }                      an embedded Bluesky post (drawn as Raku's post card)
 *   { t: 'embed', url, title, caption }          a web page or frame (a card; Play here only on WEBQUILT.playHosts)
 *   { t: 'tile', actor, rkey, pin }              a text block that is only a tile's address
 * Pages after the first follow a rule. At most limits.maxBlocks blocks.
 */
export function leafletNodes(content, limits = STANDARD) {
  const budget = { left: limits.maxBlocks };
  const out = [];
  const pages = Array.isArray(content?.pages) ? content.pages.slice(0, 50) : [];
  pages.forEach((pg, i) => {
    const nodes = leafletList(pg?.blocks, 0, budget, limits);
    if (!nodes.length) return;
    if (i > 0 && out.length) out.push({ t: 'hr' });
    out.push(...nodes);
  });
  return out;
}

function leafletList(blocks, depth, budget, limits) {
  const out = [];
  if (!Array.isArray(blocks) || depth > limits.maxDepth) return out;
  for (const b of blocks) {
    if (budget.left <= 0) break;
    budget.left -= 1;
    const n = leafletBlock(b && typeof b.block === 'object' ? b.block : b, depth, budget, limits);
    if (n) out.push(n);
  }
  return out;
}

function leafletItems(children, depth, budget, limits) {
  const items = [];
  for (const c of Array.isArray(children) ? children.slice(0, 500) : []) {
    if (budget.left <= 0 || depth > limits.maxDepth) break;
    budget.left -= 1;
    const kids = [];
    const first = c && typeof c.content === 'object' ? leafletBlock(c.content, depth + 1, budget, limits) : null;
    if (first) kids.push(first);
    if (Array.isArray(c?.children) && c.children.length) {
      const sub = leafletItems(c.children, depth + 1, budget, limits);
      if (sub.length) kids.push({ t: 'list', ordered: false, items: sub });
    }
    if (kids.length) items.push(kids);
  }
  return items;
}

function leafletBlock(b, depth, budget, limits) {
  if (!b || typeof b !== 'object' || typeof b.$type !== 'string') return null;
  const type = b.$type.startsWith(LF) ? b.$type.slice(LF.length) : '';
  const text = str(b.plaintext, limits.maxText);
  const segs = () => quiltSegments(text, leafletFacets(b.facets));
  switch (type) {
    case 'text': {
      if (!text.trim()) return null;
      return tileLine(text) || { t: 'p', segs: segs() };
    }
    case 'header': {
      if (!text.trim()) return null;
      const lv = Number(b.level);
      return { t: 'h', level: Number.isInteger(lv) && lv >= 1 && lv <= 6 ? lv : 2, segs: segs() };
    }
    case 'blockquote':
      return text.trim() ? { t: 'quote', kids: [{ t: 'p', segs: segs() }] } : null;
    case 'code':
      return text ? { t: 'code', text } : null;
    case 'math':
      return typeof b.tex === 'string' && b.tex.trim() ? { t: 'code', text: str(b.tex, limits.maxText) } : null;
    case 'horizontalRule':
      return { t: 'hr' };
    case 'image': {
      const blob = blobOf(b.image);
      if (!blob) return null;
      const dim = (x) => (Number.isInteger(x) && x >= 1 && x <= 20000 ? x : 0);
      return { t: 'img', blob, alt: str(b.alt, 2000), width: dim(b.aspectRatio?.width), height: dim(b.aspectRatio?.height) };
    }
    case 'unorderedList':
    case 'orderedList': {
      const items = leafletItems(b.children, depth, budget, limits);
      return items.length ? { t: 'list', ordered: type === 'orderedList', items } : null;
    }
    case 'bskyPost': {
      const uri = b.postRef && typeof b.postRef.uri === 'string' ? b.postRef.uri : '';
      return /^at:\/\/did:[a-z]+:[^/\s]+\/app\.bsky\.feed\.post\/[A-Za-z0-9._~:-]{1,512}$/.test(uri)
        ? { t: 'bsky', uri, cid: typeof b.postRef.cid === 'string' ? b.postRef.cid : '' } : null;
    }
    case 'website':
    case 'iframe': {
      const url = str(type === 'website' ? b.src : b.url, 2048);
      if (!/^https:\/\//i.test(url)) return null;
      const tile = tileLine(url);
      if (tile) return tile;
      return { t: 'embed', url, title: str(b.title, 300).trim(), caption: str(b.description, 600).trim() };
    }
    case 'button': {
      const url = str(b.url, 2048);
      const words = str(b.text, 300).trim() || url;
      return /^(https:\/\/|at:\/\/)/i.test(url) && words ? { t: 'p', segs: [{ text: words, link: url }] } : null;
    }
    default:
      return text.trim() ? (tileLine(text) || { t: 'p', segs: segs() }) : null;
  }
}

// ---------- plain text (textContent) ----------

// MDX lines that are code, not words: imports and exports (Sequoia puts the import line back on every update).
const MDX_LINE = /^\s*(import\s+(?:[\w*{}\s,]+\s+from\s+)?['"][^'"]+['"];?|export\s+(?:const|let|var|default|function|\{)\b.*)\s*$/;
const COMPONENT_START = /^\s*<([A-Z][\w.]*)\b/;
const TAG_LINE = /^\s*<\/?[a-zA-Z][\w.:-]*(?:\s[^<>]*)?\/?>\s*$/;
// a Hugo shortcode on its own line ({{< image src="…" >}}, {{% note %}}): left out, as component tags are
const SHORTCODE_LINE = /^\s*\{\{[<%].*[%>]\}\}\s*$/;

/**
 * A post's plain text (the record's textContent) → nodes. Paragraphs are split at blank lines (their line breaks
 * kept: { t: 'p', segs, lines: true }); light markdown is read (headings, rules, quotes, lists, code fences, links,
 * bold, italic, code); front matter, MDX import / export lines and component tags are left out, but a tile's address
 * inside a component tag (e.g. <WebTile uri="at://…/ing.dasl.masl/…" />) becomes that tile; a line that is only a tile's
 * address is the tile. Bare https:// and at:// addresses become links (trailing punctuation left outside).
 */
export function textNodes(text, limits = STANDARD) {
  const src = str(text, limits.maxPlain).replace(/\r\n?/g, '\n');
  const lines = src.split('\n');
  const out = [];
  let para = [];
  const flush = () => {
    if (para.length) {
      const joined = para.join('\n').trim();
      if (joined) out.push({ t: 'p', segs: inlineSegs(joined), lines: true });
    }
    para = [];
  };
  let i = 0;
  // front matter at the very top (--- key: value … ---)
  if (/^---\s*$/.test(lines[0] || '')) {
    const end = lines.findIndex((l, k) => k > 0 && k < 80 && /^---\s*$/.test(l));
    if (end > 0 && lines.slice(1, end).every((l) => !l.trim() || /^[\w-]+\s*:/.test(l) || /^\s/.test(l))) i = end + 1;
  }
  const push = (n) => { if (out.length < limits.maxBlocks) out.push(n); };
  while (i < lines.length && out.length < limits.maxBlocks) {
    const line = lines[i];
    const trimmed = line.trim();
    // a code fence
    if (/^\s*(```|~~~)/.test(line)) {
      flush();
      const fence = trimmed.slice(0, 3);
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++]);
      i++;
      if (body.join('').trim()) push({ t: 'code', text: body.join('\n') });
      continue;
    }
    if (!trimmed) { flush(); i++; continue; }
    if (MDX_LINE.test(line)) { flush(); i++; continue; }
    // a component (JSX) tag, over one or more lines: its tile addresses, nothing else
    const comp = line.match(COMPONENT_START);
    if (comp) {
      flush();
      const name = comp[1];
      const chunk = [line];
      let k = i;
      const closed = (s) => /\/>\s*$/.test(s) || new RegExp(`</${name.replace('.', '\\.')}>`).test(s);
      while (!closed(chunk.join('\n')) && k + 1 < lines.length && k - i < 60) chunk.push(lines[++k]);
      for (const t of tilesIn(chunk.join('\n'))) push(t);
      i = k + 1;
      continue;
    }
    if (TAG_LINE.test(line) || SHORTCODE_LINE.test(line)) { flush(); for (const t of tilesIn(line)) push(t); i++; continue; }
    const tile = tileLine(trimmed);
    if (tile) { flush(); push(tile); i++; continue; }
    const head = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (head) { flush(); push({ t: 'h', level: head[1].length, segs: inlineSegs(head[2]) }); i++; continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed.replace(/\s/g, ''))) { flush(); push({ t: 'hr' }); i++; continue; }
    if (/^>/.test(trimmed)) {
      flush();
      const q = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
      const kids = textNodes(q.join('\n'), { ...limits, maxBlocks: 200 });
      if (kids.length) push({ t: 'quote', kids });
      continue;
    }
    const bullet = /^\s*([-*+]|\d{1,4}[.)])\s+/;
    if (bullet.test(line) && !para.length) {
      const ordered = /^\s*\d/.test(line);
      const items = [];
      while (i < lines.length && bullet.test(lines[i]) && /^\s*\d/.test(lines[i]) === ordered) {
        let item = lines[i].replace(bullet, '');
        i++;
        while (i < lines.length && lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && !bullet.test(lines[i])) item += `\n${lines[i++].trim()}`;
        const t = tileLine(item);
        items.push([t || { t: 'p', segs: inlineSegs(item.trim()), lines: true }]);
      }
      if (items.length) push({ t: 'list', ordered, items });
      continue;
    }
    para.push(line);
    i++;
  }
  flush();
  return out;
}

// HTML character references a post's text may carry (Sequoia leaves some: "&#x20;"), read as the characters they are.
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', '#39': "'" };
export function decodeEntities(t) {
  return String(t || '').replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-z]{2,6}|#39);/g, (m, e) => {
    if (e[0] === '#' && e !== '#39') {
      const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : m;
    }
    return Object.prototype.hasOwnProperty.call(NAMED, e) ? NAMED[e] : m;
  });
}

// Inline markdown and bare addresses → segments { text, bold?, italic?, code?, link? } (quiltSegments' shape).
// A backslash before a markdown mark (\< \* \_ \[ …) keeps the mark as itself.
const INLINE = /(`[^`\n]{1,500}`)|(\[([^\]\n]{1,500})\]\(((?:https?|at):\/\/[^\s)]{1,2048})\))|(\*\*([^*\n]{1,1000})\*\*|__([^_\n]{1,1000})__)|((?<![\w*])\*([^*\s][^*\n]{0,1000}?)\*(?![\w*])|(?<![\w_])_([^_\s][^_\n]{0,1000}?)_(?![\w_]))|((?:https?|at):\/\/[^\s<>"'`]{1,2048})/g;
const ESC = /\\([\\`*_{}[\]()#+\-.!<>|~])/g;
export function inlineSegs(text) {
  const kept = [];
  const t = decodeEntities(String(text || '')).replace(ESC, (m, c) => { kept.push(c); return `\u{F0000}${kept.length - 1}\u{F0001}`; });
  const back = (x) => x.replace(/\u{F0000}(\d+)\u{F0001}/gu, (m, k) => kept[Number(k)] ?? '');
  const out = [];
  const add = (seg) => {
    if (!seg.text) return;
    const prev = out[out.length - 1];
    const same = prev && ['bold', 'italic', 'code', 'link'].every((k) => prev[k] === seg[k]);
    if (same) prev.text += seg.text; else out.push(seg);
  };
  let last = 0;
  for (const m of t.matchAll(INLINE)) {
    let whole = m[0];
    let tail = '';
    if (m[11]) { const cut = whole.match(TRAIL); if (cut) { tail = cut[0]; whole = whole.slice(0, -tail.length); } }
    add({ text: t.slice(last, m.index) });
    if (m[1]) add({ text: m[1].slice(1, -1), code: true });
    else if (m[2]) add({ text: m[3], link: m[4] });
    else if (m[5]) add({ text: m[6] || m[7], bold: true });
    else if (m[8]) add({ text: m[9] || m[10], italic: true });
    else if (m[11]) add({ text: whole, link: whole });
    add({ text: tail });
    last = m.index + m[0].length;
  }
  add({ text: t.slice(last) });
  for (const seg of out) { seg.text = back(seg.text); if (seg.link) seg.link = back(seg.link); }
  return out.filter((s) => s.text);
}

// ---------- web links to posts (the address box) ----------

const PLATFORM_HOSTS = Object.freeze([
  ['leaflet', /\.leaflet\.pub$/], ['pckt', /\.pckt\.blog$/], ['offprint', /\.offprint\.app$/], ['greengale', /\.greengale\.app$/],
]);
const TID = /^[a-z2-7]{13}$/;

/**
 * A web link to a post on one of the platforms Raku reads → where to find its record, or null (not one of ours):
 *   { platform: 'standard-reader', did, rkey }            standard-reader.app/a/<did>/<rkey>
 *   { platform: 'whitewind', actor, rkey }                whtwnd.com/<did or handle>/<rkey>
 *   { platform, host, path, rkey, did }                   a Leaflet, pckt, Offprint or GreenGale site, the owner's blog,
 *                                                         or a site pub search has told Raku about (known(host) → its DID)
 * path: the link's path without a trailing slash; rkey: the last part when it looks like a record key (Leaflet's links).
 */
export function pubLink(input, known = () => '') {
  let u;
  try { u = new URL(String(input || '').trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  let parts;
  try { parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent); } catch { return null; }
  if (host === STANDARD.readerHost) {
    if (parts[0] === 'a' && parts.length === 3 && DID.test(parts[1]) && RKEY.test(parts[2])) return { platform: 'standard-reader', did: parts[1], rkey: parts[2] };
    return null;
  }
  if (host === STANDARD.whitewindHost) {
    if (parts.length === 2 && RKEY.test(parts[1]) && parts[0].length <= 253) return { platform: 'whitewind', actor: parts[0], rkey: parts[1] };
    return null;
  }
  if (!parts.length || parts.some((p) => !p || p.length > 300 || /[\s]/.test(p))) return null;
  const path = `/${parts.join('/')}`;
  const last = parts[parts.length - 1];
  const rkey = TID.test(last) ? last : '';
  const blogs = STANDARD.blogs.filter((b) => b.host === host);
  const blog = blogs.find((b) => path.startsWith(b.prefix));
  if (blog) return { platform: 'blog', host, path, rkey: '', did: blog.did };
  if (blogs.length) return null;          // the owner's site: only its blog posts (its other pages are tiles, Daisy…)
  const plat = PLATFORM_HOSTS.find(([, re]) => re.test(host));
  const did = known(host) || '';
  if (plat) return { platform: plat[0], host, path, rkey: plat[0] === 'leaflet' ? rkey : '', did };
  if (did) return { platform: 'site', host, path, rkey, did };
  return null;
}

/** The path a record keeps, compared without a trailing slash ("/blog/x/" and "/blog/x" are the same post). */
export const samePath = (a, b) => typeof a === 'string' && typeof b === 'string' && a.replace(/\/+$/, '') === b.replace(/\/+$/, '') && a.replace(/\/+$/, '') !== '';

/** A publication's /.well-known/site.standard.publication answer → its owner's DID, or ''. */
export function wellKnownDid(text) {
  const m = String(text || '').trim().match(/^at:\/\/(did:(?:plc:[a-z2-7]{24}|web:[a-zA-Z0-9.%:-]+))\/site\.standard\.publication\/[A-Za-z0-9._~:-]{1,512}$/);
  return m ? m[1] : '';
}

// ---------- sites Raku has learned (host → DID), from pub search's answers ----------

/**
 * Sites and whose they are, so a pasted link to one opens its post (pub search's results carry basePath and did).
 * Seeded with STANDARD.knownSites; learned ones remembered in this browser (storage, try/catch: it can be blocked).
 */
export function createKnownSites({ storage = null, seed = STANDARD.knownSites, max = STANDARD.knownMax } = {}) {
  const map = new Map(Object.entries(seed));
  const key = STANDARD.knownKey;
  let learned = {};
  try { learned = JSON.parse(storage?.getItem(key) || '{}') || {}; } catch { learned = {}; }
  for (const [h, d] of Object.entries(learned)) if (validHost(h) && DID.test(d)) map.set(h, d);
  const save = () => {
    try {
      const own = {};
      for (const [h, d] of map) if (seed[h] !== d) own[h] = d;
      const entries = Object.entries(own).slice(-max);
      storage?.setItem(key, JSON.stringify(Object.fromEntries(entries)));
    } catch { /* fine: remembered until the page closes */ }
  };
  return {
    get: (host) => map.get(String(host || '').toLowerCase().replace(/^www\./, '')) || '',
    /** basePath (a host, nothing after it) and did from a search result; true when it was new. */
    learn(basePath, did) {
      const h = String(basePath || '').toLowerCase().replace(/^www\./, '');
      if (!validHost(h) || !DID.test(did) || map.get(h) === did) return false;
      if (Object.prototype.hasOwnProperty.call(seed, h)) return false;    // the seed's are fixed
      map.set(h, did);
      save();
      return true;
    },
    get size() { return map.size; },
  };
}
const validHost = (h) => typeof h === 'string' && h.length <= 253 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(h);

// ---------- pub search (the Posts side of search) ----------

/** One result of pub search, as Raku shows it, or null (not a post, or not readable). */
export function readPubResult(r) {
  if (!r || typeof r !== 'object' || r.type === 'publication') return null;
  const uri = typeof r.uri === 'string' ? r.uri : '';
  const m = uri.match(/^at:\/\/(did:[a-z]+:[^/\s]+)\/([a-zA-Z0-9.-]{3,317})\/([A-Za-z0-9._~:-]{1,512})$/);
  if (!m || !DID.test(m[1])) return null;
  const platform = typeof r.platform === 'string' && /^[a-z0-9-]{1,30}$/.test(r.platform) ? r.platform : 'other';
  const basePath = typeof r.basePath === 'string' && r.basePath.length <= 300 ? r.basePath.toLowerCase() : '';
  const path = typeof r.path === 'string' && r.path.length <= 600 ? r.path : '';
  return {
    uri, did: m[1], collection: m[2], rkey: m[3],
    title: str(r.title, 300).trim() || 'Untitled',
    snippet: str(r.snippet, 600).replace(/!\[[^\]]*\]\([^)]*\)?/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim(),
    createdAt: typeof r.createdAt === 'string' && Number.isFinite(Date.parse(r.createdAt)) ? r.createdAt : '',
    platform, basePath, path,
    handle: typeof r.handle === 'string' ? r.handle.replace(/^@/, '').slice(0, 253) : '',
    url: httpsUrl(r.url) || pubWebUrl({ platform, basePath, path, did: m[1], rkey: m[3] }),
  };
}

const httpsUrl = (u) => { if (typeof u !== 'string' || u.length > 2048) return ''; try { const x = new URL(u); return x.protocol === 'https:' ? x.toString() : ''; } catch { return ''; } };

/** A post's web address from pub search's fields (their docs' "building URLs" table), or ''. */
export function pubWebUrl({ platform, basePath, path, did, rkey }) {
  const safe = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.toString() : ''; } catch { return ''; } };
  if (platform === 'whitewind') return safe(`https://${STANDARD.whitewindHost}/${did}/${rkey}`);
  if (!basePath || /\s/.test(basePath)) return '';
  if (platform === 'leaflet' && !path) return safe(`https://${basePath}/${rkey}`);
  return path && path.startsWith('/') ? safe(`https://${basePath}${path}`) : safe(`https://${basePath}`);
}

/**
 * The words of a search, as pub search reads them (its docs/search-syntax.md, Dec 21 2026): words are OR'd, the last
 * bare word is matched as a beginning, "quoted phrases" match exactly, and an @handle (or @did) names an author, as on
 * pub search's own site. → { text (the words without the @handle), author ('' or the handle / DID), phrase (a quote
 * in the words: pub search's syntax is keyword mode's, so Raku asks in keyword mode) }. A quoted "@handle" stays words.
 */
export function readQuery(words) {
  const s = String(words || '').trim().slice(0, 200);
  let author = '';
  // outside quotes only: split into quoted and unquoted runs
  const parts = s.split(/("[^"]*"?)/);
  const kept = parts.map((part) => {
    if (part.startsWith('"')) return part;
    return part.split(/(\s+)/).map((w) => {
      const m = !author && w.match(/^@((?:did:(?:plc:[a-z2-7]{24}|web:[a-zA-Z0-9.%-]+))|(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+))$/);
      if (m) { author = m[1].startsWith('did:') ? m[1] : m[1].toLowerCase(); return ''; }
      return w;
    }).join('');
  }).join('');
  const text = kept.replace(/\s+/g, ' ').trim();
  return { text, author, phrase: text.includes('"') };
}

/** "Past week / month / year" → the date pub search's since takes (YYYY-MM-DD, in UTC), or '' for any time. */
export function sinceFor(range, now = Date.now(), ranges = PUB_SEARCH.ranges) {
  const days = Object.prototype.hasOwnProperty.call(ranges, range) ? ranges[range] : 0;
  if (!days) return '';
  return new Date(now - days * 86400000).toISOString().slice(0, 10);
}

/** Which of pub search's modes a search uses: keyword when a tag, a date or a quoted phrase needs it, else hybrid. */
export function pubMode({ text = '', tag = '', since = '' } = {}) {
  return tag || since || String(text).includes('"') ? 'keyword' : PUB_SEARCH.mode;
}

/**
 * Asks pub search for posts. query: words (may be '' when an author or a tag is given; an @handle in the words becomes
 * the author, readQuery), with tag, platform, since (a YYYY-MM-DD date) and author filters; offset pages.
 * → { results: [readPubResult], hasMore, nextOffset, mode } ; NetError when it can't be reached or answers badly.
 */
export async function searchPubs(query, { platform = '', tag = '', since = '', author = '', offset = 0, limit = PUB_SEARCH.limit, fetchImpl = globalThis.fetch } = {}) {
  const read = readQuery(query);
  const q = read.text;
  const who = String(author || read.author || '').slice(0, 253);
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (tag) params.set('tag', String(tag).slice(0, 64));
  if (!q && !tag && !who) return { results: [], hasMore: false, nextOffset: null, mode: '' };
  const day = /^\d{4}-\d{2}-\d{2}$/.test(since) ? since : '';
  const mode = pubMode({ text: q, tag, since: day });
  params.set('mode', mode);
  if (platform && PUB_SEARCH.platforms.includes(platform)) params.set('platform', platform);
  if (day) params.set('since', day);
  if (who) params.set('author', who);
  params.set('format', 'v2');
  params.set('limit', String(Math.min(40, Math.max(1, limit))));
  if (offset > 0) params.set('offset', String(Math.min(1000, offset)));
  const r = await fetchJson(`${PUB_SEARCH.url}?${params}`, { timeoutMs: PUB_SEARCH.timeoutMs, maxBytes: PUB_SEARCH.maxBytes, fetchImpl });
  if (!r.ok) throw new NetError('upstream', `${PUB_SEARCH.name} answered ${r.status}.`);
  const j = r.json;
  const list = Array.isArray(j) ? j : Array.isArray(j?.results) ? j.results : null;
  if (!list) throw new NetError('upstream', `${PUB_SEARCH.name}'s answer couldn't be read.`);
  const seen = new Set();
  const results = [];
  for (const x of list) {
    const p = readPubResult(x);
    if (p && !seen.has(p.uri)) { seen.add(p.uri); results.push(p); }
  }
  const next = Number.isInteger(j?.nextOffset) ? j.nextOffset : null;
  return { results, hasMore: !!j?.hasMore && next !== null, nextOffset: next, mode };
}

/** Newest first, for "Newest first (of these)": the posts already loaded, by date (undated ones last); a copy. */
export function newestFirst(results) {
  const t = (x) => { const v = Date.parse(x?.createdAt); return Number.isFinite(v) ? v : -Infinity; };
  return [...(Array.isArray(results) ? results : [])].sort((a, b) => t(b) - t(a));
}
