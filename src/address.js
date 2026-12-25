// Tile addresses: everything the address box accepts, turned into one form.
//
// Accepted (claude/raku-plan.md, stage 1):
//   at://<did or handle>/ing.dasl.masl/<rkey>
//   https://lexicographer.space/@<did or handle>/<rkey>     (the viewer; www. too)
//   https://appmosphe.re/@<did or handle>/<rkey>            (same short form)
//   https://webtil.es/browser/#url=<at:// address, plain or encoded>
//   tile://<rkey>.<did, encoded>/                           (Beaver's form, webbeef's browser)
//   @<did or handle>/<rkey>
// Everything here is plain string work: no network, so it's tested in Node.

import { COLLECTION, SITE, RENDERERS, WORLDS, PRIVATE_WORLDS, PRIVATE_TILES, STANDARD, rendererFor } from './config.js';
import { readSpaceUri, spaceRecordUri } from './spaces.js';
import { QUILT_COLLECTIONS, sitesLink } from './webquilt.js';
import { pubLink } from './standard.js';

// Sites Raku has learned whose they are (standard.js createKnownSites: seeded, plus pub search's answers), so a pasted
// link to a post on one opens it. app.js hands in the live table; until then, only the seed in config.js.
const seedSite = (host) => (Object.prototype.hasOwnProperty.call(STANDARD.knownSites, host) ? STANDARD.knownSites[host] : '');
let knownSite = seedSite;
export function useKnownSites(get) { knownSite = typeof get === 'function' ? get : seedSite; }

export const DID_PLC = /^did:plc:[a-z2-7]{24}$/;
export const DID_WEB = /^did:web:[a-z0-9.-]+(%3[Aa][0-9]+)?$/i;
// atproto handles: dot-separated labels, a letter-led last label (no IP addresses).
const HANDLE = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/i;
// Record keys: atproto's allowed characters, not "." or "..".
const RKEY = /^[A-Za-z0-9._:~-]{1,512}$/;

export const isDid = (s) => DID_PLC.test(s) || DID_WEB.test(s);
export const isHandle = (s) => HANDLE.test(s);
export const isRkey = (s) => RKEY.test(s) && s !== '.' && s !== '..';

const VIEWER_HOSTS = new Set(['lexicographer.space', 'www.lexicographer.space', 'appmosphe.re', 'www.appmosphe.re']);
const WEBTILES_HOSTS = new Set(['webtil.es', 'www.webtil.es']);

const fail = (reason) => ({ ok: false, reason });
const HINT = "Paste a tile's address: at://…, a lexicographer.space, appmosphe.re or webtil.es link, or tile://…";

function actorAndKey(actor, rkey) {
  actor = String(actor || '').replace(/^@/, '');
  if (actor.startsWith('did:')) {
    if (!isDid(actor)) return fail("That account (a DID) isn't one Raku can look up: did:plc and did:web only.");
    if (actor.startsWith('did:plc:')) actor = actor.toLowerCase();
    else actor = 'did:web:' + actor.slice(8).toLowerCase();
  } else {
    actor = actor.toLowerCase();
    if (!isHandle(actor)) return fail(`"${actor}" isn't a handle or a DID.`);
  }
  if (!isRkey(rkey)) return fail("The tile's record key is missing or not valid.");
  return { ok: true, actor, rkey, uri: `at://${actor}/${COLLECTION}/${rkey}` };
}

