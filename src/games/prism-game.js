// Saving Prism games (claude/prism-tile-plan.md, P2, P3, P6 to P9, P14): Raku's own side. The record a host writes for
// the game's write-record (hostRecord: the game's own fields, checked exactly against the lexicon
// cafe.thunderbird.prism.game, with the game's address and version filled in), the check Raku runs inside the game's own
// engine (checkInEngine: engine-worker.js calls it, off Raku's page), and the words and labels Raku shows. The engine
// and the replay check are copies of the tile's (prism-engine.js, prism-record.js); this file is Raku's.

import { loadEngine, parseDay } from './prism-engine.js';
import { COLLECTION, checkRecord } from './prism-record.js';

export const PRISM_COLLECTION = COLLECTION;
const TOP = ['$type', 'game', 'engine', 'mode', 'day', 'seed', 'moves', 'board', 'filled', 'empty', 'rainbowRows', 'score', 'createdAt'];
const FROM_GAME = ['mode', 'day', 'seed', 'moves', 'board', 'filled', 'empty', 'rainbowRows', 'score'];
const COLORS = ['red', 'lemon', 'teal', 'violet'];
const CELL = new RegExp(`^(?:empty|(?:${COLORS.join('|')})-[1-6])$`);
export const PRISM_LIMITS = Object.freeze({ moves: 24, cells: 12, maxSeed: 0xffffffff, memoryBytes: 1024 * 1024 });

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const only = (o, keys) => Object.keys(o).find((k) => !keys.includes(k));
const isDatetime = (s) => typeof s === 'string' && s.length <= 64 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/.test(s) && !Number.isNaN(Date.parse(s));
const isCid = (s) => typeof s === 'string' && /^b[a-z2-7]{20,100}$/.test(s);

