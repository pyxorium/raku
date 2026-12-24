// Runs a game's own engine on a saved game (claude/prism-tile-plan.md, P3): the page hands over the engine's bytes (already
// checked against an approved CID by engine-runner.js) and the record; this worker loads the engine and replays the
// record in it, and answers { id, ok, problem }. A worker has no access to Raku's page, its sign-in or its storage, and
// the page ends it if it takes too long, so an engine that loops can't hold Raku up.
// A game that declares itself (Contagion, claude/contagion-tile-plan.md, CT7) is asked the standard question instead
// (standardCheck): the page hands over the essentials and the limits, and the answer comes back with the engine's full
// result, label and line, for the page to compare with the record. Ship, Captain, and Crew's is also asked for the
// player's streak (standardStreak; claude/ship-captain-crew-plan.md, SC18): the days in, two numbers out; and to replay
// many saved games at once (standardChecks; "In port", SC49).
import { checkInEngine } from './games/prism-game.js';
import { standardCheck, standardChecks, standardStreak } from './games/declared-game.js';

const CHECKS = { prism: checkInEngine };

self.onmessage = async (ev) => {
  const { id, game, bytes, record, standard, standards, streak, ask, limits } = ev.data || {};
  if (streak) {
    const r = await standardStreak(bytes, ask, limits);
    self.postMessage(r.ok ? { id, ok: true, current: r.current, longest: r.longest } : { id, ok: false, problem: String(r.problem) });
    return;
  }
  if (standards) {
    let r;
    try { r = await standardChecks(bytes, ask, limits); } catch (err) { r = { problem: `the engine failed (${err && err.message})` }; }
    self.postMessage(Array.isArray(r) ? { id, ok: true, answers: r.map((a) => (a.ok ? { ok: true, result: a.result } : { ok: false, problem: String(a.problem) })) } : { id, ok: false, problem: String(r.problem) });
    return;
  }
  if (standard) {
    let r;
    try { r = await standardCheck(bytes, ask, limits); } catch (err) { r = { ok: false, problem: `the engine failed (${err && err.message})` }; }
    self.postMessage(r.ok ? { id, ok: true, result: r.result, label: r.label, line: r.line } : { id, ok: false, problem: String(r.problem || 'the engine said no') });
    return;
  }
  const check = CHECKS[game];
  if (!check) { self.postMessage({ id, ok: false, problem: 'no engine check for this game' }); return; }
  let r;
  try { r = await check(bytes, record); } catch (err) { r = { ok: false, problem: `the engine failed (${err.message})` }; }
  self.postMessage({ id, ok: !!r.ok, problem: r.ok ? null : String(r.problem || 'the engine said no') });
};
