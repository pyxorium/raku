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
import { checkDeclaration, checkShape, checkHouseRules, essentials, gameFields, sameValue, rulesFor, declaredVersion, RAKU_CEILINGS } from './games/declared-game.js';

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

// ---------- games that declare themselves (claude/contagion-tile-plan.md, CT2, CT6, CT7, CT9, CT12) ----------
// For a game whose GAME_SAVES entry has `declared` (Contagion), before anyone is asked to save:
//   1. the running version's declaration, engine and lexicon copy must be one of the game's approved sets, by their CIDs
//      together (the declaration's CID picks the set; the engine and the lexicon must then be that set's, at the paths
//      the declaration names);
//   2. each file's bytes come from the tile's account, within Raku's size limits, and must hash to its CID;
//   3. the declaration must be one Raku can honour (checkDeclaration: within Raku's ceilings, never wider);
//   4. the record's shape is checked by the lexicon (checkShape), its house rules by the declaration (checkHouseRules);
//   5. the engine is asked the standard question in a worker of its own (standardCheck), within the declaration's limits
//      (themselves within Raku's), and its full result must equal the record's own fields exactly;
//   6. the record Raku writes gains `engine`; the prompt's label and description, and the once-a-day rule, come from the
//      declaration and the engine's answers (rulesFor). A game whose declaration is version 2 (Ship, Captain, and Crew,
//      claude/ship-captain-crew-plan.md, SC16) also gets `declaration`: the CID of the promises it was saved under.


async function fetchChecked(source, entryPath, cid, maxBytes, { files }) {
  let buf;
  try { buf = await files.get(source.pds, source.did, cid, { left: maxBytes }); } catch { buf = null; }
  if (!buf) return { problem: `couldn't fetch ${entryPath}`, error: 'failed' };
  const bytes = new Uint8Array(buf);
  if (bytes.byteLength > maxBytes) return { problem: `${entryPath} is too big`, error: 'invalid' };
  if ((await rawCid(bytes)) !== cid) return { problem: `${entryPath}'s bytes don't match its CID`, error: 'invalid' };
  return { bytes };
}
/**
 * Which of a game's approved sets these files are, by the CIDs a manifest lists, before anything is fetched: a set, or
 * null. The paths are the entry's own (declared.declarationPath, and for version 2 declared.enginePath, lexiconPath).
 */
export function approvedSet(game, manifest) {
  const r = manifest && manifest.resources, d = game && game.declared;
  if (!r || !d || !d.enginePath) return null;
  return d.approved.find((s) => s.declaration === cidOf(r[d.declarationPath]) && s.engine === cidOf(r[d.enginePath]) && s.lexicon === cidOf(r[d.lexiconPath])) || null;
}
const parseJson = (bytes) => { try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { return null; } };

/**
 * The running tile's approved set, fetched and checked. → { cids, declaration, lexicon, engine: bytes } or { problem, error }
 * ('not-allowed' when the tile runs a set Raku hasn't approved; 'failed' when a file couldn't be fetched; 'invalid' when a
 * file's bytes don't match, or the declaration asks for more than Raku allows).
 */
