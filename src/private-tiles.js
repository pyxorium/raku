// Private tiles (private worlds stage 2, part E1; claude/blocks-private-worlds-stage2e-notes.md, E-1 to E-13; PW8, PW13):
// any tile (an ing.dasl.masl record) kept in one of Raku's own private spaces opens in Raku for its builder and the people
// they added, from its own files in the space. No DOM here (tested in Node); app.js opens the tab (openPrivateTile) and
// world-pages.js offers the lab's test tile.
//
// Reading: the builder reads with their own sign-in (spaces.js createSpaceCalls); anyone else with a space credential
// (private-worlds.js friendCalls, @atproto/lex-space loaded only then). Every file is checked against its CID before the
// tile gets it (lex-space checks a friend's too; Raku checks again, as for worlds), through a path loader shaped as
// tiles.js createPathLoader, so the loading server and the tile's sandbox are the same as for any tile. Someone the
// builder didn't add sees "This tile is private", the same answer whether it exists or not (PW9, E-13).
//
// The lab's test tile (PW13, E-8, E-9): a small public tile of ours, copied into one of your private worlds' spaces: its
// record read (pinned at its CID), every file read and checked, uploaded again from your account exactly as it is (E-10:
// uploads of any type), and the record written into the space with the new file references. Nothing public names the
// private world, and the copy carries no link back to the original.
import { PRIVATE_TILES, COLLECTION, LIMITS } from './config.js';
import { createSpaceCalls, spaceRef, readSpaceUri } from './spaces.js';
import { sniffPicture } from 'renderer-host/protocol.js';
import { describeTile, blobCidOf, maslResponse, NOT_FOUND } from './tiles.js';
import { rawCid, encodeDagCbor } from './tile-save.js';
import { base32Lower } from './tile-file.js';
import { SignInNeeded } from './auth.js';

/** The plain words (E-2, E-3, E-5, E-13). */
export const PRIVATE_TILE_WORDS = Object.freeze({
  title: 'This tile is private',
  line: 'Only its builder and the people they add can open it. If you were added, sign in to Raku with that account.',
  gone: 'This private tile isn’t there any more, or this account can’t open it.',
  signin: 'Your sign-in is from before private tiles. Sign in again (the account menu) to open them.',
  opening: 'Opening this private tile…',
  tab: 'Private tile',
  note: (who) => `Private tile by ${who} · opens only in Raku, for its builder and the people they’ve added`,
  noSaves: 'This private tile can’t save records yet: saving from private tiles comes later.',
  noWays: 'Ways from private tiles come later.',
  uploads: 'Saving tiles privately wasn’t allowed (it needs uploading files of any type), so Raku can’t copy the tile. Try again and approve it.',
});
// (the same server answers as a private world's: the space or the record not there, or not shared with this account)
const NOT_THERE = new Set(['SpaceNotFound', 'RecordNotFound', 'RepoNotFound', 'NotAuthorized']);

/** Why a private tile couldn't be opened or placed: 'private' (PW9), 'signin', 'unreadable', 'changed', 'too-big',
 *  'uploads' (the sign-in can't upload a tile's files), or 'upstream' (worth trying again). */
export class PrivateTileError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function failWith(err, own) {
  if (err instanceof PrivateTileError || err instanceof SignInNeeded) return err;
  if (err && NOT_THERE.has(err.error)) return new PrivateTileError('private', own ? PRIVATE_TILE_WORDS.gone : PRIVATE_TILE_WORDS.title);
  if (err && (err.status === 403 || err.error === 'InsufficientScope' || err.error === 'ScopeMissing')) return new PrivateTileError('signin', PRIVATE_TILE_WORDS.signin);
  if (err && err.error === 'TooBig') return new PrivateTileError('too-big', 'This tile is too large to open here.');
  if (err && err.error === 'Unverified') return new PrivateTileError('changed', 'The tile’s record didn’t check out against its builder’s key.');
  return new PrivateTileError('upstream', err?.message ? `The tile couldn’t be read: ${err.message}` : 'The tile couldn’t be read.');
}

/**
 * Reads a private tile's record. target: parseTarget's 'private-tile'. did: the signed-in account reading it (the
 * builder's own sign-in reads it as theirs); friend: friendCalls' calls for anyone else (part C), the credential first,
 * so "not added" is known before anything else is asked.
 * → { value, cid, d (describeTile's answer), getBlob(cid, maxBytes) → Uint8Array, own }. PrivateTileError otherwise.
 */
