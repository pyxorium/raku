// Daisy's saved state (claude/ship-captain-crew-plan.md, DS1 to DS14): an unfinished match against the table's bot, saved
// to a file between turns and picked up again.
//
//   - The file is the house's own tile as a plain .tile, with the match so far as its one tile-state block (the rung 2
//     sandwich, tile-save.js withState). The house writes the match (no secret seed in it) and checks it when it's opened:
//     every roll against the commitments, every score replayed; from there both houses deal fresh dice.
//   - Raku knows such a file by the tile in it: exactly the files of Daisy's pinned house, or of an earlier one on its list
//     (config.js TABLES.daisy.earlier, DS14). It never runs the file's copies, only its own pinned tiles.
//   - Each save writes a checkpoint into your account (cafe.thunderbird.daisy.checkpoint, key = the match id): the match,
//     the time and the file's address (the CID of the whole file). Only the file the checkpoint names opens, and only
//     once: Carry on marks it picked up first, and the server refuses the mark if the checkpoint changed meanwhile
//     (swapRecord), so two devices can't both take it (DS3, DS5). Public: it shows a match was saved, and when, no scores.
//
// The words and the rules here have no page parts (tested in Node); mountDaisy (daisy.js) draws the card with them.
import { h } from '../cards.js';
import { openDialog, signInForm } from '../signin-ui.js';
import { rawCid } from './pinned.js';
import { withState } from '../tile-save.js';
import { SIGNIN_PROMISE } from '../config.js';
import { SignInNeeded } from '../auth.js';

export const MATCH_FILE_NAME = 'daisy-match.tile';
export const DAISY_SAVE_WORDS = Object.freeze({
  // the save box
  title: 'Save this match as a file',
  line: 'The match moves into the file and ends here: pick it up once, in Raku, as you. Anyone you send the file to can read it. Raku also adds a public note to your account: that you saved a Daisy match, and when.',
  before: 'There’s nothing to save yet: the match hasn’t started.',
  'mid-turn': 'Bank or bust first, then save.',
  over: 'This match is over. “Save this match” at the table keeps it in your account.',
  waiting: 'The bot is playing. Raku saves when it’s your turn…',
  'no-answer': 'Couldn’t save the match just now: the table didn’t answer. Try again in a moment.',
  saved: (name) => `Saved “${name}”. Your match is inside. It opens once, in Raku, signed in as you.`,
  moved: 'Your match has moved into the file. Open the file in Raku, on any device, to carry on.',
  failed: (why) => `Couldn’t save the match: ${why}`,
  // the welcome-back card
  checking: 'Checking the match…',
  checked: 'Checked: every roll and score matches the dice. Fresh dice from here.',
  once: 'Carrying on uses this save up. To stop again later, save the match again.',
  bad: 'This match doesn’t add up, so it can’t be picked up. You can start a new one.',
  older: 'You’ve saved this match more recently. Open your newest save.',
  used: 'This save has already been picked up, so it won’t open again. If you saved the match after that, open your newest save.',
  unknown: (who) => `@${who}’s account has no note of this save, so it can’t be picked up.`,
  unreachable: 'Raku couldn’t reach your account just now to check this save.',
});

/** "You're up 12 to 7, your turn." from the house's own check of the file. */
export function standing({ scores, seat }) {
  const me = scores[seat - 1], bot = scores[seat === 1 ? 1 : 0];
  const how = me > bot ? `You’re up ${me} to ${bot}` : me < bot ? `The bot is up ${bot} to ${me}` : `It’s ${me} all`;
  return `Picking up your match against the bot. ${how}, your turn.`;
}

/** The match with your seat as the given account (you may have started signed out). The dice don't depend on it. */
export function withAccount(data, account) {
  const d = structuredClone(data);
  const p = d?.match?.players?.[d.seat - 1];
  if (!p) return null;
  p.did = account.did; p.handle = account.handle;
  return d;
}
/** Who saved it, as the file says (checked against that account's own checkpoint, and by signing in). */
export function saverOf(data) {
  const p = data?.match?.players?.[data.seat - 1];
  return p && typeof p.did === 'string' && /^did:[a-z]+:[A-Za-z0-9._:%-]+$/.test(p.did) && typeof p.handle === 'string' ? { did: p.did, handle: p.handle.slice(0, 253) } : null;
}

