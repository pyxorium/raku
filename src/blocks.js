// Block-building tiles (Thunderbird Blocks first; claude/classicube-round7-notes.md, R1 to R3): their "blocks"
// messages, in the loaders' envelope, as the tile's tile-host.js describes them (the shared layer, CC6, so the name is
// neutral, not branded):
//
//   tile → Raku   tiles-protocol-up-blocks-payload     { kind: "hello", v: 1 }                when it loads
//   Raku → tile   tiles-protocol-down-blocks-payload   { kind: "welcome", v: 1, host: "raku", worlds: true, world?, pack? }
//                 (world: { name, bytes, pack?, uri?, arrive? }, a saved world the tab opened: the tile starts in it, in the
//                 pack it names; pack: the pack the player chose last in this browser, round 8's B4; the world's own wins;
//                 round 9: uri, the world's address, and arrive, the gateway a traveller comes through)
//   (round 9's gateway messages: portals.js)
//   tile → Raku   world-saved { name, bytes, size: { x, y, z }, poster?, pack? }   each world the player saves in the game
//   tile → Raku   pack-chosen { pack }   the player picked a pack in the game ('storybook', 'winter'; null: their own)
//   tile → Raku   (net-open, net-send, net-close: only after a welcome that offers a server)
//
// Raku answers the hello with who it is (the tile then leaves out its "Open in Raku" line) and recognises every
// blocks message, so none of them is logged on the tab's Messages panel (its pill sat over the game's corner).
// Since worlds as records (stage 3, Dec 2026) the welcome says worlds: true, and app.js offers each saved world to the
// player's account (worlds.js, world-save-ui.js). Connections come later; until then net-* is quietly let go.
// Packs (Thunderbird Blocks round 8, B4): a tile's own storage starts empty on every load in Raku, so Raku keeps the
// pack the player chose last (createPackMemory, in this browser) and hands it back in the welcome.
//
// No DOM here (tested in Node); app.js sends the answers.

export const BLOCKS_UP = 'tiles-protocol-up-blocks-payload';
export const BLOCKS_DOWN = 'tiles-protocol-down-blocks-payload';

/** A block tile's message → its payload { kind, … }, or null when it isn't one. */
export function readBlocksMessage(d) {
  if (!d || d.action !== BLOCKS_UP) return null;
  const p = d.payload;
  if (!p || typeof p !== 'object' || Array.isArray(p) || typeof p.kind !== 'string') return null;
  return p;
}

/** A pack's name as a tile gives it or a record holds it: short, lower case ('storybook', 'winter'), or null. Raku
 *  doesn't keep a list: a tile ignores a name it doesn't have (the shared layer, CC6). */
export function packName(v) {
  return typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(v) ? v : null;
}

/** Raku's welcome: who the host is, whether it keeps the worlds a tile hands it (since stage 3: yes), the world to
 *  start in when the tab opened one (step 4: { name, bytes }, the .cw file as it is; the tile writes it under that name;
 *  round 8: with the pack the world names), and the pack the player chose last (round 8, B4). In a room (building
 *  together, BT6, BT22): the player's name as the room shows it, shortened (roomPlayer), whether it's a signed-in
 *  handle (white) or typed (grey), and the Builder they picked last in this browser. */
export function welcomeMessage({ worlds = true, world = null, pack = null, player = null, builder = null } = {}) {
  const payload = { kind: 'welcome', v: 1, host: 'raku', worlds: !!worlds };
  if (player && typeof player.username === 'string' && player.username) {
    payload.username = player.username;
    payload.signedIn = player.signedIn === true;
  }
  if (builderNumber(builder)) payload.builder = builder;
  if (world && typeof world.name === 'string' && world.bytes) {
    payload.world = { name: world.name, bytes: world.bytes };
    if (packName(world.pack)) payload.world.pack = world.pack;
    // round 9: the world's address (a record) and the gateway a traveller arrives through ({ box, axis })
    if (typeof world.uri === 'string') payload.world.uri = world.uri;
    if (world.arrive && world.arrive.box) payload.world.arrive = { box: world.arrive.box, axis: world.arrive.axis };
  }
  if (packName(pack)) payload.pack = pack;
  return { action: BLOCKS_DOWN, payload };
}

/** A pack-chosen message → { pack: name | null } (null: a pack of the player's own), or null when it isn't one. */
export function readPackChosen(p) {
  if (!p || p.kind !== 'pack-chosen' || !('pack' in p)) return null;
  if (p.pack === null) return { pack: null };
  const pack = packName(p.pack);
  return pack ? { pack } : null;
}

/** The pack the player chose last, in this browser (round 8, B4: per browser, not per account; one for every block
 *  tile, which ignores a name it doesn't have). A pack of their own (null) forgets it: the game's own default then. */
export function createPackMemory({ storage = null, key = 'raku-blocks-pack' } = {}) {
  let memory = null;                                        // this visit's, when the browser keeps nothing
  return {
    get() {
      try { const v = storage?.getItem(key); if (v != null) return packName(v); } catch { /* fine */ }
      return memory;
    },
    set(pack) {
      memory = packName(pack);
      try { if (memory) storage?.setItem(key, memory); else storage?.removeItem(key); } catch { /* fine: this visit only */ }
    },
  };
}

/** What Raku sends back for a block tile's message: the welcome for a hello, otherwise nothing (world-saved and
 *  pack-chosen are app.js's). → message | null */
export function answerBlocks(payload, { pack = null } = {}) {
  if (payload && payload.kind === 'hello') return welcomeMessage({ pack });
  return null;
}

