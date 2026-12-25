// The Wheel (claude/raku-copy-tile-plan.md, the owner's idea, Dec 15 2026): Raku's workshop, a place in Discover under
// Make a tile for tools that work on your tiles and accounts. Its first tool: Copy a tile to another account.
//
// Decided with the owner (Dec 15): copying lives only here (not on a tile's bar, which is full and copying is rare);
// you start from a gallery of your tiles, one section per account signed in here (the account in use open, the others
// folded until you tap their heading), or paste a tile's address; then choose which other account it goes to. Plain
// words only: file names and sizes, no CIDs. Only your own accounts' tiles: never someone else's, never a private tile.
// Raku's sign-in promise doesn't change: copying is explained here, and its one extra permission is asked on the copy
// sheet ("Sign in again to allow copying tiles", copyScope()).
//
// The work itself is copy-tile.js (stage 1).
//
// Its second tool, first on the page since it takes less room (owner, Dec 24 2026; claude/raku-wheel-link-plan.md): Get a
// link to a tile. Paste any form of a tile's address, Convert, and a list picks which app the link is for, Raku first
// every time. No sign-in. The forms and the words are tile-links.js.

import { COLLECTION, copyScope } from './config.js';
import { parseTarget } from './address.js';
import { describeTile } from './tiles.js';
import { h, bannerCid } from './cards.js';
import { icon } from './icons.js';
import { openDialog, signInForm, blockedBox, avatarEl } from './signin-ui.js';
import { copyPlan, copyTile, findCopy, blobReaderFor, CopyTileError, COPY_TILE_WORDS } from './copy-tile.js';
import { LINK_WORDS, readForLink, linkFormats, linkNotes } from './tile-links.js';

export const WHEEL_WORDS = Object.freeze({
  title: 'The Wheel',
  intro: 'Raku’s workshop: tools for tiles and accounts. More will turn up here over time.',
  copyTitle: 'Copy a tile to another account',
  copyIntro: 'Puts a copy of one of your tiles in another of your accounts: the same tile, every file the same, at a new address. The original stays where it is, and links and posts to it keep working. Handy for a backup, for moving to another server, or for publishing under a project account.',
  copyHow: 'Choose one of your tiles below, or paste its address. Then choose which of your other accounts it goes to.',
  signedOut: 'Sign in to copy your tiles. Copying needs two of your accounts signed in here: the one the tile is in, and the one it goes to.',
  oneAccount: 'Copying needs a second account signed in here, to copy to. You can add it when you choose where the copy goes.',
  paste: 'Or paste a tile’s address',
  pastePlaceholder: 'at://… or a Raku link to one of your tiles',
  notTile: 'That isn’t a tile’s address. Paste an at:// address or a Raku link to a tile.',
  privateTile: 'Private tiles can’t be copied here.',
  notSignedIn: (who) => `This tile is from @${who}, which isn’t signed in here. Raku copies only tiles from your own accounts.`,
  noTiles: 'No tiles in this account yet.',
  sameTile: 'The copy is the same tile at a new address in that account. The original stays where it is, and links and posts to it keep working.',
  postsNote: 'Posts that show the old address still show the old tile. To use the copy in a post, edit the post to use the new address.',
});

/** "529 KB", "8.1 MB": a little finer than net.js's formatBytes, for the progress count. */
export function sizeText(n) {
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1024) return `${n} bytes`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
const at = (handle) => `@${handle}`;
const filesLine = (plan) => `${plan.files.length} file${plan.files.length === 1 ? '' : 's'} · ${sizeText(plan.totalBytes)}`;

/** The Wheel, drawn into Discover's centre. ctx: the page context (app.js pageContext). */
export function drawWheel(ctx, into) {
  into.append(h('div', { class: 'dv-head' }, h('h1', {}, WHEEL_WORDS.title), h('p', { class: 'sub' }, WHEEL_WORDS.intro)));
  const link = h('section', { class: 'dv-part wh-tool wh-link', 'aria-labelledby': 'wh-link-h' });
  const tool = h('section', { class: 'dv-part wh-tool wh-copy', 'aria-labelledby': 'wh-copy-h' });
  into.append(link, tool);
  drawLinkTool(ctx, link);
  drawCopyTool(ctx, tool);
}