export async function readPrivateTile({ auth, did, target, friend = null }) {
  const own = !!did && did === target.authority;
  if (!did || (!own && !friend)) throw new PrivateTileError('private', PRIVATE_TILE_WORDS.title);
  const calls = own ? createSpaceCalls(auth, did) : friend;
  const space = target.space;
  if (!own) { try { await friend.authorize(); } catch (err) { throw failWith(err, own); } }
  let rec;
  try { rec = await calls.getRecord({ space, collection: COLLECTION, rkey: target.rkey }); } catch (err) { throw failWith(err, own); }
  if (!rec || !rec.value || typeof rec.value !== 'object') throw new PrivateTileError('unreadable', 'Raku can’t open this tile: its record isn’t one it can read.');
  const d = describeTile({ value: rec.value, cid: rec.cid });
  if (!d.ok) throw new PrivateTileError('unreadable', d.reason);
  const getBlob = async (cid, maxBytes) => {
    try { return await calls.getBlob({ space, cid, maxBytes }); } catch (err) { throw failWith(err, own); }
  };
  return { value: rec.value, cid: rec.cid, d, getBlob, own };
}

/**
 * A path loader for a private tile: the object @dasl/tile-loader's Tile asks for each file, as createPathLoader's, with
 * the files from the space (getBlob), each checked against its CID (a file that doesn't match isn't handed over), kept
 * for this tile while it runs (a CID asked twice is read once), and the tile's whole allowance (LIMITS.maxBytes) kept.
 * onFile(path, ok, err) and onData(path, bytes) as createPathLoader's.
 */
export function spaceTileLoader({ getBlob, manifest, limits = LIMITS, onFile = () => {}, onData = null }) {
  const budget = { left: limits.maxBytes };
  const kept = new Map();      // cid → Promise<Uint8Array | null>
  const fetchOnce = (cid) => {
    let p = kept.get(cid);
    if (!p) {
      p = (async () => {
        const bytes = await getBlob(cid, Math.max(0, budget.left));
        if (!bytes || (await rawCid(bytes)) !== cid) return null;
        budget.left -= bytes.byteLength;
        return bytes;
      })();
      kept.set(cid, p);
      p.catch(() => kept.delete(cid));
    }
    return p;
  };
  return {
    budget,
    async resolvePath(path) {
      const entry = manifest?.resources?.[path] || (path === '/' ? manifest?.resources?.['/index.html'] : null);
      const cid = blobCidOf(entry);
      if (!cid) { onFile(path, false, null); return NOT_FOUND; }
      try {
        const bytes = await fetchOnce(cid);
        if (!bytes) { onFile(path, false, null); return NOT_FOUND; }
        const data = bytes.slice().buffer;               // a fresh copy each time (the loader may hand the buffer on)
        if (onData) { try { onData(path, data); } catch { /* only a note */ } }
        onFile(path, true, null);
        return maslResponse(entry, data);
      } catch (err) {
        onFile(path, false, err);
        return NOT_FOUND;
      }
    },
  };
}

/** The bytes of a private tile's icon (its manifest's first icon), checked against its CID, at most iconBytes; null when
 *  there's none or it can't be read. */
export async function privateTileIcon({ getBlob, manifest, maxBytes = PRIVATE_TILES.iconBytes }) {
  const icons = Array.isArray(manifest?.icons) ? manifest.icons : [];
  const entry = icons.length ? manifest.resources?.[icons[0].src] : null;
  const cid = blobCidOf(entry);
  if (!cid) return null;
  try {
    const bytes = await getBlob(cid, maxBytes);
    if (!bytes || bytes.byteLength > maxBytes || (await rawCid(bytes)) !== cid) return null;
    return bytes;
  } catch { return null; }
}

// ---- the lab's test tile (PW13, E-8, E-9) ----

/** A tile's manifest address (the record's `cid`): the DAG-CBOR CIDv1 of its `tile`, as the Foundry and appmosphe.re
 *  write it (its blob references included, so it follows the file types the server reports). */
export async function manifestCid(tile) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', encodeDagCbor(tile)));
  return 'b' + base32Lower(new Uint8Array([0x01, 0x71, 0x12, 0x20, ...hash]));
}

