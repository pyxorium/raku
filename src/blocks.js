// Block-building tiles (Thunderbird Blocks first; claude/classicube-round7-notes.md, R1 to R3): their "blocks"
// messages, in the loaders' envelope, as the tile's tile-host.js describes them (the shared layer, CC6, so the name is
// neutral, not branded):
//
//   tile → Raku   tiles-protocol-up-blocks-payload     { kind: "hello", v: 1 }                when it loads
//   Raku → tile   tiles-protocol-down-blocks-payload   { kind: "welcome", v: 1, host: "raku", worlds: false }
//   tile → Raku   (world-saved, net-open, net-send, net-close: only after a welcome that offers worlds or a server)
//
// Raku answers the hello with who it is (the tile then leaves out its "Open in Raku" line) and recognises every
// blocks message, so none of them is logged on the tab's Messages panel (its pill sat over the game's corner).
// Worlds (worlds: true) and connections come later; until then the rest are quietly let go.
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

/** Raku's welcome: who the host is, and whether it keeps the worlds a tile hands it (not yet). */
export function welcomeMessage({ worlds = false } = {}) {
  return { action: BLOCKS_DOWN, payload: { kind: 'welcome', v: 1, host: 'raku', worlds: !!worlds } };
}

/** What Raku sends back for a block tile's message: the welcome for a hello, otherwise nothing. → message | null */
export function answerBlocks(payload) {
  if (payload && payload.kind === 'hello') return welcomeMessage();
  return null;
}