// ---------- Get a link to a tile ----------

function drawLinkTool(ctx, into) {
  const { resolver, alive } = ctx;
  const input = h('input', { type: 'text', class: 'wh-paste-input', name: 'address', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off',
    placeholder: LINK_WORDS.placeholder, 'aria-label': LINK_WORDS.paste });
  const status = h('p', { class: 'rk-status', role: 'status', 'aria-live': 'polite' });
  const result = h('div', { class: 'wh-result', hidden: true });
  let turn = 0;                                   // (only the newest Convert may draw)
  const form = h('form', { class: 'wh-paste', onsubmit: async (e) => {
    e.preventDefault();
    const mine = ++turn;
    result.hidden = true;
    result.replaceChildren();
    const r = readForLink(input.value);
    if (!r.ok) { status.textContent = r.reason; return; }
    status.textContent = LINK_WORDS.looking;
    let out;
    try { out = await lookUp(resolver, r); } catch (err) { out = { reason: err?.message || 'Couldn’t find that just now.' }; }
    if (mine !== turn || !alive()) return;
    status.textContent = out.reason || '';
    if (!out.reason) { result.replaceChildren(...drawResult(ctx, r, out)); result.hidden = false; }
  } }, h('label', { class: 'wh-paste-label' }, LINK_WORDS.paste),
  h('div', { class: 'wh-paste-row' }, input, h('button', { type: 'submit', class: 'primary' }, LINK_WORDS.convert)), status);
  into.replaceChildren(h('h2', { id: 'wh-link-h' }, icon('link', 18), LINK_WORDS.title), h('p', { class: 'wh-line' }, LINK_WORDS.intro), form, result);
}

/** What the result says it is, and what the links need: { name, by, did, plays, note } or { reason }. */
async function lookUp(resolver, r) {
  if (r.kind === 'private') {
    // (its name needs a sign-in to read, so none is said; whose space it is stands in the address itself)
    const handle = await resolver.checkedHandle(r.authority);
    return { name: `A private ${r.what}`, by: handle ? at(handle) : r.authority };
  }
  const did = await resolver.didFor(r.actor);     // (no such account: said, no link)
  const checked = resolver.checkedHandle(did);
  const by = async () => { const hd = await checked; return hd ? at(hd) : did; };
  let rec;
  try { rec = r.kind === 'tile' ? await resolver.tileRecord(did, r.rkey) : await resolver.record(did, r.collection, r.rkey); } catch (err) {
    if (err?.code === 'not-found') return { reason: err.message };
    return { did, name: r.kind === 'tile' ? 'A tile' : 'A record', by: await by(), note: LINK_WORDS.notChecked };
  }
  if (r.kind === 'tile') {
    const d = describeTile(rec);
    return { did, name: d.ok ? d.name : 'A tile', by: await by(), plays: d.ok, note: d.ok ? '' : d.reason };
  }
  const v = rec.value;
  const name = [v.title, v.name].find((x) => typeof x === 'string' && x.trim());
  return { did, name: name ? name.trim().slice(0, 120) : 'A record', by: await by(), note: `Not a tile: a ${r.collection} record.` };
}

