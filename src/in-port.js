// "In port" (claude/ship-captain-crew-plan.md, round 3: SC41 to SC63): the scores and streaks of the people on a Bluesky
// list you pick, for a game Raku counts a streak for. Raku draws it itself (in-port-panel.js, inside game-promises.js's
// box), outside the game: the game gets no names, no scores, and no sign that a list exists (SC43).
//
// Three parts, no DOM (tested in Node, test/in-port.test.mjs):
//   - where the names come from (createBlueskyLists): { listsOf, find, people }. Kept apart from the rest, so another
//     source (a private space's members, SC46) can take its place;
//   - what each person's games come to (readPerson): their own saved games of this game, from their own server, every one
//     replayed with the game's approved engine (checkPastGames, SC49), then their days and streak;
//   - one day's view (dayView): who is in, in an order shuffled by the date (SC48), who is still at sea (SC51), and what
//     Raku couldn't show, said plainly: never a false score, never a false "still at sea".
// createInPort ties them together for one open game: it reads when there's a list and someone signed in, again after a
// save, when the answers are old, and when the account, the list or the day changes.

import { fetchJson } from './net.js';
import { BLUESKY_API, IN_PORT } from './config.js';
import { savedGames } from './game-saves.js';
import { checkPastGames, askStreak } from './engine-runner.js';
import { dayIn, dayBefore, dayNumber, parseDay } from './games/declared-game.js';
import { DID_PLC, DID_WEB } from './address.js';
import { sha256Hex, utf8 } from './tables/daisy-shared/sha256.js';

const LIST = 'app.bsky.graph.list';
const RKEY = /^[A-Za-z0-9._~:-]{1,512}$/;
const isDid = (s) => typeof s === 'string' && (DID_PLC.test(s) || DID_WEB.test(s));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const cut = (s, n) => [...String(s ?? '')].slice(0, n).join('');

/** Something about a list to tell the person: 'link', 'gone', 'kind' (a moderation list), or 'network'. */
export class ListError extends Error { constructor(code) { super(code); this.code = code; } }

