// The "In port" panel (claude/ship-captain-crew-plan.md, SC44 to SC63, from the approved mockup): what in-port.js knows,
// drawn by Raku inside the box under its own line or its pot (game-promises.js). Everything from other people (names of
// lists, handles) goes in as plain text. The words that are the game's own ("In port today", "still at sea") come from
// its entry (GAME_SAVES[...].port in config.js); the rest are here.

import { h } from './cards.js';

export const PORT_WORDS = Object.freeze({
  yesterday: 'Yesterday', today: 'Today', change: 'Change list', back: 'Back', use: 'Use it',
  checked: 'Raku replayed each game here, and they all check out.',
  honor: 'The daily runs on honor: the day comes from each player’s own device. Saved games are public, so anyone can put you on a list and see your scores.',
  pick: 'Pick a Bluesky list, and Raku shows you how the people on it did.',
  paste: 'Or paste a link to anyone’s list:',
  noLists: 'You don’t have any Bluesky lists yet. Paste a link to anyone’s:',
  listsFailed: 'Raku couldn’t read your lists just now. You can still paste a link to a list:',
  remembers: 'Raku remembers your choice in this browser, for this account.',
  signIn: 'Sign in to pick a list and see how the people on it did.',
  ownUnread: 'Raku couldn’t read your own saved games just now, so today’s scores stay hidden.',
  again: 'Try again',
});
export const LIST_PROBLEMS = Object.freeze({
  link: 'That isn’t a link to a list. It looks like https://bsky.app/profile/…/lists/…',
  gone: 'Raku couldn’t find that list. It may have been deleted.',
  kind: 'That’s a moderation list. Choose an ordinary list of people.',
  network: 'Raku couldn’t read that list just now.',
});
const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;

/** The lines under a day's rows: what checked out, what didn't, and what Raku couldn't read. → [{ text, warn }] */
export function notesFor(v, { total = 0, most = 100 } = {}) {
  const out = [];
  if (v.failed) out.push({ text: v.failed === 1 ? 'One game didn’t check out, so it isn’t shown.' : `${v.failed} games didn’t check out, so they aren’t shown.` });
  if (v.failedPast) out.push({ text: v.failedPast === 1 ? 'One earlier game didn’t check out, so it doesn’t count in a streak.' : `${v.failedPast} earlier games didn’t check out, so they don’t count in a streak.` });
  if (!v.failed && !v.failedPast && v.rows.length) out.push({ text: PORT_WORDS.checked });
  if (v.unread) out.push({ text: `Raku couldn’t reach ${v.unread === 1 ? 'one person’s server' : `${v.unread} people’s servers`}, so someone may be missing.`, warn: true });
  if (total > most) out.push({ text: `This list has ${total} people. Raku checked the first ${most}.` });
  return out;
}
/** Before you've saved (SC44): how many are in, never who or how they did. */
export const waitingLine = (n) => (n === 0 ? 'No one on your list has played yet today. Once you save your game, you’ll see their scores as they come in.'
  : n === 1 ? '1 person on your list has played. Save your game to see their score.' : `${n} people on your list have played. Save your game to see their scores.`);

/**
 * port: createInPort's; words: the game's port entry; onSignIn(). → { el, word, count(), onChange(fn), start(), opened(), end() }.
 * What was open (Yesterday, the picker) goes back to today when the box opens again.
 */
