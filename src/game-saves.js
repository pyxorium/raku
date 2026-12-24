// Game saves (claude/cosmic-junkyard-v2-plan.md, CJ2-5 to CJ2-11): a game tile asks Raku to save a record of its own
// kind to the signed-in account, and Raku decides. The plain rules, no DOM (tested in Node, test/game-saves.test.mjs);
// app.js does the messages and src/game-save-ui.js the asking.
//
// The messages, on the tiles spec's data channel (the same envelopes as sprite games'; pyxorium/cosmic-junkyard-tile's
// README has them all):
//   Raku → tile   { kind: "can-save", collections: [...] }     answering its hello, only when it may save (CJ2-14)
//   tile → Raku   { kind: "write-record", id, action: "create", collection, record }   its "Save this run" (CJ2-5: shaped
//                 like sōm's writeRecord)
//   Raku → tile   { kind: "write-record-status", id, state: "asking" | "saving" }
//   Raku → tile   { kind: "write-record-result", id, ok: true, uri, handle } or { …, ok: false, error }, error one of
//                 declined | not-allowed | invalid | failed
//   tile → Raku   { kind: "open-record", uri }                 its "See it": only the record Raku just wrote for it (CJ2-11)
// Rules: only the tile at a game's own address (any version of it) may save, and only into its own collection (CJ2-9;
// GAME_SAVES in config.js); Raku takes only the game's own fields, fills in the game's address and the version actually
// running (CJ2-9), and checks the record exactly (the game's lexicon) before asking (CJ2-10).

import { UP, DOWN } from './renderers.js';
import { GAME_SAVES, GAME_SAVE_LIMITS, STREAK } from './config.js';
import { fetchJson } from './net.js';
import { parseDay } from './games/declared-game.js';

export const SAVE_STATES = Object.freeze(['asking', 'saving']);
export const SAVE_ERRORS = Object.freeze(['declined', 'not-allowed', 'invalid', 'failed']);
// A game with an engine (Prism) is also checked by running it (engine-runner.js, between decideWrite and the prompt), and
// a game with oncePer (Prism's daily game, P8) is saved once per key per account: Raku looks in the account's own repo
// first (savedBefore), when it knows which account will save.
const TILES = 'ing.dasl.masl';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** A save message from a tile, read: { kind: 'write', id, action, collection, record } or { kind: 'open', uri }, else null. */
export function readSaveMessage(d) {
  if (!d || d.action !== UP || !isObj(d.payload)) return null;
  const p = d.payload;
  if (p.kind === 'write-record') {
    const id = typeof p.id === 'string' && p.id.length > 0 && p.id.length <= GAME_SAVE_LIMITS.idChars ? p.id : null;
    return { kind: 'write', id, action: p.action, collection: typeof p.collection === 'string' ? p.collection : '', record: p.record };
  }
  if (p.kind === 'open-record') return { kind: 'open', uri: typeof p.uri === 'string' ? p.uri : '' };
  return null;
}

/** The games the tile at this address may save for (its own address, any version): [] for every other tile. */
export const gamesForTile = (did, rkey) => Object.values(GAME_SAVES).filter((g) => g.tile.did === did && g.tile.rkey === rkey);

/**
 * The tile running in a pane, as saves name it: { did, rkey, cid } (cid: the version running), or null.
 *   - a tab: what it opened (pane.keep, a tile, with the record's CID it ran);
 *   - a tile post playing on Discover (Play here, claude/raku-play-here-games-plan.md, PG1): the place it is at now
 *     (pane.trail.here), the post's own tile or one reached by a way, with the version it plays (a post plays exactly the
 *     version it was posted with; a place reached by a way, the version read on arrival).
 */
export function runningTile(pane) {
  if (!pane) return null;
  if (pane.post) {
    const here = pane.trail && pane.trail.here;
    if (!here || typeof here.did !== 'string' || typeof here.uri !== 'string') return null;
    const parts = here.uri.split('/');                        // at://<did or handle>/ing.dasl.masl/<rkey>
    const cid = here.d && typeof here.d.cid === 'string' ? here.d.cid : null;
    if (parts.length !== 5 || parts[3] !== TILES || !parts[4] || !cid) return null;
    return { did: here.did, rkey: parts[4], cid };
  }
  const k = pane.keep;
  return k && k.kind === 'tile' && typeof k.cid === 'string' ? { did: k.did, rkey: k.rkey, cid: k.cid } : null;
}

/**
 * Where the tile running in a pane came from, for fetching its files again (a game's engine: engine-runner.js):
 * { did, pds, manifest } of the version running, or null. A tab: what it started (pane.saveSource); a tile post: the
 * place it is at now.
 */