const sameRef = (a, b) => blobCidOf({ src: a }) === blobCidOf({ src: b }) && a?.mimeType === b?.mimeType && Number(a?.size) === Number(b?.size);

/** The tiles (ing.dasl.masl) a space of yours holds, newest key first: [{ rkey, uri, name }]. At most a few pages. */
export async function listSpaceTiles({ auth, did, target, pages = 3 }) {
  const calls = createSpaceCalls(auth, did);
  const out = [];
  let cursor;
  for (let i = 0; i < pages; i++) {
    let got;
    try { got = await calls.listRecords({ space: target.space, collection: COLLECTION, limit: 100, cursor }); } catch (err) {
      if (err && NOT_THERE.has(err.error)) return out;
      throw err;
    }
    for (const rec of (got && Array.isArray(got.records) ? got.records : [])) {
      const rkey = typeof rec?.rkey === 'string' ? rec.rkey : typeof rec?.uri === 'string' ? rec.uri.split('/').pop() : null;
      if (!rkey) continue;
      const d = describeTile({ value: rec.value });
      out.push({ rkey, name: d.ok ? d.name : 'A tile', uri: `${target.space}/${did}/${COLLECTION}/${rkey}` });
    }
    cursor = got && typeof got.cursor === 'string' && got.cursor ? got.cursor : null;
    if (!cursor) break;
  }
  return out.sort((a, b) => (a.rkey < b.rkey ? 1 : a.rkey > b.rkey ? -1 : 0));
}

/**
 * Places the lab's test tile in one of your private worlds' spaces (PW13). target: the world's 'private-world' target
 * (your own). readPublic: { record() → { cid, value } (the test tile's public record), blob(cid, maxBytes) → Uint8Array }.
 * A tile already in the space is found rather than placed twice. → { uri, rkey, name, found }.
 * Refuses (PrivateTileError) a record that has changed since it was pinned ('changed'), one too large ('too-big'), a
 * file that doesn't match ('changed'), and a sign-in that can't upload any type ('uploads').
 */
export async function placeTestTile({ auth, did, target, readPublic, newKey, now = () => new Date().toISOString(), test = PRIVATE_TILES.testTile }) {
  if (!did || target.authority !== did) throw new PrivateTileError('private', 'You can only place a tile in your own private worlds.');
  const already = await listSpaceTiles({ auth, did, target });
  if (already.length) return { ...already[0], found: true };
  if (!auth.coversAnyUploads(did)) throw new PrivateTileError('uploads', PRIVATE_TILE_WORDS.uploads);

  const rec = await readPublic.record();
  if (!rec || rec.cid !== test.cid) throw new PrivateTileError('changed', 'The test tile has changed since Raku pinned it, so it wasn’t copied.');
  const d = describeTile(rec);
  if (!d.ok) throw new PrivateTileError('unreadable', d.reason);
  if (d.unknownSizes || d.declaredBytes > test.maxBytes) throw new PrivateTileError('too-big', 'The test tile is larger than Raku copies.');

  // every file, read once and checked, then uploaded again from this account exactly as it is
  const uploaded = new Map();     // cid → the server's blob reference
  for (const entry of Object.values(d.manifest.resources)) {
    const cid = blobCidOf(entry);
    if (!cid) throw new PrivateTileError('unreadable', 'The test tile doesn’t say where one of its files is.');
    if (uploaded.has(cid)) continue;
    const bytes = await readPublic.blob(cid, test.maxBytes);
    if (!bytes || (await rawCid(bytes)) !== cid) throw new PrivateTileError('changed', 'One of the test tile’s files didn’t match its record.');
    const type = typeof entry.src?.mimeType === 'string' && entry.src.mimeType ? entry.src.mimeType : (entry['content-type'] || 'application/octet-stream');
    let ref;
    try { ref = await auth.uploadBlob(did, bytes, type); } catch (err) {
      if (err && err.code === 'upload-scope') throw new PrivateTileError('uploads', PRIVATE_TILE_WORDS.uploads);
      throw err;
    }
    if (blobCidOf({ src: ref }) !== cid) throw new PrivateTileError('changed', 'The server stored one of the test tile’s files differently.');
    uploaded.set(cid, ref);
  }

  // the record: the same tile, each file pointing at this account's upload; its manifest address recomputed only if a
  // reference changed (a server may report another file type); a fresh createdAt; nothing pointing back
  const tile = { ...d.manifest, resources: {} };
  let changed = false;
  for (const [path, entry] of Object.entries(d.manifest.resources)) {
    const ref = uploaded.get(blobCidOf(entry));
    if (!sameRef(ref, entry.src)) changed = true;
    tile.resources[path] = { ...entry, src: ref };
  }
  const record = { $type: COLLECTION };
  for (const [k, v] of Object.entries(rec.value)) if (!['tile', 'createdAt', 'cid', '$type'].includes(k)) record[k] = v;
  record.tile = tile;
  if (typeof rec.value.cid === 'string') record.cid = changed ? await manifestCid(tile) : rec.value.cid;
  record.createdAt = now();
  const rkey = newKey();
  const out = await createSpaceCalls(auth, did).putRecord({ space: target.space, collection: COLLECTION, rkey, record });
  return { uri: out?.uri || `${target.space}/${did}/${COLLECTION}/${rkey}`, rkey, name: d.name, found: false };
}


