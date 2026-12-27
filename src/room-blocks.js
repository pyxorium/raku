// Thunderbird Blocks in a Raku room (building together, stage 3: claude/blocks-multiplayer-plan.md, BT3 to BT10, BT22,
// BT26, BT27). A Blocks tile opened for everyone in a room runs as one copy on each person's page; the room page hands
// its `blocks` messages to Raku (rooms-lab's tileTalk), and Raku answers them as it does in a tab, for this person only:
//   - hello → the welcome: worlds kept, the person's room name shortened (BT6: a signed-in handle's first part, white;
//     a typed name, grey), the Builder they picked last in this browser (BT12, BT22), the pack chosen last; no world, so
//     every copy starts in Soria Moria (BT27). The tile waits only 0.6 s for it, so it goes at once.
//   - builder-picked, pack-chosen → remembered in this browser.
//   - "Open a world…" under the tile's card (BT27): one of your worlds, or a pasted world link, opened in your own copy
//     only (world-load, with own when it's yours); greyed while your copy is in a session (BT25: a session ignores it).
//   - world-saved → Raku's own save sheet over the room, as in a tab: the world's owner updates it in place, anyone else
//     saves a credited copy where its licence allows (round 7's rules); the tile says whose world it is (its `uri`: in a
//     session, the session's). Then world-recorded tells the tile, which tells the others when it was a save in place of
//     the session's own world (BT26), and every copy's session-saved puts "Sam saved Storybook Cove · Open in a tab"
//     under the card.
//   - save-quietly (Save and join) → save-world, then the record written in place without a sheet (saveQuietly), then
//     saved-quietly { ok }.
//   - gateway-entered with session: true (the session's owner, BT10) → the gateway named and its signpost read from the
//     world author's account; Raku's own Save and go question first when the world changed (G7); a world → session-trip;
//     a tile or a place → "This gateway leads to another tile: it opens in a Raku tab." and a new tab; nowhere, blocked,
//     several doors → a note. Walking into a gateway alone in a room: worlds travel in tabs (a note).
//   - world-fetch → the world read by its address (hidden accounts refused), world-fetched with a note when it's all rights
//     reserved and its owner isn't in the room ("You can build here, but only Robin can save this world.").
// Private worlds (private worlds stage 3, claude/blocks-private-worlds-stage3-scope.md, S3-1 to S3-9), only for a tile
// whose hello says it keeps the gate (together: 2):
//   - "Open a world…" lists Private, Shared with me and Public (S3-4); a pasted at:space/… link opens if a sign-in here can.
//   - may-join { uri } → yes when one of this browser's sign-ins can open the world (its builder, or someone added: the
//     same check as opening its link), with the builder's name for the tile's words (S3-1, S3-3).
//   - session-info: this copy's session (its address, starter, lead, who's building). The owner starting a session on
//     their private world gets the one-tap add over the room (S3-2: the room's signed-in people, read-only; typed names
//     can't be added; the plain line that the room carries the building to everyone in it); a friend starting one on
//     someone else's gets "Only @… can add people". While it runs, the builder's line under the card has "Add people…"
//     (the same box, with who's added and Remove).
//   - someone taken off the world (that box, or My worlds' Share box in another tab) while building: session-remove
//     to this copy, whose owner takes them out of the session (S3-8).
//   - saving (S3-5, S3-6): the builder saves in place by every route (Save and join, Save and go: allowPrivate); a
//     friend's Save is part D1's private copy; in a session, a world never saved saves for Everyone only.
//   - a gateway trip into a private world (S3-7): the signpost read from the world's own space; a leader who is the
//     destination's builder is told first who can't follow, with Add them and go / Go without them / Stay; a copy whose
//     sign-ins can't open the destination gets world-fetch-failed with reason 'private'.
// Nothing here crosses between computers: each person's own Raku answers their own copy.
import {
  BLOCKS_DOWN, welcomeMessage, readPackChosen, readBuilderPicked, readSessionSaved, readSessionState, readWorldUri, roomPlayer,
  ownerName, worldRecordedMessage, savedQuietlyMessage, sessionTripMessage, worldFetchedMessage, worldFetchFailedMessage, ROOM_NOTES,
  readPrivateWorldAddress, helloKeepsGate, readMayJoin, mayJoinMessage, readSessionInfo, sessionRemoveMessage,
} from './blocks.js';
import { readGatewayEntered, nameGateways, gatewayAt, gateSignpostKey, noteMessage, stepOutMessage, worldLoadMessage, NOTES, readCw, findGateways } from './portals.js';
import { readWorldSaved, copiesAllowed } from './worlds.js';

