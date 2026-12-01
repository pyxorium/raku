// Fetching from strangers' servers, carefully: https only, public hosts only, no cookies or referrer, a time and a size
// limit on every request. Since Dec 1 2026 this lives in renderer-host (pyxorium/renderer-host, src/net.js), shared with
// the blog's video player (claude/renderer-host-module-plan.md); Raku's files and tests import it from here as before.
export * from 'renderer-host/net.js';
