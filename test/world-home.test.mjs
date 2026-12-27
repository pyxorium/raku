// "Make this my home" (src/world-home.js; claude/dango-blocks-plan.md, DG97 to DG100).
import test from 'node:test';
import assert from 'node:assert/strict';
import { canBeHome, makeHome, homeStamp, HOME_WORDS } from '../src/world-home.js';
import { findHomes } from '../src/companion.js';
import { listPrivateWorlds } from '../src/private-worlds.js';
import { readWorldRecord } from '../src/worlds.js';
import { createWorldSaver } from '../src/world-save-ui.js';
import { PRIVATE_WORLDS, WORLDS } from '../src/config.js';

const ME = 'did:plc:rqbqpaaluty5v47jwciowpik';
const W = PRIVATE_WORLDS.space, I = PRIVATE_WORLDS.index;
const CID = 'bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const pub = (k) => `at://${ME}/${WORLDS.collection}/${k}`;
const priv = (k) => `at:space/${ME}/${W}/${k}/${ME}/${WORLDS.collection}/${k}w`;
const world = (o = {}) => ({ $type: WORLDS.collection, title: 'A world', world: { $type: 'blob', ref: { $link: CID }, mimeType: 'application/gzip', size: 9 }, size: { x: 192, y: 64, z: 192 },
  contentRights: { license: 'place.stream.metadata.contentRights#cc0_1__0' }, recipe: { generator: 'dango', version: 1, seed: 7 }, createdAt: '2026-12-20T00:00:00.000Z', ...o });

// an account server that keeps public records and spaces
function account({ publics = {}, privates = {}, fail = () => false } = {}) {
  const pubs = new Map(Object.entries(publics).map(([k, value]) => [k, { cid: `c-${k}`, value }]));
  const spaces = new Map(Object.entries(privates).map(([k, value]) => [k, value]));
  const refs = new Map(Object.entries(privates).map(([k, v]) => [k, { $type: PRIVATE_WORLDS.ref, world: priv(k), title: v.title, ...(v.home ? { home: true } : {}), createdAt: v.createdAt, updatedAt: v.updatedAt }]));
  const writes = []; let n = 0;
  const auth = {
    async putRecord(did, { rkey, record, swapRecord }) {
      if (fail(rkey)) throw new Error('the server said no.');
      if (swapRecord && pubs.get(rkey)?.cid !== swapRecord) throw Object.assign(new Error('changed'), { code: 'swap' });
      const cid = `n${++n}`; pubs.set(rkey, { cid, value: record }); writes.push(rkey); return { uri: pub(rkey), cid };
    },
    async uploadBlob() { return { $type: 'blob', ref: { $link: CID }, mimeType: 'application/gzip', size: 9 }; },
    coversWorlds: () => true, coversUploads: () => true, coversPrivateWorlds: () => true,
    async call(did, nsid, { body } = {}) {
      const q = new URLSearchParams(nsid.split('?')[1] || '');
      if (nsid.startsWith('com.atproto.space.getRecord?')) return { uri: 'x', cid: 'c', value: spaces.get(q.get('space').split('/').pop()) };
      if (nsid.startsWith('com.atproto.space.listRecords?')) return { records: [...refs].map(([rkey, value]) => ({ rkey, value })) };
      if (nsid === 'com.atproto.space.createSpace') throw Object.assign(new Error('x'), { error: 'SpaceAlreadyExists' });
      if (nsid === 'com.atproto.space.putRecord') {
        const key = body.space.split('/').pop();
        if (fail(body.collection === PRIVATE_WORLDS.ref ? `ref:${body.rkey}` : key)) throw new Error('no');
        if (body.collection === PRIVATE_WORLDS.ref) refs.set(body.rkey, body.record); else spaces.set(key, body.record);
        writes.push(body.collection === PRIVATE_WORLDS.ref ? `ref:${body.rkey}` : `space:${key}`);
        return { uri: priv(key), cid: 'n' };
      }
      throw new Error(`unexpected ${nsid}`);
    },
  };
  const readPublic = async (uri) => { const r = pubs.get(uri.split('/').pop()); if (!r) throw Object.assign(new Error('gone'), { code: 'not-found' }); return r; };
  const homes = async () => findHomes({ publicPage: async () => ({ records: [...pubs].map(([k, r]) => ({ uri: pub(k), value: r.value })), cursor: null }), privates: await listPrivateWorlds({ auth, did: ME }) });
  const choose = async (target, now = () => Date.parse('2026-12-27T12:00:00Z')) => makeHome({ auth, did: ME, target, homes: await homes(), privates: await listPrivateWorlds({ auth, did: ME }), readPublic, now });
  return { auth, pubs, spaces, refs, writes, homes, choose, readPublic };
}

test('only a world that began in Dango Blocks can be a home', async () => {
  assert.ok(canBeHome(readWorldRecord(world()).world));
  assert.ok(canBeHome(readWorldRecord(world({ basedOn: { uri: pub('x'), cid: CID } })).world), 'a copy of a Dango world too');
  assert.ok(!canBeHome(readWorldRecord(world({ recipe: { generator: 'mandala', version: 1 } })).world));
  assert.ok(!canBeHome(readWorldRecord(world({ recipe: undefined })).world)); assert.ok(!canBeHome(null));
  const a = account({ publics: { old: world({ home: true }), tb: world({ recipe: undefined }) } });
  await assert.rejects(a.choose({ uri: pub('tb') }), /only a world that began in Dango Blocks/);
  assert.deepEqual(a.writes, []);
});