const SAVE_MS = 20000;

/** The words of private worlds in a room (S3-1 to S3-8). */
export const ROOM_PRIVATE_WORDS = Object.freeze({
  startTitle: (title) => `Let the room build in “${title}”?`,
  addTitle: (title) => `Add people to “${title}”`,
  people: 'People you add can open this world and build in it with you, read-only: only you save into it. They stay added after the session; remove them in My worlds › Share.',
  room: 'Everyone in this room receives the session’s building as it happens, even people you haven’t added: only the people you add can join and see the world’s name.',
  typed: 'not signed in: can’t be added',
  added: 'already added',
  older: 'Your sign-in is from before sharing. Sign in again (the account menu) to add people.',
  notOwner: (handle) => `Only @${handle} can add people to this world. People they haven’t added can’t join.`,
  cantFollow: (names, title) => `${listNames(names)} ${names.length === 1 ? 'isn’t' : 'aren’t'} added to “${title}”, so they can’t follow.`,
  removedHere: (who) => `Removed ${who}. They’re out of this session now, and can’t open the world once their current access runs out, within the hour.`,
});
function listNames(names) {
  if (names.length <= 1) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
// the room's people as handles: "@sam.bsky.social" (signed in) → "sam.bsky.social"
const handleOfPerson = (p) => String((p && p.name) || '').replace(/^@/, '').replace(/ ✓$/, '').trim();
const GAME_WAIT_MS = 400;           // (a tile's game looked up inside the 0.6 s it waits for its welcome)
// a private world's space, from its address (at:space/{authority}/{type}/{skey}/…)
const spaceOf = (uri) => String(uri).split('/').slice(0, 4).join('/');

/**
 * deps: { auth, packs, builders, gameOf(uri) → a block tile's game (blocks.js blocksGame) or a promise of it,
 *   h, openDialog, makeSaver({ host, tileRef, onSaved, privateOn, roomSession }) → saver,
 *   openGate() → gate, loadWorld(did, rkey) → { info, title }, loadPrivate(uri) → info (private; throws Error('private')
 *   when no sign-in here can open it), isHidden(did) → Promise<bool>, lookUp(did, key) → signpost view,
 *   privateLookUp(info, key) → signpost view (a private world's own space), arrivalIn(info, entrance) → { arrive, closed },
 *   openTab(uri) → tab | null, myWorlds({ withPrivate }) → Promise<{ private, shared, public: [{ uri, title }] }>,
 *   readLink(text, { withPrivate }) → Promise<{ uri } | null>, wayUri(did, key), didFor(handle), handleOf(did),
 *   listMembers(did, space) → [did], addMembers(did, space, dids), removeMember(did, space, did),
 *   onMemberRemoved(fn) → stop }
 */
export function createRoomBlocks(deps) {
  const { auth, packs, builders, h } = deps;
  const tiles = new Map();          // uri → state for this page's copy of that tile

  function stateOf(tile, ctx) {
    let st = tiles.get(tile.uri);
    if (!st || st.tile.cid !== tile.cid) {
      if (st) dispose(st);
      st = { tile, ctx, worldOpen: null, inSession: false, saved: null, busy: false, saveWait: null, dialog: null,
        saver: null, gate: deps.openGate(), infos: new Map(), keepsGate: false, session: null, addAsked: null, tripTo: null, addBox: null };
      tiles.set(tile.uri, st);
    }
    st.tile = tile; st.ctx = ctx;
    return st;
  }
  function dispose(st) {
    try { st.saver?.dispose(); } catch { /* fine */ }
    st.dialog?.close();
    st.addBox?.close();
    if (st.saveWait) st.saveWait(null);
  }
  const send = (st, msg) => st.tile.send(msg.action || BLOCKS_DOWN, msg.payload);
  const note = (st, text) => send(st, noteMessage(text));
  const me = (st) => (st.ctx.people() || []).find((p) => p.me) || null;
  const builderHere = (did) => auth.list().find((a) => a.did === did) || null;

  function saverOf(st) {
    if (!st.saver) {
      st.saver = deps.makeSaver({
        host: st.ctx.host,
        tileRef: () => ({ uri: st.tile.uri, cid: st.tile.cid }),
        onSaved: (info) => recorded(st, info),
        // S3-6: alone in the room, "Who can see it" as in a tab (for a tile that keeps the gate); in a session, a world
        // never saved saves for Everyone only, and the session's private world stays private (no choice)
        privateOn: () => st.keepsGate && !st.inSession,
        roomSession: () => st.inSession,
      });
    }
    return st.saver;
  }
  // A world's record and file, read once per visit to this tile (a gateway trip and its fetches ask for the same one).
  // A private world (only for a tile that keeps the gate) with whichever sign-in here can open it.
  function info(st, uri) {
    const pub = readWorldUri(uri);
    const priv = !pub && st.keepsGate ? readPrivateWorldAddress(uri) : null;
    if (!pub && !priv) return Promise.reject(new Error('not a world'));
    if (!st.infos.has(uri)) {
      const p = (async () => {
        if (await deps.isHidden((pub || priv).did)) throw new Error('hidden');
        if (priv) return deps.loadPrivate(uri);
        return (await deps.loadWorld(pub.did, pub.rkey)).info;
      })();
      p.catch(() => st.infos.delete(uri));
      st.infos.set(uri, p);
    }
    return st.infos.get(uri);
  }

  // ---- the line under the tile's card: "Open a world…", "Add people…" and "Sam saved Storybook Cove · Open in a tab" ----
  function drawLine(st) {
    const open = h('button', { type: 'button', class: 'rk-room-world-open', disabled: st.inSession,
      title: st.inSession ? 'While you build together, the session keeps its world.' : 'Open one of your worlds, or any world by its link, in your own copy',
      onclick: () => openWorldDialog(st) }, 'Open a world…');
    const parts = [open];
    // S3-2: while a session on your own private world runs, add people (or take them off) from here
    const pw = st.inSession && st.session && st.session.uri ? readPrivateWorldAddress(st.session.uri) : null;
    if (pw && builderHere(pw.did)) {
      parts.push(h('button', { type: 'button', class: 'rk-room-world-add', onclick: () => addPeople(st, st.session.uri, { start: false }) }, 'Add people…'));
    }
    if (st.saved) {
      const s = st.saved;
      parts.push(h('span', { class: 'rk-room-world-saved', role: 'status' }, `${s.who} saved ${s.title} · `,
        h('button', { type: 'button', class: 'linklike rk-room-world-tab', onclick: () => deps.openTab(s.uri) }, 'Open in a tab')));
    }
    st.tile.setExtra(parts);
  }

  function openWorldDialog(st) {
    if (st.inSession || st.dialog) return;
    const withPrivate = st.keepsGate;
    const d = st.dialog = deps.openDialog(st.ctx.host, { label: 'Open a world in your copy', cls: 'rk-world-dialog rk-room-world-dialog', onClose: () => { st.dialog = null; } });
    const status = h('p', { class: 'small', role: 'status' });
    const list = h('div', { class: 'rk-room-world-list' });
    const paste = h('input', { type: 'text', class: 'rk-room-world-paste', 'aria-label': 'Or paste a link to any world', placeholder: 'Or paste a link to any world' });
    const go = async (uri) => {
      status.textContent = 'Opening…';
      try {
        const w = await info(st, uri);
        if (d.closed) return;
        if (st.inSession) { status.textContent = 'While you build together, the session keeps its world.'; return; }
        const own = auth.list().some((a) => a.did === w.did);
        st.worldOpen = w;
        send(st, worldLoadMessage({ name: w.name, bytes: w.bytes.slice(0), pack: w.pack, uri: w.uri, own }));
        d.close();
      } catch (err) {
        if (!d.closed) status.textContent = err && err.message === 'hidden' ? "This world isn't shown in Raku."
          : err && err.message === 'private' ? 'This world is private: none of your sign-ins here can open it.' : "That world couldn't be opened just now.";
      }
    };
    const fromPaste = async () => {
      const t = await deps.readLink(paste.value, { withPrivate }).catch(() => null);
      if (!t) { status.textContent = 'That isn’t a link to a world.'; return; }
      go(t.uri);
    };
    paste.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fromPaste(); } });
    d.body.replaceChildren(
      h('h2', {}, 'Open a world'),
      h('p', { class: 'rk-lede' }, 'It opens in your own copy only. Build together, and the others can join you there.'),
      list,
      h('div', { class: 'world-edit' }, paste, h('button', { type: 'button', onclick: fromPaste }, 'Open')),
      status,
      h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => d.close() }, 'Cancel')));
    if (!auth.current()) { list.replaceChildren(h('p', { class: 'small' }, 'Sign in to Raku to see your own worlds here.')); return; }
    list.replaceChildren(h('p', { class: 'small' }, 'Finding your worlds…'));
    deps.myWorlds({ withPrivate }).then((ws) => {
      if (d.closed) return;
      const pick = (w, badge) => h('button', { type: 'button', class: 'rk-room-world-pick', onclick: () => go(w.uri) }, w.title,
        badge ? h('span', { class: 'world-badge' }, badge) : null);
      // S3-4: Private, Shared with me and Public, as in My worlds
      const groups = [];
      if (ws.private && ws.private.length) groups.push(h('h3', { class: 'rk-room-world-group' }, 'Private'), ...ws.private.map((w) => pick(w, 'Private')));
      if (ws.shared && ws.shared.length) groups.push(h('h3', { class: 'rk-room-world-group' }, 'Shared with me'), ...ws.shared.map((w) => pick(w, 'Private')));
      if (ws.public && ws.public.length) {
        if (groups.length) groups.push(h('h3', { class: 'rk-room-world-group' }, 'Public'));
        groups.push(...ws.public.map((w) => pick(w, null)));
      }
      list.replaceChildren(...(groups.length ? groups : [h('p', { class: 'small' }, 'You haven’t saved any worlds yet.')]));
    }).catch(() => { if (!d.closed) list.replaceChildren(h('p', { class: 'small' }, 'Your worlds couldn’t be listed just now.')); });
  }

  // ---- private worlds: may this person join (S3-1)? ----
  async function mayJoin(st, uri) {
    const pw = readPrivateWorldAddress(uri);
    let ok = false, by = null;
    try {
      const w = await info(st, uri);
      ok = true;
      by = ownerName(w.handle);
    } catch {
      const hd = pw ? await deps.handleOf(pw.did).catch(() => null) : null;
      by = hd ? ownerName(hd) : null;
    }
    send(st, mayJoinMessage({ uri, ok, by }));
  }

  // ---- the session this copy is in (session-info) ----
  function sessionInfo(st, s) {
    st.session = s.in ? s : null;
    const pw = s.in && s.starter && s.uri ? readPrivateWorldAddress(s.uri) : null;
    // S3-2: the owner (or a friend) starting a session on a private world: once per world, not after a trip into it
    if (pw && st.addAsked !== s.uri && st.tripTo !== s.uri) {
      st.addAsked = s.uri;
      if (builderHere(pw.did)) addPeople(st, s.uri, { start: true });
      else notOwnerBox(st, pw);
    }
    if (!s.in) { st.tripTo = null; st.addAsked = null; }   // (each new session on it asks again)
    drawLine(st);
  }
  async function notOwnerBox(st, pw) {
    const handle = (await deps.handleOf(pw.did).catch(() => null)) || pw.did;
    const d = deps.openDialog(st.ctx.host, { label: 'Building together in a private world', cls: 'rk-world-dialog rk-room-add-dialog' });
    d.body.replaceChildren(
      h('h2', {}, 'Building together in a private world'),
      h('p', { class: 'rk-lede' }, ROOM_PRIVATE_WORDS.notOwner(handle)),
      h('p', { class: 'small' }, ROOM_PRIVATE_WORDS.room),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => d.close() }, 'OK')));
    d.body.querySelector('button.primary')?.focus();
  }

  // S3-2 and S3-8: the room's signed-in people added to your private world, read-only, in one tap; who's added, with Remove.
  async function addPeople(st, uri, { start }) {
    const pw = readPrivateWorldAddress(uri);
    const owner = pw && builderHere(pw.did);
    if (!owner) return;
    st.addBox?.close();
    const space = spaceOf(uri);
    const title = (await info(st, uri).catch(() => null))?.title || 'this world';
    const d = st.addBox = deps.openDialog(st.ctx.host, { label: 'Add people to this world', cls: 'rk-world-dialog rk-room-add-dialog', onClose: () => { if (st.addBox === d) st.addBox = null; } });
    const status = h('p', { class: 'small rk-status', role: 'status', 'aria-live': 'polite' });
    const rows = h('ul', { class: 'world-members rk-room-add-list' });
    const canShare = !auth.coversSharing || auth.coversSharing(owner.did);
    const addBtn = h('button', { type: 'button', class: 'primary', onclick: () => add() }, start ? 'Add and build together' : 'Add');
    const doneBtn = h('button', { type: 'button', onclick: () => d.close() }, start ? 'Not now' : 'Done');
    d.body.replaceChildren(
      h('h2', {}, start ? ROOM_PRIVATE_WORDS.startTitle(title) : ROOM_PRIVATE_WORDS.addTitle(title)),
      h('p', { class: 'rk-lede' }, ROOM_PRIVATE_WORDS.people),
      rows,
      h('p', { class: 'small' }, ROOM_PRIVATE_WORDS.room),
      canShare ? null : h('p', { class: 'rk-ask' }, ROOM_PRIVATE_WORDS.older),
      status,
      h('div', { class: 'actions' }, addBtn, doneBtn));
    addBtn.disabled = true;
    rows.replaceChildren(h('li', { class: 'small' }, 'Reading who can open it…'));
    let members = [];
    const ticks = new Map();      // did → checkbox
    const handles = new Map();    // did → handle
    let typedHere = 0;
    async function draw() {
      try { members = canShare ? await deps.listMembers(owner.did, space) : []; } catch (err) { status.textContent = `Couldn't read who can open it: ${err?.message || 'try again'}.`; }
      if (d.closed) return;
      const out = [];
      ticks.clear(); typedHere = 0;
      const people = (st.ctx.people() || []).filter((p) => !p.me);
      const inRoom = new Set();
      for (const p of people) {
        if (!p.verified) { typedHere++; out.push(h('li', { class: 'world-member rk-room-add-typed' }, h('span', {}, `${p.name} · ${ROOM_PRIVATE_WORDS.typed}`))); continue; }
        const handle = handleOfPerson(p);
        const did = await deps.didFor(handle).catch(() => null);
        if (d.closed) return;
        if (!did || did === owner.did) continue;
        inRoom.add(did); handles.set(did, handle);
        if (members.includes(did)) continue;          // (listed with the added people below)
        const box = h('input', { type: 'checkbox', checked: true, disabled: !canShare, onchange: () => { addBtn.disabled = ![...ticks.values()].some((b) => b.checked); } });
        ticks.set(did, box);
        out.push(h('li', { class: 'world-member' }, h('label', {}, box, ' ', `@${handle}`)));
      }
      for (const m of members) {
        if (!handles.has(m)) handles.set(m, (await deps.handleOf(m).catch(() => null)) || m);
        if (d.closed) return;
        const name = handles.get(m).startsWith('did:') ? handles.get(m) : `@${handles.get(m)}`;
        const li = h('li', { class: 'world-member' }, h('span', {}, `${name} · ${ROOM_PRIVATE_WORDS.added}${inRoom.has(m) ? '' : ' (not in the room)'}`));
        li.append(h('button', { type: 'button', onclick: () => remove(m, name, li) }, 'Remove'));
        out.push(li);
      }
      // (starting with everyone here already added and nobody typed: nothing to ask)
      if (start && !ticks.size && !typedHere) { d.close(); return; }
      rows.replaceChildren(...(out.length ? out : [h('li', { class: 'small world-member-none' }, 'Nobody else in the room is signed in.')]));
      addBtn.disabled = !canShare || ![...ticks.values()].some((b) => b.checked);
    }
    async function add() {
      const dids = [...ticks.entries()].filter(([, b]) => b.checked).map(([did]) => did);
      if (!dids.length) { if (start) d.close(); return; }
      addBtn.disabled = true;
      status.textContent = 'Adding…';
      try {
        await deps.addMembers(owner.did, space, dids);
        if (d.closed) return;
        status.textContent = `Added ${listNames(dids.map((x) => `@${handles.get(x) || x}`))}.`;
        if (start) { d.close(); return; }
        await draw();
      } catch (err) {
        if (!d.closed) { status.textContent = `Couldn't add them: ${err?.message || 'try again'}.`; addBtn.disabled = false; }
      }
    }
    async function remove(member, name, li) {
      li.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try {
        await deps.removeMember(owner.did, space, member);     // (the session hears through onMemberRemoved, S3-8)
        if (d.closed) return;
        const building = await isBuilding(st, member);
        status.textContent = building ? ROOM_PRIVATE_WORDS.removedHere(name) : `Removed ${name}. They can’t open it once their current access runs out, within the hour.`;
        await draw();
      } catch (err) {
        li.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        if (!d.closed) status.textContent = `Couldn't remove ${name}: ${err?.message || 'try again'}.`;
      }
    }
    draw();
  }
  // a member's name as the game shows it (BT6), from their DID
  async function gameNameOf(did) {
    const handle = await deps.handleOf(did).catch(() => null);
    return handle ? roomPlayer({ name: `@${handle}`, verified: true }).username : null;
  }
  async function isBuilding(st, did) {
    const name = await gameNameOf(did);
    return !!(name && st.session && st.session.members.some((m) => m.signed && !m.you && m.name === name));
  }
  // S3-8: someone taken off a private world (any Share box) while building in this copy's session on it
  const stopListening = deps.onMemberRemoved ? deps.onMemberRemoved(async ({ did, space, member }) => {
    for (const st of tiles.values()) {
      const s = st.session;
      const pw = s && s.uri ? readPrivateWorldAddress(s.uri) : null;
      if (!pw || pw.did !== did || spaceOf(s.uri) !== space) continue;
      const name = await gameNameOf(member);
      if (name && st.session && st.session.members.some((m) => m.signed && !m.you && m.name === name)) send(st, sessionRemoveMessage(name));
    }
  }) : null;

  // ---- saving (BT5, BT26) ----
  async function worldSaved(st, msg) {
    if (st.saveWait) { st.saveWait(msg); return; }                     // Save and go / Save and join: no sheet
    const found = readWorldSaved(msg);
    if (found.error) { console.warn(`[raku] a saved world was let go (${found.error})`); return; }
    const saver = saverOf(st);
    if (!saver.open && !st.gate.take()) return;
    // whose world it is: the tile says (in a session, the session's world), so the sheet saves in place or a copy
    let origin = null;
    if (found.world && typeof msg.uri === 'string') origin = await info(st, msg.uri).catch(() => null);
    saver.opened(origin ? { ...origin, name: found.world.name } : null);
    st.savingFrom = origin ? origin.uri : null;
    saver.request(found);
  }
  function recorded(st, rec) {
    const inPlace = !!st.savingFrom && rec.uri === st.savingFrom;
    if (!st.inSession) st.worldOpen = { ...(st.worldOpen || {}), ...rec };
    send(st, worldRecordedMessage({ uri: rec.uri, title: rec.title, inPlace }));
  }
  // The game saves the world it has open (save-world), and Raku writes it back to its record with no sheet. → true when
  // saved. When it can't be done that way, the ordinary sheet opens instead. (S3-5: the builder's private world goes back
  // into its own space: only the builder's own account reaches here.)
  async function saveInPlace(st, w) {
    const msg = await new Promise((resolve) => {
      const t = setTimeout(() => { if (st.saveWait) { st.saveWait = null; resolve(null); } }, SAVE_MS);
      st.saveWait = (m) => { clearTimeout(t); st.saveWait = null; resolve(m); };
      send(st, { action: BLOCKS_DOWN, payload: { kind: 'save-world' } });
    });
    const found = msg ? readWorldSaved(msg) : { error: 'none' };
    if (!found.world) return false;
    const account = auth.list().find((a) => a.did === w.did) || null;
    const saver = saverOf(st);
    saver.opened({ ...w, name: found.world.name });
    st.savingFrom = w.uri;
    try { if (await saver.saveQuietly(found, account, { allowPrivate: true })) return true; } catch { return false; }
    saver.request(found);
    return false;
  }
  async function saveQuietly(st) {
    const w = st.worldOpen;
    const ok = !!(w && w.uri && auth.list().some((a) => a.did === w.did)) && await saveInPlace(st, w);
    send(st, savedQuietlyMessage(ok));
  }

  // ---- gateways (BT10; S3-7) ----
  async function gateway(st, msg) {
    const e = readGatewayEntered(msg);
    if (!e) return;
    if (msg.session !== true) { note(st, ROOM_NOTES.alone); return; }
    if (st.busy) return;
    st.busy = true;
    try {
      const w = typeof msg.uri === 'string' ? await info(st, msg.uri).catch(() => null) : null;
      if (!w) { note(st, NOTES.save); return; }
      const current = w.gates && w.gates.named ? null : await readCw(new Uint8Array(w.bytes)).catch(() => null);
      const named = nameGateways(current ? findGateways(current) : [{ box: e.box, axis: e.axis }], w.gates).gateways;
      const g = gatewayAt(named, e.box, e.axis);
      if (!g) { note(st, NOTES.nowhere); return; }
      const key = gateSignpostKey(w.rkey, g.id);
      // (a private world's signposts live in its own space, part D2)
      const view = await (w.private ? deps.privateLookUp(w, key) : deps.lookUp(w.did, key)).catch(() => ({ state: 'error', doors: [] }));
      if (view.state === 'dormant') { note(st, NOTES.nowhere); return; }
      const usable = view.state === 'open' ? view.doors.filter((d) => !d.broken) : [];
      if (!usable.length) { note(st, NOTES.blocked); return; }
      if (view.doors.length > 1) { note(st, ROOM_NOTES.severalDoors); return; }
      const door = usable[0];
      const destUri = door.world || door.privateWorld || null;
      if (!destUri) {
        note(st, ROOM_NOTES.otherTile);
        // (a private world's signpost has no public way address: there's none to open)
        if (!w.private) deps.openTab(deps.wayUri(w.did, key));
        return;
      }
      // G7: Raku's own question first when the world changed since it was saved
      if (e.changed) {
        const choice = await ask(st, w);
        if (choice === 'stay') { send(st, stepOutMessage(g)); return; }
        if (choice === 'save' && !(await saveInPlace(st, w))) { send(st, stepOutMessage(g)); return; }
      }
      const dest = await info(st, destUri).catch(() => null);
      if (!dest) { note(st, NOTES.blocked); return; }
      // S3-7: into a private world: its builder, leading, hears first who can't follow
      if (dest.private) {
        const choice = await beforePrivateTrip(st, dest);
        if (choice === 'stay') { send(st, stepOutMessage(g)); return; }
      }
      const arrival = await deps.arrivalIn(dest, door.entrance || null).catch(() => ({ arrive: null }));
      st.tripTo = dest.uri;
      send(st, sessionTripMessage({ uri: dest.uri, name: dest.title, arrive: arrival.arrive }));
    } finally { st.busy = false; }
  }
  // G7's question, over the room: → 'save' | 'go' | 'stay'.
  function ask(st, w) {
    const yours = auth.list().some((a) => a.did === w.did);
    return new Promise((resolve) => {
      let chosen = 'stay';
      const d = deps.openDialog(st.ctx.host, { label: 'Before the session goes', cls: 'rk-world-dialog rk-room-trip-dialog', onClose: () => resolve(chosen) });
      const pick = (c) => () => { chosen = c; d.close(); };
      const btn = (label, c, cls = '') => h('button', { type: 'button', class: cls, onclick: pick(c) }, label);
      d.body.replaceChildren(
        h('h2', {}, `Leaving ${w.title}`),
        h('p', { class: 'rk-lede' }, yours ? 'You changed this world since it was saved. Save it before everyone goes?'
          : 'Your changes to this world won’t be kept if the session goes. (Stay, and Save level in the game can save a copy where its licence allows.)'),
        yours ? h('div', { class: 'actions' }, btn('Save and go', 'save', 'primary'), btn('Go without saving', 'go'), btn('Stay', 'stay'))
          : h('div', { class: 'actions' }, btn('Go', 'go', 'primary'), btn('Stay', 'stay')));
      d.body.querySelector('button.primary')?.focus();
    });
  }
  // S3-7: who building now isn't added to the destination (its builder's sign-in here reads its members): the room's
  // people matched by the name the game shows. → 'go' | 'stay' (after adding them, when asked).
  async function beforePrivateTrip(st, dest) {
    const owner = builderHere(dest.did);
    const others = st.session ? st.session.members.filter((m) => !m.you) : [];
    if (!owner || !others.length) return 'go';
    const space = spaceOf(dest.uri);
    let members;
    try { members = await deps.listMembers(owner.did, space); } catch { return 'go'; }
    const people = (st.ctx.people() || []).filter((p) => !p.me && p.verified);
    const left = [];                      // [{ name, did? }]
    for (const m of others) {
      if (!m.signed) { left.push({ name: m.name }); continue; }
      let did = null;
      for (const p of people) {
        const handle = handleOfPerson(p);
        if (roomPlayer({ name: `@${handle}`, verified: true }).username !== m.name) continue;
        did = await deps.didFor(handle).catch(() => null);
        if (did) break;
      }
      if (did && did !== owner.did && !members.includes(did)) left.push({ name: m.name, did });
    }
    if (!left.length) return 'go';
    const canAdd = left.some((x) => x.did) && (!auth.coversSharing || auth.coversSharing(owner.did));
    const choice = await new Promise((resolve) => {
      let chosen = 'stay';
      const d = deps.openDialog(st.ctx.host, { label: 'Before the session goes', cls: 'rk-world-dialog rk-room-trip-dialog', onClose: () => resolve(chosen) });
      const pick = (c) => () => { chosen = c; d.close(); };
      const btn = (label, c, cls = '') => h('button', { type: 'button', class: cls, onclick: pick(c) }, label);
      d.body.replaceChildren(
        h('h2', {}, `Going to ${dest.title}`),
        h('p', { class: 'rk-lede' }, ROOM_PRIVATE_WORDS.cantFollow(left.map((x) => x.name), dest.title)),
        h('div', { class: 'actions' }, canAdd ? btn('Add them and go', 'add', 'primary') : null, btn('Go without them', 'go', canAdd ? '' : 'primary'), btn('Stay', 'stay')));
      d.body.querySelector('button.primary')?.focus();
    });
    if (choice === 'add') {
      try { await deps.addMembers(owner.did, space, left.filter((x) => x.did).map((x) => x.did)); } catch (err) { note(st, `Couldn't add them: ${err?.message || 'try again'}.`); }
      return 'go';
    }
    return choice;
  }

  // ---- the session's next world, for this copy (BT2, BT10; S3-7) ----
  async function fetchWorld(st, msg) {
    const uri = typeof msg.uri === 'string' ? msg.uri : '';
    try {
      const w = await info(st, uri);
      let noteText = null;
      if (!copiesAllowed(w.license) && !auth.list().some((a) => a.did === w.did)) {
        const handles = (st.ctx.people() || []).filter((p) => p.verified).map((p) => handleOfPerson(p));
        if (!handles.includes(w.handle)) noteText = ROOM_NOTES.noSave(ownerName(w.handle));
      }
      send(st, worldFetchedMessage({ uri, name: w.name, bytes: w.bytes.slice(0), pack: w.pack, note: noteText }));
    } catch (err) { send(st, worldFetchFailedMessage(uri, err && err.message === 'private' ? 'private' : null)); }
  }

  return {
    /** A message from a Blocks tile in the room. ctx: { people() → the room's people (with `me`), host: where dialogs go }. */
    fromTile(tile, payload, ctx) {
      if (!payload || typeof payload !== 'object' || typeof payload.kind !== 'string') return;
      const st = stateOf(tile, ctx);
      const k = payload.kind;
      if (k === 'hello') {
        st.inSession = false; st.worldOpen = null; st.session = null;   // (a new page in the tile's frame: Soria Moria again)
        st.keepsGate = helloKeepsGate(payload);
        // (which game it is, for its own pack: usually known already; else its record is read, and the tile waits only 0.6 s)
        const welcome = (game) => send(st, welcomeMessage({ pack: game ? packs.get(game) : null, player: roomPlayer(me(st)), builder: builders.get() }));
        const game = deps.gameOf(tile.uri);
        if (typeof game === 'string') welcome(game);
        else Promise.race([Promise.resolve(game).catch(() => null), new Promise((ok) => { setTimeout(() => ok(null), GAME_WAIT_MS); })]).then(welcome);
        drawLine(st);
        return;
      }
      if (k === 'builder-picked') { const b = readBuilderPicked(payload); if (b) builders.set(b); return; }
      if (k === 'pack-chosen') { const c = readPackChosen(payload); if (c) Promise.resolve(deps.gameOf(tile.uri)).then((game) => packs.set(game, c.pack), () => {}); return; }
      if (k === 'session-state') { const on = readSessionState(payload); if (on !== null && on !== st.inSession) { st.inSession = on; if (on) st.dialog?.close(); drawLine(st); } return; }
      if (k === 'session-info') { const s = readSessionInfo(payload); if (s) sessionInfo(st, s); return; }
      if (k === 'may-join') { const u = st.keepsGate ? readMayJoin(payload) : null; if (u) mayJoin(st, u); return; }
      if (k === 'session-saved') { const s = readSessionSaved(payload); if (s) { st.saved = s; drawLine(st); } return; }
      if (k === 'world-saved') { worldSaved(st, payload); return; }
      if (k === 'world-save-failed') { if (st.saveWait) st.saveWait(null); return; }
      if (k === 'save-quietly') { saveQuietly(st); return; }
      if (k === 'gateway-entered') { gateway(st, payload); return; }
      if (k === 'world-fetch') { fetchWorld(st, payload); return; }
      // gateways, arrived, net-*: nothing to answer in a room
    },
    /** The tile left this page. */
    gone(uri) { const st = tiles.get(uri); if (st) { dispose(st); tiles.delete(uri); } },
    /** For the checks and a page going away: stop hearing about removed people. */
    stop() { stopListening?.(); },
    // For the checks.
    get tiles() { return tiles; },
  };
}
