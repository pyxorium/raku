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
// Nothing here crosses between computers: each person's own Raku answers their own copy.
import {
  BLOCKS_DOWN, welcomeMessage, readPackChosen, readBuilderPicked, readSessionSaved, readSessionState, readWorldUri, roomPlayer,
  ownerName, worldRecordedMessage, savedQuietlyMessage, sessionTripMessage, worldFetchedMessage, worldFetchFailedMessage, ROOM_NOTES,
} from './blocks.js';
import { readGatewayEntered, nameGateways, gatewayAt, gateSignpostKey, noteMessage, stepOutMessage, worldLoadMessage, NOTES, readCw, findGateways } from './portals.js';
import { readWorldSaved, copiesAllowed } from './worlds.js';

const SAVE_MS = 20000;

/**
 * deps: { auth, packs, builders, h, openDialog, makeSaver({ host, tileRef, onSaved }) → saver, openGate() → gate,
 *   loadWorld(did, rkey) → { info, title }, isHidden(did) → Promise<bool>, lookUp(did, key) → signpost view,
 *   arrivalIn(info, entrance) → { arrive, closed }, openTab(uri) → tab | null, myWorlds() → Promise<[{ uri, title }]>,
 *   readLink(text) → Promise<{ did, rkey } | null>, wayUri(did, key) }
 */