// ---- part E2 (claude/blocks-private-worlds-stage2e2-scope.md, E2-1 to E2-13): saving a tile file privately, your list
// of private tiles, sharing them, and "Shared with me" for tiles ----
//
// A private tile of its own (E2): one memberspace per tile (cafe.thunderbird.tile.privateTile, key a TID; never
// allowedApps, no publicRead), its maker the authority, nobody else in it until the Share box adds them (read-only). The
// tile's files go up as ordinary uploads, exactly as the file holds them (E-10: any type); used only by the space's record
// they stay private, unless the same account already uses the same bytes in a public record (E1-F2: said first, E2-4).
// Your list (cafe.thunderbird.tile.privateIndex, key self, a personalspace): a privateRef per tile you saved, keyed by the
// tile's space key, and a sharedRef per tile from its own space a friend shared with you (E2-7).

/** E2's words (E2-3 to E2-5, E2-10, E2-11). */
export const SAVE_TILE_WORDS = Object.freeze({
  button: 'Save privately…',
  ask: (name) => `Save “${name}” privately?`,
  line: 'Only you and people you add can open it, and only in Raku. Private, not secret: your account’s host can still read it.',
  save: 'Save privately',
  approve: 'Approve in the small window: it lets Raku make private tiles and upload their files (of any type) from your account.',
  popup: 'Raku needs a small sign-in window to allow saving tiles privately: allow pop-ups for Raku and try again.',
  notAllowed: 'Saving tiles privately wasn’t allowed (it needs making private tiles and uploading files of any type). Try again and approve it.',
  progress: (n, total) => `Saving… ${n} of ${total} files`,
  saved: 'Saved privately. It’s in My tiles, under Private. Share it from there.',
  notListed: 'Saved privately, but it couldn’t be added to your list in My tiles: keep its address (in the address box) to find it again.',
  from: (who) => `From a file of ${who}’s tile (not verified)`,
  overlapUnknown: 'Files you’ve already published in a public tile stay public.',
  overlap: (n, total, names, more) => `${n} of ${total} files ${n === 1 ? 'is' : 'are'} already public in your tile${names.length + (more ? 1 : 0) > 1 ? 's' : ''} ${names.map((x) => `“${x}”`).join(', ')}${more ? ' and others' : ''}, so ${n === 1 ? 'it stays' : 'they stay'} public. The tile’s record and its other files stay private.`,
  sharePeople: 'People you add can open it and play, with their own Raku sign-in, in Raku only.',
  shareLink: 'Copy link and send it however you like. The link opens it only for people you added; anyone else sees “This tile is private”.',
  linkCopied: 'Link copied. The link opens it only for people you added.',
  delete: (name) => `Delete “${name}” from your account? This can’t be undone.`,
});

/** The file's savedFrom (Raku's Save as file, part 2a), kept as it is but only its known fields, each checked: never
 *  shown as the real author (E2-3). → { uri, did, record?, proof?, savedAt?, savedBy? } or null. */
