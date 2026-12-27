// The picture of an Atmochi room for Dango Blocks' frame (src/room-picture.js; claude/dango-blocks-plan.md, DG23, DG30).
import test from 'node:test';
import assert from 'node:assert/strict';
import { isAtmochiTile, createRoomPictures, inTime } from '../src/room-picture.js';
import { PET_TILE } from '../src/config.js';
import { rawCid } from '../src/tables/pinned.js';

const DID = 'did:plc:someone';
const png = (w, h, n = 60, last = 0) => { const b = new Uint8Array(n); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); const v = new DataView(b.buffer); v.setUint32(16, w); v.setUint32(20, h); b[n - 1] = last; return b; };
// shaped as the two real ones read on Dec 27 2026 (popcorn tea's and Proto's)
const tile = (cid, o = {}, createdAt = '2026-12-26T19:54:40.796Z') => ({ $type: 'ing.dasl.masl', createdAt, tile: { name: 'Proto the Partypuff', short_name: 'Proto',
  description: 'An Atmochi: a virtual pet. Tap Proto to say hi, or visit its room at atmochi.pet.', categories: ['games', 'entertainment'],
  screenshots: [{ src: '/banner.png', label: 'Proto in its room' }],
  resources: Object.fromEntries(PET_TILE.picture.files.map((f) => [f, { src: { $type: 'blob', ref: { $link: f === '/banner.png' ? cid : 'bafkreiother' }, mimeType: 'image/png', size: 60 } }])), ...o } });

function world({ pages, cut = null, blobs = new Map(), hiddenAccounts = [], hiddenTiles = [] }) {
  const asked = [];
  const resolver = {
    account: async () => ({ pds: 'https://pds.example.com' }),
    async listTiles(did, cursor) { asked.push(['list', did, cursor]); const i = cursor ? Number(cursor) : 0; return { records: pages[i] || [], cursor: i + 1 < pages.length ? String(i + 1) : null }; },
    async tileRecord(did, rkey) { asked.push(['tile', did, rkey]); const r = pages.flat().find((x) => x.rkey === rkey); if (!r) throw new Error('not found'); return r; },
  };
  const moderation = { isAccountHidden: async (d) => hiddenAccounts.includes(d), isHidden: async (d, k) => hiddenTiles.includes(k) };
  const fetchImpl = async (url) => { asked.push(['blob', String(url)]); const b = blobs.get(new URL(url).searchParams.get('cid')); return b ? new Response(b) : new Response('', { status: 400 }); };
  return { asked, pictures: createRoomPictures({ resolver, moderation, cut, fetchImpl }) };
}

test('an Atmochi tile is known by its files, its description and its picture’s words together, never by its name', () => {
  assert.ok(isAtmochiTile(tile('c')));
  assert.ok(isAtmochiTile(tile('c', { name: 'Renamed' })));
  const files = tile('c').tile.resources, { '/banner.png': _, ...noPicture } = files, { '/tile.css': __, ...noCss } = files;
  for (const o of [{ description: 'A pet' }, { description: undefined }, { screenshots: [] }, { screenshots: undefined }, { screenshots: [{ src: '/banner.png', label: 'A mixtape' }] },
    { screenshots: [{ src: '/other.png', label: 'Proto in its room' }] }, { resources: noPicture }, { resources: noCss }, { resources: 'x' }]) assert.ok(!isAtmochiTile(tile('c', o)), JSON.stringify(o));
  for (const v of [null, {}, { tile: {} }]) assert.ok(!isAtmochiTile(v));
});

test('the picture: found however old the tile’s place in the list is, checked against its record, handed over as bytes', async () => {
  const pic = png(600, 450), cid = await rawCid(pic);
  const other = { rkey: 'z', value: tile('x', { description: 'A mixtape' }) };
  const { pictures, asked } = world({ pages: [[other], [other], [{ rkey: 'old', value: tile(cid) }]], blobs: new Map([[cid, pic]]) });
  assert.deepEqual(new Uint8Array((await pictures.of(DID)).bytes), pic);
  assert.equal(asked.filter((a) => a[0] === 'list').length, 3);
  assert.ok(asked.every((a) => !JSON.stringify(a).includes('at:space')));
});

