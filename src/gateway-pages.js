// Your world's gateways in "My worlds" (Thunderbird Blocks round 9, claude/classicube-round9-notes.md, G5): each gateway
// (its label, or "Gateway 1") and where it leads ("Nowhere yet", or the destination's name); Rename for its label (kept in
// the world's record, G2); "Leads to…": one of your own worlds or a pasted link to anyone's world or tile, and for a
// world the gateway you arrive through (or its start point); Save writes the gateway's signpost in your account
// (cafe.thunderbird.way.signpost, keyed <world's record key>.<gateway's name>, G4); "Lead nowhere" empties it. One
// destination per gateway here; a signpost with several (set elsewhere, e.g. PDSls) still works as "Pick a door".
// The first time, "Sign in again to allow linking gateways" (the "Raku" set gained signposts in round 9).
// A private world's gateways (private worlds part D2, private-gateways.js): their signposts are read and written in the
// world's own space (no new permission: the "Raku" set's private-world space entry lists signposts); "Leads to…" offers
// your private worlds above your public ones, and the line that anyone who can open this world will see the gateway
// (D2-1); a pasted at:space/… link is taken only for your own private worlds, and only from a private world (D2-3).
import { WORLDS, LIMITS, RAKU_SCOPE, GATEWAY_SIGNPOSTS } from './config.js';
import { parseTarget } from './address.js';
import { fetchLimited } from './net.js';
import { rawCid } from './tables/pinned.js';
import { h } from './cards.js';
import { readWorldRecord, cleanTitle } from './worlds.js';
import { readCw, findGateways, readNamedGateways, nameGateways, gatewayName, gateSignpostKey } from './portals.js';
import { createSpaceCalls } from './spaces.js';
import { LEADS_WORDS, GATES_UNLINKED, judgeLink, namesPrivate, privateDestination, signpostCalls, ownPrivateWorldGates, privateNamedGateways } from './private-gateways.js';

const TILE = 'ing.dasl.masl';
export { GATES_UNLINKED };

/** A world's gateways with their names: its record's (round 9), or for a world saved before, its file's in the shared
 *  order. → { gates: { gateways, lastGateway, named }, fromFile: bool } (throws when the file can't be read). */
export async function namedGatewaysOf({ did, value, pds, fetchImpl = globalThis.fetch }) {
  const before = readNamedGateways(value);
  if (before.named) return { gates: before, fromFile: false };
  const r = readWorldRecord(value);
  if (!r.world) throw new Error("This world can't be opened here.");
  const got = await fetchLimited(`${pds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(r.world.file.cid)}`,
    { timeoutMs: WORLDS.fetchMs, maxBytes: WORLDS.maxBytes, fetchImpl });
  if (!got.ok || (await rawCid(got.bytes)) !== r.world.file.cid) throw new Error("The world's file couldn't be read.");
  const cw = await readCw(got.bytes);
  if (!cw) throw new Error("The world's file couldn't be read.");
  const n = nameGateways(findGateways(cw));
  return { gates: { ...n, named: false }, fromFile: true };
}

/** A record's `gateways` and `lastGateway`, from names (labels kept). */
export const gatewayFields = (gates) => ({
  gateways: gates.gateways.map((g) => ({ id: g.id, box: { min: [...g.box.min], max: [...g.box.max] }, axis: g.axis, ...(g.label ? { label: g.label } : {}) })),
  lastGateway: gates.lastGateway,
});

/** A signpost's destination from what the person picked or pasted (a world with its gateway, one of your own private
 *  worlds with its gateway (owner: your DID), or a tile), or null. */
export function destinationFor({ worldUri = null, privateUri = null, tileUri = null, entrance = null, owner = null }) {
  if (privateUri) return privateDestination({ uri: privateUri, entrance, owner });
  if (worldUri) return { world: worldUri, ...(entrance ? { entrance } : {}) };
  if (tileUri) return { tile: tileUri };
  return null;
}

/**
 * The gateways part of one of your worlds' rows. ctx: { did, handle, rkey, value, pds, auth, resolver, ways, say,
 * ownWorlds: () => [{ uri, rkey, title, private? }], saveWorld: (nextValue, words) => Promise, privateWorld? }.
 * privateWorld (D2): { uri } (the world's at:space/… record address) for one of your private worlds; its signposts then
 * live in its space. → an element.
 */
