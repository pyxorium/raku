// Copying one of your own tiles to another of your accounts (claude/raku-copy-tile-plan.md, Dec 15 2026; the Wheel's
// first tool). No DOM: the Wheel's page draws it, this does the work.
//
// Started from the owner's copy-tile.mjs (Dec 14), which copied four tiles from Bluesky-hosted accounts to pyxarium.com on
// Eurosky when Colibri stopped showing tiles from Bluesky's servers. The same steps, with Raku's checks on top:
//   1. the tile's record (read already, public);
//   2. every file it names, once each (anywhere in the record, not only the tile's own files);
//   3. each file's bytes from the source account (Raku's kept files first; else sync.getBlob, redirects followed), checked
//      against its address (CID), not only its size;
//   4. uploaded to the target account with the record's type; the server's reference must come back at the same address;
//   5. the record written to the target: the same record, each file pointing at the target's upload, a fresh createdAt,
//      nothing pointing back. If a server recorded a file's type differently, the tile's manifest address is worked out
//      again (as placeTestTile does), and the result says so;
//   6. read back and compared, when a reader is given.
// A failure leaves the files already uploaded in `uploaded` (on the error), so trying again carries on from the failed file.
// Uploaded files with no record are harmless: the server clears unused files by itself.

import { COLLECTION, LIMITS } from './config.js';
import { describeTile, blobCidOf } from './tiles.js';
import { rawCid } from './tile-save.js';
import { manifestCid } from './private-tiles.js';
import { SignInNeeded } from './auth.js';

// Plain words only: no CIDs on screen (owner, Dec 15).
export const COPY_TILE_WORDS = Object.freeze({
  notATile: 'This record isn’t a tile Raku can copy.',
  notYours: 'Raku copies only tiles from your own accounts.',
  same: 'Choose a different account to copy to: this tile is already in this one.',
  tooBig: 'This tile is too large to copy.',
  permission: 'Copying tiles needs one more permission on this account: writing the tile and uploading its files. Your account server asks in a small window.',
  read: (name, from) => `Couldn’t read “${name}” from @${from}’s server.`,
  changed: (name) => `“${name}” didn’t match what the tile says it is, so nothing more was copied.`,
  upload: (name, to) => `@${to}’s server didn’t accept “${name}”.`,
  storedDifferently: (name, to) => `@${to}’s server stored “${name}” differently, so the copy stopped.`,
  write: (to) => `The files are copied, but @${to}’s server didn’t accept the tile itself.`,
  stopped: 'Copying stopped.',
  leftOver: 'The files copied so far aren’t part of any tile yet. They’re harmless, and the server clears unused files on its own.',
  newVersion: (to) => `@${to}’s server recorded a file’s type differently, so the copy is a new version of the tile.`,
  notChecked: 'The copy was made, but Raku couldn’t read it back to check it.',
});

export class CopyTileError extends Error {
  /** code: 'not-a-tile' | 'not-yours' | 'same' | 'too-big' | 'permission' | 'read' | 'changed' | 'upload' | 'stored-differently'
   *  | 'write' | 'stopped' | 'signed-out'. file: the file it stopped at ({ cid, name }), if any. uploaded: Map cid → ref. */
  constructor(code, message, { file = null, uploaded = null } = {}) {
    super(message);
    this.code = code;
    this.file = file;
    this.uploaded = uploaded;
    this.retryable = ['read', 'upload', 'write', 'stopped'].includes(code);
  }
}

const isBlobRef = (o) => !!o && typeof o === 'object' && o.$type === 'blob' && typeof o.ref?.$link === 'string';

/** Every file reference anywhere in a record's value, once per address, in the order met: [{ cid, ref }]. */
export function blobRefs(value) {
  const out = new Map();
  const seen = new Set();
  (function walk(o, depth) {
    if (!o || typeof o !== 'object' || depth > 64 || seen.has(o)) return;
    seen.add(o);
    if (isBlobRef(o)) { if (!out.has(o.ref.$link)) out.set(o.ref.$link, o); return; }
    for (const v of Array.isArray(o) ? o : Object.values(o)) walk(v, depth + 1);
  })(value, 0);
  return [...out].map(([cid, ref]) => ({ cid, ref }));
}

/** A short name for a file, for the progress list: its path in the tile ("/", "/game.wasm"), else "a picture". */
function fileName(manifest, cid) {
  for (const [path, entry] of Object.entries(manifest?.resources || {})) if (blobCidOf(entry) === cid) return path === '/' ? 'the page (/)' : path;
  return 'a picture';
}

