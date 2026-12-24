// Raku's approvals as public records (claude/ship-captain-crew-plan.md, SC17, SC21, SC34): one
// cafe.thunderbird.game.approval record per game in thunderbird.cafe, made from Raku's built-in list (GAME_SAVES in
// src\config.js), which stays in charge: Raku never reads these records. Run from C:\thunderbird-cafe\raku (Node 22):
//
//   node scripts/publish-approvals.mjs --dry-run   show what would be published; ask nothing, write nothing
//   node scripts/publish-approvals.mjs             publish the lexicon and each record that is new or changed
//   node scripts/publish-approvals.mjs --check     read the live records and compare them with the built-in list (before
//                                                  each release; no password)
//
// approvals-published.json keeps a copy of what was published: commit it. npm test compares the built-in list with that
// copy, so a deploy fails when they differ. The app password comes from $env:BSKY_APP_PASSWORD (or is asked for, hidden).
// The Wix TXT record _lexicon.game (value did=did:plc:6vxjigxrqizmbo56gojxico3) tells the network whose name it is.
//
// Approving a new version of a game: its files in GAME_SAVES, its date in APPROVED_AT here. Withdrawing one: out of
// GAME_SAVES, into WITHDRAWN here with both dates, so it stays listed.
import readline from 'node:readline';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAME_SAVES, APPROVALS, SITE } from '../src/config.js';

export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const PUBLISHED_FILE = join(ROOT, 'approvals-published.json');
export const LEXICON_FILE = join(ROOT, 'approvals', `${APPROVALS.collection}.json`);
export const SCHEMA = 'com.atproto.lexicon.schema';
const TXT = '_lexicon.game';
const ACCOUNT = APPROVALS.did;

/** When Raku approved each version (the commit that added it): by its engine's CID, or the game's id when it has none. */
export const APPROVED_AT = Object.freeze({
  cosmicjunkyard: '2026-11-19T15:53:36.000Z',
  bafkreierrxyrejorlhz5svmjoytchpk7cdcxifubhplz44lhj6u4l6uhra: '2026-11-23T03:16:20.000Z',        // Prism
  bafkreifms2aawbaemihyu7jnvk6zmpv3iuxsqcsjozo7brvdk5j4t5vrta: '2026-11-25T00:53:04.000Z',        // Contagion
  bafkreiav43lzidbp46hybo2cft2y2jeyhsoogtluwwfs6dyl2gahuwedx4: '2026-12-23T01:00:00.000Z',        // Ship, Captain, and Crew
});
/** Versions Raku no longer accepts: { [game id]: [{ engine?, declaration?, lexicon?, approvedAt, withdrawnAt }] }. */
export const WITHDRAWN = Object.freeze({});

/** A game's promises, from what its entry makes Raku do (the words: the lexicon's). */
export function promisesOf(g) {
  const d = g.declared, two = !!d && d.version === 2;
  return ['no-network', 'asks-before-saving',
    (g.engine || d) && 'replayed-by-engine', (g.oncePer || d) && 'one-daily-a-day',
    g.tellsPlayer === false && 'not-told-who-you-are', d && 'declaration-approved',
    two && 'declaration-in-record', two && 'streak-as-two-numbers', two && 'remembered-in-this-browser', g.port && 'list-scores-not-told-to-game'].filter(Boolean);
}

/** The records Raku's built-in list makes: { [game id, the record's key]: record }. */
export function approvalRecords(games = GAME_SAVES, { approvedAt = APPROVED_AT, withdrawn = WITHDRAWN } = {}) {
  return Object.fromEntries(Object.values(games).map((g) => {
    const sets = g.declared ? g.declared.approved.map(({ engine, declaration, lexicon }) => ({ engine, declaration, lexicon }))
      : g.engine ? g.engine.approved.map((engine) => ({ engine })) : [{}];
    const versions = sets.map((s) => {
      const at = approvedAt[s.engine || g.id];
      if (!at) throw new Error(`${g.name}: no approval date for ${s.engine || g.id} (APPROVED_AT in scripts/publish-approvals.mjs).`);
      return { ...s, approvedAt: at };
    });
    return [g.id, { $type: APPROVALS.collection, host: `${SITE.origin}/`, name: g.name, game: `at://${g.tile.did}/ing.dasl.masl/${g.tile.rkey}`, recordType: g.collection,
      versions: [...(withdrawn[g.id] || []), ...versions].sort((a, b) => (a.approvedAt < b.approvedAt ? -1 : 1)), promises: promisesOf(g) }];
  }));
}

