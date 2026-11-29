// The check mark in the address box (claude/muxl-blog-notes.md, P1 and P2; claude/muxl-renderer-update-notes.md, U1 to
// U2): a known player recognized from its tile's record and then by its files' bytes; songs and videos played by their
// pinned renderer; the panel's words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recognizePlayer, createPlayerCheck, playedBy, badgeWords } from '../src/known-players.js';
import { KNOWN_PLAYERS, PLAYED_BY, RENDERERS } from '../src/config.js';
import { rawCid } from '../src/tables/pinned.js';

const SQUIRREL = JSON.parse(readFileSync(new URL('./fixtures/muxl-squirrel-tile.json', import.meta.url), 'utf8'));
const copy = (x) => JSON.parse(JSON.stringify(x));
const squirrel = () => copy(SQUIRREL.tile);
const MUXL = KNOWN_PLAYERS.find((p) => p.id === 'muxl-video-player');
const blob = (cid, mimeType = 'video/mp4') => ({ $type: 'blob', ref: { $link: cid }, mimeType });

test("the squirrel's tile, as published, is the MUXL video player", () => {
  assert.equal(recognizePlayer(squirrel()), MUXL);
  assert.deepEqual(Object.keys(MUXL.files).sort(), ['/', '/cid.js', '/player.js', '/style.css']);
  assert.equal(SQUIRREL.cid, 'bafyreibjy733pkihurzcrbs6owdxcl5xy7wgfvz2u7g3ekvheq34xj6c2q', 'the fixture is the live version');
  for (const [path, want] of Object.entries(MUXL.files)) assert.equal(SQUIRREL.tile.resources[path].src.ref.$link, want.cid, path);
});

test('not recognized: a player file changed, a header changed, a player file missing', () => {
  const t1 = squirrel(); t1.resources['/player.js'].src.ref.$link = 'bafkreiplayerchangedaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  assert.equal(recognizePlayer(t1), null, 'another player.js');
  const t2 = squirrel(); t2.resources['/']['content-security-policy'] = "default-src *";
  assert.equal(recognizePlayer(t2), null, 'a looser page policy, same bytes');
  const t3 = squirrel(); delete t3.resources['/']['content-security-policy'];
  assert.equal(recognizePlayer(t3), null, 'no page policy');
  const t4 = squirrel(); t4.resources['/cid.js']['content-type'] = 'text/plain';
  assert.equal(recognizePlayer(t4), null, 'a player file with another type');
  const t5 = squirrel(); delete t5.resources['/cid.js'];
  assert.equal(recognizePlayer(t5), null, 'a player file missing');
  const t6 = squirrel(); t6.resources['/style.css'].link = '<https://example.com/>; rel=preload';
  assert.equal(recognizePlayer(t6), null, 'an extra header on a player file');
});

