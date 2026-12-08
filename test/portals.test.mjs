// Portals between block worlds (Thunderbird Blocks round 9): src/portals.js. The test worlds and expected.json are the
// tile's own (thunderbird-blocks\build\portal_worlds.py's output, copied as they are), so Raku and the tile group panes
// the same way (G2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { readCw, findGateways, paneKinds, readGatewayList, readNamedGateways, nameGateways, gatewayAt, gatewayName,
  gateSignpostKey, readGatewayEntered, noteMessage, stepOutMessage, worldLoadMessage, boxesTouch, NOTES, MAX_GATEWAYS } from '../src/portals.js';

const DIR = new URL('./fixtures/portal-worlds/', import.meta.url);
const EXPECTED = JSON.parse(readFileSync(new URL('expected.json', DIR), 'utf8'));
const strip = (gs) => gs.map((g) => ({ box: g.box, axis: g.axis }));

test('every shared test world: Raku finds exactly the gateways expected.json lists, in its order (the tile does too)', async () => {
  assert.equal(readdirSync(DIR).filter((f) => f.endsWith('.cw')).length, Object.keys(EXPECTED).length);
  for (const [name, exp] of Object.entries(EXPECTED)) {
    const cw = await readCw(readFileSync(new URL(`${name}.cw`, DIR)));
    assert.ok(cw, name);
    assert.deepEqual(cw.size, { x: 64, y: 32, z: 64 }, name);
    assert.deepEqual(findGateways(cw), strip(exp.gateways), name);
  }
});

test('which blocks are panes: by name, or both when the world defines neither', () => {
  assert.deepEqual(paneKinds(new Map()), { 67: 'ns', 68: 'we' });
  assert.deepEqual(paneKinds(new Map([[67, 'Portal pane-NS'], [68, 'Portal pane-WE']])), { 67: 'ns', 68: 'we' });
  assert.deepEqual(paneKinds(new Map([[67, 'Ruby']])), {});
  assert.deepEqual(paneKinds(new Map([[67, 'Ruby'], [68, 'Portal pane-WE']])), { 68: 'we' });
});

test('a file that isn\'t a world reads as null', async () => {
  assert.equal(await readCw(new Uint8Array([1, 2, 3])), null);
  assert.equal(await readCw(new Uint8Array([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0])), null);
});

test('a tile\'s list, checked: bad boxes and kinds dropped, the shared order, at most 64', () => {
  const g = (x, axis = 'we') => ({ box: { min: [x, 13, 30], max: [x, 14, 30] }, axis });
  assert.deepEqual(readGatewayList([g(40), g(20), { box: { min: [1, 2], max: [1, 2, 3] }, axis: 'we' }, g(10, 'up'), { box: { min: [5, 5, 5], max: [4, 5, 5] }, axis: 'ns' }]), [g(20), g(40)]);
  assert.equal(readGatewayList(Array.from({ length: 70 }, (_, i) => g(i))).length, MAX_GATEWAYS);
});

test('naming (G2): a world never saved with names: gate-1, gate-2 … in the shared order (the showcase\'s gold gate is gate-1)', () => {
  const found = strip(EXPECTED['two-gates'].gateways);
  const n = nameGateways(found);
  assert.deepEqual(n.gateways.map((g) => g.id), ['gate-1', 'gate-2']);
  assert.equal(n.lastGateway, 2);
  assert.deepEqual(nameGateways(strip(EXPECTED['one-door'].gateways)).gateways.map((g) => g.id), ['gate-1']);
});

