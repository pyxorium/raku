// Block-building tiles (Thunderbird Blocks first; claude/classicube-round7-notes.md, R1 to R3): their "blocks"
// messages, in the loaders' envelope, as the tile's tile-host.js describes them (the shared layer, CC6, so the name is
// neutral, not branded):
//
//   tile → Raku   tiles-protocol-up-blocks-payload     { kind: "hello", v: 1 }                when it loads
//   Raku → tile   tiles-protocol-down-blocks-payload   { kind: "welcome", v: 1, host: "raku", worlds: true, world? }
//                 (world: { name, bytes }, a saved world the tab opened: the tile starts in it; step 4)
//   tile → Raku   world-saved { name, bytes, size: { x, y, z }, poster? }   each world the player saves in the game
//   tile → Raku   (net-open, net-send, net-close: only after a welcome that offers a server)
//
// Raku answers the hello with who it is (the tile then leaves out its "Open in Raku" line) and recognises every
// blocks message, so none of them is logged on the tab's Messages panel (its pill sat over the game's corner).
// Since worlds as records (stage 3, Dec 2026) the welcome says worlds: true, and app.js offers each saved world to the
// player's account (worlds.js, world-save-ui.js). Connections come later; until then net-* is quietly let go.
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

/** Raku's welcome: who the host is, whether it keeps the worlds a tile hands it (since stage 3: yes), and the world to
 *  start in when the tab opened one (step 4: { name, bytes }, the .cw file as it is; the tile writes it under that name). */
export function welcomeMessage({ worlds = true, world = null } = {}) {
  const payload = { kind: 'welcome', v: 1, host: 'raku', worlds: !!worlds };
  if (world && typeof world.name === 'string' && world.bytes) payload.world = { name: world.name, bytes: world.bytes };
  return { action: BLOCKS_DOWN, payload };
}

/** What Raku sends back for a block tile's message: the welcome for a hello, otherwise nothing (world-saved is app.js's). → message | null */
export function answerBlocks(payload) {
  if (payload && payload.kind === 'hello') return welcomeMessage();
  return null;
}
