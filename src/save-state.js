// Saving a tile's state, rung 1: a tile post's "open in a new tab" arrows carry a playing tile's state into the new tab
// (claude/tile-save-state-notes.md, SS1 to SS15). Its own small protocol, in the loaders' envelope (SS8, SS12):
//
//   tile → Raku   tiles-protocol-up-state-payload     { type: "hello", version: 1 }    "I can save my state", on start
//   Raku → tile   tiles-protocol-down-state-payload   { type: "start", data }          the reply to every hello: the
//                                                                                      carried state, or null (fresh)
//   Raku → tile   tiles-protocol-down-state-payload   { type: "save", id }             "give me your state"
//   tile → Raku   tiles-protocol-up-state-payload     { type: "state", id, data }      the answer: plain JSON
//
// Raku asks only on the click and waits about a second (SS9); up to 1 MB of plain JSON (SS10); the post's copy then
// stops (SS2) and the new tab's hello gets the state (SS11), handed over once and held only in memory, never in the
// tab's history (so Back and Forward can't hand it in again). Nothing flows back (SS3). A tile that said hello but
// whose move failed opens fresh in the new tab with "This tile started over." (SS7, SS15); a tile that never says hello
// is untouched. Raku treats the state as opaque and keeps it nowhere else.
//
// A game Raku has promised to remember (game-keep.js; claude/ship-captain-crew-plan.md, SC33) adds one message:
//   tile → Raku   tiles-protocol-up-state-payload     { type: "keep", data }           after every move, unasked, since a
//                                                                                      reload gives no warning
// and gets what was kept back in its start. From any other tile a keep is let go quietly.
//
// No DOM here (tested in Node); app.js sends the messages and discover.js asks on the click.

export const STATE_UP = 'tiles-protocol-up-state-payload';
export const STATE_DOWN = 'tiles-protocol-down-state-payload';
export const SAVE_STATE = Object.freeze({ version: 1, waitMs: 1000, maxBytes: 1024 * 1024, maxDepth: 64 });
export const SAVE_STATE_WORDS = Object.freeze({
  // R2-12 (build 3): now that a tile can be saved with its progress, the note says how.
  moved: 'Your progress isn’t saved when you close this. To keep it, save the tile as a file.',
  over: 'This tile started over.',
  // Daisy's table, after a saved match is picked up (tables/daisy-save.js, DS5)
  table: 'That file is used up now. To keep this match, save it again.',
  // Rung 2: a tile opened from a file with its saved state (tile-file.js, the reader's statuses). Raku's own wording of
  // the reference's STATE_WORDS; a file with no state says nothing.
  file: 'Opened with the progress saved in this file. Your progress isn’t saved when you close this. To keep it, save the tile as a file.',
  'file-other-tile': 'The progress saved in this file is for a different tile, so this tile started over.',
  'file-too-big': 'The progress saved in this file is too large (over 1 MB), so this tile started over.',
  'file-not-json': 'The progress saved in this file couldn’t be read, so this tile started over.',
  'file-other-version': 'The progress saved in this file is in a newer format, so this tile started over.',
});

// Saving a tile as a file with its progress (rung 2, build 3; claude/tile-save-state-notes.md, R2-7, R2-14, R2-15).
export const SAVE_FILE_WORDS = Object.freeze({
  title: 'Save this tile as a file',
  plain: 'Just the tile',
  progress: 'With your progress',
  line: 'Includes what you did in this tile. Anyone you send the file to can see it.',
  inside: 'Your progress is inside.',
  without: (name) => `Saved “${name}” without your progress: the tile didn’t hand it over. The file holds just the tile.`,
});

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
  && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

/** A tile's message → { type: 'hello' } | { type: 'state', id, data } | { type: 'keep', data } | { type: 'other' } (ours, not understood: let
 *  go quietly) | null (not this protocol). */
export function readStateMessage(d) {
  if (!d || d.action !== STATE_UP) return null;
  const p = d.payload;
  if (!plain(p)) return { type: 'other' };
  if (p.type === 'hello' && p.version === SAVE_STATE.version) return { type: 'hello' };
  if (p.type === 'state' && typeof p.id === 'string' && 'data' in p) return { type: 'state', id: p.id, data: p.data };
  if (p.type === 'keep' && 'data' in p) return { type: 'keep', data: p.data };
  return { type: 'other' };
}

