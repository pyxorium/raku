// The lab setting for mixed sources (src/lab.js; claude/muxl-mixed-sources-notes.md, Round A, MX6): #lab-pieces=on and
// =off, remembered on this device, taken out of the address; the other source handed to renderer-host only when on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readLabFlag, labPieces, watchLabFlag } from '../src/lab.js';
import { LAB_PIECES } from '../src/config.js';

const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const place = (hash) => {
  const loc = { origin: 'https://raku.lexicographer.space', pathname: '/', search: '', hash };
  const hist = { calls: [], replaceState(_s, _t, url) { this.calls.push(url); loc.hash = url.includes('#') ? url.slice(url.indexOf('#')) : ''; } };
  return { loc, hist };
};
const quiet = () => { const lines = []; return { lines, log: (l) => lines.push(l) }; };

test('the settings: the two apps\' addresses, the flag, the 1.5 s wait', () => {
  assert.deepEqual({ ...LAB_PIECES }, { flag: 'lab-pieces', key: 'raku.lab.pieces', base: 'https://muxl-pieces-lab.fly.dev', iroh: 'https://muxl-iroh-gateway.fly.dev', raceMs: 1500 });
});

test('reading the flag: on, off, alone or beside a tile\'s address; nothing else counts', () => {
  assert.deepEqual(readLabFlag('#lab-pieces=on'), { value: 'on', rest: '' });
  assert.deepEqual(readLabFlag('#lab-pieces=off'), { value: 'off', rest: '' });
  assert.deepEqual(readLabFlag('#lab-pieces=OFF'), { value: 'off', rest: '' });
  assert.deepEqual(readLabFlag('#t=at%3A%2F%2Fx&a=0&lab-pieces=on'), { value: 'on', rest: '#t=at%3A%2F%2Fx&a=0' });
  assert.deepEqual(readLabFlag('#lab-pieces=on&t=abc'), { value: 'on', rest: '#t=abc' });
  assert.equal(readLabFlag('#t=at%3A%2F%2Fx&a=0'), null);
  assert.equal(readLabFlag(''), null);
  assert.equal(readLabFlag('#lab-piecesX=on'), null);
  // Round C: =iroh is its own value; anything else still means on.
  assert.deepEqual(readLabFlag('#lab-pieces=iroh'), { value: 'iroh', rest: '' });
  assert.deepEqual(readLabFlag('#t=abc&lab-pieces=IROH'), { value: 'iroh', rest: '#t=abc' });
  assert.deepEqual(readLabFlag('#lab-pieces=yes'), { value: 'on', rest: '' });
});