export function drawGateways(ctx) {
  const { did, rkey, pds, auth, resolver, ways, say } = ctx;
  const priv = ctx.privateWorld || null;
  let spCalls = null;          // (a private world's signpost calls, made once)
  const signposts = async () => (spCalls ||= await signpostCalls({ auth, w: { did, uri: priv.uri } }));
  // (a private world's title by its address, from your list, for the doors' names)
  const titleOf = (uri) => (ctx.ownWorlds().find((w) => w.private && w.uri === uri) || {}).title || null;
  const el = h('div', { class: 'world-gates' }, h('p', { class: 'small' }, 'Finding its gateways…'));
  let gates = null;
  const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, label);

  async function load() {
    try {
      gates = priv ? await privateNamedGateways({ calls: createSpaceCalls(auth, did), space: (await signposts()).space, value: ctx.value() })
        : (await namedGatewaysOf({ did, value: ctx.value(), pds })).gates;
    } catch (err) {
      el.replaceChildren(h('p', { class: 'small' }, err.message || "Couldn't find its gateways."));
      return;
    }
    draw();
  }
  const doorWords = (doors) => doors.map((d) => (d.broken ? `blocked (${d.broken})` : `${d.name}${(d.world || d.privateWorld) && d.entrance ? `, ${d.entrance}` : ''}`));
  async function leadsTo(g) {
    if (priv) {
      try {
        const s = await (await signposts()).read(gateSignpostKey(rkey, g.id));
        if (s.state === 'error') return { words: "Couldn't read where it leads just now", value: null, count: 0, unreadable: true };
        if (!s.to.length) return { words: 'Nowhere yet', value: s.value, count: 0 };
        const names = doorWords(await ways.doors(s.to, { owner: did, titleOf }));
        return { words: s.to.length === 1 ? names[0] : `${s.to.length} doors: ${names.join('; ')}`, value: s.value, count: s.to.length };
      } catch { return { words: "Couldn't read where it leads just now", value: null, count: 0, unreadable: true }; }
    }
    try {
      const rec = await resolver.record(did, GATEWAY_SIGNPOSTS, gateSignpostKey(rkey, g.id));
      const to = Array.isArray(rec.value && rec.value.to) ? rec.value.to : [];
      if (!to.length) return { words: 'Nowhere yet', value: rec.value, count: 0 };
      const names = doorWords(await ways.doors(to));
      return { words: to.length === 1 ? names[0] : `${to.length} doors: ${names.join('; ')}`, value: rec.value, count: to.length };
    } catch (err) {
      if (err && err.code === 'not-found') return { words: 'Nowhere yet', value: null, count: 0 };
      return { words: "Couldn't read where it leads just now", value: null, count: 0, unreadable: true };
    }
  }
  function draw() {
    if (!gates.gateways.length) {
      el.replaceChildren(h('p', { class: 'small' }, 'No gateways in this world yet. Build a doorway of portal panes in the game and save the world again.'));
      return;
    }
    const list = h('ul', { class: 'world-gate-list' });
    el.replaceChildren(h('p', { class: 'small world-gate-head' }, `Gateways (${gates.gateways.length})`), list);
    for (const g of gates.gateways) {
      const lead = h('span', { class: 'world-gate-lead' }, '…');
      const extra = h('div', { class: 'world-gate-extra' });
      const li = h('li', { class: 'world-gate', 'data-gate': g.id },
        h('div', { class: 'world-gate-words' }, h('b', {}, gatewayName(g)), h('span', { class: 'small' }, ` ${g.id} · leads to: `), lead),
        h('div', { class: 'world-edit' }, btn('Leads to…', () => askLeadsTo(g, extra, lead, li)), btn('Rename', () => askRename(g, extra))), extra);
      list.append(li);
      leadsTo(g).then((r) => { lead.textContent = r.words; li.dataset.leads = r.words; });
    }
  }
  function askRename(g, extra) {
    const input = h('input', { type: 'text', class: 'rk-world-title', 'aria-label': 'The gateway’s name', maxlength: '300', value: g.label || '', placeholder: gatewayName({ id: g.id }) });
    extra.replaceChildren(h('div', { class: 'world-edit' }, input, btn('Save', async () => {
      const label = cleanTitle(input.value);
      const next = { ...gates, gateways: gates.gateways.map((x) => (x.id === g.id ? { ...x, label } : x)) };
      try {
        await ctx.saveWorld({ ...ctx.value(), ...gatewayFields(next), updatedAt: new Date().toISOString() }, label ? `Named it “${label}”.` : 'Its name is gone.');
        gates = { ...next, named: true };
        draw();
      } catch { /* said by saveWorld */ }
    }, 'primary'), btn('Cancel', () => extra.replaceChildren())));
    input.focus();
  }

  // ---- "Leads to…" ----
  async function askLeadsTo(g, extra, lead, li) {
    const now = await leadsTo(g);
    const own = ctx.ownWorlds();
    // (from a private world: your private worlds, then your public ones; from a public world, only public ones: D2-3)
    const pub = own.filter((w) => !w.private), mine = priv ? own.filter((w) => w.private) : [];
    const opts = (list) => list.map((w) => h('option', { value: w.uri }, w.title));
    const pick = h('select', { class: 'world-gate-pick', 'aria-label': 'One of your worlds' },
      h('option', { value: '' }, 'One of your worlds…'),
      ...(mine.length ? [h('optgroup', { label: 'Private' }, ...opts(mine)), h('optgroup', { label: 'Public' }, ...opts(pub))] : opts(pub)));
    const paste = h('input', { type: 'text', class: 'world-gate-paste', 'aria-label': 'Or paste a link to any world or tile', placeholder: 'Or paste a link to any world or tile' });
    const gateSel = h('select', { class: 'world-gate-entrance', 'aria-label': 'Arrive through', hidden: true });
    const status = h('p', { class: 'rk-status small', role: 'status', 'aria-live': 'polite' });
    const seen = h('p', { class: 'small world-gate-seen', hidden: true }, LEADS_WORDS.seen);     // (D2-1)
    let chosen = null;                       // { worldUri } | { privateUri } | { tileUri } (did forms)
    const arriveChoices = (its) => {
      gateSel.replaceChildren(h('option', { value: '' }, 'Arrive at its start point'),
        ...its.gateways.map((x) => h('option', { value: x.id }, `Arrive through ${gatewayName(x)} (${x.id})`)));
      gateSel.hidden = false;
    };
    const choose = async (input) => {
      chosen = null; gateSel.hidden = true; gateSel.replaceChildren(); status.textContent = ''; seen.hidden = true;
      const t = parseTarget(String(input || '').trim());
      if (!input) return;
      const judged = judgeLink({ t, text: input, fromPrivate: !!priv, did });
      if (judged.refuse) { status.textContent = judged.refuse; return; }
      try {
        if (judged.use === 'private') {
          status.textContent = 'Finding its gateways…';
          const its = await ownPrivateWorldGates({ auth, did, target: t });
          chosen = { privateUri: t.uri, title: its.title };
          arriveChoices(its.gates);
          seen.hidden = false;
          status.textContent = `“${its.title}” (private): ${its.gates.gateways.length ? `${its.gates.gateways.length} gateway${its.gates.gateways.length === 1 ? '' : 's'}` : 'no gateways (you arrive at its start point)'}.`;
        } else if (t.ok && t.kind === 'record' && t.collection === WORLDS.collection) {
          status.textContent = 'Finding its gateways…';
          const wdid = await resolver.didFor(t.actor);
          const [rec, acct] = await Promise.all([resolver.record(wdid, WORLDS.collection, t.rkey), resolver.account(wdid)]);
          const r = readWorldRecord(rec.value);
          if (!r.world) { status.textContent = "That world can't be opened in Raku."; return; }
          const its = (await namedGatewaysOf({ did: wdid, value: rec.value, pds: acct.pds })).gates;
          chosen = { worldUri: `at://${wdid}/${WORLDS.collection}/${t.rkey}`, title: r.world.title };
          arriveChoices(its);
          status.textContent = `“${r.world.title}”: ${its.gateways.length ? `${its.gateways.length} gateway${its.gateways.length === 1 ? '' : 's'}` : 'no gateways (you arrive at its start point)'}.`;
        } else if (t.ok && t.kind === 'tile') {
          const tdid = await resolver.didFor(t.actor);
          const rec = await resolver.tileRecord(tdid, t.rkey);
          const name = (rec.value && rec.value.tile && rec.value.tile.name) || 'a tile';
          chosen = { tileUri: `at://${tdid}/${TILE}/${t.rkey}`, title: name };
          status.textContent = `The tile “${name}”.`;
        } else status.textContent = 'That isn’t a link to a world or a tile.';
      } catch { status.textContent = 'That couldn’t be looked up just now.'; }
    };
    pick.addEventListener('change', () => { paste.value = ''; choose(pick.value); });
    paste.addEventListener('change', () => { pick.value = ''; choose(paste.value); });
    const write = async (to, words) => {
      const key = gateSignpostKey(rkey, g.id);
      if (priv) {
        // (D2-2: into the world's own space, with your own sign-in; nothing public is written)
        try {
          await (await signposts()).write(key, to, now.value || null);
          const r = await leadsTo(g);
          lead.textContent = r.words; li.dataset.leads = r.words;
          extra.replaceChildren(); say(words);
        } catch (err) {
          status.textContent = err?.code === 'scope' || err?.status === 403 ? 'Approve “Raku” again (the account menu: sign in again) to change your private worlds.'
            : `Couldn't save: ${err?.message || 'try again'}.`;
        }
        return;
      }
      if (namesPrivate(to)) { status.textContent = LEADS_WORDS.publicToPrivate; return; }      // (D1-8, never written)
      const record = { ...(now.value || {}), $type: GATEWAY_SIGNPOSTS, to, updatedAt: new Date().toISOString() };
      const doWrite = async () => {
        await auth.putRecord(did, { collection: GATEWAY_SIGNPOSTS, rkey: key, record });
        const r = await leadsTo(g);
        lead.textContent = r.words; li.dataset.leads = r.words;
        extra.replaceChildren(); say(words);
      };
      if (auth.coversSignposts(did)) { try { await doWrite(); } catch (err) { status.textContent = `Couldn't save: ${err?.message || 'try again'}.`; } return; }
      // "Sign in again to allow linking gateways" (G5): the small window opens first, from this click
      const popup = auth.openWindow();
      if (!popup) { status.textContent = 'Allow pop-ups for Raku, then try again: your account server asks in a small window.'; return; }
      status.textContent = 'Approve in the small window…';
      try {
        const got = await auth.signIn(ctx.handle && ctx.handle.includes('.') ? ctx.handle : did, RAKU_SCOPE);
        if (got !== did || !auth.coversSignposts(did)) { status.textContent = 'Linking gateways wasn’t allowed, so nothing was saved.'; return; }
        await doWrite();
      } catch (err) { status.textContent = err?.message || "Couldn't sign in."; }
    };
    const canWrite = priv ? true : auth.coversSignposts(did);
    extra.replaceChildren(h('div', { class: 'world-gate-form' },
      h('p', { class: 'small' }, `Where ${gatewayName(g)} leads. Now: ${now.words}.`),
      now.count > 1 ? h('p', { class: 'small' }, `It has ${now.count} doors (set elsewhere); saving here replaces them with one.`) : null,
      h('div', { class: 'world-edit' }, pick, paste), h('div', { class: 'world-edit' }, gateSel), status, seen,
      canWrite ? null : h('p', { class: 'small rk-ask' }, 'Linking gateways needs one more approval of “Raku”. Your account server asks in a small window.'),
      h('div', { class: 'world-edit' },
        btn(canWrite ? 'Save' : 'Sign in again to allow linking gateways', () => {
          if (!chosen) { status.textContent = 'Pick one of your worlds, or paste a link to a world or a tile.'; return; }
          let dest;
          try { dest = destinationFor({ worldUri: chosen.worldUri, privateUri: chosen.privateUri, tileUri: chosen.tileUri, entrance: gateSel.hidden ? null : gateSel.value || null, owner: did }); } catch (err) { status.textContent = err.message; return; }
          write([dest], `${gatewayName(g)} leads to “${chosen.title}” now.`);
        }, 'primary'),
        btn('Lead nowhere', () => write([], `${gatewayName(g)} leads nowhere now.`)),
        btn('Cancel', () => extra.replaceChildren()))));
  }

  load();
  return el;
}
