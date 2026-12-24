// Games that declare themselves (claude/contagion-tile-plan.md, CT2, CT6, CT7, CT9, CT12): the tile hands over its record
// check, house rules and guardrails, so Raku keeps no copy of the game's rules. Three files in the tile, approved together
// by their CIDs (GAME_SAVES[...].declared.approved in config.js):
//   - the declaration (declaration.json): what the game asks of a host and promises (network, identity, writes, reads,
//     the engine's limits and calls, the house rules as data, the statement Raku shows when asking);
//   - the lexicon copy: the record's shape, checked here by one general checker driven by it (shape as data, CT6);
//   - the engine (engine.wasm): asked the standard questions (version 1: std_check_daily / std_check_free, std_label,
//     std_line) in a worker of its own; it checks the meaning (legal moves, mode fields) and answers with the full
//     result, which must equal the record field by field (meaning as code).
// Raku's own ceilings stay regardless: the game's own collection only, one record per save, and the declaration may only
// narrow what Raku does (RAKU_CEILINGS), never widen it. No DOM: the worker side (standardCheck) and the page side
// (everything else) both live here, tested in Node (test/contagion-saves.test.mjs).
//
// The first such game is Contagion (pyxorium/contagion-tile); a later round can move Prism onto this path (CT2).
//
// Version 2 (claude/ship-captain-crew-plan.md, SC31; Ship, Captain, and Crew): strict. Version 1 lets entries it doesn't
// know go by, so a game could state a promise Raku never keeps; version 2 has one shape, every entry known and agreed,
// and anything else is refused (checkDeclaration2). New in it: the declaration's own CID in the record, the streak
// (counted by Raku with the engine, the game told two numbers), a game remembered in this browser, free play never
// saved, no file with progress, the picked days. A game's entry says which version it speaks (declared.version in
// config.js; 1 when it doesn't), so Contagion is checked exactly as before.

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isDatetime = (s) => typeof s === 'string' && s.length <= 64 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/.test(s) && !Number.isNaN(Date.parse(s));
const isCid = (s) => typeof s === 'string' && /^b[a-z2-7]{20,100}$/.test(s);
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Raku's own limits for any declared game: a declaration may ask for less, never more (CT12). */
export const RAKU_CEILINGS = Object.freeze({
  engineBytes: 64 * 1024, engineMemoryBytes: 1024 * 1024, engineMs: 1000,
  declarationBytes: 16 * 1024, lexiconBytes: 64 * 1024, recordBytes: 16 * 1024, moves: 64,
  dailyAtMost: 1, dailyWindow: Object.freeze(['today', 'yesterday']),
});

