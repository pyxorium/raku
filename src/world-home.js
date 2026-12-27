// Your home in Dango Blocks, chosen in My worlds (claude/dango-blocks-plan.md, DG97 to DG100). The world Dango Blocks opens for
// you is the one marked home: true and saved last (companion.js, findHomes); "Make this my home" moves that mark:
//   - only to a world that began in Dango Blocks (canBeHome: its recipe says so; copies and "Save as a new world" keep it);
//   - the new one is marked first, dated so that it wins whatever the others say, and only then is the mark taken off the
//     others: if that fails, the right world opens all the same, and `left` says which are still marked;
//   - only the mark changes (and the new home's updatedAt). Each record is read again just before it is written, and a public
//     one is written only if it hasn't changed since;
//   - a private world's mark is in its own space and in its entry in your list (savePrivateWorldValue writes both); nothing
//     public ever says which private world is a home.
// No DOM here (tested in Node); world-pages.js draws the mark and the button.
import { WORLDS } from './config.js';
import { readWorldRecord } from './worlds.js';
import { readOwnPrivateWorld, savePrivateWorldValue } from './private-worlds.js';

/** May this world (readWorldRecord's) be a home? Only one that began in Dango Blocks. */
export const canBeHome = (world) => !!(world && world.recipe && world.recipe.generator === 'dango');

/** A record with the mark, or without it: a copy, everything else as it was. at: the new home's updatedAt. */
export function markedHome(value, at) { return { ...value, home: true, updatedAt: at }; }
export function unmarkedHome(value) { const v = { ...value }; delete v.home; return v; }

/** When the new home is dated: now, or just after the latest of the others (a clock that was ahead must not win). */
export function homeStamp(others, now = Date.now()) {
  const last = Math.max(0, ...others.map((x) => Date.parse(x.at) || 0));
  return new Date(Math.max(now, last + 1)).toISOString();
}

/**
 * Makes `target` the home. target: { uri, private? }; homes: the worlds marked now (findHomes, just read), the same shape;
 * readPublic(uri) → { cid, value }; privates: listPrivateWorlds' entries.
 * → { changed: [{ uri, value, cid }], left: [{ uri }] } (left: still marked, couldn't be changed). Throws when the target
 * itself couldn't be marked: nothing else has been touched then.
 */
export async function makeHome({ auth, did, target, homes, readPublic, privates = [], now = Date.now }) {
  const others = homes.filter((x) => x.uri !== target.uri);
  const changed = [];
  async function write(world, change) {
    if (world.private) {
      const entry = privates.find((e) => e.uri === world.uri);
      if (!entry) throw new Error('it isn’t in your list of private worlds');
      const got = await readOwnPrivateWorld({ auth, did, entry });
      const out = await savePrivateWorldValue({ auth, did, entry, value: change(got.value) });
      if (!out.listed) throw new Error('your list of private worlds couldn’t be updated');
      changed.push({ uri: world.uri, value: out.record, cid: out.cid });
    } else {
      const got = await readPublic(world.uri);
      const value = change(got.value);
      const out = await auth.putRecord(did, { collection: WORLDS.collection, rkey: world.uri.split('/').pop(), record: value, swapRecord: got.cid });
      changed.push({ uri: world.uri, value, cid: out.cid });
    }
  }
  const at = homeStamp(others, now());
  await write(target, (v) => {
    if (!canBeHome(readWorldRecord(v).world)) throw new Error('only a world that began in Dango Blocks can be your home');
    return markedHome(v, at);
  });
  const left = [];
  for (const x of others) {
    try { await write(x, unmarkedHome); } catch (err) {
      if (err && (err.code === 'not-found')) continue;              // (deleted meanwhile: nothing left to unmark)
      left.push({ uri: x.uri });
    }
  }
  return { changed, left };
}

export const HOME_WORDS = Object.freeze({
  mark: 'Your home',
  button: 'Make this my home',
  done: (title) => `“${title}” is your home now. Dango Blocks opens there next time.`,
  left: (title, old) => `“${title}” is your home now, but “${old}” is still marked too. Press “Make this my home” again to fix that.`,
  failed: (why) => `Couldn’t change your home: ${why || 'try again'}.`,
  scope: 'Approve “Raku” again (the account menu: sign in again) to choose your home.',
});
