// The two panels a heart or a comment can open (claude/raku-hearts-plan.md, HT6, HT14; drawn as the approved mockup,
// claude/raku-hearts-mockup.html; comments: claude/raku-comments-plan.md and its mockup, the same panels worded for
// comments):
//   "Sign in to heart"        signed out: the sign-in form, the line on Raku's one permission, the promise
//   "Sign in again to heart"  a sign-in from before hearts: approve "Raku" once more, as that account
//   "Sign in to comment" / "Sign in again to comment"   the same, for comments (your words are kept)
//   "Sign in to vote" / "Sign in again to vote"         the same, for a vote in an Article Poll (claude/webquilt-view-
//                                                       patch-plan.md, round 3, PP5; your choice is kept)
// Either way, once the sign-in is done the heart is given or the comment posted (onDone(did)), with no second tap.
// Signing in in this tab instead (the small window was blocked) keeps the post (and a comment's words) for when Raku
// comes back (keepForReturn, kind 'heart' or 'comment').

import { h } from './cards.js';
import { openDialog, signInForm } from './signin-ui.js';
import { RAKU_SCOPE, SIGNIN_PROMISE, PERMISSION_LINE } from './config.js';

const details = () => h('div', { class: 'rk-details' },
  h('p', {}, 'Your account’s server asks you to approve one permission, ', h('b', {}, 'Raku'), `: ${PERMISSION_LINE}.`),
  h('p', { class: 'rk-promise' }, SIGNIN_PROMISE));

// What each kind of panel says. post: { uri, cid, text? } (text: a comment's words, kept).
const HEART_WORDS = Object.freeze({
  kind: 'heart',
  signIn: 'Sign in to heart',
  signInLede: 'Hearts are saved in your own account. Sign in with your atproto account; your Bluesky account works.',
  again: 'Sign in again to heart',
  againLede: 'Raku’s permission now includes hearts. Your account’s server asks you to approve it once more; it takes a moment and brings you back here, and your heart is given.',
  hereNote: () => 'Other tabs will reload. Raku comes back to this post and gives your heart.',
});
const COMMENT_WORDS = Object.freeze({
  kind: 'comment',
  signIn: 'Sign in to comment',
  signInLede: 'Comments are saved in your own account. Sign in with your atproto account; your Bluesky account works.',
  again: 'Sign in again to comment',
  againLede: 'Raku’s permission now includes comments. Your account’s server asks you to approve it once more; it takes a moment and brings you back here, and your comment is posted. Your words are kept.',
  hereNote: (post) => (post && post.text ? 'Other tabs will reload. Raku comes back to this post and posts your comment.' : 'Other tabs will reload. Raku comes back to this post.'),
});

const VOTE_WORDS = Object.freeze({
  kind: 'vote',
  signIn: 'Sign in to vote',
  signInLede: 'Votes are saved in your own account, and anyone can see them. Sign in with your atproto account; your Bluesky account works.',
  again: 'Sign in again to vote',
  againLede: 'Raku’s permission now includes votes. Your account’s server asks you to approve it once more; it takes a moment and brings you back here, and your vote is cast.',
  hereNote: () => 'Other tabs will reload. Raku comes back to this post and casts your vote.',
});

/** host(): where panels go. keepForReturn(info): before signing in in this tab. words: what the panels say. */
function createSignInPanels({ auth, host, keepForReturn = () => {}, words }) {
  let dialog = null;
  function show(label, parts) {
    if (dialog && !dialog.closed) dialog.close();
    dialog = openDialog(host(), { label });
    dialog.body.replaceChildren(...parts);
    const first = dialog.body.querySelector('input:not([readonly]), button.primary');
    if (first) try { first.focus({ preventScroll: true }); } catch { /* fine */ }
    return dialog;
  }
  const here = (post) => (who, scope) => {
    keepForReturn({ kind: words.kind, uri: post.uri, cid: post.cid, ...(typeof post.text === 'string' && post.text ? { text: post.text } : {}),
      ...(post.vote && typeof post.vote === 'object' ? { vote: post.vote } : {}) });
    return auth.signInHere(who, scope, 'signin');
  };

  /** Signed out (HT6). post: { uri, cid, text? }. onDone(did): signed in, give the heart (or post / open the box). */
  function signIn(post, onDone) {
    const form = signInForm({
      auth, button: 'Sign in', scope: () => RAKU_SCOPE,
      onDone: (did) => { dialog.close(); onDone(did); },
      goHere: here(post),
      hereNote: words.hereNote(post),
    });
    show(words.signIn, [
      h('h2', {}, words.signIn),
      h('p', { class: 'rk-lede' }, words.signInLede),
      form.el, details(),
    ]);
  }

  /** A sign-in from before hearts or comments (HT14). account: { did, handle }. onDone(did): approved, carry on. */
  function again(account, post, onDone) {
    const form = signInForm({
      auth, button: 'Sign in again', scope: () => RAKU_SCOPE, handle: account.handle || account.did, lockHandle: true,
      onDone: (did) => { dialog.close(); onDone(did); },
      goHere: here(post),
      hereNote: words.hereNote(post),
    });
    show(words.again, [
      h('h2', {}, words.again),
      h('p', { class: 'rk-lede' }, words.againLede),
      form.el,
      h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => dialog.close() }, 'Not now')),
      details(),
    ]);
  }

  return { signIn, again, get open() { return !!(dialog && !dialog.closed); } };
}

/** The heart's panels ("Sign in to heart", "Sign in again to heart"). */
export const createHeartSignIn = (o) => createSignInPanels({ ...o, words: HEART_WORDS });
/** The comment's panels ("Sign in to comment", "Sign in again to comment"; claude/raku-comments-plan.md). */
export const createCommentSignIn = (o) => createSignInPanels({ ...o, words: COMMENT_WORDS });
/** The vote's panels ("Sign in to vote", "Sign in again to vote"; PP5). post: { uri, cid: '', vote: { subject, place, fingerprint, choice } }. */
export const createVoteSignIn = (o) => createSignInPanels({ ...o, words: VOTE_WORDS });
