// room-private.test.mjs: private worlds in a Raku room (private worlds stage 3; claude/blocks-private-worlds-stage3-scope.md,
// S3-1 to S3-8): the hello's gate flag, may-join, "Open a world…" with Private and Shared with me, the one-tap add when
// the owner starts a session, "Only @… can add people", "Add people…", someone taken off the world while building,
// saving in place with allowPrivate, a gateway trip into a private world (the leader warned, Add them and go), a fetch
// refused as private; the save sheet's lines in a session (S3-6) and the tile a save in place keeps naming (MT6).
// No DOM: a tiny stand-in for h() and the dialogs, as room-blocks.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readPrivateWorldAddress, readAnyWorldUri, helloKeepsGate, readMayJoin, mayJoinMessage, readSessionInfo, sessionRemoveMessage,
  worldFetchFailedMessage, readSessionSaved, createBuilderMemory } from '../src/blocks.js';
import { createRoomBlocks, ROOM_PRIVATE_WORDS } from '../src/room-blocks.js';
import { LICENCES, keptTile, readWorldRecord } from '../src/worlds.js';
import { onMemberRemoved, removeWorldMember } from '../src/private-worlds.js';

const SAM = 'did:plc:sam'; const ROBIN = 'did:plc:robin'; const ADA = 'did:plc:ada';
const PRIV = `at:space/${SAM}/cafe.thunderbird.blocks.privateWorld/k1/${SAM}/cafe.thunderbird.blocks.world/r1`;
const PRIV2 = `at:space/${SAM}/cafe.thunderbird.blocks.privateWorld/k2/${SAM}/cafe.thunderbird.blocks.world/r2`;
const SPACE = `at:space/${SAM}/cafe.thunderbird.blocks.privateWorld/k1`;
const SPACE2 = `at:space/${SAM}/cafe.thunderbird.blocks.privateWorld/k2`;
const COVE = `at://${SAM}/cafe.thunderbird.blocks.world/cove`;
const GATE = { id: 'gate-1', box: { min: [1, 1, 1], max: [1, 3, 2] }, axis: 'ns' };
const WORLDS = {
  [PRIV]: { uri: PRIV, did: SAM, rkey: 'r1', name: 'Secret Cove.cw', title: 'Secret Cove', license: LICENCES[1].value, handle: 'sam.bsky.social', bytes: new Uint8Array([1]).buffer,
    gates: { named: true, gateways: [GATE], lastGateway: 1 }, private: true, skey: 'k1' },
  [PRIV2]: { uri: PRIV2, did: SAM, rkey: 'r2', name: 'Two Gates.cw', title: 'Two Gates', license: LICENCES[1].value, handle: 'sam.bsky.social', bytes: new Uint8Array([2]).buffer,
    gates: { named: true, gateways: [{ id: 'gate-2', box: { min: [5, 1, 5], max: [5, 3, 6] }, axis: 'ns' }], lastGateway: 2 }, private: true, skey: 'k2' },
  [COVE]: { uri: COVE, did: SAM, rkey: 'cove', name: 'Cove.cw', title: 'Cove', license: LICENCES[0].value, handle: 'sam.bsky.social', bytes: new Uint8Array([3]).buffer, gates: { named: true, gateways: [GATE], lastGateway: 1 } },
};
const HANDLES = { [SAM]: 'sam.bsky.social', [ROBIN]: 'robin.berjon.com', [ADA]: 'ada.example.com' };
function el(tag, attrs, ...kids) {
  const n = { tag, attrs: attrs || {}, kids: kids.flat().filter((k) => k != null), querySelector: () => null, addEventListener() {} };
  n.replaceChildren = (...k) => { n.kids = k.flat().filter((x) => x != null); };
  n.append = (...k) => { n.kids.push(...k); };
  n.querySelectorAll = () => findAll(n, (x) => x.tag === 'button').map((b) => ({ set disabled(v) { b.attrs.disabled = v; } }));
  Object.defineProperty(n, 'textContent', { get: () => text(n), set: (v) => { n.kids = [String(v)]; } });
  Object.defineProperty(n, 'disabled', { get: () => !!n.attrs.disabled, set: (v) => { n.attrs.disabled = v; } });
  Object.defineProperty(n, 'checked', { get: () => !!n.attrs.checked, set: (v) => { n.attrs.checked = v; } });
  return n;
}
const text = (n) => (typeof n === 'string' ? n : n && n.kids ? n.kids.map(text).join('') : '');
const find = (n, pred) => { if (!n || typeof n !== 'object') return null; if (pred(n)) return n; for (const k of n.kids || []) { const f = find(k, pred); if (f) return f; } return null; };
const findAll = (n, pred, out = []) => { if (!n || typeof n !== 'object') return out; if (pred(n)) out.push(n); for (const k of n.kids || []) findAll(k, pred, out); return out; };
const tick = () => new Promise((r) => setTimeout(r, 5));
const ticks = async (n = 8) => { for (let i = 0; i < n; i++) await tick(); };

