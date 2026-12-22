// Sprite games (claude/raku-sprite-games-plan.md, SG1 to SG8): the plain rules in src/sprite-games.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readSpriteGameMessage, statusMessage, spriteMessage, pngSize, spriteSizes, catalogEntry, isCatalog,
  createCompendium, ownSprite, createCharacters, createCharacterChoice, createCharacterNotes, choiceLine, CHARACTER_SOURCES, CHOICES,
  ownPet, peekPet, petCrop, createAnswerBudget, answerHello, answerRequest,
  hostMessage, playerMessage, playerKey, isDid, OFFERS, KIT_VERSION,
} from '../src/sprite-games.js';
import { UP, DOWN } from '../src/renderers.js';
import { SPRITE_GAMES, SIGNIN_PROMISE } from '../src/config.js';
import { rawCid } from '../src/tables/pinned.js';

const COMP = SPRITE_GAMES.compendium.did;
const RPG = 'https://rpg.actor';
const PLAYER = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
const PLAYER_PDS = 'https://pds.fakepds.net';

/** A PNG's first bytes with the given size (enough for pngSize; not a picture a browser would draw). */
function png(width, height, salt = 0) {
  const b = new Uint8Array(40);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 0);
  const put = (i, n) => { b[i] = (n >>> 24) & 255; b[i + 1] = (n >>> 16) & 255; b[i + 2] = (n >>> 8) & 255; b[i + 3] = n & 255; };
  put(16, width); put(20, height);
  b[39] = salt;
  return b;
}
const blob = (cid, size = 10) => ({ $type: 'blob', ref: { $link: cid }, mimeType: 'application/octet-stream', size });

/** A stand-in rpg.actor and a player's server, counting what's asked. */
async function world({ inCatalog = true, playerRecord = true } = {}) {
  const sheet = png(144, 192, 1);
  const own = png(144, 192, 2);
  const sheetCid = await rawCid(sheet);
  const ownCid = await rawCid(own);
  const catalog = {
    schema: 'rpg.actor.sprite-compendium/4',
    records: inCatalog ? [{ did: PLAYER, handle: 'player.test', stale: false,
      sprite: { cid: sheetCid, geometry: { columns: 3, rows: 4, frameWidth: 48, frameHeight: 48, width: 144, height: 192 },
        asset: { cid: sheetCid, path: 'sprites/abc.png', bytes: sheet.length } } }] : [],
  };
  const state = { rev: 'rev1', catalogBytes: new TextEncoder().encode(JSON.stringify(catalog)), sheet, own, sheetCid, ownCid, asked: [] };
  state.catalogCid = await rawCid(state.catalogBytes);
  const record = () => ({ uri: `at://${COMP}/ing.dasl.masl/${SPRITE_GAMES.compendium.rkey}`, cid: `bafyrec${state.rev}`,
    value: { tile: { name: 'rpg.actor Compendium', resources: { '/catalog.json': { src: blob(state.catalogCid) }, '/sprites/abc.png': { src: blob(sheetCid) } } } } });
  const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
  state.fetchImpl = async (url) => {
    const u = new URL(url);
    state.asked.push(`${u.host}${u.pathname}`);
    const q = u.searchParams;
    if (u.origin === RPG && u.pathname.endsWith('getLatestCommit')) return json({ cid: 'bafycommit', rev: state.rev });
    if (u.origin === RPG && u.pathname.endsWith('repo.getRecord')) return json(record());
    if (u.origin === RPG && u.pathname.endsWith('getBlob')) {
      if (q.get('cid') === state.catalogCid) return new Response(state.catalogBytes);
      if (q.get('cid') === sheetCid) return new Response(sheet);
      return new Response('nope', { status: 404 });
    }
    if (u.origin === PLAYER_PDS && u.pathname.endsWith('repo.getRecord')) {
      if (!playerRecord) return json({ error: 'RecordNotFound' }, 400);
      return json({ uri: `at://${PLAYER}/actor.rpg.sprite/self`, cid: 'bafyown',
        value: { spriteSheet: blob(ownCid), width: 144, height: 192, frameWidth: 48, frameHeight: 48, columns: 3, rows: 4 } });
    }
    if (u.origin === PLAYER_PDS && u.pathname.endsWith('getBlob')) return new Response(own);
    return new Response('nope', { status: 404 });
  };
  state.resolver = { async account(did) { return { did, pds: did === COMP ? RPG : PLAYER_PDS }; } };
  return state;
}

