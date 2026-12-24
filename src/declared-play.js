// A game with a version 2 declaration while it's open (claude/ship-captain-crew-plan.md; Ship, Captain, and Crew): what
// Raku does for it beyond checking a save (engine-runner.js checkDeclared):
//   - its approved files are fetched and checked as the game opens; only then does Raku say what it promises
//     (game-promises.js, SC15, SC32) or do any of the rest;
//   - the game is remembered in this browser (game-keep.js, SC33): its state after every move, handed back on a reload;
//   - the player's streak (SC18, SC30): Raku lists the days of their own past dailies, the game's engine counts, and the
//     game is told two numbers, when it says hello and again before a save is answered; signed out, or when Raku couldn't
//     read them, nothing (and the last numbers are taken back);
//   - "In port" (SC41 to SC63; in-port.js): the scores of people on a list the player picks, drawn beside the promises. It
//     hears from here that a game was saved; nothing goes from it to the game (send is never handed to it).
// The accounts (SC33): each has its own slot. Signing in from signed out brings the game on screen along; switching from
// one account to another (or signing out) restarts the tile with that account's game. While a save is being asked about,
// a switch waits: "Use another account" saves this game there, and then it is that account's; otherwise the restart comes.
//
// A pane (a tab's, or a tile post's) gets pane.declared while such a game runs in it; everything checks that it is still
// the same one after waiting. A version of the game Raku hasn't approved gets none of this (and can't save).

import { approvedSet, fetchDeclaredSet, askStreak } from './engine-runner.js';
import { savedDays, streakMessage } from './game-saves.js';
import { startMessage } from './save-state.js';
import { dayIn, dayNumber, parseDay, declaredVersion } from './games/declared-game.js';
import { promisesFor, createPromiseLine } from './game-promises.js';
import { GAME_KEEP, STREAK } from './config.js';

const within = (promise, ms) => new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), ms);
  promise.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(null); });
});

/**
 * auth, files, makeWorker, keeps (createKeeps), session (sessionStorage, or null), pdsFor(did) → Promise<url>;
 * send(pane, message); gamesIn(pane), sourceOf(pane): game-saves.js's runningGames and runningSource for the pane;
 * restart(pane): start its tile again; onAbout(): open the About page at the fine print; fold: game-promises.js's
 * createFold (whether the line is folded, in this browser); makePort({ game, set, source, pane }): the "In port" panel
 * for a game whose entry has one (createPortPanel's, with saved()), or null.
 */
