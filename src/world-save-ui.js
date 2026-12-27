// Saving a block world to your account (claude/classicube-round7-notes.md, W1 to W5, W10, Dec 2026): Raku's own sheet,
// drawn outside the tile (as game-save-ui.js), when a block-building tile hands it a world it just saved (world-saved).
//   - a picture of the view (the tile's poster), the world's size, a title (from the game's file name, editable) and the
//     licence: the first save asks, with one line on each (W3, no silent default); later saves show the one this
//     account chose last, with Change;
//   - said plainly (W1, W2): saved worlds are public; the licence says whether Raku saves others a copy, a request Raku
//     honours, not a lock;
//   - saving the same world again in this visit updates its record (Save), or makes another (Save as a new world) (W5);
//   - signed out: sign in here (asking for the upload permission at the same time); signed in without it: "Sign in again
//     to allow saving worlds" (W10), from the click (the small window opens first);
//   - too big (W4): said plainly, with what Raku's limits are, and nothing saved;
//   - a world the tab opened (step 4, opened()): your own saves back to its record (Save) or as a new one; someone
//     else's is saved as your own copy naming it (basedOn) only when its licence allows (W2): CC0 and CC BY ("based on …
//     by @handle"), CC BY-SA (credited, the copy's licence locked to CC BY-SA); all rights reserved or any other licence:
//     no copy, said plainly (a request Raku honours). Renaming it in the game doesn't change that.
//   - a rolled world's recipe (Mandala Blocks stage 4, S4-3): the tile's when it sends one, otherwise the record's own
//     (saving again, a copy, a world opened in another tile and saved there); a world the tile rolled itself in this tab
//     (it sends a recipe) is a new world, not the record the tab opened nor a copy of it.
// The file goes up as it is (application/gzip, W8), then the poster (image/jpeg), then the record, written with the blob
// references the account server gave back. Nothing is told to the tile (the game has already saved it in its own files).
//   - "Who can see it" (PW7, private worlds stage 2; claude/blocks-private-worlds-notes.md): Everyone (as before, the
//     default) or "Only me and people I add", with PW7's one line. Part D1: on every new world, copies included; a world
//     saved again shows what it is, and choosing the other one saves a new world (Save as a new world: the one saved
//     before stays as it is). privateOn() says whether to offer it. A private world goes into a space of its own
//     (private-worlds.js), with no record link and no Post it (a post is public).
//   - a friend's Save in a private world shared with them (part D1): their own copy where the world's licence allows
//     (copyRule, as public copies), always private (no choice: "only they can make it public"), the file and picture
//     uploaded again from the friend's account, basedOn naming the builder's at:space/… address (it stays inside the
//     friend's space) with the credit as public copies have. A world based on someone's private world stays private when
//     saved again or as a new world.
//   - in a room's building-together session (private worlds stage 3, S3-5, S3-6; roomSession()): no choice; the session's
//     private world saves back into its space ("Who can see it: Only you and people you add"), a friend's copy stays
//     private, and anything else saves for Everyone, a world never saved with "To keep a world private, save it privately
//     on your own first, then build together." (a session is private from its start or never).
//   - the pet's home (Dango Blocks stage 4, claude/dango-blocks-plan.md, DG18; petHome()): the first save of a home the
//     tile rolled marks its record (home: true), only in the account whose pet it is, and saving it again keeps the mark.
//     Save as a new world makes an ordinary world: the home stays the one it was. In Dango Blocks a save in place names the
//     tile petTileRef says.
//     homeChanged(): another world was made the home in My worlds while this one is open; and since that may have happened in
//     another window or on another device, a save in place reads the record's own mark first (homeNow).
//   - MT6: a save in place keeps naming the tile the world was made in when another tile saves it (keptTile).
// host: where the sheet goes (a tab's pane); wide: over Raku's whole window (a tile playing in a post).
import { WORLDS, WORLD_SCOPE, SIGNIN_PROMISE, PRIVATE_WORLDS, recordLink } from './config.js';
import { savePrivately, basedOnPrivate } from './private-worlds.js';
import { SignInNeeded } from './auth.js';
import { h } from './cards.js';
import { openDialog, signInForm, blockedBox } from './signin-ui.js';
import { newTid } from './tables/daisy-shared/tid.js';
import { LICENCES, offeredLicence, licenceName, titleFromName, cleanTitle, sizeLine, bytesLine, tooBigWords, worldRecord, createLicenceMemory, copyRule, keptTile, petTileRef } from './worlds.js';
import { nameGateways } from './portals.js';
import { GATES_UNLINKED } from './private-gateways.js';

