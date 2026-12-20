// Reads a .tile file off Raku's page (claude/tile-files-plan.md, part 1): the page hands over the file's bytes, this
// worker checks and unpacks them (tile-file.js), and hands back the manifest, the file's bytes with each of its files'
// places in them, and any saved state the file carries (rung 2: { status, data }), or the reason it refused.
// A worker has no access to Raku's page, its sign-in or its storage, so a file built to trip the reader can't reach them.
import { readTileFile } from './tile-file.js';

self.onmessage = async (ev) => {
  const { id, bytes } = ev.data || {};
  const r = await readTileFile(bytes);
  if (!r.ok) { self.postMessage({ id, ok: false, reason: r.reason }); return; }
  // The whole file comes back once (build 3: a file tab keeps it, to save the tile again exactly as it came), and each
  // of the tile's files as its place in it: no second copy of anything.
  const files = [];
  for (const [path, data] of r.files) files.push([path, data.byteOffset, data.length]);
  const whole = bytes instanceof ArrayBuffer ? bytes : null;
  self.postMessage({ id, ok: true, name: r.name, manifest: r.manifest, bytes: whole, files, totalBytes: r.totalBytes, savedFrom: r.savedFrom, state: r.state }, whole ? [whole] : []);
};
