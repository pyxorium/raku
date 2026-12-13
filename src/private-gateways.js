// Gateways in private worlds (private worlds stage 2, part D2; claude/blocks-private-worlds-notes.md, PW5, D2-1 to D2-6).
// The plain rules, no DOM (tested in Node, test/private-gateways.test.mjs); gateway-pages.js draws "Leads to…" and
// app.js does the trips.
//
// A private world's gateway has its signpost in the world's own space (D2-2): the same collection
// (cafe.thunderbird.way.signpost), the same fields and the same key (<world's record key>.<gateway's name>) as a public
// world's, so nothing public says the world exists. It may lead to public worlds and tiles, or to one of the builder's
// own private worlds (a privateWorld destination: its at:space/… address). A public signpost never holds a privateWorld
// (D1-8: a public record never names an at:space/… address), and a public world's "Leads to…" never writes one.
// The builder reads and writes the signposts with their own sign-in (the "Raku" set's space entry for private worlds
// already lists the collection: no new permission); a friend reads them with the space credential the world was opened
// with (space-friend.js), read-only.
import { GATEWAY_SIGNPOSTS, PRIVATE_WORLDS, WORLDS } from './config.js';
import { createSpaceCalls, readSpaceUri } from './spaces.js';
import { readWorldRecord } from './worlds.js';
import { readCw, findGateways, nameGateways, readNamedGateways } from './portals.js';
import { rawCid } from './tables/pinned.js';

const MAX_DOORS = 12;

/** The plain words (D2-1, D2-3). */
export const LEADS_WORDS = Object.freeze({
  publicToPrivate: 'A public world can’t lead into a private one. Make a public copy of that world first, or link from a private world.',
  notYours: 'You can only link to your own private worlds.',
  seen: 'Anyone who can open this world will see this gateway, even if they can’t open where it leads.',
});

/** A copy's gateways keep their names but lead nowhere: copies carry no gateway links, as before (D2-4). */
export const GATES_UNLINKED = 'Its gateways lead nowhere until you link them.';

/** The space a private world's record is in (its at:space/… record address, or loadPrivateWorld's info). → address or null. */
export function spaceOfWorld(w) {
  const r = readSpaceUri(w && w.uri);
  return r && r.spaceType === PRIVATE_WORLDS.space ? r.space : null;
}