/** A pasted link to a list (any app's /profile/<who>/lists/<key>, or its at:// address) → { actor, rkey }, or null. */
export function parseListLink(text) {
  const s = String(text ?? '').trim();
  const at = /^at:\/\/([^/\s]+)\/app\.bsky\.graph\.list\/([^/?#\s]+)\/?$/.exec(s);
  let m = at;
  if (!m) {
    let u;
    try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
    m = /^\/profile\/([^/]+)\/lists\/([^/]+)\/?$/.exec(u.pathname);
  }
  if (!m) return null;
  let actor;
  try { actor = decodeURIComponent(m[1]).replace(/^@/, ''); } catch { return null; }
  if (!RKEY.test(m[2]) || !(isDid(actor) || /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(actor))) return null;
  return { actor: isDid(actor) ? actor : actor.toLowerCase(), rkey: m[2] };
}

/** Bluesky's lists, read from its public API with no sign-in. didFor(actor) → Promise<DID> (the resolver's). */
export function createBlueskyLists({ didFor, fetchImpl = globalThis.fetch, limits = IN_PORT } = {}) {
  async function get(path, params) {
    let r;
    try { r = await fetchJson(`${BLUESKY_API}/xrpc/${path}?${new URLSearchParams(params)}`, { timeoutMs: limits.ms, maxBytes: limits.bytes, fetchImpl }); } catch { throw new ListError('network'); }
    if (r.status === 400 || r.status === 404) throw new ListError('gone');
    if (!r.ok || !isObj(r.json)) throw new ListError('network');
    return r.json;
  }
  const count = (l) => (Number.isInteger(l.listItemCount) && l.listItemCount >= 0 ? l.listItemCount : null);
  const nameOf = (l) => cut(l.name, limits.nameChars).trim() || 'A list with no name';
  const ordinary = (l) => isObj(l) && l.purpose === 'app.bsky.graph.defs#curatelist' && typeof l.uri === 'string';
  return {
    /** This account's own ordinary lists (never moderation lists). → [{ ref, name, count }] */
    async listsOf(did) {
      const out = [];
      let cursor = null;
      for (let page = 0; page < limits.listPages; page++) {
        const j = await get('app.bsky.graph.getLists', { actor: did, limit: '100', ...(cursor ? { cursor } : {}) });
        for (const l of Array.isArray(j.lists) ? j.lists : []) if (ordinary(l)) out.push({ ref: l.uri, name: nameOf(l), count: count(l) });
        cursor = typeof j.cursor === 'string' && j.cursor ? j.cursor : null;
        if (!cursor) break;
      }
      return out;
    },
    /** A pasted link → { ref, name }. Throws a ListError. */
    async find(text) {
      const p = parseListLink(text);
      if (!p) throw new ListError('link');
      let did;
      try { did = await didFor(p.actor); } catch { throw new ListError('gone'); }
      const ref = `at://${did}/${LIST}/${p.rkey}`;
      return { ref, name: (await this.people(ref)).name };
    },
    /** The people on a list, the first limits.people of them (SC56). → { name, total, people: [{ did, handle }] } */
    async people(ref) {
      const j = await get('app.bsky.graph.getList', { list: ref, limit: String(limits.people) });
      if (!isObj(j.list)) throw new ListError('gone');
      if (!ordinary(j.list)) throw new ListError('kind');
      const seen = new Map();
      for (const it of Array.isArray(j.items) ? j.items : []) {
        const s = it && it.subject;
        if (isObj(s) && isDid(s.did) && !seen.has(s.did) && seen.size < limits.people) seen.set(s.did, { did: s.did, handle: typeof s.handle === 'string' && s.handle !== 'handle.invalid' ? cut(s.handle, 253) : '' });
      }
      return { name: nameOf(j.list), total: count(j.list) ?? seen.size, people: [...seen.values()] };
    },
  };
}

/** The list each account picked, in this browser (SC50): { ref, name } or null. Best effort, as Raku's other choices. */
export function createListChoice(storage, key = IN_PORT.key) {
  const fns = new Set();
  let here = null;                                    // (without storage: for this visit)
  const all = () => { if (here) return here; try { const v = JSON.parse(storage?.getItem(key) ?? '{}'); return isObj(v) ? v : {}; } catch { return {}; } };
  return {
    get(did) { const v = did && Object.hasOwn(all(), did) ? all()[did] : null; return isObj(v) && typeof v.ref === 'string' && v.ref.startsWith('at://') ? { ref: v.ref, name: String(v.name ?? '') } : null; },
    set(did, { ref, name }) {
      const next = { ...all(), [did]: { ref, name } };
      try { storage.setItem(key, JSON.stringify(next)); here = null; } catch { here = next; }
      for (const fn of [...fns]) fn();
    },
    onChange(fn) { fns.add(fn); return () => fns.delete(fn); },
  };
}

/**
 * One person's saved games → what they come to, or null when it couldn't be told (their server didn't answer, or the
 * engine couldn't be run): then nothing is said of them but that. extra: a game just written, which their server may not
 * list yet ({ uri, value }).
 *   { has: Set of days with a saved game, checked or not; scores: Map day → score (the first saved, SC59);
 *     days: the days that check out; failed: Map day (or '' for none) → how many didn't; streaks: { [day]: current } }
 */
export async function readPerson({ did, pds, game, set, today, source, files, makeWorker, extra = null, fetchImpl = globalThis.fetch, limits = IN_PORT }) {
  const dayField = set.declaration.houseRules.daily.dayField;
  const got = await savedGames({ pds, did, game, fetchImpl, limits });
  if (!got) return null;
  if (extra && !got.some((g) => g.uri === extra.uri)) got.push(extra);
  // (a day after today: a clock set ahead somewhere; not a game for any day shown yet)
  const games = got.filter(({ value }) => !(parseDay(value[dayField]) && value[dayField] > today));
  const out = { has: new Set(), scores: new Map(), days: [], failed: new Map(), streaks: {} };
  if (!games.length) return out;
  const good = await checkPastGames({ game, set, records: games.map((g) => g.value), today, source, files, makeWorker });
  if (!good) return null;
  const byDay = new Map();
  games.forEach(({ uri, value }, i) => {
    const day = parseDay(value[dayField]) ? value[dayField] : '';
    if (day) out.has.add(day);
    if (!good[i]) { out.failed.set(day, (out.failed.get(day) || 0) + 1); return; }
    const at = Date.parse(value.createdAt), was = byDay.get(day);
    if (!was || at < was.at || (at === was.at && uri < was.uri)) byDay.set(day, { at, uri, score: value.score });
  });
  for (const [day, g] of byDay) out.scores.set(day, g.score);
  out.days = [...byDay.keys()].sort();
  for (const day of [today, dayBefore(today)]) {
    const days = out.days.filter((d) => d <= day);
    if (!days.length) { out.streaks[day] = 0; continue; }
    const s = await askStreak({ makeWorker, set, days: days.slice(-limits.days).map(dayNumber), today: parseDay(day) });
    if (!s.ok) return null;
    out.streaks[day] = s.current;
  }
  return out;
}

/** The order for a day: shuffled by the date, the same for everyone with the list, whoever else is on it (SC48). */
export const shuffleKey = (day, did) => sha256Hex(utf8(`in port ${day} ${did}`));

/**
 * One day, for showing. people: [{ did, handle, you, games: readPerson's, or null when unread }]. →
 *   { rows: [{ did, handle, you, score, streak }] in the day's order; others: how many of them aren't you;
 *     atSea: people who have played before and haven't that day; failed: that day's games that didn't check out;
 *     failedPast: earlier ones (they don't count in a streak); unread: people Raku couldn't read }
 */
export function dayView(people, day) {
  const v = { rows: [], others: 0, atSea: 0, failed: 0, failedPast: 0, unread: 0 };
  for (const p of people) {
    if (!p.games) { v.unread += 1; continue; }
    const g = p.games;
    for (const [d, n] of g.failed) if (d === day) v.failed += n; else if (d < day) v.failedPast += n;
    if (g.scores.has(day)) {
      v.rows.push({ did: p.did, handle: p.handle, you: !!p.you, score: g.scores.get(day), streak: g.streaks[day] });
      if (!p.you) v.others += 1;
    } else if (!g.has.has(day) && !p.you && g.days.some((d) => d < day)) v.atSea += 1;
  }
  const key = new Map(v.rows.map((r) => [r.did, shuffleKey(day, r.did)]));
  v.rows.sort((a, b) => (key.get(a.did) < key.get(b.did) ? -1 : 1));
  return v;
}

/** Runs jobs, at most `most` at a time. → their results, in order */
async function inTurn(items, most, job) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(most, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await job(items[i]); } }));
  return out;
}