export function cleanSavedFrom(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  const uri = typeof s.uri === 'string' && /^at:\/\/did:[a-z]+:[A-Za-z0-9._:%-]{1,200}\/[a-zA-Z0-9.-]{1,120}\/[A-Za-z0-9._:~-]{1,512}$/.test(s.uri) ? s.uri : null;
  if (!uri) return null;
  const did = uri.slice(5).split('/')[0];
  const out = { uri, did };
  const link = (v) => (v && typeof v === 'object' && typeof v.$link === 'string' && /^bafyrei[a-z2-7]{52}$/.test(v.$link) ? { $link: v.$link } : null);
  if (link(s.record)) out.record = link(s.record);
  if (link(s.proof)) out.proof = link(s.proof);
  if (typeof s.savedAt === 'string' && s.savedAt.length <= 40 && !Number.isNaN(Date.parse(s.savedAt))) out.savedAt = s.savedAt;
  if (typeof s.savedBy === 'string' && s.savedBy.length <= 60) out.savedBy = s.savedBy;
  return out;
}

/** The files of a tile opened from a file, once each: [{ cid, bytes, type, paths }]. Each checked against its CID again. */
export async function fileUploads({ manifest, files }) {
  const byCid = new Map();
  for (const [path, entry] of Object.entries(manifest?.resources || {})) {
    const cid = blobCidOf(entry);
    const bytes = files.get(path);
    if (!cid || !bytes) throw new PrivateTileError('unreadable', `The tile file doesn’t hold ${path.slice(0, 60)}.`);
    if (byCid.has(cid)) { byCid.get(cid).paths.push(path); continue; }
    if ((await rawCid(bytes)) !== cid) throw new PrivateTileError('changed', 'A file inside the tile doesn’t match its address, so nothing was saved.');
    const type = typeof entry['content-type'] === 'string' && entry['content-type'] ? entry['content-type'].split(';')[0].trim() : 'application/octet-stream';
    byCid.set(cid, { cid, bytes, type, paths: [path] });
  }
  return [...byCid.values()];
}

/**
 * E1-F2, said first (E2-4): which of these files the account already uses in its public tiles (their bytes stay public,
 * stage 0 (a)). listPublic(cursor) → { records: [{ rkey, value }], cursor } (resolver.listTiles). At most `pages` pages.
 * → { count, names (up to two tiles), more } or null when the check couldn't finish.
 */
export async function publicOverlap({ cids, listPublic, pages = 3 }) {
  const want = new Set(cids);
  const found = new Set();
  const tiles = [];
  let cursor = null;
  try {
    for (let i = 0; i < pages; i++) {
      const got = await listPublic(cursor);
      for (const rec of (got && Array.isArray(got.records) ? got.records : [])) {
        const d = describeTile({ value: rec.value });
        if (!d.ok) continue;
        let hit = false;
        for (const entry of Object.values(d.manifest.resources)) {
          const c = blobCidOf(entry);
          if (c && want.has(c)) { found.add(c); hit = true; }
        }
        if (hit) tiles.push(d.name);
      }
      cursor = got && got.cursor;
      if (!cursor) break;
    }
  } catch { return null; }
  if (cursor) return found.size ? { count: found.size, names: tiles.slice(0, 2), more: tiles.length > 2, partial: true } : null;
  return { count: found.size, names: tiles.slice(0, 2), more: tiles.length > 2 };
}

/** Your list's entry for a private tile (cafe.thunderbird.tile.privateRef), as the lexicon has it (E2-9). */
export function privateRefRecord({ uri, name, description = '', icon = null, createdAt, updatedAt = null }) {
  const r = { $type: PRIVATE_TILES.ref, tile: uri, name: cleanName(name) || 'Untitled tile' };
  const desc = cleanText(description, 300);
  if (desc) r.description = desc;
  if (icon) r.icon = icon;
  r.createdAt = createdAt;
  if (updatedAt) r.updatedAt = updatedAt;
  return r;
}
const graphemes = (s) => (typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter().segment(s)].map((x) => x.segment) : [...s]);
function cleanText(s, max) {
  if (typeof s !== 'string') return '';
  const g = graphemes(s.trim());
  return (g.length > max ? g.slice(0, max) : g).join('');
}
const cleanName = (s) => cleanText(s, 120);

const tileIndex = (did) => spaceRef({ authority: did, spaceType: PRIVATE_TILES.index, skey: PRIVATE_TILES.indexKey });

/**
 * Saves a tile opened from a file into a new private tile space of yours (E2-5, E2-8, E2-9, E2-12).
 * file: { manifest, files: Map<path, bytes>, savedFrom } (openedFiles' entry). newKey: makes a TID.
 * onProgress(done, total) while uploading. → { uri (at:space/…), space, skey, rkey, name, listed }.
 * Every file is uploaded first (nothing made if one fails: unused uploads are cleared by the server), then the space,
 * then the record (if it can't go in, the empty space is taken away again), then the list entry (if only that fails, the
 * tile is saved: listed false). Each upload must come back at the file's own CID. A second save of the same file makes a
 * second private tile (E2-12).
 */