/** The America/Denver calendar day at this moment, "2026-11-22" (P14: the day boundary of House Dice and Cosmic Junkyard). */
export function denverDay(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
/** The calendar day before "2026-11-22": "2026-11-21". */
export function dayBefore(day) {
  const [y, m, d] = parseDay(day);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}
/** "2026-11-22" → "Nov 22". */
export function shortDay(day) {
  const [y, m, d] = parseDay(day);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** null when the record is exactly a Prism game record (the lexicon: nothing unknown, everything in range), else what's wrong. */
export function checkPrismRecord(r) {
  if (!isObj(r)) return 'not an object';
  const extra = only(r, TOP);
  if (extra) return `unknown field ${extra}`;
  if (r.$type !== undefined && r.$type !== COLLECTION) return '$type';
  if (!isObj(r.game) || only(r.game, ['uri', 'cid']) || typeof r.game.uri !== 'string' || !/^at:\/\/did:[a-z]+:[a-zA-Z0-9._:%-]+\/ing\.dasl\.masl\/[a-zA-Z0-9._~:-]{1,512}$/.test(r.game.uri)
    || !isCid(r.game.cid)) return 'game';
  if (r.engine !== undefined && !isCid(r.engine)) return 'engine';
  if (r.mode === 'daily') {
    if (typeof r.day !== 'string' || r.day.length !== 10 || !parseDay(r.day)) return 'day';
    if (r.seed !== undefined) return 'seed';                    // a daily game never carries a seed (P9)
  } else if (r.mode === 'free') {
    if (!isInt(r.seed, 0, PRISM_LIMITS.maxSeed)) return 'seed';
    if (r.day !== undefined) return 'day';                      // nor a free-play game a day
  } else return 'mode';
  if (!Array.isArray(r.moves) || r.moves.length < 1 || r.moves.length > PRISM_LIMITS.moves || !r.moves.every((m) => isInt(m, 0, 47))) return 'moves';
  if (!Array.isArray(r.board) || r.board.length !== PRISM_LIMITS.cells || !r.board.every((c) => typeof c === 'string' && CELL.test(c))) return 'board';
  if (!isInt(r.filled, 0, 12)) return 'filled';
  if (!isInt(r.empty, 0, 12) || r.filled + r.empty !== 12) return 'empty';
  if (!isInt(r.rainbowRows, 0, 3)) return 'rainbowRows';
  if (!isInt(r.score, -12, 21)) return 'score';
  if (!isDatetime(r.createdAt)) return 'createdAt';
  return null;
}

/**
 * The record Raku writes for Prism's write-record: the game's own fields (nothing else is taken), the game's address and
 * version from the tile Raku actually ran (game: { uri, cid }), and when it was saved. → { record } or { problem }: the
 * check above, and a daily game only for today's or yesterday's America/Denver day (P14). The engine check comes after
 * (engine-runner.js), off Raku's page; it adds `engine`.
 */
export function hostRecord(sent, { game, now = new Date() }) {
  if (!isObj(sent)) return { problem: 'not an object' };
  const extra = only(sent, FROM_GAME);
  if (extra) return { problem: `unknown field ${extra}` };
  const record = { $type: COLLECTION, game: { uri: game.uri, cid: game.cid } };
  for (const k of FROM_GAME) if (sent[k] !== undefined) record[k] = structuredClone(sent[k]);
  record.createdAt = now.toISOString();
  const problem = checkPrismRecord(record);
  if (problem) return { problem, record };
  if (record.mode === 'daily') {
    const today = denverDay(now);
    if (record.day !== today && record.day !== dayBefore(today)) return { problem: 'day (only today\'s or yesterday\'s daily game)', record };
  }
  return { record };
}

/**
 * Inside the engine (engine-worker.js, a worker with no access to Raku's page): loads the engine's bytes (no imports, at
 * most 64 KB: prism-engine.js), replays the record's moves on its dice and compares (prism-record.js's checkRecord), and
 * asks for a finished game (P6). An engine starting with more memory than PRISM_LIMITS.memoryBytes is refused (only an
 * approved engine, by its exact bytes, ever gets here, so this and the worker's time limit are backstops).
 * → { ok: true } or { ok: false, problem }.
 */
export async function checkInEngine(bytes, record, limits = PRISM_LIMITS) {
  let engine;
  try {
    const buf = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
    const module = await WebAssembly.compile(buf);
    if (WebAssembly.Module.imports(module).length !== 0) return { ok: false, problem: 'the engine asks for imports' };
    const probe = await WebAssembly.instantiate(module, {});
    const mem = probe.exports.memory;
    if (!(mem instanceof WebAssembly.Memory)) return { ok: false, problem: 'the engine has no memory' };
    if (mem.buffer.byteLength > limits.memoryBytes) return { ok: false, problem: 'the engine asks for too much memory' };
    engine = await loadEngine(buf);
  } catch (err) {
    return { ok: false, problem: `the engine wouldn't load (${err.message})` };
  }
  let r;
  try { r = checkRecord(engine, record); } catch (err) { return { ok: false, problem: `the engine failed (${err.message})` }; }
  if (!r.ok) return { ok: false, problem: r.problem };
  if (!r.state.over) return { ok: false, problem: "the game isn't finished" };
  return { ok: true };
}

/** "Prism · daily, Nov 22" or "Prism · free play" (P9: the two kinds told apart). */
export const label = (record) => (record.mode === 'daily' ? `Prism · daily, ${shortDay(record.day)}` : 'Prism · free play');

/** What the dialog says the record holds. */
export function describeGame(record) {
  const kind = record.mode === 'daily' ? `the daily game for ${shortDay(record.day)} (the same dice for everyone)` : 'a free play game (dice of its own)';
  const n = record.moves.length;
  return `It shows your score (${record.score}) for ${kind}, your board and your ${n} move${n === 1 ? '' : 's'}, so anyone can replay the game with Prism's own engine to check its score.`;
}

/** A daily game's one-a-day key (P8): its day; free play has none (any number saved). */
export const oncePer = (record) => (record.mode === 'daily' ? record.day : null);
/** Records saved before this moment can't be a daily game for this day (the earliest a day's game can be saved: its
 *  start in Denver, always after midnight UTC), so the look through the player's repo can stop there. */
export const onceSince = (day) => Date.parse(`${day}T00:00:00Z`);
/** Why a second daily game for the same day isn't saved (P8), in the save box. */
export const onceTaken = (handle, record) =>
  `@${handle} has already saved the daily Prism game for ${shortDay(record.day)}. One daily game a day is saved to each account; free play games can be saved any time.`;