/**
 * "In port" for one open game. set: fetchDeclaredSet's (the approved files, checked); source: where they came from.
 *   names: { listsOf, find, people }; choice: createListChoice's; moderation: { profiles(dids), onHideList(did) };
 *   pdsFor(did) → Promise<url>; auth: { current(), onChange(fn) }; cache: a Map shared by every open game.
 * state(): { me, list, status: 'signed-out' | 'no-list' | 'loading' | 'ready' | 'error', problem, name, total, most (how many Raku reads),
 *   today, yesterday, saved (whether today's own game is saved: today's scores wait for it, SC44; null when Raku couldn't
 *   read them), view(day) }
 */
export function createInPort({ game, set, source, names, choice, moderation, auth, pdsFor, files, makeWorker, cache = new Map(), fetchImpl = globalThis.fetch, now = () => new Date(), limits = IN_PORT }) {
  const fns = new Set();
  const say = () => { for (const fn of [...fns]) fn(); };
  const zone = set.declaration.houseRules.daily.timeZone, dayField = set.declaration.houseRules.daily.dayField;
  const today = () => dayIn(zone, now());
  const me = () => auth.current() ?? null;
  let on = false, s = null;                           // s: { key, day, status, … } what is shown now
  let begun = 0, shownFrom = 0, reading = null;       // readings are numbered: a later one's answer is never replaced by an earlier one's
  const mine = new Map();                             // did → its games written while Raku is open ({ uri, value })
  const keyOf = (did, ref) => `${game.id} ${did} ${ref}`;

  async function read(who, list, day) {
    const l = await names.people(list.ref);
    const others = l.people.filter((p) => p.did !== who.did);
    const seen = await moderation.profiles(others.map((p) => p.did));
    const hidden = await Promise.all(others.map(async (p) => !!seen.get(p.did)?.hidden || await moderation.onHideList(p.did, null)));
    const all = [{ did: who.did, handle: who.handle, you: true }, ...others.filter((p, i) => !hidden[i])];      // (SC60: hidden accounts are left out, unsaid)
    const people = await inTurn(all, limits.atOnce, async (p) => {
      let games = null;
      try {
        const pds = await pdsFor(p.did);
        if (pds) games = await readPerson({ did: p.did, pds, game, set, today: day, source, files, makeWorker, extra: p.you ? mine.get(p.did) ?? null : null, fetchImpl, limits });
      } catch { games = null; }
      return { ...p, games };
    });
    return { name: l.name, total: l.total, people };
  }
  /** Reads what's needed now. fresh: even when the last answers are recent. */
  function refresh({ fresh = false } = {}) {
    if (!on) return;
    const who = me(), list = who && choice.get(who.did), day = today();
    if (!who || !list) { s = { status: who ? 'no-list' : 'signed-out' }; say(); return; }
    const key = keyOf(who.did, list.ref), had = cache.get(key);
    const usable = had && had.day === day;
    if (usable) s = { key, day, status: 'ready', ...had };
    else if (!s || s.key !== key || s.day !== day) s = { key, day, status: 'loading' };
    say();
    if (!fresh && ((usable && now() - had.at < limits.keepMs) || reading === `${key} ${day}`)) return;
    const my = ++begun, still = () => on && s.key === key && s.day === day && my >= shownFrom;
    reading = `${key} ${day}`;
    read(who, list, day).finally(() => { if (my === begun) reading = null; }).then((r) => {
      if (my < shownFrom) return;
      cache.set(key, { ...r, day, at: +now() });
      if (!still()) return;
      shownFrom = my;
      s = { key, day, status: 'ready', ...cache.get(key) };
      if (r.name !== list.name) choice.set(who.did, { ref: list.ref, name: r.name });       // (renamed since)
      say();
    }, (err) => {
      if (!still() || s.status === 'ready') return;
      s = { key, day, status: 'error', problem: err instanceof ListError ? err.code : 'network' };
      say();
    });
  }
  const offs = [auth.onChange(() => refresh()), choice.onChange(() => refresh())];
  return {
    names, choice, me,
    /** Begins reading (nothing is asked of anyone's server before this). */
    start() { if (!on) { on = true; refresh(); } },
    refresh,
    /** This account's game was just written ({ uri, record }): it counts at once, and the rest is read again. */
    saved({ uri, record }) {
      const did = (/^at:\/\/([^/]+)\//.exec(uri || '') || [])[1];
      if (!did) return;
      mine.set(did, { uri, value: record });
      if (me()?.did === did) refresh({ fresh: true });
    },
    state() {
      const who = me(), list = who && choice.get(who.did), day = today();
      if (on && s && s.day && s.day !== day) queueMicrotask(() => refresh());      // (midnight in the game's time zone has passed)
      const st = s ?? { status: 'loading' }, own = st.people?.find((p) => p.you);
      const just = who && mine.get(who.did);
      const saved = just && just.value[dayField] === day ? true : own ? (own.games ? own.games.has.has(day) : null) : false;
      return { me: who, list, status: st.day && st.day !== day ? 'loading' : st.status, problem: st.problem ?? null, name: st.name || list?.name || '', total: st.total ?? 0, most: limits.people,
        today: day, yesterday: dayBefore(day), saved, view: (d) => dayView(st.people ?? [], d) };
    },
    /** How many people on the list are in today, you apart (the count beside "In port"): 0 until it's known. */
    count() { return s && s.status === 'ready' && s.day === today() ? dayView(s.people, s.day).others : 0; },
    onChange(fn) { fns.add(fn); return () => fns.delete(fn); },
    end() { on = false; fns.clear(); for (const off of offs) if (typeof off === 'function') off(); },
  };
}