export const readLexicon = () => JSON.parse(readFileSync(LEXICON_FILE, 'utf8'));
export const readCopy = () => (existsSync(PUBLISHED_FILE) ? JSON.parse(readFileSync(PUBLISHED_FILE, 'utf8')) : {});

// The same object, whatever the order of its keys (a server may hand a record back with its keys reordered).
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
export const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** What differs between the built-in list and a copy ({ lexicon: { text }, records: { id: { value } } }): [] when nothing. */
export function differences(copy, records = approvalRecords(), lexicon = readLexicon()) {
  const had = (copy && copy.records) || {};
  const out = [];
  if (!copy || !copy.lexicon || copy.lexicon.text !== JSON.stringify(lexicon)) out.push(`the lexicon ${lexicon.id}`);
  for (const [id, value] of Object.entries(records)) if (!had[id]) out.push(`${id} (new)`); else if (!same(had[id].value, value)) out.push(`${id} (changed)`);
  for (const id of Object.keys(had)) if (!records[id]) out.push(`${id} (no longer in Raku's list: list its versions as withdrawn instead)`);
  return out;
}

async function getJson(fetchImpl, url, init) {
  const res = await fetchImpl(url, init);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  if (!res.ok) throw new Error((body && (body.message || body.error)) || `Request failed (${res.status})`);
  return body;
}
async function home(fetchImpl) {
  const doc = await getJson(fetchImpl, `https://plc.directory/${ACCOUNT}`);
  const svc = (doc.service || []).find((s) => s.type === 'AtprotoPersonalDataServer' || String(s.id).endsWith('#atproto_pds'));
  if (!svc) throw new Error("Could not find thunderbird.cafe's server.");
  const aka = (doc.alsoKnownAs || []).find((a) => a.startsWith('at://'));
  return { pds: String(svc.serviceEndpoint).replace(/\/+$/, ''), handle: aka ? aka.slice(5) : ACCOUNT };
}
const readBack = (fetchImpl, pds, collection, rkey) => getJson(fetchImpl, `${pds}/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(ACCOUNT)}&collection=${collection}&rkey=${encodeURIComponent(rkey)}`);

/** --check: the live records against the built-in list. → { ok, problems }. */
export async function runCheck({ fetchImpl = fetch, log = console.log, records = approvalRecords() } = {}) {
  const { pds, handle } = await home(fetchImpl);
  const live = await getJson(fetchImpl, `${pds}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(ACCOUNT)}&collection=${APPROVALS.collection}&limit=100`);
  const byId = Object.fromEntries((live.records || []).map((r) => [String(r.uri).split('/').pop(), r.value]));
  const problems = [
    ...Object.entries(records).filter(([id, v]) => !byId[id] || !same(byId[id], v)).map(([id]) => `${id}: ${byId[id] ? 'the live record differs from' : 'no live record, but it is in'} Raku's list`),
    ...Object.keys(byId).filter((id) => !records[id]).map((id) => `${id}: a live record for a game that isn't in Raku's list`),
  ];
  if (problems.length) { log(`\n@${handle}'s public approvals don't match Raku's built-in list:`); for (const p of problems) log(`  - ${p}`); }
  else log(`\n@${handle}'s ${Object.keys(records).length} public approvals match Raku's built-in list.`);
  return { ok: !problems.length, problems };
}

