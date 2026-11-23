// Runs src/engine-worker.js in a Node worker thread for the tests (test/prism-saves.test.mjs): the browser's `self`
// (postMessage, onmessage) stood in by worker_threads' parentPort, so the very same worker file runs.
import { parentPort } from 'node:worker_threads';

globalThis.self = {
  postMessage: (m) => parentPort.postMessage(m),
  set onmessage(fn) { parentPort.on('message', (data) => fn({ data })); },
};
await import('../../../src/engine-worker.js');
