// Reading a private world (or, since part E1, a private tile) someone else built (private worlds stage 2, part C; claude/blocks-private-worlds-notes.md,
// stage 0 (b)). Loaded only when a friend's private world opens or a "Shared with me" picture is drawn (a dynamic import,
// its own chunk): @atproto/lex-space and what it needs are about 100 KB gzipped, never part of Raku's start.
//
// How it works: the friend's own server gives a one-use delegation token (com.atproto.space.getDelegationToken, through
// Raku's sign-in: the "Raku" set's authority=* read entry); lex-space makes a throwaway P-256 key in this browser and
// trades the token at the builder's server (com.atproto.space.authorizeSpaceSync) for a space credential (an hour, kept
// in memory only, never stored); the world's record and files are then read from the builder's repo with signed
// requests. The record comes back with a MAC checked against the builder's #atproto_kem key; the files are checked
// against their CIDs. Raku never sets allowedApps on a world (it couldn't prove who it is).
//
// Someone the builder didn't add gets SpaceNotFound when trading the token: "This world is private" (PW9). Someone
// removed may keep reading with a credential already issued until it runs out: "within the hour".
import { SpaceReader, SpaceRef } from '@atproto/lex-space';
import { l } from '@atproto/lex-schema';
import { lexToJson } from '@atproto/lex-json';
import { PRIVATE_WORLDS, PRIVATE_TILES, WORLDS, GATEWAY_SIGNPOSTS, COLLECTION, LIMITS } from './config.js';

// The private-world space type as lex-space wants it (stage 1's lexicon: three collections). The records are read
// loosely here: Raku checks a world record itself (worlds.js readWorldRecord), as it does a public one.
const loose = (nsid) => l.record('any', nsid, l.object({}));
const PRIVATE_WORLD_SPACE = l.space('tid', PRIVATE_WORLDS.space, [loose(WORLDS.collection), loose(GATEWAY_SIGNPOSTS), loose(COLLECTION)]);
// A private tile's own space (part E1, E-11: one tile, ing.dasl.masl). Raku checks the tile's record itself (tiles.js).
const PRIVATE_TILE_SPACE = l.space('tid', PRIVATE_TILES.space, [loose(COLLECTION)]);
const SPACE_TYPES = { [PRIVATE_WORLDS.space]: PRIVATE_WORLD_SPACE, [PRIVATE_TILES.space]: PRIVATE_TILE_SPACE };

// One reader per (reading account, space): its credential is cached inside it for its hour. In memory only.
const readers = new Map();

// fetch with a time limit and a size limit on what it hands back. Since part E1 the limit is a tile's (LIMITS.maxBytes: a
// space may hold a tile, whose files can be larger than a world's); each getBlob still checks its own maxBytes after.
function limitedFetch(fetchImpl, { timeoutMs = 30000, maxBytes = LIMITS.maxBytes } = {}) {
  return async (input, init = {}) => {
    const signal = init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
    const res = await fetchImpl(input, { ...init, signal });
    const len = Number(res.headers.get('content-length'));
    if (len && len > maxBytes + 4096) {
      try { await res.body?.cancel(); } catch { /* fine */ }
      throw Object.assign(new Error('The file is bigger than Raku takes.'), { status: 413, error: 'TooBig' });
    }
    return res;
  };
}

// lex-space's errors as Raku's own (auth.call's shape: .error, .status), so private-worlds.js reads both alike.
function plain(err) {
  if (err && err.error === 'TooBig') return err;
  const out = new Error(err?.message || String(err));
  out.error = err?.error || (err?.name === 'SpaceRepoVerificationError' ? 'Unverified' : err?.name === 'TimeoutError' ? 'Timeout' : undefined);
  out.status = err?.status ?? err?.response?.status;
  out.cause = err;
  return out;
}

/**
 * The calls for reading one space someone else is the authority of, as the account `did` (a member of it).
 * getToken(space): the delegation token from that account's own server (spaces.js getDelegationToken).
 * → { authorize(), getRecord({ collection, rkey }), getBlob({ cid, maxBytes }), forget() }; every read is of the
 * authority's own repo (a private world's builder writes it; PW1: friends read only).
 */
export function friendSpace({ did, space, getToken, fetchImpl = globalThis.fetch, didResolver = undefined }) {
  const ref = SpaceRef.parse(space);
  const schema = SPACE_TYPES[String(ref.spaceType)];
  if (!schema) throw Object.assign(new Error('Raku doesn’t read spaces of this kind.'), { error: 'SpaceNotFound' });
  const key = `${did} ${space}`;
  let reader = readers.get(key);
  if (!reader) {
    reader = new SpaceReader(schema, ref, {
      fetch: limitedFetch(fetchImpl),
      ...(didResolver ? { didResolver } : {}),        // (the checks' own PLC; Raku uses lex-space's, plc.directory)
      delegationTokenProvider: async (sp) => getToken(sp.toString()),
    });
    readers.set(key, reader);
  }
  const repo = ref.spaceDid;
  return {
    /** Gets (or reuses) the space credential: SpaceNotFound when this account isn't a member. */
    async authorize() { try { await reader.authorize(); } catch (err) { throw plain(err); } },
    /** → { uri, cid, value } */
    async getRecord({ collection, rkey }) {
      let body;
      try { body = (await reader.getRecord(collection, rkey, { repo })).body; } catch (err) { throw plain(err); }
      // (lex-client hands links back as CID objects; Raku's checks read the JSON form, { $link }, as from auth.call)
      return { uri: String(body.uri), cid: String(body.cid), value: lexToJson(body.value) };
    },
    /** → Uint8Array, checked against its CID by lex-space (and again by the caller). */
    async getBlob({ cid, maxBytes = WORLDS.maxBytes }) {
      let body;
      try { body = (await reader.getBlob({ repo, cid })).body; } catch (err) { throw plain(err); }
      const bytes = body instanceof Uint8Array ? body : new Uint8Array(body);
      if (bytes.length > maxBytes) throw Object.assign(new Error('The file is bigger than Raku takes.'), { status: 413, error: 'TooBig' });
      return bytes;
    },
    /** Drops this reader and its credential (after "This world is private", so a later try asks again). */
    forget() { readers.delete(key); },
  };
}