export function createRoomBlocks(deps) {
  const { auth, packs, builders, h } = deps;
  const tiles = new Map();          // uri → state for this page's copy of that tile

  function stateOf(tile, ctx) {
    let st = tiles.get(tile.uri);
    if (!st || st.tile.cid !== tile.cid) {
      if (st) dispose(st);
      st = { tile, ctx, worldOpen: null, inSession: false, saved: null, busy: false, saveWait: null, dialog: null,
        saver: null, gate: deps.openGate(), infos: new Map() };
      tiles.set(tile.uri, st);
    }
    st.tile = tile; st.ctx = ctx;
    return st;
  }
  function dispose(st) {
    try { st.saver?.dispose(); } catch { /* fine */ }
    st.dialog?.close();
    if (st.saveWait) st.saveWait(null);
  }
  const send = (st, msg) => st.tile.send(msg.action || BLOCKS_DOWN, msg.payload);
  const note = (st, text) => send(st, noteMessage(text));
  const me = (st) => (st.ctx.people() || []).find((p) => p.me) || null;

  function saverOf(st) {
    if (!st.saver) {
      st.saver = deps.makeSaver({
        host: st.ctx.host,
        tileRef: () => ({ uri: st.tile.uri, cid: st.tile.cid }),
        onSaved: (info) => recorded(st, info),
      });
    }
    return st.saver;
  }
  // A world's record and file, read once per visit to this tile (a gateway trip and its fetches ask for the same one).
  function info(st, uri) {
    const w = readWorldUri(uri);
    if (!w) return Promise.reject(new Error('not a world'));
    if (!st.infos.has(uri)) {
      const p = (async () => {
        if (await deps.isHidden(w.did)) throw new Error('hidden');
        return (await deps.loadWorld(w.did, w.rkey)).info;
      })();
      p.catch(() => st.infos.delete(uri));
      st.infos.set(uri, p);
    }
    return st.infos.get(uri);
  }

  // ---- the line under the tile's card: "Open a world…" and "Sam saved Storybook Cove · Open in a tab" ----
  function drawLine(st) {
    const open = h('button', { type: 'button', class: 'rk-room-world-open', disabled: st.inSession,
      title: st.inSession ? 'While you build together, the session keeps its world.' : 'Open one of your worlds, or any world by its link, in your own copy',
      onclick: () => openWorldDialog(st) }, 'Open a world…');
    const parts = [open];
    if (st.saved) {
      const s = st.saved;
      parts.push(h('span', { class: 'rk-room-world-saved', role: 'status' }, `${s.who} saved ${s.title} · `,
        h('button', { type: 'button', class: 'linklike rk-room-world-tab', onclick: () => deps.openTab(s.uri) }, 'Open in a tab')));
    }
    st.tile.setExtra(parts);
  }

  function openWorldDialog(st) {
    if (st.inSession || st.dialog) return;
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
        if (!d.closed) status.textContent = err && err.message === 'hidden' ? "This world isn't shown in Raku." : "That world couldn't be opened just now.";
      }
    };
    const fromPaste = async () => {
      const t = await deps.readLink(paste.value).catch(() => null);
      if (!t) { status.textContent = 'That isn’t a link to a world.'; return; }
      go(`at://${t.did}/cafe.thunderbird.blocks.world/${t.rkey}`);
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
    deps.myWorlds().then((ws) => {
      if (d.closed) return;
      list.replaceChildren(...(ws.length ? ws.map((w) => h('button', { type: 'button', class: 'rk-room-world-pick', onclick: () => go(w.uri) }, w.title))
        : [h('p', { class: 'small' }, 'You haven’t saved any worlds yet.')]));
    }).catch(() => { if (!d.closed) list.replaceChildren(h('p', { class: 'small' }, 'Your worlds couldn’t be listed just now.')); });
  }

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
  // saved. When it can't be done that way, the ordinary sheet opens instead.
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
    try { if (await saver.saveQuietly(found, account)) return true; } catch { return false; }
    saver.request(found);
    return false;
  }
  async function saveQuietly(st) {
    const w = st.worldOpen;
    const ok = !!(w && w.uri && auth.list().some((a) => a.did === w.did)) && await saveInPlace(st, w);
    send(st, savedQuietlyMessage(ok));
  }

  // ---- gateways (BT10) ----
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
      const view = await deps.lookUp(w.did, gateSignpostKey(w.rkey, g.id)).catch(() => ({ state: 'error', doors: [] }));
      if (view.state === 'dormant') { note(st, NOTES.nowhere); return; }
      const usable = view.state === 'open' ? view.doors.filter((d) => !d.broken) : [];
      if (!usable.length) { note(st, NOTES.blocked); return; }
      if (view.doors.length > 1) { note(st, ROOM_NOTES.severalDoors); return; }
      const door = usable[0];
      if (!door.world) {
        note(st, ROOM_NOTES.otherTile);
        deps.openTab(deps.wayUri(w.did, gateSignpostKey(w.rkey, g.id)));
        return;
      }
      // G7: Raku's own question first when the world changed since it was saved
      if (e.changed) {
        const choice = await ask(st, w);
        if (choice === 'stay') { send(st, stepOutMessage(g)); return; }
        if (choice === 'save' && !(await saveInPlace(st, w))) { send(st, stepOutMessage(g)); return; }
      }
      const dest = await info(st, door.world).catch(() => null);
      if (!dest) { note(st, NOTES.blocked); return; }
      const arrival = await deps.arrivalIn(dest, door.entrance || null).catch(() => ({ arrive: null }));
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

  // ---- the session's next world, for this copy (BT2, BT10) ----
  async function fetchWorld(st, msg) {
    const uri = typeof msg.uri === 'string' ? msg.uri : '';
    try {
      const w = await info(st, uri);
      let noteText = null;
      if (!copiesAllowed(w.license) && !auth.list().some((a) => a.did === w.did)) {
        const handles = (st.ctx.people() || []).filter((p) => p.verified).map((p) => String(p.name || '').replace(/^@/, '').replace(/ ✓$/, ''));
        if (!handles.includes(w.handle)) noteText = ROOM_NOTES.noSave(ownerName(w.handle));
      }
      send(st, worldFetchedMessage({ uri, name: w.name, bytes: w.bytes.slice(0), pack: w.pack, note: noteText }));
    } catch { send(st, worldFetchFailedMessage(uri)); }
  }

  return {
    /** A message from a Blocks tile in the room. ctx: { people() → the room's people (with `me`), host: where dialogs go }. */
    fromTile(tile, payload, ctx) {
      if (!payload || typeof payload !== 'object' || typeof payload.kind !== 'string') return;
      const st = stateOf(tile, ctx);
      const k = payload.kind;
      if (k === 'hello') {
        st.inSession = false; st.worldOpen = null;      // (a new page in the tile's frame: Soria Moria again)
        send(st, welcomeMessage({ pack: packs.get(), player: roomPlayer(me(st)), builder: builders.get() }));
        drawLine(st);
        return;
      }
      if (k === 'builder-picked') { const b = readBuilderPicked(payload); if (b) builders.set(b); return; }
      if (k === 'pack-chosen') { const c = readPackChosen(payload); if (c) packs.set(c.pack); return; }
      if (k === 'session-state') { const on = readSessionState(payload); if (on !== null && on !== st.inSession) { st.inSession = on; if (on) st.dialog?.close(); drawLine(st); } return; }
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
    // For the checks.
    get tiles() { return tiles; },
  };
}