function setup({ accounts = [{ did: SAM, handle: 'sam.bsky.social' }], readable = [PRIV, PRIV2, COVE], members = { [SPACE]: [], [SPACE2]: [] }, signposts = {},
  people = [{ name: '@sam.bsky.social', verified: true, me: true }, { name: '@robin.berjon.com', verified: true }, { name: 'Ada', verified: false }], coversSharing = true } = {}) {
  const sent = [], extras = [], dialogs = [], saverCalls = [], calls = [], listeners = new Set(), saverOpts = [];
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  let onSaved = null;
  const saver = {
    open: false,
    opened(i) { saverCalls.push(['opened', i && i.uri]); },
    request(f) { saverCalls.push(['request', f.world.name]); },
    async saveQuietly(found, account, opts) { saverCalls.push(['quietly', account && account.did, opts]); onSaved({ uri: PRIV, title: 'Secret Cove' }); return { uri: PRIV }; },
    dispose() {},
  };
  const rb = createRoomBlocks({
    auth: { list: () => accounts, current: () => accounts[0] || null, coversSharing: () => coversSharing },
    packs: { get: () => null, set() {} },
    gameOf: () => 'thunderbird',
    builders: createBuilderMemory({ storage }),
    h: el,
    openDialog: (host, o) => { const d = { body: { replaceChildren: (...k) => { d.kids = k; }, querySelector: () => ({ focus() {} }) }, kids: [], closed: false, close() { if (!d.closed) { d.closed = true; o.onClose?.(); } } }; dialogs.push(d); return d; },
    makeSaver: (o) => { onSaved = o.onSaved; saverOpts.push(o); return saver; },
    openGate: () => ({ take: () => true }),
    loadWorld: async (did, rkey) => { const w = Object.values(WORLDS).find((x) => !x.private && x.did === did && x.rkey === rkey); if (!w) throw new Error('nope'); return { info: { ...w } }; },
    loadPrivate: async (uri) => { calls.push(['loadPrivate', uri]); if (!readable.includes(uri)) throw new Error('private'); return { ...WORLDS[uri] }; },
    isHidden: async () => false,
    lookUp: async () => ({ state: 'dormant', doors: [] }),
    privateLookUp: async (w, key) => { calls.push(['privateLookUp', w.uri, key]); return signposts[`${w.uri} ${key}`] || { state: 'dormant', doors: [] }; },
    arrivalIn: async () => ({ arrive: null }),
    openTab: () => ({}),
    wayUri: (did, key) => `raku:way/${did}/${key}`,
    myWorlds: async ({ withPrivate }) => ({ private: withPrivate ? [{ uri: PRIV, title: 'Secret Cove' }] : [], shared: withPrivate ? [{ uri: PRIV2, title: 'Two Gates' }] : [], public: [{ uri: COVE, title: 'Cove' }] }),
    readLink: async (t, { withPrivate }) => (withPrivate && t === PRIV ? { uri: PRIV } : null),
    didFor: async (hd) => Object.keys(HANDLES).find((d) => HANDLES[d] === hd) || null,
    handleOf: async (did) => HANDLES[did] || null,
    listMembers: async (did, space) => { calls.push(['listMembers', did, space]); return [...(members[space] || [])]; },
    addMembers: async (did, space, dids) => { calls.push(['addMembers', did, space, dids]); members[space] = [...(members[space] || []), ...dids]; },
    removeMember: async (did, space, m) => { calls.push(['removeMember', did, space, m]); members[space] = (members[space] || []).filter((x) => x !== m); for (const fn of listeners) await fn({ did, space, member: m }); },
    onMemberRemoved: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  });
  const tile = { uri: 'at://did:plc:tb/ing.dasl.masl/blocks', cid: 'bafytile', send: (action, payload) => { sent.push({ action, payload }); return true; }, setExtra: (n) => { extras.push(n); return true; } };
  const ctx = { people: () => people, host: {} };
  const say = (payload) => rb.fromTile(tile, payload, ctx);
  return { rb, say, sent, extras, dialogs, saverCalls, saverOpts, calls, members, last: () => sent.at(-1).payload };
}
const hello = (t, together = 2) => t.say({ kind: 'hello', v: 1, ...(together ? { together } : {}) });
const sessionIn = (t, extra = {}) => t.say({ kind: 'session-info', in: true, uri: PRIV, starter: true, lead: true, members: [{ name: 'sam', signed: true, you: true }], ...extra });