const isKey = (k) => typeof k === 'string' && /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/.test(k);
export function checkpointRecord(collection, { matchId, file, savedAt = new Date().toISOString() }) {
  if (!isKey(matchId)) throw new Error('match id');
  return { $type: collection, matchId, file, savedAt };
}
/** What the account's checkpoint says about this file: 'ok' | 'older' | 'used' | 'unknown'. */
export function checkpointSays(value, { matchId, file }) {
  if (!value || value.matchId !== matchId || typeof value.file !== 'string') return 'unknown';
  if (value.file !== file) return 'older';
  return value.pickedUpAt ? 'used' : 'ok';
}

const linkOf = (src) => { const l = src && (src.$link || src.ref?.$link); return typeof l === 'string' ? l : null; };
const sameFiles = (a, b) => {
  const pa = Object.keys(a || {}), pb = Object.keys(b || {});
  return pa.length > 0 && pa.length === pb.length && pa.every((p) => linkOf(a[p]?.src) && linkOf(a[p].src) === linkOf(b[p]?.src));
};
/**
 * Is this opened file a saved match of a table Raku knows? file: what readTileFile gave ({ manifest, state }).
 * → { table, house: { uri, cid } } or null (an ordinary tile file: also the house's tile with no match in it).
 * Throws when the house's record can't be read just now.
 */
export async function tableInFile(file, { tables, tileRecord }) {
  if (!file?.state || file.state.status === 'none') return null;
  const uri = file.manifest?.savedFrom?.uri;
  for (const table of Object.values(tables)) {
    if (!table.checkpoint) continue;
    const house = [table.house, ...(table.earlier || [])].find((x) => x.uri === uri);
    if (!house) continue;
    const [did, , rkey] = house.uri.replace(/^at:\/\//, '').split('/');
    const rec = await tileRecord(did, rkey);
    return rec.cid === house.cid && sameFiles(file.manifest.resources, rec.value?.tile?.resources) ? { table, house } : null;
  }
  return null;
}

/**
 * An account whose sign-in may write the checkpoint, then onReady({ did, handle }). Called straight from a press (the small
 * window can only open from one). want: the account it must be (picking up), or null for the current one (saving).
 * Unlike the table's other sign-ins it never offers "in this tab": that would reload Raku and lose the match.
 */
export function checkpointAccount({ auth, table, host, want = null, title, lede, say = () => {}, onReady }) {
  const find = () => (want ? auth.list().find((a) => a.did === want.did) : auth.current()) || null;
  const good = (a) => a && auth.coversCheckpoint(a.did, table.id);
  const done = (a) => onReady({ did: a.did, handle: a.handle });
  const cur = find();
  if (good(cur)) { auth.restore(cur.did).then((ok) => (ok && find() ? done(find()) : ask()), () => ask()); return; }
  if (cur && auth.known(cur.did)) { authorize(cur); return; }
  if (cur) {
    say(`Checking @${cur.handle}’s sign-in…`);
    Promise.resolve(auth.whenReady()).then(() => auth.restore(cur.did)).catch(() => {}).then(() => { say(''); if (good(find())) done(find()); else ask(); });
    return;
  }
  ask();

  function authorize(acct, d = null) {
    const popup = auth.openWindow();
    if (!popup) {
      const dlg = d || dialog();
      dlg.body.replaceChildren(h('h2', {}, title), h('p', { role: 'alert' }, h('b', {}, 'The sign-in window was blocked.'), ' Allow pop-ups for this page and try again.'),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => authorize(acct, dlg) }, 'Try again'), h('button', { type: 'button', onclick: () => dlg.close() }, 'Not now')));
      return;
    }
    say(`Approve “Raku” in the small window from @${acct.handle}’s account server…`);
    auth.signIn(acct.handle.includes('.') ? acct.handle : acct.did, auth.scopeFor(acct.did, table.id)).then((did) => {
      say('');
      if (did !== acct.did) { say(`That was another account. This needs @${acct.handle}.`); return; }
      if (!auth.coversCheckpoint(did, table.id)) { say('“Raku” wasn’t approved, so nothing was saved or picked up.'); return; }
      d?.close();
      done(auth.list().find((a) => a.did === did) || acct);
    }, (err) => say(err?.message || 'Couldn’t sign in.'));
  }
  function dialog() { return openDialog(host, { label: title }); }
  function ask() {
    const d = dialog();
    const status = h('p', { class: 'rk-status', role: 'status', 'aria-live': 'polite' });
    const now = find();
    const form = signInForm({
      auth, handle: want ? want.handle : '', lockHandle: !!want,
      scope: (who) => auth.scopeFor(auth.didForHandle(who), table.id),
      onDone: (did) => {
        if (want && did !== want.did) { status.textContent = `That was another account. This match belongs to @${want.handle}.`; return; }
        if (!auth.coversCheckpoint(did, table.id)) { status.textContent = '“Raku” wasn’t approved, so nothing was saved or picked up.'; return; }
        d.close();
        done(auth.list().find((a) => a.did === did) || { did, handle: want ? want.handle : did });
      },
      goHere: () => { throw new Error('signing in in this tab would reload Raku and lose this match. Allow pop-ups instead, and try again.'); },
      hereNote: 'Signing in in this tab would reload Raku and lose this match, so allow pop-ups instead.',
    });
    d.body.replaceChildren(h('h2', {}, title), h('p', { class: 'rk-lede' }, lede),
      ...(now ? [h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => authorize(now, d) }, `Continue as @${now.handle}`))] : [form.el]),
      status, h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => d.close() }, 'Not now')),
      h('div', { class: 'rk-details' }, h('p', { class: 'rk-promise' }, SIGNIN_PROMISE)));
    (now ? d.body.querySelector('button.primary') : form.input)?.focus();
  }
}

