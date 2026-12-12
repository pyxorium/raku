// Spaces (atproto's permissioned data, public beta since Dec 1 2026): the addresses and the calls Raku makes for private
// worlds (claude/blocks-private-worlds-notes.md, stage 0 and stage 2). No DOM here (tested in Node).
//
// Your own space and your own records in it need only your sign-in (the "Raku" set's space permissions), so these are
// plain calls through auth.call. Reading someone else's records (a friend's world) needs a space credential, which
// @atproto/lex-space makes; that library is loaded only then (stage 2, part C), never at start.
//
// Addresses (stage 0 (d)): at:space/{authority}/{spaceType}/{skey} for a space, and
// at:space/{authority}/{spaceType}/{skey}/{author}/{collection}/{rkey} for a record in it. DIDs only, no handles.
// at:// stays the form for public records.

const DID = /^did:(plc:[a-z2-7]{24}|web:[a-zA-Z0-9.%-]+(?::[a-zA-Z0-9.%-]+)*)$/;
const NSID = /^[a-zA-Z]([a-zA-Z0-9-]{0,62})?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,62})?)+$/;
const RKEY = /^[A-Za-z0-9._:~-]{1,512}$/;
const okKey = (k) => RKEY.test(k) && k !== '.' && k !== '..';

/** A space's address. */
export function spaceRef({ authority, spaceType, skey }) {
  return `at:space/${authority}/${spaceType}/${skey}`;
}
/** A record's address in a space. */
export function spaceRecordUri({ authority, spaceType, skey, author, collection, rkey }) {
  return `${spaceRef({ authority, spaceType, skey })}/${author}/${collection}/${rkey}`;
}
/** An at:space/… address read: { authority, spaceType, skey, space } and, for a record, { author, collection, rkey }.
 *  null when it isn't one (or a part is malformed). */
export function readSpaceUri(text) {
  const t = String(text || '').trim();
  if (!t.startsWith('at:space/')) return null;
  const parts = t.slice('at:space/'.length).split('/');
  if (parts.length !== 3 && parts.length !== 6) return null;
  const [authority, spaceType, skey, author, collection, rkey] = parts;
  if (!DID.test(authority) || !NSID.test(spaceType) || !okKey(skey)) return null;
  const out = { authority, spaceType, skey, space: spaceRef({ authority, spaceType, skey }) };
  if (parts.length === 3) return out;
  if (!DID.test(author) || !NSID.test(collection) || !okKey(rkey)) return null;
  return { ...out, author, collection, rkey };
}

/** The space calls for one signed-in account (auth: Raku's createAuth; did: the account). Every write is to the
 *  account's own repo in the space; every space made here has the account as its authority. */
export function createSpaceCalls(auth, did) {
  const q = (o) => Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return {
    /** Makes a space (com.atproto.space.createSpace). → its address. alreadyOk: a space that's there already
     *  (SpaceAlreadyExists) counts as made (your list, key self). */
    async createSpace({ spaceType, skey, policy, alreadyOk = false }) {
      try {
        const out = await auth.call(did, 'com.atproto.space.createSpace', { body: { spaceType, ...(skey ? { skey } : {}), policy } });
        return out.space || spaceRef({ authority: did, spaceType, skey });
      } catch (err) {
        if (alreadyOk && err && err.error === 'SpaceAlreadyExists') return spaceRef({ authority: did, spaceType, skey });
        throw err;
      }
    },
    /** Takes a space away (com.atproto.space.deleteSpace): only for one Raku just made and couldn't fill. */
    deleteSpace(space) { return auth.call(did, 'com.atproto.space.deleteSpace', { body: { space } }); },
    /** Writes a record in the account's own repo in a space (com.atproto.space.putRecord). → { uri, cid }. */
    async putRecord({ space, collection, rkey, record }) {
      const out = await auth.call(did, 'com.atproto.space.putRecord', { body: { space, repo: did, collection, rkey, record } });
      return { uri: out.uri, cid: out.cid };
    },
    /** Reads one record from the account's own repo in a space. → { uri, cid, value }. */
    getRecord({ space, collection, rkey }) {
      return auth.call(did, `com.atproto.space.getRecord?${q({ space, repo: did, collection, rkey })}`, { method: 'GET' });
    },
    /** One file used by a record in the account's own repo in a space (com.atproto.space.getBlob). → Uint8Array. */
    getBlob({ space, cid, maxBytes }) {
      return auth.callBytes(did, `com.atproto.space.getBlob?${q({ space, repo: did, cid })}`, { maxBytes });
    },
    /** Deletes a record from the account's own repo in a space (com.atproto.space.deleteRecord). */
    deleteRecord({ space, collection, rkey }) {
      return auth.call(did, 'com.atproto.space.deleteRecord', { body: { space, repo: did, collection, rkey } });
    },
    /** Lists the account's own records in a space, one page. → { records: [{ collection, rkey, cid, value }], cursor }. */
    listRecords({ space, collection, limit = 100, cursor }) {
      return auth.call(did, `com.atproto.space.listRecords?${q({ space, repo: did, collection, limit, cursor })}`, { method: 'GET' });
    },
    // The member list of a space the account is the authority of (a memberspace: a private world, PW1, PW3; part C).
    // Changing it needs manage=update (the "Raku" set has it for private worlds); reading it, read (read_self).
    /** Adds people (or changes their access): members [{ did, read, write }], at most 100 at a time. */
    putMembers({ space, members }) {
      return auth.call(did, 'com.atproto.memberspace.putMembers', { body: { space, members } });
    },
    /** Removes people (DIDs that aren't members are ignored). A credential already issued to them may last up to its
     *  hour (stage 0 (b)): say "within the hour", never "at once". */
    removeMembers({ space, dids }) {
      return auth.call(did, 'com.atproto.memberspace.removeMembers', { body: { space, dids } });
    },
    /** One page of the member list. → { members: [{ did, read, write }], cursor } */
    listMembers({ space, limit = 100, cursor }) {
      return auth.call(did, `com.atproto.memberspace.listMembers?${q({ space, limit, cursor })}`, { method: 'GET' });
    },
    /** A one-use delegation token for reading someone else's space (needs a whole-space read permission: the "Raku"
     *  set's authority=* entry). The space's authority trades it for a space credential (space-friend.js). → the token. */
    async getDelegationToken(space) {
      const out = await auth.call(did, `com.atproto.space.getDelegationToken?${q({ space })}`, { method: 'GET' });
      if (!out || typeof out.token !== 'string') throw Object.assign(new Error('The account server didn’t give a token.'), { error: 'NoToken' });
      return out.token;
    },
  };
}
