// Daisy in Raku: you at seat 1, the table's bot at seat 2 (stage 3); saving a finished match to your own
// account since stage 4 (saving.js: Raku's own prompt, from your house's result only).
//
// Adapted from the bot part of the site's src/daisy/table.js (step 7 there): four pinned tiles on one page
// (your house, your player tile, a copy watching the bot's seat, and a second copy of the house playing
// seat 2 as the bot), with no relay: the page passes the two houses' messages straight to each other.
// The routing rules are the game's own (daisy-router.js, a copy). No timers against the bot, as on the
// site. The match lives in memory only: reloading starts a new one.
//
// Saving an unfinished match to a file and picking it up again (Dec 2026, daisy-save.js; DS1 to DS14): the house speaks
// the save-state protocol and holds the match; this driver answers its hello, passes a saved match to both houses, and
// shows the welcome-back card while they check it. `resume`: what app.js found in an opened file.
import { createRouter, QUIET_KINDS } from './daisy-router.js';
import { createFrames } from './frames.js';
import { BOT, TABLE_TIMES } from '../config.js';
import { h } from '../cards.js';
import { readStateMessage, startMessage, createStateHost } from '../save-state.js';
import { DAISY_SAVE_WORDS as SW, standing, saverOf, readCheckpoint, markPickedUp, checkpointAccount } from './daisy-save.js';

const UP = 'tiles-protocol-up-data-payload';
const STATUS_TEXT = {
  loading: 'Loading the tile…', slow: 'Still loading…', stuck: 'Still loading…',
  failed: "This tile couldn't be loaded.", stopped: 'This tile stopped answering.',
};
export const READER = Object.freeze({ handle: 'you', did: 'reader:you' });