test('public to public: the new one marked first, then the old mark off; nothing else changes', async () => {
  const before = { old: world({ home: true, title: 'Old', updatedAt: '2026-12-26T00:00:00.000Z' }), new: world({ title: 'New' }), other: world() };
  const a = account({ publics: before });
  const out = await a.choose({ uri: pub('new') });
  assert.deepEqual(a.writes, ['new', 'old']); assert.deepEqual(out.left, []);
  assert.deepEqual(a.pubs.get('new').value, { ...before.new, home: true, updatedAt: '2026-12-27T12:00:00.000Z' });
  const { home, ...rest } = before.old; assert.equal(home, true);
  assert.deepEqual(a.pubs.get('old').value, rest);
  assert.deepEqual((await a.homes()).map((x) => x.uri), [pub('new')]);
  assert.deepEqual(out.changed.map((c) => [c.uri, c.value.home === true]), [[pub('new'), true], [pub('old'), false]]);
});

test('public to private and back: the mark in the space and in the list; nothing public names the private world', async () => {
  const a = account({ publics: { old: world({ home: true }) }, privates: { hid: world({ title: 'Quiet cove' }) } });
  await a.choose({ uri: priv('hid'), private: true });
  assert.deepEqual(a.writes, ['space:hid', 'ref:hid', 'old']);
  assert.deepEqual((await a.homes()).map((x) => x.uri), [priv('hid')]);
  assert.equal(a.spaces.get('hid').home, true); assert.equal(a.refs.get('hid').home, true);
  assert.ok(!JSON.stringify([...a.pubs.values()]).includes('at:space'));
  await a.choose({ uri: pub('old') });
  assert.deepEqual((await a.homes()).map((x) => x.uri), [pub('old')]);
  assert.ok(!('home' in a.spaces.get('hid')) && !('home' in a.refs.get('hid')));
});

test('the old mark can’t be taken off: the right world opens all the same, and it says which; pressing again finishes it', async () => {
  let stuck = true;
  const a = account({ publics: { old: world({ home: true, updatedAt: '2027-03-01T00:00:00.000Z' }), new: world() }, fail: (k) => stuck && k === 'old' });
  const out = await a.choose({ uri: pub('new') });
  assert.deepEqual(out.left, [{ uri: pub('old') }]);
  assert.deepEqual((await a.homes()).map((x) => x.uri), [pub('new'), pub('old')], 'first even over a date from a clock that was ahead');
  stuck = false; await a.choose({ uri: pub('new') });
  assert.deepEqual((await a.homes()).map((x) => x.uri), [pub('new')]);
});

test('the new one can’t be marked: the old home is left alone', async () => {
  const a = account({ publics: { old: world({ home: true }), new: world() }, fail: (k) => k === 'new' });
  await assert.rejects(a.choose({ uri: pub('new') })); assert.deepEqual((await a.homes()).map((x) => x.uri), [pub('old')]);
  const p = account({ publics: { old: world({ home: true }) }, privates: { hid: world() }, fail: (k) => k === 'ref:hid' });
  await assert.rejects(p.choose({ uri: priv('hid'), private: true }), /list of private worlds/);
  assert.deepEqual((await p.homes()).map((x) => x.uri), [pub('old')]);
});

test('a home deleted meanwhile is nothing to unmark', async () => {
  const a = account({ publics: { new: world() } });
  const out = await makeHome({ auth: a.auth, did: ME, target: { uri: pub('new') }, homes: [{ uri: pub('gone'), at: '' }], readPublic: a.readPublic });
  assert.deepEqual(out.left, []);
});

test('the date and the words', () => {
  assert.equal(homeStamp([], Date.parse('2026-12-27T00:00:00Z')), '2026-12-27T00:00:00.000Z');
  assert.equal(homeStamp([{ at: '2027-01-01T00:00:00.000Z' }, { at: 'x' }], Date.parse('2026-12-27T00:00:00Z')), '2027-01-01T00:00:00.001Z');
  assert.equal(HOME_WORDS.done('Quiet cove'), '“Quiet cove” is your home now. Dango Blocks opens there next time.');
});

test('the old home still open in a game and saved there again: it doesn’t become the home once more', async () => {
  const found = { world: { name: 'Old.cw', bytes: new Uint8Array([0x1f, 0x8b]), size: { x: 1, y: 1, z: 1 }, poster: null, pack: null, gateways: [], recipe: null, home: true } };
  const info = { uri: pub('old'), cid: 'c', did: ME, rkey: 'old', name: 'Old.cw', title: 'Old', license: 'place.stream.metadata.contentRights#cc0_1__0', home: true, createdAt: '2026-12-20T00:00:00.000Z' };
  const make = (a, homeNow) => { const s = createWorldSaver({ auth: a.auth, host: null, storage: { getItem: () => null, setItem() {} }, tileRef: () => ({ uri: 'at://t/ing.dasl.masl/dango', cid: 'c' }), petHome: () => ({ did: ME }), homeNow }); s.opened({ ...info }); return s; };
  const go = async (homeNow, tell) => { const a = account({ publics: { old: world({ home: true }) } }); const s = make(a, homeNow); if (tell) s.homeChanged(pub('old'), false);
    await s.saveQuietly(found, { did: ME, handle: 'me' }); return a.pubs.get('old').value.home === true; };
  assert.equal(await go(null, false), true, 'control: a home saved again stays the home');
  assert.equal(await go(null, true), false, 'chosen in this window');
  assert.equal(await go(async () => false, false), false, 'chosen elsewhere: the record says so');
  assert.equal(await go(async () => { throw new Error('x'); }, false), true, 'unreadable: as it was opened');
});