/** "2026-11-24" → [2026, 11, 24], or null if it isn't a real calendar day. */
export function parseDay(day) {
  const m = typeof day === 'string' ? DAY.exec(day) : null;
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return [y, mo, d];
}
/** The calendar day in a time zone at this moment, "2026-11-24". */
export function dayIn(timeZone, date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
export function dayBefore(day) {
  const [y, m, d] = parseDay(day);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

// ---------- the declaration ----------

/**
 * Is this declaration one Raku can honour for this game, within Raku's own ceilings (CT12)? null when it is, else what's
 * wrong. game: the GAME_SAVES entry (its collection and declared.paths).
 */
export function checkDeclaration(d, game, ceilings = RAKU_CEILINGS) {
  if (declaredVersion(game) === 2) return checkDeclaration2(d, game.collection, ceilings);
  if (!isObj(d) || d.declaration !== 1) return 'not a version 1 declaration';
  if (typeof d.statement !== 'string' || !d.statement.trim() || d.statement.length > 300) return 'statement';
  if (d.network !== 'none') return 'network: Raku saves only games that use no network';
  if (d.identity !== 'none') return 'identity: Raku saves only games that are not told who is playing';
  const e = d.engine;
  if (!isObj(e) || typeof e.path !== 'string' || !e.path.startsWith('/') || e.standard !== 1 || e.imports !== 'none') return 'engine';
  const lim = e.limits;
  if (!isObj(lim) || !isInt(lim.bytes, 1, ceilings.engineBytes) || !isInt(lim.memoryBytes, 1, ceilings.engineMemoryBytes) || !isInt(lim.milliseconds, 1, ceilings.engineMs)) return 'engine limits beyond Raku\'s';
  if (!isObj(e.essentials) || !Object.keys(e.essentials).length) return 'engine essentials';
  for (const [mode, x] of Object.entries(e.essentials)) {
    const calls = { std_check_daily: ['year', 'month', 'day', 'moveCount'], std_check_free: ['seed', 'moveCount'] };
    if (!isObj(x) || !calls[x.call] || JSON.stringify(x.args) !== JSON.stringify(calls[x.call]) || !Array.isArray(x.fields) || !x.fields.includes('mode')) return `engine essentials for ${mode}`;
  }
  if (!isObj(e.moves) || typeof e.moves.field !== 'string' || e.moves.input !== 'std_input') return 'engine moves';
  if (!isObj(e.answers) || e.answers.label !== 'std_label' || e.answers.line !== 'std_line') return 'engine answers';
  if (!isObj(d.lexicon) || d.lexicon.id !== game.collection || typeof d.lexicon.path !== 'string' || !d.lexicon.path.startsWith('/')) return 'lexicon';
  const w = d.writes;
  if (!isObj(w) || w.collection !== game.collection || w.perSave !== 1 || !isInt(w.maxBytes, 1, ceilings.recordBytes)) return 'writes beyond Raku\'s';
  if (JSON.stringify(w.hostAdds) !== JSON.stringify(['$type', 'game', 'engine', 'createdAt'])) return 'writes: what the host adds';
  if (!Array.isArray(d.reads) || !d.reads.every((r) => isObj(r) && r.collection === game.collection && r.by === 'the host' && r.whose === "the player's own")) return 'reads beyond the player\'s own games of this kind';
  const h = d.houseRules;
  if (!isObj(h) || !isObj(h.modes)) return 'house rules';
  for (const mode of Object.keys(e.essentials)) if (!isObj(h.modes[mode])) return `house rules for ${mode}`;
  for (const [mode, m] of Object.entries(h.modes)) {
    if (!e.essentials[mode] || !Array.isArray(m.requires) || !Array.isArray(m.forbids)) return `house rules for ${mode}`;
  }
  const daily = h.daily;
  if (h.modes.daily) {
    // The daily game: at most once a day per account, inside Raku's window (today or yesterday) and no wider.
    if (!isObj(daily) || !isInt(daily.atMost, 1, ceilings.dailyAtMost) || daily.per !== 'day' || typeof daily.dayField !== 'string' || typeof daily.timeZone !== 'string') return 'house rules: daily beyond Raku\'s (at most one a day)';
    try { dayIn(daily.timeZone); } catch { return 'house rules: daily time zone'; }
    if (!Array.isArray(daily.window) || !daily.window.length || !daily.window.every((x) => ceilings.dailyWindow.includes(x))) return 'house rules: daily window beyond today and yesterday';
  }
  return null;
}

// ---------- the declaration, version 2 (SC31): strict ----------

/** The version of the declaration this game speaks (GAME_SAVES[...].declared.version): 1 unless its entry says 2. */
export const declaredVersion = (game) => (game && game.declared && game.declared.version === 2 ? 2 : 1);

/** Raku's limits on what version 2 adds: a remembered game's size, and how many days a streak is counted from. */
export const RAKU_CEILINGS_2 = Object.freeze({ rememberBytes: 4096, streakDays: 4000 });

const whole = (lo, hi) => (v) => isInt(v, lo, hi);
const is = (want) => (v) => JSON.stringify(v) === JSON.stringify(want);
const words = (max) => (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const filePath = (v) => typeof v === 'string' && /^\/[\w.-]+$/.test(v);

// The only shape a version 2 declaration may have (as test/declaration-v2.mjs in pyxorium/shipcaptaincrew-tile): a
// function checks a value, an object an object's exact entries.
const version2 = (collection, c) => ({
  declaration: is(2), name: words(100), about: words(1000), statement: words(300),
  network: is('none'), identity: is('none'),
  engine: {
    path: filePath, standard: is(1), imports: is('none'),
    limits: { bytes: whole(1, c.engineBytes), memoryBytes: whole(1, c.engineMemoryBytes), milliseconds: whole(1, c.engineMs) },
    essentials: { daily: { call: is('std_check_daily'), args: is(['year', 'month', 'day', 'moveCount']), fields: is(['mode', 'day', 'moves']) } },
    moves: { field: is('moves'), input: is('std_input'), encoding: words(200) },
    answers: { result: words(200), reason: words(200), label: is('std_label'), line: is('std_line') },
    streak: { call: is('std_streak'), args: is(['dayCount', 'year', 'month', 'day']), input: is('std_input'), cap: is('std_days_cap'), encoding: words(300), answer: words(200) },
  },
  lexicon: { path: filePath, id: is(collection) },
  writes: { collection: is(collection), perSave: is(1), maxBytes: whole(1, c.recordBytes), hostAdds: is(HOST_FIELDS_2) },
  reads: is([{ collection, whose: "the player's own", by: 'the host', why: ['the once-a-day rule', 'the streak'] }]),
  tells: { streak: is(['current', 'longest']) },
  remembers: { what: is('the games on the page'), where: is('this browser'), by: is('the host'), slot: is('one for each account, and one for signed out'),
    maxBytes: whole(1, RAKU_CEILINGS_2.rememberBytes), until: { daily: is('the end of its day'), free: is('another free game takes its place') } },
  files: is('never with progress'),
  neverSaved: is(['free']),
  days: words(300),
  houseRules: { modes: { daily: { requires: is(['day']), forbids: is(['seed']) } },
    daily: { atMost: is(1), per: is('day'), dayField: is('day'), timeZone: is('America/Denver'), window: is(['today', 'yesterday']) } },
});

/** null when Raku can honour this version 2 declaration whole, else the entry it can't (or doesn't know). */
export function checkDeclaration2(d, collection, ceilings = RAKU_CEILINGS) {
  const look = (rule, v, at) => {
    if (typeof rule === 'function') return rule(v) ? null : at;
    if (!isObj(v)) return at || 'not an object';
    const under = at ? `${at}.` : '';
    for (const k of Object.keys(v)) if (!Object.hasOwn(rule, k)) return `${under}${k} (an entry Raku doesn't know)`;
    for (const k of Object.keys(rule)) { const bad = look(rule[k], v[k], `${under}${k}`); if (bad) return bad; }
    return null;
  };
  if (!isObj(d) || d.declaration !== 2) return 'not a version 2 declaration';
  return look(version2(collection, ceilings), d, '');
}

// ---------- the record's shape, from the lexicon (CT6) ----------

/**
 * null when the record fits the lexicon's main record exactly (everything required there, nothing unknown, every value
 * of its declared type and within its limits), else what's wrong. Covers the parts of the lexicon language a game record
 * uses: string (enum, knownValues, minLength, maxLength, format datetime and cid), integer (minimum, maximum), boolean,
 * array (items, minLength, maxLength), ref (com.atproto.repo.strongRef, or #local to an object in the same lexicon).
 */
export function checkShape(lexicon, record) {
  const main = lexicon && lexicon.defs && lexicon.defs.main;
  if (!main || main.type !== 'record' || !isObj(main.record)) return 'the lexicon has no record';
  if (!isObj(record)) return 'not an object';
  if (record.$type !== undefined && record.$type !== lexicon.id) return '$type';
  const { $type, ...rest } = record;
  return object(lexicon, main.record, rest, '');
}
function object(lex, def, v, at) {
  if (!isObj(v)) return `${at || 'record'} not an object`;
  for (const k of def.required || []) if (!(k in v)) return `${at}${k} missing`;
  for (const [k, val] of Object.entries(v)) {
    const p = def.properties && def.properties[k];
    if (!p) return `unknown field ${at}${k}`;
    const bad = value(lex, p, val, `${at}${k}`);
    if (bad) return bad;
  }
  return null;
}
function value(lex, p, v, at) {
  switch (p.type) {
    case 'string':
      if (typeof v !== 'string') return at;
      if (p.minLength !== undefined && v.length < p.minLength) return at;
      if (p.maxLength !== undefined && v.length > p.maxLength) return at;
      if (p.enum && !p.enum.includes(v)) return at;
      if (p.format === 'datetime' && !isDatetime(v)) return at;
      if (p.format === 'cid' && !isCid(v)) return at;
      return null;
    case 'integer':
      if (!Number.isInteger(v)) return at;
      if (p.minimum !== undefined && v < p.minimum) return at;
      if (p.maximum !== undefined && v > p.maximum) return at;
      return null;
    case 'boolean':
      return typeof v === 'boolean' ? null : at;
    case 'array':
      if (!Array.isArray(v)) return at;
      if (p.minLength !== undefined && v.length < p.minLength) return at;
      if (p.maxLength !== undefined && v.length > p.maxLength) return at;
      for (let i = 0; i < v.length; i++) { const bad = value(lex, p.items || {}, v[i], `${at}[${i}]`); if (bad) return bad; }
      return null;
    case 'ref':
      if (p.ref === 'com.atproto.repo.strongRef') {
        return isObj(v) && Object.keys(v).length === 2 && typeof v.uri === 'string' && /^at:\/\/did:[a-z]+:[a-zA-Z0-9._:%-]+\/ing\.dasl\.masl\/[a-zA-Z0-9._~:-]{1,512}$/.test(v.uri) && isCid(v.cid) ? null : at;
      }
      if (typeof p.ref === 'string' && p.ref.startsWith('#')) {
        const d = lex.defs && lex.defs[p.ref.slice(1)];
        if (!d || d.type !== 'object') return `${at} (the lexicon's ${p.ref})`;
        return object(lex, d, v, `${at}.`);
      }
      return `${at} (a ref Raku doesn't check)`;
    default:
      return `${at} (a type Raku doesn't check)`;
  }
}

// ---------- what Raku takes from a tile, and the house rules ----------

const HOST_FIELDS = ['$type', 'game', 'engine', 'createdAt'];
const HOST_FIELDS_2 = ['$type', 'game', 'engine', 'declaration', 'createdAt'];      // (SC16: the declaration's CID too)
const hostFields = (version) => (version === 2 ? HOST_FIELDS_2 : HOST_FIELDS);

/**
 * The record Raku would write for a declared game's write-record, before its files are fetched (decideWrite runs this):
 * the game's own fields (never the ones the host adds), the game's address and version from the tile Raku actually ran,
 * and when. Its shape, house rules and meaning are checked next, with the game's own files (checkDeclared).
 */
export const hostRecordFor = (collection, version = 1) => (sent, { game, now = new Date() }) => {
  if (!isObj(sent)) return { problem: 'not an object' };
  const taken = hostFields(version).find((k) => k in sent);
  if (taken) return { problem: `the game sent ${taken}, which only the host fills in` };
  return { record: { $type: collection, game: { uri: game.uri, cid: game.cid }, ...structuredClone(sent), createdAt: now.toISOString() } };
};

/**
 * The house rules (the declaration's houseRules), checked on a record. → null, or what breaks them. until: for a game
 * already saved, some time ago ("In port", SC49): any real day up to this one, not only the window for saving.
 */
export function checkHouseRules(d, record, now = new Date(), { until = null } = {}) {
  const modes = d.houseRules.modes;
  const m = modes[record.mode];
  if (!m) return 'mode';
  for (const f of m.requires) if (record[f] === undefined) return `${record.mode} needs ${f}`;
  for (const f of m.forbids) if (record[f] !== undefined) return `${record.mode} never carries ${f}`;
  if (record.mode === 'daily' && d.houseRules.daily) {
    const r = d.houseRules.daily;
    const day = record[r.dayField];
    if (!parseDay(day)) return 'day';
    if (until !== null) return day <= until ? null : 'day (after today)';
    const today = dayIn(r.timeZone, now);
    const allowed = r.window.map((w) => (w === 'today' ? today : dayBefore(today)));
    if (!allowed.includes(day)) return `day (only ${r.window.join(' or ')}'s daily game)`;
  }
  return null;
}

/**
 * The essentials the engine is asked about (the declaration's engine.essentials for the record's mode), with the moves
 * as their positions in the lexicon's list of move words (CT14). → { call, args, moves } or { problem }.
 */
export function essentials(d, lexicon, record) {
  const x = d.engine.essentials[record.mode];
  if (!x) return { problem: 'mode' };
  const field = d.engine.moves.field;
  const words = lexicon.defs.main.record.properties[field]?.items?.enum;
  if (!Array.isArray(words) || !words.length) return { problem: 'the lexicon lists no move words' };
  const moves = (record[field] || []).map((w) => words.indexOf(w));
  if (moves.some((i) => i < 0 || i > 255)) return { problem: 'a move that isn\'t one' };
  if (moves.length > RAKU_CEILINGS.moves) return { problem: 'too many moves' };
  let args;
  if (x.call === 'std_check_daily') {
    const p = parseDay(record.day);
    if (!p) return { problem: 'day' };
    args = [p[0], p[1], p[2], moves.length];
  } else {
    if (!isInt(record.seed, 0, 0xffffffff)) return { problem: 'seed' };
    args = [record.seed, moves.length];
  }
  return { call: x.call, args, moves };
}

/** The game's own fields of a record (what the engine answers with): everything but what the host adds. */
export const gameFields = (record, version = 1) => Object.fromEntries(Object.entries(record).filter(([k]) => !hostFields(version).includes(k)));

/** The same JSON value, whatever the order of object keys. */
export function sameValue(a, b) {
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && sameValue(a[k], b[k]));
  }
  return a === b;
}

// ---------- the engine, in its own worker (engine-worker.js calls this) ----------

/**
 * Inside the engine's worker: load the bytes (no imports, starting memory within limits.memoryBytes), write the moves at
 * std_input, ask std_check_daily or std_check_free, read the answer. → { ok: true, result, label, line } or { ok: false,
 * problem } (the engine's own reason when it says the game isn't valid).
 */
export async function standardCheck(bytes, ask, limits) {
  let x;
  try {
    // (standardChecks hands over the engine compiled, its size checked)
    const module = bytes instanceof WebAssembly.Module ? bytes : await compileEngine(bytes, limits);
    if (!module) return { ok: false, problem: 'the engine is too big' };
    if (WebAssembly.Module.imports(module).length !== 0) return { ok: false, problem: 'the engine asks for imports' };
    const instance = await WebAssembly.instantiate(module, {});
    x = instance.exports;
    if (!(x.memory instanceof WebAssembly.Memory)) return { ok: false, problem: 'the engine has no memory' };
    if (x.memory.buffer.byteLength > limits.memoryBytes) return { ok: false, problem: 'the engine asks for too much memory' };
    for (const f of ['std_version', 'std_input', 'std_input_cap', 'std_output', 'std_output_len', 'std_label', 'std_line', ask.call]) {
      if (typeof x[f] !== 'function') return { ok: false, problem: `the engine has no ${f}` };
    }
    if (x.std_version() !== 1) return { ok: false, problem: 'the engine speaks another version of the standard questions' };
  } catch (err) {
    return { ok: false, problem: `the engine wouldn't load (${err && err.message})` };
  }
  try {
    if (ask.moves.length > x.std_input_cap()) return { ok: false, problem: 'too many moves' };
    new Uint8Array(x.memory.buffer, x.std_input(), ask.moves.length).set(ask.moves);
    const ok = x[ask.call](...ask.args);
    const dec = new TextDecoder('utf-8', { fatal: true });
    const read = (len) => {
      if (!isInt(len, 0, 16 * 1024)) throw new Error('an answer too long');
      return dec.decode(new Uint8Array(x.memory.buffer, x.std_output(), len));
    };
    const text = read(x.std_output_len());
    if (ok !== 1) return { ok: false, problem: text.slice(0, 200) || 'the engine said no' };
    const result = JSON.parse(text);
    const label = read(x.std_label()).slice(0, 120);
    const line = read(x.std_line()).slice(0, 200);
    return { ok: true, result, label, line };
  } catch (err) {
    return { ok: false, problem: `the engine failed (${err && err.message})` };
  }
}

async function compileEngine(bytes, limits) {
  const buf = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
  return buf.byteLength > limits.bytes ? null : WebAssembly.compile(buf);
}

/** Inside the engine's worker: many saved games, one after another, each in the engine started afresh ("In port", SC49).
 *  → [standardCheck's answer, …], in order; or { problem } when the engine wouldn't load at all. */
export async function standardChecks(bytes, asks, limits) {
  let module;
  try { module = await compileEngine(bytes, limits); } catch (err) { return { problem: `the engine wouldn't load (${err && err.message})` }; }
  if (!module) return { problem: 'the engine is too big' };
  const out = [];
  for (const ask of asks) out.push(await standardCheck(module, ask, limits));
  return out;
}

/** The day as a whole number of days since 1970-01-01, as the streak question takes it; null if it isn't a real day. */
export function dayNumber(day) {
  const p = parseDay(day);
  return p ? Date.UTC(p[0], p[1] - 1, p[2]) / 86400000 : null;
}

/**
 * Inside the engine's worker: the streak question (SC18, SC30). ask: { days: whole days since 1970, today: [y, m, d] }.
 * The rule lives in the engine; Raku only lists the days. → { ok: true, current, longest } or { ok: false, problem }.
 */
export async function standardStreak(bytes, ask, limits) {
  try {
    const buf = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
    if (buf.byteLength > limits.bytes) return { ok: false, problem: 'the engine is too big' };
    const module = await WebAssembly.compile(buf);
    if (WebAssembly.Module.imports(module).length !== 0) return { ok: false, problem: 'the engine asks for imports' };
    const x = (await WebAssembly.instantiate(module, {})).exports;
    if (!(x.memory instanceof WebAssembly.Memory) || x.memory.buffer.byteLength > limits.memoryBytes) return { ok: false, problem: 'the engine asks for too much memory' };
    for (const f of ['std_version', 'std_input', 'std_output', 'std_output_len', 'std_days_cap', 'std_streak']) if (typeof x[f] !== 'function') return { ok: false, problem: `the engine has no ${f}` };
    if (x.std_version() !== 1) return { ok: false, problem: 'the engine speaks another version of the standard questions' };
    const n = ask.days.length;
    if (n > x.std_days_cap()) return { ok: false, problem: 'too many days' };
    const view = new DataView(x.memory.buffer, x.std_input(), n * 4);
    ask.days.forEach((d, i) => view.setInt32(i * 4, d, true));
    const ok = x.std_streak(n, ...ask.today);
    const len = x.std_output_len();
    if (!isInt(len, 0, 1024)) return { ok: false, problem: 'an answer too long' };
    const text = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(x.memory.buffer, x.std_output(), len));
    if (ok !== 1) return { ok: false, problem: text.slice(0, 200) || 'the engine said no' };
    const { current, longest } = JSON.parse(text);
    if (!isInt(longest, 0, n) || !isInt(current, 0, longest)) return { ok: false, problem: 'a streak that can\'t be' };
    return { ok: true, current, longest };
  } catch (err) {
    return { ok: false, problem: `the engine failed (${err && err.message})` };
  }
}