test('the messages: a private world\'s address, the hello\'s flag, may-join, session-info, session-remove, a fetch refused as private', () => {
  assert.deepEqual(readPrivateWorldAddress(PRIV), { uri: PRIV, did: SAM, rkey: 'r1', private: true });
  assert.equal(readPrivateWorldAddress(`at:space/${SAM}/cafe.thunderbird.blocks.privateWorld/k1/${ROBIN}/cafe.thunderbird.blocks.world/r1`), null, 'someone else\'s record in the space');
  assert.equal(readPrivateWorldAddress(`at:space/${SAM}/cafe.thunderbird.tile.privateTile/k1/${SAM}/ing.dasl.masl/r1`), null);
  assert.equal(readAnyWorldUri(COVE).did, SAM);
  assert.equal(readAnyWorldUri(PRIV).private, true);
  assert.equal(helloKeepsGate({ kind: 'hello', v: 1 }), false);
  assert.equal(helloKeepsGate({ kind: 'hello', v: 1, together: 2 }), true);
  assert.equal(readMayJoin({ kind: 'may-join', uri: PRIV }), PRIV);
  assert.equal(readMayJoin({ kind: 'may-join', uri: COVE }), null, 'only private worlds are asked about');
  assert.deepEqual(mayJoinMessage({ uri: PRIV, ok: true, by: 'sam' }).payload, { kind: 'may-join', uri: PRIV, ok: true, by: 'sam' });
  assert.deepEqual(readSessionInfo({ kind: 'session-info', in: false }), { in: false });
  assert.deepEqual(readSessionInfo({ kind: 'session-info', in: true, uri: 'https://x', starter: true, lead: 1, members: [{ name: 'a\nb', signed: true }, 5] }),
    { in: true, uri: null, starter: true, lead: false, members: [{ name: 'a b', signed: true, you: false }] });
  assert.deepEqual(sessionRemoveMessage('robin').payload, { kind: 'session-remove', name: 'robin' });
  assert.deepEqual(worldFetchFailedMessage(PRIV, 'private').payload, { kind: 'world-fetch-failed', uri: PRIV, reason: 'private' });
  assert.equal(readSessionSaved({ kind: 'session-saved', uri: PRIV, title: 'Secret Cove', who: 'sam', signed: true }).uri, PRIV, 'the line under the card for a private session');
});

test('S3-1: may-join: yes when a sign-in here can open the world, no otherwise (with the builder\'s name); nothing for an older page', async () => {
  const t = setup();
  hello(t);
  t.say({ kind: 'may-join', uri: PRIV });
  await ticks();
  assert.deepEqual(t.last(), { kind: 'may-join', uri: PRIV, ok: true, by: 'sam' });
  const u = setup({ readable: [] });
  hello(u);
  u.say({ kind: 'may-join', uri: PRIV });
  await ticks();
  assert.deepEqual(u.last(), { kind: 'may-join', uri: PRIV, ok: false, by: 'sam' });
  // added meanwhile: asked again, read again (a refusal isn't kept)
  u.say({ kind: 'may-join', uri: PRIV });
  await ticks();
  assert.equal(u.calls.filter((c) => c[0] === 'loadPrivate').length, 2);
  const v = setup();
  hello(v, 0);
  v.say({ kind: 'may-join', uri: PRIV });
  await ticks();
  assert.equal(v.sent.length, 1, 'an older page (no together: 2) gets no answer: private worlds stay out of its room');
});