export async function savePrivateTile({ auth, did, file, newKey, now = () => new Date().toISOString(), onProgress = () => {}, indexKnown = null }) {
  if (!did) throw new PrivateTileError('private', 'Sign in to save tiles privately.');
  if (!auth.coversAnyUploads(did) || (auth.coversPrivateTiles && !auth.coversPrivateTiles(did))) throw new PrivateTileError('uploads', SAVE_TILE_WORDS.notAllowed);
  const d = describeTile({ value: { tile: file.manifest } });
  if (!d.ok) throw new PrivateTileError('unreadable', d.reason);
  const ups = await fileUploads(file);
  const total = ups.reduce((n, u) => n + u.bytes.byteLength, 0);
  if (total > LIMITS.maxBytes) throw new PrivateTileError('too-big', 'This tile is too large to save privately.');
  const refs = new Map();
  let done = 0;
  onProgress(0, ups.length);
  for (const u of ups) {
    let ref;
    try { ref = await auth.uploadBlob(did, u.bytes, u.type); } catch (err) {
      if (err && err.code === 'upload-scope') throw new PrivateTileError('uploads', SAVE_TILE_WORDS.notAllowed);
      throw err;
    }
    if (blobCidOf({ src: ref }) !== u.cid) throw new PrivateTileError('changed', 'The server stored one of the tile’s files differently, so nothing was saved.');
    refs.set(u.cid, ref);
    onProgress(++done, ups.length);
  }

  // the record: the file's manifest (without the file's own savedFrom), each file pointing at this account's upload, its
  // manifest address recomputed (E2-8); savedFrom beside it, as the file had it (E2-3); a fresh createdAt
  const { savedFrom: _sf, version: _v, roots: _r, ...rest } = file.manifest;
  const tile = { ...rest, resources: {} };
  for (const [path, entry] of Object.entries(file.manifest.resources)) tile.resources[path] = { ...entry, src: refs.get(blobCidOf(entry)) };
  const record = { $type: COLLECTION, tile, cid: await manifestCid(tile) };
  const from = cleanSavedFrom(file.manifest.savedFrom);   // (the manifest holds it whole; the reader's own summary is only { uri, proof })
  if (from) record.savedFrom = from;
  const createdAt = now();
  record.createdAt = createdAt;

  const calls = createSpaceCalls(auth, did);
  const T = PRIVATE_TILES;
  const skey = newKey();
  const rkey = newKey();
  const space = await calls.createSpace({ spaceType: T.space, skey, policy: { ...T.tilePolicy } });
  let wrote;
  try { wrote = await calls.putRecord({ space, collection: COLLECTION, rkey, record }); } catch (err) {
    try { await calls.deleteSpace(space); } catch { /* an empty space shows nowhere */ }
    throw err;
  }
  const uri = wrote?.uri || `${space}/${did}/${COLLECTION}/${rkey}`;
  const iconPath = Array.isArray(tile.icons) && tile.icons[0] && typeof tile.icons[0].src === 'string' ? tile.icons[0].src : null;
  const iconRef = iconPath && tile.resources[iconPath] ? tile.resources[iconPath].src : null;
  const icon = iconRef && /^image\//.test(String(iconRef.mimeType || '')) && Number(iconRef.size) <= T.iconBytes ? iconRef : null;
  let listed = true;
  try {
    if (!indexKnown || !indexKnown.has(did)) {
      await calls.createSpace({ spaceType: T.index, skey: T.indexKey, policy: { ...T.indexPolicy }, alreadyOk: true });
      indexKnown?.add(did);
    }
    await calls.putRecord({ space: tileIndex(did), collection: T.ref, rkey: skey,
      record: privateRefRecord({ uri, name: d.name, description: d.description, icon, createdAt }) });
  } catch (err) {
    console.warn('[raku] a tile was saved privately, but its entry in your list wasn’t', err);
    listed = false;
  }
  return { uri, space, skey, rkey, name: d.name, listed };
}