test('#lab-pieces=on: remembered, taken out of the address, said in the console', () => {
  const storage = memory();
  const { loc, hist } = place('#lab-pieces=on');
  const out = quiet();
  assert.deepEqual(labPieces({ loc, hist, storage, out }), { on: true, base: 'https://muxl-pieces-lab.fly.dev', which: 'on' });
  assert.equal(storage.getItem('raku.lab.pieces'), 'on');
  assert.deepEqual(hist.calls, ['/'], 'the address cleared');
  assert.match(out.lines[0], /^Raku lab: pieces from muxl-pieces-lab\.fly\.dev first \(the PDS as fallback\)\..*copy\(rakuLab\.summary\(\)\).*https:\/\/raku\.lexicographer\.space\/#lab-pieces=off$/);
  // the next load, no flag: still on, the address untouched
  const again = place('#t=abc&a=0');
  const out2 = quiet();
  assert.equal(labPieces({ ...again, storage, out: out2 }).on, true);
  assert.deepEqual(again.hist.calls, []);
  assert.equal(out2.lines.length, 1, 'said at each load while on');
});

test('#lab-pieces=off: forgotten; a tile\'s address beside it is kept', () => {
  const storage = memory();
  storage.setItem('raku.lab.pieces', 'on');
  const { loc, hist } = place('#t=at%3A%2F%2Fx&a=0&lab-pieces=off');
  const out = quiet();
  assert.equal(labPieces({ loc, hist, storage, out }).on, false);
  assert.equal(storage.getItem('raku.lab.pieces'), null);
  assert.deepEqual(hist.calls, ['/#t=at%3A%2F%2Fx&a=0']);
  assert.match(out.lines[0], /^Raku lab: off\./);
});

test('#lab-pieces=iroh: the gateway instead, remembered; =on and =off switch from it (one at a time)', () => {
  const storage = memory();
  const out = quiet();
  const first = place('#t=at%3A%2F%2Fx&a=0&lab-pieces=iroh');
  assert.deepEqual(labPieces({ ...first, storage, out }), { on: true, base: 'https://muxl-iroh-gateway.fly.dev', which: 'iroh' });
  assert.equal(storage.getItem('raku.lab.pieces'), 'iroh');
  assert.deepEqual(first.hist.calls, ['/#t=at%3A%2F%2Fx&a=0'], 'the flag taken out, the tile kept');
  assert.match(out.lines[0], /^Raku lab: pieces from muxl-iroh-gateway\.fly\.dev first \(the PDS as fallback, fetched over iroh from the holder by the gateway\)\..*#lab-pieces=off$/);
  // the next load: still the gateway, said again
  const out2 = quiet();
  assert.deepEqual(labPieces({ ...place(''), storage, out: out2 }), { on: true, base: 'https://muxl-iroh-gateway.fly.dev', which: 'iroh' });
  assert.match(out2.lines[0], /muxl-iroh-gateway\.fly\.dev first/);
  // =on: back to muxl-pieces-lab
  assert.deepEqual(labPieces({ ...place('#lab-pieces=on'), storage, out: quiet() }), { on: true, base: 'https://muxl-pieces-lab.fly.dev', which: 'on' });
  assert.equal(storage.getItem('raku.lab.pieces'), 'on');
  // =iroh again, then =off: both forgotten
  labPieces({ ...place('#lab-pieces=iroh'), storage, out: quiet() });
  const off = labPieces({ ...place('#lab-pieces=off'), storage, out: quiet() });
  assert.equal(off.on, false);
  assert.equal(storage.getItem('raku.lab.pieces'), null);
  // storage refused: =iroh still works for this load
  assert.equal(labPieces({ ...place('#lab-pieces=iroh'), storage: null, out: quiet() }).which, 'iroh');
  // something unexpected stored: off
  const odd = memory(); odd.setItem('raku.lab.pieces', 'maybe');
  assert.equal(labPieces({ ...place(''), storage: odd, out: quiet() }).on, false);
});

test('off by default: no flag, nothing stored → off, silent, address untouched', () => {
  const { loc, hist } = place('#t=abc');
  const out = quiet();
  assert.equal(labPieces({ loc, hist, storage: memory(), out }).on, false);
  assert.deepEqual(hist.calls, []);
  assert.deepEqual(out.lines, []);
  assert.equal(labPieces({ loc, hist, storage: null, out }).on, false, 'no storage at all');
});

test('storage refused: the flag still works for this load', () => {
  const broken = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
  const { loc, hist } = place('#lab-pieces=on');
  assert.equal(labPieces({ loc, hist, storage: null, out: quiet() }).on, true);
  assert.doesNotThrow(() => labPieces({ ...place('#lab-pieces=on'), storage: broken, out: quiet() }));
});

test('pasted while Raku is open: kept from Raku\'s own listener, then a reload (the fresh load reads the flag)', () => {
  const listeners = [];
  const { loc } = place('');
  const win = { addEventListener: (t, f) => listeners.push([t, f]) };
  let reloads = 0;
  watchLabFlag({ win, loc, reload: () => { reloads += 1; } });
  let stopped = 0;
  const ev = { stopImmediatePropagation: () => { stopped += 1; } };
  loc.hash = '#t=abc';
  listeners[0][1](ev);
  assert.equal(reloads + stopped, 0, 'an ordinary address is left to Raku');
  loc.hash = '#lab-pieces=off';
  listeners[0][1](ev);
  assert.equal(stopped, 1, "Raku's own hashchange doesn't see it");
  assert.equal(reloads, 1);
  assert.equal(loc.hash, '#lab-pieces=off', 'left in the address for the fresh load');
});

test('main.js reads the lab before Raku starts and watches for the flag before Raku\'s own listener', () => {
  const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const read = src.indexOf('labPieces({ storage })');
  const watch = src.indexOf('watchLabFlag()');
  const mount = src.indexOf('mountRaku(root');
  assert.ok(read > 0 && watch > read && mount > watch, 'read, watch, then mount');
  assert.match(src, /mountRaku\(root, \{[^}]*\blab, labTiles \}\)/);
});

// The private tiles lab (part E1, E-9): #lab-private-tiles=on and =off, remembered, taken out of the address.
test('the private tiles lab: on, off, remembered on this device, taken out of the address; read before Raku starts', async () => {
  const { labSwitch } = await import('../src/lab.js');
  const { PRIVATE_TILES } = await import('../src/config.js');
  assert.deepEqual({ ...PRIVATE_TILES.lab }, { flag: 'lab-private-tiles', key: 'raku.lab.private-tiles' });
  const storage = memory();
  let at = place('#t=at%3A%2F%2Fx&a=0&lab-private-tiles=on');
  const q = quiet();
  assert.deepEqual(labSwitch({ ...at, storage, out: q }), { on: true });
  assert.equal(at.loc.hash, '#t=at%3A%2F%2Fx&a=0', 'the flag taken out, the tab kept');
  assert.match(q.lines[0], /#lab-private-tiles=off/);
  assert.deepEqual(labSwitch({ ...place(''), storage, out: quiet() }), { on: true }, 'remembered');
  assert.deepEqual(labSwitch({ ...place('#lab-private-tiles=off'), storage, out: quiet() }), { on: false });
  assert.deepEqual(labSwitch({ ...place(''), storage, out: quiet() }), { on: false }, 'forgotten');
  assert.deepEqual(labSwitch({ ...place('#lab-pieces=on'), storage, out: quiet() }), { on: false }, "the other lab's flag isn't this one");
  const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const read = src.indexOf('labSwitch({ storage, settings: PRIVATE_TILES.lab })');
  const watch = src.indexOf('watchLabFlag({ settings: PRIVATE_TILES.lab })');
  assert.ok(read > 0 && watch > read && src.indexOf('mountRaku(root') > watch);
});

test('app.js: the other source goes to renderer-host only when the lab is on; the LAB tag likewise', () => {
  const src = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(src, /lab = \{ on: false \}/, 'off unless main.js says otherwise');
  assert.match(src, /\.\.\.\(lab\.on \? \{ other: \{ base: lab\.base, raceMs: LAB_PIECES\.raceMs \} \} : \{\}\)/);
  assert.equal((src.match(/other: \{/g) || []).length, 1, 'one place hands the other source over');
  assert.match(src, /lab\.on \? h\('span', \{ class: 'lab lab-pieces'/);
  assert.match(src, /h\('span', \{ class: 'brand' \}, pot\(\), SITE\.name, [^\n]*labTag\(\)\);/, 'in the title bar');
  assert.match(src, /h\('span', \{ class: 'brand brand-small' \}, pot\(\), SITE\.name, labTag\(\)\)/, "and beside the phone's small name (Dec 4: missing at first)");
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.dependencies['renderer-host'], 'github:pyxorium/renderer-host#v0.4.0', 'the other source (0.3.0) and each piece naming its source (0.4.0, Round B)');
});

test('renderer-host 0.3.0 has the other source (createAnswers takes `other`)', async () => {
  const { mixedPiece, createPieceLog } = await import('renderer-host/other-source.js');
  assert.equal(typeof mixedPiece, 'function');
  assert.equal(typeof createPieceLog, 'function');
});