export function runningSource(pane) {
  if (!pane) return null;
  if (pane.post) {
    const here = pane.trail && pane.trail.here;
    return here && here.d && here.d.manifest && typeof here.pds === 'string' ? { did: here.did, pds: here.pds, manifest: here.d.manifest } : null;
  }
  const s = pane.saveSource;
  return s && s.tile && typeof s.pds === 'string' ? { did: s.did, pds: s.pds, manifest: s.tile } : null;
}

/**
 * Has this account already saved a record of this game with this once-key (Prism: a daily game for that day, P8)? Reads
 * the account's own repo (listRecords, newest first), a page at a time, until it finds one, reaches records older
 * than game.onceSince(key) would allow, or runs out. → { found: uri } | { found: null } | { unknown: true } (couldn't
 * tell: Raku then doesn't save).
 */
export async function savedBefore({ pds, did, game, key, fetchImpl = globalThis.fetch, limits = GAME_SAVE_LIMITS }) {
  const since = game.onceSince ? game.onceSince(key) : -Infinity;
  let cursor = null;
  for (let page = 0; page < limits.oncePages; page++) {
    let url = `${pds}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(did)}&collection=${encodeURIComponent(game.collection)}&limit=${limits.oncePageSize}`;
    if (cursor) url += `&cursor=${encodeURIComponent(cursor)}`;
    let r;
    try { r = await fetchJson(url, { timeoutMs: limits.onceMs, maxBytes: limits.onceBytes, fetchImpl }); } catch { return { unknown: true }; }
    if (!r.ok || !r.json || !Array.isArray(r.json.records)) return { unknown: true };
    let older = false;
    for (const rec of r.json.records) {
      const v = rec && rec.value;
      if (!v || typeof v !== 'object') continue;
      let k = null;
      try { k = game.oncePer(v); } catch { k = null; }
      if (k === key) return { found: typeof rec.uri === 'string' ? rec.uri : '' };
      const at = Date.parse(v.createdAt);
      if (Number.isFinite(at) && at < since) older = true;
    }
    cursor = typeof r.json.cursor === 'string' && r.json.cursor ? r.json.cursor : null;
    if (older || !cursor || r.json.records.length === 0) return { found: null };
  }
  return { unknown: true };
}

/**
 * An account's own records of a game's type that name this game's address (any version of it), a page at a time, as
 * their server hands them back: [{ uri, value }, …]. Ends with null when a page couldn't be read, or when there are more
 * than limits.pages of them (what was read is then not all there is).
 */
async function* gamePages({ pds, did, game, fetchImpl, limits }) {
  const uri = `at://${game.tile.did}/${TILES}/${game.tile.rkey}`;
  let cursor = null;
  for (let page = 0; page < limits.pages; page++) {
    let url = `${pds}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(did)}&collection=${encodeURIComponent(game.collection)}&limit=${limits.pageSize}`;
    if (cursor) url += `&cursor=${encodeURIComponent(cursor)}`;
    let r;
    try { r = await fetchJson(url, { timeoutMs: limits.ms, maxBytes: limits.bytes, fetchImpl }); } catch { yield null; return; }
    if (!r.ok || !r.json || !Array.isArray(r.json.records)) { yield null; return; }
    yield r.json.records.filter((rec) => rec && isObj(rec.value) && isObj(rec.value.game) && rec.value.game.uri === uri)
      .map((rec) => ({ uri: String(rec.uri ?? ''), value: rec.value }));
    cursor = typeof r.json.cursor === 'string' && r.json.cursor ? r.json.cursor : null;
    if (!cursor || r.json.records.length === 0) return;
  }
  yield null;
}

/**
 * The days this account has saved a daily of this game (claude/ship-captain-crew-plan.md, SC18, SC30), for the streak: its
 * own records of the game's type that name this game's address (any version of it), with a real day not after today; a
 * day saved twice counts once; the newest STREAK.days of them. → ["2026-12-22", …], or null when Raku couldn't read them
 * all (then there is no streak line, never a false one).
 */
export async function savedDays({ pds, did, game, today, dayField = 'day', fetchImpl = globalThis.fetch, limits = STREAK }) {
  const days = new Set();
  for await (const games of gamePages({ pds, did, game, fetchImpl, limits })) {
    if (!games) return null;
    for (const { value } of games) if (parseDay(value[dayField]) && value[dayField] <= today) days.add(value[dayField]);
    if (days.size >= limits.days) break;
  }
  return [...days].sort().slice(-limits.days);
}

