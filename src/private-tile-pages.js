// Your private tiles on your own tiles page (private worlds stage 2, part E2; claude/blocks-private-worlds-stage2e2-scope.md,
// E2-6, E2-7, E2-10, E2-11): when raku:<handle> is the current account's, "Private tiles" and "Shared with me" sit between
// the heading and the public tiles, as My worlds' Private and Shared with me sit above Public.
//
// Private tiles: your list's entries (privateRef), newest first; each with its icon (from its own space, checked against
// its CID), name, a Private badge, the date, where its file said it came from (E2-3: "not verified"), Open, Share (the
// Share box, share-box.js, with the tiles' words) and Delete (the whole space, then the entry; asked once more).
// Shared with me: tiles from their own space that friends shared with you, once you've opened their link (E2-7); each
// with its icon and name as its maker last saved it (read with a space credential), who shared it, when you last opened
// it, Open and Remove from my list.
import { h } from './cards.js';
import { dateLine } from './worlds.js';
import { friendCalls } from './private-worlds.js';
import { createShareBox } from './share-box.js';
import { listPrivateTiles, privateTileIconUrl, deletePrivateTile, readPrivateTile, savedFromOf, listSharedTiles, forgetSharedTile,
  peekSharedTile, SAVE_TILE_WORDS } from './private-tiles.js';

/** The tiles' Share box words (E2-10). */
export const TILE_SHARE_WORDS = Object.freeze({
  people: SAVE_TILE_WORDS.sharePeople,
  link: SAVE_TILE_WORDS.shareLink,
  copied: SAVE_TILE_WORDS.linkCopied,
  linkIs: (link) => `The tile's link: ${link}`,
  you: 'That’s you: you can always open your own tiles.',
  older: 'Your sign-in is from before sharing tiles. Sign in again (the account menu) to share your private tiles.',
});
export const PRIVATE_TILES_NOTE = 'Only you and the people you share each one with can open these, and only in Raku. Private, not secret: your account’s host can still read them.';
export const SHARED_TILES_NOTE = 'Private tiles others shared with you, once you’ve opened their link. You can open and play them; they stay theirs.';
export const OLDER_SIGNIN = 'Your sign-in is from before private tiles. Sign in again (the account menu) to see yours here.';