export async function fetchDeclaredSet(game, source, { files, ceilings = RAKU_CEILINGS }) {
  const resources = source && source.manifest && source.manifest.resources;
  if (!resources) return { problem: 'no tile', error: 'not-allowed' };
  const dPath = game.declared.declarationPath;
  const dCid = cidOf(resources[dPath]);
  const set = dCid && game.declared.approved.find((s) => s.declaration === dCid);
  if (!set) return { problem: `its declaration (${dCid || 'none'}) isn't one Raku has approved`, error: 'not-allowed' };
  const d = await fetchChecked(source, dPath, dCid, ceilings.declarationBytes, { files });
  if (!d.bytes) return d;
  const declaration = parseJson(d.bytes);
  const wrong = checkDeclaration(declaration, game, ceilings);
  if (wrong) return { problem: `its declaration asks for more than Raku allows (${wrong})`, error: 'invalid' };
  const eCid = cidOf(resources[declaration.engine.path]);
  if (eCid !== set.engine) return { problem: `its engine (${eCid || 'none'}) isn't the one approved with its declaration`, error: 'not-allowed' };
  const lCid = cidOf(resources[declaration.lexicon.path]);
  if (lCid !== set.lexicon) return { problem: `its lexicon copy (${lCid || 'none'}) isn't the one approved with its declaration`, error: 'not-allowed' };
  const e = await fetchChecked(source, declaration.engine.path, eCid, Math.min(declaration.engine.limits.bytes, ceilings.engineBytes), { files });
  if (!e.bytes) return e;
  const l = await fetchChecked(source, declaration.lexicon.path, lCid, ceilings.lexiconBytes, { files });
  if (!l.bytes) return l;
  const lexicon = parseJson(l.bytes);
  if (!lexicon || lexicon.id !== game.collection) return { problem: 'its lexicon copy is for another record type', error: 'invalid' };
  return { cids: { declaration: dCid, engine: eCid, lexicon: lCid }, declaration, lexicon, engine: e.bytes };
}

/** The engine's limits for a declared game: the declaration's, within Raku's. → { limits, timeoutMs }. */
const engineLimits = (d, ceilings) => ({
  limits: { bytes: Math.min(d.engine.limits.bytes, ceilings.engineBytes), memoryBytes: Math.min(d.engine.limits.memoryBytes, ceilings.engineMemoryBytes) },
  timeoutMs: Math.min(d.engine.limits.milliseconds, ceilings.engineMs),
});

/** The streak question in a worker of its own (SC18). set: fetchDeclaredSet's. days: whole days since 1970; today:
 *  [year, month, day]. → { ok: true, current, longest } or { ok: false, problem }. */
export const askStreak = ({ makeWorker, set, days, today, ceilings = RAKU_CEILINGS }) =>
  askInWorker({ makeWorker, bytes: set.engine, ask: { days, today }, kind: 'streak', ...engineLimits(set.declaration, ceilings) });

/** Asks the engine a standard question (kind: 'standard', a game's check, 'standards', many of them, or 'streak') in a fresh worker, ended afterwards
 *  or after timeoutMs. → the worker's answer. */
export function askInWorker({ makeWorker, bytes, ask, limits, timeoutMs, kind = 'standard' }) {
  let worker;
  try { worker = makeWorker(); } catch { return Promise.resolve({ ok: false, problem: "couldn't start the engine" }); }
  return new Promise((resolve) => {
    let done = false;
    const end = (r) => { if (done) return; done = true; clearTimeout(timer); try { worker.terminate(); } catch { /* gone */ } resolve(r); };
    const timer = setTimeout(() => end({ ok: false, problem: 'the engine took too long' }), timeoutMs);
    worker.onmessage = (ev) => {
      const d = ev.data || {};
      if (d.ok === true && kind === 'streak') { end({ ok: true, current: d.current, longest: d.longest }); return; }
      if (d.ok === true && kind === 'standards') { end({ ok: true, answers: Array.isArray(d.answers) ? d.answers : [] }); return; }
      end(d.ok === true ? { ok: true, result: d.result, label: String(d.label || ''), line: String(d.line || '') } : { ok: false, problem: String(d.problem || 'the engine said no') });
    };
    worker.onerror = () => end({ ok: false, problem: 'the engine failed' });
    const copy = bytes.slice();
    try { worker.postMessage({ id: 1, [kind]: true, bytes: copy.buffer, ask, limits }, [copy.buffer]); } catch { end({ ok: false, problem: "couldn't start the engine" }); }
  });
}

/**
 * A decided record of a declared game (decideWrite), checked with the game's own files. → { record, rules } (record: with
 * engine, the CID; rules: label, describe, oncePer, onceSince, onceTaken for this save) or { problem, error }.
 */