/** Every saved game of this account's (SC49, "In port"), unchecked: [{ uri, value }], or null when they couldn't all be read. */
export async function savedGames({ pds, did, game, fetchImpl = globalThis.fetch, limits }) {
  const out = [];
  for await (const games of gamePages({ pds, did, game, fetchImpl, limits })) {
    if (!games) return null;
    out.push(...games);
  }
  return out;
}
/** The streak, told to a game whose declaration asks for it: two numbers, nothing else; null takes back the last ones. */
export const streakMessage = (s) => ({ action: DOWN, payload: { kind: 'streak', current: s ? s.current : null, longest: s ? s.longest : null } });

export const canSaveMessage = (games) => ({ action: DOWN, payload: { kind: 'can-save', collections: games.map((g) => g.collection) } });
export function statusMessage(id, state) {
  if (!SAVE_STATES.includes(state)) throw new Error(`not a save status: ${state}`);
  return { action: DOWN, payload: { kind: 'write-record-status', id, state } };
}
export function resultMessage(id, result) {
  if (result.ok) return { action: DOWN, payload: { kind: 'write-record-result', id, ok: true, uri: result.uri, handle: result.handle } };
  if (!SAVE_ERRORS.includes(result.error)) throw new Error(`not a save error: ${result.error}`);
  return { action: DOWN, payload: { kind: 'write-record-result', id, ok: false, error: result.error } };
}

/** How deeply objects and lists nest, past max (walked without recursion, so a very deep one can't overflow the stack). */
export function depthOver(value, max) {
  const stack = [[value, 1]];
  while (stack.length) {
    const [v, d] = stack.pop();
    if (!v || typeof v !== 'object') continue;
    if (d > max) return true;
    for (const k of Object.keys(v)) stack.push([v[k], d + 1]);
  }
  return false;
}

/**
 * The Game Host Kit's stress-round check (RK3), before anything else looks at a record: a plain object, at most
 * recordDepth deep and recordChars long as JSON. → true when it passes. (The record Raku holds is already its own copy:
 * a window message arrives as a copy, so the tile can't change it after sending; the game's recordFrom then builds the
 * record Raku writes from it, field by field.)
 */
export function recordShapeOk(record, limits = GAME_SAVE_LIMITS) {
  if (!isObj(record)) return false;
  if (depthOver(record, limits.recordDepth)) return false;
  try { return JSON.stringify(record).length <= limits.recordChars; } catch { return false; }
}

/**
 * A tile's write-record, decided: { game, record } (the record Raku would write) or { error } ('not-allowed' |
 * 'invalid'). running: the tile actually running in the tab, { did, rkey, cid } (cid: its record's version).
 */
export function decideWrite(msg, running, { now = new Date() } = {}) {
  if (!msg || !msg.id) return { error: 'invalid' };
  const game = running && gamesForTile(running.did, running.rkey).find((g) => g.collection === msg.collection);
  if (!game || typeof running.cid !== 'string') return { error: 'not-allowed' };
  if (msg.action !== 'create') return { error: 'invalid' };
  if (!recordShapeOk(msg.record)) return { error: 'invalid', problem: 'too big or too deep' };
  const made = game.recordFrom(msg.record, { game: { uri: `at://${running.did}/${TILES}/${running.rkey}`, cid: running.cid }, now });
  if (made.problem) return { error: 'invalid', problem: made.problem };
  return { game, record: made.record };
}

/** "See it" (CJ2-11): only an address Raku wrote for this tile in this load. → the address, or null. */
export function decideOpen(msg, written) {
  return msg && typeof msg.uri === 'string' && written.has(msg.uri) ? msg.uri : null;
}

/** At most GAME_SAVE_LIMITS.perLoad saves asked for per tile load, one at a time. */
export function createSaveBudget(max = GAME_SAVE_LIMITS.perLoad) {
  let left = max;
  let busy = null;
  return {
    start(id) { if (busy !== null || left <= 0) return false; left -= 1; busy = id; return true; },
    end() { busy = null; },
    get busy() { return busy; },
    get left() { return left; },
  };
}

/** What the dialog says a game's record holds: its own words (game.describe), else a run's (Cosmic Junkyard's). */
export const describeRecord = (game, record) => (game && game.describe ? game.describe(record) : describeRun(record));

/** What the dialog says a run's record holds (the words, CJ2-10). */
export function describeRun(record) {
  const moves = record.moves ? ` It includes your moves (${record.moves.changes.length} changes of direction), so anyone can replay the run to check its score.` : '';
  return `It shows your score (${record.score}), the day's course (${record.day}) and when you played.${moves}`;
}