function drawResult(ctx, r, { name, by, did, plays, note }) {
  const formats = linkFormats(r, { did, plays });
  let f = formats[0];
  const status = h('p', { class: 'rk-status', role: 'status' });
  const field = h('input', { type: 'text', class: 'wh-address', readonly: true, 'aria-label': 'The link', onfocus: (e) => e.target.select() });
  const select = h('select', { class: 'wh-format', 'aria-label': LINK_WORDS.format, onchange: () => { f = formats.find((x) => x.id === select.value) || formats[0]; draw(); } },
    formats.map((x) => h('option', { value: x.id }, x.name)));
  const open = btn('Open', () => {
    if (f.open === 'raku') ctx.openNew(f.uri);
    else if (f.open) ctx.linkMessage.show({ url: f.link, from: 'A link you made in the Wheel.' });
  });
  const notes = h('div', { class: 'wh-notes' });
  const draw = () => {
    field.value = f.link;
    status.textContent = '';
    open.hidden = !f.open;
    notes.replaceChildren(...[note, ...linkNotes(r, f)].filter(Boolean).map((x) => h('p', { class: 'wh-line small' }, x)));
  };
  draw();
  // (owner, Dec 24: two rows on a computer, the link on top, the name and the list under it, so the open list falls below;
  // a phone shows the name and the list first, style.css)
  return [h('div', { class: 'wh-address-row' }, field, copyButton(field, status), open),
    h('div', { class: 'wh-result-foot' }, h('p', { class: 'wh-found', title: `${name} · ${by}` }, h('b', {}, name), h('span', {}, ` · ${by}`)),
      h('label', { class: 'wh-format-row' }, LINK_WORDS.format, ' ', select)),
    status, notes];
}

// ---------- Copy a tile to another account ----------

function drawCopyTool(ctx, into) {
  const { auth, alive } = ctx;
  const draw = () => {
    if (!alive()) return;
    into.replaceChildren(
      h('h2', { id: 'wh-copy-h' }, icon('copy', 18), WHEEL_WORDS.copyTitle),
      h('p', { class: 'wh-line' }, WHEEL_WORDS.copyIntro));
    const accounts = auth.list();
    if (!accounts.length) {
      into.append(h('p', { class: 'wh-line' }, WHEEL_WORDS.signedOut),
        signInForm({ auth, scope: (who) => auth.scopeFor(auth.didForHandle(who), null), onDone: () => draw(),
          goHere: (who, scope) => { ctx.keepForReturn({ kind: 'signin' }); return auth.signInHere(who, scope, 'signin'); } }).el);
      return;
    }
    into.append(h('p', { class: 'wh-line' }, WHEEL_WORDS.copyHow));
    if (accounts.length === 1) into.append(h('p', { class: 'wh-line small' }, WHEEL_WORDS.oneAccount));
    into.append(pasteBox(ctx));
    for (const a of accounts) into.append(accountSection(ctx, a));
  };
  draw();
  // a sign-in or sign-out elsewhere (the account menu) redraws the list of accounts
  const off = auth.onChange?.(() => { if (!alive()) { off?.(); return; } if (!copyOpen) draw(); });
}

let copyOpen = false;   // (a copy sheet is open: a sign-in it makes doesn't redraw the page under it)

function pasteBox(ctx) {
  const { auth, resolver } = ctx;
  const input = h('input', { type: 'text', class: 'wh-paste-input', name: 'tile', spellcheck: 'false', autocomplete: 'off', placeholder: WHEEL_WORDS.pastePlaceholder, 'aria-label': WHEEL_WORDS.paste });
  const go = h('button', { type: 'submit', class: 'primary' }, 'Copy this tile');
  const status = h('p', { class: 'rk-status', role: 'status', 'aria-live': 'polite' });
  const form = h('form', { class: 'wh-paste', onsubmit: async (e) => {
    e.preventDefault();
    status.textContent = '';
    const t = parseTarget(input.value);
    if (t.ok && t.kind === 'private-tile') { status.textContent = WHEEL_WORDS.privateTile; return; }
    if (!t.ok || t.kind !== 'tile') { status.textContent = WHEEL_WORDS.notTile; return; }
    go.disabled = true;
    try {
      const did = await resolver.didFor(t.actor);
      const mine = auth.list().find((a) => a.did === did);
      if (!mine) { status.textContent = WHEEL_WORDS.notSignedIn((await resolver.checkedHandle(did)) || t.actor.replace(/^@/, '')); return; }
      const record = await resolver.tileRecord(did, t.rkey);
      openCopySheet(ctx, { record, from: { did, handle: mine.handle } });
    } catch (err) {
      status.textContent = err?.message || 'Couldn’t find that tile just now.';
    } finally { go.disabled = false; }
  } }, h('label', { class: 'wh-paste-label' }, WHEEL_WORDS.paste), h('div', { class: 'wh-paste-row' }, input, go), status);
  return form;
}