export const startMessage = (data = null) => ({ action: STATE_DOWN, payload: { type: 'start', data } });
export const saveMessage = (id) => ({ action: STATE_DOWN, payload: { type: 'save', id } });

/** Plain JSON only (null, booleans, finite numbers, text, lists, plain objects; not too deep) → its size in bytes as
 *  JSON, or -1. A cycle, a Map, a Date, a Blob, NaN, undefined… → -1. */
export function jsonBytes(value, { maxDepth = SAVE_STATE.maxDepth } = {}) {
  const inside = new Set();
  const ok = (v, depth) => {
    if (depth > maxDepth) return false;
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return true;
    if (typeof v === 'number') return Number.isFinite(v);
    if (typeof v !== 'object' || inside.has(v)) return false;
    let fine;
    inside.add(v);
    if (Array.isArray(v)) { fine = true; for (let i = 0; fine && i < v.length; i++) fine = i in v && ok(v[i], depth + 1); }
    else if (plain(v)) { fine = true; for (const k of Object.keys(v)) { if (!(fine = ok(v[k], depth + 1))) break; } }
    else fine = false;
    inside.delete(v);
    return fine;
  };
  if (!ok(value, 0)) return -1;
  try { return new TextEncoder().encode(JSON.stringify(value)).length; } catch { return -1; }
}

/** What a tile's answer is worth carrying: { ok: true, data, bytes } or { ok: false, why }. null counts as nothing. */
export function checkState(data, { maxBytes = SAVE_STATE.maxBytes } = {}) {
  if (data === undefined) return { ok: false, why: 'no-answer' };
  if (data === null) return { ok: false, why: 'nothing' };
  const bytes = jsonBytes(data);
  if (bytes < 0) return { ok: false, why: 'not-json' };
  if (bytes > maxBytes) return { ok: false, why: 'too-big', bytes };
  return { ok: true, data, bytes };
}

/**
 * Raku's side: which frames said hello, the questions waiting for an answer, and what each new tab is to be handed.
 *   ask(send, from) → Promise<{ ok, data?, bytes?, why? }>: sends save (send(message)), waits up to waitMs for the
 *              answer from that same tile (from: whatever app.js knows it by, its pane)
 *   answer(m, from)  a tile's state message (readStateMessage): settles the matching question, only from the tile that
 *              was asked (an id is easy to guess); anything else is let go
 *   carry(tabId, entry) / take(tabId): what a new tab's tile gets on its first hello, once ({ data } or { over: true })
 */
export function createStateHost({ waitMs = SAVE_STATE.waitMs, maxBytes = SAVE_STATE.maxBytes, timers = globalThis, nextId = null } = {}) {
  let n = 0;
  const makeId = nextId || (() => `s${++n}`);
  const waiting = new Map();          // id → { from, settle }
  const carried = new Map();          // tab id → { data } | { over: true }
  return {
    ask(send, from = null) {
      const id = makeId();
      return new Promise((resolve) => {
        const settle = (data) => {
          if (!waiting.has(id)) return;
          waiting.delete(id);
          timers.clearTimeout(timer);
          resolve(checkState(data, { maxBytes }));
        };
        const timer = timers.setTimeout(() => settle(undefined), waitMs);
        waiting.set(id, { from, settle });
        try { send(saveMessage(id)); } catch { settle(undefined); }
      });
    },
    answer(m, from = null) {
      if (!m || m.type !== 'state') return false;
      const w = waiting.get(m.id);
      if (!w || w.from !== from) return false;
      w.settle(m.data);
      return true;
    },
    get waiting() { return waiting.size; },
    carry(tabId, entry) { if (tabId != null && entry) carried.set(tabId, entry); },
    take(tabId) { const e = carried.get(tabId); carried.delete(tabId); return e || null; },
    drop(tabId) { carried.delete(tabId); },
  };
}