test('Atmochi rewrites its tile: the next look reads the record again and gets the new picture', async () => {
  const a = png(600, 450), b = png(600, 450, 60, 9), ca = await rawCid(a), cb = await rawCid(b);
  const pages = [[{ rkey: 'k', value: tile(ca) }]];
  const { pictures, asked } = world({ pages, blobs: new Map([[ca, a], [cb, b]]) });
  await pictures.of(DID);
  pages[0][0].value = tile(cb);
  assert.deepEqual(new Uint8Array((await pictures.of(DID)).bytes), b);
  assert.equal(asked.filter((x) => x[0] === 'list').length, 1, 'its address is remembered');
  pages[0] = [];
  assert.equal(await pictures.of(DID), null, 'deleted since');
});

test('two of them: the one Atmochi wrote last; asked twice at once: read once', async () => {
  const a = png(600, 450), b = png(600, 450, 60, 9), ca = await rawCid(a), cb = await rawCid(b);
  const { pictures, asked } = world({ pages: [[{ rkey: 'new', value: tile(ca, {}, '2026-12-01T00:00:00Z') }, { rkey: 'old', value: tile(cb, {}, '2026-12-20T00:00:00Z') }]], blobs: new Map([[ca, a], [cb, b]]) });
  const [x, y] = await Promise.all([pictures.of(DID), pictures.of(DID)]);
  assert.deepEqual(new Uint8Array(x.bytes), b); assert.equal(x, y);
  assert.equal(asked.filter((q) => q[0] === 'blob').length, 1);
});

test('no picture, and never an error: no tile, hidden, gone, changed, too big, or not a picture', async () => {
  const pic = png(600, 450), cid = await rawCid(pic);
  const one = [[{ rkey: 'k', value: tile(cid) }]], blobs = new Map([[cid, pic]]);
  const none = async (o) => assert.equal(await world(o).pictures.of(DID), null);
  assert.ok(await world({ pages: one, blobs }).pictures.of(DID), 'control');
  await none({ pages: [[]] });
  await none({ pages: one, blobs, hiddenAccounts: [DID] });
  await none({ pages: one, blobs, hiddenTiles: ['k'] });
  await none({ pages: one });
  await none({ pages: one, blobs: new Map([[cid, png(600, 450, 60, 1)]]) });
  for (const bad of [png(600, 450, PET_TILE.picture.maxBytes + 1), png(5000, 10), new Uint8Array(60).fill(7)]) {
    const c = await rawCid(bad); await none({ pages: [[{ rkey: 'k', value: tile(c) }]], blobs: new Map([[c, bad]]) });
  }
  const broken = createRoomPictures({ resolver: { listTiles: async () => { throw new Error('down'); } }, moderation: { isAccountHidden: async () => false } });
  assert.equal(await broken.of(DID), null);
});

test('only the room out of Atmochi’s wide card; another size, or one that can’t be cut, whole', async () => {
  const { card, room } = PET_TILE.picture;
  assert.equal(room.width / room.height, 4 / 3, 'the frame’s shape, so nothing more is trimmed');
  assert.ok(room.x + room.width <= card.width && room.y + room.height <= card.height);
  const run = async (pic, cut) => { const c = await rawCid(pic); return new Uint8Array((await world({ pages: [[{ rkey: 'k', value: tile(c) }]], blobs: new Map([[c, pic]]), cut }).pictures.of(DID)).bytes); };
  const wide = png(card.width, card.height), other = png(600, 450), asked = [];
  const cut = async (b, box) => { asked.push(box); return new Uint8Array([1, 2]); };
  assert.deepEqual(await run(wide, cut), new Uint8Array([1, 2])); assert.deepEqual(asked, [room]);
  assert.deepEqual(await run(other, cut), other); assert.equal(asked.length, 1);
  assert.deepEqual(await run(wide, async () => { throw new Error('x'); }), wide);
});

test('in time or not at all', async () => {
  assert.equal(await inTime(Promise.resolve(5), 50), 5);
  assert.equal(await inTime(new Promise(() => {}), 10), null);
  assert.equal(await inTime(Promise.reject(new Error('x')), 50), null);
});
