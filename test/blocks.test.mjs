// Block-building tiles' messages (src/blocks.js; Thunderbird Blocks round 7, R1 and R2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKS_UP, BLOCKS_DOWN, readBlocksMessage, welcomeMessage, answerBlocks } from '../src/blocks.js';

test('the envelope is the loaders\' own, with a neutral name', () => {
  assert.equal(BLOCKS_UP, 'tiles-protocol-up-blocks-payload');
  assert.equal(BLOCKS_DOWN, 'tiles-protocol-down-blocks-payload');
});

test('every blocks message is recognised (so none is logged); anything else is not', () => {
  for (const kind of ['hello', 'world-saved', 'net-open', 'net-send', 'net-close', 'something-new']) {
    assert.deepEqual(readBlocksMessage({ action: BLOCKS_UP, payload: { kind } }), { kind });
  }
  assert.equal(readBlocksMessage({ action: 'tiles-protocol-up-data-payload', payload: { kind: 'hello' } }), null);
  assert.equal(readBlocksMessage({ action: BLOCKS_UP }), null);
  assert.equal(readBlocksMessage({ action: BLOCKS_UP, payload: 'hello' }), null);
  assert.equal(readBlocksMessage({ action: BLOCKS_UP, payload: [] }), null);
  assert.equal(readBlocksMessage({ action: BLOCKS_UP, payload: { kind: 7 } }), null);
  assert.equal(readBlocksMessage(null), null);
});

test('the hello is answered with who Raku is, and (since stage 3, worlds as records) that it keeps worlds', () => {
  assert.deepEqual(answerBlocks({ kind: 'hello', v: 1 }),
    { action: BLOCKS_DOWN, payload: { kind: 'welcome', v: 1, host: 'raku', worlds: true } });
  assert.deepEqual(welcomeMessage({ worlds: false }).payload.worlds, false);
});

test('the rest get no answer (world-saved is offered to the account by app.js; net-* let go for now)', () => {
  for (const kind of ['world-saved', 'net-open', 'net-send', 'net-close', 'something-new']) assert.equal(answerBlocks({ kind }), null);
});

// ---- packs (Thunderbird Blocks round 8, B4: claude/classicube-round8-notes.md) ----
import { packName, readPackChosen, createPackMemory } from '../src/blocks.js';

const fakeStorage = () => { const m = new Map(); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test("a pack's name: short and lower case, as the tile names it; anything else is no name", () => {
  for (const n of ['storybook', 'winter', 'colorado', 'pack-2']) assert.equal(packName(n), n);
  for (const n of ['Winter', '', '-x', 'a b', 'x'.repeat(65), 7, null, undefined, {}]) assert.equal(packName(n), null, String(n));
});

test('pack-chosen is read: a name, or null for a pack of the player\'s own; anything else is let go', () => {
  assert.deepEqual(readPackChosen({ kind: 'pack-chosen', pack: 'winter' }), { pack: 'winter' });
  assert.deepEqual(readPackChosen({ kind: 'pack-chosen', pack: null }), { pack: null });
  assert.equal(readPackChosen({ kind: 'pack-chosen' }), null);
  assert.equal(readPackChosen({ kind: 'pack-chosen', pack: 'Not A Name' }), null);
  assert.equal(readPackChosen({ kind: 'hello' }), null);
  assert.equal(answerBlocks({ kind: 'pack-chosen', pack: 'winter' }), null, 'no answer');
});

test('the chosen pack is kept in this browser and handed back in the welcome; a pack of their own forgets it', () => {
  const s = fakeStorage();
  const mem = createPackMemory({ storage: s });
  assert.equal(mem.get(), null, 'nothing chosen yet');
  mem.set('winter');
  assert.equal(s.m.get('raku-blocks-pack'), 'winter');
  assert.equal(createPackMemory({ storage: s }).get(), 'winter', 'the next load reads it');
  assert.deepEqual(answerBlocks({ kind: 'hello', v: 1 }, { pack: createPackMemory({ storage: s }).get() }),
    { action: BLOCKS_DOWN, payload: { kind: 'welcome', v: 1, host: 'raku', worlds: true, pack: 'winter' } });
  mem.set(null);
  assert.equal(s.m.has('raku-blocks-pack'), false);
  assert.equal(mem.get(), null);
  assert.equal(answerBlocks({ kind: 'hello' }, { pack: mem.get() }).payload.pack, undefined, 'no pack: the tile starts in its own default');
  s.m.set('raku-blocks-pack', 'BAD value');
  assert.equal(mem.get(), null, 'a spoiled value is no pack');
});

test('a browser that keeps nothing (storage refused): remembered for this visit only', () => {
  const refusing = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); } };
  const mem = createPackMemory({ storage: refusing });
  mem.set('winter');
  assert.equal(mem.get(), 'winter');
  assert.equal(createPackMemory({ storage: null }).get(), null);
});

test("the welcome with a world: the world's own pack beside the remembered one (the tile lets the world's win)", () => {
  const bytes = new Uint8Array([0x1f, 0x8b]).buffer;
  assert.deepEqual(welcomeMessage({ world: { name: 'a.cw', bytes, pack: 'winter' }, pack: 'storybook' }).payload,
    { kind: 'welcome', v: 1, host: 'raku', worlds: true, world: { name: 'a.cw', bytes, pack: 'winter' }, pack: 'storybook' });
  assert.deepEqual(welcomeMessage({ world: { name: 'a.cw', bytes, pack: null } }).payload.world, { name: 'a.cw', bytes }, 'a world naming no pack: none sent');
  assert.equal(welcomeMessage({ pack: 'Nope!' }).payload.pack, undefined);
});

test('round 9: the welcome\'s world carries its address and the gateway a traveller arrives through', () => {
  const bytes = new ArrayBuffer(2);
  const box = { min: [20, 13, 30], max: [20, 14, 30] };
  const m = welcomeMessage({ world: { name: 'a.cw', bytes, uri: 'at://did:plc:x/cafe.thunderbird.blocks.world/r', arrive: { box, axis: 'we' } } });
  assert.deepEqual(m.payload.world, { name: 'a.cw', bytes, uri: 'at://did:plc:x/cafe.thunderbird.blocks.world/r', arrive: { box, axis: 'we' } });
  assert.deepEqual(welcomeMessage({ world: { name: 'a.cw', bytes, arrive: null } }).payload.world, { name: 'a.cw', bytes }, 'no arrival: the start point');
});
