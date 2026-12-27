// room-blocks.test.mjs: Thunderbird Blocks in a Raku room (building together, stage 3; claude/blocks-multiplayer-plan.md,
// BT6, BT10, BT12, BT22, BT26, BT27): the welcome's name, the Builder remembered, saving, the session's gateway trip and
// fetches, the line under the card. No DOM: a tiny stand-in for h() and the dialogs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { roomPlayer, ownerName, createBuilderMemory, readSessionSaved, readWorldUri, welcomeMessage, BLOCKS_DOWN } from '../src/blocks.js';
import { createRoomBlocks } from '../src/room-blocks.js';
import { LICENCES } from '../src/worlds.js';

test('BT6: names from the room, shortened: a handle\'s first part (white), a typed name (grey)', () => {
  assert.deepEqual(roomPlayer({ name: '@sam.bsky.social', verified: true }), { username: 'sam', signedIn: true });
  assert.deepEqual(roomPlayer({ name: 'Ada Lovelace', verified: false }), { username: 'Ada_Lovelace', signedIn: false });
  assert.deepEqual(roomPlayer({ name: 'Zoë 🎈 the builder of worlds', verified: false }), { username: 'Zo_the_builder_o', signedIn: false });
  assert.equal(roomPlayer({ name: '🎈', verified: false }).username, 'Builder');
  assert.equal(roomPlayer(null).username, 'Builder');
  assert.equal(ownerName('robin.berjon.com'), 'robin');
  assert.equal(ownerName('did:plc:abc'), 'its owner');
});

test('BT22: the welcome carries the name, signed in or not, and the Builder; nothing when they\'re missing', () => {
  const w = welcomeMessage({ player: { username: 'sam', signedIn: true }, builder: 3, pack: 'winter' });
  assert.equal(w.action, BLOCKS_DOWN);
  assert.deepEqual(w.payload, { kind: 'welcome', v: 1, host: 'raku', worlds: true, username: 'sam', signedIn: true, builder: 3, pack: 'winter' });
  assert.deepEqual(welcomeMessage({ builder: 9 }).payload, { kind: 'welcome', v: 1, host: 'raku', worlds: true });
});

test('BT12: the Builder picked last, per browser; nonsense ignored', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const m = createBuilderMemory({ storage });
  assert.equal(m.get(), null);
  m.set(4); assert.equal(m.get(), 4);
  m.set(7); m.set('2'); assert.equal(m.get(), 4);
  assert.equal(createBuilderMemory({ storage }).get(), 4, 'a new visit remembers it');
});

test('session-saved and world addresses are checked', () => {
  assert.deepEqual(readWorldUri('at://did:plc:abc/cafe.thunderbird.blocks.world/3n4x'), { uri: 'at://did:plc:abc/cafe.thunderbird.blocks.world/3n4x', did: 'did:plc:abc', rkey: '3n4x' });
  assert.equal(readWorldUri('at://did:plc:abc/ing.dasl.masl/3n4x'), null);
  assert.equal(readWorldUri('https://evil.example/'), null);
  assert.deepEqual(readSessionSaved({ kind: 'session-saved', uri: 'at://did:plc:abc/cafe.thunderbird.blocks.world/3n4x', title: 'Storybook\nCove', who: 'sam', signed: true }),
    { uri: 'at://did:plc:abc/cafe.thunderbird.blocks.world/3n4x', did: 'did:plc:abc', rkey: '3n4x', title: 'Storybook Cove', who: 'sam', signed: true });
  assert.equal(readSessionSaved({ kind: 'session-saved', uri: 'at://did:plc:abc/ing.dasl.masl/x' }), null);
});

