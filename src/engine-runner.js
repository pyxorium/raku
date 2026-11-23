// Checking a saved game with the game's own engine (claude/prism-tile-plan.md, P3, P7): the first time a host runs a
// tile's wasm. For a game whose GAME_SAVES entry has an `engine` (Prism), before anyone is asked to save:
//   1. the engine file the running version of the tile lists (manifest.resources[engine.path]) must be one of the
//      game's approved engines, by CID (P7: approving means approving one exact engine; a rules change means a new
//      engine and a Raku update);
//   2. its bytes come from the tile's account (the same file store the tile loaded from), at most engine.maxBytes, and
//      must hash to that CID (CIDv1, raw, sha-256);
//   3. they run in a worker of their own (engine-worker.js) with a time limit: no imports, a memory cap, the record's
//      moves replayed and compared with its board and score (P6);
//   4. the record Raku writes gains `engine`: the CID it was checked with.
// No DOM; tested in Node (test/prism-saves.test.mjs) with stand-in workers.

import { base32Lower } from './tile-file.js';

/** A blob entry's CID in a tile's manifest ({ src: { $link } } or { src: { ref: { $link } } }), or null. */
function cidOf(entry) {
  const src = entry && entry.src;
  const cid = src && (src.$link || (src.ref && src.ref.$link));
  return typeof cid === 'string' ? cid : null;
}

/** The CID (v1, raw, sha-256, base32) of these bytes. */
export async function rawCid(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', u8));
  const out = new Uint8Array(4 + digest.length);
  out.set([0x01, 0x55, 0x12, 0x20]);
  out.set(digest, 4);
  return `b${base32Lower(out)}`;
}

/**
 * The engine's bytes for the tile running, checked. source: { did, pds, manifest } (the version running). → { cid, bytes }
 * or { problem, error } (error: 'not-allowed' when the tile runs an engine Raku hasn't approved; 'failed' when the file
 * couldn't be fetched; 'invalid' when its bytes don't match).
 */
export async function fetchEngine(engine, source, { files }) {
  const entry = source && source.manifest && source.manifest.resources && source.manifest.resources[engine.path];
  const cid = cidOf(entry);
  if (!cid) return { problem: `the tile lists no ${engine.path}`, error: 'not-allowed' };
  if (!engine.approved.includes(cid)) return { problem: `its engine (${cid}) isn't one Raku has approved`, error: 'not-allowed' };
  let buf;
  try { buf = await files.get(source.pds, source.did, cid, { left: engine.maxBytes }); } catch { buf = null; }
  if (!buf) return { problem: "couldn't fetch the engine", error: 'failed' };
  const bytes = new Uint8Array(buf);
  if (bytes.byteLength > engine.maxBytes) return { problem: 'the engine is too big', error: 'invalid' };
  if ((await rawCid(bytes)) !== cid) return { problem: "the engine's bytes don't match its CID", error: 'invalid' };
  return { cid, bytes };
}

/**
 * Runs the check in a fresh worker, ended afterwards (or after timeoutMs: an engine that never finishes is refused).
 * → { ok: true } or { ok: false, problem }.
 */
export function runInWorker({ makeWorker, game, bytes, record, timeoutMs }) {
  let worker;
  try { worker = makeWorker(); } catch { return Promise.resolve({ ok: false, problem: "couldn't start the engine" }); }
  return new Promise((resolve) => {
    let done = false;
    const end = (r) => { if (done) return; done = true; clearTimeout(timer); try { worker.terminate(); } catch { /* gone */ } resolve(r); };
    const timer = setTimeout(() => end({ ok: false, problem: 'the engine took too long' }), timeoutMs);
    worker.onmessage = (ev) => {
      const d = ev.data || {};
      end(d.ok === true ? { ok: true } : { ok: false, problem: String(d.problem || 'the engine said no') });
    };
    worker.onerror = () => end({ ok: false, problem: 'the engine failed' });
    const copy = bytes.slice();
    try { worker.postMessage({ id: 1, game, bytes: copy.buffer, record }, [copy.buffer]); } catch { end({ ok: false, problem: "couldn't start the engine" }); }
  });
}

/**
 * A decided record (game-saves.js decideWrite) checked with the game's engine. → { record } (with engine: the CID) or
 * { problem, error }. Games without an engine pass straight through.
 */
export async function checkWithEngine(game, record, source, { files, makeWorker }) {
  if (!game.engine) return { record };
  const got = await fetchEngine(game.engine, source, { files });
  if (!got.bytes) return got;
  const r = await runInWorker({ makeWorker, game: game.id, bytes: got.bytes, record, timeoutMs: game.engine.timeoutMs });
  if (!r.ok) return { problem: r.problem, error: 'invalid' };
  // engine goes after game, as the lexicon lists it
  const { $type, game: g, ...rest } = record;
  return { record: { $type, game: g, engine: got.cid, ...rest } };
}