// ---------- building together in a room (claude/blocks-multiplayer-plan.md, BT3 to BT10, BT22, BT26, BT27) ----------
// In a Raku room a Blocks tile opened for everyone talks to Raku through the room page (rooms-lab's tileTalk), as in a
// tab: the welcome (with the person's room name, BT6), the Builder they picked (remembered per browser, BT12), saving
// through their own account (the same sheet), and the session's messages (room-blocks.js). Nothing here crosses between
// computers: copies of the tile talk to each other through the room's live channel, not through Raku.

export const NAME_MAX = 16;            // ClassiCube's longest player name
export const BUILDERS = 6;             // the Builders that ship in the tile (BT12)
export const builderNumber = (b) => (Number.isInteger(b) && b >= 1 && b <= BUILDERS ? b : null);

/** BT6: the name a player shows in the game, from the room's own: a signed-in handle's first part (`sam` from
 *  `@sam.bsky.social`), or the typed name; letters, digits, `_` and `.` only, at most 16. → { username, signedIn } */
export function roomPlayer(person) {
  const signedIn = !!(person && person.verified);
  let name = String((person && person.name) || '').trim();
  if (signedIn) name = name.replace(/^@/, '').split('.')[0];
  name = name.replace(/[^A-Za-z0-9_.\s]/g, '').trim().replace(/\s+/g, '_').slice(0, NAME_MAX);
  return { username: name || 'Builder', signedIn };
}
/** A world's author as a name in the game ("Robin" from robin.berjon.com): a handle's first part, else "its owner". */
export function ownerName(handle) {
  const h = typeof handle === 'string' && !handle.startsWith('did:') ? handle.split('.')[0] : '';
  return h ? h.slice(0, NAME_MAX) : 'its owner';
}

/** The Builder a player picked last (BT12, BT22), in this browser (as the pack, round 8's B4). */
export function createBuilderMemory({ storage = null, key = 'raku-blocks-builder' } = {}) {
  let memory = null;
  return {
    get() {
      try { const v = Number(storage?.getItem(key)); if (builderNumber(v)) return v; } catch { /* fine */ }
      return memory;
    },
    set(b) {
      if (!builderNumber(b)) return;
      memory = b;
      try { storage?.setItem(key, String(b)); } catch { /* fine: this visit only */ }
    },
  };
}
/** builder-picked { builder } → 1 to 6, or null. */
export const readBuilderPicked = (p) => (p && p.kind === 'builder-picked' ? builderNumber(p.builder) : null);

const WORLD_URI = /^at:\/\/(did:[a-z]+:[A-Za-z0-9._:%-]{1,200})\/cafe\.thunderbird\.blocks\.world\/([A-Za-z0-9._~:-]{1,512})$/;
/** A block world's address as Raku hands it out (by DID) → { uri, did, rkey }, or null. */
export function readWorldUri(uri) {
  const m = typeof uri === 'string' && uri.length <= 600 ? WORLD_URI.exec(uri) : null;
  return m ? { uri, did: m[1], rkey: m[2] } : null;
}
const cleanLine = (t, max) => String(t || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/** session-saved { uri, title, who, signed }: someone saved the session's world in place (BT26). → fields or null. */
export function readSessionSaved(p) {
  if (!p || p.kind !== 'session-saved') return null;
  const w = readWorldUri(p.uri);
  if (!w) return null;
  return { uri: w.uri, did: w.did, rkey: w.rkey, title: cleanLine(p.title, 64) || 'a world', who: cleanLine(p.who, NAME_MAX) || 'Someone', signed: p.signed === true };
}
/** session-state { in } → true / false, or null. */
export const readSessionState = (p) => (p && p.kind === 'session-state' && typeof p.in === 'boolean' ? p.in : null);

const down = (payload) => ({ action: BLOCKS_DOWN, payload });
/** The world just saved was written to a record (BT26): inPlace when it updated the record the world came from. */
export const worldRecordedMessage = ({ uri, title, inPlace }) => down({ kind: 'world-recorded', uri, title: cleanLine(title, 64), inPlace: inPlace === true });
export const savedQuietlyMessage = (ok) => down({ kind: 'saved-quietly', ok: ok === true });
/** Where the session's owner's gateway trip goes (BT10): a world's address, its title, the gateway arrived through. */
export function sessionTripMessage({ uri, name, arrive = null }) {
  const payload = { kind: 'session-trip', uri, name: cleanLine(name, 64) };
  if (arrive && arrive.box) payload.arrive = { box: arrive.box, axis: arrive.axis };
  return down(payload);
}
/** The session's next world, fetched by this person's own Raku (BT2, BT10), with a note for arriving (or none). */
export function worldFetchedMessage({ uri, name, bytes, pack = null, note = null }) {
  const payload = { kind: 'world-fetched', uri, name, bytes };
  if (packName(pack)) payload.pack = pack;
  if (note) payload.note = cleanLine(note, 120);
  return down(payload);
}
export const worldFetchFailedMessage = (uri) => down({ kind: 'world-fetch-failed', uri });

export const ROOM_NOTES = Object.freeze({
  // BT10: a gateway to anything but a block world can't take a room's card along
  otherTile: 'This gateway leads to another tile: it opens in a Raku tab.',
  // a gateway with several doors (Pick a door) needs the screen between places, which a room's card doesn't have
  severalDoors: 'This gateway has more than one door: open the world in a Raku tab to pick one.',
  // walking into a gateway alone in a room: worlds travel in tabs (as in posts)
  alone: 'Open this world in a Raku tab to travel through its gateways.',
  // BT10: an all-rights-reserved world whose owner isn't in the room
  noSave: (owner) => `You can build here, but only ${owner} can save this world.`,
});
