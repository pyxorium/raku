// Raku: every setting in one place.
import { RUN_COLLECTION as COSMIC_JUNKYARD_RUN, hostRecord as cosmicJunkyardRun } from './games/cosmicjunkyard-run.js';
import { hostRecordFor as declaredRecordFor } from './games/declared-game.js';
import { PRISM_COLLECTION, hostRecord as prismGame, describeGame as describePrismGame, label as prismLabel, oncePer as prismOncePer, onceSince as prismOnceSince, onceTaken as prismOnceTaken } from './games/prism-game.js';
import { CLIPS } from 'renderer-host/clips.js';
//
// Raku's own address lives here and only here (SITE.origin): public/CNAME, the
// sign-in description (oauth.json, written from oauthMetadata() below by vite.config.js on build) and
// anything else that names the address are checked against it by test/config.test.mjs, so a move (to a generic address
// before going public, say) is one edit here plus the DNS.

export const SITE = Object.freeze({
  name: 'Raku',
  lab: false,                                  // true: "Raku (lab)", noindex, robots.txt keeps search engines out (a hidden
                                               // lab, Oct 19 to the launch); public since the go-public commit (Q136)
  origin: 'https://raku.lexicographer.space',
  host: 'raku.lexicographer.space',
});

// The tile loading server (C:\thunderbird-cafe\tiles-loading-server, Fly app tiles-loading-server):
// load.tiles.lexicographer.space sends each tile to a fresh random name under tiles.lexicographer.space,
// so every tile runs on its own origin.
export const TILE_LOAD_DOMAIN = 'load.tiles.lexicographer.space';

// This computer (http://127.0.0.1 or localhost): the only place the testing switches (?loader=, ?relay=,
// ?timers=) do anything.
export const isLocal = (loc) => !!loc && ['127.0.0.1', 'localhost'].includes(loc.hostname);

// Public lookups.
export const HANDLE_RESOLVER = 'https://public.api.bsky.app';
export const PLC_DIRECTORY = 'https://plc.directory';
export const COLLECTION = 'ing.dasl.masl';

// Moderation (the viewer's rules, claude/viewer-plan.md decisions 5 and 10):
// - the hide list: a coded copy of lexicographer.space's hide-list.json (hashes only, no notes),
//   downloaded when Raku starts and checked again about every hour;
// - Bluesky's moderation: an account Bluesky has taken down, or labelled !takedown / !hide by its
//   own moderation service, is treated the same way.
// The list is published by the viewer (C:\thunderbird-cafe\lexicographer-viewer, step 1b) from its
// hide-list.json at every deploy, readable from any site.
export const HIDE_LIST_URL = 'https://lexicographer.space/hidden-tiles.json';
export const HIDE_LIST_RECHECK_MS = 60 * 60 * 1000;
export const BLUESKY_API = 'https://public.api.bsky.app';
export const BLUESKY_MODERATION = 'did:plc:ar7c4by46qjdydhdevvrndac';   // moderation.bsky.app
export const MODERATION_KEEP_MS = 10 * 60 * 1000;
export const TAKEDOWNS_PAGE = 'https://lexicographer.space/takedowns';
// The About page (raku:about): who makes Raku (a handle, opened as that account's tiles), its public code, and the
// blog post about it (Oct 23 2026).
export const MADE_BY = 'thunderbird.cafe';
export const SOURCE_CODE = 'https://github.com/pyxorium/raku';
export const BLOG_POST = 'https://thunderbird.cafe/blog/raku/';

// Sizes and times. A tile's size is what its record says its files add up to.
export const LIMITS = Object.freeze({
  askBytes: 25 * 1024 * 1024,      // above this: "This tile is large (60 MB). Open anyway?"
  maxBytes: 500 * 1024 * 1024,     // above this: refused (also the most one tile may download in all)
  lookupMs: 10000,                 // a handle, a DID document, a record
  fileMs: 60000,                   // one of a tile's files
  docBytes: 256 * 1024,            // a DID document or a lookup answer
  auditBytes: 1024 * 1024,         // a DID's PLC history (S2PA signatures; an account with many handle changes runs long)
  recordBytes: 2 * 1024 * 1024,    // a tile's record
  keepBytes: 150 * 1024 * 1024,    // files kept while Raku is open (shared by all tabs)
  cardImageBytes: 5 * 1024 * 1024, // a card picture on the first screen
});

// Preparing a tile while its card shows (claude/raku-prepare-tiles-plan.md, PT2 to PT4, decided Nov 11): a card on
// screen for seenMs fetches its tile's page ("/"); the pointer resting on it for restMs, or a touch, fetches the rest of
// its files, smallest first, up to bytes in all; at most atOnce tiles at a time, and only a few more waiting (cards
// scrolled past are dropped, oldest first). Never for a tile over LIMITS.askBytes, nor with the browser's data saver on.
// The files go into the same kept-files store as an opened tile's; they count against a tile's own limit only when
// it's opened. Nothing on screen changes.
export const PREPARE = Object.freeze({
  seenMs: 1000,
  restMs: 250,
  bytes: 2 * 1024 * 1024,
  atOnce: 2,
  waiting: 4,
  filesAtOnce: 3,                  // one tile's files fetched side by side
});

// New windows from tiles (links with target=_blank, window.open after a click). The loading server lets a tile
// open them (its sandbox allows popups), so a tile can link out, and a click can also carry data out in the
// new window's address. Set to false to give every tile frame a sandbox without popups: tiles still run, but
// their links out and new windows are blocked (checked in the sandbox, Oct 19).
// Decided (owner, Oct 22, Q133 A): allowed, as on every other tile host, and said plainly on the About page and
// in the README. Revisit when tiles have a shared way to ask their host to open a link (likely wishes).
export const TILE_POPUPS = true;