export function mountDaisy(root, { table, mothership, log, setNote, setStatus, reader = READER, save, resume = null, auth = null, resolver = null, onSavable = () => {}, onPickedUp = () => {} }) {
  // A match picked up from a file belongs to the account that saved it (it's in the match, and holds the checkpoint).
  const saver = resume ? saverOf(resume.data) : null;
  const own = reader;                                  // you, if the file is refused and a new match starts instead
  if (saver) reader = saver;
  const seatBox = (role, label, who) => {
    const status = h('div', { class: 'seat-status' }, h('p', {}, 'Loading the tile…'), h('button', { type: 'button', class: 'seat-retry', hidden: true, onclick: () => frames.start(role) }, 'Try again'));
    const mount = h('div', { class: 'seat-mount' });
    const el = h('section', { class: `table-seat seat-${role}`, 'data-role': role, 'aria-label': label },
      h('div', { class: 'seat-line' }, h('b', {}, label), h('span', {}, who)),
      h('div', { class: 'seat-frame' }, mount, status));
    return { el, mount, status };
  };
  const youAre = (r) => (r === READER ? 'You' : `You · @${r.handle}`);
  const mine = seatBox('mine', 'Seat 1', youAre(reader));
  const theirs = seatBox('theirs', 'Seat 2', `@${BOT.handle} · the bot`);
  const houseMount = h('div', { class: 'hidden-mount' });
  const botMount = h('div', { class: 'hidden-mount' });
  const seats = h('div', { class: 'table-seats daisy-seats' }, mine.el, theirs.el);
  root.append(seats, houseMount, botMount);

  const me = { handle: reader.handle, did: reader.did, seat: 1 };
  const other = { did: BOT.did, handle: BOT.handle, seat: 2, here: true, bot: true };
  const hello = { mine: false, theirs: false };
  let houseSaid = false, houseReady = false, botSaid = false, botReady = false;
  let snapshot = null, botSnapshot = null, lastView = null, phase = null, result = null;
  // The save-state side: `card` is up until Carry on (or a new match); pickingUp: both houses take the saved match.
  const stateHost = createStateHost({ waitMs: 3000 });   // (longer than a tile's second: a slow phone draws two dice meanwhile)
  const sendState = (role, m) => frames.windowOf(role)?.postMessage(m, '*');
  let canSave = false, card = null, pickingUp = false, account = null;
  let waiters = [];
  // Which house has the saved match in hand (it says `opened`): a house is only told to pick it up after that. Its two
  // hellos (the table's and save-state's) arrive one after the other, and Carry on can fall between them.
  const has = { house: false, bot: false };

  const frames = createFrames({
    roles: ['house', 'mine', 'theirs', 'bot'],
    titles: { house: 'The house (referee)', mine: 'Your seat', theirs: "The bot's seat (watching)", bot: "The bot's house" },
    mothership,
    tileUrlFor: (role) => (role === 'house' || role === 'bot' ? table.house.uri : table.player.uri),
    mounts: { house: houseMount, mine: mine.mount, theirs: theirs.mount, bot: botMount },
    heights: { house: 200, mine: 560, theirs: 560, bot: 200 },
    times: TABLE_TIMES,
    onStatus,
    ping: (role, n) => router.fromPage(role, 'ping', { n }),
  });

  const router = createRouter({
    deliver(target, payload) {
      if (payload.kind === 'view' && target === 'mine') { lastView = payload; if (payload.view) onView(payload.view); }
      frames.send(target, payload);
    },
    // Against the bot, your house's messages for the other house go to the bot's house on this page. (The
    // shared view of your die has nobody to go to: the bot's own die isn't shown anywhere.)
    toRelay: (data) => (data && data.kind === 'die-view' ? null : router.toBot(data)),
    onPage,
    onLog: (e) => { if (!QUIET_KINDS.includes(e.kind)) log(e); },
  });

  const onMessage = (e) => {
    const d = e.data;
    if (!d || typeof d.action !== 'string' || !d.action.startsWith('tiles-protocol-up-')) return;
    const role = frames.roleOf(e.source);
    if (!role) return;
    frames.heard(role);
    if (d.action === UP) router.fromTile(role, d.payload);
    else if (role === 'house' || role === 'bot') fromState(role, readStateMessage(d));
  };
  addEventListener('message', onMessage);

  function fromState(role, m) {
    if (!m) return;
    if (m.type === 'hello') {
      sendState(role, startMessage((card || pickingUp) && resume?.status === 'ok' ? resume.data : null));
      if (role === 'house' && !canSave) { canSave = true; onSavable(); }
    } else if (m.type === 'state' && role === 'house') stateHost.answer(m, 'house');
  }

  function onStatus(role, status, extra) {
    if (role === 'house' || role === 'bot') {
      const changed = /changed since/.test(extra?.error?.message || '');
      const text = { slow: 'Still opening the table…', stuck: 'Still opening the table…',
        failed: changed ? "This table's tiles have changed since Raku's list was set up, so Raku won't use them." : role === 'bot' ? "The bot couldn't start." : "The table couldn't open.",
        stopped: role === 'bot' ? 'The bot stopped answering.' : 'The table stopped answering.' }[status] || null;
      setNote(text, ['stuck', 'failed', 'stopped'].includes(status) ? () => frames.start(role) : null);
      if (role === 'house' && (status === 'loading' || status === 'stopped')) { houseSaid = false; houseReady = false; has.house = false; tellPlayersHouse('gone'); }
      if (role === 'bot' && (status === 'loading' || status === 'stopped')) { botSaid = false; botReady = false; has.bot = false; }
      return;
    }
    const box = role === 'mine' ? mine.status : theirs.status;
    const text = STATUS_TEXT[status];
    box.hidden = !text;
    if (text) box.querySelector('p').textContent = text;
    box.querySelector('.seat-retry').hidden = !['stuck', 'failed', 'stopped'].includes(status);
    if (status === 'loading') hello[role] = false;
    if (status === 'ready' && extra.recovered) introduce(role);
  }
  const tellPlayersHouse = (state) => { for (const r of ['mine', 'theirs']) if (hello[r]) router.fromPage(r, 'presence', { who: 'house', state }); };

  function onPage(from, p) {
    if (from === 'bot') return onBot(p);
    switch (p.kind) {
      case 'hello':
        if (from === 'house') { houseSaid = true; setupHouse(); } else { hello[from] = true; introduce(from); }
        break;
      case 'state': snapshot = p.snapshot; break;
      case 'opened': has.house = p.ok; if (card) card.opened(p); else setupHouse(); break;
      case 'result':
        result = p.result;
        root.dataset.result = p.result.matchId;
        break;
      // Save in your seat: Raku's own prompt (saving.js), from your house's result.
      case 'save-request':
        if (from === 'mine') save({ result, seat: me.seat, tell: tellMine, ...(account ? { account } : {}) });
        break;
      case 'ignored':
        if (!['already had it'].includes(p.why)) log({ dir: 'drop', from: 'house', kind: p.about, why: p.why });
        break;
    }
  }

  const tellMine = (state, extra = {}) => { if (hello.mine) router.fromPage('mine', 'save-status', { state, ...extra }); };

  // The player tiles: yours, and the copy watching the bot's seat.
  function introduce(role) {
    if (!hello[role]) return;
    const done = role === 'mine' && result && save.savedFor?.(result.matchId);
    if (role === 'mine') router.fromPage('mine', 'seat', { seat: 1, handle: me.handle, watching: false });
    else router.fromPage('theirs', 'seat', { seat: 2, handle: other.handle, watching: true });
    if (lastView) frames.send(role, lastView);
    if (houseReady && houseSaid) router.fromPage(role, 'presence', { who: 'house', state: 'back' });
    if (role === 'mine') router.fromPage('mine', 'presence', { who: 'other', state: 'back' });
    if (done) tellMine('saved', { handle: done.handle });
  }

  function setupHouse() {
    if (!houseSaid || houseReady || card) return;
    const again = pickingUp && !snapshot;              // (the seats are in the saved match)
    if (again && !has.house) return;
    houseReady = true;
    router.fromPage('house', 'setup', { seat: 1, timers: 'bot', snapshot: snapshot || undefined, ...(again ? { resume: true } : {}) });
    if (!pickingUp) {
      router.fromPage('house', 'seated', { seat: 1, did: me.did, handle: me.handle });
      router.fromPage('house', 'seated', { seat: 2, did: other.did, handle: other.handle, bot: true });
    }
    router.fromPage('house', 'reconnected');
    tellPlayersHouse('back');
  }
  const tick = setInterval(() => { if (houseReady) router.fromPage('house', 'tick'); }, TABLE_TIMES.tick);

  // The bot's house: a second copy of the house, playing seat 2 by itself.
  function onBot(p) {
    switch (p.kind) {
      case 'hello': botSaid = true; setupBot(); break;
      case 'state': botSnapshot = p.snapshot; break;
      case 'opened': has.bot = p.ok; setupBot(); break;
      case 'ignored': if (!['already had it'].includes(p.why)) log({ dir: 'drop', from: 'bot', kind: p.about, why: p.why }); break;
    }
  }
  function setupBot() {
    if (!botSaid || botReady || card) return;
    const again = pickingUp && !botSnapshot;
    if (again && !has.bot) return;
    botReady = true;
    router.fromPage('bot', 'setup', { seat: 2, timers: 'bot', bot: true, snapshot: botSnapshot || undefined, ...(again ? { resume: true } : {}) });
    if (!pickingUp) {
      router.fromPage('bot', 'seated', { seat: 1, did: me.did, handle: me.handle });
      router.fromPage('bot', 'seated', { seat: 2, did: BOT.did, handle: BOT.handle, bot: true });
    }
    router.fromPage('bot', 'reconnected');           // ask your house for anything it sent before the bot was ready
  }

  function onView(v) {
    phase = v.phase;
    if (waiters.length && !botsTurn(v)) { const w = waiters; waiters = []; w.forEach((f) => f()); }
    setStatus(phase === 'over' ? `Match over · playing @${BOT.handle}, the table's bot` : `Playing @${BOT.handle}, the table's bot`);
  }
  setStatus(`Playing @${BOT.handle}, the table's bot`);

  // ---------- saving the match so far (daisy-save.js) ----------
  const botsTurn = (v) => v.phase === 'playing' && v.turn === 2;
  /** The match so far, from the house: waits for the bot's turn to end (DS4). → { ok, data } or { ok: false, why } */
  async function askMatch({ onWait = () => {} } = {}) {
    if (lastView?.view && botsTurn(lastView.view)) { onWait(); await new Promise((r) => waiters.push(r)); }
    if (gone) return { ok: false, why: 'no-answer' };
    const v = lastView?.view;
    if (!v || v.phase !== 'playing') return { ok: false, why: v?.phase === 'over' ? 'over' : 'before' };
    if (v.turn !== 1 || v.rolling || v.turnRolls.length) return { ok: false, why: 'mid-turn' };
    const got = await stateHost.ask((m) => sendState('house', m), 'house');
    return got.ok ? got : { ok: false, why: 'no-answer' };
  }

  // ---------- the welcome-back card (DS1, DS2, DS5, DS7) ----------
  // The table loads out of sight while the house replays the match and Raku reads the account's checkpoint.
  function welcomeBack() {
    seats.classList.add('daisy-seats-waiting');
    const text = h('p', { class: 'daisy-back-text' }, SW.checking);
    const check = h('p', { class: 'daisy-back-check', hidden: true });
    const once = h('p', { class: 'small', hidden: true }, SW.once);
    const line = h('p', { class: 'small daisy-back-line', role: 'status', 'aria-live': 'polite' });
    const actions = h('div', { class: 'actions' });
    const el = h('section', { class: 'daisy-back', 'aria-label': 'Welcome back' }, h('h2', {}, 'Welcome back'), text, check, once, actions, line);
    seats.before(el);
    setStatus('A saved match');
    const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, label);
    let summary = null, read = null, settled = false, busy = false;
    const matchId = resume.data?.match?.matchId;
    const leave = () => { el.remove(); card = null; seats.classList.remove('daisy-seats-waiting'); setStatus(`Playing @${BOT.handle}, the table's bot`); setupHouse(); setupBot(); onSavable(); };
    function refuse(words) {
      settled = true;
      el.dataset.state = 'refused';
      text.textContent = words; check.hidden = once.hidden = true; line.textContent = '';
      actions.replaceChildren(btn('Start a new match', () => { me.handle = own.handle; me.did = own.did; mine.el.querySelector('.seat-line span').textContent = youAre(own); leave(); }, 'primary'));
    }
    function draw() {
      if (settled || !summary || !read) return;
      settled = true;
      if (read.says !== 'ok') { refuse(read.says === 'older' ? SW.older : read.says === 'used' ? SW.used : SW.unknown(saver.handle)); return; }
      el.dataset.state = 'ready';
      text.textContent = standing(summary);
      check.textContent = SW.checked; check.hidden = once.hidden = false;
      const go = btn('Carry on', carryOn, 'primary');
      actions.replaceChildren(go);
      go.focus();
    }
    async function lookUp() {
      read = null; settled = false; line.textContent = '';
      try { read = await readCheckpoint({ resolver, table, saver, matchId, file: resume.file }); draw(); } catch {
        if (gone || !card) return;
        el.dataset.state = 'unreachable';
        text.textContent = SW.unreachable;
        actions.replaceChildren(btn('Try again', () => { text.textContent = SW.checking; actions.replaceChildren(); lookUp(); }, 'primary'));
      }
    }
    function carryOn() {
      if (busy) return;
      checkpointAccount({
        auth, table, host: root.closest('.table-wrap') || root, want: saver, say: (t) => { line.textContent = t; },
        title: `Sign in as @${saver.handle}`, lede: 'This match belongs to that account: signing in picks it up.',
        onReady: async (acct) => {
          if (busy || !card) return;
          busy = true; actions.querySelectorAll('button').forEach((b) => { b.disabled = true; });
          line.textContent = 'Picking up your match…';
          try { await markPickedUp({ auth, table, account: acct, matchId, read }); } catch (err) {
            busy = false;
            if (gone || !card) return;
            if (err?.code === 'swap') { lookUp(); return; }       // saved again or picked up elsewhere meanwhile
            console.error('[raku] daisy pick-up failed', err);
            line.textContent = err?.code === 'scope' ? err.message : 'Couldn’t pick it up just now. Try again in a moment.';
            actions.querySelectorAll('button').forEach((b) => { b.disabled = false; });
            return;
          }
          if (gone) return;
          account = acct; me.handle = acct.handle;
          pickingUp = true;
          leave();
          onPickedUp();
        },
      });
    }
    card = {
      el,
      opened(p) { if (el.dataset.state === 'refused') return; if (!p.ok) { refuse(SW.bad); return; } summary = p; draw(); },
    };
    if (resume.status !== 'ok' || !saver || !matchId) refuse(SW.bad); else lookUp();
  }
  let gone = false;
  if (resume) welcomeBack();

  // ---------- after a save: the match has moved into the file (owner, Dec 21: a move, as a tile's new tab) ----------
  const hold = (on) => { seats.inert = !!on; };
  function moved(again) {
    const el = h('section', { class: 'daisy-back', 'data-state': 'moved', 'aria-label': 'Match saved' }, h('h2', {}, 'Match saved'), h('p', { class: 'daisy-back-text' }, SW.moved),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: startOver }, 'Start a new match'),
        h('button', { type: 'button', onclick: again }, 'Download the file again')));
    card = { el, opened() {} };
    seats.classList.add('daisy-seats-waiting');
    seats.before(el);
    root.closest('.pane')?.querySelector('.save-state-hint')?.remove();
    setStatus('Match saved');
    onSavable();
  }
  // A fresh table in the same tab: every tile started again, nothing kept from the match that left.
  function startOver() {
    card.el.remove(); card = null;
    pickingUp = false; account = null; canSave = false;
    snapshot = botSnapshot = lastView = phase = result = null;
    delete root.dataset.result;
    const cur = auth?.current();
    const you = cur ? { did: cur.did, handle: cur.handle } : READER;
    me.did = you.did; me.handle = you.handle;
    mine.el.querySelector('.seat-line span').textContent = youAre(you);
    seats.classList.remove('daisy-seats-waiting');
    hold(false);
    setStatus(`Playing @${BOT.handle}, the table's bot`);
    for (const r of ['house', 'mine', 'theirs', 'bot']) frames.start(r);
    onSavable();
  }

  frames.start('house'); frames.start('mine'); frames.start('theirs'); frames.start('bot');

  return {
    frames, router, hello,
    get phase() { return phase; }, get result() { return result; }, get snapshot() { return snapshot; }, get botSnapshot() { return botSnapshot; },
    /** Can this match be saved to a file (the house speaks save-state, and the card is gone)? The account a picked-up match belongs to. */
    get canSaveFile() { return canSave && !card; }, get account() { return account; }, askMatch, hold, moved,
    dispose() { gone = true; waiters.forEach((f) => f()); waiters = []; frames.stop(); clearInterval(tick); removeEventListener('message', onMessage); },
  };
}
