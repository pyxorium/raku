// Games Raku remembers in this browser (claude/ship-captain-crew-plan.md, SC19, SC33): after every move a game hands Raku
// its state ({ type: "keep", data } on the save-state channel), and a reload hands it back in the start message, so it
// carries on from the same spot. Only for a game whose approved declaration asks for it (its `remembers`), and kept as
// it says: in this browser only, one slot per account and one for signed out, at most its maxBytes.
//
// What's kept: { v, engine, zone, day, data }. data is the game's own ({ daily: { day, … }, free: { … }, … }); Raku looks
// only at the daily's day. The daily goes when its day ends (in the game's time zone); a free game stays until the game
// puts another in its place; everything goes when the engine isn't the one it was played on (its rules may differ).
// It's a convenience, not a lock: another browser or a private window starts fresh, and what comes back is checked by the
// game itself, move by move. localStorage; everything here is best effort (private modes may refuse it).
//
// No DOM; tested in Node (test/shipcaptaincrew.test.mjs).

import { GAME_KEEP } from './config.js';
import { jsonBytes } from './save-state.js';
import { dayIn, parseDay } from './games/declared-game.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** The slot's name: the account's DID, or this for signed out. */
export const SIGNED_OUT = 'signed-out';

export function createKeeps(storage, { now = () => new Date(), keys = GAME_KEEP } = {}) {
  const keyFor = (gameId, slot) => `${keys.prefix}${gameId}:${slot || SIGNED_OUT}`;
  const guarded = (fn, otherwise) => { try { return fn(); } catch { return otherwise; } };
  const remove = (gameId, slot) => guarded(() => { storage.removeItem(keyFor(gameId, slot)); return true; }, false);
  /** An entry with a daily whose day is over taken out of it, or null when nothing is left to keep. */
  function current(entry) {
    if (!isObj(entry) || entry.v !== 1 || typeof entry.engine !== 'string' || !isObj(entry.data)) return null;
    let { data } = entry;
    const over = guarded(() => entry.day !== dayIn(entry.zone, now()), true);
    if (over && data.daily) data = { ...data, daily: null };
    return data.daily || data.free ? { ...entry, data } : null;
  }
  const load = (key) => guarded(() => JSON.parse(storage.getItem(key)), null);
  return {
    /** Can this browser keep anything? (The promise is only shown when it can.) */
    works: () => guarded(() => {
      const k = `${keys.prefix}test`;
      storage.setItem(k, '1');
      const ok = storage.getItem(k) === '1';
      storage.removeItem(k);
      return ok;
    }, false),
    /** Keep this game's state for this slot (a DID, or null for signed out). declaration: the checked one. → kept or not. */
    write({ gameId, slot, engine, declaration, data }) {
      if (!isObj(data)) return false;
      const bytes = jsonBytes(data);
      if (bytes < 0 || bytes > declaration.remembers.maxBytes) return false;
      const { dayField, timeZone } = declaration.houseRules.daily;
      const day = isObj(data.daily) && parseDay(data.daily[dayField]) ? data.daily[dayField] : null;
      const entry = current({ v: 1, engine, zone: timeZone, day, data });
      if (!entry) return remove(gameId, slot);
      return guarded(() => { storage.setItem(keyFor(gameId, slot), JSON.stringify(entry)); return true; }, false);
    },
    /** What was kept, if it can still be used with this engine; else null (and forgotten). */
    read({ gameId, slot, engine }) {
      const raw = load(keyFor(gameId, slot));
      if (!raw) return null;
      const entry = current(raw);
      if (!entry || entry.engine !== engine) { remove(gameId, slot); return null; }
      return entry.data;
    },
    remove,
    /** On opening Raku: every game kept past its time is forgotten, whether or not it's played again. */
    sweep() {
      const all = guarded(() => Array.from({ length: storage.length }, (_, i) => storage.key(i)), []).filter((k) => typeof k === 'string' && k.startsWith(keys.prefix));
      for (const k of all) {
        const raw = load(k), entry = current(raw);
        if (!entry) guarded(() => storage.removeItem(k));
        else if (entry.data !== raw.data) guarded(() => storage.setItem(k, JSON.stringify(entry)));
      }
    },
  };
}
