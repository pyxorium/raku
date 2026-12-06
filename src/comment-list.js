// The comments under a tile post's page (claude/raku-comments-plan.md, CM2 to CM9; drawn as the approved mockup,
// claude/raku-comments-mockup.html, on Raku's post box styles):
//   "Comments" and the count; oldest first; the first 20, then "Show more comments (n)" (CM4); each row the avatar,
//   name, @handle · time, then the words (plain text, wrapped: text nodes only, never HTML, CM7); the name and handle
//   open their tiles in Raku, as on posts; "No comments yet." / "Reading comments…".
//   The box at the bottom: "Comment as @handle", the counter (graphemes, 0 / 300), the words, "Post comment" (off while
//   empty or over 300). Posting shows the comment at once, faded with "Posting…"; a failure takes it back out, keeps the
//   words and says why. Signed out: a dashed panel, "Sign in to comment". A sign-in from before comments: "Sign in again
//   to comment" when posting; afterwards the kept words are posted.
//   Your own comments: ⋯ → Delete comment → "Delete this comment? It's removed from your account." [Delete] [Cancel] (CM5).

import { h } from './cards.js';
import { icon } from './icons.js';
import { COMMENTS } from './config.js';
import { accountPageUri } from './address.js';
import { ago } from './posts.js';
import { graphemeCount } from './tile-post-write.js';
import { commentProblem } from './comments.js';

const WRITE_FAILED = 'Couldn’t post your comment: your account’s server didn’t answer. Your words are kept; press Post comment to try again.';
let boxCount = 0;

/**
 * post: a readTilePost result ({ uri, cid, … }). comments: createComments(). auth: { current(), known(did),
 * coversComments(did) }. commentSignIn: createCommentSignIn(). moderation: { profile(did) }. resolver: { checkedHandle(did) }.
 * go(uri): opens an address in this tab. → { el, goToBox() }
 */