export function createPortPanel({ port, words, onSignIn }) {
  const el = h('div', { class: 'ip' });
  let day = 'today', picking = false, lists = null, trouble = '', busy = false, typed = '';
  const btn = (text, onclick, cls = 'ip-btn') => h('button', { type: 'button', class: cls, onclick }, text);
  const para = (text, cls) => h('p', { class: cls }, text);
  const head = (title, ...right) => h('div', { class: 'ip-head' }, h('h3', {}, title), ...right);

  function row(r) {
    return h('tr', { class: r.you ? 'ip-me' : null },
      h('td', { class: 'ip-who' }, h('span', { class: 'ip-name', title: r.handle ? `@${r.handle}` : r.did }, r.handle ? `@${r.handle}` : r.did), r.you ? h('span', { class: 'ip-you' }, 'you') : null),
      h('td', { class: 'ip-score' }, String(r.score)), h('td', { class: 'ip-streak' }, `${r.streak} ${r.streak === 1 ? 'day' : 'days'}`));
  }
  const table = (v) => (v.rows.length ? h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, h('span', { class: 'ip-sr' }, 'Player')), h('th', { scope: 'col' }, 'Score'), h('th', { scope: 'col' }, 'Streak'))), h('tbody', {}, ...v.rows.map(row))) : null);
  const listLine = (s) => h('p', { class: 'ip-quiet ip-list' }, h('span', {}, `List: ${s.name}`), btn(PORT_WORDS.change, () => pick(true), 'linkish'));
  const honor = () => para(PORT_WORDS.honor, 'ip-honor');

  function dayPart(s) {
    const then = day === 'yesterday';
    const swap = btn(then ? PORT_WORDS.today : PORT_WORDS.yesterday, () => { day = then ? 'today' : 'yesterday'; draw(); el.querySelector('.ip-swap')?.focus(); }, 'ip-btn ip-swap');
    const top = head(then ? words.yesterday : words.today, swap);
    if (s.status === 'loading') return [top, para(words.loading), listLine(s), honor()];
    if (s.status === 'error') return [head(words.today), para(LIST_PROBLEMS[s.problem] || LIST_PROBLEMS.network), h('p', {}, btn(PORT_WORDS.again, () => port.refresh({ fresh: true }))), listLine(s)];
    const v = s.view(then ? s.yesterday : s.today);
    if (!then && s.saved === null) return [top, para(PORT_WORDS.ownUnread), h('p', {}, btn(PORT_WORDS.again, () => port.refresh({ fresh: true }))), listLine(s), honor()];
    if (!then && !s.saved) return [top, para(waitingLine(v.others)), ...notesFor({ ...v, rows: [], failed: 0, failedPast: 0 }, s).map(note), listLine(s), honor()];
    const first = !then && v.others === 0 && !v.unread && !v.failed;
    return [top, first ? h('p', {}, `${words.first} `, btn('See yesterday', () => { day = 'yesterday'; draw(); el.querySelector('.ip-swap')?.focus(); }, 'linkish')) : null,
      then && !v.rows.length ? para(words.none) : null, table(v),
      v.atSea ? para(`${v.atSea} ${then ? words.awayThen : words.away}`, 'ip-sea') : null, ...notesFor(v, s).map(note), listLine(s), honor()];
  }
  const note = (n) => para(n.text, n.warn ? 'ip-quiet ip-warn' : 'ip-quiet');

  function pickPart(s) {
    const chosen = (l) => { picking = false; trouble = ''; typed = ''; day = 'today'; port.choice.set(s.me.did, l); el.querySelector('button')?.focus(); };
    const input = h('input', { type: 'text', class: 'ip-link', 'aria-label': 'A link to a list', placeholder: 'https://bsky.app/profile/…/lists/…', autocomplete: 'off', spellcheck: 'false', oninput: () => { typed = input.value; } });
    input.value = typed;
    const form = h('form', { class: 'ip-paste', onsubmit: async (e) => {
      e.preventDefault();
      if (busy) return;
      const who = s.me.did;
      busy = true; trouble = ''; draw();
      let l = null, bad = '';
      try { l = await port.names.find(typed); } catch (err) { bad = LIST_PROBLEMS[err && err.code] || LIST_PROBLEMS.network; }
      busy = false;
      if (port.me()?.did !== who) { draw(); return; }
      if (l) { chosen(l); return; }
      trouble = bad; draw(); el.querySelector('.ip-link')?.focus();
    } }, input, h('button', { type: 'submit', class: 'ip-btn primary', disabled: busy }, busy ? 'Looking…' : PORT_WORDS.use));
    const mine = lists && lists.did === s.me.did && lists.all ? lists : null;
    return [head(s.list ? 'Choose a list' : words.choose, s.list ? btn(PORT_WORDS.back, () => pick(false)) : null), para(PORT_WORDS.pick),
      !mine ? para('Reading your lists…', 'ip-quiet') : null,
      ...(mine?.all ?? []).map((l) => h('button', { type: 'button', class: 'ip-pick', onclick: () => chosen(l) }, h('span', {}, l.name), l.count === null ? null : h('small', {}, people(l.count)))),
      para(mine?.failed ? PORT_WORDS.listsFailed : mine && !mine.all.length ? PORT_WORDS.noLists : PORT_WORDS.paste), form,
      trouble ? h('p', { class: 'ip-quiet ip-warn', role: 'alert' }, trouble) : null, para(PORT_WORDS.remembers, 'ip-quiet')];
  }
  function readLists(did) {
    if (lists && lists.did === did && (lists.all || lists.loading)) return;
    const mine = { did, all: null, loading: true, failed: false };
    lists = mine;
    port.names.listsOf(did).then((all) => { mine.all = all; }, () => { mine.all = []; mine.failed = true; }).then(() => { mine.loading = false; if (lists === mine) draw(); });
  }
  function pick(on) { picking = on; trouble = ''; if (on) lists = null; draw(); (el.querySelector('.ip-head button') || el.querySelector('button'))?.focus(); }

  let shown = false;
  function draw() {
    if (!shown) return;
    const s = port.state();
    if (s.status === 'signed-out') { el.replaceChildren(head(words.choose), para(PORT_WORDS.signIn), h('p', {}, btn('Sign in', onSignIn, 'ip-btn primary'))); return; }
    const choosing = picking || !s.list;
    if (choosing) readLists(s.me.did);
    // (a redraw while typing keeps the keys where they were)
    const typing = el.ownerDocument.activeElement?.classList?.contains('ip-link') && el.contains(el.ownerDocument.activeElement);
    el.replaceChildren(...(choosing ? pickPart(s) : dayPart(s)).filter(Boolean));
    if (typing) el.querySelector('.ip-link')?.focus();
  }
  port.onChange(draw);
  return {
    el, word: words.word, count: () => port.count(), onChange: (fn) => port.onChange(fn), start: () => port.start(),
    /** The panel shows (true: from today, and read again when the answers are old) or not. */
    show(on) { if (on && !shown) { day = 'today'; picking = false; trouble = ''; port.refresh(); } shown = on; draw(); },
    end: () => port.end(),
  };
}