test('naming (G2): saved again, an overlapping gateway keeps its name (widened, or moved a block); a new one gets the next number; a removed name is never given again', () => {
  const rec = { gateways: [
    { id: 'gate-1', box: { min: [20, 13, 30], max: [20, 14, 30] }, axis: 'we', label: 'Gold gate' },
    { id: 'gate-2', box: { min: [40, 13, 20], max: [40, 15, 21] }, axis: 'ns' },
    { id: 'gate-3', box: { min: [5, 13, 5], max: [5, 14, 5] }, axis: 'we' }], lastGateway: 3 };
  const before = readNamedGateways(rec);
  const now = [
    { box: { min: [19, 13, 30], max: [21, 15, 30] }, axis: 'we' },      // gate-1 widened
    { box: { min: [41, 13, 20], max: [41, 15, 21] }, axis: 'ns' },      // gate-2 moved a block east
    { box: { min: [50, 13, 50], max: [50, 14, 50] }, axis: 'we' },      // new
  ];                                                                     // gate-3 removed
  const n = nameGateways(now, before);
  const byId = Object.fromEntries(n.gateways.map((g) => [g.id, g]));
  assert.deepEqual(Object.keys(byId).sort(), ['gate-1', 'gate-2', 'gate-4']);
  assert.equal(byId['gate-1'].label, 'Gold gate', 'the label goes with its name');
  assert.deepEqual(byId['gate-4'].box.min, [50, 13, 50], 'the new one is gate-4, not gate-3');
  assert.equal(n.lastGateway, 4);
  // a gateway of the other kind in the same place is a new one
  const flipped = nameGateways([{ box: { min: [20, 13, 30], max: [20, 14, 30] }, axis: 'ns' }], before);
  assert.deepEqual(flipped.gateways.map((g) => g.id), ['gate-4']);
  // lastGateway missing or behind the names: the highest name counts
  assert.equal(readNamedGateways({ gateways: [{ id: 'gate-7', box: rec.gateways[0].box, axis: 'we' }] }).lastGateway, 7);
  // a record with no gateways field is "not named yet"; an empty list is named (all removed)
  assert.equal(readNamedGateways({}).named, false);
  assert.equal(readNamedGateways({ gateways: [], lastGateway: 3 }).named, true);
  assert.deepEqual(nameGateways(now.slice(0, 1), readNamedGateways({ gateways: [], lastGateway: 3 })).gateways.map((g) => g.id), ['gate-4']);
});

test('the gateway walked into, its shown name and its signpost key', () => {
  const named = nameGateways(strip(EXPECTED['two-gates'].gateways)).gateways;
  assert.equal(gatewayAt(named, { min: [40, 13, 20], max: [40, 15, 21] }, 'ns').id, 'gate-2');
  assert.equal(gatewayAt(named, { min: [40, 13, 20], max: [40, 15, 21] }, 'we'), null);
  assert.equal(gatewayName(named[0]), 'Gateway 1');
  assert.equal(gatewayName({ id: 'gate-3', label: 'Gold gate' }), 'Gold gate');
  assert.equal(gateSignpostKey('3n43qygdbls6i', 'gate-1'), '3n43qygdbls6i.gate-1');
  assert.ok(boxesTouch({ min: [1, 1, 1], max: [1, 1, 1] }, { min: [2, 1, 1], max: [2, 1, 1] }, 1));
  assert.ok(!boxesTouch({ min: [1, 1, 1], max: [1, 1, 1] }, { min: [2, 1, 1], max: [2, 1, 1] }, 0));
});