function fromAtUri(s) {
  const m = s.match(/^at:\/\/([^/?#]+)\/([^/?#]+)\/([^/?#]+)\/?$/);
  if (!m) return fail('That at:// address needs three parts: an account, ing.dasl.masl and a record key.');
  if (m[2] !== COLLECTION) return fail(`That record isn't a web tile (its collection is ${m[2]}, not ${COLLECTION}).`);
  return actorAndKey(decodeURIComponent(m[1]), m[3]);
}

function fromTileUri(s) {
  // tile://<rkey>.<did, percent-encoded>/  e.g. tile://3mabc.did%3Aplc%3Axyz/
  const m = s.match(/^tile:\/\/([^/?#]+)\/?$/i);
  if (!m) return fail('That tile:// address should look like tile://<record key>.<account>/');
  const host = m[1];
  const at = host.search(/\.did(%3a|:)/i);
  if (at < 1) return fail('That tile:// address should look like tile://<record key>.<account>/');
  let did;
  try { did = decodeURIComponent(host.slice(at + 1)); } catch { return fail("That tile:// address's account can't be read."); }
  return actorAndKey(did, host.slice(0, at));
}

/** Reads what someone typed or pasted. → { ok: true, actor, rkey, uri } or { ok: false, reason } */
export function parseAddress(input) {
  const s = String(input || '').trim();
  if (!s) return fail(HINT);
  if (/^at:\/\//i.test(s)) return fromAtUri(s.replace(/^at:\/\//i, 'at://'));
  if (/^tile:\/\//i.test(s)) return fromTileUri(s);
  if (/^@?[^/\s]+\/[^/\s]+$/.test(s) && !/^https?:/i.test(s)) {
    const [actor, rkey] = s.split('/');
    return actorAndKey(actor, rkey);
  }
  let u;
  try { u = new URL(s); } catch { return fail(HINT); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return fail(HINT);
  const host = u.hostname.toLowerCase();
  if (WEBTILES_HOSTS.has(host)) {
    const hash = new URLSearchParams(u.hash.replace(/^#/, ''));
    const inner = hash.get('url');
    if (!inner) return fail("That webtil.es link doesn't name a tile.");
    return /^at:\/\//i.test(inner) ? fromAtUri(inner) : fail("That webtil.es link doesn't name a tile.");
  }
  if (VIEWER_HOSTS.has(host)) {
    const m = u.pathname.match(/^\/@([^/]+)\/([^/]+)\/?$/);
    if (!m) return fail(`That ${host} link isn't a tile's page.`);
    return actorAndKey(decodeURIComponent(m[1]), decodeURIComponent(m[2]));
  }
  return fail(`Raku opens web tiles, not other web pages. ${HINT}`);
}

/** The at:// address for an account's DID and a record key. */
export const atUri = (did, rkey) => `at://${did}/${COLLECTION}/${rkey}`;

/** Beaver's form of the same address. */
export const tileUri = (did, rkey) => `tile://${rkey}.${encodeURIComponent(did)}/`;

/** The short form shown in the address box: @handle/rkey when the handle is known and checked. */
export const shortForm = (actor, rkey) => `@${actor}/${rkey}`;

// ---- pages that aren't tiles (stage 2) ----
// Your shelf and an account's tiles are pages inside a tab too, with addresses of their own so the
// tab's history and the page address (after #) can hold them:
//   raku:shelf             your shelf
//   raku:tiles/<actor>     an account's tiles (a handle or a DID)
export const SHELF_URI = 'raku:shelf';
// The About page (going public, Q134).
export const ABOUT_URI = 'raku:about';
//   raku:table/<id>        a table (stage 3: sevenup, daisy); for Daisy, its start screen (stage 5)
//   raku:table/daisy/bot   Daisy against the bot (stage 5)
//   raku:table/daisy/<table id>   one Daisy table across two computers (stage 5): the link a player sends
export const tableUri = (id, sub = null) => (sub ? `raku:table/${id}/${sub}` : `raku:table/${id}`);
const TABLE_SUB = /^(bot|[a-z0-9]{8,32})$/;
// The Daisy page's own table links (thunderbird.cafe/webtiles/daisy/?table=…) open the same table in Raku:
// both run the same pinned house through the same relay (stage 5, Q44).
const DAISY_PAGE = { host: 'thunderbird.cafe', path: '/webtiles/daisy/' };
export const accountPageUri = (actor) => `raku:tiles/${actor}`;
// An account's block worlds (claude/classicube-round7-notes.md, W5): raku:worlds/<actor> ("My worlds" for your own).
export const worldsPageUri = (actor) => `raku:worlds/${actor}`;
// A room (rooms step 1, RR2): just raku:room. The room code stays out of Raku's address (this browser tab keeps
// it); an invite link (Raku's own https://raku.lexicographer.space/#r=…, or the lab page's) opens a room tab.
export const ROOM_URI = 'raku:room';
// A tile opened from a .tile file (claude/tile-files-plan.md, part 1): raku:file/<id>, the id of the file as read while
// Raku is open (tile-file.js createOpenedFiles). After a reload the tab stays, saying to open the file again.
export const FILE_PREFIX = 'raku:file/';
export const fileUri = (id) => `${FILE_PREFIX}${id}`;
const ROOMS_LAB_PAGE = { host: 'thunderbird.cafe', path: '/webtiles/rooms-lab/' };
const ROOM_CODE = /^[A-Za-z0-9_-]{10,64}$/;           // as rooms-lab's formats.js (isRoomCode)
const HOST_KEY = /^[A-Za-z0-9_-]{32,128}$/;           // as rooms-lab's formats.js (isHostKey)
/** #r=<code>[&k=<host key>] → { room, hostKey } or null (the code only when it's one the relay takes). */
export function roomInHash(hash) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const room = q.get('r'), key = q.get('k');
  return room && ROOM_CODE.test(room) ? { room, hostKey: key && HOST_KEY.test(key) ? key : null } : null;
}

function account(actor) {
  actor = String(actor || '').replace(/^@/, '');
  if (actor.startsWith('did:')) {
    if (!isDid(actor)) return fail("That account (a DID) isn't one Raku can look up: did:plc and did:web only.");
    actor = actor.startsWith('did:plc:') ? actor.toLowerCase() : 'did:web:' + actor.slice(8).toLowerCase();
  } else {
    actor = actor.toLowerCase();
    if (!isHandle(actor)) return fail(`"${actor}" isn't a handle or a DID.`);
  }
  return { ok: true, kind: 'account', actor, uri: accountPageUri(actor) };
}

// ---- ways (claude/raku-ways-plan.md, RW2) ----
// A tab that has travelled through a portal shows the way just taken: the exit's signpost, by its account and key.
//   raku:way/<did or handle>/<signpost's record key>     e.g. raku:way/thunderbird.cafe/winter-forest.slide
// A reload or a shared link replays that one leg: Raku reads the signpost now and you arrive where it leads.
export const WAY_PREFIX = 'raku:way/';
export const wayUri = (actor, rkey) => `${WAY_PREFIX}${actor}/${rkey}`;
function way(s) {
  const m = s.match(/^raku:way\/([^/\s]+)\/([^/\s]+)$/);
  if (!m) return fail("That way's address isn't one Raku can read: raku:way/<account>/<signpost>.");
  let actor, rkey;
  try { actor = decodeURIComponent(m[1]); rkey = decodeURIComponent(m[2]); } catch { return fail("That way's address can't be read."); }
  const a = account(actor);
  if (!a.ok) return a;
  if (!isRkey(rkey)) return fail("That way's signpost name isn't valid.");
  return { ok: true, kind: 'way', actor: a.actor, rkey, uri: wayUri(a.actor, rkey) };
}

// ---- stage 6: Discover, search and posts ----
//   raku:discover              the Discover page (its first source)
//   raku:discover/<source>     one source in the centre: news, recent (stage 6c), following, make (stage 6c:
//                              Make a tile), posts (tile posts, Nov 2026)
//   raku:search/<words>        search results (the words percent-encoded)
export const DISCOVER_URI = 'raku:discover';
export const DISCOVER_SOURCES = Object.freeze(['following', 'news', 'posts', 'recent', 'make', 'wheel']);   // wheel: the Wheel (Dec 15 2026)
export const discoverUri = (source = null) => (source ? `${DISCOVER_URI}/${source}` : DISCOVER_URI);
export const searchUri = (query) => `raku:search/${encodeURIComponent(String(query || '').trim())}`;
export const SEARCH_MAX_CHARS = 200;

// A post (Q87/Q88: posts open outside Raku for now, after the link message; a reader may come later, and
// these addresses are kept for it). Any atproto app's post link counts, not only bsky.app's:
//   at://<did or handle>/app.bsky.feed.post/<rkey>
//   https://<any app>/profile/<did or handle>/post/<rkey>
export const POST_COLLECTION = 'app.bsky.feed.post';
export const postUri = (actor, rkey) => `at://${actor}/${POST_COLLECTION}/${rkey}`;
/** A post's address, or null when what's given isn't one. → { ok, kind: 'post', actor, rkey, uri } or a failure */
export function parsePost(input) {
  const s = String(input || '').trim();
  let actor, rkey;
  const at = s.match(/^at:\/\/([^/?#\s]+)\/app\.bsky\.feed\.post\/([^/?#\s]+)\/?$/i);
  if (at) { actor = at[1]; rkey = at[2]; } else {
    let u;
    try { u = new URL(s); } catch { return null; }
    if (u.protocol !== 'https:') return null;
    const m = u.pathname.match(/^\/profile\/([^/]+)\/post\/([^/]+)\/?$/);
    if (!m) return null;
    actor = m[1]; rkey = m[2];
  }
  try { actor = decodeURIComponent(actor); rkey = decodeURIComponent(rkey); } catch { return null; }
  const a = actorAndKey(actor, rkey);
  if (!a.ok) return a;
  return { ok: true, kind: 'post', actor: a.actor, rkey: a.rkey, uri: postUri(a.actor, a.rkey) };
}

// ---- open links (claude/raku-open-links-plan.md, OL1 to OL6) ----
// Records and collections that aren't tiles (or posts) open outside Raku, in an explorer chosen in the link
// message (PDSls or Taproot), never in a tab:
//   at://<did or handle>/<collection>/<rkey>   kind 'record'
//   at://<did or handle>/<collection>          kind 'collection'   (ing.dasl.masl: the account's tiles, as before)
// Explorer links are read back to the AT URI they carry, then taken as if it had been typed:
//   https://pdsls.dev/at://…  https://pds.ls/at://…  https://atproto.at/uri/at://…
//   (and at:space/… in the same places, a private tile or world, since Dec 24 2026)
// A profile link on its own, https://<any app>/profile/<did or handle>, is that account's tiles (OL2).
// Collection names (NSIDs): dot-separated, at least three parts, a letter-led last part.
const NSID = /^(?=.{5,317}$)[a-zA-Z]([a-zA-Z0-9-]{0,62}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,62}[a-zA-Z0-9])?)+\.[a-zA-Z][a-zA-Z0-9]{0,62}$/;
export const isNsid = (s) => NSID.test(s);
const EXPLORERS = Object.freeze([
  Object.freeze({ hosts: ['pdsls.dev', 'www.pdsls.dev', 'pds.ls', 'www.pds.ls'], prefix: '/' }),
  Object.freeze({ hosts: ['atproto.at', 'www.atproto.at'], prefix: '/uri/' }),
]);
/** Kinds the address box shows in the link message instead of a tab. */
export const OPENS_OUTSIDE = Object.freeze(['post', 'record', 'collection']);
export const opensOutside = (kind) => OPENS_OUTSIDE.includes(kind);
/** Does a parsed target open in a tab? Everything but the kinds above, a record whose kind has a pinned renderer
 *  (renderer tiles, RT2: a place opens in a tab; a whole collection still opens the link message), and a block world
 *  (W5: Thunderbird Blocks with that world; since Dec 7, so a #t= link or a reload keeps it, as typing it always did). */
export const opensHere = (r, renderers = RENDERERS) => !!r && !!r.ok
  && (!opensOutside(r.kind) || (r.kind === 'record'
    && (!!rendererFor(r.collection, renderers) || r.collection === WORLDS.collection)));

// ---- a tile post's own page (claude/raku-post-links-plan.md, SL1) ----
// A tile post (cafe.thunderbird.tile.post, the lexicon in pyxorium/tile-posts) opens in a tab of its own, at its own
// AT URI, drawn by Raku (discover.js drawTilePostPage):
//   at://<did or handle>/cafe.thunderbird.tile.post/<rkey>    kind 'tile-post'
// The whole collection (no key) still opens the link message. A PDSls / Taproot link to a post lands here too (its
// AT URI is read back below). The links Raku hands out use the author's DID (tilePostUri), so a new handle doesn't break them.
export const TILE_POST_COLLECTION = 'cafe.thunderbird.tile.post';
export const tilePostUri = (actor, rkey) => `at://${actor}/${TILE_POST_COLLECTION}/${rkey}`;
function tilePost(s) {
  const m = s.match(/^at:\/\/([^/?#\s]+)\/cafe\.thunderbird\.tile\.post\/([^/?#\s]+)\/?$/i);
  if (!m) return null;
  let actor, rkey;
  try { actor = decodeURIComponent(m[1]); rkey = decodeURIComponent(m[2]); } catch { return null; }
  const a = account(actor);
  if (!a.ok) return a;
  if (!isRkey(rkey)) return fail("That tile post's key isn't valid.");
  return { ok: true, kind: 'tile-post', actor: a.actor, rkey, uri: tilePostUri(a.actor, rkey) };
}

// ---- a webquilt post's own page (claude/raku-webquilt-reader-plan.md, WQ1 to WQ4) ----
// A standard.site document, a webquilt note or a reply opens in a tab of its own, at its own AT URI, drawn by Raku
// (quilt-page.js; a document that isn't made with webquilting gets a small card there, WQ1):
//   at://<did or handle>/site.standard.document/<rkey>     kind 'quilt-post'   (and ing.webquilt.note, ing.webquilt.reply)
// A post's web address on sites.webquilting.net (WQ3) opens the same page, found by the document's path (no page read):
//   https://sites.webquilting.net/@<handle>/<slug>         kind 'quilt-link'   { actor, path }
function quiltPost(s) {
  const m = s.match(/^at:\/\/([^/?#\s]+)\/([^/?#\s]+)\/([^/?#\s]+)\/?$/i);
  if (!m || !QUILT_COLLECTIONS.includes(m[2])) return null;
  let actor, rkey;
  try { actor = decodeURIComponent(m[1]); rkey = decodeURIComponent(m[3]); } catch { return null; }
  const a = account(actor);
  if (!a.ok) return a;
  if (!isRkey(rkey)) return fail("That post's key isn't valid.");
  return { ok: true, kind: 'quilt-post', actor: a.actor, collection: m[2], rkey, uri: `at://${a.actor}/${m[2]}/${rkey}` };
}
// Any standard.site post's web address (Dec 21 2026, standard.js pubLink): a Leaflet, pckt, Offprint or GreenGale site,
// the owner's blog, a site pub search has told Raku about, a WhiteWind link, opens the post's own page (found from the
// link, quilt-page.js); a Standard Reader link (it holds the DID and record key) is the document itself.
//   https://<site>/<path>     kind 'pub-link'   { platform, host, path, rkey, did, actor }
function standardLink(s) {
  const l = pubLink(s, knownSite);
  if (!l) return null;
  if (l.platform === 'standard-reader') return quiltPost(`at://${l.did}/site.standard.document/${l.rkey}`);
  let uri;
  try { uri = new URL(s.trim()).toString(); } catch { return null; }
  if (l.platform === 'whitewind') {
    const a = account(l.actor);
    if (!a.ok) return null;
    if (!isRkey(l.rkey)) return null;
    return { ok: true, kind: 'pub-link', platform: 'whitewind', host: '', path: '', rkey: l.rkey, did: a.actor.startsWith('did:') ? a.actor : '', actor: a.actor, uri };
  }
  return { ok: true, kind: 'pub-link', platform: l.platform, host: l.host, path: l.path, rkey: l.rkey, did: l.did || '', actor: l.did || '', uri };
}
function quiltLink(s) {
  const l = sitesLink(s);
  if (!l) return null;
  const a = account(l.actor);
  if (!a.ok) return a;
  return { ok: true, kind: 'quilt-link', actor: a.actor, path: l.path, uri: `https://sites.webquilting.net/@${a.actor}${l.path}` };
}

// at:space/<authority>/<spaceType>/<skey>/<author>/<collection>/<rkey> → { kind: 'private-world', … } for a private
// world's record (its builder's own, in its own space type); { kind: 'private-tile', … } for a tile (ing.dasl.masl, part
// E1, E-1) its builder keeps in one of Raku's own private space types (a private world's, PW13, or a private tile's, E2).
// Anything else in a space is refused plainly (E-6), never saying whether something is there (PW9).
export const SPACE_REFUSALS = Object.freeze({
  unreadable: "That private address isn't one Raku can read.",
  space: 'That is a space, not something in it: Raku opens the tiles and block worlds inside private spaces.',
  otherApp: "Raku opens tiles and block worlds from its own private spaces for now; other apps' spaces come later.",
  otherRecord: 'Raku opens the tiles and block worlds inside private spaces, not other records.',
});
function spaceTarget(s) {
  const r = readSpaceUri(s.replace(/^at:space\//i, 'at:space/'));
  if (!r) return fail(SPACE_REFUSALS.unreadable);
  if (!r.collection) return fail(SPACE_REFUSALS.space);
  if (!PRIVATE_TILES.spaces.includes(r.spaceType)) return fail(SPACE_REFUSALS.otherApp);
  const uri = spaceRecordUri({ authority: r.authority, spaceType: r.spaceType, skey: r.skey, author: r.author, collection: r.collection, rkey: r.rkey });
  const base = { ok: true, authority: r.authority, spaceType: r.spaceType, skey: r.skey, rkey: r.rkey, space: r.space, uri };
  // (only the builder writes in a private space: PW1; a record of anyone else's there isn't opened)
  if (r.author !== r.authority) return fail(SPACE_REFUSALS.otherRecord);
  if (r.spaceType === PRIVATE_WORLDS.space && r.collection === WORLDS.collection) return { ...base, kind: 'private-world' };
  if (r.collection === COLLECTION) return { ...base, kind: 'private-tile' };
  return fail(SPACE_REFUSALS.otherRecord);
}

/**
 * The link "Copy link" and "Share via…" hand out (SL2): Raku's own address with one tab, the one given, in front.
 * Never the page's own address, which carries every open tab (tabs.js toHash). `origin` for tests.
 */
export const shareLink = (uri, origin = SITE.origin) => `${origin}/#t=${encodeURIComponent(uri)}&a=0`;

// at://<actor>/<collection>[/<rkey>] for a collection that isn't tiles (posts are parsePost's). → a target or null
function otherRecord(s) {
  const m = s.match(/^at:\/\/([^/?#\s]+)\/([^/?#\s]+)(?:\/([^/?#\s]+))?\/?$/i);
  if (!m || m[2] === COLLECTION || !isNsid(m[2])) return null;
  let actor;
  try { actor = decodeURIComponent(m[1]); } catch { return null; }
  const a = account(actor);
  if (!a.ok) return a;
  const collection = m[2];
  if (m[3] === undefined) return { ok: true, kind: 'collection', actor: a.actor, collection, uri: `at://${a.actor}/${collection}` };
  let rkey;
  try { rkey = decodeURIComponent(m[3]); } catch { return null; }
  if (!isRkey(rkey)) return fail("That record's key isn't valid.");
  return { ok: true, kind: 'record', actor: a.actor, collection, rkey, uri: `at://${a.actor}/${collection}/${rkey}` };
}

// The AT URI inside an explorer's link or a webtil.es link, or null when the link isn't one. The explorers read private
// spaces too (tried with a private tile, Dec 24 2026, claude/raku-wheel-link-plan.md), so an at:space/… address inside
// one of theirs is read back as well.
function carriedAtUri(u) {
  const host = u.hostname.toLowerCase();
  if (WEBTILES_HOSTS.has(host)) {
    const inner = new URLSearchParams(u.hash.replace(/^#/, '')).get('url');
    return inner && /^at:\/\//i.test(inner) ? inner : null;
  }
  const ex = EXPLORERS.find((e) => e.hosts.includes(host));
  if (!ex || !u.pathname.startsWith(ex.prefix)) return null;
  let rest;
  try { rest = decodeURIComponent(u.pathname.slice(ex.prefix.length)); } catch { return null; }
  return /^at:(\/\/|space\/)/i.test(rest) ? rest : null;
}
/** The address a PDSls, Taproot or webtil.es link carries (at://…, or at:space/… from the first two), or null. */
export function linkAtUri(s) {
  let u;
  try { u = new URL(s); } catch { return null; }
  return u.protocol === 'https:' || u.protocol === 'http:' ? carriedAtUri(u) : null;
}

// https://<any app>/profile/<did or handle> → the account's tiles, or null.
function profileLink(s) {
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const m = u.pathname.match(/^\/profile\/([^/]+)\/?$/);
  if (!m) return null;
  let actor;
  try { actor = decodeURIComponent(m[1]); } catch { return null; }
  return account(actor);
}

// Words to search for: anything typed that isn't an address of some kind (Q95: a single word with a dot is
// tried as a handle first, before this).
function looksLikeWords(s) {
  if (!s || s.length > SEARCH_MAX_CHARS) return false;
  if (s.includes('://') || /^(at|tile|raku|did|https?|mailto|javascript|data):/i.test(s)) return false;
  return /[\p{L}\p{N}]/u.test(s);
}

/**
 * Everything the address box accepts: a tile (as parseAddress), your shelf, or an account's tiles
 * (a handle or DID on its own: @thunderbird.cafe, thunderbird.cafe, did:plc:…, at://handle, or a
 * lexicographer.space / appmosphe.re link to an account), Discover, a post (stage 6), or words to search
 * for; since the open-links round, a record or collection that isn't tiles, and links from PDSls, Taproot and
 * profile pages; since ways, a way taken (raku:way/…). → { ok, kind: 'tile' | 'shelf' | 'account' | 'table' |
 * 'discover' | 'search' | 'post' | 'record' | 'collection' | 'way' | 'tile-post' | 'quilt-post' | 'quilt-link' | 'pub-link' | 'file', uri, … }. 'post', 'record' and 'collection' open
 * outside Raku (opensOutside), never in a tab; a tile post (Nov 2026, SL1) opens in its own tab.
 */
export function parseTarget(input, { inner = false } = {}) {
  const s = String(input || '').trim();
  if (s === SHELF_URI) return { ok: true, kind: 'shelf', uri: SHELF_URI };
  if (s === ABOUT_URI) return { ok: true, kind: 'about', uri: ABOUT_URI };
  if (s === ROOM_URI) return { ok: true, kind: 'room', uri: ROOM_URI };
  if (s === DISCOVER_URI) return { ok: true, kind: 'discover', source: null, uri: DISCOVER_URI };
  if (s.startsWith(WAY_PREFIX)) return way(s);
  if (s.startsWith(FILE_PREFIX)) {
    const id = s.slice(FILE_PREFIX.length);
    return /^[a-z0-9]{8,40}$/.test(id) ? { ok: true, kind: 'file', id, uri: fileUri(id) } : fail("That tile file's address isn't one Raku can read.");
  }
  const disc = s.match(/^raku:discover\/([a-z]{1,20})$/);
  if (disc) {
    if (!DISCOVER_SOURCES.includes(disc[1])) return fail("That Discover address isn't one Raku knows.");
    return { ok: true, kind: 'discover', source: disc[1], uri: discoverUri(disc[1]) };
  }
  const search = s.match(/^raku:search\/(.*)$/s);
  if (search) {
    let q;
    try { q = decodeURIComponent(search[1]).trim(); } catch { return fail("That search address can't be read."); }
    if (!q || q.length > SEARCH_MAX_CHARS) return fail('Type a few words to search for tiles.');
    return { ok: true, kind: 'search', query: q, uri: searchUri(q) };
  }
  // A record in a space (private worlds, stage 2 part B; claude/blocks-private-worlds-notes.md): at:space/…, as Raku's
  // Copy link and the list carry it. A private world opens in a tab (Thunderbird Blocks with it); a private tile (part
  // E1) runs from its own files in the space.
  if (/^at:space\//i.test(s)) return spaceTarget(s);
  const post = parsePost(s);
  if (post) return post;
  const table = s.match(/^raku:table\/([a-z0-9-]{1,40})(?:\/([a-z0-9]{1,40}))?$/);
  if (table) {
    if (table[2] !== undefined && !TABLE_SUB.test(table[2])) return fail("That table's address isn't one Raku knows.");
    return { ok: true, kind: 'table', id: table[1], sub: table[2] || null, uri: tableUri(table[1], table[2] || null) };
  }
  const link = otherLink(s, inner);
  if (link) return link;
  // A link carrying an AT URI (PDSls, Taproot, webtil.es): as if that AT URI had been typed (OL3, OL4).
  const carried = linkAtUri(s);
  if (carried) return parseTarget(carried, { inner: true });
  // A webquilt post's web address (WQ3).
  const quilt = quiltLink(s);
  if (quilt) return quilt;
  // Any other standard.site post's web address (Dec 21 2026).
  const pub = standardLink(s);
  if (pub) return pub;
  // A profile link on its own (OL2): the account's tiles. Posts were taken above.
  const profile = profileLink(s);
  if (profile) return profile;
  // A record or collection that isn't tiles (OL1, OL5): the link message.
  if (/^at:\/\//i.test(s)) {
    // A tile post (SL1): its own page, in a tab.
    const tp = tilePost(s.replace(/^at:\/\//i, 'at://'));
    if (tp) return tp;
    // A webquilt post (WQ1, WQ2): its own page, in a tab.
    const qp = quiltPost(s.replace(/^at:\/\//i, 'at://'));
    if (qp) return qp;
    const other = otherRecord(s.replace(/^at:\/\//i, 'at://'));
    if (other) return other;
  }
  const worlds = s.match(/^raku:worlds\/([^/\s]+)$/);
  if (worlds) {
    let actor;
    try { actor = decodeURIComponent(worlds[1]); } catch { return fail("That address can't be read."); }
    const a = account(actor);
    return a.ok ? { ok: true, kind: 'worlds', actor: a.actor, uri: worldsPageUri(a.actor) } : a;
  }
  const page = s.match(/^raku:tiles\/([^/\s]+)$/);
  if (page) return account(decodeURIComponent(page[1]));
  const tile = parseAddress(s);
  if (tile.ok) return { ...tile, kind: 'tile' };
  // An account on its own.
  if (/^@?(did:[a-z]+:[^/\s]+|[a-z0-9.-]+\.[a-z][a-z0-9-]*)$/i.test(s)) return account(s);
  const at = s.match(/^at:\/\/([^/?#\s]+)(\/ing\.dasl\.masl)?\/?$/i);
  if (at) return account(decodeURIComponent(at[1]));
  try {
    const u = new URL(s);
    if (VIEWER_HOSTS.has(u.hostname.toLowerCase())) {
      const m = u.pathname.match(/^\/@([^/]+)\/?$/);
      if (m) return account(decodeURIComponent(m[1]));
    }
  } catch { /* not a link */ }
  // Anything else that reads as words: a search (stage 6, Q95).
  if (looksLikeWords(s)) return { ok: true, kind: 'search', query: s, uri: searchUri(s) };
  return tile;
}

// A link to a Daisy table on the Daisy page, or a Raku link (raku.lexicographer.space/#t=…), pasted into the
// address box: what it opens. A Raku link opens the tab it had in front. → a target, or null.
function otherLink(s, inner) {
  let u;
  try { u = new URL(s); } catch { return null; }
  // A room invite from Raku (or the lab's dev page) on this computer: only the code is taken from it.
  if (u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname)) {
    const inv = roomInHash(u.hash);
    return inv ? { ok: true, kind: 'room-invite', room: inv.room, hostKey: inv.hostKey, uri: ROOM_URI } : null;
  }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase();
  if ((host === DAISY_PAGE.host || host === `www.${DAISY_PAGE.host}`) && u.pathname === DAISY_PAGE.path) {
    const t = u.searchParams.get('table');
    // A match against the bot lives in the browser that started it: its link opens Daisy's start screen.
    if (t && TABLE_SUB.test(t) && t !== 'bot' && u.searchParams.get('bot') !== '1') return { ok: true, kind: 'table', id: 'daisy', sub: t, uri: tableUri('daisy', t) };
    return { ok: true, kind: 'table', id: 'daisy', sub: null, uri: tableUri('daisy') };
  }
  // A room invite (rooms step 1): Raku's own, or the lab page's while it's up (RR3). The code never goes into a tab.
  if ((host === SITE.host && u.pathname === '/') || ((host === ROOMS_LAB_PAGE.host || host === `www.${ROOMS_LAB_PAGE.host}`) && u.pathname === ROOMS_LAB_PAGE.path)) {
    const inv = roomInHash(u.hash);
    if (inv) return { ok: true, kind: 'room-invite', room: inv.room, hostKey: inv.hostKey, uri: ROOM_URI };
    if (host !== SITE.host) return { ok: true, kind: 'room', uri: ROOM_URI };
  }
  if (host === SITE.host && !inner) {
    const p = new URLSearchParams(u.hash.replace(/^#/, ''));
    const list = (p.get('t') || '').split(',');
    const a = Math.min(Math.max(0, Number(p.get('a')) || 0), list.length - 1);
    let one = list[a] || '';
    try { one = decodeURIComponent(one); } catch { return null; }
    if (!one) return null;
    const r = parseTarget(one, { inner: true });
    return r.ok ? r : null;
  }
  return null;
}
