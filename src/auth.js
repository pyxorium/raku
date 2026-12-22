// Signing in and saving (stage 4, claude/raku-stage4-plan.md).
//
// Browsing never needs a sign-in; signing in is for saving match results, the lounge, rooms and (since Nov 2026)
// posting tiles. Adapted from the site's src/sevenup/auth.js and src/daisy/auth.js (COPY, Oct 20 2026), with Raku's
// own choices:
//   - several accounts signed in on this browser, one of them current (Q38): createAccounts() below;
//   - one permission for everything (claude/raku-write-posts-plan.md, WP3 to WP5, Nov 2026; before, the permissions
//     grew game by game, Q36): every sign-in asks for config.js RAKU_SCOPE, the "Raku" set. Raku still remembers
//     what each account's sign-in covers (its token's scope) so it knows, before a click, whether a window is needed
//     (browsers only allow a new window straight from a click, before anything that waits): a refused or partial
//     grant asks again for the same one set;
//   - the sign-in opens in a small window (popup), so running tiles and the match stay as they are; when
//     the window is blocked, "Sign in in this tab instead" goes to the account server in this tab and
//     comes back (Q41; app.js keeps what's needed in sessionStorage);
//   - "Always" choices per account and game, in this browser (Q37).
// Uses @atproto/oauth-client-browser 0.5.8 (as the site and the Foundry). createAuth takes the library's
// exports (loaded when needed), so the browser checks can hand in a stand-in (test/browser/oauth-standin.js).
import { SIGNIN, declaredScope, RAKU_SCOPE, WORLD_SCOPE, copyScope, coversTable, coversCheckpoint, coversLounge, coversRooms, coversPosts, coversHearts, coversComments, coversVotes, coversRaku, coversGame, coversWorlds, coversSignposts, coversPrivateWorlds, coversSharing, coversFriendWorlds, coversSharedList, coversFriendSpace, coversTilePlacing, coversPrivateTiles, coversTileSharing, coversTileCopy, TILE_COPY_SCOPE, TABLES, GAME_SAVES, ROOMS } from './config.js';
import { coversUploads, coversAnyUploads } from './worlds.js';

export class SignInNeeded extends Error {}
export class SignInStopped extends Error {}

export const isLocal = (loc) => ['127.0.0.1', 'localhost', '[::1]'].includes(loc.hostname);

// On this computer: a loopback sign-in (no description file needed; the account server builds one from
// this address). Raku must be opened at 127.0.0.1, not localhost (the library moves it). Its scope is everything Raku
// may ask for (since worlds, W10: the "Raku" set and the two upload permissions), as client-metadata.json's.
export function clientIdFor(loc = globalThis.location) {
  if (!isLocal(loc)) return SIGNIN.clientId;
  const port = loc.port ? `:${loc.port}` : '';
  return `http://localhost?redirect_uri=${encodeURIComponent(`http://127.0.0.1${port}/`)}&scope=${encodeURIComponent(declaredScope())}`;
}

/** Is this page load the end of a sign-in (the account server sent the browser back here)? */
export function isSignInReturn(loc = globalThis.location) {
  const q = `${loc.search || ''}&${String(loc.hash || '').replace(/^#/, '')}`;
  return /(^|[?&])state=/.test(q) && /(^|[?&])(code|error)=/.test(q);
}

/** What someone typed to sign in: a handle (with or without @) or a DID. → text, or null */
export function cleanHandle(text) {
  const t = String(text || '').trim().replace(/^@/, '').toLowerCase();
  if (/^did:[a-z]+:[a-z0-9._:%-]+$/i.test(t)) return t;
  if (/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(t) && t.length <= 253) return t;
  return null;
}

const guarded = (f, fallback = null) => { try { return f(); } catch { return fallback; } };

/**
 * What this browser remembers about the accounts signed in here (no secrets: the library keeps the
 * sign-ins themselves in IndexedDB). DIDs count; handles are for showing.
 *   localStorage raku-accounts  [{ did, handle }]   (newest first, at most 10)
 *   localStorage raku-account   the current account's DID
 *   localStorage raku-always    { "<did> <table or game id>": true }  ("Always" for that game, Q37; game saves, CJ2-10)
 */