test('gateway-entered read; the messages to the tile', () => {
  const e = readGatewayEntered({ kind: 'gateway-entered', box: { min: [20, 13, 30], max: [20, 14, 30] }, axis: 'we', at: [20, 13, 30], facing: 'north', yaw: 0, changed: true });
  assert.deepEqual(e, { box: { min: [20, 13, 30], max: [20, 14, 30] }, axis: 'we', changed: true, facing: 'north' });
  assert.equal(readGatewayEntered({ kind: 'gateway-entered', box: null, axis: 'we' }), null);
  assert.deepEqual(noteMessage(NOTES.nowhere).payload, { kind: 'note', text: "This doesn't lead anywhere yet." });
  assert.equal(noteMessage('x'.repeat(300)).payload.text.length, 120);
  assert.deepEqual(stepOutMessage(e).payload, { kind: 'step-out', box: e.box, axis: 'we' });
  const bytes = new ArrayBuffer(4);
  assert.deepEqual(worldLoadMessage({ name: 'a.cw', bytes, pack: 'winter', uri: 'at://did:plc:x/cafe.thunderbird.blocks.world/r', arrive: { box: e.box, axis: 'we' } }).payload,
    { kind: 'world-load', name: 'a.cw', bytes, pack: 'winter', uri: 'at://did:plc:x/cafe.thunderbird.blocks.world/r', arrive: { box: e.box, axis: 'we' } });
  assert.deepEqual(worldLoadMessage({ name: 'a.cw', bytes, pack: 'Bad Name', arrive: { box: null } }).payload, { kind: 'world-load', name: 'a.cw', bytes });
});

// ---- step 4: writing names into records, and "Leads to…" ----
import { worldRecord, readWorldSaved } from '../src/worlds.js';
import { gatewayFields, destinationFor } from '../src/gateway-pages.js';
import { coversSignposts, GATEWAY_SIGNPOSTS } from '../src/config.js';

test('a saved world carries the tile\'s gateways; the record writes their names (gateways, lastGateway), labels kept', () => {
  const cw = new Uint8Array([0x1f, 0x8b, 8, 0]);
  const list = [{ box: { min: [40, 13, 20], max: [40, 15, 21] }, axis: 'ns' }, { box: { min: [20, 13, 30], max: [20, 14, 30] }, axis: 'we' }];
  const found = readWorldSaved({ kind: 'world-saved', name: 'a.cw', bytes: cw, size: { x: 64, y: 32, z: 64 }, gateways: list });
  assert.deepEqual(found.world.gateways.map((g) => g.box.min[0]), [20, 40], 'in the shared order');
  const before = readNamedGateways({ gateways: [{ id: 'gate-3', box: list[1].box, axis: 'we', label: 'Front door' }], lastGateway: 3 });
  const gates = nameGateways(found.world.gateways, before);
  const r = worldRecord({ title: 'A', world: {}, size: { x: 64, y: 32, z: 64 }, license: 'x', gates, createdAt: 'now' });
  assert.deepEqual(r.gateways, [{ id: 'gate-3', box: list[1].box, axis: 'we', label: 'Front door' }, { id: 'gate-4', box: list[0].box, axis: 'ns' }]);
  assert.equal(r.lastGateway, 4);
  assert.equal(worldRecord({ title: 'A', world: {}, size: { x: 1, y: 1, z: 1 }, license: 'x', createdAt: 'now' }).gateways, undefined, 'none named: no field');
  assert.deepEqual(gatewayFields(gates), { gateways: r.gateways, lastGateway: 4 });
});

test('"Leads to…": the destination written, and the permission it needs (the "Raku" set since round 9)', () => {
  assert.deepEqual(destinationFor({ worldUri: 'at://did:plc:x/cafe.thunderbird.blocks.world/r', entrance: 'gate-2' }), { world: 'at://did:plc:x/cafe.thunderbird.blocks.world/r', entrance: 'gate-2' });
  assert.deepEqual(destinationFor({ worldUri: 'at://did:plc:x/cafe.thunderbird.blocks.world/r' }), { world: 'at://did:plc:x/cafe.thunderbird.blocks.world/r' }, 'no entrance: the start point');
  assert.deepEqual(destinationFor({ tileUri: 'at://did:plc:x/ing.dasl.masl/t' }), { tile: 'at://did:plc:x/ing.dasl.masl/t' });
  assert.equal(destinationFor({}), null);
  assert.equal(GATEWAY_SIGNPOSTS, 'cafe.thunderbird.way.signpost');
  assert.ok(coversSignposts('atproto include:cafe.thunderbird.authRaku') && !coversSignposts('atproto repo:cafe.thunderbird.blocks.world'));
});