// ---------- what Raku shows and how it keeps once a day (from the declaration and the engine's own words) ----------

/** "Nov 24" for "2026-11-24". */
export function shortDay(day) {
  const [y, m, d] = parseDay(day);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/**
 * The parts of a game's GAME_SAVES entry that come from its declaration and its engine's answers, for this record: its
 * label and description in the prompt (the engine's words and the declaration's statement), and once a day per account
 * (oncePer, onceSince, onceTaken: savedBefore in game-saves.js reads the account's own repo with them).
 */
export function rulesFor(game, d, answer) {
  const daily = d.houseRules.daily;
  const freeOpen = d.houseRules.modes.free && (!d.houseRules.free || d.houseRules.free.atMost === null);
  return {
    label: () => answer.label,
    describe: () => `The engine's own check: ${answer.line}. The record holds your moves, so anyone can replay the game with ${game.name}'s own engine to check it. ${d.statement}`,
    oncePer: daily ? (record) => (record && record.mode === 'daily' && typeof record[daily.dayField] === 'string' ? record[daily.dayField] : null) : () => null,
    onceSince: (day) => Date.parse(`${day}T00:00:00Z`),
    onceTaken: (handle, record) =>
      `@${handle} has already saved the daily ${game.name} game for ${shortDay(record[daily.dayField])}. One daily game a day is saved to each account${freeOpen ? '; free play games can be saved any time' : ''}.`,
  };
}
