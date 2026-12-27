// The pet that comes along in Dango Blocks (src/companion.js; claude/dango-blocks-plan.md, stage 4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { isPetTile, petTileCarries, roomSlots, petMessage, findHome, findHomes, createPetMemory, readPetSwitched, gatherCompanion, PET_NOTES } from '../src/companion.js';
import { PET_TILE, WORLDS } from '../src/config.js';
import { welcomeMessage, packName } from '../src/blocks.js';
import { worldLoadMessage } from '../src/portals.js';
import { readWorldSaved, readWorldRecord, worldRecord, petTileRef, recipeLine } from '../src/worlds.js';
import { worldRefRecord } from '../src/private-worlds.js';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const lexicon = read('./fixtures/cafe.thunderbird.blocks.world.json');
const [CAFE, TESTS] = PET_TILE.accounts;
const manifest = { resources: { '/': {}, '/dango-gen.js': {} } };
const png = (w, hgt) => { const b = new Uint8Array(60); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, hgt); return b; };

test('only Dango Blocks, from the accounts that publish it, is handed a pet', () => {
  assert.ok(isPetTile(CAFE, manifest));
  assert.ok(isPetTile(TESTS, manifest), 'a test copy');
  assert.ok(!isPetTile('did:plc:someoneelse', manifest), 'the same files published by anyone else');
  assert.ok(!isPetTile(CAFE, { resources: { '/': {} } }), 'another tile of the same account');
  for (const m of [null, undefined, {}, { resources: 'x' }]) assert.ok(!isPetTile(CAFE, m));
  assert.ok(petTileCarries(WORLDS.tile), 'Thunderbird Blocks');
  assert.equal(PET_TILE.carries.length, 2);
  assert.ok(!petTileCarries('at://did:plc:x/ing.dasl.masl/y'));
});

test("the room's places joined to the pet's inventory by id; anything that doesn't join is left out", () => {
  const inventory = [{ id: 'a', item: 'tv', variant: 'lavender' }, { id: 'b', item: 'mug' }, { id: 'c' }, null];
  const room = { slots: [{ slot: 'floor-left', owned: 'a' }, { slot: 'desk-1', owned: 'b' }, { slot: 'x', owned: 'c' }, { slot: 'y', owned: 'zz' }, { owned: 'a' }, null] };
  assert.deepEqual(roomSlots(room, inventory), [{ place: 'floor-left', item: 'tv', variant: 'lavender' }, { place: 'desk-1', item: 'mug' }]);
  assert.deepEqual(roomSlots(null, inventory), []);
  assert.deepEqual(roomSlots(room, 'none'), []);
  assert.equal(roomSlots({ slots: Array(200).fill({ slot: 's', owned: 'a' }) }, inventory).length, 64);
});

test('the pet as the tile takes it, from its records alone (the picture of the room comes with gatherCompanion)', () => {
  const v = { name: 'popcorn tea', color: 'ink', hatchedAt: '2026-11-23T15:39:06.585Z', inventory: [], spriteSheet: { columns: 3, rows: 4, frameWidth: 24, frameHeight: 24, animationSpeed: 200, look: 'x' } };
  const m = petMessage(v, png(72, 96), null);
  assert.deepEqual({ ...m, sheet: { ...m.sheet, bytes: m.sheet.bytes.byteLength } }, { name: 'popcorn tea', color: 'ink', hatchedAt: '2026-11-23T15:39:06.585Z',
    sheet: { bytes: 60, columns: 3, rows: 4, frameWidth: 24, frameHeight: 24, animationSpeed: 200 }, room: { slots: [] } });
  assert.ok(!('picture' in m));
  assert.equal(petMessage(v, png(10, 10), null), null, 'a sheet that does not fit its layout');
  assert.equal(petMessage(v, new Uint8Array(60), null), null, 'not a PNG');
});

test('the saved home: the marked world saved last, public or private; pages read to the end', async () => {
  const w = (rkey, o) => ({ uri: `at://d/${WORLDS.collection}/${rkey}`, value: { createdAt: '2026-12-01T00:00:00Z', ...o } });
  const pages = { null: { records: [w('new', {}), w('odd', { home: 'yes' })], cursor: 'p2' }, p2: { records: [w('old', { home: true, updatedAt: '2026-12-20T00:00:00Z' }), w('older', { home: true, updatedAt: '2026-12-10T00:00:00Z' })], cursor: null } };
  const publicPage = async (c) => pages[c];
  assert.deepEqual(await findHome({ publicPage }), { uri: `at://d/${WORLDS.collection}/old` });
  assert.deepEqual(await findHome({ publicPage, privates: [{ uri: 'at:space/p', home: true, updatedAt: '2026-12-21T00:00:00Z' }, { uri: 'q', home: false, updatedAt: '2027-01-01T00:00:00Z' }] }), { uri: 'at:space/p', private: true });
  assert.equal(await findHome({ publicPage: async () => ({ records: [w('a', {})], cursor: null }) }), null);
  let n = 0; await findHome({ publicPage: async () => { n++; return { records: [w('a', {})], cursor: 'more' }; } });
  assert.equal(n, PET_TILE.homePages, 'and no further');
});

