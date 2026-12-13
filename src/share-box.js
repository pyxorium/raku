// The Share box (private worlds part C, PW3, PW9; since part E2 for private tiles too, E2-10): add people by handle (with
// suggestions), read-only; who can open it, each removable ("within the hour"); Copy link (a Raku link to the
// at:space/… address; it grants nothing). Through the space's memberspace (com.atproto.memberspace.putMembers,
// removeMembers, listMembers) with the maker's own sign-in (manage=update). Shared by My worlds (world-pages.js) and
// your tiles page (private-tile-pages.js); only the words differ.
import { shareLink } from './address.js';
import { NetError } from './net.js';
import { h } from './cards.js';
import { attachTypeahead } from './typeahead.js';
import { cleanHandle } from './auth.js';
import { listWorldMembers, addWorldMembers, removeWorldMember, REMOVED_WORDS } from './private-worlds.js';

/** A private world's words (part C, as built). */
export const WORLD_SHARE_WORDS = Object.freeze({
  people: 'People you add can open it and play, with their own Raku sign-in. They can’t save over it.',
  link: 'Copy link and send it however you like. The link opens it only for people you added; anyone else sees “This world is private”.',
  copied: 'Link copied. Only people you added can open it.',
  linkIs: (link) => `The world's link: ${link}`,
  you: 'That’s you: you can always open your own worlds.',
  older: 'Your sign-in is from before sharing. Sign in again (the account menu) to share your private worlds.',
});

/**
 * entry: { space, uri, title, skey }. ctx: { auth, resolver, did, say, alive }. canShare: whether this sign-in may change
 * the space's members. close: Done. words: WORLD_SHARE_WORDS or the tiles' (private-tile-pages.js). → the box element.
 */
export function createShareBox({ auth, resolver, did, say, alive }, { entry, close, canShare, words = WORLD_SHARE_WORDS }) {
  const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, label);
  const space = entry.space;
  const status = h('p', { class: 'small rk-status', role: 'status', 'aria-live': 'polite' });
  const people = h('ul', { class: 'world-members' });
  const input = h('input', { type: 'text', class: 'rk-share-handle', placeholder: 'their.handle', 'aria-label': 'Add someone by handle',
    autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  const holder = h('div', { class: 'rk-share-row' }, input);
  const addBtn = btn('Add', () => add(), 'primary');
  holder.append(addBtn);
  attachTypeahead(input, holder, { id: `rk-share-ta-${entry.skey}`, onChoose: (hd) => { input.value = hd; add(); } });
  input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && input.getAttribute('aria-activedescendant') == null) { ev.preventDefault(); add(); } });
  const copy = btn('Copy link', async () => {
    try { await navigator.clipboard.writeText(shareLink(entry.uri)); say(words.copied); } catch { say(words.linkIs(shareLink(entry.uri))); }
  });
  const box = h('div', { class: 'world-share' },
    h('h3', {}, 'Share “', entry.title, '”'),
    h('p', { class: 'small' }, words.people),
    holder, status,
    h('h4', {}, 'Who can open it'), people,
    h('p', { class: 'small' }, words.link),
    h('div', { class: 'world-edit' }, copy, btn('Done', close)));
  let members = [];
  const handles = new Map();
  function drawPeople() {
    people.replaceChildren(...(members.length ? members.map((m) => {
      const li = h('li', { class: 'world-member' }, h('span', {}, handles.get(m) ? `@${handles.get(m)}` : m));
      li.append(btn('Remove', () => remove(m, li)));
      return li;
    }) : [h('li', { class: 'small world-member-none' }, 'Only you, so far.')]));
  }
  async function load() {
    if (!canShare) {
      status.textContent = words.older;
      input.disabled = true; addBtn.disabled = true; people.replaceChildren();
      return;
    }
    status.textContent = 'Reading who can open it…';
    try {
      members = await listWorldMembers({ auth, did, space });
      await Promise.all(members.map(async (m) => handles.set(m, await resolver.checkedHandle(m).catch(() => null))));
      if (!alive()) return;
      status.textContent = '';
      drawPeople();
    } catch (err) { if (alive()) status.textContent = `Couldn't read who can open it: ${err?.message || 'try again'}.`; }
  }
  async function add() {
    const typed = cleanHandle(input.value);
    if (!typed) { input.focus(); return; }
    addBtn.disabled = true;
    status.textContent = `Finding @${typed.replace(/^@/, '')}…`;
    try {
      const who = await resolver.didFor(typed);
      if (who === did) { status.textContent = words.you; return; }
      if (members.includes(who)) { status.textContent = `@${typed.replace(/^@/, '')} can already open it.`; return; }
      await addWorldMembers({ auth, did, space, dids: [who] });
      members.push(who);
      handles.set(who, (await resolver.checkedHandle(who).catch(() => null)) || typed.replace(/^@/, ''));
      if (!alive()) return;
      input.value = '';
      drawPeople();
      status.textContent = `Added @${handles.get(who)}. Copy the link and send it to them.`;
      copy.focus();
    } catch (err) {
      status.textContent = err instanceof NetError ? `Couldn't find that account: ${err.message}` : `Couldn't add them: ${err?.message || 'try again'}.`;
    } finally { addBtn.disabled = false; }
  }
  async function remove(m, li) {
    const name = handles.get(m) ? `@${handles.get(m)}` : m;
    li.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try {
      await removeWorldMember({ auth, did, space, member: m });
      members = members.filter((x) => x !== m);
      drawPeople();
      status.textContent = `Removed ${name}. ${REMOVED_WORDS}`;
    } catch (err) {
      li.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      status.textContent = `Couldn't remove ${name}: ${err?.message || 'try again'}.`;
    }
  }
  load();
  setTimeout(() => { if (!input.disabled) input.focus(); }, 0);
  return box;
}
