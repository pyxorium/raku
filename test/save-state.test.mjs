// Saving a tile's state, rung 1 (src/save-state.js; claude/tile-save-state-notes.md, SS1 to SS15): the messages, what
// counts as state worth carrying, Raku's question with its one-second wait, and handing a new tab its state once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STATE_UP, STATE_DOWN, SAVE_STATE, SAVE_STATE_WORDS, readStateMessage, startMessage, saveMessage, jsonBytes, checkState,
  createStateHost } from '../src/save-state.js';

// A clock the test turns by hand.
function fakeTimers() {
  let now = 0, n = 0;
  const due = new Map();
  return {
    setTimeout(fn, ms) { const id = ++n; due.set(id, { at: now + ms, fn }); return id; },
    clearTimeout(id) { due.delete(id); },
    advance(ms) { now += ms; for (const [id, t] of [...due]) if (t.at <= now) { due.delete(id); t.fn(); } },
    get pending() { return due.size; },
  };
}

test('the names, the shapes and the words (SS12, SS4, SS7)', () => {
  assert.equal(STATE_UP, 'tiles-protocol-up-state-payload');
  assert.equal(STATE_DOWN, 'tiles-protocol-down-state-payload');
  assert.deepEqual(startMessage({ v: 1, count: 3 }), { action: STATE_DOWN, payload: { type: 'start', data: { v: 1, count: 3 } } });
  assert.deepEqual(startMessage(), { action: STATE_DOWN, payload: { type: 'start', data: null } });
  assert.deepEqual(saveMessage('s1'), { action: STATE_DOWN, payload: { type: 'save', id: 's1' } });
  assert.equal(SAVE_STATE.waitMs, 1000);
  assert.equal(SAVE_STATE.maxBytes, 1024 * 1024);
  assert.equal(SAVE_STATE_WORDS.moved, 'Your progress isn’t saved when you close this. To keep it, save the tile as a file.');   // R2-12
  assert.equal(SAVE_STATE_WORDS.over, 'This tile started over.');
});

test('reading a tile\'s messages', () => {
  assert.deepEqual(readStateMessage({ action: STATE_UP, payload: { type: 'hello', version: 1 } }), { type: 'hello' });
  assert.deepEqual(readStateMessage({ action: STATE_UP, payload: { type: 'state', id: 's2', data: { v: 1 } } }), { type: 'state', id: 's2', data: { v: 1 } });
  // ours but not understood: let go quietly (not logged, not answered)
  for (const p of [{ type: 'hello', version: 2 }, { type: 'hello' }, { type: 'state', id: 7, data: 1 }, { type: 'state', id: 's' }, 'hello', [], null, { type: 'start' }]) {
    assert.deepEqual(readStateMessage({ action: STATE_UP, payload: p }), { type: 'other' }, JSON.stringify(p));
  }
  for (const d of [null, {}, { action: STATE_DOWN, payload: { type: 'hello', version: 1 } }, { action: 'tiles-protocol-up-data-payload', payload: { type: 'hello', version: 1 } }]) {
    assert.equal(readStateMessage(d), null);
  }
});

test('plain JSON only, measured as JSON', () => {
  assert.equal(jsonBytes({ v: 1, count: 4 }), JSON.stringify({ v: 1, count: 4 }).length);
  assert.equal(jsonBytes([1, 'two', null, true, { a: [] }]), JSON.stringify([1, 'two', null, true, { a: [] }]).length);
  assert.equal(jsonBytes('é'), 4);                                   // bytes, not characters ("é" in quotes)
  const loop = { a: 1 }; loop.self = loop;
  const deep = []; let d = deep; for (let i = 0; i < 80; i++) { const n = []; d.push(n); d = n; }
  for (const bad of [undefined, NaN, Infinity, () => 1, Symbol('x'), 10n, new Date(0), new Map(), new Uint8Array(2), { a: undefined }, [1, , 3], loop, deep, { n: NaN }]) {
    assert.equal(jsonBytes(bad), -1, String(bad));
  }
  const shared = { x: 1 };
  assert.ok(jsonBytes({ a: shared, b: shared }) > 0, 'the same object twice is not a loop');
});