/** Does a list of destinations name a private world anywhere (or any at:space/… address)? For public signposts: never. */
export function namesPrivate(to) {
  return (Array.isArray(to) ? to : []).some((d) => d && typeof d === 'object'
    && (d.privateWorld !== undefined || Object.values(d).some((v) => typeof v === 'string' && /^at:space\//i.test(v.trim()))));
}

/** A destination for one of your own private worlds (D2-2): { privateWorld, entrance? }. Throws for anyone else's. */
export function privateDestination({ uri, entrance = null, owner }) {
  const r = readSpaceUri(uri);
  if (!r || r.spaceType !== PRIVATE_WORLDS.space || r.collection !== WORLDS.collection || r.author !== r.authority) throw new Error("That isn't a private world.");
  if (r.authority !== owner) throw new Error(LEADS_WORDS.notYours);
  return { privateWorld: uri, ...(entrance ? { entrance } : {}) };
}

/**
 * What a link pasted into "Leads to…" (or a world picked there) means for this gateway (D2-3).
 * t: parseTarget's answer; text: what was pasted; fromPrivate: the gateway's own world is private; did: its builder.
 * → { use: 'private' } (one of your own private worlds: go on), { use: 'other' } (a public world or a tile, or something
 * else for the caller to judge), or { refuse: words }.
 */
export function judgeLink({ t, text = '', fromPrivate, did }) {
  const privateish = (t && t.ok && t.kind === 'private-world') || /at(?::|%3A)space(?:\/|%2F)/i.test(String(text));
  if (!privateish) return { use: 'other' };
  if (!fromPrivate) return { refuse: LEADS_WORDS.publicToPrivate };
  if (!t || !t.ok || t.kind !== 'private-world') return { refuse: (t && t.reason) || "That private address isn't one Raku can read." };
  if (t.authority !== did) return { refuse: LEADS_WORDS.notYours };
  return { use: 'private' };
}

/**
 * The calls for one private world's signposts. w: the open world (loadPrivateWorld's info: did is the builder's,
 * sharedWith the friend's account when a friend opened it) or { did, uri } for the builder. friendCalls: private-worlds.js'
 * (handed in, so this module stays free of lex-space). → { space, read(key), write(key, to, before) } (write: the builder only).
 */
export async function signpostCalls({ auth, w, friendCalls = null }) {
  const space = spaceOfWorld(w);
  if (!space) throw new Error('Not a private world.');
  const calls = w.sharedWith
    ? await friendCalls({ auth, did: w.sharedWith, target: { space } })
    : createSpaceCalls(auth, w.did);
  return {
    space,
    /** → { state: 'open' | 'dormant' | 'error', note, to, value } (missing: dormant) */
    async read(key) {
      let rec;
      try { rec = await calls.getRecord({ space, collection: GATEWAY_SIGNPOSTS, rkey: key }); } catch (err) {
        if (err && err.error === 'RecordNotFound') return { state: 'dormant', note: '', to: [], value: null };
        return { state: 'error', note: '', to: [], value: null, error: err };
      }
      const v = (rec && rec.value) || {};
      const to = Array.isArray(v.to) ? v.to.slice(0, MAX_DOORS).filter((d) => d && typeof d === 'object') : [];
      const note = typeof v.note === 'string' ? v.note.slice(0, 300) : '';
      return { state: to.length ? 'open' : 'dormant', note, to, value: v };
    },
    /** Writes the signpost into the world's own space (the builder's sign-in). Every private destination must be the
     *  builder's own (D2-3). → { uri, cid } */
    async write(key, to, before = null) {
      if (w.sharedWith) throw new Error('Only its builder can change where its gateways lead.');
      for (const d of to) if (d && d.privateWorld !== undefined) privateDestination({ uri: d.privateWorld, entrance: d.entrance, owner: w.did });
      const record = { ...(before || {}), $type: GATEWAY_SIGNPOSTS, to, updatedAt: new Date().toISOString() };
      return calls.putRecord({ space, collection: GATEWAY_SIGNPOSTS, rkey: key, record });
    },
  };
}

/**
 * One of your own private worlds, for "Leads to…": its record from its space, its title and its gateways' names (its
 * record's, or for a world saved before round 9, its file's in the shared order). target: parseTarget's 'private-world'.
 * → { title, gates: { gateways, lastGateway, named } }; throws when it can't be read.
 */
export async function ownPrivateWorldGates({ auth, did, target }) {
  const calls = createSpaceCalls(auth, did);
  const rec = await calls.getRecord({ space: target.space, collection: WORLDS.collection, rkey: target.rkey });
  const r = readWorldRecord(rec && rec.value);
  if (!r.world) throw new Error("That world can't be opened in Raku.");
  const gates = await privateNamedGateways({ calls, space: target.space, value: rec.value });
  return { title: r.world.title, gates };
}

/** A private world's gateways with their names (as gateway-pages.js namedGatewaysOf does for public ones), its file read
 *  from its space when its record has no names yet. calls: createSpaceCalls'. → { gateways, lastGateway, named } */
export async function privateNamedGateways({ calls, space, value }) {
  const before = readNamedGateways(value);
  if (before.named) return before;
  const r = readWorldRecord(value);
  if (!r.world) throw new Error("This world can't be opened here.");
  const bytes = await calls.getBlob({ space, cid: r.world.file.cid, maxBytes: WORLDS.maxBytes });
  if ((await rawCid(bytes)) !== r.world.file.cid) throw new Error("The world's file couldn't be read.");
  const cw = await readCw(bytes);
  if (!cw) throw new Error("The world's file couldn't be read.");
  return { ...nameGateways(findGateways(cw)), named: false };
}

/**
 * Where a trip through a private world's gateway goes in the tab (D2-6): the destination's own address (there is no
 * public way address for a private signpost), with the arrival gateway kept beside it in the tab's history for Back and
 * Forward (Reload opens the world at its start point). door: a usable door (ways.js). from: { exit, world }.
 * → { uri, state } or null for a door it can't go to.
 */
export function tripTo(door, from) {
  if (!door || door.broken) return null;
  const arrive = door.entrance || null;
  if (door.privateWorld) return { uri: door.privateWorld, state: { from, arrive } };
  if (door.world) return { uri: door.world, state: { from, arrive, door } };
  if (door.tile) return { uri: door.tile, state: { from, arrive } };
  return null;
}

/** The arrival a place in a tab's history keeps (tripTo's state), when going to it or Forward again; never on Reload. */
export function keptArrival(state, moved, fresh) {
  if (fresh || !state || !state.arrive || (moved !== 'go' && moved !== 'forward')) return null;
  return { entrance: state.arrive };
}