test('S3-4: "Open a world…": Private, Shared with me and Public for a page that keeps the gate; a pasted private link opens', async () => {
  const t = setup();
  hello(t);
  t.extras.at(-1)[0].attrs.onclick();
  await ticks();
  const d = t.dialogs.at(-1);
  const groups = findAll(d.kids[2], (n) => n.tag === 'h3').map(text);
  assert.deepEqual(groups, ['Private', 'Shared with me', 'Public']);
  const picks = findAll(d.kids[2], (n) => n.tag === 'button');
  assert.deepEqual(picks.map(text), ['Secret CovePrivate', 'Two GatesPrivate', 'Cove']);
  picks[0].attrs.onclick();
  await ticks();
  assert.equal(t.last().kind, 'world-load');
  assert.equal(t.last().uri, PRIV);
  assert.equal(t.last().own, true);
  const old = setup();
  hello(old, 0);
  old.extras.at(-1)[0].attrs.onclick();
  await ticks();
  assert.deepEqual(findAll(old.dialogs.at(-1).kids[2], (n) => n.tag === 'button').map(text), ['Cove'], 'an older page: public worlds only');
});

test('S3-2: the owner starts a session on a private world: the one-tap add (signed-in people ticked, typed names greyed, the room line); Add adds read-only', async () => {
  const t = setup();
  hello(t);
  t.say({ kind: 'session-state', in: true });
  sessionIn(t);
  await ticks(12);
  const d = t.dialogs.at(-1);
  assert.equal(text(d.kids[0]), ROOM_PRIVATE_WORDS.startTitle('Secret Cove'));
  assert.equal(text(d.kids[1]), ROOM_PRIVATE_WORDS.people);
  const rows = findAll(d.kids[2], (n) => n.tag === 'li').map(text);
  assert.deepEqual(rows, [' @robin.berjon.com', `Ada · ${ROOM_PRIVATE_WORDS.typed}`]);
  assert.equal(text(d.kids[3]), ROOM_PRIVATE_WORDS.room);
  const [add, notNow] = d.kids.at(-1).kids;
  assert.deepEqual([text(add), text(notNow)], ['Add and build together', 'Not now']);
  await add.attrs.onclick();
  await ticks();
  assert.deepEqual(t.calls.find((c) => c[0] === 'addMembers'), ['addMembers', SAM, SPACE, [ROBIN]]);
  assert.equal(d.closed, true);
  // "Add people…" under the card while the session runs, for the builder
  assert.deepEqual(t.extras.at(-1).map(text).slice(0, 2), ['Open a world…', 'Add people…']);
  // a later session-info for the same session: no second box
  const n = t.dialogs.length;
  sessionIn(t, { members: [{ name: 'sam', signed: true, you: true }, { name: 'robin', signed: true }] });
  await ticks();
  assert.equal(t.dialogs.length, n);
});

test('S3-2: a friend starting a session on someone else\'s private world: "Only @… can add people", no adding', async () => {
  const t = setup({ accounts: [{ did: ROBIN, handle: 'robin.berjon.com' }], people: [{ name: '@robin.berjon.com', verified: true, me: true }] });
  hello(t);
  t.say({ kind: 'session-state', in: true });
  sessionIn(t, { members: [{ name: 'robin', signed: true, you: true }] });
  await ticks();
  const d = t.dialogs.at(-1);
  assert.equal(text(d.kids[1]), ROOM_PRIVATE_WORDS.notOwner('sam.bsky.social'));
  assert.equal(t.calls.filter((c) => c[0] === 'addMembers').length, 0);
  assert.deepEqual(t.extras.at(-1).map(text), ['Open a world…'], 'no "Add people…" for someone who isn\'t its builder');
});

