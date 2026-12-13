// An account's block worlds (claude/classicube-round7-notes.md, W5; round 7, stage 3, step 4): raku:worlds/<actor>, a page
// inside a tab like an account's tiles. "My worlds" when it's the current account's (from the account menu, and the
// Worlds link on your tiles page): each world's picture, title, size, licence and date, newest first, 50 at a time;
// Open (Thunderbird Blocks with that world, in this tab; Back returns), Copy link, and for your own: Post (W6), Rename, Change licence
// (locked for a copy of a CC BY-SA world), Delete (asked once more). Someone else's worlds: Open and Copy link only (W2:
// opening is a visit; saving it makes your copy, if its licence allows). Saved worlds never appear in Discover (W6).
import { WORLDS, LIMITS, TAKEDOWNS_PAGE, PRIVATE_WORLDS, PRIVATE_TILES, WORLD_SCOPE } from './config.js';
import { worldsPageUri, shareLink } from './address.js';
import { NetError, fetchJson, fetchLimited } from './net.js';
import { rawCid } from './tables/pinned.js';
import { h } from './cards.js';
import { LICENCES, offeredLicence, licenceName, readWorldRecord, sizeLine, dateLine, cleanTitle, copyRule, recipeLine } from './worlds.js';
import { drawGateways, GATES_UNLINKED } from './gateway-pages.js';
import { listPrivateWorlds, privatePosterUrl, deletePrivateWorld, listWorldMembers, addWorldMembers, removeWorldMember, REMOVED_WORDS,
  listSharedWorlds, forgetSharedWorld, peekSharedWorld, friendCalls, readOwnPrivateWorld, editPrivateWorld, makePublicCopy, basedOnPrivate, savePrivateWorldValue } from './private-worlds.js';
import { readSpaceUri } from './spaces.js';
import { placeTestTile, listSpaceTiles, PRIVATE_TILE_WORDS } from './private-tiles.js';
import { newTid } from './tables/daisy-shared/tid.js';
import { attachTypeahead } from './typeahead.js';
import { cleanHandle } from './auth.js';

const worldUri = (did, rkey) => `at://${did}/${WORLDS.collection}/${rkey}`;

/** One page of an account's world records, newest first. → { records: [{ uri, cid, value }], cursor } */
export async function listWorlds({ pds, did, cursor = null, limit = WORLDS.pageSize, fetchImpl = globalThis.fetch }) {
  const q = new URLSearchParams({ repo: did, collection: WORLDS.collection, limit: String(limit) });
  if (cursor) q.set('cursor', cursor);
  const r = await fetchJson(`${pds}/xrpc/com.atproto.repo.listRecords?${q}`, { timeoutMs: LIMITS.lookupMs, maxBytes: LIMITS.recordBytes, fetchImpl });
  if (!r.ok || !r.json || !Array.isArray(r.json.records)) throw new NetError('upstream', "The account's server didn't answer properly.");
  return { records: r.json.records.filter((x) => x && typeof x.uri === 'string' && x.value), cursor: typeof r.json.cursor === 'string' ? r.json.cursor : null };
}

/** A world's picture, checked against its record (as a sprite sheet is), as a blob: URL; null when there's none. */
export async function posterUrl({ pds, did, cid, fetchImpl = globalThis.fetch }) {
  if (!cid) return null;
  const got = await fetchLimited(`${pds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(cid)}`,
    { timeoutMs: LIMITS.lookupMs, maxBytes: WORLDS.posterMaxBytes, fetchImpl });
  if (!got.ok || (await rawCid(got.bytes)) !== cid) return null;
  return URL.createObjectURL(new Blob([got.bytes], { type: 'image/jpeg' }));
}