/**
 * What copying this tile involves. record: { uri, cid, value } (a getRecord answer). → { name, author (the DID in the
 * address), rkey, files: [{ cid, name, size, type }], totalBytes }. Throws CopyTileError 'not-a-tile' / 'too-big'.
 */
export function copyPlan(record, limits = LIMITS) {
  const m = /^at:\/\/(did:[a-z]+:[A-Za-z0-9._:%-]+)\/([^/]+)\/([^/]+)$/.exec(String(record?.uri || ''));
  if (!m || m[2] !== COLLECTION) throw new CopyTileError('not-a-tile', COPY_TILE_WORDS.notATile);
  const d = describeTile(record);
  if (!d.ok) throw new CopyTileError('not-a-tile', COPY_TILE_WORDS.notATile);
  const files = blobRefs(record.value).map(({ cid, ref }) => ({
    cid, name: fileName(d.manifest, cid),
    size: Number.isFinite(Number(ref.size)) && Number(ref.size) >= 0 ? Number(ref.size) : null,
    type: typeof ref.mimeType === 'string' && ref.mimeType ? ref.mimeType : 'application/octet-stream',
  }));
  if (!files.length) throw new CopyTileError('not-a-tile', COPY_TILE_WORDS.notATile);
  const totalBytes = files.reduce((n, f) => n + (f.size || 0), 0);
  if (totalBytes > limits.maxBytes) throw new CopyTileError('too-big', COPY_TILE_WORDS.tooBig);
  return { name: d.name, author: m[1], rkey: m[3], files, totalBytes };
}

const fileSet = (value) => blobRefs(value).map((b) => b.cid).sort().join(' ');

/**
 * Does the target account already have this tile? listTiles(cursor) → { records: [{ uri, value }], cursor } (the target's
 * public ing.dasl.masl records). A match: the same manifest address, or (for a copy whose address was worked out again) the
 * same set of files. → { uri, createdAt } or null. At most `pages` pages; null if they couldn't be read.
 */
export async function findCopy({ record, listTiles, pages = 10 }) {
  const wantCid = typeof record?.value?.cid === 'string' ? record.value.cid : null;
  const wantFiles = fileSet(record?.value);
  let cursor = null;
  try {
    for (let i = 0; i < pages; i++) {
      const got = await listTiles(cursor);
      for (const r of (Array.isArray(got?.records) ? got.records : [])) {
        if (!r || typeof r.uri !== 'string' || !r.value || r.uri === record.uri) continue;
        if ((wantCid && r.value.cid === wantCid) || (wantFiles && fileSet(r.value) === wantFiles)) {
          return { uri: r.uri, createdAt: typeof r.value.createdAt === 'string' ? r.value.createdAt : null };
        }
      }
      cursor = typeof got?.cursor === 'string' && got.cursor ? got.cursor : null;
      if (!cursor) break;
    }
  } catch { return null; }
  return null;
}

/** A file reader over Raku's kept files (createFileStore): an open tile's files come from memory, the rest from the
 *  source's server (sync.getBlob, its redirect followed). → (cid) → Uint8Array or null. */
export function blobReaderFor({ files, pds, did, maxBytes = LIMITS.maxBytes }) {
  const budget = { left: maxBytes };
  return async (cid) => {
    const buf = await files.get(pds, did, cid, budget);
    return buf ? new Uint8Array(buf) : null;
  };
}

const sameRef = (a, b) => a?.ref?.$link === b?.ref?.$link && a?.mimeType === b?.mimeType && Number(a?.size) === Number(b?.size);

/** The record's value with every file reference swapped for the target's (by address). */
function withRefs(value, refs) {
  if (Array.isArray(value)) return value.map((v) => withRefs(v, refs));
  if (!value || typeof value !== 'object') return value;
  if (isBlobRef(value)) return refs.get(value.ref.$link) || value;
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = withRefs(v, refs);
  return out;
}

/**
 * Copies a tile. record: { uri, cid, value }. from: { did, handle } (the tile's own account: must be its author). to:
 * { did, handle } (another of your accounts, signed in here, with coversTileCopy). auth: Raku's (uploadBlob, createRecord,
 * coversTileCopy). readBlob(cid) → Uint8Array | null (blobReaderFor). readBack(uri) → value | null, optional.
 * uploaded: a Map cid → ref from an earlier try (carries on). signal: an AbortSignal (Stop), checked between files.
 * onProgress({ index, total, file, status: 'reading' | 'uploading' | 'done', doneBytes, totalBytes }).
 * → { uri, cid, name, newVersion, checked }. Throws CopyTileError (its `uploaded` holds what's already up).
 */