test('S3-8: "Add people…" lists who\'s added, with Remove; removing someone building takes them out of the session', async () => {
  const t = setup({ members: { [SPACE]: [ROBIN] } });
  hello(t);
  t.say({ kind: 'session-state', in: true });
  sessionIn(t, { members: [{ name: 'sam', signed: true, you: true }, { name: 'robin', signed: true }] });
  await ticks(12);
  t.extras.at(-1)[1].attrs.onclick();
  await ticks(12);
  const d = t.dialogs.at(-1);
  assert.equal(text(d.kids[0]), ROOM_PRIVATE_WORDS.addTitle('Secret Cove'));
  const robin = findAll(d.kids[2], (n) => n.tag === 'li').find((li) => text(li).includes('@robin.berjon.com'));
  assert.match(text(robin), /already added/);
  await find(robin, (n) => n.tag === 'button' && text(n) === 'Remove').attrs.onclick();
  await ticks(12);
  assert.deepEqual(t.calls.find((c) => c[0] === 'removeMember'), ['removeMember', SAM, SPACE, ROBIN]);
  assert.deepEqual(t.sent.filter((m) => m.payload.kind === 'session-remove').map((m) => m.payload), [{ kind: 'session-remove', name: 'robin' }]);
  assert.equal(text(d.kids.find((k) => k && k.attrs && k.attrs.role === 'status')), ROOM_PRIVATE_WORDS.removedHere('@robin.berjon.com'));
});

test('S3-8: removed in My worlds\' Share box (another tab): the room hears (onMemberRemoved); someone not building: no session-remove', async () => {
  const heard = [];
  const stop = onMemberRemoved((e) => heard.push(e));
  await removeWorldMember({ auth: { call: async () => ({}) }, did: SAM, space: SPACE, member: ROBIN });
  stop();
  assert.deepEqual(heard, [{ did: SAM, space: SPACE, member: ROBIN }]);
  const t = setup({ members: { [SPACE]: [ROBIN] } });
  hello(t);
  t.say({ kind: 'session-state', in: true });
  sessionIn(t);                                   // (only Sam building: Robin is in the room, not the session)
  await ticks(12);
  t.extras.at(-1)[1].attrs.onclick();
  await ticks(12);
  const d = t.dialogs.at(-1);
  const robin = findAll(d.kids[2], (n) => n.tag === 'li').find((li) => text(li).includes('@robin.berjon.com'));
  await find(robin, (n) => n.tag === 'button' && text(n) === 'Remove').attrs.onclick();
  await ticks(12);
  assert.equal(t.sent.filter((m) => m.payload.kind === 'session-remove').length, 0);
  assert.match(text(d.kids.find((k) => k && k.attrs && k.attrs.role === 'status')), /^Removed @robin\.berjon\.com\. They can’t open it once their current access runs out, within the hour\.$/);
});

test('S3-5: Save and join / Save and go save the builder\'s private world in place (allowPrivate); the sheet\'s options in a room', async () => {
  const t = setup();
  hello(t);
  t.rb.tiles.get('at://did:plc:tb/ing.dasl.masl/blocks').worldOpen = { ...WORLDS[PRIV] };
  t.say({ kind: 'save-quietly' });
  await ticks();
  t.say({ kind: 'world-saved', name: 'Secret Cove.cw', bytes: new Uint8Array([0x1f, 0x8b, 8, 0]).buffer, size: { x: 16, y: 16, z: 16 }, gateways: [] });
  await ticks();
  const q = t.saverCalls.find((c) => c[0] === 'quietly');
  assert.deepEqual(q, ['quietly', SAM, { allowPrivate: true }]);
  assert.deepEqual(t.last(), { kind: 'saved-quietly', ok: true });
  const o = t.saverOpts[0];
  t.say({ kind: 'session-state', in: false });
  assert.equal(o.privateOn(), true, 'alone in the room: Who can see it, as in a tab');
  assert.equal(o.roomSession(), false);
  t.say({ kind: 'session-state', in: true });
  assert.equal(o.privateOn(), false, 'S3-6: in a session, no choice');
  assert.equal(o.roomSession(), true);
  const old = setup();
  hello(old, 0);
  old.rb.tiles.get('at://did:plc:tb/ing.dasl.masl/blocks');
  old.say({ kind: 'world-saved', name: 'x.cw', bytes: new Uint8Array([0x1f, 0x8b, 8, 0]).buffer, size: { x: 16, y: 16, z: 16 }, gateways: [] });
  await ticks();
  assert.equal(old.saverOpts[0].privateOn(), false, 'an older page: no private saving in a room');
});