const NOT_LISTED = new Set(['SpaceNotFound', 'RecordNotFound', 'RepoNotFound']);
/** The 'private-tile' target for an address in a private tile's own space, or null. */
export function privateTileTarget(uri) {
  const r = readSpaceUri(uri);
  if (!r || r.spaceType !== PRIVATE_TILES.space || r.collection !== COLLECTION || r.author !== r.authority) return null;
  return { ok: true, kind: 'private-tile', authority: r.authority, spaceType: r.spaceType, skey: r.skey, rkey: r.rkey, space: r.space, uri };
}

/** Your private tiles (privateRef entries), newest first: [{ skey, uri, name, description, icon (cid), createdAt,
 *  updatedAt, target }]. Entries not yours, or whose key doesn't match their space, left out; no list yet = empty. */
export async function listPrivateTiles({ auth, did, pages = 5 }) {
  const calls = createSpaceCalls(auth, did);
  const out = [];
  let cursor;
  for (let i = 0; i < pages; i++) {
    let got;
    try { got = await calls.listRecords({ space: tileIndex(did), collection: PRIVATE_TILES.ref, limit: 100, cursor }); } catch (err) {
      if (err && NOT_LISTED.has(err.error)) return out;
      throw err;
    }
    for (const rec of (got && Array.isArray(got.records) ? got.records : [])) {
      const v = rec && rec.value;
      const t = v && privateTileTarget(v.tile);
      if (!t || t.authority !== did || t.skey !== rec.rkey) continue;
      const ic = v.icon && v.icon.ref && typeof v.icon.ref.$link === 'string' ? v.icon.ref.$link : null;
      out.push({ skey: rec.rkey, uri: v.tile, name: cleanName(v.name) || 'Untitled tile', description: cleanText(v.description, 300),
        icon: ic, createdAt: v.createdAt || null, updatedAt: v.updatedAt || null, target: t });
    }
    cursor = got && typeof got.cursor === 'string' && got.cursor ? got.cursor : null;
    if (!cursor) break;
  }
  const when = (x) => x.updatedAt || x.createdAt || '';
  return out.sort((a, b) => (when(a) < when(b) ? 1 : when(a) > when(b) ? -1 : 0));
}

/** A picture's bytes checked against its CID and sniffed (PNG, JPEG, GIF, WebP, SVG), as a blob: URL; null otherwise. */
async function pictureUrl(bytes, cid, makeUrl) {
  if (!bytes || bytes.byteLength > PRIVATE_TILES.iconBytes || (await rawCid(bytes)) !== cid) return null;
  const type = sniffPicture(bytes);
  return type ? makeUrl(new Blob([bytes], { type })) : null;
}
/** One of your private tiles' icon, from its own space. */
export async function privateTileIconUrl({ auth, did, entry, makeUrl = (b) => URL.createObjectURL(b) }) {
  if (!entry.icon) return null;
  const bytes = await createSpaceCalls(auth, did).getBlob({ space: entry.target.space, cid: entry.icon, maxBytes: PRIVATE_TILES.iconBytes }).catch(() => null);
  return pictureUrl(bytes, entry.icon, makeUrl);
}

/** Deletes one of your private tiles (E2-11): its whole space first, then its entry in your list. */
export async function deletePrivateTile({ auth, did, entry }) {
  const calls = createSpaceCalls(auth, did);
  try { await calls.deleteSpace(entry.target.space); } catch (err) { if (!(err && err.error === 'SpaceNotFound')) throw err; }
  await calls.deleteRecord({ space: tileIndex(did), collection: PRIVATE_TILES.ref, rkey: entry.skey });
}

/** A tile record's savedFrom (E2-3), checked; null when there's none. */
export const savedFromOf = (value) => cleanSavedFrom(value && value.savedFrom);

// ---- Shared with me, for tiles (E2-7): only tiles from their own space ----

/** Your "Shared with me" tiles (sharedRef), most recently opened first: [{ rkey, uri, sharedBy, name, firstOpenedAt,
 *  lastOpenedAt, target }]. Only tiles in a private tile's own space, of the account named as sharedBy, not your own. */