test('what the tile is handed: the pet and the home; plain notes when something could not be read; never a hang', async () => {
  const pet = { name: 'p' }, home = { uri: 'h' }, no = async () => { throw new Error('x'); };
  assert.deepEqual(await gatherCompanion({ did: 'd', readPet: async () => pet, readHome: async () => home }), { did: 'd', pet, home, note: null });
  assert.deepEqual(await gatherCompanion({ did: 'd', readPet: async () => null, readHome: async () => home }), { did: 'd', pet: null, home: null, note: null }, 'no pet: the tea room');
  assert.equal((await gatherCompanion({ did: 'd', readPet: no, readHome: no })).note, PET_NOTES.pet);
  assert.deepEqual(await gatherCompanion({ did: 'd', readPet: async () => pet, readHome: no }), { did: 'd', pet, home: null, note: PET_NOTES.home });
  assert.deepEqual(await gatherCompanion({ did: 'd', readPet: async () => pet }), { did: 'd', pet, home: null, note: null }, 'a world was named: no looking');
  assert.equal((await gatherCompanion({ did: 'd', readPet: () => new Promise(() => {}), waitMs: 20 })).note, PET_NOTES.pet);
});

test('the picture of the room comes with the pet; without one, late or broken, the pet comes all the same and nothing is said', async () => {
  const pet = { name: 'p' }, picture = { bytes: new ArrayBuffer(3) }, readPet = async () => pet;
  const got = await gatherCompanion({ did: 'd', readPet, readPicture: async () => picture });
  assert.deepEqual(got, { did: 'd', pet: { name: 'p', picture }, home: null, note: null });
  assert.ok(!('picture' in pet), 'what was read is not changed');
  const began = Date.now();
  for (const readPicture of [async () => null, async () => { throw new Error('x'); }, () => { throw new Error('x'); }, () => new Promise(() => {})]) {
    assert.deepEqual(await gatherCompanion({ did: 'd', readPet, readPicture, pictureMs: 20 }), { did: 'd', pet, home: null, note: null });
  }
  assert.ok(Date.now() - began < 1000, 'a picture that never comes holds the tile up only that long');
  assert.equal((await gatherCompanion({ did: 'd', readPet: async () => null, readPicture: async () => picture })).pet, null, 'no pet: no picture either');
  const t = Date.now();
  assert.deepEqual(await gatherCompanion({ did: 'd', readPet, readPicture: () => new Promise(() => {}), waitMs: 30, pictureMs: 5000 }), { did: 'd', pet, home: null, note: null });
  assert.ok(Date.now() - t < 1000, 'never past the pet’s own waitMs');
});

test('"Character in tiles" Off: the owner’s words, with the pet’s name', () => {
  assert.equal(PET_NOTES.off('popcorn tea'), 'popcorn tea stayed home: “Character in tiles” is Off. To bring it along, choose Atmochi in the account menu.');
  assert.match(PET_NOTES.off(null), /^Your pet stayed home/);
});

test('every world marked as home, the one that opens first (My worlds marks that one)', async () => {
  const publicPage = async () => ({ records: [{ uri: 'a', value: { home: true, title: 'A', createdAt: '2026-12-01T00:00:00Z' } }, { uri: 'b', value: { title: 'B', createdAt: '2026-12-09T00:00:00Z' } }], cursor: null });
  const privates = [{ uri: 'p', home: true, title: 'P', updatedAt: '2026-12-05T00:00:00Z' }];
  const all = await findHomes({ publicPage, privates });
  assert.deepEqual(all.map((x) => [x.uri, x.title, !!x.private]), [['p', 'P', true], ['a', 'A', false]]);
  assert.deepEqual(await findHome({ publicPage, privates }), { uri: 'p', private: true });
  assert.deepEqual(await findHomes({ publicPage: async () => ({ records: [], cursor: null }) }), []);
});

test("the pet's switch, in this browser (DG21)", () => {
  const kept = new Map(), storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  const m = createPetMemory({ storage });
  assert.equal(m.on, true); m.set(false); assert.equal(m.on, false); assert.equal(createPetMemory({ storage }).on, false, 'next time too');
  m.set(true); assert.equal(m.on, true); assert.equal(kept.size, 0);
  const none = createPetMemory(); none.set(false); assert.equal(none.on, false);
  assert.equal(readPetSwitched({ kind: 'pet-switched', on: false }), false);
  for (const p of [null, { kind: 'pet-switched' }, { kind: 'pet-switched', on: 'no' }, { kind: 'x', on: true }]) assert.equal(readPetSwitched(p), null);
});