/**
 * Saves the match at the table as a file. driver: mountDaisy's (askMatch, account); houseFile(): the house's plain .tile
 * (Uint8Array); download(bytes, name); say(text, { keep }). The checkpoint is written before the file is handed over: a
 * file without one could never open. Called straight from the press.
 */
export function saveMatch({ auth, table, driver, host, houseFile, download, say, onDone = () => {} }) {
  checkpointAccount({
    auth, table, host, want: driver.account, say: (t) => say(t, { keep: !!t }),
    title: 'Sign in to save this match', lede: 'The save is tied to your account, so only you can pick it up, and only once.',
    onReady: async (account) => {
      const no = (text) => { driver.hold(false); say(text, { keep: true }); onDone(false); };
      const W = DAISY_SAVE_WORDS;
      try {
        const got = await driver.askMatch({ onWait: () => say(W.waiting, { keep: true }) });
        if (!got.ok) return no(W[got.why] || W['no-answer']);
        driver.hold(true);                                   // no more play here: the match is on its way into the file
        const data = withAccount(got.data, account);
        if (!data) return no(W['no-answer']);
        const made = await withState(await houseFile(), data);
        if (!made.ok) return no(W['no-answer']);
        const file = await rawCid(made.bytes);
        const { collection } = table.checkpoint;
        await auth.putRecord(account.did, { collection, rkey: data.match.matchId, record: checkpointRecord(collection, { matchId: data.match.matchId, file }), validate: false });
        download(made.bytes, MATCH_FILE_NAME);
        say(W.saved(MATCH_FILE_NAME), { keep: true });
        driver.moved(() => download(made.bytes, MATCH_FILE_NAME));   // (the same file again, if the download was lost)
        onDone(true);
      } catch (err) {
        console.error('[raku] daisy save failed', err);
        no(W.failed(err?.code === 'scope' ? err.message : err instanceof SignInNeeded ? 'your sign-in has run out. Try again to sign in.' : 'try again in a moment.'));
      }
      return undefined;
    },
  });
}

/** Reads the saver's checkpoint. → { says, cid, value } ; throws when the account can't be reached. */
export async function readCheckpoint({ resolver, table, saver, matchId, file }) {
  let rec;
  try { rec = await resolver.record(saver.did, table.checkpoint.collection, matchId); } catch (err) {
    if (err?.code === 'not-found') return { says: 'unknown', cid: null, value: null };
    throw err;
  }
  return { says: checkpointSays(rec.value, { matchId, file }), cid: rec.cid, value: rec.value };
}
/** Marks it picked up; the server refuses (code 'swap') if the checkpoint changed since it was read. */
export function markPickedUp({ auth, table, account, matchId, read, now = () => new Date().toISOString() }) {
  return auth.putRecord(account.did, { collection: table.checkpoint.collection, rkey: matchId, record: { ...read.value, pickedUpAt: now() }, swapRecord: read.cid, validate: false });
}
