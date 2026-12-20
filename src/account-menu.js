// The account menu (stage 4, Q42): a small round avatar (or "Sign in") in the top bar, at the right on a
// computer and between the Raku label and the address on a phone. It opens a menu (a sheet from the
// bottom on a phone): the accounts signed in on this browser with a tick on the current one (choosing one
// switches, no window: Q38), Add another account, the "Saves without asking" choices with Turn off (Q37),
// Raku's sign-in promise (Q43), and Sign out; then the Autoplay switch (claude/raku-expand-plan.md, AU5), "Install
// Raku" when the browser offers it (stage 9, S3); last, a link to the About page (going public, Q134). Above Autoplay,
// the Look row and the Light and Dark style rows (claude/raku-light-mode-plan.md, LM7, LM14, LM18; claude/raku-dark-mode-plan.md, DM5). Sprite games
// (claude/raku-sprite-games-plan.md, SG2 to SG4): the current account's "Character in tiles" (rpg.actor, Atmochi or Off,
// with a line saying what it gives: claude/raku-atmochi-sprites-plan.md, AS1, AS3, AS8; it was the "Show my character in
// games" switch), and openFor(reason), the menu opened by a game's "Load my sprite" button with a line saying why.
import { SIGNIN_PROMISE, LIGHT_STYLES, DARK_STYLES, savesName } from './config.js';
import { CHARACTER_SOURCES, choiceLine } from './sprite-games.js';
import { h } from './cards.js';
import { icon } from './icons.js';
import { signInForm, avatarEl } from './signin-ui.js';

// What the menu says first when a game's button opened it (SG2 to SG4). In general words (AS8): no source names, so a
// new kind of character changes only the choices.
export const MENU_REASONS = Object.freeze({
  signin: 'Sign in to play as your character.',
  switch: 'Choose a character under \u201cCharacter in tiles\u201d to play as.',
  accounts: 'Choose the account and the character that play.',
});
/** The line under the choices (AS8: general words). */
export const CHARACTER_SMALL = 'Tiles you play learn which account is playing (its handle) and get your character. Off: they hear that no one is signed in.';