export async function drawWorlds(ctx, actor) {
  const { p, tabs, tab, resolver, moderation, status, alive, drawChrome, auth, say } = ctx;
  p.title = 'Worlds';
  p.shownAddress = worldsPageUri(actor);
  p.keep = null;
  p.state = 'finding';
  drawChrome();
  status('loading', 'Finding these worlds…');
  let did, pds;
  try {
    did = await resolver.didFor(actor);
    if (!alive()) return;
    if (await moderation.isAccountHidden(did)) {
      if (!alive()) return;
      p.state = 'hidden'; p.title = 'Not shown'; drawChrome();
      status('hidden', "These worlds aren't shown in Raku.", h('a', { href: TAKEDOWNS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'Reporting and takedowns ↗'));
      return;
    }
    ({ pds } = await resolver.account(did));
  } catch (err) {
    if (!alive()) return;
    p.state = 'error';
    status('error', err instanceof NetError ? err.message : "Couldn't find this account.");
    return;
  }
  const handle = await resolver.checkedHandle(did);
  if (!alive()) return;
  const who = handle ? `@${handle}` : did;
  const mineNow = () => auth.current()?.did === did;
  p.title = mineNow() ? 'My worlds' : `${who}'s worlds`;
  p.shownAddress = worldsPageUri(handle || did);
  p.state = 'ready';
  drawChrome();
  ctx.hideStatus();

  const urls = [];
  p.dispose = () => urls.forEach((u) => URL.revokeObjectURL(u));
  const list = h('ul', { class: 'world-list' });
  const more = h('button', { type: 'button', class: 'more', hidden: true }, 'More');
  const empty = h('p', { class: 'empty', hidden: true }, mineNow() ? 'No worlds yet. Save one in Thunderbird Blocks (the game’s pause menu, Save level) and Raku offers to keep it here.' : 'No worlds yet.');
  const note = h('p', { class: 'small world-note' }, mineNow()
    ? 'Public worlds: anyone with a link can open one. Worlds show in Discover only when you post them.'
    : 'Opening a world is a visit: build as you like; saving makes your own copy, if its licence allows.');
  // Private worlds (stage 2, part B): yours only, from your own list (never someone else's: a list is personal)
  const privateBox = mineNow() ? h('div', { class: 'world-private' }) : null;
  // "Shared with me" (part C, PW9, PW12): private worlds others shared with you that you've opened, from your own list
  const sharedBox = mineNow() ? h('div', { class: 'world-private world-shared' }) : null;
  p.el.append(h('div', { class: 'shelf-page world-page' },
    h('div', { class: 'account-head' }, h('div', {}, h('h1', {}, mineNow() ? 'My worlds' : `${who}'s worlds`), h('p', { class: 'sub' }, mineNow() ? who : ''))),
    privateBox, sharedBox, mineNow() ? h('h2', { class: 'world-section' }, 'Public') : null,
    note, list, empty, more));
  if (privateBox) drawPrivate(privateBox);
  if (sharedBox) drawShared(sharedBox);

  const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, label);
  function row(rec) {
    const rkey = rec.uri.split('/').pop();
    const uri = worldUri(did, rkey);
    let value = rec.value;
    const read = () => readWorldRecord(value);
    const pic = h('div', { class: 'world-pic' });
    const words = h('div', { class: 'world-words' });
    const tools = h('div', { class: 'world-tools' });
    const extra = h('div', { class: 'world-extra' });
    const li = h('li', { class: 'world-row', 'data-rkey': rkey }, pic, h('div', { class: 'world-main' }, words, tools, extra));
    const r0 = read();
    if (r0.world && r0.world.poster) posterUrl({ pds, did, cid: r0.world.poster }).then((u) => {
      if (!u) return;
      if (!alive()) { URL.revokeObjectURL(u); return; }
      urls.push(u); pic.replaceChildren(h('img', { src: u, alt: '' }));
    }).catch(() => {});
    const write = async (next, done, { redraw = true } = {}) => {
      const cur = auth.current();
      try {
        await auth.putRecord(cur.did, { collection: WORLDS.collection, rkey, record: next });
        value = next; if (redraw) draw(); say(done);
        return true;
      } catch (err) { say(err?.code === 'scope' ? 'Approve “Raku” again (the account menu: sign in again) to change your worlds.' : `Couldn't save the change: ${err?.message || 'try again'}.`); return false; }
    };
    function draw() {
      const r = read();
      extra.replaceChildren();
      if (!r.world) {
        words.replaceChildren(h('b', {}, cleanTitle(value && value.title) || 'A world'),
          h('span', { class: 'world-facts' }, r.tooBig ? 'Too big for Raku to open.' : 'Raku can’t open this record.'));
        tools.replaceChildren(...(mineNow() ? [btn('Delete', () => askDelete())] : []));
        return;
      }
      const w = r.world;
      words.replaceChildren(...[h('b', { class: 'world-title' }, w.title),
        h('span', { class: 'world-facts' }, [sizeLine(w.size), licenceName(w.license), dateLine(w.updatedAt || w.createdAt)].filter(Boolean).join(' · ')),
        // Mandala Blocks stage 4 (S4-4): how a rolled world started ("Rivers · 8 points · Desert stone · seed 4422")
        recipeLine(w.recipe) ? h('span', { class: 'world-facts world-recipe' }, recipeLine(w.recipe)) : null,
        w.basedOn ? h('span', { class: 'world-facts' }, 'A copy of another world') : null].filter(Boolean));
      const open = btn('Open', () => tabs.go(tab.id, uri), 'primary');
      const copy = btn('Copy link', async () => { try { await navigator.clipboard.writeText(shareLink(uri)); say('Link copied.'); } catch { say(`The world's address: ${uri}`); } });
      // Post (W6): a world post in Tile posts, through Raku's post box (your own worlds only).
      const post = ctx.postBox ? btn('Post', () => ctx.postBox.openForWorld({ did, rkey })) : null;
      // Round 9 (G5): your world's gateways, each with where it leads, Rename and "Leads to…" (gateway-pages.js)
      const gates = ctx.ways ? btn('Gateways', () => extra.replaceChildren(drawGateways({ did, handle, rkey, pds, auth, resolver, ways: ctx.ways, say,
        value: () => value, ownWorlds,
        saveWorld: async (next, words) => { if (!(await write(next, words, { redraw: false }))) throw new Error('not saved'); } }))) : null;
      tools.replaceChildren(...[open, copy, ...(mineNow() ? [post, gates, btn('Rename', () => askRename()), btn('Change licence', () => askLicence()), btn('Delete', () => askDelete())] : [])].filter(Boolean));
    }
    function askRename() {
      const w = read().world;
      const input = h('input', { type: 'text', class: 'rk-world-title', 'aria-label': 'New title', maxlength: '300', value: w.title });
      extra.replaceChildren(h('div', { class: 'world-edit' }, input, btn('Save', () => {
        const t = cleanTitle(input.value);
        if (!t) { input.focus(); return; }
        write({ ...value, title: t, updatedAt: new Date().toISOString() }, `Renamed “${t}”.`);
      }, 'primary'), btn('Cancel', () => draw())));
      input.focus(); input.select();
    }
    async function askLicence() {
      const w = read().world;
      // A copy of a CC BY-SA world stays CC BY-SA (W2): the world it came from decides.
      if (w.basedOn) {
        extra.replaceChildren(h('p', { class: 'small' }, 'Checking the world it came from…'));
        let locked = false;
        try {
          const m = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(w.basedOn.uri);
          const src = m ? await resolver.record(m[1], m[2], m[3]) : null;
          locked = !!(src && copyRule(src.value?.contentRights?.license).lock);
        } catch { locked = w.license === LICENCES[2].value; }
        if (locked) { extra.replaceChildren(h('p', { class: 'small' }, 'This is a copy of a CC BY-SA world, so it stays CC BY-SA.'), btn('OK', () => draw())); return; }
      }
      const name = `rk-wl-${rkey}`;
      const rows = LICENCES.map((l) => h('label', { class: 'rk-world-licence-row' },
        h('input', { type: 'radio', name, value: l.value, checked: w.license === l.value }),
        h('span', {}, h('b', {}, l.name), h('span', { class: 'rk-world-licence-line' }, l.line))));
      extra.replaceChildren(h('fieldset', { class: 'rk-world-licences' }, h('legend', {}, 'Licence: what others may do with a copy'), ...rows),
        h('div', { class: 'world-edit' }, btn('Save', () => {
          const v = extra.querySelector(`input[name="${name}"]:checked`)?.value;
          if (!offeredLicence(v)) return;
          write({ ...value, contentRights: { ...(value.contentRights || {}), license: v }, updatedAt: new Date().toISOString() }, `Now ${licenceName(v)}.`);
        }, 'primary'), btn('Cancel', () => draw())));
    }
    function askDelete() {
      const t = read().world?.title || cleanTitle(value && value.title) || 'this world';
      extra.replaceChildren(h('p', {}, `Delete “${t}” from your account? This can’t be undone; copies others saved stay theirs.`),
        h('div', { class: 'world-edit' }, btn('Delete', async () => {
          const cur = auth.current();
          try {
            await auth.call(cur.did, 'com.atproto.repo.deleteRecord', { body: { repo: cur.did, collection: WORLDS.collection, rkey } });
            li.remove(); say(`Deleted “${t}”.`);
            if (!list.children.length) empty.hidden = false;
          } catch (err) { say(`Couldn't delete it: ${err?.message || 'try again'}.`); }
        }, 'danger'), btn('Cancel', () => draw())));
    }
    draw();
    return li;
  }

  // (your worlds listed so far, for "Leads to…")
  const loaded = [];
  const ownWorlds = () => loaded.map((x) => ({ uri: x.uri, rkey: x.rkey, title: readWorldRecord(x.value).world?.title || cleanTitle(x.value && x.value.title) || 'A world' }));
  let cursor = null;
  async function page() {
    more.disabled = true;
    try {
      const got = await listWorlds({ pds, did, cursor });
      if (!alive()) return;
      got.records.forEach((rec) => { loaded.push({ uri: worldUri(did, rec.uri.split('/').pop()), rkey: rec.uri.split('/').pop(), value: rec.value }); list.append(row(rec)); });
      cursor = got.cursor;
      more.hidden = !cursor || got.records.length < WORLDS.pageSize;
      empty.hidden = list.children.length > 0;
    } catch (err) {
      if (!alive()) return;
      status('error', err instanceof NetError ? err.message : "Couldn't read these worlds.");
    } finally { more.disabled = false; }
  }
  more.addEventListener('click', page);

  // A public world just made (D1: Make public copy) goes to the top of Public straight away.
  function addPublic({ uri, rkey, record }) {
    loaded.unshift({ uri, rkey, value: record });
    list.prepend(row({ uri, value: record }));
    empty.hidden = true;
  }

  // Is this world's licence locked (a copy of a CC BY-SA world stays CC BY-SA, W2)? The world it came from decides when
  // Raku can read it; a copy of a private world, or one whose source can't be read: its own licence says.
  async function licenceLocked(w) {
    if (!w.basedOn) return false;
    const SA = LICENCES[2].value;
    if (basedOnPrivate(w.basedOn)) return w.license === SA;
    try {
      const m = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(w.basedOn.uri);
      const src = m ? await resolver.record(m[1], m[2], m[3]) : null;
      return !!(src && copyRule(src.value?.contentRights?.license).lock);
    } catch { return w.license === SA; }
  }
  // The licence choice (W3's four, each with its line), the current one ticked; or, locked, one line. → { el, value() }
  function licenceChoice(key, current, locked) {
    if (locked) return { el: h('p', { class: 'small' }, `Licence: ${licenceName(current)}. This is a copy of a CC BY-SA world, so it stays CC BY-SA.`), value: () => current };
    const name = `rk-wl-${key}-${Math.random().toString(36).slice(2, 7)}`;
    const el = h('fieldset', { class: 'rk-world-licences' }, h('legend', {}, 'Licence: what others may do with a copy'),
      ...LICENCES.map((l) => h('label', { class: 'rk-world-licence-row' },
        h('input', { type: 'radio', name, value: l.value, checked: current === l.value }),
        h('span', {}, h('b', {}, l.name), h('span', { class: 'rk-world-licence-line' }, l.line)))));
    return { el, value: () => el.querySelector(`input[name="${name}"]:checked`)?.value || null };
  }

  // "Private" (PW2, stage 2 part B): your private worlds, from your list space; each with its picture (from its own
  // space), the private badge, its size, licence and date (its record, read from its space), Open, Share (part C: the
  // Share box, with Copy link), Edit (D1: title and licence), Make public copy (D1, PW4) and Delete. A world based on
  // someone else's private world (a friend's copy) has no Make public copy: "only they can make it public". Nothing
  // shown when the list is empty and you've never saved one privately.
  async function drawPrivate(box) {
    if (!auth.coversPrivateWorlds(did)) {
      box.replaceChildren(h('h2', { class: 'world-section' }, 'Private'),
        h('p', { class: 'small world-note' }, 'Your sign-in is from before private worlds. Sign in again (the account menu) to see yours here.'));
      return;
    }
    let entries;
    try { entries = await listPrivateWorlds({ auth, did }); } catch (err) {
      if (!alive()) return;
      box.replaceChildren(h('h2', { class: 'world-section' }, 'Private'), h('p', { class: 'small world-note' }, `Your private worlds couldn’t be read: ${err?.message || 'try again later'}.`));
      return;
    }
    if (!alive() || !entries.length) return;
    const plist = h('ul', { class: 'world-list world-list-private' });
    box.replaceChildren(h('h2', { class: 'world-section' }, 'Private'),
      h('p', { class: 'small world-note' }, `Only you and the people you share each one with can open these. ${PRIVATE_WORLDS.notSecret}`), plist);
    for (const e of entries) {
      const pic = h('div', { class: 'world-pic' });
      const tools = h('div', { class: 'world-tools' });
      const extra = h('div', { class: 'world-extra' });
      const titleEl = h('span', {}, e.title);
      const facts = h('span', { class: 'world-facts' }, dateLine(e.updatedAt || e.createdAt));
      const from = h('span', { class: 'world-facts world-from', hidden: true });
      const li = h('li', { class: 'world-row', 'data-skey': e.skey }, pic, h('div', { class: 'world-main' },
        h('div', { class: 'world-words' }, h('b', { class: 'world-title' }, titleEl, ' ', h('span', { class: 'world-badge' }, 'Private')),
          facts, from), tools, extra));
      privatePosterUrl({ auth, did, entry: e }).then((u) => {
        if (!u) return;
        if (!alive()) { URL.revokeObjectURL(u); return; }
        urls.push(u); pic.replaceChildren(h('img', { src: u, alt: '' }));
      }).catch(() => {});
      // its record (D1): size and licence, where it came from, and whether it may be made public
      let got = null;
      let reading = null;
      // (once read, the record as it is now: an Edit since then updates `got`, and a public copy must carry that)
      const readIt = () => (got ? Promise.resolve(got) : reading ||= readOwnPrivateWorld({ auth, did, entry: e }).then((x) => { got = x; showFacts(); drawTools(); return x; },
        (err) => { reading = null; throw err; }));
      function showFacts() {
        if (!got) return;
        const w = got.world;
        facts.textContent = [sizeLine(w.size), licenceName(w.license), dateLine(w.updatedAt || w.createdAt || e.updatedAt || e.createdAt)].filter(Boolean).join(' · ');
        if (!w.basedOn) { from.hidden = true; return; }
        from.hidden = false;
        if (!basedOnPrivate(w.basedOn)) { from.textContent = 'A copy of another world'; return; }
        const src = readSpaceUri(w.basedOn.uri);
        const say1 = (who) => { from.textContent = `Based on a private world by ${who}: only they can make it public.`; };
        say1(src ? src.authority : 'someone else');
        if (src) resolver.checkedHandle(src.authority).then((hd) => { if (hd && alive()) say1(`@${hd}`); }).catch(() => {});
      }
      // The lab's test tile (part E1, PW13, E-9): with #lab-private-tiles=on, Add test tile, or Open test tile once the
      // world's space holds one (found by listing its tiles).
      const lab = !!(ctx.labTiles && ctx.labTiles.on);
      let placed = null;
      const drawTools = () => {
        extra.replaceChildren();
        const mayPublish = !got || !basedOnPrivate(got.world.basedOn);
        tools.replaceChildren(...[btn('Open', () => tabs.go(tab.id, e.uri), 'primary'),
          btn('Share', () => extra.replaceChildren(shareBox(e, drawTools))), btn('Edit', askEdit),
          ctx.ways ? btn('Gateways', askGateways) : null,
          mayPublish ? btn('Make public copy', askPublicCopy) : null, btn('Delete', askDelete),
          lab ? (placed ? btn('Open test tile', () => tabs.go(tab.id, placed.uri), 'lab-tile') : btn('Add test tile', askTestTile, 'lab-tile')) : null].filter(Boolean));
      };
      readIt().catch(() => {});
      if (lab) listSpaceTiles({ auth, did, target: e.target }).then((list) => { if (list.length && alive()) { placed = list[0]; drawTools(); } }).catch(() => {});
      // Add test tile (PW13): Two Tiles Talking's lower tile copied into this world's space (private-tiles.js
      // placeTestTile: its record pinned, every file checked and uploaded again from your account, nothing public).
      // A sign-in from before E1 (or one made from the account menu, which asks only for "Raku") can't upload a tile's
      // files: this button asks for the upload permission itself (E-10), as the world save sheet does, its small window
      // opened first from this click; then the tile is placed.
      function askTestTile() {
        if (auth.coversAnyUploads(did)) { placeIt(); return; }
        const popup = auth.openWindow();
        if (!popup) { extra.replaceChildren(h('p', { class: 'small' }, 'Raku needs a small sign-in window to allow saving tiles privately: allow pop-ups for Raku and try again.'), btn('OK', drawTools)); return; }
        const waiting = new AbortController();
        extra.replaceChildren(h('p', { class: 'small' }, 'Approve in the small window: it adds uploading files of any type, so Raku can copy the tile’s files into this world’s space. ',
          h('button', { type: 'button', class: 'linkish', onclick: () => waiting.abort() }, 'Cancel')));
        auth.signIn(handle && handle.includes('.') ? handle : did, WORLD_SCOPE, { signal: waiting.signal }).then((who) => {
          if (!alive()) return;
          if (who !== did || !auth.coversAnyUploads(did)) { extra.replaceChildren(h('p', { class: 'small' }, PRIVATE_TILE_WORDS.uploads), btn('OK', drawTools)); return; }
          placeIt();
        }, (err) => { if (alive()) extra.replaceChildren(h('p', { class: 'small' }, err?.message || 'Couldn’t sign in.'), btn('OK', drawTools)); });
      }
      // Add test tile (PW13): Two Tiles Talking's lower tile copied into this world's space (private-tiles.js
      // placeTestTile: its record pinned, every file checked and uploaded again from your account, nothing public).
      async function placeIt() {
        extra.replaceChildren(h('p', { class: 'small' }, 'Placing the test tile… (a copy of a small public tile, its files uploaded again from your account)'));
        const T = PRIVATE_TILES.testTile;
        const [, , tdid, , trkey] = T.uri.split('/');
        const readPublic = {
          record: () => resolver.tileRecord(tdid, trkey),
          async blob(cid, maxBytes) {
            const { pds: tpds } = await resolver.account(tdid);
            const got2 = await fetchLimited(`${tpds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(tdid)}&cid=${encodeURIComponent(cid)}`, { timeoutMs: LIMITS.fileMs, maxBytes });
            return got2.ok ? got2.bytes : null;
          },
        };
        try {
          const out = await placeTestTile({ auth, did, target: e.target, readPublic, newKey: newTid });
          if (!alive()) return;
          placed = out;
          console.info(`[raku] test tile ${out.found ? 'already in' : 'placed in'} ${e.uri}: ${out.uri}`);
          drawTools();
          extra.replaceChildren(h('div', { class: 'world-test-tile' },
            h('p', {}, h('b', {}, out.found ? 'The test tile is already here.' : 'Test tile placed.'), ` “${out.name}” is in this world’s space: you, and the people you share the world with, can open it.`),
            h('p', { class: 'small' }, h('code', {}, out.uri)),
            h('div', { class: 'world-tools' }, btn('Open', () => tabs.go(tab.id, out.uri), 'primary'),
              btn('Copy link', async () => { try { await navigator.clipboard.writeText(shareLink(out.uri)); say('Link copied. Only you and the people you share the world with can open it.'); } catch { say(`The tile’s address: ${out.uri}`); } }),
              btn('Done', drawTools))));
        } catch (err) {
          if (!alive()) return;
          const words = err?.code === 'uploads' ? PRIVATE_TILE_WORDS.uploads : `Couldn’t place the test tile: ${err?.message || 'try again'}.`;
          extra.replaceChildren(h('p', { class: 'small' }, words), btn('OK', drawTools));
        }
      }
      // Gateways (part D2): as a public world's (gateway-pages.js), with its signposts in its own space; "Leads to…"
      // offers your private worlds above your public ones (D2-3). Rename writes the world back into its space.
      async function askGateways() {
        extra.replaceChildren(h('p', { class: 'small' }, 'Reading the world…'));
        try { await readIt(); } catch (err) { extra.replaceChildren(h('p', { class: 'small' }, `Couldn’t read it: ${err?.message || 'try again'}.`), btn('OK', drawTools)); return; }
        if (!alive()) return;
        extra.replaceChildren(drawGateways({ did, handle, rkey: e.target.rkey, pds, auth, resolver, ways: ctx.ways, say,
          privateWorld: { uri: e.uri }, value: () => got.value,
          ownWorlds: () => [...entries.map((x) => ({ uri: x.uri, rkey: x.target.rkey, title: x.title, private: true })), ...ownWorlds()],
          saveWorld: async (next, words) => {
            try {
              const out = await savePrivateWorldValue({ auth, did, entry: e, value: next });
              got = { ...got, value: out.record, cid: out.cid };
              say(words);
            } catch (err) {
              say(err?.code === 'scope' || err?.status === 403 ? 'Approve “Raku” again (the account menu: sign in again) to change your private worlds.' : `Couldn't save the change: ${err?.message || 'try again'}.`);
              throw err;
            }
          } }));
      }
      // Edit (D1): the title and the licence together, written back into the world's own space; its list entry kept in
      // step. A new licence is for copies made from now on.
      async function askEdit() {
        extra.replaceChildren(h('p', { class: 'small' }, 'Reading the world…'));
        let x;
        try { x = await readIt(); } catch (err) { extra.replaceChildren(h('p', { class: 'small' }, `Couldn’t read it: ${err?.message || 'try again'}.`), btn('OK', drawTools)); return; }
        if (!alive()) return;
        const w = x.world;
        const input = h('input', { type: 'text', class: 'rk-world-title', 'aria-label': 'Title', maxlength: '300', value: w.title });
        const lic = licenceChoice(e.skey, w.license, await licenceLocked(w));
        const status = h('p', { class: 'small rk-status', role: 'status', 'aria-live': 'polite' });
        const save = btn('Save', async () => {
          const t = cleanTitle(input.value);
          const v = lic.value();
          if (!t) { status.textContent = 'Give the world a title.'; input.focus(); return; }
          if (!v) { status.textContent = 'Choose a licence.'; return; }
          save.disabled = true; status.textContent = 'Saving…';
          try {
            const out = await editPrivateWorld({ auth, did, entry: e, value: got.value, title: t, license: v });
            got = { value: out.record, cid: out.cid, world: { ...got.world, title: out.record.title, license: v, updatedAt: out.record.updatedAt } };
            e.title = out.record.title; e.updatedAt = out.record.updatedAt;
            titleEl.textContent = e.title;
            showFacts(); drawTools();
            say(out.listed ? `Saved “${e.title}” (${licenceName(v)}).` : `Saved “${e.title}”, but your list of private worlds wasn’t updated: edit it again to fix that.`);
          } catch (err) {
            save.disabled = false;
            status.textContent = err?.code === 'scope' || err?.status === 403 ? 'Approve “Raku” again (the account menu: sign in again) to change your private worlds.' : `Couldn't save the change: ${err?.message || 'try again'}.`;
          }
        }, 'primary');
        extra.replaceChildren(h('div', { class: 'world-edit-box' },
          h('label', { class: 'rk-world-title-label' }, 'Title', input), lic.el,
          h('p', { class: 'small' }, 'A new licence is for copies made from now on; copies already saved keep the licence they were made under.'),
          status, h('div', { class: 'world-edit' }, save, btn('Cancel', drawTools))));
        input.focus();
      }
      // Make public copy (PW4, D1): a new public world at a new address; this one stays private. Said plainly first: the
      // copy's file and picture become public. The licence starts as this world's (changeable); the copy doesn't name
      // this world. Afterwards: Open it, Post it, Done; the copy is at the top of Public.
      async function askPublicCopy() {
        extra.replaceChildren(h('p', { class: 'small' }, 'Reading the world…'));
        let x;
        try { x = await readIt(); } catch (err) { extra.replaceChildren(h('p', { class: 'small' }, `Couldn’t read it: ${err?.message || 'try again'}.`), btn('OK', drawTools)); return; }
        if (!alive()) return;
        if (basedOnPrivate(x.world.basedOn)) { drawTools(); return; }
        const lic = licenceChoice(`pc-${e.skey}`, x.world.license, await licenceLocked(x.world));
        const status = h('p', { class: 'small rk-status', role: 'status', 'aria-live': 'polite' });
        const allowed = auth.coversWorlds(did) && auth.coversUploads(did);
        const make = btn('Make public copy', async () => {
          const v = lic.value();
          if (!v) { status.textContent = 'Choose a licence.'; return; }
          make.disabled = true; status.textContent = 'Making the public copy…';
          try {
            const out = await makePublicCopy({ auth, did, entry: e, license: v, newKey: () => newTid(), read: x });
            if (!alive()) return;
            addPublic(out);
            const post = ctx.postBox ? btn('Post it', () => { drawTools(); ctx.postBox.openForWorld({ did, rkey: out.rkey }); }) : null;
            extra.replaceChildren(h('div', { class: 'world-edit-box' },
              h('p', {}, h('b', {}, 'Public copy made. '), `“${out.record.title}” is now also a public world (${licenceName(v)}), at the top of Public below. Your private world stays private.`),
              // (D2-4: copies carry no gateway links, as before)
              Array.isArray(out.record.gateways) && out.record.gateways.length ? h('p', { class: 'small' }, GATES_UNLINKED) : null,
              h('div', { class: 'world-edit' }, btn('Open it', () => tabs.go(tab.id, out.uri), 'primary'), post, btn('Done', drawTools))));
            say('Public copy made.');
          } catch (err) {
            make.disabled = false;
            status.textContent = err?.code === 'scope' || err?.code === 'upload-scope' ? 'Approve “Raku” again (the account menu: sign in again) to save worlds.' : `Couldn't make the copy: ${err?.message || 'try again'}.`;
          }
        }, 'primary');
        if (!allowed) make.disabled = true;
        extra.replaceChildren(h('div', { class: 'world-edit-box' },
          h('p', {}, h('b', {}, `Make a public copy of “${x.world.title}”?`)),
          h('p', { class: 'small' }, 'Anyone will be able to open the copy, and its file and picture become public. Your private world stays private, and the copy doesn’t link back to it.'),
          lic.el,
          allowed ? null : h('p', { class: 'small' }, 'Making a public copy needs Raku’s permission to save worlds. Sign in again (the account menu) to allow it.'),
          status, h('div', { class: 'world-edit' }, make, btn('Cancel', drawTools))));
      }
      function askDelete() {
        extra.replaceChildren(h('p', {}, `Delete “${e.title}” from your account? This can’t be undone.`),
          h('div', { class: 'world-edit' }, btn('Delete', async () => {
            try {
              await deletePrivateWorld({ auth, did, entry: e });
              li.remove(); say(`Deleted “${e.title}”.`);
              if (!plist.children.length) box.replaceChildren();
            } catch (err) { say(`Couldn't delete it: ${err?.message || 'try again'}.`); }
          }, 'danger'), btn('Cancel', drawTools)));
      }
      drawTools();
      plist.append(li);
    }
  }

  // The Share box (part C, PW3, PW9): add people by handle (with suggestions), who has access (each removable: "within
  // the hour"), and Copy link (a Raku link to the world's at:space/… address; it grants nothing). People added open and
  // play it, read-only (PW1). Through the world's memberspace (com.atproto.memberspace.putMembers, removeMembers,
  // listMembers), the builder's own sign-in (manage=update).
  function shareBox(e, close) {
    const space = e.target.space;
    const status = h('p', { class: 'small rk-status', role: 'status', 'aria-live': 'polite' });
    const people = h('ul', { class: 'world-members' });
    const input = h('input', { type: 'text', class: 'rk-share-handle', placeholder: 'their.handle', 'aria-label': 'Add someone by handle',
      autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
    const holder = h('div', { class: 'rk-share-row' }, input);
    const addBtn = btn('Add', () => add(), 'primary');
    holder.append(addBtn);
    attachTypeahead(input, holder, { id: `rk-share-ta-${e.skey}`, onChoose: (hd) => { input.value = hd; add(); } });
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && input.getAttribute('aria-activedescendant') == null) { ev.preventDefault(); add(); } });
    const copy = btn('Copy link', async () => {
      try { await navigator.clipboard.writeText(shareLink(e.uri)); say('Link copied. Only people you added can open it.'); } catch { say(`The world's link: ${shareLink(e.uri)}`); }
    });
    const box = h('div', { class: 'world-share' },
      h('h3', {}, 'Share “', e.title, '”'),
      h('p', { class: 'small' }, 'People you add can open it and play, with their own Raku sign-in. They can’t save over it.'),
      holder, status,
      h('h4', {}, 'Who can open it'), people,
      h('p', { class: 'small' }, 'Copy link and send it however you like. The link opens it only for people you added; anyone else sees “This world is private”.'),
      h('div', { class: 'world-edit' }, copy, btn('Done', close)));
    let members = [];
    const handles = new Map();
    const canShare = !!auth.coversSharing && auth.coversSharing(did);
    function drawPeople() {
      people.replaceChildren(...(members.length ? members.map((m) => {
        const li = h('li', { class: 'world-member' }, h('span', {}, handles.get(m) ? `@${handles.get(m)}` : m));
        li.append(btn('Remove', () => remove(m, li)));
        return li;
      }) : [h('li', { class: 'small world-member-none' }, 'Only you, so far.')]));
    }
    async function load() {
      if (!canShare) {
        status.textContent = 'Your sign-in is from before sharing. Sign in again (the account menu) to share your private worlds.';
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
        if (who === did) { status.textContent = 'That’s you: you can always open your own worlds.'; return; }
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

  // "Shared with me" (part C, PW9, PW12): worlds others shared with you, added the first time you opened their link;
  // each with its picture and title as its builder last saved it (read with a space credential, @atproto/lex-space
  // loaded only when there are some), who shared it, Open, and Remove from my list (your entry only).
  async function drawShared(box) {
    if (!auth.coversSharedList || !auth.coversSharedList(did)) return;
    let entries;
    try { entries = await listSharedWorlds({ auth, did }); } catch (err) {
      if (!alive()) return;
      box.replaceChildren(h('h2', { class: 'world-section' }, 'Shared with me'), h('p', { class: 'small world-note' }, `Couldn’t read these: ${err?.message || 'try again later'}.`));
      return;
    }
    if (!alive() || !entries.length) return;
    const slist = h('ul', { class: 'world-list world-list-shared' });
    box.replaceChildren(h('h2', { class: 'world-section' }, 'Shared with me'),
      h('p', { class: 'small world-note' }, 'Private worlds others shared with you, once you’ve opened their link. You can open and play them; they stay theirs.'), slist);
    for (const e of entries) {
      const pic = h('div', { class: 'world-pic' });
      const tools = h('div', { class: 'world-tools' });
      const extra = h('div', { class: 'world-extra' });
      const titleEl = h('b', { class: 'world-title' }, e.title || 'A private world');
      const by = h('span', { class: 'world-facts' }, 'Shared by …');
      const li = h('li', { class: 'world-row', 'data-shared': e.rkey }, pic, h('div', { class: 'world-main' },
        h('div', { class: 'world-words' }, h('span', {}, titleEl, ' ', h('span', { class: 'world-badge' }, 'Private')), by,
          h('span', { class: 'world-facts' }, e.lastOpenedAt ? `Last opened ${dateLine(e.lastOpenedAt)}` : '')), tools, extra));
      resolver.checkedHandle(e.sharedBy).then((hd) => { if (alive()) by.textContent = `Shared by ${hd ? `@${hd}` : e.sharedBy}`; }).catch(() => { by.textContent = `Shared by ${e.sharedBy}`; });
      friendCalls({ auth, did, target: e.target }).then((friend) => peekSharedWorld({ friend, entry: e })).then((got) => {
        if (!alive()) { if (got?.poster) URL.revokeObjectURL(got.poster); return; }
        if (!got) { pic.replaceChildren(h('span', { class: 'world-pic-note' }, 'No longer opens')); return; }
        if (got.title) titleEl.textContent = got.title;
        if (got.poster) { urls.push(got.poster); pic.replaceChildren(h('img', { src: got.poster, alt: '' })); }
      }).catch(() => {});
      const drawTools = () => { extra.replaceChildren(); tools.replaceChildren(btn('Open', () => tabs.go(tab.id, e.uri), 'primary'), btn('Remove from my list', askForget)); };
      function askForget() {
        extra.replaceChildren(h('p', {}, `Take “${titleEl.textContent}” off your list? It stays its builder’s; opening their link again adds it back.`),
          h('div', { class: 'world-edit' }, btn('Remove', async () => {
            try {
              await forgetSharedWorld({ auth, did, rkey: e.rkey });
              li.remove(); say(`Removed “${titleEl.textContent}” from your list.`);
              if (!slist.children.length) box.replaceChildren();
            } catch (err) { say(`Couldn't remove it: ${err?.message || 'try again'}.`); }
          }, 'danger'), btn('Cancel', drawTools)));
      }
      drawTools();
      slist.append(li);
    }
  }

  await page();
}
