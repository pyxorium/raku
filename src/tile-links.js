// "Get a link to a tile" in the Wheel (claude/raku-wheel-link-plan.md, Dec 24 2026): the forms one address can take.
// No DOM and no network here (tested in Node); wheel-page.js draws the tool and looks the tile up.
//
// Paste an address in any form Raku reads; out come the links that fit it, Raku's first every time (owner). A private
// tile or world (at:space/…) gets only the apps that read spaces: Raku, PDSls and Taproot (both tried with a real private
// tile, Dec 24: signed out they ask you to sign in; signed in as someone added, they show it). lexicographer.space has no
// sign-in, and appmosphe.re shows no sign of reading spaces, so they're left out. A link adds nobody to a space.
// webtil.es isn't offered (owner, Dec 24): its /browser/ page, which opened a tile from its address, is gone. Its old links
// are still read when pasted, since the tile's address is inside them.

import { COLLECTION, PRIVATE_WORLDS, RECORD_APPS, WORLDS, explorerLink } from './config.js';
import { parseTarget, linkAtUri, opensHere, shareLink } from './address.js';
import { readSpaceUri, spaceRecordUri } from './spaces.js';

export const LINK_WORDS = Object.freeze({
  title: 'Get a link to a tile',
  intro: 'Turns a tile’s address into a link you can give someone. Raku’s link opens the tile and plays it right away.',
  paste: 'Paste a tile’s address',
  placeholder: 'at://… or a link from another app',
  convert: 'Convert',
  format: 'Link for',
  looking: 'Looking for it…',
  empty: 'Paste a tile’s address first.',
  notAddress: 'That isn’t an address this can turn into a link. Paste a tile’s at:// address, or a link to it from Raku, lexicographer.space, appmosphe.re, PDSls or Taproot.',
  account: 'That’s an account, not a tile. Paste the address of one of its tiles.',
  collection: 'That’s a whole list of records, not one of them. Paste the address of a single tile.',
  space: 'That’s a private space, not something in it. Paste the address of the tile inside it.',
  notChecked: 'Raku couldn’t check it just now, so try the link before you send it.',
  addressOnly: 'Not a web link: for pasting into apps that read these addresses.',
  addsNobody: 'This link adds nobody. Only people already added can open it.',
  privateRaku: 'They need to be signed in to Raku; anyone else sees “This tile is private”.',
  privateWorldRaku: 'They need to be signed in to Raku; anyone else sees “This world is private”.',
  privateOther: (app) => `They need to sign in to ${app} and allow it to read their spaces.`,
  addInTiles: 'To add people to a tile of yours, use Share in My tiles.',
  addInWorlds: 'To add people to a world of yours, use Share in My worlds.',
  addElsewhere: 'To add people, use the app the space belongs to.',
});

const fail = (reason) => ({ ok: false, reason });

/**
 * Reads what was pasted. → { ok: false, reason } or { ok: true, kind, … }:
 *   'tile' | 'record'   { actor (a handle or DID), collection, rkey }
 *   'private'           { what: 'tile' | 'world' | 'record', uri, authority, spaceType, inRaku }
 */
export function readForLink(input) {
  const s = String(input || '').trim();
  if (!s) return fail(LINK_WORDS.empty);
  // A private address first, typed or inside a PDSls or Taproot link: other apps' spaces too, which Raku can't open.
  const inner = /^at:space\//i.test(s) ? s : linkAtUri(s);
  if (inner && /^at:space\//i.test(inner)) return privateOne(inner);
  const t = parseTarget(s);
  if (!t.ok) return fail(LINK_WORDS.notAddress);
  if (t.kind === 'private-tile' || t.kind === 'private-world') return privateOne(t.uri);     // (inside a Raku link)
  if (t.kind === 'account' || t.kind === 'worlds') return fail(LINK_WORDS.account);
  if (t.kind === 'collection') return fail(LINK_WORDS.collection);
  if (t.kind === 'tile') return { ok: true, kind: 'tile', actor: t.actor, collection: COLLECTION, rkey: t.rkey };
  const m = ['record', 'post', 'tile-post', 'quilt-post'].includes(t.kind) && t.uri.match(/^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/);
  if (m) return { ok: true, kind: 'record', actor: m[1], collection: m[2], rkey: m[3] };
  return fail(LINK_WORDS.notAddress);
}

function privateOne(text) {
  const r = readSpaceUri(text.trim().replace(/^at:space\//i, 'at:space/').replace(/\/$/, ''));
  if (!r) return fail(LINK_WORDS.notAddress);
  if (!r.collection) return fail(LINK_WORDS.space);
  const uri = spaceRecordUri(r);
  const t = parseTarget(uri);
  const what = r.collection === COLLECTION ? 'tile' : r.collection === WORLDS.collection ? 'world' : 'record';
  return { ok: true, kind: 'private', what, uri, authority: r.authority, spaceType: r.spaceType, inRaku: t.ok };
}

/**
 * The links that fit, in the order the list shows them. → [{ id, name, link, open }]; open: 'raku' (a new Raku tab),
 * 'outside' (the link message first), or null (the plain address: nothing to open).
 * For a public record, `did` is its account's DID (so the link survives a handle change); `plays: false` for a tile
 * record Raku read and can't run: only the explorers show it.
 */
export function linkFormats(r, { did = null, plays = true } = {}) {
  const uri = r.kind === 'private' ? r.uri : `at://${did}/${r.collection}/${r.rkey}`;
  const raku = r.kind === 'private' ? r.inRaku : plays && opensHere(parseTarget(uri));
  const out = [];
  if (raku) out.push({ id: 'raku', name: 'Raku', link: shareLink(uri), open: 'raku' });
  if (r.kind === 'tile' && plays) {
    out.push({ id: 'viewer', name: 'lexicographer.space', link: `https://lexicographer.space/@${did}/${r.rkey}`, open: 'outside' },
      { id: 'appmosphere', name: 'appmosphe.re', link: `https://appmosphe.re/@${did}/${r.rkey}`, open: 'outside' });
  }
  for (const a of RECORD_APPS) out.push({ id: a.id, name: a.name, link: explorerLink(a, uri), open: 'outside' });
  out.push({ id: 'address', name: 'The plain address', link: uri, open: null });
  return out.map((f) => ({ ...f, uri }));
}

/** What to say beside a link, for the form chosen. → lines of plain words (none for most public links). */
export function linkNotes(r, format) {
  if (r.kind !== 'private') return format.id === 'address' ? [LINK_WORDS.addressOnly] : [];
  const how = format.id === 'raku' ? (r.what === 'world' ? LINK_WORDS.privateWorldRaku : LINK_WORDS.privateRaku)
    : format.id === 'address' ? LINK_WORDS.addressOnly : LINK_WORDS.privateOther(format.name);
  // (a tile kept in a private world's space is shared with the world)
  const add = !r.inRaku ? LINK_WORDS.addElsewhere : r.spaceType === PRIVATE_WORLDS.space ? LINK_WORDS.addInWorlds : LINK_WORDS.addInTiles;
  return [`${LINK_WORDS.addsNobody} ${how}`, add];
}