test('the welcome and world-load: pet, petOn only when off, home only when it is', () => {
  const pet = { name: 'p' }, world = { name: 'w.cw', bytes: new ArrayBuffer(2) };
  const p = welcomeMessage({ pet, petOn: false, world: { ...world, home: true } }).payload;
  assert.equal(p.pet, pet); assert.equal(p.petOn, false); assert.equal(p.world.home, true);
  const q = welcomeMessage({ pet, world }).payload;
  assert.ok(!('petOn' in q) && !('home' in q.world));
  assert.ok(!('pet' in welcomeMessage({ petOn: false }).payload) && !('petOn' in welcomeMessage({ petOn: false }).payload));
  assert.equal(worldLoadMessage({ ...world, home: true }).payload.home, true);
  const picture = { bytes: new ArrayBuffer(1) };                // DG30: the room of whoever's home it is
  assert.equal(welcomeMessage({ world: { ...world, picture } }).payload.world.picture, picture);
  assert.equal(worldLoadMessage({ ...world, picture }).payload.picture, picture);
  for (const none of [null, undefined, {}]) {
    assert.ok(!('picture' in welcomeMessage({ world: { ...world, picture: none } }).payload.world));
    assert.ok(!('picture' in worldLoadMessage({ ...world, picture: none }).payload));
  }
  assert.ok(!('home' in worldLoadMessage(world).payload));
});

test('home in the record: written after the recipe, read back, copied to a private entry; the eight colours are packs', () => {
  const args = { title: 'Home of popcorn tea', world: { $type: 'blob', ref: { $link: 'bafkreiaaaaaaaaaaaaaaaaaaaaaaaaa' }, mimeType: 'application/gzip', size: 9 }, size: { x: 192, y: 64, z: 192 },
    license: WORLDS.collection, createdAt: '2026-12-27T00:00:00.000Z', pack: 'dango-ink', recipe: { generator: 'dango', version: 1, seed: 7, choices: { land: 'meadow', colour: 'ink' } } };
  const r = worldRecord({ ...args, home: true });
  assert.equal(r.home, true);
  for (const k of Object.keys(r)) if (k !== '$type') assert.ok(lexicon.defs.main.record.properties[k], k);
  assert.ok(!('home' in worldRecord(args)));
  assert.equal(readWorldRecord(r).world.home, true);
  assert.equal(readWorldRecord({ ...r, home: 'yes' }).world.home, false);
  assert.equal(worldRefRecord({ uri: 'u', record: r, createdAt: 'c' }).home, true);
  assert.ok(!('home' in worldRefRecord({ uri: 'u', record: worldRecord(args), createdAt: 'c' })));
  const b = new Uint8Array(8); b[0] = 0x1f; b[1] = 0x8b;
  const m = { kind: 'world-saved', name: 'x.cw', bytes: b, size: { x: 1, y: 1, z: 1 } };
  assert.equal(readWorldSaved({ ...m, home: true }).world.home, true);
  assert.equal(readWorldSaved(m).world.home, false);
  const dango = lexicon.defs.builtInPack.properties.name.knownValues.filter((n) => n.startsWith('dango-'));
  assert.equal(dango.length, 8); for (const n of dango) assert.equal(packName(n), n);
});

test("a rolled Dango world's line in the tile's own words, every land and colour", () => {
  const all = read('./fixtures/dango-v1-titles.json');
  assert.equal(all.length, 24);
  for (const { recipe, title } of all) assert.equal(recipeLine(recipe), title);
  assert.equal(recipeLine({ generator: 'dango', version: 2, seed: 5 }), 'Rolled by dango v2 · seed 5');
});

// a small .cw: x*y*z blocks
function cw(blocks) {
  const enc = new TextEncoder(), out = [];
  const nm = (n) => { const b = enc.encode(n); out.push(0, b.length, ...b); };
  out.push(10); nm('ClassicWorld');
  for (const [k, v] of [['X', blocks.length], ['Y', 1], ['Z', 1]]) { out.push(2); nm(k); out.push(v >> 8, v & 255); }
  out.push(7); nm('BlockArray'); out.push(0, 0, 0, blocks.length, ...blocks); out.push(0);
  return new Uint8Array(gzipSync(Uint8Array.from(out)));
}
test('the tile a save in Dango Blocks names: another tile keeps its world until it holds Dango furniture; a home is Dango\'s', async () => {
  const dango = { uri: 'at://a/ing.dasl.masl/dango', cid: 'c1' }, tb = { uri: WORLDS.tile, cid: 'c2' };
  assert.equal(await petTileRef({ tileRef: tb }, dango, cw([1, 2, 66, 99])), tb);
  assert.equal(await petTileRef({ tileRef: tb }, dango, cw([1, 2, 150])), dango, 'a mug has no picture in Thunderbird Blocks');
  assert.equal(await petTileRef({ tileRef: { uri: 'at://a/ing.dasl.masl/testcopy', cid: 'c' }, home: true }, dango, cw([1])), dango, 'a home saved in a test copy');
  assert.equal(await petTileRef(null, dango, cw([1])), dango, 'a new world');
  assert.equal(await petTileRef({ tileRef: tb }, dango, new Uint8Array(4)), tb, 'unreadable: as before');
});
