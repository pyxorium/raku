// Signed videos (S2PA; claude/s2pa-video-plan.md): the check of a one-second piece's signature and whose it is, by the
// signer's PLC history. Since Dec 1 2026 this lives in renderer-host (pyxorium/renderer-host, src/s2pa.js), shared with the
// blog's video player (claude/renderer-host-module-plan.md, RH2); Raku's tests import it from here as before.
export * from 'renderer-host/s2pa.js';
