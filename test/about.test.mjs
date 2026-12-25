// Going public (Q134): the About page's facts. Plain data, no DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTarget } from '../src/address.js';
import { TALKS_TO, EXCEPTION, WEBRTC_EXCEPTION, WEBRTC_TESTING, PROMISES_FINE_PRINT, MESSAGES_LINE, NO_ACCOUNT_LINE, SAVES_LINE } from '../src/about-page.js';
import { TYPEAHEAD_URL } from '../src/typeahead.js';
import { SIGNIN_PROMISE, PLC_DIRECTORY, HIDE_LIST_URL, SEARCH, RECENT, TILE_LOAD_DOMAIN, TABLES, ROOMS, MADE_BY, SOURCE_CODE, BLOG_POST, TILE_POPUPS } from '../src/config.js';

test('the About page has its own address', () => {
  assert.deepEqual(parseTarget('raku:about'), { ok: true, kind: 'about', uri: 'raku:about' });
});

test('"Who Raku talks to" names every outside server Raku is set up to reach (keep the page true)', () => {
  const text = TALKS_TO.map(([who, what]) => `${who} ${what}`).join(' ');
  const host = (u) => new URL(u).hostname;
  for (const h of [host(PLC_DIRECTORY), host(HIDE_LIST_URL), host(SEARCH.url), host(RECENT.url), TILE_LOAD_DOMAIN, host(TYPEAHEAD_URL)]) {
    assert.ok(text.includes(h), `${h} is on the About page`);
  }
  assert.ok(/Bluesky/.test(text), "Bluesky's public servers");
  assert.ok(Object.values(TABLES).some((t) => t.relay) && /Daisy's relay/.test(text), "Daisy's relay");
  assert.ok(/just the words you typed/.test(text), 'search sends only the words');
  // Rooms (rooms step 1, RR9): the relay, the people in the room, and the connection helpers (STUN, Cloudflare's TURN)
  for (const h of [host(ROOMS.relay), ...ROOMS.stun]) assert.ok(text.includes(h), `${h} is on the About page`);
  assert.ok(/The people in your room/.test(text) && /straight between your computers, encrypted/.test(text));
  // Sprite games (SG1): rpg.actor's Compendium
  assert.ok(text.includes('rpg.actor') && /Compendium/.test(text), "rpg.actor's Compendium");
  assert.ok(new RegExp(`${ROOMS.turn} passes the encrypted call along`).test(text), "Cloudflare's TURN");
});

test("the exception (owner's wording, Oct 22) matches the decision on tiles' new windows", () => {
  assert.equal(EXCEPTION, 'a tile can open a link in a new tab when you click it, and that link could carry information about what you did in the tile. It’s the same as clicking a link on any web page, so use the same care.');
  assert.equal(TILE_POPUPS, true, 'if new windows are ever blocked, the About page must change too');
  assert.equal(MADE_BY, 'thunderbird.cafe');
  assert.equal(SOURCE_CODE, 'https://github.com/pyxorium/raku');
});

test('the second exception, WebRTC in Firefox (Dec 24 2026): what could get out, what stays out of reach, dated, never "safe"', () => {
  assert.match(WEBRTC_EXCEPTION, /WebRTC/);
  assert.match(WEBRTC_EXCEPTION, /your IP address, or what you type into the tile/);
  assert.match(WEBRTC_EXCEPTION, /can’t reach your account, your shelf or your other tiles/);
  assert.match(WEBRTC_EXCEPTION, /Safari to be like Firefox, but haven’t tested it/);
  assert.match(WEBRTC_TESTING, /December 2026/);
  assert.match(PROMISES_FINE_PRINT, /WebRTC, the second exception above/);
  for (const line of [WEBRTC_EXCEPTION, WEBRTC_TESTING, PROMISES_FINE_PRINT]) assert.doesNotMatch(line, /\bsafe\b/i);
});

test('the Messages line says when the button shows, and the page links to the blog post (Oct 23)', () => {
  assert.match(MESSAGES_LINE, /If it sends anything, a Messages button appears on its tab/);
  assert.match(MESSAGES_LINE, /At a table, the Messages button in the table’s bar/);
  assert.equal(BLOG_POST, 'https://thunderbird.cafe/blog/raku/');
});

test("\"You don't need an account\" repeats the sign-in promise word for word (WP11)", () => {
  assert.ok(NO_ACCOUNT_LINE.endsWith(SIGNIN_PROMISE));
  assert.match(NO_ACCOUNT_LINE, /^Browsing, searching, joining a room with a typed name, and playing the tables against the bot need no sign-in\. /);
  assert.match(NO_ACCOUNT_LINE, /bring your rpg\.actor character into games, post tiles from your accounts, heart and comment on tile posts, and vote in polls in articles\.$/);
});

test('the About page says what a game may ask Raku to save (game saves, Nov 19 2026)', () => {
  assert.match(SAVES_LINE, /Cosmic Junkyard: a run/);
  assert.match(SAVES_LINE, /asks first, unless you chose “Always”/);
  assert.match(SAVES_LINE, /never gets your sign-in/);
});
