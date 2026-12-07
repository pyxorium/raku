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
