// The pinned loader for tables and renderer tiles: loads a tile, but only the exact versions on Raku's approved list
// (config.js TABLES and RENDERERS: each tile's address and record CID; decided Oct 17: tables only for the owner's
// approved list, pinned by CID, re-approved after a republish), and checks every file against its content address.
// Since Dec 1 2026 the loader itself lives in renderer-host (pyxorium/renderer-host, src/pinned.js), shared with the
// blog's video player (claude/renderer-host-module-plan.md); here Raku hands it its own collection and limits.

import { createPinnedLoader as pinnedLoader } from 'renderer-host/pinned.js';
import { COLLECTION, LIMITS } from '../config.js';

export { rawCid, TileChanged } from 'renderer-host/pinned.js';

// Tile: @dasl/tile-loader's Tile class, passed in (so this file runs in Node for the tests).
export function createPinnedLoader(options) {
  return pinnedLoader({ collection: COLLECTION, limits: LIMITS, ...options });
}