export function createDeclaredPlay({ auth, files, makeWorker, keeps, session = null, pdsFor, send, gamesIn, sourceOf, restart, onAbout, fold,
  makePort = null, readDays = savedDays, makeLine = createPromiseLine, now = () => new Date() }) {
  const open = new Set();              // the panes with such a game
  const me = () => auth.current()?.did ?? null;
  const live = (pane, d) => !!d && pane.declared === d && open.has(pane);
  const asking = (pane) => !!pane.gameSave && pane.gameSave.budget.busy !== null;
  const timeZone = (d) => d.set.declaration.houseRules.daily.timeZone;
  const keep = (d, slot, data) => keeps.write({ gameId: d.game.id, slot, engine: d.set.cids.engine, declaration: d.set.declaration, data });
  const kept = (d, slot) => keeps.read({ gameId: d.game.id, slot, engine: d.set.cids.engine });
  const carry = {
    set: (id) => { try { session?.setItem(GAME_KEEP.carryKey, id); } catch { /* fine */ } },
    take: (id) => { try { const v = session?.getItem(GAME_KEEP.carryKey); session?.removeItem(GAME_KEEP.carryKey); return v === id; } catch { return false; } },
  };

  /** A tile's frame has just been put in this pane: if it's such a game, at an approved version, Raku's part begins. */
  function start(pane) {
    end(pane);
    const source = sourceOf(pane);
    const game = gamesIn(pane).find((g) => g.declared && declaredVersion(g) === 2);
    if (!game || !source || !approvedSet(game, source.manifest)) return;
    const d = { game, set: null, slot: me(), last: undefined, hello: false, told: false, days: null, turn: 0,
      port: null,
      line: makeLine({ host: pane.el, name: game.name, onAbout, fold, pot: game.pot, word: makePort && game.port ? game.port.word : null }) };
    pane.declared = d;
    open.add(pane);
    d.ready = fetchDeclaredSet(game, source, { files }).then((set) => {
      if (!live(pane, d)) return null;
      if (!set.declaration) { console.warn(`[raku] ${game.name}'s own files couldn't be checked (${set.problem})`); d.line.remove(); return null; }
      d.set = set;
      // A sign-in "in this tab" reloaded Raku with a signed-out game on screen: it comes along (as signing in does).
      if (carry.take(game.id) && d.slot) { const was = kept(d, null); if (was) { keep(d, d.slot, was); keeps.remove(game.id, null); } }
      if (d.last !== undefined) keep(d, d.slot, d.last);
      d.line.checked(() => promisesFor(set.declaration, { always: !!me() && auth.accounts.hasAlways(me(), game.id), keeps: keeps.works(), scores: !!(makePort && game.port) }));
      if (makePort && game.port) { d.port = makePort({ game, set, source, pane }); d.line.add(d.port.panel); }
      if (d.hello) tellStreak(pane);
      return set;
    }, () => { if (live(pane, d)) d.line.remove(); return null; });
  }
  function end(pane) {
    if (pane.declared) { pane.declared.line.remove(); pane.declared = null; }
    open.delete(pane);
  }

  /**
   * The game's save-state hello: answered with what this browser kept for it. carried: a state brought from a tile post
   * into a new tab (save-state.js), which is the same game a moment newer. → false when this isn't such a game (the
   * caller answers as for any tile).
   */
  function stateHello(pane, carried = null) {
    const d = pane.declared;
    if (!live(pane, d)) return false;
    d.ready.then((set) => {
      if (!live(pane, d)) return;
      // (a move made before this answer: what's on screen is the game now)
      send(pane, startMessage(d.last !== undefined ? null : carried ?? (set ? kept(d, d.slot) : null)));
    });
    return true;
  }
  /** Its state after a move, unasked. */
  function keepState(pane, data) {
    const d = pane.declared;
    if (!live(pane, d)) return;
    d.last = data;
    if (d.set) keep(d, d.slot, data);
  }

  // ---- the streak ----
  function gameHello(pane) {
    const d = pane.declared;
    if (!live(pane, d)) return;
    d.hello = true;
    if (d.set) tellStreak(pane);
  }
  /** saved: { did, day } just written: counted even if the account's server doesn't list it yet, and waited for briefly. */
  async function tellStreak(pane, saved = null) {
    const d = pane.declared;
    if (!live(pane, d) || !d.set || !d.hello) return;
    const mine = ++d.turn;
    const did = saved ? saved.did : me();
    const today = dayIn(timeZone(d), now());
    let s = null;
    if (did) {
      const read = pdsFor(did).then((pds) => (pds ? readDays({ pds, did, game: d.game, today, dayField: d.set.declaration.houseRules.daily.dayField }) : null)).catch(() => null);
      let days = await (saved ? within(read, STREAK.afterSaveMs) : read);
      if (!days && saved && d.days && d.days.did === did) days = d.days.list;      // (read when the game opened)
      if (days && saved) days = [...new Set([...days, saved.day])].sort();
      if (!live(pane, d) || mine !== d.turn) return;
      if (days) {
        d.days = { did, list: days };
        s = await askStreak({ makeWorker, set: d.set, days: days.slice(-STREAK.days).map(dayNumber), today: parseDay(today) });
        if (!s.ok) { console.warn(`[raku] ${d.game.name}'s engine didn't count the streak (${s.problem})`); s = null; }
      }
      if (!live(pane, d) || mine !== d.turn) return;
    }
    if (s || d.told) send(pane, streakMessage(s));
    d.told = !!s;
  }

  // ---- saving and accounts ----
  /** A save was written ({ uri, record }): this game is now that account's, and its streak is counted again. The caller
   *  waits for this before telling the game (the streak first, so its card never shows an old number). */
  async function saved(pane, { uri, record }) {
    const d = pane.declared;
    if (!live(pane, d) || !d.set) return;
    const did = (/^at:\/\/([^/]+)\//.exec(uri || '') || [])[1];
    if (!did) return;
    if (did === me()) d.slot = did;
    d.port?.saved({ uri, record });
    await tellStreak(pane, { did, day: record[d.set.declaration.houseRules.daily.dayField] });
  }
  /** A save ended without writing: an account switched to meanwhile gets its own game now. */
  function notSaved(pane) { settle(pane); }
  function settle(pane) {
    const d = pane.declared;
    if (!live(pane, d)) return;
    d.line.redraw();
    const to = me();
    if (to === d.slot) return;
    if (!d.set) { d.ready.then((set) => { if (set) settle(pane); }); return; }
    if (d.slot === null) {
      const data = d.last !== undefined ? d.last : kept(d, null);
      if (data || !kept(d, to)) {
        d.slot = to;
        if (data) { keep(d, to, data); keeps.remove(d.game.id, null); }
        tellStreak(pane);
        return;
      }
    } else if (asking(pane)) return;                  // (saved or notSaved comes next)
    restart(pane);
  }
  auth.onChange(() => { for (const pane of [...open]) settle(pane); });

  return {
    start, end, stateHello, keepState, gameHello, saved, notSaved,
    /** Raku remembers this pane's game, so a reload to sign in doesn't lose it: as itself, or from signed out. */
    survivesReload(pane, account = null) { const d = pane.declared; return live(pane, d) && !!d.set && keeps.works() && (d.slot === null || d.slot === account); },
    /** About to sign in "in this tab": a signed-out game comes along when Raku is back. */
    leaving(pane) { const d = pane.declared; if (live(pane, d) && d.slot === null) carry.set(d.game.id); },
  };
}

/** Is this one of the games whose declaration says no file ever carries progress (SC20, SC31's `files`)? By the approved
 *  files its manifest lists, wherever the tile came from (a tab, a file). */
export const neverInFiles = (games, manifest) => games.some((g) => g.declared && declaredVersion(g) === 2 && !!approvedSet(g, manifest));