test('what is worth carrying (SS10): up to 1 MB of plain JSON; null, nothing or anything else is not', () => {
  assert.deepEqual(checkState({ v: 1, count: 2 }), { ok: true, data: { v: 1, count: 2 }, bytes: 17 });
  assert.equal(checkState(undefined).why, 'no-answer');
  assert.equal(checkState(null).why, 'nothing');
  assert.equal(checkState({ n: NaN }).why, 'not-json');
  const big = 'x'.repeat(SAVE_STATE.maxBytes);                     // 1 MB of text is over 1 MB as JSON (its quotes)
  assert.equal(checkState(big).why, 'too-big');
  assert.ok(checkState('x'.repeat(SAVE_STATE.maxBytes - 2)).ok, 'exactly 1 MB is fine');
  assert.equal(checkState({ a: 'xxxx' }, { maxBytes: 8 }).why, 'too-big');
});

test('the question: answered in time from the tile asked', async () => {
  const timers = fakeTimers();
  const host = createStateHost({ timers });
  const sent = [];
  const pane = {};
  const asking = host.ask((m) => sent.push(m), pane);
  assert.deepEqual(sent, [saveMessage('s1')]);
  assert.equal(host.waiting, 1);
  assert.equal(host.answer({ type: 'state', id: 's1', data: { v: 1, count: 5 } }, pane), true);
  assert.deepEqual(await asking, { ok: true, data: { v: 1, count: 5 }, bytes: 17 });
  assert.equal(host.waiting, 0);
  assert.equal(timers.pending, 0, 'the wait is cleared');
  assert.equal(host.answer({ type: 'state', id: 's1', data: { v: 1, count: 9 } }, pane), false, 'a second answer is let go');
});

test('the question: no answer within a second (SS9)', async () => {
  const timers = fakeTimers();
  const host = createStateHost({ timers });
  const pane = {};
  const asking = host.ask(() => {}, pane);
  timers.advance(999);
  assert.equal(host.waiting, 1);
  timers.advance(1);
  assert.deepEqual(await asking, { ok: false, why: 'no-answer' });
  assert.equal(host.answer({ type: 'state', id: 's1', data: { v: 1 } }, pane), false, 'too late: let go');
});

test('the question: an answer from another tile, or to another question, is let go', async () => {
  const timers = fakeTimers();
  const host = createStateHost({ timers });
  const asked = {}, other = {};
  const asking = host.ask(() => {}, asked);
  assert.equal(host.answer({ type: 'state', id: 's1', data: { v: 1, count: 666 } }, other), false);
  assert.equal(host.answer({ type: 'state', id: 's9', data: { v: 1 } }, asked), false);
  assert.equal(host.answer({ type: 'hello' }, asked), false);
  host.answer({ type: 'state', id: 's1', data: { v: 1, count: 2 } }, asked);
  assert.deepEqual((await asking).data, { v: 1, count: 2 });
});

test('the question: a bad answer is no answer (too big, not JSON, null)', async () => {
  const timers = fakeTimers();
  const host = createStateHost({ timers, maxBytes: 16 });
  const pane = {};
  for (const [data, why] of [[{ text: 'far too long for sixteen' }, 'too-big'], [{ n: NaN }, 'not-json'], [null, 'nothing']]) {
    let id = null;
    const asking = host.ask((m) => { id = m.payload.id; }, pane);
    host.answer({ type: 'state', id, data }, pane);
    assert.equal((await asking).why, why);
  }
});

test('the question: a send that throws (the frame gone) is no answer, at once', async () => {
  const host = createStateHost({ timers: fakeTimers() });
  assert.deepEqual(await host.ask(() => { throw new Error('gone'); }, {}), { ok: false, why: 'no-answer' });
  assert.equal(host.waiting, 0);
});

test('each question its own id', () => {
  const host = createStateHost({ timers: fakeTimers() });
  const ids = [];
  host.ask((m) => ids.push(m.payload.id), {});
  host.ask((m) => ids.push(m.payload.id), {});
  assert.deepEqual(ids, ['s1', 's2']);
});

test('a new tab is handed its state once (SS11), and nothing once it closes', () => {
  const host = createStateHost({ timers: fakeTimers() });
  host.carry('t2', { uri: 'at://x/ing.dasl.masl/c', data: { v: 1, count: 3 } });
  host.carry('t3', { uri: 'at://x/ing.dasl.masl/c', over: true });
  assert.deepEqual(host.take('t2'), { uri: 'at://x/ing.dasl.masl/c', data: { v: 1, count: 3 } });
  assert.equal(host.take('t2'), null, 'only once: a reload, or Back and Forward, starts fresh');
  host.drop('t3');
  assert.equal(host.take('t3'), null);
  assert.equal(host.take('t9'), null);
  host.carry(null, { data: 1 });
  host.carry('t4', null);
  assert.equal(host.take('t4'), null);
});