// Tables (stage 3): groups of tiles that work together, each with a small driver in src/tables/.
// The approved list, pinned by record CID (decided Oct 17: only the owner's approved tables; re-approve
// after a republish). These are the same pins as the site's src/sevenup/published.generated.js and
// src/daisy/published.generated.js: when a game is republished, update them here too.
export const BOT = Object.freeze({ did: 'did:plc:hd2efebmfhpqcusfya4lguce', handle: 'dicesprite.thunderbird.cafe' });
export const TABLES = Object.freeze({
  sevenup: Object.freeze({
    id: 'sevenup',
    name: 'Seven-Up',
    blurb: 'Two dice, three rounds each: roll until a 7. A hidden house tile referees.',
    page: 'https://thunderbird.cafe/webtiles/sevenup/',
    // Saving (stage 4): the game's permission set (published from thunderbird.cafe, sevenup-tiles
    // lexicons/cafe.thunderbird.sevenup.authPlay.json: "Play Seven-Up") and the one kind of record it covers.
    scope: 'include:cafe.thunderbird.sevenup.authPlay',
    collection: 'cafe.thunderbird.sevenup.match',
    house: { uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3my27cwible2m', cid: 'bafyreibnphpuuoe5ukn2mmwok4vdwi7ov7ssniwpli5d4cgizpppht2tga' },
    player: { uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3my27d43kry2d', cid: 'bafyreif4m335ieeh3bfkayyz7zrkqtp45tc3af66un2vhea44xogqebdya' },
  }),
  daisy: Object.freeze({
    id: 'daisy',
    name: 'Daisy',
    blurb: 'A dice race: roll or bank, a 1 loses the turn, first to 25 wins.',
    page: 'https://thunderbird.cafe/webtiles/daisy/',
    scope: 'include:cafe.thunderbird.daisy.authPlay',      // "Play Daisy" (daisy-tiles lexicons/)
    collection: 'cafe.thunderbird.daisy.match',
    // A saved match (Dec 2026, claude/ship-captain-crew-plan.md DS13): one note per match in the saver's account; and the
    // earlier houses whose saves still open, each under its own house (DS14): when the house is republished, move the one
    // it replaces here, if it could save.
    checkpoint: Object.freeze({ collection: 'cafe.thunderbird.daisy.checkpoint' }),
    earlier: Object.freeze([]),
    // Two computers (stage 5): Daisy's own relay (C:\thunderbird-cafe\daisy-relay, Fly app thunderbird-daisy-relay),
    // the same one the Daisy page uses, so a table opened in Raku or on the Daisy page can be joined from either.
    relay: 'wss://relay.daisy.thunderbird.cafe/',
    // The lounge (step 5b): the same as the Daisy page's (daisy-tiles lexicons/cafe.thunderbird.daisy.authLounge.json,
    // "Daisy lounge"): a lounge record in your own account and a pass that proves to the relay who you are,
    // asked only the first time you turn mingling on. The relay's lounge is at <relay>/lounge.
    lounge: Object.freeze({
      scope: 'include:cafe.thunderbird.daisy.authLounge?aud=did:web:relay.daisy.thunderbird.cafe%23daisy_relay',
      collection: 'cafe.thunderbird.daisy.lounge',
      audience: 'did:web:relay.daisy.thunderbird.cafe#daisy_relay',
      enter: 'cafe.thunderbird.daisy.lounge.enter',
    }),
    house: { uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n5a5kjlttr2a', cid: 'bafyreihusbztxkkmkcpgawrya4gyqir337r32frle3zb4cphrchcolqcta' },
    player: { uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3myfnywxt6v2r', cid: 'bafyreif3zbe7lxc2wbiszai4c3yk7ltzxzaszwnsdqtxl6rtx5kiwwn2be' },
  }),
});
/** The table a tile belongs to (its house or player tile), or null. */
export function tableForTile(did, rkey) {
  const uri = `at://${did}/${COLLECTION}/${rkey}`;
  return Object.values(TABLES).find((t) => t.house.uri === uri || t.player.uri === uri) || null;
}
export const TABLE_TIMES = Object.freeze({ still: 4000, retry: 8000, heartbeat: 3000, misses: 2, tick: 1000 });

// ---------- Rooms (rooms in Raku, step 1; claude/raku-rooms-plan.md, RR1 to RR10) ----------
// The room itself is rooms-lab's code (package.json "rooms-lab", pinned to a GitHub tag; src/room-tab.js hosts it).
// These are the addresses Raku names itself (its page policy, its sign-in, its About page, the shelf); they're the
// same as rooms-lab's src/config.js and published.json, and test/rooms.test.mjs checks that they agree, so a new
// rooms-lab tag can't move them without the test saying so.
export const ROOMS = Object.freeze({
  name: 'Rooms',
  blurb: 'Voice, one shared screen, and tiles opened for everyone. For small meetups among friends.',
  relay: 'wss://relay.rooms.thunderbird.cafe/',
  // The connection helpers each computer asks for its own address (rooms-lab ICE_SERVERS); TURN credentials come
  // from the relay (Cloudflare's), only while you're in a room.
  stun: Object.freeze(['stun.l.google.com', 'stun.cloudflare.com']),
  turn: 'Cloudflare',
  // The "Rooms" permission set (published from thunderbird.cafe, rooms-lab lexicons/): a pass for this relay's
  // join, nothing else in the account. Asked the first time an account joins a room (RR4).
  scope: 'include:cafe.thunderbird.rooms.authJoin?aud=did:web:relay.rooms.thunderbird.cafe%23rooms_relay',
  audience: 'did:web:relay.rooms.thunderbird.cafe#rooms_relay',
  join: 'cafe.thunderbird.rooms.join',
  // The house tile (the room's rules), pinned like a table's tiles: rooms-lab's published.json.
  house: Object.freeze({ uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3mymwzw63gp2g', cid: 'bafyreidyssz5pnugrwbjs22g3kbgfgdqpyztae3cyeuxdol5xamt4hm5ue' }),
  // The lab page's own invite links (thunderbird.cafe), taken too while the lab page is still up (RR3).
  labPage: 'https://thunderbird.cafe/webtiles/rooms-lab/',
  // sessionStorage, this tab only (RR2, RR10): the room you're in ({ code, name?, did?, handle?, host? }).
  keepKey: 'raku-room',
});
/** The rooms relay: the live one; on this computer ?roomsRelay=ws://… for the checks (Daisy's ?relay= is its own). */
export function roomsRelayUrl(loc = globalThis.location) {
  if (!isLocal(loc)) return ROOMS.relay;
  const v = new URLSearchParams(loc.search || '').get('roomsRelay');
  return v && /^wss?:\/\/[^\s]+$/.test(v) ? v : ROOMS.relay;
}
/** Does a sign-in's permissions cover rooms (the pass for the rooms relay)? Every form a grant comes in (readGrant). */
export function coversRooms(scope) {
  const g = readGrant(scope);
  return g.rpc === '*' || g.rpc.has(ROOMS.join);
}
/** The room's house tile: the shelf keeps it for the Rooms card (as a table keeps its player tile). */
export const isRoomHouse = (did, rkey) => ROOMS.house.uri === `at://${did}/${COLLECTION}/${rkey}`;

// ---------- Daisy across two computers (stage 5, claude/raku-plan.md section 15) ----------
// The same rules as the Daisy page (the site's src/daisy/config.js), so the two can share a table:
// - the relay: the live one, or on this computer the stand-in (node scripts/relay-standin.mjs in
//   C:\thunderbird-cafe\daisy-tiles), or ?relay=… (this computer only), e.g. ?relay=wss://relay.daisy.thunderbird.cafe/;
// - the timers: the real ones (nudge 1 min, turn 3 min, away 2 min), or ?timers=short on this computer only
//   (both pages must ask for the same set, or the houses won't start the table);
// - this browser keeps your seat and your house's state (with its secret seed) for a day, under Raku's own
//   names (a seat taken in Raku lives in Raku; the Daisy page keeps its own).
export const DAISY_LOCAL_RELAY = 'ws://127.0.0.1:8787/';
export const DAISY_AWAY_MS = Object.freeze({ real: 120000, short: 20000 });
export const DAISY_KEEP = Object.freeze({ tablePrefix: 'raku-daisy-table:', tabPrefix: 'raku-daisy-tab:', keepFor: 24 * 60 * 60 * 1000 });
export function daisyRelayUrl(loc = globalThis.location) {
  if (!isLocal(loc)) return TABLES.daisy.relay;
  const v = new URLSearchParams(loc.search).get('relay');
  return v && /^wss?:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(v) ? v : DAISY_LOCAL_RELAY;
}
export function daisyTimers(loc = globalThis.location) {
  return isLocal(loc) && new URLSearchParams(loc.search).get('timers') === 'short' ? 'short' : 'real';
}
// A table's id, as the Daisy page makes them (the relay accepts 8 to 32 of a-z and 0-9).
export const isTableId = (x) => typeof x === 'string' && /^[a-z0-9]{8,32}$/.test(x);
export const daisyLoungeUrl = (loc = globalThis.location) => daisyRelayUrl(loc).replace(/\/?$/, '/lounge');
// The lounge on the page's side (the relay keeps its own times, relay lounge.js); with ?timers=short on this
// computer "No answer" comes after 4 s.
export const LOUNGE_TIMES = Object.freeze({ noAnswer: 60000, hereEvery: 60000, reconnect: [1000, 2000, 4000, 8000, 15000] });
export const loungeTimes = (loc = globalThis.location) => (daisyTimers(loc) === 'short' ? { ...LOUNGE_TIMES, noAnswer: 4000 } : LOUNGE_TIMES);
export function newTableId() {
  const b = new Uint8Array(10);
  crypto.getRandomValues(b);
  return [...b].map((x) => 'abcdefghijkmnopqrstuvwxyz23456789'[x % 33]).join('');
}

// ---------- signing in and saving (stage 4, claude/raku-stage4-plan.md; one sign-in since Nov 2026) ----------
// Browsing never needs a sign-in. Since claude/raku-write-posts-plan.md (WP3 to WP7, owner Nov 8 2026) a sign-in asks
// once for everything Raku does: one permission set, "Raku" (cafe.thunderbird.authRaku, published from thunderbird.cafe;
// lexicons/ in this repo): saving match results, the Daisy lounge, joining rooms, and posting tiles. (Before, each
// game, the lounge and Rooms asked for their own set the first time; the names are kept below, for the Daisy and
// Seven-Up pages and rooms-lab, and so an older grant still reads correctly.) Several accounts can be signed in on
// this browser, one of them current (Q38).
export const RAKU_SET = 'cafe.thunderbird.authRaku';
export const RAKU_SCOPE = `atproto include:${RAKU_SET}`;
export const SIGNIN = Object.freeze({
  // Changing it signs everyone out (WP5, Nov 2026: it was /oauth.json; the new address made every sign-in ask for "Raku").
  clientId: `${SITE.origin}/client-metadata.json`,
  redirectUri: `${SITE.origin}/`,
  handleResolver: 'https://bsky.social',        // as the Foundry, Seven-Up and Daisy
  windowName: 'raku-signin',
  windowFeatures: 'width=600,height=700,menubar=no,toolbar=no',
  accountsKey: 'raku-accounts',                // localStorage: [{ did, handle }] signed in on this browser
  currentKey: 'raku-account',                  // localStorage: the current account's DID
  alwaysKey: 'raku-always',                    // localStorage: "Always" choices, per account and game (Q37)
  returnKey: 'raku-signin-return',             // sessionStorage: what to pick up after "Sign in in this tab instead" (Q41)
});
// Shown beside sign-in, in the account menu and on the About page (Q43; since WP11, Nov 2026: one sign-in, tile posts;
// since HT15, Nov 2026: hearts; since SG5, Nov 17 2026: your rpg.actor character in games, and only what Raku does:
// claude/raku-sprite-games-plan.md; since Nov 19 2026: game runs, claude/cosmic-junkyard-v2-plan.md; since Dec 2026:
// comments, claude/raku-comments-plan.md; since Dec 20 2026: votes in Article Polls, claude/webquilt-view-patch-plan.md
// round 3; since Dec 2026: block worlds, claude/classicube-round7-notes.md).
// Since Dec 12 2026 (private worlds, claude/blocks-private-worlds-notes.md, stage 1's wording): "(public or private)" and
// private worlds friends share with you, as the "Raku" set's own line says. Since part E1 (Dec 13 2026, E-12): private
// tiles, and private worlds and tiles friends share with you.
export const SIGNIN_PROMISE = 'Signing in lets Raku save your match results, paused matches and game runs, your block worlds (public or private) and your private tiles, open private worlds and tiles friends share with you, show you in rooms and game lounges, bring your rpg.actor character into games, post tiles from your accounts, heart and comment on tile posts, and vote in polls in articles.';
// The line under a sign-in form naming the one permission (post box, hearts, comments, tables; HT15).
export const PERMISSION_LINE = 'saving your match results, paused matches and game runs, your block worlds (public or private) and your private tiles, opening private worlds and tiles friends share with you, showing you in rooms and game lounges, posting tiles from your account, hearting and commenting on tile posts, and voting in polls in articles';
export const recordLink = (uri) => `https://pdsls.dev/${uri}`;

/** Everything Raku asks for at an ordinary sign-in: the one set, "Raku". */
export const fullScope = () => RAKU_SCOPE;
/** Everything Raku may ask for (client-metadata.json's scope, and the loopback sign-in's on this computer): the set, and
 *  since worlds (W10) an upload permission, asked only by "Sign in again to allow saving worlds" (or, since part E1,
 *  placing a tile privately): uploads of any file type since E-10 (Dec 13 2026), in place of the two worlds' types; and
 *  since the Wheel (Dec 15 2026, claude/raku-copy-tile-plan.md) writing a tile record, asked only by "Sign in again to
 *  allow copying tiles" (COPY_SCOPE). deploy.yml checks this word for word: change both in the same push. */
export const declaredScope = () => copyScope();
/** What the "Raku" set holds: the same lists as lexicons/cafe.thunderbird.authRaku.json (test/publish-lexicons.test.mjs
 *  checks they agree). The records Raku writes, and the methods it asks passes for. */
export function rakuSet() {
  const lounges = Object.values(TABLES).filter((t) => t.lounge).map((t) => t.lounge);
  return {
    repo: [...Object.values(TABLES).flatMap((t) => (t.checkpoint ? [t.collection, t.checkpoint.collection] : [t.collection])), ...lounges.map((L) => L.collection), TILE_POSTS.collection, HEARTS.collection,
      COMMENTS.collection, VOTES.collection, ...Object.values(GAME_SAVES).map((g) => g.collection), WORLDS.collection, GATEWAY_SIGNPOSTS],
    rpc: [...lounges.map((L) => L.enter), ROOMS.join],
    // Private worlds (stage 1, PW10 to PW13): the set's three space entries, as the lexicon writes them.
    space: [
      { spaceType: PRIVATE_WORLDS.space, authority: 'self', collection: [WORLDS.collection, GATEWAY_SIGNPOSTS, COLLECTION],
        action: ['read', 'create', 'update', 'delete'], manage: ['create', 'update', 'delete'] },
      { spaceType: PRIVATE_WORLDS.space, authority: '*', action: ['read'] },
      { spaceType: PRIVATE_WORLDS.index, authority: 'self', skey: 'self', collection: [PRIVATE_WORLDS.shared, PRIVATE_WORLDS.ref],
        action: ['read', 'create', 'update', 'delete'], manage: ['create', 'delete'] },
      // Private tiles (part E1, E-11): the same three for tiles, published with E1 so E2 needs no second sign-in.
      { spaceType: PRIVATE_TILES.space, authority: 'self', collection: [COLLECTION],
        action: ['read', 'create', 'update', 'delete'], manage: ['create', 'update', 'delete'] },
      { spaceType: PRIVATE_TILES.space, authority: '*', action: ['read'] },
      { spaceType: PRIVATE_TILES.index, authority: 'self', skey: 'self', collection: [PRIVATE_TILES.ref, PRIVATE_TILES.shared],
        action: ['read', 'create', 'update', 'delete'], manage: ['create', 'delete'] },
    ],
  };
}
// The sets Raku knows by name, and what each holds: an account's server usually hands back the plain permissions, but a
// grant can also still name a set.
function knownSets() {
  const name = (s) => String(s).replace(/^include:/, '').split('?')[0];
  const sets = { [RAKU_SET]: rakuSet(), [name(ROOMS.scope)]: { repo: [], rpc: [ROOMS.join] } };
  for (const t of Object.values(TABLES)) {
    sets[name(t.scope)] = { repo: [t.collection], rpc: [] };
    if (t.lounge) sets[name(t.lounge.scope)] = { repo: [t.lounge.collection], rpc: [t.lounge.enter] };
  }
  return sets;
}
/**
 * What a sign-in's granted permissions (its token's scope) allow: { repo, rpc, space }; repo and rpc each a Set of NSIDs,
 * or '*' for any; space a list of space permissions ({ spaceType, authority, skey, collection, action, manage }).
 * Reads every form a server writes (the probe, Nov 8 2026: Bluesky hands back the grouped form):
 *   repo:<nsid>[?action=…]   repo?collection=<nsid>&collection=<nsid>…   repo:*
 *   rpc:<lxm>?aud=…          rpc?lxm=<lxm>&lxm=<lxm>&aud=…               rpc:*?aud=…
 *   space:<spaceType>?authority=…&skey=…&collection=…&action=…&manage=…    (private worlds, Dec 2026; stage 0 (c))
 *   include:<set>[?aud=…]    (a set Raku knows by name)                  transition:generic (everything)
 * Actions and audiences are left to the account's server, which refuses what the grant doesn't allow. A space permission's
 * defaults are the PDS's own: authority self, any key, the space type's collections, every action but read_self, no managing.
 */
export function readGrant(scope) {
  const grant = { repo: new Set(), rpc: new Set(), space: [] };
  const add = (kind, list) => { if (grant[kind] === '*') return; if (list.includes('*')) grant[kind] = '*'; else list.forEach((v) => v && grant[kind].add(v)); };
  const sets = knownSets();
  for (const tok of String(scope || '').split(/\s+/).filter(Boolean)) {
    if (tok === 'transition:generic') { grant.repo = '*'; grant.rpc = '*'; continue; }
    const m = /^(repo|rpc|include|space)(?::([^?]*))?(?:\?(.*))?$/.exec(tok);
    if (!m) continue;
    const [, kind, pos, query] = m;
    const params = new URLSearchParams(query || '');
    if (kind === 'include') { const s = sets[pos]; if (s) { add('repo', s.repo); add('rpc', s.rpc); (s.space || []).forEach((p) => grant.space.push(spacePermission(p))); } continue; }
    if (kind === 'space') {
      const spaceType = pos !== undefined && pos !== '' ? decodeURIComponent(pos) : params.get('spaceType');
      if (!spaceType) continue;
      grant.space.push(spacePermission({ spaceType, authority: params.get('authority') || undefined, skey: params.get('skey') || undefined,
        collection: params.getAll('collection'), action: params.getAll('action'), manage: params.getAll('manage') }));
      continue;
    }
    const named = pos !== undefined && pos !== '' ? [decodeURIComponent(pos)] : params.getAll(kind === 'repo' ? 'collection' : 'lxm');
    add(kind, named);
  }
  return grant;
}
// A space permission with the PDS's defaults filled in (stage 0 (c)): collection '*' means the space type's own.
function spacePermission({ spaceType, authority, skey, collection, action, manage }) {
  return { spaceType, authority: authority || 'self', skey: skey || '*',
    collection: collection && collection.length ? [...collection] : ['*'],
    action: action && action.length ? [...action] : ['read', 'create', 'update', 'delete'],
    manage: manage && manage.length ? [...manage] : [] };
}
/** Does a grant's space permissions allow this? need: { spaceType, authority: 'self' | '*' (someone else's), skey,
 *  collection, action, manage }; anything left out isn't asked. did: the signed-in account. Bluesky's PDS writes your own
 *  spaces as authority=<your DID>, not self (found in the live check, Dec 12 2026), so the account's own DID counts as
 *  self; any other DID is someone else's one space type, never yours. */
export function spaceAllows(grant, need, did = null) {
  const mine = (a) => a === 'self' || a === '*' || (!!did && a === did);
  return grant.space.some((p) => p.spaceType === need.spaceType
    && (need.authority === '*' ? p.authority === '*' : mine(p.authority))
    && (need.skey === undefined || p.skey === '*' || p.skey === need.skey)
    && (need.collection === undefined || p.collection.includes('*') || p.collection.includes(need.collection))
    && (need.action === undefined || p.action.includes(need.action))
    && (need.manage === undefined || p.manage.includes(need.manage)));
}
const has = (g, kind, nsid) => g[kind] === '*' || g[kind].has(nsid);
/** Does a sign-in's permissions cover saving at this table? */
export function coversTable(scope, table) { return !!table && has(readGrant(scope), 'repo', table.collection); }
/** Does a sign-in's permissions cover noting a saved, unfinished match? A sign-in from before Dec 2026 doesn't. */
export function coversCheckpoint(scope, table) { return !!table?.checkpoint && has(readGrant(scope), 'repo', table.checkpoint.collection); }
/** Does a sign-in's permissions cover a table's lounge? The record and the pass, both. */
export function coversLounge(scope, table) {
  const L = table && table.lounge;
  if (!L) return false;
  const g = readGrant(scope);
  return has(g, 'repo', L.collection) && has(g, 'rpc', L.enter);
}
/** Does a sign-in's permissions cover writing tile posts? */
export function coversPosts(scope) { return has(readGrant(scope), 'repo', TILE_POSTS.collection); }
/** Does a sign-in's permissions cover saving this game's records (CJ2-10)? A sign-in from before the game joined doesn't. */
export function coversGame(scope, game) { return !!game && has(readGrant(scope), 'repo', game.collection); }
/** Does a sign-in's permissions cover hearts (HT14)? A sign-in from before hearts doesn't: "Sign in again to heart". */
export function coversHearts(scope) { return has(readGrant(scope), 'repo', HEARTS.collection); }
/** Does a sign-in's permissions cover comments (CM1)? A sign-in from before comments doesn't: "Sign in again to comment". */
export function coversComments(scope) { return has(readGrant(scope), 'repo', COMMENTS.collection); }
/** Votes in Article Polls (PP5): a sign-in from before votes joined "Raku" asks again before the first vote (as HT14). */
export function coversVotes(scope) { return has(readGrant(scope), 'repo', VOTES.collection); }
/** Does a sign-in's permissions cover writing where a block world's gateways lead (round 9, G5: signposts)? A sign-in from
 *  before the "Raku" set gained them doesn't: "Sign in again to allow linking gateways". */
export function coversSignposts(scope) { return has(readGrant(scope), 'repo', GATEWAY_SIGNPOSTS); }
/** Does a sign-in's permissions cover saving block worlds' records? A sign-in from before worlds doesn't. (Uploading the
 *  world file and its picture is a separate permission, asked only when needed: W10.) */
export function coversWorlds(scope) { return has(readGrant(scope), 'repo', WORLDS.collection); }
/** Does a sign-in's permissions cover saving private worlds (PW7)? Making a world's space, writing the world into it, and
 *  your own list (making it, writing an entry). A sign-in from before the "Raku" set grew (Dec 12 2026) doesn't:
 *  "Sign in again to allow private worlds". */
export function coversPrivateWorlds(scope, did = null) {
  const g = readGrant(scope);
  const P = PRIVATE_WORLDS;
  const ok = (need) => spaceAllows(g, need, did);
  return ok({ spaceType: P.space, manage: 'create' })
    && ok({ spaceType: P.space, collection: WORLDS.collection, action: 'create' })
    && ok({ spaceType: P.space, collection: WORLDS.collection, action: 'update' })
    && ok({ spaceType: P.index, skey: 'self', manage: 'create' })
    && ok({ spaceType: P.index, skey: 'self', collection: P.ref, action: 'create' })
    && ok({ spaceType: P.index, skey: 'self', collection: P.ref, action: 'update' });
}
/** Private worlds, part C (sharing): may this sign-in change a private world's member list (manage=update), read a
 *  friend's private world (a whole-space read on any authority: the delegation token), and keep "Shared with me" entries
 *  in its own list? A sign-in from before Dec 12 2026 doesn't. */
export function coversSharing(scope, did = null) {
  return spaceAllows(readGrant(scope), { spaceType: PRIVATE_WORLDS.space, manage: 'update' }, did);
}
export function coversFriendWorlds(scope) {
  return spaceAllows(readGrant(scope), { spaceType: PRIVATE_WORLDS.space, authority: '*', action: 'read' });
}
export function coversSharedList(scope, did = null) {
  const g = readGrant(scope);
  const P = PRIVATE_WORLDS;
  const ok = (need) => spaceAllows(g, need, did);
  return ok({ spaceType: P.index, skey: 'self', manage: 'create' })
    && ok({ spaceType: P.index, skey: 'self', collection: P.shared, action: 'create' })
    && ok({ spaceType: P.index, skey: 'self', collection: P.shared, action: 'update' });
}
/** Part E1: may this sign-in read a friend's private space of this type (a private world's or a private tile's)? */
export function coversFriendSpace(scope, spaceType) {
  return spaceAllows(readGrant(scope), { spaceType, authority: '*', action: 'read' });
}
/** Part E1 (PW13): may this sign-in place a tile (ing.dasl.masl) in one of its own private worlds' spaces? (Uploading the
 *  tile's files is the separate any-type upload permission, E-10.) */
export function coversTilePlacing(scope, did = null) {
  const g = readGrant(scope);
  return spaceAllows(g, { spaceType: PRIVATE_WORLDS.space, collection: COLLECTION, action: 'create' }, did)
    && spaceAllows(g, { spaceType: PRIVATE_WORLDS.space, collection: COLLECTION, action: 'read' }, did);
}
/** Part E1, for E2: may this sign-in make private tiles (a tile's own space, writing the tile, your list of them)? */
export function coversPrivateTiles(scope, did = null) {
  const g = readGrant(scope);
  const T = PRIVATE_TILES;
  const ok = (need) => spaceAllows(g, need, did);
  return ok({ spaceType: T.space, manage: 'create' })
    && ok({ spaceType: T.space, collection: COLLECTION, action: 'create' })
    && ok({ spaceType: T.space, collection: COLLECTION, action: 'update' })
    && ok({ spaceType: T.index, skey: 'self', manage: 'create' })
    && ok({ spaceType: T.index, skey: 'self', collection: T.ref, action: 'create' })
    && ok({ spaceType: T.index, skey: 'self', collection: T.ref, action: 'update' });
}
/** Part E2 (E2-10): may this sign-in change who can open its private tiles (manage=update on its own tile spaces)? */
export function coversTileSharing(scope, did = null) {
  return spaceAllows(readGrant(scope), { spaceType: PRIVATE_TILES.space, manage: 'update' }, did);
}
// Copying your own tiles to another of your accounts (claude/raku-copy-tile-plan.md, Dec 15 2026; the Wheel). The tile's
// record is another app's type, so it can't go in the "Raku" set (a set carries only its own namespace): it's asked beside
// the set, create only (Raku never changes or deletes a tile), by the copy sheet's "Sign in again to allow copying tiles"
// on the account copied to. The files go up with the any-type upload permission (UPLOADS_ANY). Declared since the Wheel's
// stage (declaredScope(), deploy.yml's line).
export const TILE_COPY_SCOPE = `repo:${COLLECTION}?action=create`;
/** What "Sign in again to allow copying tiles" asks: everything "Sign in again to allow saving worlds" asks, and the tile
 *  record. (A function of WORLD_SCOPE, defined further down: read when called.) */
export const copyScope = () => `${WORLD_SCOPE} ${TILE_COPY_SCOPE}`;
/** May this sign-in write a tile record (ing.dasl.masl) to its own public repo? (Its files: the upload permission.) */
export function coversTileCopy(scope) { return has(readGrant(scope), 'repo', COLLECTION); }
/** Does a sign-in's permissions cover everything in "Raku"? (A sign-in from before WP5 doesn't, nor a refused one.) */
export function coversRaku(scope) {
  const g = readGrant(scope);
  const s = rakuSet();
  return s.repo.every((c) => has(g, 'repo', c)) && s.rpc.every((l) => has(g, 'rpc', l));
}

/** The sign-in description file, published at SIGNIN.clientId (made by vite.config.js on build). */
export function oauthMetadata() {
  return {
    client_id: SIGNIN.clientId,
    client_name: SITE.lab ? `${SITE.name} (lab)` : SITE.name,
    client_uri: `${SITE.origin}/`,
    redirect_uris: [SIGNIN.redirectUri],
    scope: declaredScope(),
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    application_type: 'web',
    dpop_bound_access_tokens: true,
  };
}

export const TABS = Object.freeze({ max: 10 });
export const TIMES = Object.freeze({ still: 4000, retry: 8000 });

// The first screen's picks: tiles the owner chooses (claude/raku-plan.md decision 6; chosen Oct 19,
// replaced by these six Oct 21, in this order; Dec 4: the owner's own glass lantern in place of jackvalinsky.com's,
// which its author deleted). Kept by DID, so a pick survives a handle change; the
// handles are only notes. They aren't pinned: a card follows its author's changes.
export const PICKS = Object.freeze([
  'at://did:plc:vryspragp5yyohzghxpgqm7i/ing.dasl.masl/3mx27cvoqvz2g',   // gabriellanonino.com: a sprite
  'at://did:plc:joer5rzmwgec3dkr4srfmq45/ing.dasl.masl/3mwz4el5wug24',   // thunderbirdwine.bsky.social: a glass lantern (Dec 4: Jack's was deleted)
  'at://did:plc:jatbf7xbmjzy4uol34yyeh6t/ing.dasl.masl/3mxrdcu5qrk2d',   // justinerickson.me: Moab Red Hot
  'at://did:plc:33k6yq7knpf5ecf532kdi5xy/ing.dasl.masl/3mxrcgrmw452v',   // center.for.cybernetic.beauty: Four On The Floor
  'at://did:plc:mhu5ya2asqislku2audcqmtm/ing.dasl.masl/3mxjvqfkjo22o',   // lowpoly.gg: 3D CSS Saturn
  'at://did:plc:rqbqpaaluty5v47jwciowpik/ing.dasl.masl/3mx6h2wjtgq2h',   // pyxorium.com: Roller Coaster
]);

// ---------- Raku's own link card (stage 6, Q93) ----------
// When someone shares Raku's address (Bluesky, other atproto apps, chat apps), the card is built from these
// tags in the page's head. Written into index.html by vite.config.js from here, so the address stays named in
// one place. The pictures are public/card.png (1200 × 630) and public/banner.png (1280 × 720, a tile-style
// banner for places that list apps beside tiles; not used by the tags).
export const CARD = Object.freeze({
  title: SITE.lab ? `${SITE.name} (lab)` : SITE.name,
  description: 'A browser for atproto web tiles: tabs, a shelf, tables and tile news.',
  image: 'card.png', width: 1200, height: 630,
  alt: 'Raku: a turquoise raku pot beside a browser window holding tile cards in glaze colours.',
});
const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export function cardTags() {
  const img = `${SITE.origin}/${CARD.image}`;
  return [
    ['name', 'description', CARD.description],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', SITE.name],
    ['property', 'og:title', CARD.title],
    ['property', 'og:description', CARD.description],
    ['property', 'og:url', `${SITE.origin}/`],
    ['property', 'og:image', img],
    ['property', 'og:image:width', String(CARD.width)],
    ['property', 'og:image:height', String(CARD.height)],
    ['property', 'og:image:alt', CARD.alt],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', CARD.title],
    ['name', 'twitter:description', CARD.description],
    ['name', 'twitter:image', img],
  ].map(([k, n, v]) => `<meta ${k}="${n}" content="${attr(v)}">`).join('\n  ');
}

// ---------- Discover (stage 6, claude/raku-stage6-plan.md) ----------
// The Discover page (raku:discover): sources in a left column, the chosen one in the centre, previews of the
// others on the right (Q85, Q86): Tile news (the "Web Tiles" feed, published from thunderbird.cafe through
// Graze, Q84; step 6b), Following and search (step 6a).
// The "Web Tiles" feed (step 6b, Oct 21): published from thunderbird.cafe, made with Graze (did:web:api.graze.social).
export const FEED = 'at://did:plc:6vxjigxrqizmbo56gojxico3/app.bsky.feed.generator/Web-Tiles';
// Hand-picked posts for Tile news (Oct 24): older posts Graze won't take any more (its manual add stops at about
// four weeks). Raku reads them with the feed and mixes them in by date (P1 A), so most sit after the feed's own
// posts, reached by scrolling (the next batch loads near the bottom). Only the real feed gets them (not a ?feed=
// stand-in). Addresses by DID, so a handle change doesn't break them; a deleted post simply drops out. Oldest
// first; the running list with notes is claude/raku-tile-news-pins-plan.md. To add one: its at:// address (bsky.app's /profile/<handle>/post/<key> with
// the handle swapped for the account's DID).
export const NEWS_PINS = Object.freeze([
  'at://did:plc:izttpdp3l6vss5crelt5kcux/app.bsky.feed.post/3juhmexrpxd2m',   // Robin, 2023-04-28: very early Web Tiles working
  'at://did:plc:izttpdp3l6vss5crelt5kcux/app.bsky.feed.post/3kdcsolocpe2b',   // Robin, 2023-11-03: the Web Tiles essay
  'at://did:plc:izttpdp3l6vss5crelt5kcux/app.bsky.feed.post/3l4eegzitgq2j',   // Robin, 2024-09-17: first tile in his atproto app
  'at://did:plc:izttpdp3l6vss5crelt5kcux/app.bsky.feed.post/3mdldo4iey225',   // Robin, 2026-01-29: next-gen web in an old browser
  'at://did:plc:izttpdp3l6vss5crelt5kcux/app.bsky.feed.post/3mej27i74zk2t',   // Robin, 2026-02-10: webtil.es launch
  'at://did:plc:izttpdp3l6vss5crelt5kcux/app.bsky.feed.post/3mexs4hbh6s2z',   // Robin, 2026-02-16: DASLing Group meeting
  'at://did:plc:izttpdp3l6vss5crelt5kcux/app.bsky.feed.post/3mf54rcwomc22',   // Robin, 2026-02-18: tiles and lexicon embeds
  'at://did:plc:2cxgdrgtsmrbqnjkwyplmp43/app.bsky.feed.post/3mf56pkszzc2d',   // bmann.ca, 2026-02-18: on Robin's wishes idea
  'at://did:plc:izttpdp3l6vss5crelt5kcux/app.bsky.feed.post/3mgcvswucbk2o',   // Robin, 2026-03-05: atile writes .tile files
  'at://did:plc:2cxgdrgtsmrbqnjkwyplmp43/app.bsky.feed.post/3mh4pmxkwu22e',   // bmann.ca, 2026-03-15: tiles, lexicon embeds, schema.org
  'at://did:plc:f25qr3njhaoeolu46vylylju/app.bsky.feed.post/3mi36vbkgms2c',   // webbeef, 2026-03-27: native tiles in Beaver with at:// URLs
  'at://did:plc:izttpdp3l6vss5crelt5kcux/app.bsky.feed.post/3mia346rdic2b',   // Robin, 2026-03-29: AtmosphereConf session
  'at://did:plc:f25qr3njhaoeolu46vylylju/app.bsky.feed.post/3midfko3gp22w',   // webbeef, 2026-03-31: Teach the Web new Tricks #3: Web Tiles (a video)
  'at://did:plc:izttpdp3l6vss5crelt5kcux/app.bsky.feed.post/3mjf6xuzgtk2t',   // Robin, 2026-04-13: the talk's recording
  'at://did:plc:dy6ekftqerqu5bcz76kgy6ux/app.bsky.feed.post/3mjpqxf4o2s2k',   // hyl.st, 2026-04-17: native embeds, webtiles among them
  'at://did:plc:f25qr3njhaoeolu46vylylju/app.bsky.feed.post/3mjumkr73ek2o',   // webbeef, 2026-04-19: WebTasks and wishes
  'at://did:plc:7ho7ntz7g2yglmpw5vsto7ht/app.bsky.feed.post/3mmznydfans2y',   // dysbulic, 2026-05-29: learning about WebTiles
  'at://did:plc:3x5npw4cb2twifyqcox7jmqj/app.bsky.feed.post/3mn4eubkwic2j',   // ekana.org, 2026-05-31: a website as a bento box of webtiles
  'at://did:plc:ephkzpinhaqcabtkugtbzrwu/app.bsky.feed.post/3mo4is2taw22d',   // byjp.me, 2026-06-12: tiles as views for AT collections
  'at://did:plc:lrphxvv25aibthe7xoc2eeyy/app.bsky.feed.post/3mpoocrgvps24',   // kandake.africa, 2026-07-02: a page built from DASL tiles (a video)
  'at://did:plc:lrphxvv25aibthe7xoc2eeyy/app.bsky.feed.post/3mpwiehjgoc2y',   // kandake.africa, 2026-07-05: the page's tiles now use DASL
  'at://did:plc:2cxgdrgtsmrbqnjkwyplmp43/app.bsky.feed.post/3mqpcsiqzxc2f',   // bmann.ca, 2026-07-15: twinkl.social demo, widgets for building tiles
  'at://did:plc:izttpdp3l6vss5crelt5kcux/app.bsky.feed.post/3mqtyyypye22e',   // Robin, 2026-07-17: two new things, a tile protocol registry
  'at://did:plc:lrphxvv25aibthe7xoc2eeyy/app.bsky.feed.post/3mvb4lmwshk27',   // kandake.africa, 2026-09-11: more usage of dasl.ing (a quote)
  'at://did:plc:6vxjigxrqizmbo56gojxico3/app.bsky.feed.post/3mw7avbjkd22n',   // thunderbird.cafe, 2026-09-23: rotatable 3D object tile
  'at://did:plc:ro563p5faldqu44apudq44k4/app.bsky.feed.post/3mw7cja67ie2z',   // colorado.atprotocol.space, 2026-09-23: the Atproto Colorado cube
  'at://did:plc:piwl4w3haqco46y37flufjcv/app.bsky.feed.post/3mwb3aghqfz2c',   // supramundane.agency, 2026-09-24: the WebTiles Showcase talk
]);
// Public reads of posts and feeds (no sign-in): one server, named here, so it can change (another AppView,
// Q90 notes) without touching the code that draws posts.
export const APPVIEW = BLUESKY_API;
// Moderation services whose labels Raku follows on posts (Bluesky's first; Blacksky's or Northsky's could be added).
export const MODERATION_SERVICES = Object.freeze([BLUESKY_MODERATION]);
// Search (Q95, Q96): appmosphe.re's search (Robin's CORS header, live since Oct 20), only when someone
// searches (Enter in the address box, or the search box on Discover); nothing is sent while typing.
export const SEARCH = Object.freeze({ name: 'appmosphe.re', url: 'https://appmosphe.re/api/search', max: 24, maxBytes: 1024 * 1024 });
// Following (Q91): the newest few tiles of each account kept on your shelf, a few accounts at a time.
export const FOLLOWING = Object.freeze({ perAccount: 10, max: 60, keepMs: 5 * 60 * 1000 });
// Tile posts (claude/tile-posts-plan.md, TP11): posts that share a tile (cafe.thunderbird.tile.post records, the
// lexicon in pyxorium/tile-posts). Bluesky's relay says which accounts have them (100 a request, up to maxAccounts);
// the owner's accounts (`always`: thunderbird.cafe, pyxorium.com) and the shelf's are always read too, so the
// source still works when the relay doesn't answer. The newest few posts of each account, a few accounts at a time.
export const TILE_POSTS = Object.freeze({
  collection: 'cafe.thunderbird.tile.post',
  relay: 'https://relay1.us-east.bsky.network', relayPage: 100, relayMs: 8000,
  always: Object.freeze(['did:plc:6vxjigxrqizmbo56gojxico3', 'did:plc:rqbqpaaluty5v47jwciowpik']),
  maxAccounts: 500, perAccount: 10, max: 100, atOnce: 4, accountMs: 10000, keepMs: 5 * 60 * 1000,
  repo: 'https://github.com/pyxorium/tile-posts',
});
// Webquilt posts (claude/raku-webquilt-reader-plan.md, WQ1 to WQ11): standard.site documents, notes and replies whose
// content is ing.webquilt.content (webquilt.ing's lexicon, Chuck Dries's webquilting.net), drawn by Raku its own way as
// text and pictures, never their stored html or css. author: webquilt.ing's account, whose Image and Embed patch tiles
// Raku draws (WQ5, WQ7; recognised by author, name and settings, since each has more than one version). sitesHost: the
// web addresses Raku reads (WQ3), https://sites.webquilting.net/@<handle>/<slug>, matched by the document's path with
// at most listPages pages of listRecords. photoBytes: a photo larger than this, or any with the browser's data saver on,
// waits for "Show photo" (WQ5, LIMITS.cardImageBytes); photoMaxBytes: the most "Show photo" fetches. maxBlocks,
// maxDepth, maxText: how much of a post Raku draws (blocks in all, slots inside slots, characters of one block's text).
// playHosts (WQ12, Dec 18): the only sites whose pages an Embed block may play in Raku, after "Play here", walled off
// (embedSandbox, embedAllow); the page policy's frame-src names them and nothing else. Every other Embed stays a card.
// Tile embeds by address (webquilt's roadmap) will play through Raku's own loader instead, with no list.
export const WEBQUILT = Object.freeze({
  content: 'ing.webquilt.content',
  document: 'site.standard.document', note: 'ing.webquilt.note', reply: 'ing.webquilt.reply',
  publication: 'site.standard.publication',
  author: 'did:plc:emc3juzrwh6xg2jqaezyostj',
  sitesHost: 'sites.webquilting.net', listPages: 10, pageSize: 100,
  photoBytes: LIMITS.cardImageBytes, photoMaxBytes: 25 * 1024 * 1024,
  maxBlocks: 2000, maxDepth: 8, maxText: 20000,
  playHosts: Object.freeze(['thunderbird.cafe']),
  embedSandbox: 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox',
  embedAllow: "camera 'none'; microphone 'none'; geolocation 'none'; fullscreen 'none'; display-capture 'none'; payment 'none'; usb 'none'; serial 'none'; bluetooth 'none'",
  embedHeight: Object.freeze({ min: 160, max: 1200, fallback: 420 }),
  // Patches with a view mode (claude/webquilt-view-patch-plan.md, VP4, VP5): the manifest word that says so, and the
  // pictures handed over in media: at most viewPictures of them, found up to viewDepth deep in the block's settings,
  // each up to photoBytes, viewBytes in all (each fetched from the post author's server and checked against its CID).
  viewSurface: 'view', viewPictures: 40, viewDepth: 8, viewBytes: 30 * 1024 * 1024,
  // Seamless (claude/webquilt-view-patch-plan.md, round 2, SV1 to SV7): a view patch whose tier is seamTier sits in the
  // article with no card, in a see-through frame, started when it scrolls into view (while "Start tiles in articles" is
  // on, ARTICLE_TILES), stopped once seamAwayMs fully out of view (its height kept), seamMax at once on a page (the
  // others show the card until one stops). Its height is the one it reports (the size message), within embedHeight;
  // none within seamWaitMs: the manifest's sizing.height, else embedHeight.fallback. theme: Raku's colours handed over in
  // init, under webquilting's theme names (each read from the name in Raku's own palette, as the current look has it).
  seamTier: 'static', seamMax: 4, seamWaitMs: 4000, seamAwayMs: 3000,
  theme: Object.freeze({
    '--wq-color-bg': '--stage', '--wq-color-text': '--text', '--wq-color-accent': '--glaze-btn', '--wq-color-accent-fg': '--glaze-ink',
    '--wq-color-muted': '--muted', '--wq-color-border': '--line', '--wq-color-surface': '--card',
  }),
});
// Any standard.site post (claude/raku-webquilt-reader-plan.md, "Next: reading any standard.site post", Dec 21 2026):
// Leaflet posts read from their blocks, plain-text posts (Sequoia, pckt, Offprint, GreenGale) from textContent, a tile
// played wherever a post names one on a line of its own (standard.js). Web links pasted into the address box: Leaflet,
// pckt, Offprint and GreenGale sites, WhiteWind and Standard Reader links, the owner's blog, and any site pub search has
// told Raku about (knownSites seeded here; learned ones kept in this browser under knownKey, at most knownMax).
export const STANDARD = Object.freeze({
  leafletContent: 'pub.leaflet.content',
  maxBlocks: 2000, maxDepth: 8, maxText: 20000, maxPlain: 300000,
  readerHost: 'standard-reader.app', whitewindHost: 'whtwnd.com', whitewindCollection: 'com.whtwnd.blog.entry',
  blogs: Object.freeze([Object.freeze({ host: 'thunderbird.cafe', prefix: '/blog/', did: 'did:plc:6vxjigxrqizmbo56gojxico3' })]),
  knownSites: Object.freeze({ 'thunderbird.cafe': 'did:plc:6vxjigxrqizmbo56gojxico3', 'home.pyxorium.com': 'did:plc:rqbqpaaluty5v47jwciowpik' }),
  knownKey: 'raku-known-sites', knownMax: 500,
  bskyAtOnce: 25,
});
// pub search (Nate's search engine for standard.site writing; open source, public API, no sign-in; its CORS lets a page
// ask it, checked from Raku's live page Dec 21 2026): the Posts side of search. Only the words (and the filters chosen)
// are sent. Hybrid mode (words and meaning); a tag filter uses keyword mode (the only one that reads tags).
export const PUB_SEARCH = Object.freeze({
  name: 'pub search', site: 'https://pub-search.waow.tech', url: 'https://api.pub-search.waow.tech/search',
  mode: 'hybrid', limit: 20, timeoutMs: 12000, maxBytes: 2 * 1024 * 1024,
  platforms: Object.freeze(['leaflet', 'pckt', 'offprint', 'greengale', 'whitewind', 'other']),
  platformNames: Object.freeze({ leaflet: 'Leaflet', pckt: 'pckt', offprint: 'Offprint', greengale: 'GreenGale', whitewind: 'WhiteWind', other: 'Other' }),
  tiledTag: 'webtiles',
  sideKey: 'raku-search-side',
  // Search, round 2 (Dec 21 2026): dates (pub search's since, keyword mode only), days back for each.
  ranges: Object.freeze({ week: 7, month: 31, year: 366 }),
  rangeNames: Object.freeze({ '': 'Any time', week: 'Past week', month: 'Past month', year: 'Past year' }),
  // The search help card (claude/search-help-card-build-prompt.md, Dec 26 2026): what the "?" beside the search box shows.
  // Each row: what to type (code) or the control to press (name), then the words. pub search's syntax as its code reads it
  // (backend/src/server/search.zig, Dec 23 2026); add a row, and shorten notYet, when pub search gains something.
  help: Object.freeze({
    title: 'Searching standard.site posts',
    rows: Object.freeze([
      { code: 'tiles games', text: 'Either word. The last word is prefix-searched (truncated) if it\u2019s three letters or more. Quote a word to match it exactly.' },
      { code: '"web tiles"', text: 'Exact phrase: those words side by side, in that order.' },
      { code: '"tiles" "leaflet"', text: 'Both words. Quoted words are required, so quotes are how to say AND.' },
      { code: '@handle tiles', text: 'Only that person\u2019s posts.' },
      { name: 'The date row', text: 'Past week, month or year narrows by date.' },
      { name: 'Tagged webtiles', text: 'Posts tagged webtiles (a hint, not proof a tile is inside).' },
    ].map(Object.freeze)),
    notYet: 'Not yet: AND, NOT, title-only or sorting by date. Quotes, dates and tags search by the words themselves, not their meaning. Tile search: plain words only.',
  }),
});
// "Start tiles in articles" (claude/webquilt-view-patch-plan.md, SV7): tiles in articles (posts made of tiles, such as
// webquilt posts) that only draw themselves start by themselves, without a card. On unless turned off, remembered in
// this browser under key; a switch of its own in the account menu, under Autoplay (which is for tile posts only).
export const ARTICLE_TILES = Object.freeze({ key: 'raku-article-tiles' });
// Hearts on tile posts (claude/raku-hearts-plan.md, HT1 to HT15): cafe.thunderbird.tile.like records (the lexicon in
// pyxorium/tile-posts) in each hearting account's own repo. Counted Raku's own way (HT1): the relay says which accounts
// hold hearts, each one's hearts are read from its own server (pageSize at a time, at most pages pages), a few accounts
// at a time, kept keepMs (as Tile posts). noteMs: how long "Couldn't save your heart" shows (HT10). left: the share of
// the post card's row the comment, spare and heart slots take (HT15: 65%, the heart a little left of the middle).
export const HEARTS = Object.freeze({
  collection: 'cafe.thunderbird.tile.like',
  relay: TILE_POSTS.relay, relayPage: 100, relayMs: 8000,
  maxAccounts: 500, pageSize: 100, pages: 10, atOnce: 4, accountMs: 10000, keepMs: 5 * 60 * 1000,
  noteMs: 3500, left: '65%',
});
// Comments on tile posts (claude/raku-comments-plan.md, CM1 to CM9): cafe.thunderbird.tile.comment records (the lexicon
// in pyxorium/tile-posts) in each commenter's own repo. Read as hearts are (the relay, then each account's own server,
// pageSize at a time, at most pages pages, atOnce accounts at a time, kept keepMs). shown: how many a post's page shows
// before "Show more comments" (CM4); textMax: graphemes (CM3, the lexicon's maxGraphemes); noteMs: how long a short note
// shows; flashMs: the box's glow when the speech bubble brings you to it (CM6).
export const COMMENTS = Object.freeze({
  collection: 'cafe.thunderbird.tile.comment',
  relay: TILE_POSTS.relay, relayPage: 100, relayMs: 8000,
  maxAccounts: 500, pageSize: 100, pages: 10, atOnce: 4, accountMs: 10000, keepMs: 5 * 60 * 1000,
  shown: 20, textMax: 300, textBytes: 3000, noteMs: 3500, flashMs: 1400,
});
// Votes in Article Polls (claude/webquilt-view-patch-plan.md, round 3, PP1 to PP12): cafe.thunderbird.tile.vote records
// (the lexicon in pyxorium/tile-posts) in each voter's own repo, one per account per poll (the record key made from the
// article, the poll's place among Article Polls and the poll's fingerprint). Only the Article Poll patch as published by
// thunderbird.cafe (author, its manifest's name) may ask Raku to save a vote (PP8, PP11). Counted as hearts are (the
// relay, then each voter's own server; hidden accounts left out; each account once, its newest vote; only votes whose
// fingerprint matches the poll as it stands). maxChoices: the lexicon's (choice 0 to 5); maxPolls: the lexicon's poll.
export const VOTES = Object.freeze({
  collection: 'cafe.thunderbird.tile.vote',
  author: 'did:plc:6vxjigxrqizmbo56gojxico3', name: 'Article Poll',
  minChoices: 2, maxChoices: 6, maxPolls: 100, questionMax: 1400, explanationMax: 2800, choiceMax: 600,
  relay: TILE_POSTS.relay, relayPage: 100, relayMs: 8000,
  maxAccounts: 500, pageSize: 100, pages: 10, atOnce: 4, accountMs: 10000, keepMs: 5 * 60 * 1000,
});
// Worlds as records (claude/classicube-round7-notes.md, W1 to W10, Dec 2026): block worlds saved from Thunderbird Blocks
// (and any tile speaking its blocks messages) to the player's own account, as cafe.thunderbird.blocks.world records
// (the lexicon published from thunderbird.cafe; its source in C:\thunderbird-cafe\thunderbird-blocks\lexicons\).
// Limits (W4, measured Dec 7): world files up to 5 MB; worlds up to 33,554,432 blocks (512 x 128 x 512, about 46 MB in the
// game); a poster up to 1 MB (the lexicon's). uploads: the two file types a world record carries (W10: asked for only when
// someone first saves a world, beside the "Raku" set, since a permission set can't hold upload permissions).
// licenceKey: localStorage, the licence each account chose last (W3). openGapMs: at most one world sheet opened this
// often by a tile (a tile can't pop sheets up over and over).
export const WORLDS = Object.freeze({
  collection: 'cafe.thunderbird.blocks.world',
  maxBytes: 5000000, maxBlocks: 33554432, posterMaxBytes: 1000000, titleMax: 100,
  uploads: ['application/gzip', 'image/jpeg'],
  licenceKey: 'raku-world-licence',
  openGapMs: 2000,
  // Opening a world (step 4): the tile its record names runs it, at its current version (owner, Dec 7: option A, since a
  // republished tile replaces its record); a record naming no tile opens in Thunderbird Blocks. A world's file is fetched
  // before the tile starts (the tile waits for its welcome only 0.6 s). "My worlds" lists 50 at a time.
  tile: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n3zem5m6qktq',
  fetchMs: 30000, pageSize: 50,
});
// Dango Blocks (claude/dango-blocks-plan.md, stage 4; companion.js): the block tile that is handed the signed-in account's own
// Atmochi pet. Known by a file only it ships and by who published it (accounts: thunderbird.cafe, and
// colorado.atprotocol.space for test copies). carries: the tiles whose worlds it plays too when a gateway leads there
// from a Dango world, so the pet comes along (Thunderbird Blocks, Mandala Blocks). blocks: the numbers only Dango Blocks
// has pictures for. waitMs: how long the pet and the saved home may keep the tile from starting.
export const PET_TILE = Object.freeze({
  accounts: Object.freeze(['did:plc:6vxjigxrqizmbo56gojxico3', 'did:plc:ro563p5faldqu44apudq44k4']),
  file: '/dango-gen.js',
  carries: Object.freeze(['at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n3zem5m6qktq', 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n47l4ie3ksmy']),
  blocks: Object.freeze({ from: 100, to: 255 }),
  room: Object.freeze({ collection: 'dev.arigonzalez.atmochi.room', rkey: 'self' }),
  slotsMax: 64, homePages: 20, waitMs: 15000, offKey: 'raku-pet-off',
  // the picture of a pet's room (room-picture.js): the files of the tile Atmochi publishes, the picture among them; waitMs: how
  // long it may keep the tile from starting once everything else is ready (the game's own limits: 4 MB, 4096 a side)
  picture: Object.freeze({ files: Object.freeze(['/', '/tile.js', '/tile.css', '/style.css', '/icon.png', '/banner.png']), path: '/banner.png',
    // where the room is in Atmochi's card (the room on the left, the pet's name on the right; measured on two, Dec 27 2026), inside
    // its white edge: 4 by 3, as the frame. A card of another size is hung whole.
    card: Object.freeze({ width: 1200, height: 630 }), room: Object.freeze({ x: 70, y: 105, width: 560, height: 420 }),
    pages: 10, maxBytes: 1024 * 1024, maxSide: 4096, fetchMs: 10000, waitMs: 4000 }),
});
// Where a block world's gateway leads (round 9, G4, G5): an ordinary signpost (the ways lexicon, from maze-tiles), written in
// the world author's own account from My worlds' "Leads to…"; in the "Raku" set since round 9.
export const GATEWAY_SIGNPOSTS = 'cafe.thunderbird.way.signpost';
// Private worlds through Spaces (claude/blocks-private-worlds-notes.md, PW1 to PW13; lexicons published Dec 12 2026 from
// thunderbird.cafe, blocks-tiles lexicons/). One memberspace per world (space), your own list in a personalspace (index,
// key self) holding an entry per world you built (ref, keyed by the world's space key) and per world shared with you
// (shared). The policies are chosen here, never in the lexicons: no publicRead, never allowedApps (stage 0 (b)).
export const PRIVATE_WORLDS = Object.freeze({
  space: 'cafe.thunderbird.blocks.privateWorld',
  index: 'cafe.thunderbird.blocks.worldIndex',
  indexKey: 'self',
  ref: 'cafe.thunderbird.blocks.worldRef',
  shared: 'cafe.thunderbird.blocks.sharedWorldRef',
  worldPolicy: Object.freeze({ $type: 'com.atproto.memberspace.policy' }),
  indexPolicy: Object.freeze({ $type: 'com.atproto.personalspace.policy' }),
  // PW7's one line under "Only me and people I add"
  notSecret: 'Private, not secret: your account’s host can still read it.',
});
// Private tiles (part E1, claude/blocks-private-worlds-stage2e-notes.md, E-1 to E-13; PW8, PW13): any tile (ing.dasl.masl)
// kept in a space opens in Raku for its builder and the people they added. Their own space types (E-11, lexicons in
// pyxorium/tile-posts, published from thunderbird.cafe): one memberspace per tile (space), your list in a personalspace
// (index, key self) of your own (ref, keyed by the tile's space key) and shared ones (shared). spaces: the space types a
// private tile may be opened from (a private world's space holds a tile too, PW13; other apps' types come later, one by
// one, stage 0 (c)). testTile: the tile the lab copies into a private world (E-8: Two Tiles Talking's lower tile on
// thunderbird.cafe, pinned at its record's CID, Dec 5 2026). lab: the flag that offers it (E-9), remembered in key.
export const PRIVATE_TILES = Object.freeze({
  space: 'cafe.thunderbird.tile.privateTile',
  index: 'cafe.thunderbird.tile.privateIndex',
  indexKey: 'self',
  ref: 'cafe.thunderbird.tile.privateRef',
  shared: 'cafe.thunderbird.tile.sharedRef',
  tilePolicy: Object.freeze({ $type: 'com.atproto.memberspace.policy' }),
  indexPolicy: Object.freeze({ $type: 'com.atproto.personalspace.policy' }),
  spaces: Object.freeze(['cafe.thunderbird.blocks.privateWorld', 'cafe.thunderbird.tile.privateTile']),
  testTile: Object.freeze({ uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n3xqcog3sc2a',
    cid: 'bafyreie53mdiemdgacmbkpcwzya7norqrezkivmedaa5lfynh4my6curgy', name: 'Lower tile (Two Tiles Talking)', maxBytes: 25 * 1024 * 1024 }),
  lab: Object.freeze({ flag: 'lab-private-tiles', key: 'raku.lab.private-tiles' }),
  iconBytes: 512 * 1024,
});
// Portals between block worlds (round 9): the screen between worlds goes once the world has opened (the tile's
// gateways message), or after loadMs at the latest.
export const WORLD_TRIP = Object.freeze({ loadMs: 20000, saveMs: 20000 });   // saveMs: Save and go's wait for the game's save
// The screen between places on a trip into a block world (claude/blocks-pack-animations-plan.md, stage 6; src/world-screen.js):
// the pane's specks in patches cellPx square, each speckPx (the pane in front frontScale times both); the frames' step
// (stepS, 0.25 s) for staggering patches; fallbackSize when the screen has no size yet. The pass (TR4: 1.13 s, the front
// to 1.93 times, the field from 0.75 times) and the poster's 20% are in src/style.css; the poster fades away over
// posterOutMs just before the screen goes (TR10).
// Gateways read ahead (the owner's local walk, Dec 16): once a world's gateways are known, the first aheadMax signposts
// (and where they lead) are read aheadAtOnce at a time; a read is used while younger than aheadMs, then read again.
export const WORLD_SCREEN = Object.freeze({ cellPx: 180, speckPx: 3, frontScale: 1.8, stepS: 0.25, fallbackSize: Object.freeze([1280, 800]), posterOutMs: 350,
  aheadMax: 16, aheadAtOnce: 3, aheadMs: 60000 });
// "Sign in again to allow saving worlds" (W10): the "Raku" set and the upload permission together. Since part E1 (E-10,
// Dec 13 2026) uploads of any file type (a tile's files: HTML, scripts, pictures, sounds…), in place of the worlds' two
// types (WORLDS.uploads, which an older sign-in's grant still covers for worlds). An upload permission can't go in a set.
export const UPLOADS_ANY = 'blob:*/*';
export const WORLD_SCOPE = `${RAKU_SCOPE} ${UPLOADS_ANY}`;
// "Play here" (claude/raku-play-here-plan.md): a tile post's tile running in its post. awayMs: how long fully out of view
// before it stops (PH2); hintMs: how long "Keys go to the tile" shows after Play (PH8). Round C
// (claude/raku-expand-plan.md): expanding opens the tile to Raku's window in expandMs, expandEase (EX4: window, 400 ms,
// linear, chosen with the real maze; a plain fade with reduced motion, EX8); noteMs: how long a note ("The way is blocked.") shows in the
// expanded view.
export const PLAY_HERE = Object.freeze({ awayMs: 3000, hintMs: 2500, expand: 'window', expandMs: 400, expandEase: 'linear', noteMs: 5000 });
// Autoplay (claude/raku-expand-plan.md, "After C", AU1 to AU6): off by default, remembered in this browser under key;
// a tile post's tile starts by itself once share (about two-thirds) of it is on screen and has stayed so settleMs (AU2);
// it stops as Play here does (awayMs above). Over LIMITS.askBytes it never starts by itself (AU4).
export const AUTOPLAY = Object.freeze({ key: 'raku-autoplay', share: 0.66, settleMs: 1000 });
// The look (claude/raku-light-mode-plan.md, LM1, LM2, LM7, LM12 to LM17; claude/raku-dark-mode-plan.md, DM2, DM5): Match
// device, Light or Dark, remembered in this browser under key (starting at Match device); the light style under styleKey
// (starting at Clear), the dark style under darkKey (starting at Bisque, today's dark). The two styles are separate
// choices. public/look.js and public/offline.html read the same keys and keep their own copy of the styles' theme colours
// (test/look.test.mjs). Each style, light or dark: strip (its --kiln, drawn in its swatch; Smoke and clay's light one is
// the dark strip it keeps, LM17), dot (its --glaze-btn) and theme (its theme-color: Smoke and clay's is dark in both looks);
// with the strip, page (--stage), card (--card), words (--text) and turq (--glaze-light) are the palette bar beside its name (LM18).
export const LOOK = Object.freeze({ key: 'raku-look', styleKey: 'raku-light-style', darkKey: 'raku-dark-style',
  looks: Object.freeze(['device', 'light', 'dark']), defaultLook: 'device', defaultStyle: 'clear', defaultDark: 'bisque' });
export const LIGHT_STYLES = Object.freeze([
  { id: 'bisque', name: 'Bisque', strip: '#e4dccf', dot: '#2fa596', theme: '#e4dccf', page: '#ece5d9', card: '#fbf8f2', words: '#2a231d', turq: '#1a6b62' },
  { id: 'porcelain', name: 'Porcelain', strip: '#dee1e6', dot: '#29a391', theme: '#dee1e6', page: '#eceef1', card: '#fbfbfc', words: '#1e2329', turq: '#106f65' },
  { id: 'celadon', name: 'Celadon', strip: '#dae2de', dot: '#36a897', theme: '#dae2de', page: '#e8edeb', card: '#f8f9f9', words: '#1d2b27', turq: '#17705f' },
  { id: 'washi', name: 'Washi', strip: '#efe6cf', dot: '#3aa594', theme: '#efe6cf', page: '#f5f0e2', card: '#fbf9f4', words: '#402e21', turq: '#217166' },
  { id: 'smoke', name: 'Smoke and clay', strip: '#26211d', dot: '#2fa596', theme: '#26211d', page: '#efebe7', card: '#faf9f7', words: '#2a231d', turq: '#196c61' },
  { id: 'clear', name: 'Clear', strip: '#e7e6e4', dot: '#2fa596', theme: '#e7e6e4', page: '#f4f4f3', card: '#ffffff', words: '#161413', turq: '#0d665b' },
].map((s) => Object.freeze(s)));
// The six night twins (claude/raku-dark-mode-plan.md, DM1, DM6, DM10), in the same order and with the same names: Bisque
// at night is today's dark (:root in src/style.css, the default); the others are src/style.css's [data-dark] blocks.
export const DARK_STYLES = Object.freeze([
  { id: 'bisque', name: 'Bisque', strip: '#26211d', dot: '#2fa596', theme: '#26211d', page: '#171411', card: '#221d19', words: '#efe6d8', turq: '#7fd6c8' },
  { id: 'porcelain', name: 'Porcelain', strip: '#1b1d1f', dot: '#29a391', theme: '#1b1d1f', page: '#0d0e0f', card: '#191b1d', words: '#d8e2ef', turq: '#76d7c6' },
  { id: 'celadon', name: 'Celadon', strip: '#1d211f', dot: '#36a897', theme: '#1d211f', page: '#0f1110', card: '#1a1f1d', words: '#d6f0e9', turq: '#8ad5c7' },
  { id: 'washi', name: 'Washi', strip: '#252018', dot: '#3aa594', theme: '#252018', page: '#13100c', card: '#241e16', words: '#ead4c3', turq: '#8dd3c6' },
  { id: 'smoke', name: 'Smoke and clay', strip: '#26211d', dot: '#2fa596', theme: '#26211d', page: '#11100e', card: '#201d19', words: '#f1e3d6', turq: '#7fd6c8' },
  { id: 'clear', name: 'Clear', strip: '#1c1c1b', dot: '#2fa596', theme: '#1c1c1b', page: '#0c0c0b', card: '#1a1a18', words: '#f5f2f0', turq: '#7fd6c8' },
].map((s) => Object.freeze(s)));
// Recent tiles (stage 6c, Q106 to Q110): appmosphe.re's list of every tile it has seen, newest first by each
// tile's createdAt, 30 a page (?page=N), shown in appmosphe.re's own order. Cards only; pictures are
// appmosphe.re's copies (/img/), drawn as ordinary pictures straight from appmosphe.re (Q122: its /img/ answers
// carry no CORS header, so they can't be downloaded and checked like the other card pictures; an <img> can't run
// anything, an SVG included). The page policy allows pictures from RECENT.imgOrigin for this.
export const RECENT = Object.freeze({
  name: 'appmosphe.re', url: 'https://appmosphe.re/api/tiles', imgPrefix: 'https://appmosphe.re/img/', imgOrigin: 'https://appmosphe.re',
  keepMs: 5 * 60 * 1000, maxBytes: 2 * 1024 * 1024, maxPages: 100,
  // Repeats collapse (Oct 30, Q147): a page left thin by collapsing fills itself from the next pages, until it has
  // fillCards new cards, reading at most fillPages more pages each time.
  fillCards: 12, fillPages: 3,
  // appmosphe.re's stand-in (Dec 20 2026): when it couldn't copy a picture (since about Dec 14, Bluesky's servers answer
  // getBlob with a redirect it doesn't follow; its header says "missing (PDS answered 307)"), /img/ still answers 200
  // with a small grey picture outline, an SVG with no size of its own, which browsers draw at their default (Chromium
  // 240 x 150). A copy no larger than standin is taken for that, and the picture comes from the author's server instead
  // (an extra read for a real picture that small, nothing worse).
  standin: Object.freeze({ width: 300, height: 150 }),
});
// Make a tile (stage 6c, Q101/Q102, Q112 to Q118): makers of tiles, in two groups (Q113 C: "No code needed",
// then "From your own files"; alphabetical inside each). Each card: a drawn mark (a letter in a glaze colour,
// no logos: Q118 A), the name, the site, one line, and Open (a new tab: Raku's own list, so no link message).
// Glazes are reused as makers are added (owner, Oct 22): only neighbours in a group must differ.
// Atmochi (Ari Gonzalez's pet app; owner, Nov 26, claude/raku-make-atmochi-notes.md): first in "No code needed",
// an "A" like ATMOSYNTH's but in its own soft pink glaze.
// szzt (burrito.space, Oct 22: "yeah link it!"): a testbed implementation of the specs; tried by the owner (a page
// published with szzt ran in Raku exactly as expected).
export const MAKE = Object.freeze({
  intro: 'A web tile is a small page or app stored in your own atproto account. Anyone can open it in a tile browser like Raku.',
  learn: Object.freeze({ text: 'New to tiles? Read about them at dasl.ing', url: 'https://dasl.ing/' }),
  groups: Object.freeze([
    Object.freeze({ title: 'No code needed', makers: Object.freeze([
      Object.freeze({ id: 'atmochi', name: 'Atmochi', url: 'https://atmochi.pet/', mark: 'A', glaze: 'pink',
        line: 'Hatch a virtual pet that snacks on your atproto activity: posts, scrobbles, games, RSVPs, starred repos. "Share as a Web Tile" turns its room into a tile that keeps up as your pet grows.' }),
      Object.freeze({ id: 'atmosynth', name: 'ATMOSYNTH', url: 'https://atmosynth.at/', mark: 'A', glaze: 'turquoise',
        line: 'Make synth patches in your browser and play them together live. Start under "Create"; you don\'t need an account to begin.' }),
      Object.freeze({ id: 'treeline', name: 'Treeline', url: 'https://treeline.world/', mark: 'T', glaze: 'copper',
        line: 'Outdoor fitness and adventure logs on atproto. Turn an activity, with its GPS track, into a tile with "Share as webtile".' }),
      Object.freeze({ id: 'foundry', name: 'Web Tile Foundry', url: 'https://foundry.thunderbird.cafe/', mark: 'F', glaze: 'cream',
        line: 'Fill in a form and publish: a walking sprite, a stained-glass lantern, a roller coaster, a mixtape or a zine.' }),
    ]) }),
    Object.freeze({ title: 'From your own files', makers: Object.freeze([
      Object.freeze({ id: 'appmosphere', name: 'appmosphe.re publish', url: 'https://appmosphe.re/publish', mark: 'a', glaze: 'smoke',
        line: 'Upload a folder with an index.html (and an optional manifest.json), or a .tile file. Preview it, publish it to your account, and update your tiles later.' }),
      Object.freeze({ id: 'szzt', name: 'szzt', url: 'https://szzt.app/publish/', mark: 's', glaze: 'turquoise',
        line: 'Drag and drop a page, a folder or a .zip, see it run in the preview panel, then publish. A testbed for the web tile specs.' }),
    ]) }),
  ]),
});
/** "foundry.thunderbird.cafe", "appmosphe.re/publish": a maker's address as shown on its card. */
export const siteLabel = (url) => { const u = new URL(url); return (u.host + u.pathname).replace(/\/$/, ''); };

// appmosphe.re's copy of one of a tile's pictures (the same address shape as Recent tiles' pictures). Used only
// where it reveals nothing about the visitor (Q129): the first screen's picks (the same for everyone) and the
// results of a search appmosphe.re itself answered. Never for Your shelf, Following or "Already in Raku".
export const appmosphereCopy = (did, cid) => (did && cid ? `${RECENT.imgPrefix}${did}/${cid}` : null);
// "Last visit" marks for Following and Recent tiles (marks.js): kept on this device only (Q111), in one entry.
// Following's older entry (raku-following-seen) moves in the first time it's read.
export const MARKS = Object.freeze({ key: 'raku-marks', legacy: Object.freeze({ following: 'raku-following-seen' }) });
// Where a post opens outside Raku (Q90; chosen in the link message, Q98; Bluesky by default). Every one of these apps
// shows a post at https://<host>/profile/<handle or DID>/post/<record key>.
export const POST_APPS = Object.freeze([
  Object.freeze({ id: 'bluesky', name: 'Bluesky', host: 'bsky.app' }),
  Object.freeze({ id: 'blacksky', name: 'Blacksky', host: 'blacksky.community' }),
  Object.freeze({ id: 'mu', name: 'mu', host: 'mu.social' }),
  Object.freeze({ id: 'northsky', name: 'Northsky', host: 'northsky.app' }),   // confirmed Oct 22 (a post link from the owner)
]);
export const POST_APP_KEY = 'raku-post-app';           // localStorage: the chosen app's id (chosen in the link message, Q98)
export function postApp(storage = null) {
  let id = null;
  try { id = storage?.getItem(POST_APP_KEY); } catch { id = null; }
  return POST_APPS.find((a) => a.id === id) || POST_APPS[0];
}
export const postLink = (app, actor, rkey) => `https://${app.host}/profile/${actor}/post/${rkey}`;
// A person's profile in the same apps (a game's open-profile, claude/raku-kit-round-notes.md RK4): the same choice.
export const profileLink = (app, actor) => `https://${app.host}/profile/${actor}`;
// Where a record or collection that isn't a tile (or a post) opens outside Raku (open links, OL1/OL4; PDSls by
// default). Each explorer shows one at https://<host><prefix><at:// address> (seen in the owner's browser, Nov 5).
// Kept apart from the post apps: its own choice, its own key.
export const RECORD_APPS = Object.freeze([
  Object.freeze({ id: 'pdsls', name: 'PDSls', host: 'pdsls.dev', prefix: '/' }),
  Object.freeze({ id: 'taproot', name: 'Taproot', host: 'atproto.at', prefix: '/uri/' }),
]);
export const RECORD_APP_KEY = 'raku-record-app';       // localStorage: the chosen explorer's id
export function recordApp(storage = null) {
  let id = null;
  try { id = storage?.getItem(RECORD_APP_KEY); } catch { id = null; }
  return RECORD_APPS.find((a) => a.id === id) || RECORD_APPS[0];
}
export const explorerLink = (app, uri) => `https://${app.host}${app.prefix}${uri}`;

// ---------- Renderer tiles (claude/raku-renderer-tiles-plan.md, RT1 to RT10) ----------
// A record that isn't a tile opens in a tab when its kind (collection) has a renderer here: a tile written to show
// records of that kind, pinned by its record CID like a table's tiles (RT2), so Raku runs exactly the version that was
// checked. Raku hands it the record over the tiles spec's data protocol (tp-data, RT1 and RT4) and lets it ask for one
// thing: to open an at:// address in a new tab (RT5). Kinds without a renderer open the link message, as before.
// The renderers are published from C:\thunderbird-cafe\renderer-tiles (since Nov 20 2026; maze-tiles before). The place
// renderer with node scripts/publish.mjs --place there, which prints
// these two values; its published.json keeps them under "place-renderer"). Without both, places open the link message. Republishing it means a new pin here, or Raku refuses the changed tile (publish and pin before pushing).
export const RENDERERS = Object.freeze({
  'cafe.thunderbird.way.place': Object.freeze({ name: 'Places', uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3mzp2cmnlwa26',
    cid: 'bafyreigdzwamcyeeqxfaf6okekdyosybbilwznlb7qolyucky3pj4w6ica' }),   // republished Nov 7 2026 (the tile's card)
  // The signpost renderer (claude/raku-renderer-tiles-plan.md, "The signpost renderer"): node scripts/publish.mjs
  // --signpost in C:\thunderbird-cafe\renderer-tiles prints these two values (its published.json: "signpost-renderer").
  'cafe.thunderbird.way.signpost': Object.freeze({ name: 'Signposts', uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3mzoty54cln2u',
    cid: 'bafyreifeyejtny7l7dc6kv33yiyasihzfvgd2mjdvyr5ubxlkt2lj7b4fa' }),   // published Nov 6 2026
  // The track renderer, "Tracks" (claude/mixtape-3c-track-renderer-notes.md, R3c-1 to R3c-9): one song, ours (from the
  // Foundry's importer) or plyr.fm's, played in the look the listener picks; it asks Raku for the song's audio
  // ({ audio }, R3c-4). node scripts/publish.mjs --track in C:\thunderbird-cafe\renderer-tiles prints these two values (its
  // published.json: "track-renderer"); the same tile for both kinds. Until they're filled in, songs open the link message.
  'cafe.thunderbird.audio.track': Object.freeze({ name: 'Tracks', uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n2sma5syva2d',
    cid: 'bafyreifdptbj6d5w33znfskwkm53aty4e2ggp4bqt7ph7ufwbuer22ebli' }),   // republished Nov 21 2026 (song posts: the compact layout, the new Bloom)
  'fm.plyr.track': Object.freeze({ name: 'Tracks', uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n2sma5syva2d',
    cid: 'bafyreifdptbj6d5w33znfskwkm53aty4e2ggp4bqt7ph7ufwbuer22ebli' }),   // republished Nov 21 2026 (song posts: the compact layout, the new Bloom)
  // The video renderer, "Clips" (called Videos until Nov 29; claude/muxl-concert-plan.md, claude/clips-rename-plan.md): one video record (pyxorium/video-tracks), its MUXL
  // pieces asked of Raku one second at a time ({ piece }), each checked; Listen only. Its pin (address and record CID)
  // comes from renderer-host with the host code it was tested with (node scripts/publish.mjs --video in
  // C:\thunderbird-cafe\renderer-tiles prints the two values; its published.json: "video-renderer").
  'cafe.thunderbird.video.track': CLIPS,   // since Dec 1 2026 pinned in renderer-host (pyxorium/renderer-host, src/clips.js; claude/renderer-host-module-plan.md, RH7); since Dec 4 2026 (renderer-host 0.4.0) at://…/3n3ua655ynj2x, which draws the source line when a video's pieces came from more than one place (Round B of mixed sources); before it (0.2.0, 0.3.0) 3n3mocoaxjf2m, published Dec 1 2026, which names the page that checked ("checked by Raku"), kept for the blog; a Clips republish means a new pin there, a new tag, and Raku's package.json moving to it; keep 3n3l3vhqeqs2f, 3n3hqsmajta2h and 3n3fk6nz7yw2i (the video posts name them)
});
/**
 * Raku's own name, handed to a renderer with its record as host: { name } (renderer-host 0.2.0's recordPayload;
 * claude/renderer-host-module-plan.md, RH13). Clips says who checked each second ("checked by Raku as it arrives") and who
 * couldn't fetch one; without a name it says "the page showing this video". The other renderers don't read it.
 */
export const HOST_NAME = 'Raku';
// The lab setting for mixed sources (src/lab.js; claude/muxl-mixed-sources-notes.md, Round A, MX5, MX6, MX8): the
// muxl-pieces-lab Fly app holds copies of "Doodle-Oop"'s pieces; with #lab-pieces=on, renderer-host 0.3.0 asks it first
// for each piece (after 1.5 s without an answer started, the PDS too) and falls back to the PDS. Off by default.
// Round C (MX22): #lab-pieces=iroh asks the muxl-iroh-gateway Fly app instead, which fetches each piece over iroh from
// the owner's computer (sendme); the same fallback rules. One at a time: =on, =iroh or =off.
export const LAB_PIECES = Object.freeze({ flag: 'lab-pieces', key: 'raku.lab.pieces', base: 'https://muxl-pieces-lab.fly.dev', iroh: 'https://muxl-iroh-gateway.fly.dev', raceMs: 1500 });
/** The pinned renderer for records of this kind, or null (none, or not pinned yet). */
export function rendererFor(collection, renderers = RENDERERS) {
  const r = Object.prototype.hasOwnProperty.call(renderers, collection) ? renderers[collection] : null;
  return r && typeof r.uri === 'string' && r.uri.startsWith(`at://`) && typeof r.cid === 'string' && r.cid ? r : null;
}
/** Every pinned renderer (for the pinned loader). */
export const pinnedRenderers = (renderers = RENDERERS) => Object.keys(renderers).map((c) => rendererFor(c, renderers)).filter(Boolean);
// A renderer asking Raku to open an address (RT5): at:// addresses only, at most this long, and requests closer than
// gapMs to the last one from the same tab are ignored. handleMs: how long the record waits for its author's handle
// to check out before it's sent without one (the tile shows the DID then). getMax: how many records a renderer may
// have Raku read for it, per load (SR6: only records named in the one it was given, or in that record's account);
// its picture requests count against the same allowance. pictureMaxBytes: the largest picture Raku hands a renderer
// (claude/raku-places-card-plan.md, PC6: a tile's banner). The song a track renderer asks for (R3c-4): at most
// audioMaxBytes (100 MB; Bluesky's own limit is 50 MB a file), audioMax files per load, given up after audioMs (a long
// song on a slow line), its progress sent at most every progressMs.
// The pieces a video renderer asks for (claude/muxl-concert-plan.md): only the media files its record lists in its muxl
// section, each at most pieceMaxBytes (index.json up to 2 MB; a piece is at most 1 MB), given up after pieceMs, and at
// most pieceLoadBytes in all per load (as a tile's 500 MB: a long video watched twice). linkMax: links a renderer may
// ask to open per load (each one shown in the link message first).
export const RENDER = Object.freeze({ openMaxChars: 600, gapMs: 1000, handleMs: 1500, getMax: 20, pictureMaxBytes: 1024 * 1024,
  audioMaxBytes: 100 * 1024 * 1024, audioMax: 3, audioMs: 20 * 60 * 1000, progressMs: 250,
  pieceMaxBytes: 2 * 1024 * 1024, pieceMs: 60 * 1000, pieceLoadBytes: 500 * 1024 * 1024, linkMax: 10 });
// Known players and the check mark (claude/muxl-blog-notes.md, P1 and P2; claude/muxl-renderer-update-notes.md, U1 to U2):
// a small check mark at the left end of the address box, its words shown on a click. Two cases:
//  - KNOWN_PLAYERS: a tile that brings a player Raku knows. Recognized only when its player files are exactly these
//    (each file's address, and its headers in the record) and every other file is media: a content-type in media, or
//    application/json at one of the json paths, with no other header. Raku also hashes the player files' bytes as it
//    fetches them; a mismatch only means no check mark, the tile runs as any tile does. A revised player needs its new
//    addresses here (until then, no check mark). The MUXL video player: the squirrel's, from
//    C:\thunderbird-cafe\muxl-tile\published.json (record bafyreibjy733pkihurzcrbs6owdxcl5xy7wgfvz2u7g3ekvheq34xj6c2q).
//  - PLAYED_BY: a record played by its pinned renderer (createPinnedLoader checks the renderer's record and every file),
//    for songs and videos (Places and Signposts aren't players: no check mark).
const MUXL_PLAYER_POLICY = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; form-action 'none'; object-src 'none'; base-uri 'none'";
export const KNOWN_PLAYERS = Object.freeze([
  Object.freeze({
    id: 'muxl-video-player', name: 'the MUXL video player', what: 'video',
    files: Object.freeze({
      '/': Object.freeze({ cid: 'bafkreido2dilv6nvsz6y5xd5ggrxwkx2rkhpwr65qfg26qiwlncq4t24be', headers: Object.freeze({ 'content-type': 'text/html', 'content-security-policy': MUXL_PLAYER_POLICY }) }),
      '/player.js': Object.freeze({ cid: 'bafkreicmpc7ryq2s2a2rjud655awxj6pbiedopeeq6hggjveq7au2jc6ma', headers: Object.freeze({ 'content-type': 'text/javascript' }) }),
      '/cid.js': Object.freeze({ cid: 'bafkreibxtau3xpyarqxlolbkjjmfwohakmcyzykn2tcsyexegrlga363ri', headers: Object.freeze({ 'content-type': 'text/javascript' }) }),
      '/style.css': Object.freeze({ cid: 'bafkreif3enlwcreu6zvyyn5rcraaupxzyppheackck6bbb3xtccgpublgy', headers: Object.freeze({ 'content-type': 'text/css' }) }),
    }),
    media: Object.freeze(['video/mp4', 'audio/mp4', 'image/jpeg', 'image/png', 'image/webp']),
    json: Object.freeze(['/media/index.json']),
  }),
]);
export const PLAYED_BY = Object.freeze({
  'cafe.thunderbird.audio.track': 'song', 'fm.plyr.track': 'song', 'cafe.thunderbird.video.track': 'video',
});
// Sprite games (claude/raku-sprite-games-plan.md, SG1 to SG8): a tile that says { kind: "hello", v: 1 } on the data
// channel (Cosmic Junkyard's messages) gets the current account's rpg.actor character, read from rpg.actor's Compendium
// tile (SG1; the account's own actor.rpg.sprite record when it isn't there). The Compendium: its record (about 730 KB, it
// lists every file) and its /catalog.json (about 4 MB) are read again only when rpg.actor's account has changed since
// the last look (getLatestCommit, about 100 bytes), at most every checkGapMs (SG6); kept in memory only. recordBytes,
// catalogBytes, spriteBytes: the most Raku reads of each. answersMax: sprites Raku sends one tile per load (SG7).
// Atmochi pets (claude/raku-atmochi-sprites-plan.md, AS1 to AS9): pet, the account's own Atmochi record (collection,
// rkey); its sheet is trimmed of the empty band above the pet and drawn scale times bigger before a game gets it;
// missing: the status a game gets when the chosen pet isn't there (AS4: the owner decides later; 'no-sprite' or
// 'error'). choiceKey: localStorage, each account's "Character in tiles" (rpg.actor, Atmochi or Off; AS5). switchKey:
// the old list of accounts whose "Show my character in games" was off (SG4), read once and moved into choiceKey as Off.
export const SPRITE_GAMES = Object.freeze({
  compendium: Object.freeze({ did: 'did:plc:kwgllf365cwmxbnxitx4pjdj', rkey: '3n2gvvgkkok2i', catalogPath: '/catalog.json' }),
  spriteCollection: 'actor.rpg.sprite', spriteRkey: 'self',
  pet: Object.freeze({ collection: 'dev.arigonzalez.atmochi.pet', rkey: 'self', scale: 2, missing: 'no-sprite' }),
  checkGapMs: 15 * 1000, lookupMs: 10000, catalogMs: 60000,
  recordBytes: 2 * 1024 * 1024, catalogBytes: 16 * 1024 * 1024, spriteBytes: 2 * 1024 * 1024,
  maxSide: 4096, answersMax: 6,
  choiceKey: 'raku-character-choice',
  switchKey: 'raku-character-off',
});
// Game saves (claude/cosmic-junkyard-v2-plan.md, CJ2-5 to CJ2-11): a game tile may ask Raku to save a record of its own
// kind to the signed-in account (game-saves.js). Each game: its own collection and lexicon (CJ2-6), published by the game
// (here pyxorium/cosmic-junkyard-tile), and only the tile at its own address may save into it, any version (CJ2-9);
// recordFrom makes the record from what the game sends (a copy of the game's own check), filling in the game's address
// and the version running. Its collection is part of the "Raku" set (rakuSet below), so each new game means republishing
// cafe.thunderbird.authRaku and signed-in people approving once more. The id names the game in "Always" (per account and
// game, as the tables', CJ2-10). perLoad: saves a tile may ask for per load (one at a time); idChars: the longest id a
// write-record may carry; openGapMs: "See it" requests closer together than this are ignored. recordChars and
// recordDepth (the Game Host Kit's stress-round rules, claude/raku-kit-round-notes.md RK3): a record bigger than this as
// JSON, or nested deeper, is refused as invalid before the game's own check and before anyone is asked. profileGapMs: a
// game's "show this person" (open-profile, RK4) closer than this to its last is ignored.
export const CONTAGION_COLLECTION = 'cafe.thunderbird.contagion.game';
export const SHIP_CAPTAIN_CREW_COLLECTION = 'cafe.thunderbird.shipcaptaincrew.game';
export const GAME_SAVES = Object.freeze({
  cosmicjunkyard: Object.freeze({
    id: 'cosmicjunkyard', name: 'Cosmic Junkyard', what: 'run', collection: COSMIC_JUNKYARD_RUN,
    tile: Object.freeze({ did: 'did:plc:6vxjigxrqizmbo56gojxico3', rkey: '3mwvoqidyqd24' }),
    recordFrom: cosmicJunkyardRun,
    repo: 'https://github.com/pyxorium/cosmic-junkyard-tile',
  }),
  // Prism (claude/prism-tile-plan.md, P2 to P9, P14): a game record checked by running the game's own engine
  // (engine-runner.js): only an engine Raku lists here by CID (P7; the tile's engine.wasm, built from engine/prism.c in
  // pyxorium/prism-tile), at most maxBytes, in a worker for at most timeoutMs. A new engine (a rules change) means adding
  // its CID here and pushing Raku. A daily game is saved once per day per account (oncePer, P8: Raku looks in the
  // player's own repo first); free play any number of times, labelled (P9).
  prism: Object.freeze({
    id: 'prism', name: 'Prism', what: 'game', collection: PRISM_COLLECTION,
    tile: Object.freeze({ did: 'did:plc:6vxjigxrqizmbo56gojxico3', rkey: '3n2ww7ntilcx6' }),
    recordFrom: prismGame,
    engine: Object.freeze({ path: '/engine.wasm', maxBytes: 64 * 1024, timeoutMs: 1000,
      approved: Object.freeze(['bafkreierrxyrejorlhz5svmjoytchpk7cdcxifubhplz44lhj6u4l6uhra']) }),
    oncePer: prismOncePer, onceSince: prismOnceSince, onceTaken: prismOnceTaken,
    describe: describePrismGame,
    label: prismLabel,
    repo: 'https://github.com/pyxorium/prism-tile',
  }),
  // Contagion (claude/contagion-tile-plan.md, CT1 to CT22): the first game that declares itself (games/declared-game.js,
  // engine-runner.js checkDeclared). Raku keeps no copy of its rules, record check or house rules: it approves the
  // tile's declaration, engine and lexicon copy together, by their CIDs (CT12; a page-only revision of the tile changes
  // none of them), and takes the rest from them. tellsPlayer false: the game declares identity none (CT9), so Raku tells
  // it neither who is playing nor their character. A new declaration, engine or lexicon means a new approved set here.
  contagion: Object.freeze({
    id: 'contagion', name: 'Contagion', what: 'game', collection: CONTAGION_COLLECTION,
    tile: Object.freeze({ did: 'did:plc:6vxjigxrqizmbo56gojxico3', rkey: '3n33t44ehtksx' }),
    recordFrom: declaredRecordFor(CONTAGION_COLLECTION),
    declared: Object.freeze({ declarationPath: '/declaration.json',
      approved: Object.freeze([Object.freeze({
        engine: 'bafkreifms2aawbaemihyu7jnvk6zmpv3iuxsqcsjozo7brvdk5j4t5vrta',
        declaration: 'bafkreicrfhdcr73nzby6z2xnvfz76q5kfyavhwoo3wu6kgokqbdw4frwqi',
        lexicon: 'bafkreihovgusssrmfxf7zjko2e36fpkrdr3m7r7zvccxd7hrvgdzdkrrwq',
      })]) }),
    tellsPlayer: false,
    repo: 'https://github.com/pyxorium/contagion-tile',
  }),
  // Ship, Captain, and Crew (claude/ship-captain-crew-plan.md, SC15 to SC21, SC31 to SC34): a game whose declaration is
  // version 2 (strict: an entry Raku doesn't know is refused). Beyond Contagion's: the declaration's CID goes into each
  // record; Raku says in its own line, above the game, what it promises (game-promises.js); it counts the player's streak
  // with the game's engine and tells the game two numbers (savedDays, askStreak); it remembers the game in this browser
  // (game-keep.js); free play is never saved, nor any file with progress. enginePath and lexiconPath: where the approved
  // files sit, so Raku knows an approved version before fetching anything. pot: how far down the game Raku's pot sits when
  // its line is folded (SC40): as far under the game's Rules button as Rules is under Raku's bar buttons; `small` for the
  // game's tighter layout, at most that tall (its own @container rule). port: the game has "In port" (SC54; in-port.js):
  // the scores of people on a list the player picks, drawn by Raku, in this game's own words (the game is never told).
  shipcaptaincrew: Object.freeze({
    id: 'shipcaptaincrew', name: 'Ship, Captain, and Crew', what: 'game', collection: SHIP_CAPTAIN_CREW_COLLECTION,
    tile: Object.freeze({ did: 'did:plc:6vxjigxrqizmbo56gojxico3', rkey: '3n5c6eujlsc5y' }),
    recordFrom: declaredRecordFor(SHIP_CAPTAIN_CREW_COLLECTION, 2),
    declared: Object.freeze({ version: 2, declarationPath: '/declaration.json', enginePath: '/engine.wasm', lexiconPath: '/cafe.thunderbird.shipcaptaincrew.game.json',
      approved: Object.freeze([Object.freeze({
        engine: 'bafkreiav43lzidbp46hybo2cft2y2jeyhsoogtluwwfs6dyl2gahuwedx4',
        declaration: 'bafkreihp6rlkonttbxa4uv37zs4kfjmm3c3pqhzzyvqcnsni2ly2f6oxl4',
        lexicon: 'bafkreiex2hw2dye3dpp63ks7pqsuobynbwxdubpyncnccukxrqnjj56xpu',
      })]) }),
    tellsPlayer: false,
    pot: Object.freeze({ top: 58, small: Object.freeze({ under: 520, top: 40 }) }),
    port: Object.freeze({ word: 'In port', today: 'In port today', yesterday: 'In port yesterday', choose: 'See who else is in port', loading: 'Looking in port…',
      first: 'You’re first in port today.', none: 'No one was in port yesterday.', away: 'still at sea', awayThen: 'stayed at sea' }),
    repo: 'https://github.com/pyxorium/shipcaptaincrew-tile',
  }),
});
// oncePages, oncePageSize, onceMs, onceBytes: how far Raku reads an account's records of a game to see whether today's
// daily game is already saved (P8; past that it doesn't save, rather than guess).
export const GAME_SAVE_LIMITS = Object.freeze({ perLoad: 20, idChars: 64, openGapMs: 1000, recordChars: 64 * 1024, recordDepth: 32, profileGapMs: 1000,
  oncePages: 10, oncePageSize: 100, onceMs: 10000, onceBytes: 2 * 1024 * 1024 });
// The streak (SC30): how far Raku reads the player's own dailies (all of them, up to 4,000 days), and how long a save's
// answer waits for the new count.
export const STREAK = Object.freeze({ days: 4000, pages: 60, pageSize: 100, ms: 10000, bytes: 2 * 1024 * 1024, afterSaveMs: 4000 });
// Games remembered in this browser (game-keep.js, SC33): localStorage, one entry per game and account; and, for a sign-in
// "in this tab" (which reloads Raku), the game to bring along (sessionStorage).
export const GAME_KEEP = Object.freeze({ prefix: 'raku-kept-game:', carryKey: 'raku-kept-carry' });
// Raku's line above a game, folded down to its pot (SC40; game-promises.js): localStorage, '1' when folded.
export const PROMISES_FOLD_KEY = 'raku-promises-folded';
// "In port" (in-port.js; SC41 to SC63): the first `people` on a list (SC56), read `atOnce` at a time, each one's games up to
// `pages` pages; answers kept keepMs; key: localStorage, the list each account picked. listPages: how many of your lists
// (100 a page) are offered.
export const IN_PORT = Object.freeze({ key: 'raku-score-lists', people: 100, atOnce: 6, pages: 20, pageSize: 100, days: 4000, ms: 8000, bytes: 2 * 1024 * 1024,
  keepMs: 2 * 60 * 1000, listPages: 3, nameChars: 100 });
// Raku's approvals as public records in thunderbird.cafe (SC17, SC34; scripts/publish-approvals.mjs).
export const APPROVALS = Object.freeze({ did: 'did:plc:6vxjigxrqizmbo56gojxico3', collection: 'cafe.thunderbird.game.approval' });
/** A table's or a game's name, by its id (the account menu's "Saves without asking"). */
export const savesName = (id) => (TABLES[id] || GAME_SAVES[id])?.name || id;
// Ways (claude/raku-ways-plan.md, RW1 to RW8): Raku carries travellers between tiles with ways, as the travel pages do
// (maze-tiles site/travel.js). After a place says hello and Raku sends its arrival, the screen between places stays
// revealMs (the tile plays its own arrival under it), then fades over fadeMs; a destination without ways shows plainMs
// after its page loads; a tile with ways that never says hello lets the screen go helloMs after its page loads.
// minScreenMs (RW9): however fast the place loads, the screen stays at least this long from the moment you step
// through, so its name and banner can be read. waysBytes: the most a tile's /ways.json may be. bannerBytes: the largest
// banner shown on the screen (RW4).
// RW10 (claude/raku-ways-plan.md): a tile opened in the tab in front gets the keys this long after its page is served
// (twice, as its page settles).
export const KEYS_AFTER_MS = Object.freeze([300, 1200]);
export const WAYS = Object.freeze({ revealMs: 450, fadeMs: 400, plainMs: 1200, helloMs: 8000, minScreenMs: 1500, waysBytes: 64 * 1024, bannerBytes: 2 * 1024 * 1024 });
// On this computer only: ?feed=at://…/app.bsky.feed.generator/… shows Tile news from another feed (the checks'
// stand-in feed, say).
export function feedUri(loc = globalThis.location) {
  if (isLocal(loc)) {
    const v = new URLSearchParams(loc.search).get('feed');
    if (v && /^at:\/\/did:[a-z]+:[a-zA-Z0-9._:%-]+\/app\.bsky\.feed\.generator\/[A-Za-z0-9._~-]{1,64}$/.test(v)) return v;
  }
  return FEED;
}

// On this computer only (http://127.0.0.1 or localhost): ?loader=<a loading server's
// /.well-known/web-tiles/ address>, for the browser checks' stand-in loading server.
export function loadSourceOverride(loc = globalThis.location) {
  if (!isLocal(loc)) return null;
  const v = new URLSearchParams(loc.search).get('loader');
  return v && /^https?:\/\/[a-z0-9.-]+(:\d+)?\/\.well-known\/web-tiles\/$/i.test(v) ? v : null;
}

// The page's own security policy, a <meta> tag on the built page (GitHub Pages can't send headers;
// frame-ancestors can't be set this way, so src/frame-guard.js refuses to run inside a frame instead).
// - scripts and styles only from Raku itself;
// - pictures only Raku's own, made here from downloaded bytes (blob:), avatars from Bluesky's picture server, or
//   (stage 6c) Recent tiles' pictures from appmosphe.re's /img/ copies;
// - connections over https (lookups, the authors' account servers, Bluesky's public API), and the relays named
//   one by one: the tables' (stage 5: wss://relay.daisy.thunderbird.cafe/) and the rooms relay (rooms step 1);
//   a room's voice and screens go between the computers (WebRTC), which the policy doesn't cover;
// - frames only from the tile loading server, and (WQ12) the few sites whose pages a webquilt post's Embed may play.
export const tableRelays = () => [...new Set(Object.values(TABLES).map((t) => t.relay).filter(Boolean).map((u) => new URL(u).origin))];
/** Every relay Raku's page connects to: the tables' and the rooms relay. */
export const pageRelays = () => [...new Set([...tableRelays(), new URL(ROOMS.relay).origin])];
export function pageCsp(loadDomain = TILE_LOAD_DOMAIN, scheme = 'https', relays = pageRelays()) {
  const base = loadDomain.replace(/^load\./, '');
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    `img-src 'self' blob: data: https://cdn.bsky.app ${RECENT.imgOrigin}`,
    "font-src 'self'",
    ["connect-src 'self' https:", ...relays].join(' '),
    [`frame-src ${scheme}://${loadDomain} ${scheme}://*.${base}`, ...WEBQUILT.playHosts.map((h) => `https://${h}`)].join(' '),   // (WQ12)
    "worker-src 'self'",                   // stage 9: Raku's own service worker (public/sw.js), nothing else
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}