export function commentList({ post, comments, auth, commentSignIn, moderation, resolver, go, now = () => Date.now() }) {
  const id = `cm-words-${++boxCount}`;
  const headN = h('span', { class: 'cm-head-n' });
  const reading = h('div', { class: 'cm-reading', role: 'status', hidden: true }, h('span', { class: 'tp-spin cm-spin', 'aria-hidden': 'true' }), h('span', {}, 'Reading comments…'));
  const empty = h('p', { class: 'cm-empty', hidden: true }, 'No comments yet.');
  const list = h('ol', { class: 'cm-list' });
  const more = h('button', { type: 'button', class: 'cm-more', hidden: true, onclick: () => { showAll = true; draw(); } });
  const asHandle = h('b', {});
  const count = h('span', { class: 'wp-count', 'aria-live': 'polite' }, `0 / ${COMMENTS.textMax}`);
  const words = h('textarea', { class: 'wp-words cm-words', id, rows: '3', placeholder: 'Write a comment' });
  const send = h('button', { type: 'button', class: 'primary cm-post', disabled: true }, 'Post comment');
  const warn = h('p', { class: 'wp-warn cm-warn', role: 'status', hidden: true });
  const box = h('div', { class: 'cm-box' },
    h('label', { class: 'wp-label', for: id }, h('span', { class: 'cm-as' }, 'Comment as ', asHandle), count),
    words, h('div', { class: 'cm-send' }, send), warn);
  const out = h('div', { class: 'cm-out', hidden: true },
    h('button', { type: 'button', class: 'primary cm-signin', onclick: () => signInFirst() }, 'Sign in to comment'),
    h('span', {}, 'Comments are saved in your own account.'));
  const write = h('div', { class: 'cm-write' }, box, out);
  const el = h('section', { class: 'cm-sec', 'aria-label': 'Comments' },
    h('h2', { class: 'cm-head' }, 'Comments ', headN), reading, empty, list, more, write);
  const target = { uri: post.uri, cid: post.cid };
  const canComment = !!post.cid;

  let showAll = false;
  let posting = false;
  const profiles = new Map();        // did → { name, handle, avatar } once known
  const asking = new Set();
  const confirming = new Set();      // comment uris showing "Delete this comment?"
  const notes = new Map();           // comment uri → a note under it ("Couldn't delete your comment. Try again.")
  let menuFor = null;                // the comment uri whose ⋯ menu is open

  const me = () => { const a = auth.current(); return a && a.did ? a : null; };

  function who(did) {
    if (profiles.has(did) || asking.has(did)) return profiles.get(did) || null;
    asking.add(did);
    const got = (p) => { profiles.set(did, p); asking.delete(did); draw(); };
    Promise.resolve(moderation.profile(did)).then((prof) => {
      const p = { name: prof?.displayName || '', handle: prof?.handle || '', avatar: prof?.avatar || null };
      if (p.handle || !resolver) { got(p); return; }
      resolver.checkedHandle(did).then((hd) => got({ ...p, handle: hd || '' }), () => got(p));
    }, () => got({ name: '', handle: '', avatar: null }));
    return null;
  }

  function closeMenu() {
    if (!menuFor) return;
    menuFor = null;
    document.removeEventListener('pointerdown', onOutside, true);
    draw();
  }
  function onOutside(e) { if (!e.target.closest || !e.target.closest('.cm-menu-btn, .cm .ps-menu')) closeMenu(); }

  function row(c, a) {
    const p = who(c.did);
    const av = h('span', { class: 'cm-av' });
    if (p && p.avatar) av.append(h('img', { src: p.avatar, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }));
    const iso = Number.isFinite(c.time) ? new Date(c.time).toISOString() : '';
    const whoBtn = h('button', { type: 'button', class: 'cm-who', title: 'Their tiles in Raku', onclick: () => go(accountPageUri(c.did)) },
      p && p.name ? h('span', { class: 'cm-name' }, p.name) : null,
      h('span', { class: 'cm-handle' }, p && p.handle ? `@${p.handle}` : c.did));
    const top = h('div', { class: 'cm-top' }, whoBtn, h('span', { class: 'cm-time', title: iso }, c.saving ? 'Posting…' : ago(iso, now())));
    const main = h('div', { class: 'cm-main' }, top, h('p', { class: 'cm-text' }, c.text));
    if (confirming.has(c.uri) && !c.going) {
      main.append(h('div', { class: 'cm-confirm', role: 'group', 'aria-label': 'Delete your comment?' },
        h('p', {}, 'Delete this comment? It’s removed from your account.'),
        h('button', { type: 'button', class: 'cm-del-yes', onclick: () => del(c) }, 'Delete'),
        h('button', { type: 'button', class: 'cm-del-no', onclick: () => { confirming.delete(c.uri); draw(); } }, 'Cancel')));
    }
    if (notes.has(c.uri)) main.append(h('p', { class: 'cm-note', role: 'status' }, notes.get(c.uri)));
    const li = h('li', { class: `cm${c.saving ? ' saving' : ''}${c.going ? ' going' : ''}`, 'data-uri': c.uri }, av, main);
    if (a && c.did === a.did && !c.saving && !c.going) {
      const open = menuFor === c.uri;
      const btn = h('button', { type: 'button', class: 'cm-menu-btn', title: 'More', 'aria-label': 'More for your comment', 'aria-haspopup': 'menu', 'aria-expanded': open ? 'true' : 'false',
        onclick: () => {
          if (menuFor === c.uri) { closeMenu(); return; }
          menuFor = c.uri;
          document.addEventListener('pointerdown', onOutside, true);
          draw();
          el.querySelector(`.cm[data-uri="${CSS.escape(c.uri)}"] .cm-del`)?.focus();
        } }, icon('more', 18));
      const menu = h('div', { class: 'ps-menu', role: 'menu', 'aria-label': 'Your comment', hidden: !open,
        onkeydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); } } },
        h('button', { type: 'button', role: 'menuitem', class: 'ps-item cm-del', onclick: () => { menuFor = null; document.removeEventListener('pointerdown', onOutside, true); notes.delete(c.uri); confirming.add(c.uri); draw(); el.querySelector(`.cm[data-uri="${CSS.escape(c.uri)}"] .cm-del-no`)?.focus(); } },
          icon('bin', 16), h('span', {}, 'Delete comment')));
      li.append(btn, menu);
    }
    return li;
  }

  function draw() {
    const a = me();
    const all = comments.counted() ? (comments.list(post.uri, a ? a.did : null) || []) : null;
    reading.hidden = all !== null;
    headN.textContent = all && all.length ? String(all.length) : '';
    empty.hidden = all === null || all.length > 0;
    const upto = all ? (showAll ? all.length : Math.min(all.length, COMMENTS.shown)) : 0;
    list.replaceChildren(...(all ? all.slice(0, upto).map((c) => row(c, a)) : []));
    const left = all ? all.length - upto : 0;
    more.hidden = left <= 0;
    more.textContent = `Show more comments (${left})`;
    box.hidden = !a;
    out.hidden = !!a;
    asHandle.textContent = a ? `@${a.handle || a.did}` : '';
    countBox();
  }

  function countBox() {
    const n = graphemeCount(words.value.trim());
    count.textContent = `${n} / ${COMMENTS.textMax}`;
    count.classList.toggle('over', n > COMMENTS.textMax);
    send.disabled = posting || !canComment || !!commentProblem(words.value);
    words.disabled = posting;
  }
  function say(text) { warn.textContent = text; warn.hidden = !text; }

  // Posts the words as `did`: shown at once in the list (comments.js), the box emptied; a failure hands the words back.
  function sendAs(did, text) {
    if (commentProblem(text)) return;
    say('');
    posting = true;
    words.value = '';
    showAll = true;                       // the new comment is at the bottom: show it
    countBox();
    const p = comments.post(did, target, text);
    globalThis.requestAnimationFrame?.(() => list.lastElementChild?.scrollIntoView?.({ block: 'nearest' }));
    p.then(() => { posting = false; countBox(); }, (err) => {
      posting = false;
      if (!words.value.trim()) words.value = text;
      countBox();
      if (err && err.code === 'scope') { const a = me(); if (a) commentSignIn.again(a, { ...target, text }, (d) => afterSignIn(d, text)); return; }
      if (err && err.code === 'signin') { say('This account is no longer signed in here. Sign in again, then press Post comment.'); return; }
      if (err && err.code === 'bad') { say(err.message); return; }
      say(WRITE_FAILED);
    });
  }
  // After signing in (or in again): post the kept words, if the sign-in allows comments; else the box, ready.
  function afterSignIn(did, text) {
    if (!auth.coversComments(did)) { draw(); say('“Raku” wasn’t approved, so Raku can’t post comments.'); return; }
    comments.readYours(did).catch(() => null);
    draw();
    if (text && text.trim()) sendAs(did, text);
    else goToBox();
  }
  function submit() {
    const a = me();
    const text = words.value;
    if (!a || posting || commentProblem(text) || !canComment) return;
    if (auth.known(a.did) && !auth.coversComments(a.did)) { commentSignIn.again(a, { ...target, text }, (d) => afterSignIn(d, text)); return; }
    sendAs(a.did, text);
  }
  function signInFirst() { commentSignIn.signIn({ ...target }, (did) => afterSignIn(did, '')); }

  function del(c) {
    const a = me();
    confirming.delete(c.uri);
    notes.delete(c.uri);
    if (!a) { draw(); return; }
    comments.remove(a.did, c.uri).catch((err) => {
      notes.set(c.uri, err && err.code === 'signin' ? 'This account is no longer signed in here. Sign in again, then delete.' : 'Couldn’t delete your comment. Try again.');
      draw();
    });
    draw();
  }

  /** Goes down to the box (the speech bubble, CM6): a short glow, the cursor in the box (signed out: the panel). */
  function goToBox() {
    const a = me();
    const at = a ? box : out;
    try { at.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { /* fine */ }
    at.classList.remove('cm-flash');
    void at.offsetWidth;
    at.classList.add('cm-flash');
    setTimeout(() => at.classList.remove('cm-flash'), COMMENTS.flashMs);
    if (a && !words.disabled) setTimeout(() => { try { words.focus({ preventScroll: true }); } catch { /* fine */ } }, 350);
  }

  words.addEventListener('input', () => { if (!warn.hidden && warn.textContent !== WRITE_FAILED) say(''); countBox(); });
  // Ctrl+Enter (⌘Enter on a Mac) posts, a quiet extra beside the button.
  words.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } });
  send.addEventListener('click', () => submit());

  // Redraw on every change while the section is on the page; stop listening once it has gone.
  let seen = false;
  const off = comments.onChange(() => {
    if (el.isConnected) seen = true;
    else if (seen) { off(); return; }
    draw();
  });
  draw();
  return { el, goToBox };
}
