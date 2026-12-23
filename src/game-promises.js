// Raku's own line above a game, and "What Raku promises" (claude/ship-captain-crew-plan.md, SC15, SC32): drawn by Raku
// itself, where the game can't write it, change it or cover it. In Raku's words, not the game's. Each
// promise shows only when Raku has checked the entry of the game's declaration it answers (promisesFor), and, for
// remembering, only when this browser lets Raku keep anything.
//
// SC40 (owner, Dec 22): the line takes room from the game, so it folds. Folded, only Raku's pot is left, faint and with
// nothing behind it, laid over the game near its top right corner (Raku can draw over a tile; the tile can't cover it); a
// press opens the promises. Raku can't see where a game's own buttons are, so a game's entry says where its pot goes
// (GAME_SAVES[...].pot in config.js). Folded once, it stays folded in this browser, for every game, until it's put back
// from the list. A tile post in its small card keeps the line (Raku's own buttons sit there); expanded, it folds as a tab.

import { h } from './cards.js';
import { icon, brandPot } from './icons.js';
import { PROMISES_FOLD_KEY } from './config.js';

export const PROMISE_WORDS = Object.freeze({
  line: 'Saves one game a day.',
  button: 'Promises',
  name: 'What Raku promises',
  fold: 'Fold',
  unfold: 'Put the line back above the game',
  title: 'While this game is open:',
  // (the fine print: Raku's About page, "What Raku promises a game")
  about: 'The fine print, on Raku’s About page',
  notTold: 'Raku isn’t telling this game who you are.',
  network: 'Raku blocks this game from the network.',
  asks: 'Raku can save one game a day to your account, and asks you first.',
  always: 'Raku can save one game a day to your account, without asking, as you chose.',
  replays: 'Raku replays each game with the game’s own engine before saving it.',
  streak: 'Raku reads your past dailies of this game to work out your streak. The game only sees the two numbers.',
  remembers: 'Raku remembers your game in this browser, so a reload picks up where you were.',
});

/**
 * The promises Raku can make about a game with this declaration (one checkDeclaration has passed), in order. always: the
 * person chose "Always" for it; keeps: this browser can remember a game.
 */
export function promisesFor(d, { always = false, keeps = true } = {}) {
  if (!d || d.declaration !== 2) return [];
  const w = PROMISE_WORDS;
  return [
    d.identity === 'none' && w.notTold,
    d.network === 'none' && w.network,
    d.writes?.perSave === 1 && d.houseRules?.daily?.atMost === 1 && (always ? w.always : w.asks),
    d.engine?.standard === 1 && w.replays,
    !!d.engine?.streak && Array.isArray(d.tells?.streak) && w.streak,
    d.remembers?.by === 'the host' && keeps && w.remembers,
  ].filter(Boolean);
}

/** Folded or not, in this browser; every line open now follows. Best effort: without storage, for this visit. */
export function createFold(storage, key = PROMISES_FOLD_KEY) {
  const fns = new Set();
  let on = false;
  try { on = storage?.getItem(key) === '1'; } catch { /* not kept */ }
  return {
    get on() { return on; },
    set(v) {
      on = !!v;
      try { if (on) storage?.setItem(key, '1'); else storage?.removeItem(key); } catch { /* for this visit */ }
      for (const fn of [...fns]) fn();
    },
    onChange(fn) { fns.add(fn); return () => fns.delete(fn); },
  };
}

/** Where the folded pot goes, for a game's `pot` entry ({ top, small: { under, top } }) in a host this tall: px down. */
export const potTop = (pot, height) => (pot.small && height <= pot.small.under ? pot.small.top : pot.top);

/**
 * The line and its list, put in `host` (a tab's pane, or a tile post's slot) above the game's frame. It takes its room
 * at once, so the game doesn't move, and says nothing until checked(lines) is called: lines() gives the promises as they
 * are now. fold: createFold's; pot: the game's own (potTop). → { checked(lines), redraw(), close(), remove() }.
 */
export function createPromiseLine({ host, name, onAbout, fold = createFold(null), pot = { top: 8 } }) {
  let lines = null;
  const words = h('span', { class: 'gp-line' });
  const btn = h('button', { type: 'button', class: 'gp-btn', 'aria-expanded': 'false', hidden: true, 'aria-label': PROMISE_WORDS.name, onclick: () => toggle(box.hidden) }, PROMISE_WORDS.button);
  const foldBtn = h('button', { type: 'button', class: 'gp-fold', hidden: true, title: 'Leave only Raku’s pot over the game', onclick: () => { toggle(false); fold.set(true); potBtn.focus({ preventScroll: true }); } }, PROMISE_WORDS.fold);
  const potBtn = h('button', { type: 'button', class: 'gp-pot', 'aria-expanded': 'false', 'aria-label': PROMISE_WORDS.name, title: PROMISE_WORDS.name, hidden: true, onclick: () => toggle(box.hidden) }, brandPot());
  const strip = h('div', { class: 'game-promises', role: 'note', 'aria-label': `What Raku says about ${name}` }, words, btn, foldBtn);
  const box = h('div', { class: 'gp-box', role: 'group', 'aria-label': PROMISE_WORDS.name, tabindex: '-1' });
  box.hidden = true;
  // (the button to give the keys back to: whichever of the two is showing)
  const opener = () => (strip.offsetHeight ? btn : potBtn);
  const draw = () => box.replaceChildren(
    h('p', { class: 'gp-title' }, PROMISE_WORDS.title),
    h('button', { type: 'button', class: 'gp-x', 'aria-label': 'Close', title: 'Close', onclick: () => { toggle(false); opener().focus(); } }, icon('close', 14)),
    h('ul', {}, ...lines().map((t) => h('li', {}, t))),
    h('button', { type: 'button', class: 'linkish gp-about', onclick: () => { toggle(false); onAbout(); } }, PROMISE_WORDS.about),
    strip.offsetHeight ? '' : h('button', { type: 'button', class: 'linkish gp-unfold', onclick: () => { toggle(false); fold.set(false); btn.focus(); } }, PROMISE_WORDS.unfold));
  function toggle(open) {
    if (open && lines) { draw(); box.style.top = `${strip.offsetHeight}px`; box.style.maxHeight = `calc(100% - ${strip.offsetHeight}px)`; }
    box.hidden = !open || !lines;
    for (const b of [btn, potBtn]) b.setAttribute('aria-expanded', String(!box.hidden));
    if (!box.hidden) box.focus({ preventScroll: true });
  }
  const onKey = (e) => { if (e.key === 'Escape' && !box.hidden) { e.stopPropagation(); toggle(false); opener().focus(); } };
  strip.addEventListener('keydown', onKey);
  box.addEventListener('keydown', onKey);
  host.classList.add('has-promises');
  host.append(strip, box, potBtn);
  const place = () => { potBtn.style.top = `${potTop(pot, host.clientHeight)}px`; };
  const follow = () => { host.classList.toggle('gp-folded', fold.on); place(); };
  follow();
  const unfollow = fold.onChange(() => { toggle(false); follow(); });
  const size = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
  size?.observe(host);
  return {
    checked(fn) { lines = fn; words.textContent = PROMISE_WORDS.line; btn.hidden = foldBtn.hidden = potBtn.hidden = false; },
    redraw() { if (!box.hidden) draw(); },
    close: () => toggle(false),
    remove() { unfollow(); size?.disconnect(); strip.remove(); box.remove(); potBtn.remove(); host.classList.remove('has-promises', 'gp-folded'); },
  };
}
