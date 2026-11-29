// The check mark in the address box (claude/muxl-blog-notes.md, P1 and P2, MB2 to MB6; claude/muxl-renderer-update-notes.md,
// U1 and U2). No DOM: the rules, and the words of the panel a click on the check mark opens.
//  - A tile that brings a player Raku knows (config.js KNOWN_PLAYERS): recognizePlayer reads the tile's record (its player
//    files' addresses and headers exactly as listed, every other file media); createPlayerCheck then hashes the player
//    files' bytes as Raku fetches them, and says yes only when all of them match. Recognition, not safety: the tile runs
//    boxed off as every tile does, check mark or not, and a mismatch never stops it.
//  - A record played by its pinned renderer (config.js PLAYED_BY): Raku chose the player and checks every file of it
//    (tables/pinned.js), so the panel says so once the renderer is running.
// The words say "address", never "fingerprint" (MB4: DASL's PFP is a perceptual fingerprint, the opposite idea).

import { KNOWN_PLAYERS, PLAYED_BY } from './config.js';
import { blobCidOf } from './tiles.js';
import { rawCid } from './tables/pinned.js';

const headersOf = (entry) => {
  const out = {};
  if (entry && typeof entry === 'object') for (const [k, v] of Object.entries(entry)) if (k !== 'src') out[k] = v;
  return out;
};
const sameHeaders = (a, b) => {
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && a[k] === b[k]);
};

/** The known player a tile brings ({ id, name, files, … } from KNOWN_PLAYERS), judged from its record's file list, or null. */
export function recognizePlayer(manifest, players = KNOWN_PLAYERS) {
  const res = manifest && typeof manifest === 'object' && manifest.resources && typeof manifest.resources === 'object' ? manifest.resources : null;
  if (!res) return null;
  for (const player of players) if (fits(res, player)) return player;
  return null;
}
function fits(res, player) {
  for (const [path, want] of Object.entries(player.files)) {
    const entry = res[path];
    if (blobCidOf(entry) !== want.cid || !sameHeaders(headersOf(entry), want.headers)) return false;
  }
  for (const [path, entry] of Object.entries(res)) {
    if (Object.prototype.hasOwnProperty.call(player.files, path)) continue;
    if (!blobCidOf(entry)) return false;
    const h = headersOf(entry);
    const keys = Object.keys(h);
    if (keys.length !== 1 || keys[0] !== 'content-type' || typeof h['content-type'] !== 'string') return false;
    const type = h['content-type'];
    if (type === 'application/json' ? !player.json.includes(path) : !player.media.includes(type)) return false;
  }
  return true;
}

/**
 * The bytes of a recognized player's files, checked as Raku fetches them: see(path, bytes) for every file the tile gets
 * (bytes: an ArrayBuffer or a Uint8Array, copied here before anything else may hand it on) → a promise of 'yes' once
 * every player file has matched, 'no' once one hasn't (it stays 'no'), else null.
 */
export function createPlayerCheck(player, { hash = rawCid } = {}) {
  const want = player.files;
  const matched = new Set();
  let state = null;
  return {
    get state() { return state; },
    see(path, bytes) {
      if (state === 'no' || !Object.prototype.hasOwnProperty.call(want, path) || !bytes) return Promise.resolve(state);
      const copy = new Uint8Array(bytes instanceof ArrayBuffer ? bytes : bytes.buffer, bytes.byteOffset || 0, bytes.byteLength).slice();
      return Promise.resolve(hash(copy)).then((cid) => {
        if (state === 'no') return state;
        if (cid !== want[path].cid) { state = 'no'; return state; }
        matched.add(path);
        if (matched.size === Object.keys(want).length) state = 'yes';
        return state;
      }, () => { state = 'no'; return state; });
    },
  };
}

/** What a record's pinned renderer plays ('song' or 'video'), or null for records whose renderer isn't a player. */
export const playedBy = (collection, kinds = PLAYED_BY) => (Object.prototype.hasOwnProperty.call(kinds, collection) ? kinds[collection] : null);

/** The check mark's hover title and the panel's words: badge { kind: 'player', player } or { kind: 'played', what, name }. */
export function badgeWords(badge) {
  if (!badge) return null;
  if (badge.kind === 'player') {
    const what = badge.player.what || 'tile';
    return {
      title: 'Known player',
      lines: [
        `This ${what} tile brings its own player. Raku recognizes it: its files match the addresses on Raku's list (${badge.player.name}), and every other file is the ${what}'s own pieces and pictures.`,
        'Recognizing the player says which code this is, not what it does: like every tile, it runs boxed off from Raku and your accounts.',
      ],
    };
  }
  const what = badge.what === 'video' ? 'video' : 'song';
  // what Raku checks of the media itself before handing it over (answerPiece, answerAudio in app.js)
  const media = what === 'video' ? 'each piece of the video' : "the song's audio file";
  return {
    title: 'Player chosen by Raku',
    lines: [   // (owner's words, Nov 28: who chose it, and which one; Nov 29: whose files, and the media checked too)
      `This ${what} is played by a renderer tile, ${badge.name}, that Raku has chosen and approved. Raku fetches a single version of ${badge.name} by its address, and checks every one of ${badge.name}' files. Raku also checks ${media} against its CID before handing it to ${badge.name}.`,
      `The ${what}'s record holds only the ${what} and its details.`,
    ],
  };
}