export function createAccountMenu({ auth, moderation, keepForReturn, say, onAbout = null, install = null, autoplay = null, articleTiles = null, look = null, character = null,
  characterNotes = null, noteFor = null, onWorlds = null, onTiles = null }) {
  const button = h('button', { type: 'button', class: 'account-btn', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => toggle() });
  const panel = h('div', { class: 'account-menu', hidden: true, role: 'dialog', 'aria-label': 'Your accounts' });
  const avatars = new Map();             // did → avatar address (Bluesky's picture server), once known
  let adding = false;
  let reason = null;                     // a key of MENU_REASONS while a game's button has the menu open

  const avatarOf = (a, cls) => avatarEl(a.handle, avatars.get(a.did), cls);
  function learnAvatar(did) {
    if (avatars.has(did)) return;
    avatars.set(did, null);
    moderation.profile(did).then((prof) => { if (prof.avatar) { avatars.set(did, prof.avatar); draw(); } }).catch(() => {});
  }

  function drawButton() {
    const cur = auth.current();
    if (cur) {
      learnAvatar(cur.did);
      button.replaceChildren(avatarOf(cur, 'acct-av'));
      button.title = `Signed in as @${cur.handle}`;
      button.setAttribute('aria-label', `Your accounts (signed in as @${cur.handle})`);
      button.classList.remove('signed-out');
    } else {
      button.replaceChildren(icon('person', 18), h('span', { class: 'account-signin' }, 'Sign in'));
      button.title = 'Sign in to save match results';
      button.setAttribute('aria-label', 'Sign in');
      button.classList.add('signed-out');
    }
  }

  function form({ label }) {
    return signInForm({
      auth, button: label,
      // A new account asks only for itself; signing in again keeps the games it already allows.
      scope: (who) => auth.scopeFor(auth.didForHandle(who), null),
      onDone: (did) => { adding = false; reason = null; draw(); const a = auth.current(); if (a && a.did === did) say(`Signed in as @${a.handle}.`); },
      goHere: (who, scope) => { keepForReturn({ kind: 'signin' }); return auth.signInHere(who, scope, 'signin'); },
    });
  }

  // Stage 9 (S3): only while the browser offers installing (Chrome and Edge) and Raku isn't running installed.
  const installRow = () => (install && install.available() ? h('button', { type: 'button', class: 'acct-install', onclick: async () => {
    toggle(false);
    const outcome = await install.prompt();
    if (outcome === 'accepted') say('Raku is installed. You’ll find it with your other apps.');
  } }, icon('install', 16), 'Install Raku: its own window and icon') : null);
  // AU5: the same switch as in Tile posts' header (one choice for this browser; signed in or not).
  const autoplayRow = () => (autoplay ? h('div', { class: 'acct-autoplay' },
    h('span', { class: 'acct-autoplay-words' }, h('span', {}, 'Autoplay tile posts'),
      h('span', { class: 'small' }, 'A post\u2019s tile starts once it\u2019s been on screen a moment; silent and without the keys until you click it.')),
    switchButton(autoplay, 'Autoplay tile posts')) : null);
  // SV7 (claude/webquilt-view-patch-plan.md): tiles in articles that only draw themselves; on unless turned off.
  const articleRow = () => (articleTiles ? h('div', { class: 'acct-autoplay acct-article-tiles' },
    h('span', { class: 'acct-autoplay-words' }, h('span', {}, 'Start tiles in articles'),
      h('span', { class: 'small' }, ARTICLE_TILES_SMALL)),
    switchButton(articleTiles, 'Start tiles in articles')) : null);
  // LM7: Match device · Light · Dark, the current one filled. LM14: the six light styles as round swatches (each its
  // style's strip with a dot of its turquoise). LM18: two lines that never move ("Light style:", a palette bar, the name;
  // the swatches always on the line below); pointing at a swatch with the mouse, or tabbing to it, shows its name
  // (lighter) and its bar until you move away. The bar sits before the name, so it stays put too. DM5: the Dark style
  // row is the same shape, for the six night styles. The Look choice decides the rows: Light shows the light row, Dark
  // the dark row, Match device both, each with a note saying when it's used. A tap changes Raku at once.
  const LOOKS = [['device', 'Match device'], ['light', 'Light'], ['dark', 'Dark']];
  const BANDS = ['strip', 'page', 'card', 'words', 'turq'];   // the palette bar: strip, page, card, words, turquoise words
  const ROWS = {
    light: { styles: LIGHT_STYLES, label: 'Light style', current: () => look.style, choose: (id) => look.setStyle(id), key: 'style',
      note: 'Used when your device is light.', fallback: 'clear' },
    dark: { styles: DARK_STYLES, label: 'Dark style', current: () => look.dark, choose: (id) => look.setDark(id), key: 'dark',
      note: 'Used when your device is dark.', fallback: 'bisque' },
  };
  const styleRow = (kind) => {
    const row = ROWS[kind];
    const chosen = row.styles.find((st) => st.id === row.current()) || row.styles.find((st) => st.id === row.fallback);
    const bands = BANDS.map(() => h('span', { class: 'rk-bar-band' }));
    const bar = h('span', { class: 'rk-bar', 'aria-hidden': 'true' }, ...bands);
    const name = h('b', { class: 'acct-style-name' });
    // the style's own colours, from config.js (not the page's), set through the CSSOM like the swatches'
    const show = (st, preview) => {
      bands.forEach((band, i) => band.style.setProperty('--band', st[BANDS[i]]));
      name.textContent = st.name;
      name.classList.toggle('preview', !!preview);
    };
    show(chosen, false);
    const swatches = row.styles.map((st) => {
      const b = h('button', { type: 'button', class: 'rk-swatch', 'aria-pressed': st.id === chosen.id ? 'true' : 'false', 'aria-label': st.name,
        'data-focus-key': `${row.key}-${st.id}`, onclick: () => row.choose(st.id),
        onpointerenter: (e) => { if (e.pointerType === 'mouse') show(st, st.id !== chosen.id); },
        onpointerleave: (e) => { if (e.pointerType === 'mouse') show(chosen, false); },
        onfocus: () => show(st, st.id !== chosen.id), onblur: () => show(chosen, false) });
      b.style.setProperty('--sw-strip', st.strip);
      b.style.setProperty('--sw-dot', st.dot);
      return b;
    });
    return h('div', { class: 'acct-style', 'data-style-row': kind },
      h('span', { class: 'acct-style-words' }, `${row.label}:`, bar, name),
      h('div', { class: 'rk-swatches', role: 'group', 'aria-label': row.label }, ...swatches),
      look.look === 'device' ? h('span', { class: 'small acct-style-note' }, row.note) : null);
  };
  const lookRows = () => {
    if (!look) return null;
    const lookRow = h('div', { class: 'acct-look' }, h('span', { class: 'acct-look-label', id: 'acct-look-label' }, 'Look'),
      h('div', { class: 'rk-seg', role: 'group', 'aria-labelledby': 'acct-look-label' }, ...LOOKS.map(([v, words]) =>
        h('button', { type: 'button', class: 'rk-seg-btn', 'aria-pressed': look.look === v ? 'true' : 'false', 'data-focus-key': `look-${v}`,
          onclick: () => look.setLook(v) }, words))));
    const kinds = look.look === 'light' ? ['light'] : look.look === 'dark' ? ['dark'] : ['light', 'dark'];
    return h('div', { class: 'acct-looks' }, lookRow, ...kinds.map(styleRow));
  };
  // AS1: the current account's "Character in tiles": rpg.actor · Atmochi · Off, the chosen one filled (the Look row's
  // buttons); AS3: a line saying what it gives (a pet's name, or that there's none yet), asked for when not known yet.
  const CHARACTER_CHOICES = [...CHARACTER_SOURCES.map((c) => [c.id, c.label]), ['off', 'Off']];
  const characterRow = (cur) => {
    if (!character || !cur) return null;
    const chosen = character.get(cur.did);
    if (noteFor && chosen !== 'off' && !characterNotes?.get(cur.did, chosen)) queueMicrotask(() => noteFor(cur.did, chosen));
    return h('div', { class: 'acct-character' },
      h('div', { class: 'acct-look' }, h('span', { class: 'acct-look-label', id: 'acct-character-label' }, 'Character in tiles'),
        h('div', { class: 'rk-seg', role: 'group', 'aria-labelledby': 'acct-character-label' }, ...CHARACTER_CHOICES.map(([v, words]) =>
          h('button', { type: 'button', class: 'rk-seg-btn', 'aria-pressed': chosen === v ? 'true' : 'false', 'data-focus-key': `character-${v}`,
            onclick: () => { reason = null; character.set(cur.did, v); } }, words)))),
      h('span', { class: 'acct-character-line', role: 'status' }, choiceLine(chosen, characterNotes ? characterNotes.get(cur.did, chosen) : null)),
      h('span', { class: 'small' }, CHARACTER_SMALL));
  };
  const reasonLine = () => (reason && MENU_REASONS[reason] ? h('p', { class: 'small acct-reason', role: 'status' }, h('b', {}, MENU_REASONS[reason])) : null);
  const aboutRow = () => (onAbout ? h('button', { type: 'button', class: 'acct-about', onclick: () => { toggle(false); onAbout(); } }, icon('info', 16), 'About Raku: privacy and safety') : null);
  function drawPanel() {
    const list = auth.list();
    const head = h('div', { class: 'acct-head' }, h('b', {}, list.length ? 'Signed in on this browser' : 'Sign in to Raku'),
      h('button', { type: 'button', class: 'acct-close', 'aria-label': 'Close', onclick: () => toggle(false) }, icon('close', 16)));
    const parts = [head, reasonLine()];
    if (!list.length) {
      const f = form({ label: 'Sign in' });
      parts.push(h('p', { class: 'small' }, 'Browsing never needs a sign-in.'), f.el,
        h('p', { class: 'rk-promise' }, SIGNIN_PROMISE), installRow(), aboutRow());
      parts.splice(parts.length - 2, 0, lookRows(), autoplayRow(), articleRow());
      panel.replaceChildren(...parts.filter(Boolean));
      return f;
    }
    parts.push(h('ul', { class: 'acct-list' }, ...list.map((a) => {
      learnAvatar(a.did);
      return h('li', {}, h('button', { type: 'button', class: `acct-row${a.current ? ' on' : ''}`, 'aria-current': a.current ? 'true' : null,
        onclick: () => { if (!a.current) { reason = null; auth.switchTo(a.did); say(`Now using @${a.handle}.`); } } },
      avatarOf(a, 'acct-av'), h('span', { class: 'acct-handle' }, `@${a.handle}`), a.current ? h('span', { class: 'tick', 'aria-label': 'current' }, '✓') : null));
    })));
    let f = null;
    if (adding) { f = form({ label: 'Sign in' }); parts.push(f.el); }
    else parts.push(h('button', { type: 'button', class: 'acct-add', onclick: () => { adding = true; draw(); panel.querySelector('.signin-handle')?.focus(); } }, icon('plus', 16), 'Add another account'));
    const always = auth.accounts.alwaysList();
    if (always.length) {
      parts.push(h('h3', {}, 'Saves without asking'), h('ul', { class: 'acct-always' }, ...always.map((e) => {
        const a = auth.accounts.get(e.did);
        return h('li', {}, h('span', {}, `${savesName(e.tableId)} · @${a?.handle || e.did}`),
          h('button', { type: 'button', class: 'linkish', onclick: () => { auth.accounts.setAlways(e.did, e.tableId, false); draw(); say(`${savesName(e.tableId)} asks again before saving.`); } }, 'Turn off'));
      })));
    }
    const cur = auth.current();
    // "My worlds" (claude/classicube-round7-notes.md, W5): the current account's saved block worlds.
    if (cur && onWorlds) parts.push(h('button', { type: 'button', class: 'acct-worlds', onclick: () => { toggle(false); onWorlds(cur); } }, icon('shelf', 16), 'My worlds'));
    // "My tiles" (private worlds part E2, E2-6): your own tiles page, with your private tiles and those shared with you.
    if (cur && onTiles) parts.push(h('button', { type: 'button', class: 'acct-worlds acct-tiles', onclick: () => { toggle(false); onTiles(cur); } }, icon('shelf', 16), 'My tiles'));
    parts.push(characterRow(cur));
    parts.push(h('p', { class: 'rk-promise' }, SIGNIN_PROMISE));
    if (cur) parts.push(h('button', { type: 'button', class: 'acct-out', onclick: async () => { const hd = cur.handle; await auth.signOut(cur.did); draw(); say(`Signed out @${hd}.`); } }, `Sign out @${cur.handle}`));
    parts.push(lookRows(), autoplayRow(), articleRow(), installRow(), aboutRow());
    panel.replaceChildren(...parts.filter(Boolean));
    return f;
  }

  function draw() {
    drawButton();
    if (!panel.hidden) drawPanel();
  }
  const closers = new Set();
  function toggle(open = panel.hidden) {
    const was = !panel.hidden;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) reason = null;
    if (!open && was) { const fs = [...closers]; closers.clear(); for (const fn of fs) fn(); }
    if (open) { adding = false; const f = drawPanel(); (f ? f.input : panel.querySelector(reason === 'switch' ? '.acct-character .rk-seg-btn[aria-pressed="true"]' : '.acct-row'))?.focus(); }
  }
  // SG2 to SG4: a game's "Load my sprite" button: the menu, with a line saying why ('signin' | 'switch' | 'accounts').
  function openFor(why) {
    reason = MENU_REASONS[why] ? why : null;
    if (!panel.hidden) { panel.hidden = true; }
    toggle(true);
  }
  // whenClosed(fn): fn once, the next time the menu closes (a game in an expanded tile post: Raku's bar goes back, PG6).
  function whenClosed(fn) { closers.add(fn); }
  // Close on a click outside, or Escape. Escape closes only the menu: nothing else on the page hears it (an expanded
  // tile post behind the menu stays expanded; claude/raku-play-here-games-plan.md, PG6).
  document.addEventListener('pointerdown', (e) => { if (!panel.hidden && !panel.contains(e.target) && !button.contains(e.target)) toggle(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { e.stopImmediatePropagation(); toggle(false); button.focus(); } });
  auth.onChange(() => draw());
  if (install) install.onChange(() => draw());
  if (autoplay) autoplay.onChange(() => draw());
  if (articleTiles) articleTiles.onChange(() => draw());
  // A new look, or another character, draws the menu again; the button just pressed keeps the focus (keyboard, screen
  // readers).
  const drawKeepingFocus = () => {
    const was = panel.contains(document.activeElement) ? document.activeElement.getAttribute('data-focus-key') : null;
    draw();
    if (was) panel.querySelector(`[data-focus-key="${was}"]`)?.focus();
  };
  if (character) character.onChange(drawKeepingFocus);
  if (characterNotes) characterNotes.onChange((did) => { if (auth.current()?.did === did) drawKeepingFocus(); });
  if (look) look.onChange(drawKeepingFocus);
  draw();
  return { button, panel, toggle, draw, openFor, whenClosed };
}

/** What the "Start tiles in articles" switch does (SV7), under its name in the account menu. */
export const ARTICLE_TILES_SMALL = 'In posts made of tiles, a tile that only draws itself starts as you scroll to it, without a card. Off: each waits for Play here.';

/** An on/off switch for the Autoplay choice (AU5), drawn the same in the account menu and Tile posts' header. */
export function switchButton(autoplay, label) {
  const b = h('button', { type: 'button', class: 'rk-switch', role: 'switch', 'aria-label': label, 'aria-checked': autoplay.on ? 'true' : 'false',
    onclick: () => autoplay.set(!autoplay.on) });
  return b;
}
