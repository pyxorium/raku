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
 *  round 8: with the pack the world names), and the pack the player chose last (round 8, B4). */
export function welcomeMessage({ worlds = true, world = null, pack = null } = {}) {
  const payload = { kind: 'welcome', v: 1, host: 'raku', worlds: !!worlds };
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