/** Draws both sections into privateBox and sharedBox (empty when there's nothing to show). urls: blob: URLs to revoke. */
export async function drawPrivateTiles(ctx, { did, privateBox, sharedBox, urls }) {
  const { auth, resolver, tabs, tab, say, alive } = ctx;
  const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, label);
  const keepUrl = (u, put) => { if (!u) return; if (!alive()) { URL.revokeObjectURL(u); return; } urls.push(u); put(u); };
  if (!auth.coversPrivateTiles || !auth.coversPrivateTiles(did)) {
    privateBox.replaceChildren(h('h2', { class: 'world-section' }, 'Private tiles'), h('p', { class: 'small world-note' }, OLDER_SIGNIN));
    return;
  }
  await Promise.all([drawOwn(), drawShared()]);

  async function drawOwn() {
    let entries;
    try { entries = await listPrivateTiles({ auth, did }); } catch (err) {
      if (!alive()) return;
      privateBox.replaceChildren(h('h2', { class: 'world-section' }, 'Private tiles'), h('p', { class: 'small world-note' }, `Your private tiles couldn’t be read: ${err?.message || 'try again later'}.`));
      return;
    }
    if (!alive() || !entries.length) return;
    const list = h('ul', { class: 'world-list tile-list-private' });
    privateBox.replaceChildren(h('h2', { class: 'world-section' }, 'Private tiles'), h('p', { class: 'small world-note' }, PRIVATE_TILES_NOTE), list);
    for (const e of entries) {
      const pic = h('div', { class: 'world-pic tile-pic' });
      const tools = h('div', { class: 'world-tools' });
      const extra = h('div', { class: 'world-extra' });
      const from = h('span', { class: 'world-facts world-from', hidden: true });
      const li = h('li', { class: 'world-row', 'data-skey': e.skey }, pic, h('div', { class: 'world-main' },
        h('div', { class: 'world-words' }, h('b', { class: 'world-title' }, h('span', {}, e.name), ' ', h('span', { class: 'world-badge' }, 'Private')),
          e.description ? h('span', { class: 'world-facts' }, e.description) : null,
          h('span', { class: 'world-facts' }, dateLine(e.updatedAt || e.createdAt)), from), tools, extra));
      privateTileIconUrl({ auth, did, entry: e }).then((u) => keepUrl(u, (x) => pic.replaceChildren(h('img', { src: x, alt: '' })))).catch(() => {});
      // where its file said it came from (E2-3), from the record in its space
      readPrivateTile({ auth, did, target: e.target }).then((got) => {
        const sf = savedFromOf(got.value);
        if (!sf || !alive()) return;
        from.hidden = false;
        from.textContent = SAVE_TILE_WORDS.from(sf.did);
        resolver.checkedHandle(sf.did).then((hd) => { if (hd && alive()) from.textContent = SAVE_TILE_WORDS.from(`@${hd}`); }).catch(() => {});
      }).catch(() => {});
      const drawTools = () => {
        extra.replaceChildren();
        tools.replaceChildren(btn('Open', () => tabs.go(tab.id, e.uri), 'primary'),
          btn('Share', () => extra.replaceChildren(createShareBox({ auth, resolver, did, say, alive },
            { entry: { space: e.target.space, uri: e.uri, title: e.name, skey: e.skey }, close: drawTools,
              canShare: !!auth.coversTileSharing && auth.coversTileSharing(did), words: TILE_SHARE_WORDS }))),
          btn('Delete', askDelete));
      };
      function askDelete() {
        extra.replaceChildren(h('p', {}, SAVE_TILE_WORDS.delete(e.name)),
          h('div', { class: 'world-edit' }, btn('Delete', async () => {
            try {
              await deletePrivateTile({ auth, did, entry: e });
              li.remove(); say(`Deleted “${e.name}”.`);
              if (!list.children.length) privateBox.replaceChildren();
            } catch (err) { say(`Couldn't delete it: ${err?.message || 'try again'}.`); }
          }, 'danger'), btn('Cancel', drawTools)));
      }
      drawTools();
      list.append(li);
    }
  }

  async function drawShared() {
    let entries;
    try { entries = await listSharedTiles({ auth, did }); } catch (err) {
      if (!alive()) return;
      sharedBox.replaceChildren(h('h2', { class: 'world-section' }, 'Shared with me'), h('p', { class: 'small world-note' }, `Couldn’t read these: ${err?.message || 'try again later'}.`));
      return;
    }
    if (!alive() || !entries.length) return;
    const list = h('ul', { class: 'world-list tile-list-shared' });
    sharedBox.replaceChildren(h('h2', { class: 'world-section' }, 'Shared with me'), h('p', { class: 'small world-note' }, SHARED_TILES_NOTE), list);
    for (const e of entries) {
      const pic = h('div', { class: 'world-pic tile-pic' });
      const tools = h('div', { class: 'world-tools' });
      const extra = h('div', { class: 'world-extra' });
      const nameEl = h('b', { class: 'world-title' }, e.name || 'A private tile');
      const by = h('span', { class: 'world-facts' }, 'Shared by …');
      const li = h('li', { class: 'world-row', 'data-shared': e.rkey }, pic, h('div', { class: 'world-main' },
        h('div', { class: 'world-words' }, h('span', {}, nameEl, ' ', h('span', { class: 'world-badge' }, 'Private')), by,
          h('span', { class: 'world-facts' }, e.lastOpenedAt ? `Last opened ${dateLine(e.lastOpenedAt)}` : '')), tools, extra));
      resolver.checkedHandle(e.sharedBy).then((hd) => { if (alive()) by.textContent = `Shared by ${hd ? `@${hd}` : e.sharedBy}`; }).catch(() => { by.textContent = `Shared by ${e.sharedBy}`; });
      friendCalls({ auth, did, target: e.target }).then((friend) => peekSharedTile({ friend, entry: e })).then((got) => {
        if (!alive()) { if (got?.icon) URL.revokeObjectURL(got.icon); return; }
        if (!got) { pic.replaceChildren(h('span', { class: 'world-pic-note' }, 'No longer opens')); return; }
        if (got.name) nameEl.textContent = got.name;
        keepUrl(got.icon, (x) => pic.replaceChildren(h('img', { src: x, alt: '' })));
      }).catch(() => {});
      const drawTools = () => { extra.replaceChildren(); tools.replaceChildren(btn('Open', () => tabs.go(tab.id, e.uri), 'primary'), btn('Remove from my list', askForget)); };
      function askForget() {
        extra.replaceChildren(h('p', {}, `Take “${nameEl.textContent}” off your list? It stays its maker’s; opening their link again adds it back.`),
          h('div', { class: 'world-edit' }, btn('Remove', async () => {
            try {
              await forgetSharedTile({ auth, did, rkey: e.rkey });
              li.remove(); say(`Removed “${nameEl.textContent}” from your list.`);
              if (!list.children.length) sharedBox.replaceChildren();
            } catch (err) { say(`Couldn't remove it: ${err?.message || 'try again'}.`); }
          }, 'danger'), btn('Cancel', drawTools)));
      }
      drawTools();
      list.append(li);
    }
  }
}