test('a game’s messages: the hello (any version from 1: the kit) and the button; anything else is not one (SG7)', () => {
  assert.deepEqual(readSpriteGameMessage({ action: UP, payload: { kind: 'hello', v: 1 } }), { kind: 'hello' });
  assert.deepEqual(readSpriteGameMessage({ action: UP, payload: { kind: 'sprite-request' } }), { kind: 'request' });
  // a game speaking a later version of the kit is still answered (Raku says its own version in host)
  assert.deepEqual(readSpriteGameMessage({ action: UP, payload: { kind: 'hello', v: 2 } }), { kind: 'hello' });
  for (const v of [0, -1, 1.5, '1', null]) assert.equal(readSpriteGameMessage({ action: UP, payload: { kind: 'hello', v } }), null, String(v));
  assert.equal(readSpriteGameMessage({ action: UP, payload: { kind: 'hello' } }), null);
  assert.equal(readSpriteGameMessage({ action: DOWN, payload: { kind: 'hello', v: 1 } }), null);
  assert.equal(readSpriteGameMessage({ action: UP, payload: { get: 'at://x' } }), null);
  assert.equal(readSpriteGameMessage({ action: UP, payload: null }), null);
  assert.equal(readSpriteGameMessage(null), null);
});

test('what Raku sends: the statuses Cosmic Junkyard knows, and the character with its handle (SG8)', () => {
  assert.deepEqual(statusMessage('ready'), { action: DOWN, payload: { kind: 'sprite-status', state: 'ready' } });
  for (const s of ['loading', 'no-sprite', 'error', 'cancelled']) assert.equal(statusMessage(s).payload.state, s);
  assert.throws(() => statusMessage('searching'));          // its text asks for a search box Raku doesn't have
  const m = spriteMessage({ image: 'data:image/png;base64,AA', frameWidth: 48, frameHeight: 48, sheetWidth: 144, sheetHeight: 192, handle: 'player.test' });
  assert.deepEqual(m, { action: DOWN, payload: { kind: 'sprite', v: 1, image: 'data:image/png;base64,AA', frameWidth: 48, frameHeight: 48, sheetWidth: 144, sheetHeight: 192, handle: 'player.test' } });
  assert.equal('handle' in spriteMessage({ image: 'x', frameWidth: 1, frameHeight: 1, sheetWidth: 1, sheetHeight: 1 }).payload, false);
});