export function createAccounts(storage) {
  const read = (key, fallback) => guarded(() => JSON.parse(storage.getItem(key)) ?? fallback, fallback);
  const write = (key, value) => guarded(() => { storage.setItem(key, JSON.stringify(value)); return true; }, false);
  const ok = (a) => a && typeof a.did === 'string' && /^did:[a-z]+:/.test(a.did) && typeof a.handle === 'string';
  const list = () => (Array.isArray(read(SIGNIN.accountsKey, [])) ? read(SIGNIN.accountsKey, []) : []).filter(ok).slice(0, 10);
  const always = () => { const v = read(SIGNIN.alwaysKey, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
  return {
    list,
    get(did) { return list().find((a) => a.did === did) || null; },
    add(did, handle) {
      const was = list().find((a) => a.did === did);
      write(SIGNIN.accountsKey, [{ did, handle: handle || was?.handle || did }, ...list().filter((a) => a.did !== did)].slice(0, 10));
    },
    remove(did) {
      const wasCurrent = read(SIGNIN.currentKey, null) === did;
      write(SIGNIN.accountsKey, list().filter((a) => a.did !== did));
      const a = always();
      for (const k of Object.keys(a)) if (k.startsWith(`${did} `)) delete a[k];
      write(SIGNIN.alwaysKey, a);
      if (wasCurrent || this.current() === null) write(SIGNIN.currentKey, list()[0]?.did ?? null);
    },
    /** The current account's DID (one of the list), or null. */
    current() {
      const did = read(SIGNIN.currentKey, null);
      const l = list();
      return l.some((a) => a.did === did) ? did : null;
    },
    setCurrent(did) { write(SIGNIN.currentKey, did); },
    hasAlways(did, tableId) { return always()[`${did} ${tableId}`] === true; },
    setAlways(did, tableId, on) {
      const a = always();
      if (on) a[`${did} ${tableId}`] = true; else delete a[`${did} ${tableId}`];
      return write(SIGNIN.alwaysKey, a);
    },
    /** [{ did, tableId }] for the accounts still signed in here, tables and games (GAME_SAVES) still on Raku's list. */
    alwaysList() {
      const dids = new Set(list().map((a) => a.did));
      return Object.keys(always()).map((k) => { const [did, tableId] = k.split(' '); return { did, tableId }; })
        .filter((e) => dids.has(e.did) && (TABLES[e.tableId] || GAME_SAVES[e.tableId]));
    },
  };
}

/**
 * The sign-in itself. getLib() → { BrowserOAuthClient, LoginContinuedInParentWindowError } (the
 * library's exports, or the browser checks' stand-in). handleFor(did) → a checked handle or null.
 */
export function createAuth(getLib, { storage, loc = globalThis.location, win = globalThis, handleFor = async () => null } = {}) {
  const accounts = createAccounts(storage);
  let client = null;
  let problem = null;
  const sessions = new Map();          // did → the library's session
  const scopes = new Map();            // did → what its sign-in covers (the token's scope)
  const restoring = new Map();
  const listeners = new Set();
  let readyNow;
  const readyP = new Promise((r) => { readyNow = r; });
  const emit = (what = {}) => listeners.forEach((fn) => { try { fn(what); } catch (err) { console.error('[raku] sign-in listener', err); } });

  async function tokenScope(session) {
    try { const info = await session.getTokenInfo(false); return typeof info?.scope === 'string' ? info.scope : ''; } catch { return ''; }
  }
  async function adopt(session, { makeCurrent = true } = {}) {
    sessions.set(session.did, session);
    scopes.set(session.did, await tokenScope(session));
    const handle = (await handleFor(session.did).catch(() => null)) || accounts.get(session.did)?.handle || session.did;
    accounts.add(session.did, handle);
    if (makeCurrent) accounts.setCurrent(session.did);
    emit({ type: 'signed-in', did: session.did });
    return session.did;
  }
  // An account that may already upload worlds' files (W10) keeps that when it signs in again for anything else (hearts,
  // a game, a post): asking only "Raku" would replace its sign-in with one that can't (as the Foundry's Post step keeps
  // the importer's permission).
  // Since the Wheel (Dec 15 2026): an account that may copy tiles here keeps that too, whatever it signs in again for.
  function keepUploads(input, scope) {
    const did = accounts.list().find((a) => a.did === input || a.handle === input)?.did;
    if (!did) return scope;
    const had = scopes.get(did);
    if ((scope === RAKU_SCOPE || scope === WORLD_SCOPE) && coversTileCopy(had) && coversAnyUploads(had)) return copyScope();
    return scope === RAKU_SCOPE && coversUploads(had) ? WORLD_SCOPE : scope;
  }
  function forget(did, why = 'signed-out') {
    sessions.delete(did);
    scopes.delete(did);
    accounts.remove(did);
    emit({ type: why, did });
  }

  /** An account signed in on this browser earlier: no window needed. False when it's no longer valid. */
  async function restore(did) {
    if (sessions.has(did)) return true;
    if (!client) return false;
    if (restoring.has(did)) return restoring.get(did);
    const p = (async () => {
      try {
        const session = await client.restore(did);
        sessions.set(did, session);
        scopes.set(did, await tokenScope(session));
        emit({ type: 'restored', did });
        return true;
      } catch {
        forget(did, 'ran-out');
        return false;
      }
    })().finally(() => restoring.delete(did));
    restoring.set(did, p);
    return p;
  }

  return {
    accounts,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    // Once per page load. In the small sign-in window this finishes the sign-in and returns
    // { finishedInWindow: true } (the main tab has the result). After "Sign in in this tab instead" it
    // returns { returned: { did, state } }.
    async start() {
      let lib = {};
      try {
        lib = await getLib();
        client = await lib.BrowserOAuthClient.load({ clientId: clientIdFor(loc), handleResolver: SIGNIN.handleResolver });
        const r = await client.init();
        client.addEventListener?.('deleted', (e) => { const did = e?.detail?.sub; if (did) forget(did, 'ran-out'); });
        let returned = null;
        if (r && r.session && typeof r.state === 'string') returned = { did: await adopt(r.session), state: r.state };
        else if (r && r.session && accounts.get(r.session.did)) { sessions.set(r.session.did, r.session); scopes.set(r.session.did, await tokenScope(r.session)); }
        // The current account's sign-in, ready for its first save (the others when they're chosen).
        const cur = accounts.current();
        if (cur && !sessions.has(cur)) restore(cur);
        emit({ type: 'ready' });
        readyNow();
        return returned ? { returned } : {};
      } catch (err) {
        if ((lib.LoginContinuedInParentWindowError && err instanceof lib.LoginContinuedInParentWindowError) || err?.code === 'LOGIN_CONTINUED_IN_PARENT_WINDOW') {
          readyNow();
          return { finishedInWindow: true };
        }
        if (/Redirecting to loopback/.test(String(err?.message))) return { moving: true };
        console.error('[raku] sign-in could not start', err);
        problem = err;
        readyNow();
        emit({ type: 'problem' });
        return { error: err };
      }
    },
    get ready() { return !!client; },
    /** Resolves once start() has finished (well or not). */
    whenReady: () => readyP,
    get problem() { return problem; },

    /** [{ did, handle, current }] */
    list() {
      const cur = accounts.current();
      return accounts.list().map((a) => ({ ...a, current: a.did === cur }));
    },
    current() { const did = accounts.current(); return did ? accounts.get(did) : null; },
    /** An account signed in here, by what someone typed (handle or DID). → its DID, or null */
    didForHandle(who) { return accounts.list().find((a) => a.did === who || a.handle === who)?.did || null; },
    switchTo(did) { if (!accounts.get(did)) return; accounts.setCurrent(did); emit({ type: 'switched', did }); restore(did); },

    /** Does this account's sign-in cover saving at the table? (Known without waiting.) */
    covers(did, tableId) { return coversTable(scopes.get(did), TABLES[tableId]); },
    /** …and noting a saved, unfinished match there (Daisy, DS13)? */
    coversCheckpoint(did, tableId) { return coversCheckpoint(scopes.get(did), TABLES[tableId]); },
    known(did) { return scopes.has(did); },
    /** The permissions to ask for when an account signs in, whatever for: always the one set, "Raku" (WP3). (The
     *  arguments are kept so the tables, the lounge and rooms read as before.) */
    scopeFor(did, tableId) { return RAKU_SCOPE; },
    /** Does this account's sign-in cover rooms (a pass for the rooms relay)? (Known without waiting.) */
    coversRooms(did) { return coversRooms(scopes.get(did)); },
    /** The permissions for joining a room signed in: the one set. */
    roomsScopeFor(did) { return RAKU_SCOPE; },
    /** Does this account's sign-in cover a table's lounge (step 5b)? (Known without waiting.) */
    coversLounge(did, tableId) { return coversLounge(scopes.get(did), TABLES[tableId]); },
    /** The permissions for turning mingling on: the one set. */
    loungeScopeFor(did, tableId) { return RAKU_SCOPE; },
    /** Does this account's sign-in cover writing tile posts (claude/raku-write-posts-plan.md)? (Known without waiting.) */
    coversPosts(did) { return coversPosts(scopes.get(did)); },
    coversHearts(did) { return coversHearts(scopes.get(did)); },
    coversComments(did) { return coversComments(scopes.get(did)); },
    coversVotes(did) { return coversVotes(scopes.get(did)); },
    /** Does this account's sign-in cover saving this game's records (GAME_SAVES, CJ2-10)? (Known without waiting.) */
    coversGame(did, gameId) { return coversGame(scopes.get(did), GAME_SAVES[gameId]); },
    /** Block worlds (W8 to W10): may this account's sign-in write world records, and upload a world's file and poster?
     *  (The upload permission is asked only when someone first saves a world: WORLD_SCOPE.) */
    coversWorlds(did) { return coversWorlds(scopes.get(did)); },
    coversSignposts(did) { return coversSignposts(scopes.get(did)); },
    /** Private worlds (PW7): may this account's sign-in make a world's space and write into it, and keep its own list? */
    coversPrivateWorlds(did) { return coversPrivateWorlds(scopes.get(did), did); },
    /** Part C: may this sign-in share its private worlds, open friends' ones, and keep "Shared with me"? */
    coversSharing(did) { return coversSharing(scopes.get(did), did); },
    coversFriendWorlds(did) { return coversFriendWorlds(scopes.get(did)); },
    coversSharedList(did) { return coversSharedList(scopes.get(did), did); },
    coversUploads(did) { return coversUploads(scopes.get(did)); },
    /** Part E1: uploads of any type (E-10); reading a friend's space of this type (a world's or a tile's); placing a tile
     *  in your own private world (PW13); and, for E2, making private tiles. */
    coversAnyUploads(did) { return coversAnyUploads(scopes.get(did)); },
    coversFriendSpace(did, spaceType) { return coversFriendSpace(scopes.get(did), spaceType); },
    coversTilePlacing(did) { return coversTilePlacing(scopes.get(did), did); },
    coversPrivateTiles(did) { return coversPrivateTiles(scopes.get(did), did); },
    coversTileSharing(did) { return coversTileSharing(scopes.get(did), did); },
    /** Does this account's sign-in cover everything Raku does (the whole "Raku" set)? */
    coversAll(did) { return coversRaku(scopes.get(did)); },
    // Copying a tile here (claude/raku-copy-tile-plan.md): writing the tile record and uploading its files, both.
    coversTileCopy(did) { const sc = scopes.get(did); return coversTileCopy(sc) && coversAnyUploads(sc); },

    // Call straight from a click, before anything that waits: browsers only allow a new window then.
    // Returns the window, or null when it was blocked.
    openWindow() {
      try { return win.open('about:blank', SIGNIN.windowName, SIGNIN.windowFeatures) || null; } catch { return null; }
    },

    // The sign-in in the small window (opened by openWindow first). → the account's DID.
    // Raku doesn't watch whether the window is still open: Bluesky's sign-in pages cut the link between
    // the window and Raku (their cross-origin opener policy), after which the browser reports the window
    // as closed while it's still in use (found in the owner's test, Oct 20). The result comes back through
    // the library's own channel; Cancel (signal) or the library's 5 minutes end the wait.
    async signIn(input, scope, { signal } = {}) {
      if (!client) throw new Error(problem ? "Signing in isn't working here right now." : 'Raku is still getting ready. Try again in a moment.');
      try {
        const session = await client.signInPopup(input, { popupName: SIGNIN.windowName, popupFeatures: SIGNIN.windowFeatures, signal, scope: keepUploads(input, scope) });
        return await adopt(session);
      } catch (err) {
        if (signal?.aborted) throw new SignInStopped('Sign-in cancelled.');
        if (/^Timeout$/.test(String(err?.message))) throw new SignInStopped("Sign-in didn't finish in time. Try again.");
        throw err;
      }
    },

    // "Sign in in this tab instead": the account server in this tab, then back to Raku (start() picks it up).
    async signInHere(input, scope, state) {
      if (!client) throw new Error('Raku is still getting ready. Try again in a moment.');
      const s = keepUploads(input, scope);
      if (typeof client.signInRedirect === 'function') return client.signInRedirect(input, { scope: s, state });
      return client.signIn(input, { scope: s, state });
    },

    restore,
    async signOut(did) {
      const had = client;
      forget(did);
      try { await had?.revoke(did); } catch { /* already gone */ }
    },

    // One call to the account's own server with its sign-in (step 5b: the lounge record, the relay pass).
    // SignInNeeded when the sign-in has run out; an error with .status otherwise.
    async call(did, nsidAndQuery, { method = 'POST', body } = {}) {
      if (!sessions.has(did) && !(await restore(did))) throw new SignInNeeded('signed out');
      let res;
      try {
        res = await sessions.get(did).fetchHandler(`/xrpc/${nsidAndQuery}`, {
          method,
          ...(body !== undefined ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
        });
      } catch (err) {
        if (/token|session|refresh|revoked|auth/i.test(String(err && (err.name + ' ' + err.message)))) { forget(did, 'ran-out'); throw new SignInNeeded(String(err.message)); }
        throw err;
      }
      const out = await res.json().catch(() => ({}));
      if (res.status === 401) { forget(did, 'ran-out'); throw new SignInNeeded(out.message || 'unauthorized'); }
      if (!res.ok) throw Object.assign(new Error(out.message || out.error || `The server answered ${res.status}`), { status: res.status, error: out.error });
      return out;
    },

    // One file from the account's own server with its sign-in (private worlds, stage 2 part B: com.atproto.space.getBlob
    // for a world's file and picture in your own space). → Uint8Array; refused past maxBytes. Errors as call().
    async callBytes(did, nsidAndQuery, { maxBytes = 5e6 } = {}) {
      if (!sessions.has(did) && !(await restore(did))) throw new SignInNeeded('signed out');
      let res;
      try {
        res = await sessions.get(did).fetchHandler(`/xrpc/${nsidAndQuery}`, { method: 'GET' });
      } catch (err) {
        if (/token|session|refresh|revoked|auth/i.test(String(err && (err.name + ' ' + err.message)))) { forget(did, 'ran-out'); throw new SignInNeeded(String(err.message)); }
        throw err;
      }
      if (res.status === 401) { const out = await res.json().catch(() => ({})); forget(did, 'ran-out'); throw new SignInNeeded(out.message || 'unauthorized'); }
      if (!res.ok) { const out = await res.json().catch(() => ({})); throw Object.assign(new Error(out.message || out.error || `The server answered ${res.status}`), { status: res.status, error: out.error }); }
      const len = Number(res.headers.get('content-length'));
      if (len && len > maxBytes) throw Object.assign(new Error('The file is bigger than Raku takes.'), { status: 413, error: 'TooBig' });
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.length > maxBytes) throw Object.assign(new Error('The file is bigger than Raku takes.'), { status: 413, error: 'TooBig' });
      return buf;
    },

    // A pass for a game's relay lounge (step 5b): a short token from the account's own server
    // (com.atproto.server.getServiceAuth), addressed to the relay and to entering the lounge only. Good for a
    // minute; the relay takes each one once.
    async getPass(did, tableId) {
      const L = TABLES[tableId].lounge;
      const q = new URLSearchParams({ aud: L.audience, lxm: L.enter, exp: String(Math.floor(Date.now() / 1000) + 60) });
      const body = await this.call(did, `com.atproto.server.getServiceAuth?${q}`, { method: 'GET' });
      if (!body || typeof body.token !== 'string') throw new Error('no pass');
      return body.token;
    },

    // A pass for the rooms relay (rooms step 1): a short token from the account's own server, addressed to the
    // rooms relay and to joining only (as the lounge's). Good for a minute; each join or rejoin asks for a new one.
    async getRoomPass(did) {
      const q = new URLSearchParams({ aud: ROOMS.audience, lxm: ROOMS.join, exp: String(Math.floor(Date.now() / 1000) + 60) });
      const body = await this.call(did, `com.atproto.server.getServiceAuth?${q}`, { method: 'GET' });
      if (!body || typeof body.token !== 'string') throw new Error('no pass');
      return body.token;
    },

    // Writes one record (com.atproto.repo.putRecord): saving again with the same key replaces it. validate: false skips the
    // server's lexicon check (tile posts, as the Foundry writes them); left out, the server decides as before.
    // swapRecord: the CID the record must still have; if it changed meanwhile, nothing is written (code 'swap').
    async putRecord(did, { collection, rkey, record, validate, swapRecord }) {
      if (!sessions.has(did) && !(await restore(did))) throw new SignInNeeded('signed out');
      const session = sessions.get(did);
      let res;
      try {
        res = await session.fetchHandler('/xrpc/com.atproto.repo.putRecord', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ repo: did, collection, rkey, record, ...(validate === false ? { validate: false } : {}), ...(swapRecord ? { swapRecord } : {}) }),
        });
      } catch (err) {
        if (/token|session|refresh|revoked|auth/i.test(String(err && (err.name + ' ' + err.message)))) { forget(did, 'ran-out'); throw new SignInNeeded(String(err.message)); }
        throw err;
      }
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) { forget(did, 'ran-out'); throw new SignInNeeded(body.message || 'unauthorized'); }
      if (body.error === 'InvalidSwap') throw Object.assign(new Error('That record has changed since Raku read it.'), { code: 'swap' });
      if (res.status === 403 || body.error === 'ScopeMissingError' || /scope/i.test(String(body.error || ''))) {
        scopes.set(did, '');                    // the server says this sign-in doesn't cover it: ask again
        throw Object.assign(new Error('This sign-in no longer allows this. Sign in again to approve “Raku”.'), { code: 'scope' });
      }
      if (!res.ok) throw new Error(body.message || body.error || `The server answered ${res.status}`);
      return { uri: body.uri, cid: body.cid };
    },

    // Writes a new record with a key the server makes (com.atproto.repo.createRecord): copying a tile to this account
    // (claude/raku-copy-tile-plan.md). → { uri, cid }. A refusal for the permission comes back as code 'copy-scope' and the
    // account no longer counts as able to copy tiles (its other permissions are kept).
    async createRecord(did, { collection, record, validate }) {
      if (!sessions.has(did) && !(await restore(did))) throw new SignInNeeded('signed out');
      let res;
      try {
        res = await sessions.get(did).fetchHandler('/xrpc/com.atproto.repo.createRecord', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ repo: did, collection, record, ...(validate === false ? { validate: false } : {}) }),
        });
      } catch (err) {
        if (/token|session|refresh|revoked|auth/i.test(String(err && (err.name + ' ' + err.message)))) { forget(did, 'ran-out'); throw new SignInNeeded(String(err.message)); }
        throw err;
      }
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) { forget(did, 'ran-out'); throw new SignInNeeded(body.message || 'unauthorized'); }
      if (res.status === 403 || body.error === 'ScopeMissingError' || /scope/i.test(String(body.error || ''))) {
        const kept = String(scopes.get(did) || '').split(/\s+/).filter((t) => t && t !== TILE_COPY_SCOPE && !t.startsWith(`repo:${collection}`)).join(' ');
        scopes.set(did, kept);
        throw Object.assign(new Error('This sign-in doesn’t allow copying tiles yet. Sign in again to allow it.'), { code: 'copy-scope' });
      }
      if (!res.ok) throw new Error(body.message || body.error || `The server answered ${res.status}`);
      return { uri: body.uri, cid: body.cid };
    },

    // Uploads one file (com.atproto.repo.uploadBlob; Raku's first, for worlds: W8, W10). → the blob reference the server
    // gives back (it carries the type the server stored after looking at the bytes: a world's .cw is application/gzip),
    // to be written into a record as it is. type: the file's type, as the server will read it.
    async uploadBlob(did, bytes, type) {
      if (!sessions.has(did) && !(await restore(did))) throw new SignInNeeded('signed out');
      let res;
      try {
        res = await sessions.get(did).fetchHandler('/xrpc/com.atproto.repo.uploadBlob', { method: 'POST', headers: { 'content-type': type }, body: bytes });
      } catch (err) {
        if (/token|session|refresh|revoked|auth/i.test(String(err && (err.name + ' ' + err.message)))) { forget(did, 'ran-out'); throw new SignInNeeded(String(err.message)); }
        throw err;
      }
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) { forget(did, 'ran-out'); throw new SignInNeeded(body.message || 'unauthorized'); }
      if (res.status === 403 || body.error === 'ScopeMissingError' || /scope/i.test(String(body.error || ''))) {
        scopes.set(did, RAKU_SCOPE);            // the server says this sign-in can't upload: "Sign in again to allow saving worlds"
        throw Object.assign(new Error('This sign-in no longer allows saving worlds. Sign in again to allow it.'), { code: 'upload-scope' });
      }
      if (!res.ok) throw new Error(body.message || body.error || `The server answered ${res.status}`);
      if (!body.blob || typeof body.blob !== 'object') throw new Error('The server gave back no file reference.');
      return body.blob;
    },
  };
}