export async function checkDeclared(game, record, source, { files, makeWorker, now = new Date(), ceilings = RAKU_CEILINGS }) {
  const set = await fetchDeclaredSet(game, source, { files, ceilings });
  if (!set.declaration) return set;
  const { declaration: d, lexicon } = set;
  if (JSON.stringify(record).length > d.writes.maxBytes) return { problem: 'the record is bigger than the game declares', error: 'invalid' };
  const shape = checkShape(lexicon, record);
  if (shape) return { problem: `the record doesn't fit the lexicon (${shape})`, error: 'invalid' };
  const house = checkHouseRules(d, record, now);
  if (house) return { problem: `the record breaks the game's house rules (${house})`, error: 'invalid' };
  const ask = essentials(d, lexicon, record);
  if (ask.problem) return { problem: ask.problem, error: 'invalid' };
  const answer = await askInWorker({ makeWorker, bytes: set.engine, ask, ...engineLimits(d, ceilings) });
  if (!answer.ok) return { problem: `the engine says no: ${answer.problem}`, error: 'invalid' };
  const version = declaredVersion(game);
  if (!sameValue(gameFields(record, version), answer.result)) return { problem: "the record doesn't match what its moves give", error: 'invalid' };
  const { $type, game: g, ...rest } = record;
  return { record: { $type, game: g, engine: set.cids.engine, ...(version === 2 ? { declaration: set.cids.declaration } : {}), ...rest }, rules: rulesFor(game, d, answer) };
}

// ---------- games saved earlier, anyone's ("In port", claude/ship-captain-crew-plan.md, SC49, SC58) ----------
const PAST_AT_ONCE = 200;           // games replayed by one worker

/**
 * Saved games replayed with the game's approved engine: each must fit the lexicon and the house rules (any real day up to
 * today) and be exactly what its moves give. set: fetchDeclaredSet's, for the version running (from source). records: the
 * records as their owners' servers hand them back; nothing in them is trusted. One that names no engine is replayed with
 * the running one; one that names another engine Raku has approved, with that one; any other name fails (SC58).
 * → [true or false, …], in order, or null when Raku couldn't tell (an engine that couldn't be fetched, or didn't answer).
 */
export async function checkPastGames({ game, set, records, today, source = null, files = null, makeWorker, ceilings = RAKU_CEILINGS }) {
  const { declaration: d, lexicon } = set, version = declaredVersion(game);
  const good = records.map(() => false), byEngine = new Map();
  records.forEach((record, i) => {
    let ask;
    try {
      const engine = record.engine ?? set.cids.engine;
      if (!game.declared.approved.some((s) => s.engine === engine)) return;
      if (JSON.stringify(record).length > d.writes.maxBytes || checkShape(lexicon, record) || checkHouseRules(d, record, undefined, { until: today })) return;
      ask = essentials(d, lexicon, record);
      if (ask.problem) return;
      if (!byEngine.has(engine)) byEngine.set(engine, []);
      byEngine.get(engine).push({ i, ask });
    } catch { /* not a game */ }
  });
  const { limits, timeoutMs } = engineLimits(d, ceilings);
  for (const [cid, asks] of byEngine) {
    let bytes = set.engine;
    if (cid !== set.cids.engine) {
      const got = source && files ? await fetchChecked(source, 'an earlier engine', cid, limits.bytes, { files }) : {};
      if (!got.bytes) return null;
      bytes = got.bytes;
    }
    for (let at = 0; at < asks.length; at += PAST_AT_ONCE) {
      const some = asks.slice(at, at + PAST_AT_ONCE);
      const r = await askInWorker({ makeWorker, bytes, ask: some.map((x) => x.ask), limits, timeoutMs: timeoutMs * 5, kind: 'standards' });
      if (!r.ok || r.answers.length !== some.length) return null;
      some.forEach(({ i }, n) => { good[i] = r.answers[n].ok === true && sameValue(gameFields(records[i], version), r.answers[n].result); });
    }
  }
  return good;
}