test('S3-7: a trip into a private world: the signpost from its space; its builder, leading, hears who can\'t follow; Add them and go', async () => {
  const sp = { [`${PRIV} r1.gate-1`]: { state: 'open', doors: [{ privateWorld: PRIV2, entrance: 'gate-2' }] } };
  const t = setup({ signposts: sp, members: { [SPACE]: [ROBIN], [SPACE2]: [] } });
  hello(t);
  t.say({ kind: 'session-state', in: true });
  sessionIn(t, { members: [{ name: 'sam', signed: true, you: true }, { name: 'robin', signed: true }, { name: 'Ada', signed: false }] });
  await ticks(12);
  t.dialogs.at(-1)?.close();
  t.say({ kind: 'gateway-entered', box: GATE.box, axis: 'ns', changed: false, session: true, uri: PRIV });
  await ticks(16);
  assert.deepEqual(t.calls.find((c) => c[0] === 'privateLookUp'), ['privateLookUp', PRIV, 'r1.gate-1']);
  const d = t.dialogs.at(-1);
  assert.equal(text(d.kids[1]), ROOM_PRIVATE_WORDS.cantFollow(['robin', 'Ada'], 'Two Gates'));
  assert.deepEqual(d.kids[2].kids.map(text), ['Add them and go', 'Go without them', 'Stay']);
  d.kids[2].kids[0].attrs.onclick();
  await ticks(12);
  assert.deepEqual(t.calls.find((c) => c[0] === 'addMembers'), ['addMembers', SAM, SPACE2, [ROBIN]], 'only signed-in people can be added');
  assert.equal(t.last().kind, 'session-trip');
  assert.equal(t.last().uri, PRIV2);
  // arriving there doesn't bring the start box back (a trip, not a start)
  const n = t.dialogs.length;
  sessionIn(t, { uri: PRIV2 });
  await ticks();
  assert.equal(t.dialogs.length, n);
  // Stay steps out; nothing goes
  const u = setup({ signposts: sp, members: { [SPACE]: [], [SPACE2]: [] } });
  hello(u);
  u.say({ kind: 'session-state', in: true });
  sessionIn(u, { members: [{ name: 'sam', signed: true, you: true }, { name: 'robin', signed: true }] });
  await ticks(12);
  u.dialogs.at(-1)?.close();
  u.say({ kind: 'gateway-entered', box: GATE.box, axis: 'ns', changed: false, session: true, uri: PRIV });
  await ticks(16);
  u.dialogs.at(-1).kids[2].kids[2].attrs.onclick();
  await ticks();
  assert.equal(u.last().kind, 'step-out');
});

test('S3-7: a trip\'s private world nobody here can open: world-fetch-failed with reason private', async () => {
  const t = setup({ accounts: [{ did: ADA, handle: 'ada.example.com' }], readable: [PRIV] });
  hello(t);
  t.say({ kind: 'world-fetch', uri: PRIV2 });
  await ticks();
  assert.deepEqual(t.last(), { kind: 'world-fetch-failed', uri: PRIV2, reason: 'private' });
  t.say({ kind: 'world-fetch', uri: PRIV });
  await ticks();
  assert.equal(t.last().kind, 'world-fetched');
});

test('MT6: a save in place keeps naming the tile the world was made in when another tile saves it', () => {
  const tb = { uri: 'at://did:plc:t/ing.dasl.masl/thunderbird', cid: 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaa' };
  const md = { uri: 'at://did:plc:t/ing.dasl.masl/mandala', cid: 'bafyreibbbbbbbbbbbbbbbbbbbbbbbb' };
  assert.deepEqual(keptTile({ tileRef: tb }, md), tb, 'a Thunderbird world saved from a Mandala session stays Thunderbird\'s');
  assert.deepEqual(keptTile({ tileRef: { ...tb, cid: 'bafyreioldoldoldoldoldoldoldold' } }, tb), tb, 'the same tile: its newest version');
  assert.deepEqual(keptTile(null, md), md, 'a new world: the tile running');
  const r = readWorldRecord({ title: 'X', size: { x: 16, y: 16, z: 16 }, world: { ref: { $link: 'bafkreiaaaaaaaaaaaaaaaaaaaaaaaa' }, size: 10 }, tile: tb });
  assert.deepEqual(r.world.tileRef, tb);
});
