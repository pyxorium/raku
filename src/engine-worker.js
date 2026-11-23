// Runs a game's own engine on a saved game (claude/prism-tile-plan.md, P3): the page hands over the engine's bytes (already
// checked against an approved CID by engine-runner.js) and the record; this worker loads the engine and replays the
// record in it, and answers { id, ok, problem }. A worker has no access to Raku's page, its sign-in or its storage, and
// the page ends it if it takes too long, so an engine that loops can't hold Raku up.
import { checkInEngine } from './games/prism-game.js';

const CHECKS = { prism: checkInEngine };

self.onmessage = async (ev) => {
  const { id, game, bytes, record } = ev.data || {};
  const check = CHECKS[game];
  if (!check) { self.postMessage({ id, ok: false, problem: 'no engine check for this game' }); return; }
  let r;
  try { r = await check(bytes, record); } catch (err) { r = { ok: false, problem: `the engine failed (${err && err.message})` }; }
  self.postMessage({ id, ok: !!r.ok, problem: r.ok ? null : String(r.problem || 'the engine said no') });
};