test('not recognized: anything besides the player that is not media', () => {
  const extra = (path, entry) => { const t = squirrel(); t.resources[path] = entry; return recognizePlayer(t); };
  assert.equal(extra('/extra.js', { src: blob('bafkreiextrascriptaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'text/javascript'), 'content-type': 'text/javascript' }), null, 'an extra script');
  assert.equal(extra('/index.html', { src: blob('bafkreiextrapageaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'text/html'), 'content-type': 'text/html' }), null, 'a second page');
  assert.equal(extra('/pic.svg', { src: blob('bafkreiextrasvgaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'image/svg+xml'), 'content-type': 'image/svg+xml' }), null, 'an SVG (it can carry script)');
  assert.equal(extra('/other.json', { src: blob('bafkreiextrajsonaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'application/json'), 'content-type': 'application/json' }), null, 'JSON elsewhere than index.json');
  assert.equal(extra('/media/video/segment_0099.m4s', { src: blob('bafkreiextrapieceaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), 'content-type': 'video/mp4', 'content-security-policy': "default-src *" }), null, 'a piece with an extra header');
  assert.equal(extra('/media/video/segment_0099.m4s', { src: blob('bafkreiextrapieceaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') }), null, 'a piece with no type');
  assert.equal(extra('/media/video/segment_0099.m4s', { 'content-type': 'video/mp4' }), null, 'a file with no address');
  assert.equal(extra('/media/video/segment_0099.m4s', { src: blob('bafkreiextrapieceaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), 'content-type': 'video/mp4' }), MUXL, 'one more piece is fine');
  assert.equal(extra('/second.webp', { src: blob('bafkreiextrawebpaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'image/webp'), 'content-type': 'image/webp' }), MUXL, 'one more picture is fine');
  assert.equal(recognizePlayer(null), null);
  assert.equal(recognizePlayer({ resources: null }), null);
});

// A stand-in player (the squirrel's own files aren't in this repo): its files' real addresses from their bytes.
const enc = (s) => new TextEncoder().encode(s);
const BYTES = { '/': enc('<!doctype html><script src="/player.js"></script>'), '/player.js': enc('play()'), '/cid.js': enc('cid()'), '/style.css': enc('p{}') };
async function standIn() {
  const files = {};
  for (const [p, b] of Object.entries(BYTES)) files[p] = { cid: await rawCid(b), headers: { 'content-type': 'text/plain' } };
  return { id: 'stand-in', name: 'a stand-in player', what: 'video', files, media: ['video/mp4'], json: [] };
}

test("the player files' bytes: yes once all four match, no once one doesn't (and it stays no)", async () => {
  const player = await standIn();
  const check = createPlayerCheck(player);
  assert.equal(await check.see('/media/index.json', enc('{}')), null, 'other files are not looked at');
  assert.equal(await check.see('/', BYTES['/'].buffer.slice(0)), null, 'an ArrayBuffer');
  assert.equal(await check.see('/player.js', BYTES['/player.js']), null, 'a Uint8Array');
  assert.equal(await check.see('/cid.js', BYTES['/cid.js']), null);
  assert.equal(await check.see('/style.css', BYTES['/style.css']), 'yes');
  assert.equal(check.state, 'yes');

  const bad = createPlayerCheck(player);
  const changed = BYTES['/player.js'].slice(); changed[0] ^= 1;
  await bad.see('/', BYTES['/']);
  assert.equal(await bad.see('/player.js', changed), 'no', 'one changed byte');
  for (const p of ['/player.js', '/cid.js', '/style.css']) assert.equal(await bad.see(p, BYTES[p]), 'no', `${p}: no stays no`);
});

test('the bytes are copied at once (the loader may hand the buffer on)', async () => {
  const player = await standIn();
  const check = createPlayerCheck(player, { hash: async (b) => { await new Promise((r) => setTimeout(r, 5)); return rawCid(b); } });   // reads later
  const answers = [];
  for (const p of Object.keys(BYTES)) {
    const buf = BYTES[p].buffer.slice(0);
    answers.push(check.see(p, buf));
    structuredClone(buf, { transfer: [buf] });          // detached, as when it's sent to the tile
    assert.equal(buf.byteLength, 0);
  }
  assert.deepEqual(await Promise.all(answers), [null, null, null, 'yes']);
});

test('songs and videos are played by their pinned renderer; places and signposts are not players', () => {
  assert.equal(playedBy('cafe.thunderbird.video.track'), 'video');
  assert.equal(playedBy('cafe.thunderbird.audio.track'), 'song');
  assert.equal(playedBy('fm.plyr.track'), 'song');
  for (const c of ['cafe.thunderbird.way.place', 'cafe.thunderbird.way.signpost', 'ing.dasl.masl', 'toString', '__proto__']) assert.equal(playedBy(c), null, c);
  for (const c of Object.keys(PLAYED_BY)) assert.ok(RENDERERS[c]?.cid, `${c} has a pinned renderer`);
});

test("the panel's words: recognition by address, and who chose the player; never a fingerprint", () => {
  const p = badgeWords({ kind: 'player', player: MUXL });
  assert.equal(p.title, 'Known player');
  assert.match(p.lines[0], /^This video tile brings its own player\. Raku recognizes it: its files match the addresses on Raku's list/);
  const v = badgeWords({ kind: 'played', what: 'video', name: 'Clips' });
  assert.equal(v.title, 'Player chosen by Raku');
  assert.equal(v.lines[0], "This video is played by a renderer tile, Clips, that Raku has chosen and approved. Raku fetches a single version of Clips by its address, and checks every one of Clips' files. Raku also checks each piece of the video against its CID before handing it to Clips.");
  assert.equal(v.lines[1], "The video's record holds only the video and its details.");
  const s = badgeWords({ kind: 'played', what: 'song', name: 'Tracks' });
  assert.equal(s.lines[0], "This song is played by a renderer tile, Tracks, that Raku has chosen and approved. Raku fetches a single version of Tracks by its address, and checks every one of Tracks' files. Raku also checks the song's audio file against its CID before handing it to Tracks.");
  for (const w of [p, v, s]) for (const line of [w.title, ...w.lines]) assert.doesNotMatch(line, /fingerprint|safe|secure/i, line);
  assert.equal(badgeWords(null), null);
});
