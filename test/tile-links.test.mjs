// "Get a link to a tile" in the Wheel (claude/raku-wheel-link-plan.md, Dec 24 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readForLink, linkFormats, linkNotes, LINK_WORDS } from '../src/tile-links.js';
import { parseTarget, shareLink } from '../src/address.js';
import { createTabs } from '../src/tabs.js';
import { judgeLink } from '../src/private-gateways.js';

const T = 'did:plc:6vxjigxrqizmbo56gojxico3';
const P = 'did:plc:rqbqpaaluty5v47jwciowpik';
const TILE = `at://${T}/ing.dasl.masl/3n3vbeimuc2ai`;
const PINE = `at:space/${P}/cafe.thunderbird.tile.privateTile/3n4kl254z5ksz/${P}/ing.dasl.masl/3n4kl254z5ku7`;
const WORLD = `at:space/${P}/cafe.thunderbird.blocks.privateWorld/3n4idql3zo2wu/${P}/cafe.thunderbird.blocks.world/3n4idql42ncea`;
const IN_WORLD = `at:space/${P}/cafe.thunderbird.blocks.privateWorld/3n4idql3zo2wu/${P}/ing.dasl.masl/3n4jw2lyszsa3`;
const OTHER = `at:space/${P}/com.example.space/k1/${P}/com.example.note/n1`;
const ids = (fs) => fs.map((f) => f.id);

test('a tile: every form, Raku first, always with the DID; each pasted back is the same tile', () => {
  const r = readForLink('at://thunderbird.cafe/ing.dasl.masl/3n3vbeimuc2ai');
  assert.deepEqual([r.kind, r.actor], ['tile', 'thunderbird.cafe']);
  const fs = linkFormats(r, { did: T });
  assert.deepEqual(ids(fs), ['raku', 'viewer', 'appmosphere', 'pdsls', 'taproot', 'address']);
  for (const f of fs) {
    assert.doesNotMatch(f.link, /@?thunderbird\.cafe/);
    assert.deepEqual(readForLink(f.link), { ok: true, kind: 'tile', actor: T, collection: 'ing.dasl.masl', rkey: '3n3vbeimuc2ai' }, f.id);
  }
  assert.ok(!fs.some((f) => /webtil\.es/.test(f.link)), 'webtil.es’s tile page is gone (Dec 24)');
  assert.equal(readForLink(`https://webtil.es/browser/#url=${TILE}`).actor, T, '...but its old links are still read');
  assert.deepEqual(fs.filter((f) => !f.open).map((f) => f.id), ['address']);
  assert.deepEqual(ids(linkFormats(r, { did: T, plays: false })), ['pdsls', 'taproot', 'address'], 'a tile Raku can’t run');
});

test('records that aren\'t tiles: Raku only when it opens them', () => {
  const of = (s) => ids(linkFormats(readForLink(s), { did: T }));
  assert.deepEqual(of(`at://${T}/com.example.thing/x`), ['pdsls', 'taproot', 'address']);
  assert.deepEqual(of('https://bsky.app/profile/thunderbird.cafe/post/3myzcs47f6m2y'), ['pdsls', 'taproot', 'address']);
  for (const c of ['cafe.thunderbird.tile.post', 'cafe.thunderbird.blocks.world', 'cafe.thunderbird.way.place', 'site.standard.document']) {
    assert.deepEqual(of(`at://${T}/${c}/x`), ['raku', 'pdsls', 'taproot', 'address'], c);
  }
});

test('a private tile or world: the apps that read spaces; the links as tried by hand', () => {
  const r = readForLink(PINE);
  assert.deepEqual([r.kind, r.what, r.inRaku], ['private', 'tile', true]);
  assert.deepEqual(linkFormats(r).map((f) => f.link), [shareLink(PINE), `https://pdsls.dev/${PINE}`, `https://atproto.at/uri/${PINE}`, PINE]);
  assert.equal(readForLink(WORLD).what, 'world');
  for (const uri of [PINE, WORLD]) for (const f of linkFormats(readForLink(uri))) assert.equal(readForLink(f.link).uri, uri, f.id);
  const tabs = createTabs({ max: 10 });
  tabs.fromHash(new URL(shareLink(PINE)).hash);
  assert.equal(tabs.list[0].history[0], PINE, 'Raku opens its link');
});

test('another app\'s space: no Raku, plain or inside an explorer\'s link', () => {
  for (const s of [OTHER, `https://pdsls.dev/${OTHER}`, `https://atproto.at/uri/${OTHER}`]) {
    const r = readForLink(s);
    assert.equal(r.uri, OTHER);
    assert.deepEqual(ids(linkFormats(r)), ['pdsls', 'taproot', 'address']);
    assert.ok(linkNotes(r, linkFormats(r)[0]).includes(LINK_WORDS.addElsewhere));
  }
});

test('beside a private link: it adds nobody, what they need, where to add people', () => {
  const say = (uri, id) => { const r = readForLink(uri); return linkNotes(r, linkFormats(r).find((f) => f.id === id)).join(' '); };
  assert.match(say(PINE, 'raku'), /adds nobody.*This tile is private.*Share in My tiles/);
  assert.match(say(WORLD, 'raku'), /This world is private.*My worlds/);
  assert.match(say(IN_WORLD, 'raku'), /This tile is private.*My worlds/, 'a tile in a world’s space is shared with the world');
  assert.match(say(PINE, 'taproot'), /sign in to Taproot/);
  assert.doesNotMatch(say(PINE, 'taproot'), /This tile is private/);
  assert.deepEqual(linkNotes(readForLink(TILE), linkFormats(readForLink(TILE), { did: T })[0]), []);
});

test('what gets no link, each with a reason', () => {
  const why = (s) => readForLink(s).reason;
  assert.equal(why('  '), LINK_WORDS.empty);
  for (const s of ['thunderbird.cafe', `at://${T}`, 'https://bsky.app/profile/thunderbird.cafe', `raku:tiles/${T}`]) assert.equal(why(s), LINK_WORDS.account, s);
  assert.equal(why(`at://${T}/app.bsky.feed.post`), LINK_WORDS.collection);
  assert.equal(why(PINE.split('/').slice(0, 4).join('/')), LINK_WORDS.space);
  for (const s of ['some words', 'raku:shelf', 'https://example.com/x', 'at:space/nope', 'https://webtil.es/browser/#url=' + PINE]) assert.equal(why(s), LINK_WORDS.notAddress, s);
});

test('the address box reads a private address inside a PDSls or Taproot link, judged as the plain one is', () => {
  for (const uri of [PINE, WORLD]) for (const s of [`https://pdsls.dev/${uri}`, `https://pds.ls/${uri}`, `https://atproto.at/uri/${uri}`, `https://pdsls.dev/${encodeURIComponent(uri)}`]) {
    assert.deepEqual(parseTarget(s), parseTarget(uri), s);
    // (a public gateway still never leads to a private world, however its address was pasted)
    for (const fromPrivate of [true, false]) {
      assert.deepEqual(judgeLink({ t: parseTarget(s), text: s, fromPrivate, did: P }), judgeLink({ t: parseTarget(uri), text: uri, fromPrivate, did: P }), `${s} ${fromPrivate}`);
    }
  }
  assert.equal(parseTarget(`https://pdsls.dev/${OTHER}`).ok, false);
});
