// Raku's own line above a game, and "What Raku promises" (claude/ship-captain-crew-plan.md, SC15, SC32): drawn by Raku
// outside the game's frame, where the game can't write it, change it or cover it. In Raku's words, not the game's. Each
// promise shows only when Raku has checked the entry of the game's declaration it answers (promisesFor), and, for
// remembering, only when this browser lets Raku keep anything.

import { h } from './cards.js';
import { icon } from './icons.js';

export const PROMISE_WORDS = Object.freeze({
  line: 'Raku can save one game a day to your account.',
  button: 'What Raku promises',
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

/**
 * The line and its list, put in `host` (a tab's pane, or a tile post's slot) above the game's frame. It takes its room
 * at once, so the game doesn't move, and says nothing until checked(lines) is called: lines() gives the promises as they
 * are now. → { checked(lines), redraw(), close(), remove() }.
 */
export function createPromiseLine({ host, name, onAbout }) {
  let lines = null;
  const words = h('span', { class: 'gp-line' });
  const btn = h('button', { type: 'button', class: 'gp-btn', 'aria-expanded': 'false', hidden: true, onclick: () => toggle(box.hidden) }, PROMISE_WORDS.button);
  const strip = h('div', { class: 'game-promises', role: 'note', 'aria-label': `What Raku says about ${name}` }, words, btn);
  const box = h('div', { class: 'gp-box', role: 'group', 'aria-label': PROMISE_WORDS.button, tabindex: '-1' });
  box.hidden = true;
  const draw = () => box.replaceChildren(
    h('p', { class: 'gp-title' }, PROMISE_WORDS.title),
    h('button', { type: 'button', class: 'gp-x', 'aria-label': 'Close', title: 'Close', onclick: () => { toggle(false); btn.focus(); } }, icon('close', 14)),
    h('ul', {}, ...lines().map((t) => h('li', {}, t))),
    h('button', { type: 'button', class: 'linkish gp-about', onclick: () => { toggle(false); onAbout(); } }, PROMISE_WORDS.about));
  function toggle(open) {
    if (open && lines) { draw(); box.style.top = `${strip.offsetHeight}px`; box.style.maxHeight = `calc(100% - ${strip.offsetHeight}px)`; }
    box.hidden = !open || !lines;
    btn.setAttribute('aria-expanded', String(!box.hidden));
    if (!box.hidden) box.focus({ preventScroll: true });
  }
  const onKey = (e) => { if (e.key === 'Escape' && !box.hidden) { e.stopPropagation(); toggle(false); btn.focus(); } };
  strip.addEventListener('keydown', onKey);
  box.addEventListener('keydown', onKey);
  host.classList.add('has-promises');
  host.append(strip, box);
  return {
    checked(fn) { lines = fn; words.textContent = PROMISE_WORDS.line; btn.hidden = false; },
    redraw() { if (!box.hidden) draw(); },
    close: () => toggle(false),
    remove() { strip.remove(); box.remove(); host.classList.remove('has-promises'); },
  };
}