/** One account's tiles: a heading that folds (the account in use open), the newest 100 first, then More. */
function accountSection(ctx, a) {
  const { kit, resolver, moderation, alive } = ctx;
  const av = h('span', { class: 'wh-av' }, avatarEl(a.handle, null, 'acct-av'));
  moderation?.profile?.(a.did).then((p) => { if (p?.avatar && alive()) av.replaceChildren(avatarEl(a.handle, p.avatar, 'acct-av')); }).catch(() => {});
  const count = h('span', { class: 'wh-count' });
  resolver.countTiles(a.did).then((c) => { if (alive()) count.textContent = `${c.count}${c.more ? '+' : ''} tile${c.count === 1 && !c.more ? '' : 's'}`; }).catch(() => {});
  const grid = h('div', { class: 'cards wh-cards' });
  const status = h('p', { class: 'dv-status' });
  const more = h('button', { type: 'button', class: 'more', hidden: true }, 'More tiles');
  const box = h('details', { class: 'wh-account', 'data-did': a.did },
    h('summary', {}, icon('chevron', 16), av, h('span', { class: 'wh-handle' }, at(a.handle)), a.current ? h('span', { class: 'wh-inuse' }, 'in use') : null, count),
    status, grid, more);
  if (a.current) box.open = true;
  let cursor = null;
  let started = false;
  const load = async () => {
    more.hidden = true;
    status.textContent = 'Looking for tiles…';
    try {
      const page = await resolver.listTiles(a.did, cursor);
      if (!alive()) return;
      for (const r of page.records) grid.append(galleryCard(ctx, a, r).el);
      cursor = page.cursor;
      status.textContent = grid.childElementCount ? '' : WHEEL_WORDS.noTiles;
      more.hidden = !cursor;
    } catch { if (alive()) { status.textContent = 'Couldn’t list this account’s tiles just now.'; more.hidden = false; more.textContent = 'Try again'; } }
  };
  more.addEventListener('click', () => { more.textContent = 'More tiles'; load(); });
  const start = () => { if (box.open && !started) { started = true; load(); } };
  box.addEventListener('toggle', start);
  start();
  return box;
}

function galleryCard(ctx, a, r) {
  const { kit, resolver } = ctx;
  const d = describeTile(r);
  const card = kit.tileCard({ name: d.ok ? d.name : 'A tile', description: d.ok ? d.description : '',
    onOpen: d.ok ? () => openCopySheet(ctx, { record: r, from: { did: a.did, handle: a.handle } }) : null, greyed: !d.ok });
  card.el.classList.add('wh-card');
  if (d.ok) resolver.account(a.did).then((acct) => card.picture({ pds: acct.pds, did: a.did, cid: bannerCid(d.manifest) })).catch(() => {});
  card.el.querySelector('.card-main')?.setAttribute('aria-label', `Copy “${d.ok ? d.name : 'this tile'}” to another account`);
  return card;
}

// ---------- the copy sheet ----------