test('a PNG’s size from its header; anything else is not a PNG', () => {
  assert.deepEqual(pngSize(png(144, 192)), { width: 144, height: 192 });
  assert.equal(pngSize(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  assert.equal(pngSize(new Uint8Array(10)), null);
  assert.equal(pngSize(null), null);
});

test('the sizes a game gets: the listed layout, the picture’s own size, and nothing that doesn’t fit', () => {
  const p = { width: 144, height: 192 };
  assert.deepEqual(spriteSizes({ columns: 3, rows: 4, frameWidth: 48, frameHeight: 48 }, p), { frameWidth: 48, frameHeight: 48, sheetWidth: 144, sheetHeight: 192 });
  assert.deepEqual(spriteSizes(null, p), { frameWidth: 48, frameHeight: 48, sheetWidth: 144, sheetHeight: 192 });   // 3 x 4 when none is named
  // extra pixels per frame (rpg.actor's help): the listed frame, the picture's sheet
  assert.deepEqual(spriteSizes({ columns: 3, rows: 4, frameWidth: 46, frameHeight: 46 }, p), { frameWidth: 46, frameHeight: 46, sheetWidth: 144, sheetHeight: 192 });
  assert.equal(spriteSizes({ columns: 3, rows: 4, frameWidth: 64, frameHeight: 48 }, p), null);     // frames wider than the sheet
  assert.equal(spriteSizes({ columns: 0, rows: 4 }, p), null);
  assert.equal(spriteSizes(null, { width: 145, height: 192 }), null);                                // doesn't split into 3 columns
  assert.equal(spriteSizes(null, { width: 5000, height: 192 }), null);
});

test('an account in the catalog: its picture’s path and layout; not there, or no picture: none', () => {
  const cat = { schema: 'rpg.actor.sprite-compendium/4', records: [
    { did: PLAYER, stale: true, sprite: { geometry: { columns: 3, rows: 4 }, asset: { cid: 'bafkreia', path: 'sprites/a.png' } } },
    { did: OTHER, sprite: { asset: null } },
  ] };
  assert.equal(isCatalog(cat), true);
  assert.equal(isCatalog({ schema: 'something/1', records: [] }), false);
  assert.deepEqual(catalogEntry(cat, PLAYER), { cid: 'bafkreia', path: '/sprites/a.png', layout: { columns: 3, rows: 4 }, stale: true, entry: cat.records[0] });
  assert.equal(catalogEntry(cat, PLAYER).entry, cat.records[0]);          // the catalog's own entry, not a copy or a pick
  assert.equal(catalogEntry(cat, OTHER), null);
  assert.equal(catalogEntry(cat, 'did:plc:cccccccccccccccccccccccc'), null);
  assert.equal(catalogEntry(null, PLAYER), null);
});

test('the Compendium is read once, then again only when rpg.actor’s account has changed, and its catalog only when it has changed (SG6)', async () => {
  const w = await world();
  let t = 0;
  const comp = createCompendium({ resolver: w.resolver, fetchImpl: w.fetchImpl, now: () => t });
  const a = await comp.catalog();
  assert.equal(a.catalog.records.length, 1);
  assert.deepEqual(w.asked, ['rpg.actor/xrpc/com.atproto.sync.getLatestCommit', 'rpg.actor/xrpc/com.atproto.repo.getRecord', 'rpg.actor/xrpc/com.atproto.sync.getBlob']);
  // within checkGapMs: nothing asked at all
  w.asked.length = 0; t += 1000;
  await comp.catalog();
  assert.deepEqual(w.asked, []);
  // later, nothing changed: only the tiny check
  t += SPRITE_GAMES.checkGapMs;
  await comp.catalog();
  assert.deepEqual(w.asked, ['rpg.actor/xrpc/com.atproto.sync.getLatestCommit']);
  // the account changed but not the catalog (another record): the record, not the catalog
  w.asked.length = 0; t += SPRITE_GAMES.checkGapMs; w.rev = 'rev2';
  await comp.catalog();
  assert.deepEqual(w.asked, ['rpg.actor/xrpc/com.atproto.sync.getLatestCommit', 'rpg.actor/xrpc/com.atproto.repo.getRecord']);
  // a new build: the catalog again
  w.asked.length = 0; t += SPRITE_GAMES.checkGapMs; w.rev = 'rev3';
  w.catalogBytes = new TextEncoder().encode(JSON.stringify({ schema: 'rpg.actor.sprite-compendium/4', records: [] }));
  w.catalogCid = await rawCid(w.catalogBytes);
  const b = await comp.catalog();
  assert.equal(b.catalog.records.length, 0);
  assert.equal(w.asked.length, 3);
});

test('two games saying hello at once share one read of the Compendium', async () => {
  const w = await world();
  const comp = createCompendium({ resolver: w.resolver, fetchImpl: w.fetchImpl });
  await Promise.all([comp.catalog(), comp.catalog(), comp.catalog()]);
  assert.equal(w.asked.filter((x) => x.endsWith('getBlob')).length, 1);
});

test('a catalog that doesn’t match its record, or isn’t rpg.actor’s kind, is refused', async () => {
  const w = await world();
  const real = w.fetchImpl;
  w.fetchImpl = async (url) => (url.includes(w.catalogCid) ? new Response(new TextEncoder().encode('{"schema":"x"}')) : real(url));
  await assert.rejects(createCompendium({ resolver: w.resolver, fetchImpl: w.fetchImpl }).catalog(), /didn't match/);
  const w2 = await world();
  w2.catalogBytes = new TextEncoder().encode(JSON.stringify({ schema: 'other/1', records: [] }));
  w2.catalogCid = await rawCid(w2.catalogBytes);
  await assert.rejects(createCompendium({ resolver: w2.resolver, fetchImpl: w2.fetchImpl }).catalog(), /isn't one Raku can read/);
});

test('the character comes from the Compendium first (SG1), checked against its CID', async () => {
  const w = await world();
  const chars = createCharacters({ resolver: w.resolver, fetchImpl: w.fetchImpl });
  const c = await chars.forAccount(PLAYER);
  assert.equal(c.from, 'compendium');
  assert.equal(c.entry.did, PLAYER);                    // the whole Compendium entry (HK6)
  assert.ok(c.entry.sprite && c.entry.sprite.asset);
  assert.deepEqual(c.sizes, { frameWidth: 48, frameHeight: 48, sheetWidth: 144, sheetHeight: 192 });
  assert.deepEqual([...c.bytes], [...w.sheet]);
  assert.equal(w.asked.some((x) => x.startsWith('pds.fakepds.net')), false);
});

test('not in the Compendium: the account’s own actor.rpg.sprite record (SG1); no record either: none', async () => {
  const w = await world({ inCatalog: false });
  const c = await createCharacters({ resolver: w.resolver, fetchImpl: w.fetchImpl }).forAccount(PLAYER);
  assert.equal(c.from, 'record');
  assert.deepEqual([...c.bytes], [...w.own]);
  assert.ok(c.entry && c.entry.spriteSheet, 'the record itself is the entry (HK6)');
  const w2 = await world({ inCatalog: false, playerRecord: false });
  assert.equal(await createCharacters({ resolver: w2.resolver, fetchImpl: w2.fetchImpl }).forAccount(PLAYER), null);
  assert.equal(await ownSprite({ resolver: w2.resolver, did: PLAYER, fetchImpl: w2.fetchImpl }), null);
});

test('the Compendium out of reach: the account’s own record instead', async () => {
  const w = await world();
  const real = w.fetchImpl;
  const fetchImpl = async (url) => (url.startsWith(RPG) ? new Response('down', { status: 503 }) : real(url));
  const c = await createCharacters({ resolver: w.resolver, fetchImpl }).forAccount(PLAYER);
  assert.equal(c.from, 'record');
});

test('a picture that doesn’t match its record is refused', async () => {
  const w = await world({ inCatalog: false });
  const real = w.fetchImpl;
  const fetchImpl = async (url) => (url.includes('getBlob') && url.startsWith(PLAYER_PDS) ? new Response(png(144, 192, 9)) : real(url));
  await assert.rejects(createCharacters({ resolver: w.resolver, fetchImpl }).forAccount(PLAYER), /didn't match/);
});

// ---------- Atmochi pets and "Character in tiles" (claude/raku-atmochi-sprites-plan.md, AS1 to AS9) ----------

const memoryStorage = (start = {}) => {
  const store = new Map(Object.entries(start));
  return { store, getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
};

test('"Character in tiles": rpg.actor unless chosen otherwise, per account, kept in the browser (AS1, AS2, AS5)', () => {
  assert.deepEqual(CHARACTER_SOURCES.map((c) => [c.id, c.label]), [['rpgactor', 'rpg.actor'], ['atmochi', 'Atmochi']]);
  assert.deepEqual(CHOICES, ['rpgactor', 'atmochi', 'off']);
  const storage = memoryStorage();
  const ch = createCharacterChoice({ storage });
  const heard = [];
  ch.onChange((did, c) => heard.push([did, c]));
  assert.equal(ch.get(PLAYER), 'rpgactor');
  assert.equal(ch.isOn(PLAYER), true);
  ch.set(PLAYER, 'atmochi');
  assert.equal(ch.get(PLAYER), 'atmochi');
  assert.equal(ch.isOn(PLAYER), true, 'a pet still says who is playing (HK5)');
  assert.equal(ch.get(OTHER), 'rpgactor');
  assert.equal(createCharacterChoice({ storage }).get(PLAYER), 'atmochi');        // kept
  ch.set(PLAYER, 'off');
  assert.equal(ch.isOn(PLAYER), false);
  ch.set(PLAYER, 'off');                                                          // the same again: nothing heard
  ch.set(PLAYER, 'rpgactor');
  assert.deepEqual(JSON.parse(storage.getItem(SPRITE_GAMES.choiceKey)), {}, 'rpg.actor, the default, isn’t stored');
  ch.set(PLAYER, 'both');                                                         // not a choice
  ch.set(null, 'atmochi');
  assert.deepEqual(heard, [[PLAYER, 'atmochi'], [PLAYER, 'off'], [PLAYER, 'rpgactor']]);
  assert.equal(ch.get(null), 'off');
  assert.equal(ch.isOn(null), false);
});

test('the old switch’s list moves in once, as Off, and goes (AS5); a broken stored value counts as nothing chosen', () => {
  const storage = memoryStorage({ [SPRITE_GAMES.switchKey]: JSON.stringify([PLAYER]) });
  const ch = createCharacterChoice({ storage });
  assert.equal(ch.get(PLAYER), 'off');
  assert.equal(ch.get(OTHER), 'rpgactor');
  assert.equal(storage.getItem(SPRITE_GAMES.switchKey), null, 'the old key is removed');
  assert.deepEqual(JSON.parse(storage.getItem(SPRITE_GAMES.choiceKey)), { [PLAYER]: 'off' });
  // a choice already made isn't overwritten by an old list found later
  storage.setItem(SPRITE_GAMES.switchKey, JSON.stringify([OTHER, PLAYER]));
  storage.setItem(SPRITE_GAMES.choiceKey, JSON.stringify({ [PLAYER]: 'atmochi' }));
  const again = createCharacterChoice({ storage });
  assert.equal(again.get(PLAYER), 'atmochi');
  assert.equal(again.get(OTHER), 'off');
  for (const bad of ['not json', '[1,2]', '"x"', JSON.stringify({ [PLAYER]: 'both', [OTHER]: 7 })]) {
    const st = memoryStorage({ [SPRITE_GAMES.choiceKey]: bad });
    assert.equal(createCharacterChoice({ storage: st }).get(PLAYER), 'rpgactor', bad);
    assert.equal(createCharacterChoice({ storage: st }).get(OTHER), 'rpgactor', bad);
  }
  // a browser that keeps nothing: the choice lasts this visit
  const broken = createCharacterChoice({ storage: { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } } });
  assert.equal(broken.get(PLAYER), 'rpgactor');
  broken.set(PLAYER, 'atmochi');
  assert.equal(broken.get(PLAYER), 'atmochi');
});

test('the menu’s line says what the chosen character gives (AS3); notes are kept by account and choice', () => {
  assert.equal(choiceLine('rpgactor', null), 'Playing as your rpg.actor character.');
  assert.equal(choiceLine('rpgactor', { kind: 'none' }), 'No rpg.actor character on this account yet. Make one at rpg.actor.');
  assert.equal(choiceLine('rpgactor', { kind: 'error' }), 'Your rpg.actor character couldn’t be read just now.');
  assert.equal(choiceLine('atmochi', null), 'Checking for your Atmochi pet…');
  assert.equal(choiceLine('atmochi', { kind: 'checking' }), 'Checking for your Atmochi pet…');
  assert.equal(choiceLine('atmochi', { kind: 'found', name: 'popcorn tea' }), 'Playing as popcorn tea.');
  assert.equal(choiceLine('atmochi', { kind: 'found', name: null }), 'Playing as your Atmochi pet.');
  assert.equal(choiceLine('atmochi', { kind: 'none' }), 'No Atmochi pet on this account yet. Hatch one at atmochi.pet.');
  assert.equal(choiceLine('atmochi', { kind: 'error' }), 'Your Atmochi pet couldn’t be read just now.');
  assert.equal(choiceLine('off', { kind: 'found' }), 'Tiles that ask hear that no one is signed in.');
  const notes = createCharacterNotes();
  const heard = [];
  notes.onChange((did, c) => heard.push(`${did}|${c}`));
  assert.equal(notes.get(PLAYER, 'atmochi'), null);
  notes.set(PLAYER, 'atmochi', { kind: 'found', name: 'popcorn tea' });
  notes.set(PLAYER, 'atmochi', { kind: 'found', name: 'popcorn tea' });          // the same: not heard again
  notes.set(PLAYER, 'rpgactor', { kind: 'none' });
  assert.deepEqual(notes.get(PLAYER, 'atmochi'), { kind: 'found', name: 'popcorn tea' });
  assert.equal(notes.get(OTHER, 'atmochi'), null);
  assert.deepEqual(heard, [`${PLAYER}|atmochi`, `${PLAYER}|rpgactor`]);
});

/** An Atmochi frame's opaque rows: alpha for a 3 × 4 sheet of 24 px frames, pixels x 5 to 18 in each frame, rows by column. */
function petAlpha({ rowsByColumn, width = 72, height = 96, frame = 24 }) {
  const a = new Uint8Array(width * height);
  for (let r = 0; r < 4; r += 1) for (let c = 0; c < 3; c += 1) {
    const [y0, y1] = rowsByColumn[c];
    for (let y = y0; y <= y1; y += 1) for (let x = 5; x <= 18; x += 1) a[(r * frame + y) * width + c * frame + x] = 255;
  }
  return a;
}
const SHEET = { width: 72, height: 96, columns: 3, rows: 4, frameWidth: 24, frameHeight: 24 };

test('the trim: the empty band above the pet goes from every frame, the bottom stays (the two sheets seen, Nov 27)', () => {
  // the blob (popcorn tea): y 10 to 21, the bounce frame y 11 to 22
  assert.deepEqual(petCrop(petAlpha({ rowsByColumn: [[10, 21], [11, 22], [10, 21]] }), SHEET), { top: 10, frameHeight: 14 });
  // the bytebot with a gamer cap (Proto): y 5 to 20, the bounce frame y 7 to 22
  assert.deepEqual(petCrop(petAlpha({ rowsByColumn: [[5, 20], [7, 22], [5, 20]] }), SHEET), { top: 5, frameHeight: 19 });
  // one taller frame anywhere sets the crop for all (one crop per sheet)
  const a = petAlpha({ rowsByColumn: [[10, 21], [11, 22], [10, 21]] });
  a[(3 * 24 + 3) * 72 + 2 * 24 + 9] = 255;                                  // the back row, last frame, y 3
  assert.deepEqual(petCrop(a, SHEET), { top: 3, frameHeight: 21 });
  // no band: nothing cut
  assert.deepEqual(petCrop(petAlpha({ rowsByColumn: [[0, 23], [0, 23], [0, 23]] }), SHEET), { top: 0, frameHeight: 24 });
  // nothing on the sheet: no pet
  assert.equal(petCrop(new Uint8Array(72 * 96), SHEET), null);
  // sizes that don't fit together: nothing
  assert.equal(petCrop(new Uint8Array(10), SHEET), null);
  assert.equal(petCrop(petAlpha({ rowsByColumn: [[10, 21], [11, 22], [10, 21]] }), { ...SHEET, frameHeight: 25 }), null);
  assert.equal(petCrop(petAlpha({ rowsByColumn: [[10, 21], [11, 22], [10, 21]] }), { ...SHEET, columns: 0 }), null);
  assert.equal(petCrop(null, SHEET), null);
});

/** A player's server with an Atmochi record (or none), counting what's asked. */
async function petWorld({ record = 'pet', sheetBytes = png(72, 96, 5), name = 'popcorn tea' } = {}) {
  const cid = await rawCid(sheetBytes);
  const state = { asked: [], cid };
  const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
  const value = () => {
    const sheet = { look: 'blob|ink', rows: 4, width: 72, height: 96, frames: 12, columns: 3, frameWidth: 24, frameHeight: 24, animationSpeed: 200,
      updatedAt: '2026-11-27T14:50:35.757Z', spriteSheet: blob(cid, sheetBytes.length) };
    if (record === 'no-sheet') return { $type: SPRITE_GAMES.pet.collection, name, form: 'blob' };
    if (record === 'rpg-shape') return { $type: SPRITE_GAMES.pet.collection, name, spriteSheet: blob(cid) };   // not a pet's nesting
    return { $type: SPRITE_GAMES.pet.collection, name, form: 'blob', color: 'ink', spriteSheet: sheet };
  };
  state.fetchImpl = async (url) => {
    const u = new URL(url);
    state.asked.push(`${u.pathname.split('/').pop()}${u.searchParams.get('collection') ? `:${u.searchParams.get('collection')}` : ''}`);
    if (u.origin === PLAYER_PDS && u.pathname.endsWith('repo.getRecord')) {
      if (u.searchParams.get('collection') !== SPRITE_GAMES.pet.collection || u.searchParams.get('rkey') !== 'self') return json({ error: 'RecordNotFound' }, 400);
      if (record === 'none') return json({ error: 'RecordNotFound', message: 'Could not locate record' }, 400);
      return json({ uri: `at://${PLAYER}/${SPRITE_GAMES.pet.collection}/self`, cid: 'bafypet', value: value() });
    }
    if (u.origin === PLAYER_PDS && u.pathname.endsWith('getBlob')) return new Response(state.badBlob ? png(72, 96, 6) : sheetBytes);
    return new Response('nope', { status: 404 });
  };
  state.resolver = { async account(did) { return { did, pds: PLAYER_PDS }; } };
  return state;
}

test('an account’s Atmochi pet: its record’s sheet (one level deeper), checked against its CID; none, no sheet: none', async () => {
  const w = await petWorld();
  const p = await ownPet({ resolver: w.resolver, did: PLAYER, fetchImpl: w.fetchImpl });
  assert.deepEqual(p.layout, { columns: 3, rows: 4, frameWidth: 24, frameHeight: 24 });
  assert.equal(p.name, 'popcorn tea');
  assert.deepEqual(pngSize(p.bytes), { width: 72, height: 96 });
  assert.deepEqual(w.asked, [`com.atproto.repo.getRecord:${SPRITE_GAMES.pet.collection}`, 'com.atproto.sync.getBlob']);
  for (const record of ['none', 'no-sheet', 'rpg-shape']) {
    const x = await petWorld({ record });
    assert.equal(await ownPet({ resolver: x.resolver, did: PLAYER, fetchImpl: x.fetchImpl }), null, record);
    assert.equal(await peekPet({ resolver: x.resolver, did: PLAYER, fetchImpl: x.fetchImpl }), null, record);
  }
  const bad = await petWorld();
  bad.badBlob = true;
  await assert.rejects(ownPet({ resolver: bad.resolver, did: PLAYER, fetchImpl: bad.fetchImpl }), /didn't match/);
  // peek: the record alone, for the menu's line
  const pk = await petWorld();
  assert.deepEqual(await peekPet({ resolver: pk.resolver, did: PLAYER, fetchImpl: pk.fetchImpl }), { name: 'popcorn tea' });
  assert.deepEqual(pk.asked, [`com.atproto.repo.getRecord:${SPRITE_GAMES.pet.collection}`]);
  const unnamed = await petWorld({ name: '  ' });
  assert.deepEqual(await peekPet({ resolver: unnamed.resolver, did: PLAYER, fetchImpl: unnamed.fetchImpl }), { name: null });
});

test('the character for "Atmochi": the pet’s sheet made ready (trimmed, doubled), with no from and no entry (AS9)', async () => {
  const w = await petWorld();
  const seen = [];
  const ready = png(144, 112, 7);
  const petPicture = async (bytes, layout) => { seen.push([pngSize(bytes), layout]); return { bytes: ready, layout: { columns: 3, rows: 4, frameWidth: 48, frameHeight: 28 } }; };
  const chars = createCharacters({ resolver: w.resolver, fetchImpl: w.fetchImpl, petPicture });
  const c = await chars.forAccount(PLAYER, 'atmochi');
  assert.deepEqual(seen, [[{ width: 72, height: 96 }, { columns: 3, rows: 4, frameWidth: 24, frameHeight: 24 }]]);
  assert.equal(c.bytes, ready);
  assert.deepEqual(c.sizes, { frameWidth: 48, frameHeight: 28, sheetWidth: 144, sheetHeight: 112 });
  assert.equal(c.from, null);
  assert.equal(c.entry, null);
  assert.equal(c.name, 'popcorn tea');
  assert.ok(!w.asked.some((x) => x.includes('actor.rpg.sprite')), 'no rpg.actor lookup for a pet');
  const m = spriteMessage({ image: 'data:image/png;base64,AA==', ...c.sizes, handle: 'player.test', did: PLAYER, from: c.from, entry: c.entry });
  assert.deepEqual(Object.keys(m.payload).sort(), ['did', 'frameHeight', 'frameWidth', 'handle', 'image', 'kind', 'sheetHeight', 'sheetWidth', 'v']);
  // no pet: none (AS4: never the rpg.actor character instead)
  const none = await petWorld({ record: 'none' });
  assert.equal(await createCharacters({ resolver: none.resolver, fetchImpl: none.fetchImpl, petPicture }).forAccount(PLAYER, 'atmochi'), null);
  assert.ok(!none.asked.some((x) => x.includes('actor.rpg.sprite')));
  // a sheet with nothing on it: none
  assert.equal(await createCharacters({ resolver: w.resolver, fetchImpl: w.fetchImpl, petPicture: async () => null }).forAccount(PLAYER, 'atmochi'), null);
  // a made-ready sheet that doesn't fit its layout is refused
  await assert.rejects(createCharacters({ resolver: w.resolver, fetchImpl: w.fetchImpl, petPicture: async () => ({ bytes: ready, layout: { columns: 3, rows: 4, frameWidth: 48, frameHeight: 40 } }) }).forAccount(PLAYER, 'atmochi'), /isn't a sprite sheet/);
  // the stored sheet itself must be a sheet; and without the browser's part, nothing is sent
  const odd = await petWorld({ sheetBytes: png(70, 96, 3) });
  await assert.rejects(createCharacters({ resolver: odd.resolver, fetchImpl: odd.fetchImpl, petPicture }).forAccount(PLAYER, 'atmochi'), /isn't a sprite sheet/);
  await assert.rejects(createCharacters({ resolver: w.resolver, fetchImpl: w.fetchImpl }).forAccount(PLAYER, 'atmochi'), /can't get a pet's picture ready/);
});

test('the status for a missing pet is one setting (AS4: the owner decides later)', () => {
  assert.ok(['no-sprite', 'error'].includes(SPRITE_GAMES.pet.missing));
  assert.equal(SPRITE_GAMES.pet.collection, 'dev.arigonzalez.atmochi.pet');
  assert.equal(SPRITE_GAMES.pet.scale, 2);
});

test('a few characters per tile load (SG7)', () => {
  const b = createAnswerBudget({ max: 2 });
  assert.equal(b.take(), true);
  assert.equal(b.take(), true);
  assert.equal(b.take(), false);
});

test('what a hello and the button lead to (SG2 to SG4)', () => {
  const a = { did: PLAYER, handle: 'player.test' };
  assert.equal(answerHello(a, true), 'feed');
  assert.equal(answerHello(a, false), 'ready');
  assert.equal(answerHello(null, true), 'ready');
  assert.equal(answerRequest(null, true), 'signin');
  assert.equal(answerRequest(a, false), 'switch');
  assert.equal(answerRequest(a, true), 'accounts');
});

test('the sign-in promise says only what Raku does, the character included (SG5)', () => {
  assert.equal(SIGNIN_PROMISE, 'Signing in lets Raku save your match results, paused matches and game runs, your block worlds (public or private) and your private tiles, open private worlds and tiles friends share with you, show you in rooms and game lounges, bring your rpg.actor character into games, post tiles from your accounts, heart and comment on tile posts, and vote in polls in articles.');
});

// ---------- the Game Host Kit's additions (claude/raku-kit-round-notes.md, RK1 to RK9) ----------

test('host: version 1 and the same offers whoever is signed in (RK5)', () => {
  assert.equal(KIT_VERSION, 1);
  assert.deepEqual(hostMessage(), { action: DOWN, payload: { kind: 'host', v: 1, offers: ['player', 'character', 'save', 'open-record', 'open-profile'] } });
  const m = hostMessage();
  m.payload.offers.push('x');                            // each message its own list
  assert.deepEqual(hostMessage().payload.offers, [...OFFERS]);
});

test('player: the account with its switch on; no one when signed out or the switch is off (HK5)', () => {
  const a = { did: PLAYER, handle: 'player.test' };
  assert.deepEqual(playerMessage(a, true), { action: DOWN, payload: { kind: 'player', v: 1, did: PLAYER, handle: 'player.test' } });
  assert.deepEqual(playerMessage(a, false), { action: DOWN, payload: { kind: 'player', v: 1, did: null } });
  assert.deepEqual(playerMessage(null, true), { action: DOWN, payload: { kind: 'player', v: 1, did: null } });
  assert.equal(playerMessage({ did: PLAYER }, true).payload.handle, null);
  assert.equal(playerMessage({ did: 'not a did', handle: 'x.test' }, true).payload.did, null);
  // told again only on a change: the DID or the handle
  assert.equal(playerKey(playerMessage(a, true)), playerKey(playerMessage({ ...a }, true)));
  assert.notEqual(playerKey(playerMessage(a, true)), playerKey(playerMessage({ ...a, handle: 'new.test' }, true)));
  assert.notEqual(playerKey(playerMessage(a, true)), playerKey(playerMessage(a, false)));
  assert.equal(playerKey(playerMessage(null, true)), playerKey(playerMessage(a, false)));
});

test('the character carries did, from and the entry untouched (HK6); odd values are left out', () => {
  const entry = { did: PLAYER, stats: { hp: 12 }, somethingNew: [1, 2] };
  const m = spriteMessage({ image: 'x', frameWidth: 1, frameHeight: 1, sheetWidth: 1, sheetHeight: 1, handle: 'p.test', did: PLAYER, from: 'compendium', entry });
  assert.equal(m.payload.did, PLAYER);
  assert.equal(m.payload.from, 'compendium');
  assert.equal(m.payload.entry, entry);
  const odd = spriteMessage({ image: 'x', frameWidth: 1, frameHeight: 1, sheetWidth: 1, sheetHeight: 1, did: 'nope', from: 'elsewhere', entry: [1] }).payload;
  assert.equal('did' in odd || 'from' in odd || 'entry' in odd, false);
});

test('open-profile: only with a proper DID (RK3, RK4)', () => {
  assert.deepEqual(readSpriteGameMessage({ action: UP, payload: { kind: 'open-profile', did: PLAYER } }), { kind: 'profile', did: PLAYER });
  assert.deepEqual(readSpriteGameMessage({ action: UP, payload: { kind: 'open-profile', did: 'did:web:example.com' } }), { kind: 'profile', did: 'did:web:example.com' });
  for (const did of ['https://bsky.app/profile/x', 'player.test', '', null, 'did:plc:' + 'a'.repeat(2050), 'did:plc:a b', 'javascript:alert(1)']) {
    assert.equal(readSpriteGameMessage({ action: UP, payload: { kind: 'open-profile', did } }), null, String(did).slice(0, 40));
  }
  assert.equal(isDid(PLAYER), true);
});