export async function copyTile({ record, from, to, auth, readBlob, readBack = null, uploaded = new Map(), signal = null, onProgress = () => {}, now = () => new Date().toISOString(), limits = LIMITS }) {
  const plan = copyPlan(record, limits);
  if (!from?.did || from.did !== plan.author) throw new CopyTileError('not-yours', COPY_TILE_WORDS.notYours);
  if (!to?.did || to.did === from.did) throw new CopyTileError('same', COPY_TILE_WORDS.same);
  if (!auth.coversTileCopy(to.did)) throw new CopyTileError('permission', COPY_TILE_WORDS.permission);
  const toName = to.handle || to.did;
  const fromName = from.handle || from.did;
  const fail = (code, message, file) => new CopyTileError(code, message, { file: file ? { cid: file.cid, name: file.name } : null, uploaded });

  // the files, in order; those already up (an earlier try) are counted and skipped
  let doneBytes = 0;
  const total = plan.files.length;
  for (let i = 0; i < total; i++) {
    const file = plan.files[i];
    const tell = (status) => onProgress({ index: i + 1, total, file: { name: file.name, size: file.size }, status, doneBytes, totalBytes: plan.totalBytes });
    if (uploaded.has(file.cid)) { doneBytes += file.size || 0; tell('done'); continue; }
    if (signal?.aborted) throw fail('stopped', COPY_TILE_WORDS.stopped, file);
    tell('reading');
    let bytes = null;
    try { bytes = await readBlob(file.cid); } catch { bytes = null; }
    if (!bytes) throw fail('read', COPY_TILE_WORDS.read(file.name, fromName), file);
    if ((await rawCid(bytes)) !== file.cid) throw fail('changed', COPY_TILE_WORDS.changed(file.name), file);
    if (signal?.aborted) throw fail('stopped', COPY_TILE_WORDS.stopped, file);
    tell('uploading');
    let ref;
    try { ref = await auth.uploadBlob(to.did, bytes, file.type); } catch (err) {
      if (err instanceof SignInNeeded) throw new CopyTileError('signed-out', `@${toName} needs to sign in again.`, { file, uploaded });
      if (err && err.code === 'upload-scope') throw fail('permission', COPY_TILE_WORDS.permission, file);
      throw fail('upload', COPY_TILE_WORDS.upload(file.name, toName), file);
    }
    if (!isBlobRef(ref) || ref.ref.$link !== file.cid) throw fail('stored-differently', COPY_TILE_WORDS.storedDifferently(file.name, toName), file);
    uploaded.set(file.cid, ref);
    doneBytes += file.size || bytes.byteLength;
    tell('done');
  }

  // the record: the same, each file pointing at the target's upload; the manifest address worked out again only if a
  // reference changed; a fresh createdAt; nothing pointing back
  const originals = new Map(blobRefs(record.value).map((b) => [b.cid, b.ref]));
  const newVersion = [...originals].some(([cid, ref]) => !sameRef(ref, uploaded.get(cid)));
  const value = withRefs(record.value, uploaded);
  value.$type = COLLECTION;
  if (newVersion && typeof record.value.cid === 'string') value.cid = await manifestCid(value.tile);
  value.createdAt = now();
  if (signal?.aborted) throw fail('stopped', COPY_TILE_WORDS.stopped, null);
  let wrote;
  try { wrote = await auth.createRecord(to.did, { collection: COLLECTION, record: value, validate: false }); } catch (err) {
    if (err instanceof SignInNeeded) throw new CopyTileError('signed-out', `@${toName} needs to sign in again.`, { uploaded });
    if (err && err.code === 'copy-scope') throw new CopyTileError('permission', COPY_TILE_WORDS.permission, { uploaded });
    throw new CopyTileError('write', COPY_TILE_WORDS.write(toName), { uploaded });
  }
  if (!wrote || typeof wrote.uri !== 'string') throw new CopyTileError('write', COPY_TILE_WORDS.write(toName), { uploaded });

  // read back: the same files, the same manifest address (Bluesky hands records back in its own field order)
  let checked = null;
  if (readBack) {
    try {
      const back = await readBack(wrote.uri);
      checked = !!back && back.cid === value.cid && fileSet(back) === fileSet(value) && JSON.stringify(sortKeys(back.tile)) === JSON.stringify(sortKeys(value.tile));
    } catch { checked = false; }
  }
  return { uri: wrote.uri, cid: wrote.cid || null, name: plan.name, newVersion, checked };
}

function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
}