/** The copy sheet over the page: where to → already there? → permission → copying → copied (or what went wrong). */
export function openCopySheet(ctx, { record, from }) {
  const { auth, resolver, openNew } = ctx;
  let plan;
  try { plan = copyPlan(record); } catch (err) {
    const d0 = openDialog(ctx.host(), { label: 'Copy a tile', cls: 'wh-dialog' });
    d0.body.replaceChildren(h('h2', {}, WHEEL_WORDS.copyTitle), h('p', {}, err.message), actions(btn('Close', () => d0.close(), 'primary')));
    return d0;
  }
  const job = { to: null, uploaded: new Map(), stop: null, busy: false, rows: new Map(), read: null };
  copyOpen = true;
  const dialog = openDialog(ctx.host(), { label: `Copy “${plan.name}”`, cls: 'wh-dialog', onClose: () => { copyOpen = false; job.stop?.abort(); } });
  const show = (...parts) => { if (!dialog.closed) dialog.body.replaceChildren(...parts.flat().filter(Boolean)); };
  const facts = () => h('p', { class: 'wh-facts' }, `From ${at(from.handle)} · ${filesLine(plan)}`);

  // 1. where to
  function chooseTo({ adding = false, notice = '' } = {}) {
    const others = auth.list().filter((a) => a.did !== from.did);
    const parts = [h('h2', {}, `Copy “${plan.name}” to another account`), facts(),
      notice ? h('p', { class: 'rk-notice' }, notice) : null, h('p', { class: 'small' }, WHEEL_WORDS.sameTile)];
    if (others.length) {
      parts.push(h('h3', { class: 'wh-sub' }, 'Copy to'), h('ul', { class: 'acct-list' }, others.map((a) => h('li', {},
        h('button', { type: 'button', class: 'acct-row', onclick: () => pick(a) }, avatarEl(a.handle, null, 'acct-av'), h('span', { class: 'acct-handle' }, at(a.handle)))))));
    } else parts.push(h('p', {}, 'Sign in to the account the copy should go to.'));
    if (adding || !others.length) {
      // a new account for the copy asks for copying at once (one window, not two), as the world sheet does
      const prev = auth.current()?.did;
      parts.push(signInForm({ auth, button: 'Sign in', scope: () => copyScope(),
        onDone: (did) => { if (prev && prev !== did) auth.switchTo(prev); const a = auth.list().find((x) => x.did === did); if (a && did !== from.did) pick(a); else chooseTo({ notice: 'That’s the account the tile is in. Sign in to another one.' }); },
        goHere: (who, scope) => { ctx.keepForReturn({ kind: 'signin' }); return auth.signInHere(who, scope, 'signin'); },
        hereNote: 'Other tabs will reload. Come back to the Wheel afterwards to copy.' }).el);
    } else parts.push(h('p', { class: 'rk-other' }, h('button', { type: 'button', class: 'linkish', onclick: () => chooseTo({ adding: true }) }, 'Add another account')));
    parts.push(actions(btn('Not now', () => dialog.close())));
    show(parts);
  }

  // 2. already there?
  async function pick(to) {
    job.to = to;
    show(h('h2', {}, `Copy “${plan.name}” to ${at(to.handle)}`), facts(), h('p', { class: 'wh-wait' }, `Looking in ${at(to.handle)}’s tiles…`));
    const found = await findCopy({ record, listTiles: (c) => resolver.listTiles(to.did, c) });
    if (dialog.closed || job.to !== to) return;
    if (found) alreadyThere(found); else ready();
  }

  function alreadyThere(found) {
    const to = job.to;
    const when = found.createdAt ? new Date(found.createdAt) : null;
    const status = h('p', { class: 'rk-status', role: 'status' });
    show(h('h2', {}, `${at(to.handle)} already has this tile`),
      h('p', {}, when && !Number.isNaN(when.getTime()) ? `It was copied there on ${when.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}.` : 'A copy of it is already there.'),
      addressBox(found.uri, status), status,
      actions(btn('Open it', () => openNew(found.uri), 'primary'), btn('Back', () => chooseTo()), btn('Not now', () => dialog.close())),
      h('p', { class: 'rk-other' }, h('button', { type: 'button', class: 'linkish', onclick: () => ready() }, 'Make another copy anyway')));
  }

  // 3. ready: the permission, then Copy
  function ready({ notice = '' } = {}) {
    const to = job.to;
    const can = auth.coversTileCopy(to.did);
    const status = h('p', { class: 'rk-status', role: 'status', 'aria-live': 'polite' });
    const blockedHolder = h('div', {});
    const yes = can ? btn('Copy', () => run(), 'primary') : btn('Sign in again to allow copying tiles', () => allow(status, blockedHolder, yes), 'primary');
    show(h('h2', {}, `Copy “${plan.name}” to ${at(to.handle)}?`), facts(),
      notice ? h('p', { class: 'rk-notice' }, notice) : null,
      h('p', { class: 'small' }, WHEEL_WORDS.sameTile),
      can ? null : h('p', { class: 'rk-ask' }, COPY_TILE_WORDS.permission),
      blockedHolder, status,
      actions(yes, btn('Back', () => chooseTo()), btn('Not now', () => dialog.close())));
  }

  // "Sign in again to allow copying tiles": the small window opens first, from this click (as the world sheet)
  function allow(status, blockedHolder, yes) {
    const to = job.to;
    blockedHolder.replaceChildren();
    const who = to.handle.includes('.') ? to.handle : to.did;
    const popup = auth.openWindow();
    if (!popup) {
      blockedHolder.replaceChildren(blockedBox({
        onRetry: () => allow(status, blockedHolder, yes),
        onHere: () => { ctx.keepForReturn({ kind: 'signin' }); auth.signInHere(who, copyScope(), 'signin').catch((err) => { status.textContent = `Couldn't sign in: ${err.message}`; }); },
        hereNote: 'Other tabs will reload. Come back to the Wheel afterwards to copy.',
      }));
      return;
    }
    const prev = auth.current()?.did;
    const waiting = new AbortController();
    status.replaceChildren('Approve in the small window… ', h('button', { type: 'button', class: 'linkish', onclick: () => waiting.abort() }, 'Cancel'));
    yes.disabled = true;
    auth.signIn(who, copyScope(), { signal: waiting.signal }).then((did) => {
      if (prev && prev !== did) auth.switchTo(prev);      // (the account in use stays the one you chose)
      if (dialog.closed) return;
      yes.disabled = false;
      if (did !== to.did) { status.textContent = 'That window signed in a different account. Try again with ' + at(to.handle) + '.'; return; }
      if (!auth.coversTileCopy(did)) { status.textContent = 'Copying tiles wasn’t allowed, so Raku can’t copy this tile.'; return; }
      ready({ notice: 'Copying is allowed now.' });
    }, (err) => { if (dialog.closed) return; yes.disabled = false; status.textContent = err?.message || 'Couldn’t sign in.'; });
  }

  // 4. copying
  async function run() {
    const to = job.to;
    job.stop = new AbortController();
    job.busy = true;
    const list = h('ol', { class: 'wh-rows', 'aria-label': 'Files' });
    const bar = h('div', { class: 'wh-bar-fill' });
    const total = h('p', { class: 'wh-total', role: 'status', 'aria-live': 'polite' });
    const status = h('div', { class: 'wh-after' });
    const stopBtn = btn('Stop', () => job.stop.abort());
    const head = h('h2', {}, `Copying to ${at(to.handle)}…`);
    const foot = actions(stopBtn);
    show(head, h('p', { class: 'wh-facts' }, `“${plan.name}” · ${filesLine(plan)}`), list,
      h('div', { class: 'wh-bar', role: 'progressbar', 'aria-label': 'Copied so far', 'aria-valuemin': '0', 'aria-valuemax': String(plan.totalBytes) }, bar), total, status, foot);
    const progressbar = bar.parentElement;
    job.rows = new Map();
    const rowFor = (e) => {
      let r = job.rows.get(e.index);
      if (!r) {
        r = { el: h('li', { class: 'wh-row' }), mark: h('span', { class: 'wh-mark' }) };
        r.el.append(h('span', { class: 'wh-n' }, `[${e.index}/${e.total}]`), h('span', { class: 'wh-name' }, e.file.name), h('span', { class: 'wh-size' }, sizeText(e.file.size)), r.mark);
        job.rows.set(e.index, r);
        list.append(r.el);
      }
      return r;
    };
    const onProgress = (e) => {
      if (dialog.closed) return;
      const r = rowFor(e);
      r.el.dataset.state = e.status;
      r.mark.textContent = e.status === 'done' ? '✓' : e.status === 'reading' ? 'reading…' : 'uploading…';
      r.mark.setAttribute('aria-label', e.status === 'done' ? 'copied' : e.status);
      list.scrollTop = list.scrollHeight;
      const pct = plan.totalBytes ? Math.min(100, (e.doneBytes / plan.totalBytes) * 100) : (e.index / e.total) * 100;
      bar.dataset.pct = String(Math.round(pct));
      bar.style.width = `${pct.toFixed(1)}%`;              // (CSSOM: the page policy refuses only style attributes)
      progressbar.setAttribute('aria-valuenow', String(e.doneBytes));
      total.textContent = `${sizeText(e.doneBytes)} of ${sizeText(plan.totalBytes)}`;
    };
    try {
      if (!job.read) {
        const acct = await resolver.account(from.did);
        job.read = blobReaderFor({ files: ctx.files, pds: acct.pds, did: from.did });
      }
      total.textContent = `0 bytes of ${sizeText(plan.totalBytes)}`;
      const out = await copyTile({ record, from, to, auth, readBlob: job.read, uploaded: job.uploaded, signal: job.stop.signal, onProgress,
        readBack: (uri) => resolver.record(to.did, COLLECTION, uri.split('/').pop()).then((r) => r.value) });
      job.busy = false;
      if (!dialog.closed) copied(out);
    } catch (err) {
      job.busy = false;
      if (dialog.closed) return;
      failed(err, { head, status, foot, rowFor });
    }
  }

  // 5. copied
  function copied(out) {
    const to = job.to;
    const status = h('p', { class: 'rk-status', role: 'status' });
    show(h('h2', {}, `Copied to ${at(to.handle)}`),
      h('p', {}, `“${out.name}” is now in ${at(to.handle)}’s tiles too.`),
      out.newVersion ? h('p', { class: 'rk-notice' }, COPY_TILE_WORDS.newVersion(to.handle)) : null,
      out.checked === false ? h('p', { class: 'rk-ask' }, COPY_TILE_WORDS.notChecked) : null,
      h('p', { class: 'wh-sub' }, 'New address'), addressBox(out.uri, status), status,
      h('p', { class: 'small' }, WHEEL_WORDS.postsNote),
      actions(btn('Open in Raku', () => openNew(out.uri), 'primary'), btn('Close', () => dialog.close())));
  }

  // what went wrong: the file it stopped at in red, and what can be done
  function failed(err, { head, status, foot, rowFor }) {
    const e = err instanceof CopyTileError ? err : new CopyTileError('write', String(err?.message || err), { uploaded: job.uploaded });
    head.textContent = e.code === 'stopped' ? 'Copying stopped' : 'The copy didn’t finish';
    for (const r of job.rows.values()) if (r.el.dataset.state !== 'done') { r.el.dataset.state = 'failed'; r.mark.textContent = '✗'; r.mark.setAttribute('aria-label', 'not copied'); }
    const parts = [h('p', { class: 'rk-ask', role: 'alert' }, e.message)];
    const nothingWritten = job.uploaded.size > 0;
    if (nothingWritten) parts.push(h('p', { class: 'small' }, COPY_TILE_WORDS.leftOver));
    status.replaceChildren(...parts);
    const buttons = [];
    if (e.code === 'permission') buttons.push(btn('Sign in again to allow copying tiles', () => ready(), 'primary'));
    else if (e.code === 'signed-out') buttons.push(btn(`Sign in to ${at(job.to.handle)} again`, () => chooseTo({ adding: true }), 'primary'));
    else if (e.retryable) buttons.push(btn(e.code === 'stopped' ? 'Carry on' : e.file ? 'Try this file again' : 'Try again', () => run(), 'primary'));
    buttons.push(btn('Close', () => dialog.close()));
    foot.replaceChildren(...buttons);
  }

  chooseTo();
  return dialog;
}

function addressBox(uri, status) {
  const field = h('input', { type: 'text', class: 'wh-address', readonly: true, value: uri, 'aria-label': 'The tile’s address', onfocus: (e) => e.target.select() });
  return h('div', { class: 'wh-address-row' }, field, copyButton(field, status));
}
function copyButton(field, status) {
  const copy = btn('Copy', async () => {
    try { await navigator.clipboard.writeText(field.value); status.textContent = ''; copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1500); } catch { field.focus(); field.select(); status.textContent = 'Press Ctrl+C to copy it.'; }
  });
  return copy;
}
const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, label);
const actions = (...b) => h('div', { class: 'actions' }, b.filter(Boolean));