const at = (hd) => `@${hd}`;
/** S3-6: a world never saved, saved from a room's building-together session, is public. */
export const SESSION_PUBLIC_ONLY = 'To keep a world private, save it privately on your own first, then build together.';

export function createWorldSaver({ auth, host, wide = false, storage = globalThis.localStorage, tileRef = () => null, onPost = null,
  beforeOpen = () => {}, onClosed = () => {}, onSaved = () => {}, newKey = () => newTid(), now = () => new Date().toISOString(), makeUrl = (b) => URL.createObjectURL(b),
  privateOn = () => false, roomSession = () => false, petHome = () => null, homeNow = null, indexKnown = new Set() }) {
  const licences = createLicenceMemory(storage);
  // This visit's saved worlds, by the game's file name: { rkey, uri, cid, createdAt, title, license } (W5: saving the same
  // world again updates its record).
  const saved = new Map();
  // The world this tab opened, if any (step 4): { uri, cid, did, rkey, name, title, license, handle, createdAt, basedOn }.
  let origin = null;
  let dialog = null;
  let job = null;                       // { world, title, license, choosing, busy, posterUrl }

  const actions = (...b) => h('div', { class: 'actions' }, ...b.filter(Boolean));
  const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, label);
  const SA = LICENCES[2].value;

  // What saving this world means for this account: its own world saved again ('mine', with the record it updates), a
  // copy of someone else's ('copy' or, when its licence doesn't allow copies, 'nocopy'), or a new world ('new').
  function modeFor(account, name, rolled = false) {
    const s = saved.get(name);
    if (s && s.did === account.did) return { kind: 'mine', before: s };
    // (the tile sends a recipe only for a world it rolled itself, never for the one it was handed: a new world)
    if (rolled && !s) return { kind: 'new' };
    if (origin && origin.did === account.did && origin.name === name) {
      const lock = origin.basedOn && origin.license === SA ? SA : null;      // (a copy of a CC BY-SA world stays CC BY-SA)
      return { kind: 'mine', before: { rkey: origin.rkey, uri: origin.uri, cid: origin.cid, createdAt: origin.createdAt, title: origin.title,
        license: origin.license, did: origin.did, basedOn: origin.basedOn, lock, gates: origin.gates || null, recipe: origin.recipe || null,
        private: !!origin.private, skey: origin.skey || null, tileRef: origin.tileRef || null, home: !!origin.home } };
    }
    // A friend's private world (part D1): read-only (PW1), so a Save is their own copy, where its licence allows; always
    // private (fromPrivate).
    if (origin && origin.did !== account.did) {
      const rule = copyRule(origin.license);
      const fromPrivate = !!origin.private;
      return rule.allowed ? { kind: 'copy', from: origin, rule, fromPrivate } : { kind: 'nocopy', from: origin, fromPrivate };
    }
    return { kind: 'new' };
  }

  function show(build) {
    if (!dialog || dialog.closed) {
      beforeOpen();
      dialog = openDialog(host, { label: 'Save this world to your account', cls: wide ? 'rk-wide rk-world-dialog' : 'rk-world-dialog',
        onClose: () => { const j = job; job = null; if (j?.posterUrl) { try { URL.revokeObjectURL(j.posterUrl); } catch { /* fine */ } } onClosed(); } });
    }
    dialog.body.replaceChildren(...build().filter(Boolean));
    dialog.body.querySelector('button.primary, input:not([readonly])')?.focus();
  }

  /** A world the tile saved, as readWorldSaved() found it ({ world } or { tooBig }). */
  function request(found) {
    if (job && job.busy) return false;                       // saving the last one: this one waits for the game's next save
    if (found.tooBig) { job = { tooBig: found }; tooBig(found); return true; }
    const w = found.world;
    const before = saved.get(w.name);
    const title = job && job.world && job.world.name === w.name ? job.title
      : (before ? before.title : origin && origin.name === w.name ? origin.title : titleFromName(w.name));
    if (job?.posterUrl) { try { URL.revokeObjectURL(job.posterUrl); } catch { /* fine */ } }
    const same = job && job.world && job.world.name === w.name;
    const keepWho = same ? job.who : 'everyone';
    job = { world: w, title, license: null, choosing: false, busy: false, who: keepWho, whoTouched: same ? !!job.whoTouched : false,
      posterUrl: w.poster ? makeUrl(new Blob([w.poster.bytes], { type: 'image/jpeg' })) : null };
    const cur = auth.current();
    if (!cur) askSignIn(); else ask(cur);
    return true;
  }

  function tooBig(r) {
    show(() => [
      h('h2', {}, 'This world is too big to save to your account'),
      h('p', { class: 'rk-lede' }, tooBigWords(r)),
      h('p', {}, 'It is still saved in the game for this visit. Download (on the game’s save screen) keeps a copy on your computer where the site allows it.'),
      actions(btn('Close', () => dialog.close(), 'primary')),
    ]);
  }

  const poster = () => (job.posterUrl ? h('img', { class: 'rk-world-poster', src: job.posterUrl, alt: 'The view in the game when it was saved',
    width: job.world.poster.width, height: job.world.poster.height }) : null);
  const facts = () => h('p', { class: 'rk-world-facts' }, `${sizeLine(job.world.size)} · ${bytesLine(job.world.bytes.length)}`);

  function askSignIn({ reason = '', notice = '' } = {}) {
    const form = signInForm({
      auth, button: 'Sign in',
      scope: () => WORLD_SCOPE,
      onDone: () => ask(auth.current(), { notice: `Signed in as ${at(auth.current().handle)}.` }),
      goHere: (who, scope) => auth.signInHere(who, scope, 'world-save'),
      hereNote: 'Other tabs will reload, and this world goes with the tile: save it in the game again afterwards.',
    });
    show(() => [
      h('h2', {}, 'Save this world to your account?'),
      notice ? h('p', { class: 'rk-notice' }, notice) : null,
      poster(), facts(),
      h('p', { class: 'rk-lede' }, reason || 'Sign in to save it. Saving worlds also needs permission to upload the world’s file and its picture; your account server asks for both at once.'),
      form.el,
      actions(btn('Not now', () => dialog.close())),
      h('div', { class: 'rk-details' }, h('p', { class: 'rk-promise' }, SIGNIN_PROMISE)),
    ]);
  }

  // The licence: Raku's four, each with its line (W3). The first save asks; afterwards the last choice is shown, with Change.
  function licencePart(account, refresh, mode) {
    const lock = mode.kind === 'copy' ? mode.rule.lock : mode.kind === 'mine' ? mode.before.lock : null;
    if (lock) {
      job.license = lock;
      return h('div', { class: 'rk-world-licence' }, h('p', {}, h('b', {}, 'Licence: '), licenceName(lock)),
        h('p', { class: 'small' }, 'Copies of a CC BY-SA world stay CC BY-SA.'));
    }
    // (a world saved again starts from its own licence; a new one from the one this account chose last)
    const start = mode.kind === 'mine' && offeredLicence(mode.before.license) ? mode.before.license : licences.get(account.did);
    if (!job.license && start && !job.choosing) job.license = start;
    if (job.license && !job.choosing) {
      return h('div', { class: 'rk-world-licence' },
        h('p', {}, h('b', {}, 'Licence: '), licenceName(job.license), ' ', h('button', { type: 'button', class: 'linkish', onclick: () => { job.choosing = true; refresh(); } }, 'Change')),
        h('p', { class: 'small' }, offeredLicence(job.license)?.line || ''));
    }
    const name = `rk-licence-${Math.random().toString(36).slice(2, 8)}`;
    return h('fieldset', { class: 'rk-world-licences' },
      h('legend', {}, 'Licence: what others may do with a copy'),
      ...LICENCES.map((l) => h('label', { class: 'rk-world-licence-row' },
        h('input', { type: 'radio', name, value: l.value, checked: job.license === l.value,
          onchange: () => { job.license = l.value; job.choosing = false; refresh(); } }),
        h('span', {}, h('b', {}, l.name), h('span', { class: 'rk-world-licence-line' }, l.line)))));
  }

  // "Who can see it" (PW7; part D1): Everyone (the default) or only me and people I add, on every new world, copies
  // included. A world saved again starts from what it is; choosing the other one means a new world (said, and only Save
  // as a new world is offered). A world from someone's private world (a friend's copy, or a world based on one) is
  // always private: one line, no choice.
  const alwaysPrivate = (mode) => (mode.kind === 'copy' && mode.fromPrivate) || (mode.kind === 'mine' && basedOnPrivate(mode.before.basedOn));
  const nowWho = (mode) => (mode.kind === 'mine' && mode.before.private ? 'private' : 'everyone');
  function settleWho(mode) {
    if (!job) return;
    if (alwaysPrivate(mode)) { job.who = 'private'; return; }
    if (!privateOn()) { job.who = mode.kind === 'mine' ? nowWho(mode) : 'everyone'; return; }
    if (!job.whoTouched) job.who = nowWho(mode);
  }
  // Does Save (not Save as a new world) keep what the world is? (false: only a new world can be saved)
  const whoChanged = (mode) => mode.kind === 'mine' && job && job.who !== nowWho(mode);
  function whoPart(refresh, mode) {
    if (alwaysPrivate(mode)) {
      const by = mode.kind === 'copy' ? mode.from.handle : null;
      return h('div', { class: 'rk-world-who' }, h('p', {}, h('b', {}, 'Who can see it: '), 'Only you and people you add'),
        h('p', { class: 'small' }, by ? `Your copy is private: only you and people you add can open it. It comes from @${by}’s private world, so only they can make it public.`
          : 'It comes from someone else’s private world, so it stays private: only they can make it public.'));
    }
    if (!privateOn()) {
      if (!roomSession()) return null;
      // S3-5, S3-6: in a room's session, what it is, no choice
      if (goesPrivate(mode)) return h('div', { class: 'rk-world-who' }, h('p', {}, h('b', {}, 'Who can see it: '), 'Only you and people you add'));
      return h('div', { class: 'rk-world-who' }, h('p', {}, h('b', {}, 'Who can see it: '), 'Everyone'),
        mode.kind === 'mine' ? null : h('p', { class: 'small' }, SESSION_PUBLIC_ONLY));
    }
    const name = `rk-who-${Math.random().toString(36).slice(2, 8)}`;
    const row = (value, label, line) => h('label', { class: 'rk-world-licence-row' },
      h('input', { type: 'radio', name, value, checked: job.who === value, onchange: () => { job.who = value; job.whoTouched = true; refresh(); } }),
      h('span', {}, h('b', {}, label), line ? h('span', { class: 'rk-world-licence-line' }, line) : null));
    return h('fieldset', { class: 'rk-world-licences rk-world-who' },
      h('legend', {}, 'Who can see it'),
      row('everyone', 'Everyone', 'Anyone with the link can open it and look around.'),
      row('private', 'Only me and people I add', PRIVATE_WORLDS.notSecret),
      whoChanged(mode) ? h('p', { class: 'small' }, mode.before.private
        ? 'This world is private. Saving it for everyone makes a new public world; the private one stays as it is.'
        : 'This world is public. Saving it privately makes a new private world; the public one stays as it is.') : null);
  }
  // Will this save be private? (a world saved again: what it is; a new world, Save as a new world or a copy: the choice)
  const goesPrivate = (mode, asNew = false) => {
    if (alwaysPrivate(mode)) return true;
    if (mode.kind === 'mine' && !asNew) return !!mode.before.private;
    return job && job.who === 'private';
  };

  // petHome(): { did } of the account whose pet Dango Blocks was handed in this tab, or null (every other tile).
  const isHome = (mode, account, w, asNew = false) => (mode.kind === 'mine' ? !asNew && !!mode.before.home
    : mode.kind === 'new' && !!w.home && petHome()?.did === account.did);
  const tileFor = async (before, w) => (petHome() ? petTileRef(before, tileRef(), w.bytes) : keptTile(before, tileRef()));

  // Is the world a save in place replaces still the home (or has it become one)? Its record says; when it can't be read, what was
  // known when it was opened. Dango Blocks only.
  async function stillHome(before) {
    if (!homeNow || !petHome()) return !!before.home;
    try { return await homeNow(before); } catch { return !!before.home; }
  }

  function noCopy(mode) {
    const f = mode.from;
    const why = offeredLicence(f.license)
      ? `“${f.title}” by @${f.handle} is ${licenceName(f.license)}: its builder asked that copies not be saved, and Raku honours that.`
      : `“${f.title}” by @${f.handle} has no licence that allows copies (${licenceName(f.license)}), so Raku doesn’t save one.`;
    show(() => [
      h('h2', {}, 'Raku doesn’t save copies of this world'),
      h('p', { class: 'rk-lede' }, why),
      h('p', {}, mode.fromPrivate ? 'Your changes stay in the game for this visit. Nothing is saved into their world.' : 'Your changes stay in the game for this visit.'),
      actions(btn('Close', () => dialog.close(), 'primary')),
    ]);
  }

  function ask(account, { notice = '' } = {}) {
    const j = job;
    const refresh = () => { if (job === j) ask(account, { notice }); };
    const mode = modeFor(account, j.world.name, !!j.world.recipe);
    if (mode.kind === 'nocopy') { noCopy(mode); return; }
    settleWho(mode);
    const changed = whoChanged(mode);                 // (Save would change what it is: only a new world)
    const priv = goesPrivate(mode, changed);
    const canWrite = auth.coversWorlds(account.did) && auth.coversUploads(account.did) && (!priv || auth.coversPrivateWorlds(account.did));
    const before = mode.kind === 'mine' ? mode.before : null;
    const status = h('p', { class: 'rk-status', role: 'status', 'aria-live': 'polite' });
    const blockedHolder = h('div', {});
    const title = h('input', { type: 'text', class: 'rk-world-title', maxlength: '300', 'aria-label': 'The world’s title', value: j.title,
      oninput: () => { j.title = title.value; } });
    const others = auth.list().filter((a) => a.did !== account.did);
    const go = (asNew) => {
      blockedHolder.replaceChildren();
      const t = cleanTitle(title.value);
      if (!t) { status.textContent = 'Give the world a title.'; title.focus(); return; }
      if (!j.license) { status.textContent = 'Choose a licence.'; return; }
      j.title = t;
      if (canWrite) { save(account, { asNew, status, setBusy, mode }); return; }
      // "Sign in again to allow saving worlds" (W10): the small window opens first, from this click.
      const popup = auth.openWindow();
      if (!popup) {
        blockedHolder.replaceChildren(blockedBox({
          onRetry: () => go(asNew),
          onHere: () => { auth.signInHere(account.handle.includes('.') ? account.handle : account.did, WORLD_SCOPE, 'world-save').catch((err) => { status.textContent = `Couldn't sign in: ${err.message}`; }); },
          hereNote: 'Other tabs will reload, and this world goes with the tile: allow pop-ups and try again, or save it in the game again afterwards.',
        }));
        return;
      }
      const waiting = new AbortController();
      status.replaceChildren('Approve in the small window… ', h('button', { type: 'button', class: 'linkish', onclick: () => waiting.abort() }, 'Cancel'));
      setBusy(true);
      auth.signIn(account.handle.includes('.') ? account.handle : account.did, WORLD_SCOPE, { signal: waiting.signal }).then((did) => {
        if (job !== j) return;
        setBusy(false);
        if (did !== account.did) { ask(auth.current(), { notice: `Signed in as ${at(auth.current().handle)}.` }); return; }
        if (!(auth.coversWorlds(did) && auth.coversUploads(did))) { status.textContent = 'Saving worlds wasn’t allowed, so Raku can’t save this world.'; return; }
        if (priv && !auth.coversPrivateWorlds(did)) { status.textContent = 'Private worlds weren’t allowed, so Raku can’t save this world privately. Choose Everyone, or try again.'; return; }
        const cur = auth.current();
        const m2 = modeFor(cur, j.world.name, !!j.world.recipe);
        save(cur, { asNew: asNew || whoChanged(m2), status, setBusy, mode: m2 });
      }, (err) => { if (job !== j) return; setBusy(false); status.textContent = err?.message || "Couldn't sign in."; });
    };
    const needsPrivate = priv && auth.coversWorlds(account.did) && auth.coversUploads(account.did) && !auth.coversPrivateWorlds(account.did);
    const label = !canWrite ? (needsPrivate ? 'Sign in again to allow private worlds' : 'Sign in again to allow saving worlds')
      : changed ? (priv ? 'Save as a new private world' : 'Save as a new public world')
      : before ? 'Save' : mode.kind === 'copy' ? (priv ? 'Save a private copy' : 'Save a copy to my account') : priv ? 'Save privately' : 'Save to my account';
    const yes = btn(label, () => go(changed), 'primary');
    const asNew = before && !changed ? btn('Save as a new world', () => go(true)) : null;
    const no = btn('Not now', () => dialog.close());
    const setBusy = (on) => { j.busy = on; yes.disabled = on; if (asNew) asNew.disabled = on; };
    show(() => [
      h('h2', {}, before ? `Save “${before.title}” again to ${at(account.handle)}?`
        : mode.kind === 'copy' ? `Save a copy of “${mode.from.title}” to ${at(account.handle)}?` : `Save this world to ${at(account.handle)}?`),
      notice ? h('p', { class: 'rk-notice' }, notice) : null,
      poster(), facts(),
      mode.kind === 'copy' ? h('p', { class: 'rk-world-based' }, `Based on “${mode.from.title}” by @${mode.from.handle} (${licenceName(mode.from.license)}). Your copy names it${mode.rule.credit ? ', crediting its builder' : ''}; the original isn’t changed.`) : null,
      h('label', { class: 'rk-world-title-label' }, 'Title', title),
      whoPart(refresh, mode),
      licencePart(account, refresh, mode),
      priv ? h('p', { class: 'small rk-world-public' }, 'Only you can open it for now; it’s listed in My worlds, under Private. The licence says what people you add may do with a copy.')
        : h('p', { class: 'small rk-world-public' }, 'Saved worlds are public: anyone with the link can open one and look around. “All rights reserved” asks Raku not to save copies for others; it’s a request Raku honours, not a lock.'),
      isHome(mode, account, j.world, changed) ? h('p', { class: 'small rk-world-home' }, 'This is your pet’s home: next time it opens as you save it here.') : null,
      before && !changed ? h('p', { class: 'small' }, 'Save updates the world you saved earlier in this visit; Save as a new world keeps that one and adds another.') : null,
      canWrite ? null : needsPrivate ? h('p', { class: 'rk-ask' }, 'Saving privately needs Raku’s newer permission (private worlds). Your account server asks in a small window.')
        : h('p', { class: 'rk-ask' }, 'Saving worlds needs one more permission: uploading the world’s file and its picture. Your account server asks in a small window.'),
      blockedHolder, status,
      actions(yes, asNew, no),
      h('p', { class: 'rk-other' }, h('button', { type: 'button', class: 'linkish', onclick: () => choose(account) }, others.length ? 'Use another account' : 'Use another account (sign in)')),
    ]);
  }

  function choose(account) {
    const rows = auth.list().map((a) => h('li', {},
      h('button', { type: 'button', class: `acct-row${a.did === account.did ? ' on' : ''}`, onclick: () => { auth.switchTo(a.did); job.license = null; job.choosing = false; ask(auth.current()); } },
        h('span', {}, at(a.handle)), a.did === account.did ? h('span', { class: 'tick', 'aria-label': 'current' }, '✓') : null)));
    show(() => [
      h('h2', {}, 'Save to which account?'),
      h('ul', { class: 'acct-list' }, ...rows),
      actions(btn('Add another account', () => askSignIn()), btn('Back', () => ask(auth.current() || account))),
    ]);
  }

  async function save(account, { asNew, status, setBusy, mode }) {
    const j = job;
    const w = j.world;
    const mine = mode.kind === 'mine' ? mode.before : null;
    // (Save never turns a world from private to public or back: that's a new world, D1)
    if (mine && !asNew && whoChanged(mode)) asNew = true;
    const before = asNew ? null : mine;
    // A copy names the world it came from (W2); a world that is itself a copy keeps naming it, saved again or as a new one.
    const basedOn = mode.kind === 'copy' ? { uri: mode.from.uri, cid: mode.from.cid } : mine ? mine.basedOn || null : null;
    const lock = mode.kind === 'copy' ? mode.rule.lock : mine ? mine.lock || null : null;
    // S4-3: the tile's recipe when it sends one, otherwise the record's own (saved again, saved as a new world, a copy)
    let home = isHome(mode, account, w, asNew);
    const recipe = w.recipe || (mine ? mine.recipe || null : mode.kind === 'copy' ? mode.from.recipe || null : null);
    setBusy(true);
    status.textContent = 'Uploading the world…';
    try {
      const world = await auth.uploadBlob(account.did, w.bytes, 'application/gzip');
      let posterRef = null;
      if (w.poster) { if (job === j) status.textContent = 'Uploading the picture…'; posterRef = await auth.uploadBlob(account.did, w.poster.bytes, 'image/jpeg'); }
      if (job === j) status.textContent = 'Saving…';
      if (before) home = await stillHome(before);
      const stamp = now();
      // round 9 (G2): the gateways named, keeping the names they had when this world was saved before (a copy or a new
      // world starts its own: gate-1 … in the shared order)
      const gates = nameGateways(w.gateways || [], before && before.gates ? before.gates : undefined);
      const record = worldRecord({ title: j.title, world, poster: posterRef, posterSize: w.poster, size: w.size, license: j.license,
        tile: await tileFor(before, w), basedOn, pack: w.pack, gates, recipe, home, createdAt: before ? before.createdAt || stamp : stamp, updatedAt: before ? stamp : null });
      const priv = goesPrivate(mode, asNew);
      // (a world from someone's private world never goes into a public record: its at:space/… address would say a
      // private world exists, and only its builder may make it public)
      if (!priv && basedOnPrivate(basedOn)) throw new Error('a copy of a private world stays private');
      let rkey, uri, cid, skey = null, listed = true;
      if (priv) {
        // PW7: into a space of its own (a new world), or back into the one it's in (saved again; Save as a new world: a
        // new private world)
        const out = await savePrivately({ auth, did: account.did, record, newKey, indexKnown,
          before: before && before.private ? { skey: before.skey, rkey: before.rkey, createdAt: before.createdAt } : null });
        ({ rkey, uri, cid, skey, listed } = out);
        // (for checking that the files stay private: sync.getBlob for these should answer "Blob not found", stage 0 (a))
        const cidOf = (ref) => (ref && ref.ref && (ref.ref.$link || String(ref.ref))) || null;
        console.info('[raku] world saved privately', uri, 'file', cidOf(world), 'picture', cidOf(posterRef));
      } else {
        rkey = before ? before.rkey : newKey();
        ({ uri, cid } = await auth.putRecord(account.did, { collection: WORLDS.collection, rkey, record }));
      }
      if (!lock) licences.set(account.did, j.license);
      saved.set(w.name, { rkey, uri, cid, createdAt: record.createdAt, title: record.title, license: j.license, did: account.did, basedOn, lock,
        gates: { gateways: record.gateways, lastGateway: record.lastGateway, named: true }, recipe: record.recipe || null, private: priv, skey, tileRef: record.tile || null, home });
      told(w, account, saved.get(w.name), record);
      if (job !== j || !dialog || dialog.closed) return;
      j.busy = false;
      const link = uri && !priv ? h('a', { href: recordLink(uri), target: '_blank', rel: 'noopener noreferrer' }, 'See the record ↗') : null;
      show(() => [h('h2', {}, before ? 'World saved again' : basedOn && mode.kind === 'copy' ? (priv ? 'Private copy saved' : 'Copy saved') : priv ? 'World saved privately' : 'World saved'),
        h('p', { class: 'rk-saved' }, priv ? `“${record.title}” is saved privately to ${at(account.handle)} (${licenceName(j.license)}). Only you can open it for now.`
          : `“${record.title}” is saved to ${at(account.handle)} (${licenceName(j.license)}). `, link),
        priv && !listed ? h('p', { class: 'small' }, 'It isn’t in your list of private worlds yet: saving it again adds it.') : null,
        // (D2-4: a copy, or a world saved as a new one, carries no gateway links)
        !before && (mode.kind === 'copy' || mine) && record.gateways && record.gateways.length ? h('p', { class: 'small' }, GATES_UNLINKED) : null,
        h('p', { class: 'small' }, 'Saving it in the game again brings this back, to update it or save another.'),
        // "Post it" (W6): a world post in Tile posts (the post box opens over Raku's window once this closes)
        // (not for a private world: a post is public)
        actions(btn('Close', () => dialog.close(), 'primary'), onPost && !priv ? btn('Post it', () => { dialog.close(); onPost({ did: account.did, rkey }); }) : null)]);
    } catch (err) {
      if (job !== j) return;
      setBusy(false);
      if (err instanceof SignInNeeded) askSignIn({ reason: `${at(account.handle)}'s sign-in has run out. Sign in again to save; the world is kept until the tile closes.` });
      else if (err?.code === 'scope' || err?.code === 'upload-scope') ask(account, { notice: err.message });
      else { console.error('[raku] saving a world failed', err); status.textContent = `Couldn't save: ${err?.message || 'try again'}.`; }
    }
  }

  /**
   * "Save and go" (round 9, G7): the world just saved in the game written straight back to the record it came from, with
   * its title and licence as they are, no sheet. Only for your own world saved again, with the permission to upload;
   * → { uri, cid } when written, or null when it can't be done that way (the caller shows the sheet instead).
   */
  async function saveQuietly(found, account, { allowPrivate = false } = {}) {
    if (!found || !found.world || !account) return null;
    const w = found.world;
    const mode = modeFor(account, w.name, !!w.recipe);
    if (mode.kind !== 'mine') return null;
    const before = mode.before;
    // Private worlds (part D2: Save and go through a gateway): back into the world's own space, as the sheet saves it
    // again. Only when asked (Save and join, building together, keeps to public worlds until stage 3).
    if (before.private) {
      if (!allowPrivate || !before.skey || !(auth.coversPrivateWorlds(account.did) && auth.coversUploads(account.did))) return null;
    } else if (!(auth.coversWorlds(account.did) && auth.coversUploads(account.did))) return null;
    const world = await auth.uploadBlob(account.did, w.bytes, 'application/gzip');
    const posterRef = w.poster ? await auth.uploadBlob(account.did, w.poster.bytes, 'image/jpeg') : null;
    const home = await stillHome(before);
    const stamp = now();
    const gates = nameGateways(w.gateways || [], before.gates || undefined);
    const record = worldRecord({ title: before.title, world, poster: posterRef, posterSize: w.poster, size: w.size, license: before.license,
      tile: await tileFor(before, w), basedOn: before.basedOn || null, pack: w.pack, gates, recipe: w.recipe || before.recipe || null, home, createdAt: before.createdAt || stamp, updatedAt: stamp });
    let uri, cid;
    if (before.private) {
      ({ uri, cid } = await savePrivately({ auth, did: account.did, record, newKey, indexKnown,
        before: { skey: before.skey, rkey: before.rkey, createdAt: before.createdAt } }));
    } else ({ uri, cid } = await auth.putRecord(account.did, { collection: WORLDS.collection, rkey: before.rkey, record }));
    saved.set(w.name, { rkey: before.rkey, uri, cid, createdAt: record.createdAt, title: record.title, license: before.license, did: account.did,
      basedOn: before.basedOn || null, lock: before.lock || null, gates: { gateways: record.gateways, lastGateway: record.lastGateway, named: true }, recipe: record.recipe || null,
      private: !!before.private, skey: before.skey || null, tileRef: record.tile || null, home });
    told(w, account, saved.get(w.name), record);
    return { uri, cid };
  }
  // Round 9 (found on the owner's local walk, Dec 8): the world open in the game is now this record, so the tab can say
  // so (a gateway in a world saved for the first time leads somewhere, not "Save this world…"; Back comes back to it).
  // Shaped as loadWorld's info.
  function told(w, account, s, record) {
    const bytes = w.bytes instanceof ArrayBuffer ? w.bytes : new Uint8Array(w.bytes).slice().buffer;
    try {
      onSaved({ uri: s.uri, cid: s.cid, did: account.did, rkey: s.rkey, name: w.name, title: s.title, license: s.license,
        handle: account.handle || account.did, createdAt: s.createdAt, basedOn: s.basedOn || null, pack: w.pack || null, bytes,
        gates: s.gates, poster: record.poster || null, recipe: s.recipe || null, private: !!s.private, skey: s.skey || null, home: !!s.home, tileRef: s.tileRef || null });
    } catch (err) { console.warn('[raku] after saving a world', err); }
  }

  return {
    request,
    saveQuietly,
    /** The world this tab opened (step 4), so saving it knows whose it is and what its licence allows. */
    opened(info) { origin = info || null; },
    /** The home was changed in My worlds: whether the world at this address is it now. */
    homeChanged(uri, home) {
      if (origin && origin.uri === uri) origin.home = home;
      for (const s of saved.values()) if (s.uri === uri) s.home = home;
    },
    /** What this visit saved, by the game's file name (W5). */
    savedWorld: (name) => saved.get(name) || null,
    /** The tile went (closed, reloaded): the sheet goes too. */
    dispose() { job = null; if (dialog && !dialog.closed) dialog.close(); },
    get busy() { return !!job && !!job.busy; },
    get open() { return !!dialog && !dialog.closed; },
  };
}