export async function runPublish({ fetchImpl = fetch, ask, askHidden, log = console.log, dryRun = false, env = process.env, records = approvalRecords(), lexicon = readLexicon(),
  readPublished = readCopy, writePublished = (o) => writeFileSync(PUBLISHED_FILE, `${JSON.stringify(o, null, 2)}\n`), now = () => new Date().toISOString() } = {}) {
  const { pds, handle } = await home(fetchImpl);
  const had = readPublished() || {};
  const lexiconDue = !had.lexicon || had.lexicon.text !== JSON.stringify(lexicon);
  const due = Object.entries(records).filter(([id, v]) => !had.records?.[id] || !same(had.records[id].value, v));
  log(`\nAccount: @${handle} (${ACCOUNT}), server ${pds}`);
  if (!lexiconDue && !due.length) { log('\nThe approvals are already published as they are (see approvals-published.json). Nothing to do.'); return { changed: false, due: [] }; }
  log('\nThis will publish:');
  if (lexiconDue) log(`  - the record type ${lexicon.id}, as ${SCHEMA}/${lexicon.id}${had.lexicon ? ' (changed)' : ' (new)'}`);
  for (const [id, v] of due) {
    log(`  - ${v.name}, as ${APPROVALS.collection}/${id}${had.records?.[id] ? ' (changed)' : ' (new)'}`);
    for (const x of v.versions) log(`      ${x.withdrawnAt ? 'withdrawn' : 'approved'} ${(x.withdrawnAt || x.approvedAt).slice(0, 10)}${x.engine ? `, engine ${x.engine}` : ', no files of its own to approve'}`);
    log(`      promises: ${v.promises.join(', ')}`);
  }
  log('It is public. Nothing else in the account is touched.');
  const names = [...(lexiconDue ? [lexicon.id] : []), ...due.map(([id]) => id)];
  if (dryRun) { log('\nDry run: nothing was written.'); return { changed: false, due: names }; }

  let password = (env.BSKY_APP_PASSWORD || '').trim();
  if (password) log(`\nUsing the app password in $env:BSKY_APP_PASSWORD (${password.length} characters).`);
  else password = await askHidden(`\nApp password for @${handle} (hidden): `);
  if (!password) throw new Error('No app password given; nothing was published.');
  const session = await getJson(fetchImpl, `${pds}/xrpc/com.atproto.server.createSession`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: ACCOUNT, password }) });
  if (session.did !== ACCOUNT) throw new Error('That app password belongs to a different account; nothing was published.');
  const yes = (await ask('Publish now? [y/N] ')).trim().toLowerCase();
  if (yes !== 'y' && yes !== 'yes') { log('Stopped; nothing was published.'); return { changed: false, due: names }; }

  const out = { ...had, account: { handle, did: ACCOUNT }, records: { ...had.records } };
  const put = async (collection, rkey, record) => {
    const r = await getJson(fetchImpl, `${pds}/xrpc/com.atproto.repo.putRecord`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessJwt}` },
      body: JSON.stringify({ repo: ACCOUNT, collection, rkey, record }) });
    const back = await readBack(fetchImpl, pds, collection, rkey);
    if (!back || !same(back.value, record)) throw new Error(`${rkey} didn't read back as written.`);
    log(`  done: https://pdsls.dev/${r.uri}`);
    return { uri: r.uri, cid: r.cid };
  };
  log('');
  if (lexiconDue) { out.lexicon = { ...(await put(SCHEMA, lexicon.id, { $type: SCHEMA, ...lexicon })), text: JSON.stringify(lexicon), publishedAt: now() }; writePublished(out); }
  for (const [id, value] of due) { out.records[id] = { ...(await put(APPROVALS.collection, id, value)), value, publishedAt: now() }; writePublished(out); }
  log(`\nPublished, and read back to check. The Wix TXT record ${TXT} (value did=${ACCOUNT}) must be in place.`);
  log('Commit approvals-published.json. Delete this app password once you are done with it (Bluesky: Settings > Privacy and security > App passwords).');
  return { changed: true, due: names, published: out };
}

function makeAsk() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  let muted = false;
  const write = rl._writeToOutput.bind(rl);
  rl._writeToOutput = (s) => { if (!muted || s.includes('\n')) write(muted ? '\n' : s); };
  const ask = (q) => new Promise((r) => rl.question(q, r));
  const askHidden = (q) => new Promise((r) => { process.stdout.write(q); muted = true; rl.question('', (a) => { muted = false; r(a.trim()); }); });
  return { ask, askHidden, close: () => rl.close() };
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const args = process.argv.slice(2);
  if (args.includes('--check')) runCheck().then((r) => { if (!r.ok) process.exitCode = 1; }).catch((err) => { console.error(`\n${err.message}`); process.exitCode = 1; });
  else {
    const io = makeAsk();
    runPublish({ ask: io.ask, askHidden: io.askHidden, dryRun: args.includes('--dry-run') })
      .catch((err) => { console.error(`\n${err.message}`); process.exitCode = 1; }).finally(() => io.close());
  }
}