// ---- the handler, with stand-ins ----
const SAM = 'did:plc:sam'; const ROBIN = 'did:plc:robin';
const COVE = `at://${SAM}/cafe.thunderbird.blocks.world/cove`;
const HALL = `at://${ROBIN}/cafe.thunderbird.blocks.world/hall`;
const WORLDS = {
  [COVE]: { uri: COVE, did: SAM, rkey: 'cove', name: 'Storybook Cove.cw', title: 'Storybook Cove', license: LICENCES[0].value, handle: 'sam.bsky.social', bytes: new Uint8Array([1, 2]).buffer, gates: { named: true, gateways: [{ id: 'gate-1', box: { min: [1, 1, 1], max: [1, 3, 2] }, axis: 'ns' }], lastGateway: 1 }, pack: 'storybook' },
  [HALL]: { uri: HALL, did: ROBIN, rkey: 'hall', name: 'Hall.cw', title: 'Robin’s Hall', license: LICENCES[3].value, handle: 'robin.berjon.com', bytes: new Uint8Array([3]).buffer, gates: { named: true, gateways: [{ id: 'gate-2', box: { min: [5, 1, 5], max: [5, 3, 6] }, axis: 'ns' }], lastGateway: 2 } },
};
function el(tag, attrs, ...kids) { return { tag, attrs: attrs || {}, kids: kids.flat().filter((k) => k != null), querySelector: () => null, addEventListener() {} }; }
const text = (n) => (typeof n === 'string' ? n : n && n.kids ? n.kids.map(text).join('') : '');
function setup({ accounts = [{ did: SAM, handle: 'sam.bsky.social' }], signposts = {}, people = [{ name: '@sam.bsky.social', verified: true, me: true }], packs = null, gameOf = null } = {}) {
  const sent = [], extras = [], tabs = [], dialogs = [], saverCalls = [];
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  let onSaved = null;
  const saver = {
    open: false,
    opened(i) { saverCalls.push(['opened', i && i.uri, i && i.name]); },
    request(f) { saverCalls.push(['request', f.world.name]); },
    async saveQuietly(found, account) { saverCalls.push(['quietly', account && account.did]); if (!account) return null; onSaved({ ...WORLDS[COVE], uri: COVE, title: 'Storybook Cove' }); return { uri: COVE }; },
    dispose() {},
  };
  const rb = createRoomBlocks({
    auth: { list: () => accounts, current: () => accounts[0] || null },
    packs: packs || { get: () => 'storybook', set() {} },
    gameOf: gameOf || (() => 'thunderbird'),
    builders: createBuilderMemory({ storage }),
    h: el,
    openDialog: (host, o) => { const d = { body: { replaceChildren: (...k) => { d.kids = k; }, querySelector: () => ({ focus() {} }) }, closed: false, close() { if (!d.closed) { d.closed = true; o.onClose?.(); } } }; dialogs.push(d); return d; },
    makeSaver: (o) => { onSaved = o.onSaved; return saver; },
    openGate: () => ({ take: () => true }),
    loadWorld: async (did, rkey) => { const w = Object.values(WORLDS).find((x) => x.did === did && x.rkey === rkey); if (!w) throw new Error('nope'); return { info: { ...w } }; },
    isHidden: async () => false,
    lookUp: async (did, key) => signposts[`${did} ${key}`] || { state: 'dormant', doors: [] },
    arrivalIn: async (info, entrance) => ({ arrive: entrance === 'gate-2' ? { box: { min: [5, 1, 5], max: [5, 3, 6] }, axis: 'ns' } : null }),
    openTab: (uri) => { tabs.push(uri); return {}; },
    wayUri: (did, key) => `raku:way/${did}/${key}`,
    myWorlds: async () => ({ private: [], shared: [], public: [{ uri: COVE, title: 'Storybook Cove' }] }),
    readLink: async () => null,
  });
  const tile = { uri: 'at://did:plc:tb/ing.dasl.masl/blocks', cid: 'bafytile', send: (action, payload) => { sent.push({ action, payload }); return true; }, setExtra: (n) => { extras.push(n); return true; } };
  const ctx = { people: () => people, host: {} };
  const say = (payload) => rb.fromTile(tile, payload, ctx);
  const kinds = () => sent.map((m) => m.payload.kind);
  return { rb, say, sent, extras, tabs, dialogs, saverCalls, kinds, store };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

test('hello: the welcome at once, with the room name and the Builder; then "Open a world…" under the card', () => {
  const t = setup();
  t.say({ kind: 'builder-picked', builder: 5 });
  t.say({ kind: 'hello', v: 1 });
  assert.deepEqual(t.sent[0].payload, { kind: 'welcome', v: 1, host: 'raku', worlds: true, username: 'sam', signedIn: true, builder: 5, pack: 'storybook' });
  assert.equal(t.sent[0].payload.world, undefined, 'BT27: no world, Soria Moria');
  const line = t.extras.at(-1);
  assert.equal(text(line[0]), 'Open a world…');
  assert.equal(line[0].attrs.disabled, false);
});

test('BT27: "Open a world…" greys while the copy is in a session', () => {
  const t = setup();
  t.say({ kind: 'hello', v: 1 });
  t.say({ kind: 'session-state', in: true });
  assert.equal(t.extras.at(-1)[0].attrs.disabled, true);
  t.say({ kind: 'session-state', in: false });
  assert.equal(t.extras.at(-1)[0].attrs.disabled, false);
});

test('BT26: "Sam saved Storybook Cove · Open in a tab" under the card, opening the world in a new tab', () => {
  const t = setup();
  t.say({ kind: 'hello', v: 1 });
  t.say({ kind: 'session-saved', uri: COVE, title: 'Storybook Cove', who: 'sam', signed: true });
  const line = t.extras.at(-1);
  assert.equal(text(line[1]), 'sam saved Storybook Cove · Open in a tab');
  line[1].kids[1].attrs.onclick();
  assert.deepEqual(t.tabs, [COVE]);
  t.say({ kind: 'session-saved', uri: 'at://did:plc:x/ing.dasl.masl/tile', title: 'x' });
  assert.equal(t.extras.length, 2, 'a link that isn\'t a world is ignored');
});

test('saving in a session: the sheet is told whose world it is (the tile\'s uri), then world-recorded says in place', async () => {
  const t = setup();
  t.say({ kind: 'hello', v: 1 });
  t.say({ kind: 'world-saved', uri: COVE, name: 'together-save.cw', bytes: new Uint8Array([0x1f, 0x8b, 8, 0]).buffer, size: { x: 16, y: 16, z: 16 }, gateways: [] });
  await tick();
  assert.deepEqual(t.saverCalls.slice(0, 2), [['opened', COVE, 'together-save.cw'], ['request', 'together-save.cw']]);
});

test('Save and join: save-world, the record written in place, saved-quietly ok; not your world: ok false', async () => {
  const t = setup();
  t.say({ kind: 'hello', v: 1 });
  // the world opened with "Open a world…" first (your own)
  t.rb.tiles.get('at://did:plc:tb/ing.dasl.masl/blocks').worldOpen = { ...WORLDS[COVE] };
  t.say({ kind: 'save-quietly' });
  await tick();
  assert.equal(t.kinds().at(-1), 'save-world');
  t.say({ kind: 'world-saved', name: 'Storybook Cove.cw', bytes: new Uint8Array([0x1f, 0x8b, 8, 0]).buffer, size: { x: 16, y: 16, z: 16 }, gateways: [] });
  await tick(); await tick();
  assert.deepEqual(t.sent.slice(-2).map((m) => m.payload), [{ kind: 'world-recorded', uri: COVE, title: 'Storybook Cove', inPlace: true }, { kind: 'saved-quietly', ok: true }]);
  const u = setup({ accounts: [] });
  u.say({ kind: 'hello', v: 1 });
  u.say({ kind: 'save-quietly' });
  await tick();
  assert.deepEqual(u.sent.at(-1).payload, { kind: 'saved-quietly', ok: false });
});

test('BT10: the owner\'s walk: a world → session-trip with the gateway arrived through; a tile → the note and a tab', async () => {
  const sp = { [`${SAM} cove.gate-1`]: { state: 'open', doors: [{ world: HALL, entrance: 'gate-2' }] } };
  const t = setup({ signposts: sp });
  t.say({ kind: 'hello', v: 1 });
  t.say({ kind: 'gateway-entered', box: { min: [1, 1, 1], max: [1, 3, 2] }, axis: 'ns', changed: false, session: true, uri: COVE });
  for (let i = 0; i < 5; i++) await tick();
  assert.deepEqual(t.sent.at(-1).payload, { kind: 'session-trip', uri: HALL, name: 'Robin’s Hall', arrive: { box: { min: [5, 1, 5], max: [5, 3, 6] }, axis: 'ns' } });
  const tileSp = { [`${SAM} cove.gate-1`]: { state: 'open', doors: [{ tile: 'at://did:plc:m/ing.dasl.masl/maze' }] } };
  const u = setup({ signposts: tileSp });
  u.say({ kind: 'hello', v: 1 });
  u.say({ kind: 'gateway-entered', box: { min: [1, 1, 1], max: [1, 3, 2] }, axis: 'ns', changed: false, session: true, uri: COVE });
  for (let i = 0; i < 5; i++) await tick();
  assert.deepEqual(u.sent.at(-1).payload, { kind: 'note', text: 'This gateway leads to another tile: it opens in a Raku tab.' });
  assert.deepEqual(u.tabs, [`raku:way/${SAM}/cove.gate-1`]);
  const v = setup();
  v.say({ kind: 'hello', v: 1 });
  v.say({ kind: 'gateway-entered', box: { min: [1, 1, 1], max: [1, 3, 2] }, axis: 'ns', changed: false, session: true, uri: COVE });
  for (let i = 0; i < 5; i++) await tick();
  assert.deepEqual(v.sent.at(-1).payload, { kind: 'note', text: "This doesn't lead anywhere yet." });
  v.say({ kind: 'gateway-entered', box: { min: [1, 1, 1], max: [1, 3, 2] }, axis: 'ns', changed: false });
  assert.deepEqual(v.sent.at(-1).payload, { kind: 'note', text: 'Open this world in a Raku tab to travel through its gateways.' });
});

test('BT10: a changed world asks first (Save and go / Go without saving / Stay); Stay steps out', async () => {
  const sp = { [`${SAM} cove.gate-1`]: { state: 'open', doors: [{ world: HALL, entrance: 'gate-2' }] } };
  const t = setup({ signposts: sp });
  t.say({ kind: 'hello', v: 1 });
  t.say({ kind: 'gateway-entered', box: { min: [1, 1, 1], max: [1, 3, 2] }, axis: 'ns', changed: true, session: true, uri: COVE });
  for (let i = 0; i < 5; i++) await tick();
  const d = t.dialogs.at(-1);
  assert.match(text(d.kids[1]), /Save it before everyone goes\?/);
  assert.deepEqual(d.kids[2].kids.map(text), ['Save and go', 'Go without saving', 'Stay']);
  d.kids[2].kids[2].attrs.onclick();
  for (let i = 0; i < 3; i++) await tick();
  assert.equal(t.sent.at(-1).payload.kind, 'step-out');
});

test('world-fetch: the world for this copy; an all-rights-reserved world whose owner isn\'t here gets the note', async () => {
  const t = setup();
  t.say({ kind: 'hello', v: 1 });
  t.say({ kind: 'world-fetch', uri: HALL });
  await tick(); await tick();
  const m = t.sent.at(-1).payload;
  assert.equal(m.kind, 'world-fetched');
  assert.equal(m.uri, HALL);
  assert.equal(m.note, 'You can build here, but only robin can save this world.');
  const u = setup({ people: [{ name: '@sam.bsky.social', verified: true, me: true }, { name: '@robin.berjon.com', verified: true }] });
  u.say({ kind: 'hello', v: 1 });
  u.say({ kind: 'world-fetch', uri: HALL });
  await tick(); await tick();
  assert.equal(u.sent.at(-1).payload.note, undefined, 'its owner is in the room');
  u.say({ kind: 'world-fetch', uri: COVE });
  await tick(); await tick();
  assert.equal(u.sent.at(-1).payload.note, undefined, 'CC0: anyone may save a copy');
  u.say({ kind: 'world-fetch', uri: 'at://did:plc:none/cafe.thunderbird.blocks.world/gone' });
  await tick(); await tick();
  assert.deepEqual(u.sent.at(-1).payload, { kind: 'world-fetch-failed', uri: 'at://did:plc:none/cafe.thunderbird.blocks.world/gone' });
});

test('the pack remembered for the game this tile is: known at once, or read from its record; too slow: the game’s own default', async () => {
  const kept = [], packs = { get: (g) => ({ mandala: 'mandala', dango: 'dango-mint' })[g] || null, set: (g, p) => kept.push([g, p]) };
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const run = async (gameOf, ms) => { const t = setup({ packs, gameOf }); t.say({ kind: 'hello', v: 1 }); await wait(ms); return { t, w: t.sent[0] && t.sent[0].payload }; };
  assert.equal((await run(() => 'mandala', 0)).w.pack, 'mandala');
  const late = await run(() => new Promise((r) => setTimeout(() => r('dango'), 30)), 60);
  assert.equal(late.w.pack, 'dango-mint');
  late.t.say({ kind: 'pack-chosen', pack: 'winter' }); await wait(50);
  assert.deepEqual(kept, [['dango', 'winter']]);
  assert.equal((await run(async () => { throw new Error('x'); }, 5)).w.pack, undefined);
  const never = await run(() => new Promise(() => {}), 450);
  assert.ok(never.w && !('pack' in never.w), 'welcomed inside the 0.6 s all the same');
});