export async function listSharedTiles({ auth, did, pages = 5 }) {
  const calls = createSpaceCalls(auth, did);
  const out = [];
  let cursor;
  for (let i = 0; i < pages; i++) {
    let got;
    try { got = await calls.listRecords({ space: tileIndex(did), collection: PRIVATE_TILES.shared, limit: 100, cursor }); } catch (err) {
      if (err && NOT_LISTED.has(err.error)) return out;
      throw err;
    }
    for (const rec of (got && Array.isArray(got.records) ? got.records : [])) {
      const v = rec && rec.value;
      const t = v && privateTileTarget(v.tile);
      if (!t || t.authority !== v.sharedBy || t.authority === did || typeof rec.rkey !== 'string') continue;
      out.push({ rkey: rec.rkey, uri: v.tile, sharedBy: v.sharedBy, name: cleanName(v.name),
        firstOpenedAt: v.firstOpenedAt || null, lastOpenedAt: v.lastOpenedAt || null, target: t });
    }
    cursor = got && typeof got.cursor === 'string' && got.cursor ? got.cursor : null;
    if (!cursor) break;
  }
  const when = (x) => x.lastOpenedAt || x.firstOpenedAt || '';
  return out.sort((a, b) => (when(a) < when(b) ? 1 : when(a) > when(b) ? -1 : 0));
}

/** The sharedRef entry for a tile (as the lexicon: tile, sharedBy, firstOpenedAt; name, lastOpenedAt). */
export function sharedTileRefRecord({ uri, sharedBy, name, firstOpenedAt, lastOpenedAt }) {
  const r = { $type: PRIVATE_TILES.shared, tile: uri, sharedBy, firstOpenedAt };
  const n = cleanName(name);
  if (n) r.name = n;
  if (lastOpenedAt) r.lastOpenedAt = lastOpenedAt;
  return r;
}

/**
 * A friend opened a private tile from its own space (E2-7): an entry in their own list, found again rather than written
 * twice, its name and lastOpenedAt kept up to date. A tile in a world's space (the lab's test tile) and the maker's own
 * opens are skipped, as is a sign-in without the list. Best effort: opening never waits on it.
 * → 'added' | 'updated' | 'skipped'.
 */
export async function rememberSharedTile({ auth, did, target, name, now = () => new Date().toISOString(), newKey, indexKnown = null }) {
  if (!did || did === target.authority || target.spaceType !== PRIVATE_TILES.space) return 'skipped';
  if (auth.coversPrivateTiles && !auth.coversPrivateTiles(did)) return 'skipped';
  const calls = createSpaceCalls(auth, did);
  if (!indexKnown || !indexKnown.has(did)) {
    await calls.createSpace({ spaceType: PRIVATE_TILES.index, skey: PRIVATE_TILES.indexKey, policy: { ...PRIVATE_TILES.indexPolicy }, alreadyOk: true });
    indexKnown?.add(did);
  }
  const all = await listSharedTiles({ auth, did });
  const found = all.find((e) => e.uri === target.uri);
  const stamp = now();
  const record = sharedTileRefRecord({ uri: target.uri, sharedBy: target.authority, name,
    firstOpenedAt: found ? found.firstOpenedAt || stamp : stamp, lastOpenedAt: stamp });
  await calls.putRecord({ space: tileIndex(did), collection: PRIVATE_TILES.shared, rkey: found ? found.rkey : newKey(), record });
  return found ? 'updated' : 'added';
}

/** Takes a tile off your "Shared with me" (only your entry). */
export function forgetSharedTile({ auth, did, rkey }) {
  return createSpaceCalls(auth, did).deleteRecord({ space: tileIndex(did), collection: PRIVATE_TILES.shared, rkey });
}

/** A shared tile's name and icon as its maker last saved it, read with the credential (friend: friendCalls).
 *  → { name, icon: blob: URL or null }, or null when it no longer answers. */
export async function peekSharedTile({ friend, entry, makeUrl = (b) => URL.createObjectURL(b) }) {
  let rec;
  try { await friend.authorize(); rec = await friend.getRecord({ collection: COLLECTION, rkey: entry.target.rkey }); } catch { return null; }
  const d = describeTile({ value: rec && rec.value });
  if (!d.ok) return null;
  const icons = Array.isArray(d.manifest.icons) ? d.manifest.icons : [];
  const cid = icons.length ? blobCidOf(d.manifest.resources?.[icons[0].src]) : null;
  let icon = null;
  if (cid) {
    const bytes = await friend.getBlob({ cid, maxBytes: PRIVATE_TILES.iconBytes }).catch(() => null);
    icon = await pictureUrl(bytes, cid, makeUrl);
  }
  return { name: d.name, icon };
}
