// About Raku (raku:about; going-public plan, Q134, claude/raku-launch-plan.md): what Raku is, what it keeps in
// this browser, who it talks to and why, how tiles are kept in their box (with the two exceptions: a tile's
// links in a new tab, Q133, and WebRTC in Firefox), and how to report a tile. A page inside a tab, like Your shelf; linked from the
// first screen's last line, the account menu and Discover's right column.
//
// Keep it true: when Raku starts talking to another server, or keeps something new in the browser, this page
// changes in the same commit.

import { SITE, APPROVALS, TAKEDOWNS_PAGE, recordLink, SOURCE_CODE, MADE_BY, BLOG_POST, SIGNIN_PROMISE } from './config.js';
import { accountPageUri } from './address.js';
import { h } from './cards.js';

const outLink = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer' }, text);

/** Who Raku talks to, and why: [who, what]. */
export const TALKS_TO = Object.freeze([
  ["Each tile's own account", "The tile itself, its pictures, the newest tiles of accounts on your shelf, tile posts, hearts and comments on them, votes in polls in articles, and posts you open (their text and pictures). In Dango Blocks: your Atmochi pet and its room, and a picture of the room of whoever’s home you visit. Fetched from the author's own server."],
  ["Bluesky's public servers", 'Moderation labels on accounts, Tile news posts and the Bluesky posts an article embeds, profile pictures, finding accounts by handle, and which accounts have tile posts, hearts, comments and votes (its relay). When you pick a list for a game’s scores (“In port”): your lists, and who is on the one you picked.'],
  ['The servers of people on a list you pick', 'Only for a game with “In port” (Ship, Captain, and Crew), once you’ve picked a list: each person’s saved games of that game, read when you open it. Their servers see a request from your browser, as with any public record.'],
  ['plc.directory', "Finding which server holds an account's data, and, for a signed video, which keys its signer's account listed and when."],
  ['appmosphe.re', 'Only when you search (just the words you typed), the Recent tiles list, and pictures for the picks, Recent tiles and search results.'],
  ['lexicographer.space', 'A coded copy of its hide list, checked here in your browser, so nobody learns which tiles you open.'],
  ['typeahead.waow.tech', 'Handle suggestions while you type a handle in the address box.'],
  // Posts in search (Dec 21 2026, claude/raku-webquilt-reader-plan.md)
  ['pub search (pub-search.waow.tech)', 'Only when you search (just the words you typed, and the filters you chose), to find posts. The posts themselves come from their authors’ own servers.'],
  ['A site whose post link you paste', 'Only when Raku doesn’t know whose site it is yet: its small /.well-known/site.standard.publication file, which names the account.'],
  ['The tile loading server', 'Gives each tile its own address to run on (load.tiles.lexicographer.space).'],
  ["Daisy's relay", 'Only while you play Daisy with someone on another computer.'],
  // Sprite games (claude/raku-sprite-games-plan.md, SG1, SG6)
  ['rpg.actor', 'Only when a game asks for your character while you’re signed in: its Compendium (one package of every rpg.actor character, read again only when it has changed) and your character’s picture. If you’re not in it, your own account’s server instead.'],
  // Rooms (rooms step 1, RR9, owner's wording)
  ['The rooms relay (relay.rooms.thunderbird.cafe)', 'Only while you’re in a room. It introduces the people in the room to each other and passes the room’s messages; it stores nothing.'],
  ['The people in your room', 'Voice, a shared screen and live tiles go straight between your computers, encrypted.'],
  ['Google’s and Cloudflare’s connection helpers', 'Only while you’re in a room, to help computers find a way to reach each other (stun.l.google.com, stun.cloudflare.com). On networks that block direct connections, Cloudflare passes the encrypted call along without being able to read it.'],
]);

/** What a tile says to Raku, and where it shows (Oct 23: the button appears only once a tile sends something). */
export const MESSAGES_LINE = 'A tile can only talk to Raku. If it sends anything, a Messages button appears on its tab and shows what it sent. At a table, the Messages button in the table’s bar shows everything passing between its tiles.';

/** Sprite games (claude/raku-sprite-games-plan.md, SG4, SG8): what a game that asks is handed. */
// Game saves (claude/cosmic-junkyard-v2-plan.md, CJ2-10): what a game may ask Raku to write.
export const SAVES_LINE = 'A game can ask Raku to save a record of its own kind to your account (Cosmic Junkyard: a run). Raku shows what it will save and asks first, unless you chose “Always” for that game; the game never gets your sign-in.';
// (claude/raku-atmochi-sprites-plan.md, AS8: general words, the menu's own name for the choice)
export const GAMES_LINE = 'A tile you play learns which account is playing (its handle) and gets your character while you’re signed in, unless you choose Off under “Character in tiles” in the account menu: then it hears that no one is signed in. Dango Blocks gets your Atmochi pet and its room in the same way.';

// What Raku promises a game (claude/ship-captain-crew-plan.md, SC15, SC32): the fine print behind "Raku blocks this game
// from the network", linked from the list above the game (checked Dec 22 2026: no browser has the policy that would close it).
export const PROMISES_LINE = 'Some games carry a file saying what they ask of Raku and what they promise (Ship, Captain, and Crew is the first shown this way). Raku checks that file, and says above the game what it promises in return.';
export const PROMISES_FINE_PRINT = 'In Firefox, and probably Safari, one way out isn’t closed yet: WebRTC, the second exception above. Ship, Captain, and Crew doesn’t use it.';

/** Play here (Nov 2026): when a tile runs on Discover. */
// "You don't need an account" (since WP11, Nov 2026: one sign-in, tile posts; the promise word for word).
export const NO_ACCOUNT_LINE = `Browsing, searching, joining a room with a typed name, and playing the tables against the bot need no sign-in. ${SIGNIN_PROMISE}`;
// SV7 (claude/webquilt-view-patch-plan.md): the one kind of tile that starts without being asked, and how to stop it.
export const ARTICLE_LINE = 'The exception: in posts made of tiles (articles, such as webquilt posts), a tile that says it only draws itself starts as you scroll to it, without a card, in its own walled-off frame; at most four at once, each stopped when you scroll away. "Start tiles in articles" in the account menu turns this off, and then each waits for Play here. Whether a tile only draws itself is its author\u2019s word.';
export const PLAY_LINE = 'A tile runs only when you open it, or press Play here on a tile post (or, if you turn on Autoplay, when a tile post has been on screen a moment: it is off unless you turn it on, a tile that starts by itself gets the keys only when you click it, and browsers hold back its sound until then); one plays in a post at a time, and it stops when you scroll away from it.';

export const EXCEPTION = 'a tile can open a link in a new tab when you click it, and that link could carry information about what you did in the tile. It’s the same as clicking a link on any web page, so use the same care.';

// WebRTC (claude/tile-watch-blog-notes.md, TB1; tested Dec 2026 from outside, claude/tile-watch-plan.md). Never "safe".
export const WEBRTC_EXCEPTION = 'a tile could use WebRTC, the part of a browser made for voice and video calls, to contact another server. That could share your IP address, or what you type into the tile. It can’t reach your account, your shelf or your other tiles. Firefox doesn’t give hosts like Raku a way to shut this off inside a tile. In Chrome and Edge, Raku jams it shut before the tile starts. We expect Safari to be like Firefox, but haven’t tested it.';
export const WEBRTC_TESTING = 'We tested Firefox in December 2026 and are still testing. As always, don’t type anything private into a tile you don’t trust.';

/** Installing Raku (stage 9, S3): the steps for each kind of browser, [where, how]. */
export const INSTALL_STEPS = Object.freeze([
  ['Chrome or Edge', ' (computer or Android): “Install Raku” in the account menu, or the install icon at the right of the address bar.'],
  ['iPhone or iPad', ': in Safari, Share → Add to Home Screen. The home-screen Raku keeps its own shelf and sign-ins, separate from Safari’s; use Export and Import on Your shelf to bring your shelf across.'],
  ['Safari on a Mac', ': File → Add to Dock.'],
  ['Firefox', ': Raku works fine in a tab; Firefox doesn’t install web apps on computers.'],
]);
export const INSTALL_INTRO = 'Raku can have its own window and icon, like an app. It’s the same Raku, with the same privacy.';
export const INSTALL_KEEPS = 'Installed Raku keeps one small page of its own (the “Raku needs the internet” screen), never tiles or anything you open, and checks for a new version each time it starts.';

export function drawAbout(ctx) {
  const { p, tabs, tab, drawChrome } = ctx;
  p.title = `About ${SITE.name}`;
  p.shownAddress = '';
  p.keep = null;
  p.state = 'ready';
  drawChrome();
  const sect = (title, ...kids) => h('section', { class: 'ab-part' }, h('h2', {}, title), ...kids);
  const madeBy = h('button', { type: 'button', class: 'linkish', onclick: () => tabs.go(tab.id, accountPageUri(MADE_BY)) }, `@${MADE_BY}`);
  p.el.append(h('article', { class: 'about' },
    h('h1', {}, `About ${SITE.name}`),
    h('p', { class: 'lede' }, `${SITE.name} is a browser for web tiles: small pages and apps that people publish to their own atproto accounts. It opens them, keeps the ones you like on your shelf, and finds new ones.`),
    sect("You don't need an account",
      h('p', {}, NO_ACCOUNT_LINE)),
    sect('What stays in this browser',
      h('p', {}, "Raku has no server of its own and no accounts of its own. These are kept in this browser only, and you can clear them by clearing this site's data:"),
      h('ul', {},
        h('li', {}, h('b', {}, 'Your shelf'), ': the tiles and accounts you keep (Export and Import move it to another browser).'),
        h('li', {}, h('b', {}, 'Your last visits'), ' to Following and Recent tiles, for the "New" marks.'),
        h('li', {}, h('b', {}, 'The app you chose'), ' for opening posts, and the accounts you’ve signed in with.'),
        h('li', {}, 'A seat at a Daisy table you’ve joined, for a day.'),
        h('li', {}, h('b', {}, 'A game you’re playing'), ', for a game that asks for it (Ship, Captain, and Crew): today’s until the day ends in Denver, a free one until you start another. Each account has its own.'),
        h('li', {}, 'Whether you folded the line above a game (“Saves one game a day”) down to Raku’s pot.'),
        h('li', {}, h('b', {}, 'The list you picked'), ' for a game’s scores (“In port”), for each account.'),
        h('li', {}, h('b', {}, 'A room you’re in'), ', for that tab only, so a reload brings you back in (for the host, also the host key).'),
        h('li', {}, h('b', {}, 'The name you typed'), ' for rooms, for next time.'),
        h('li', {}, 'The character each of your accounts plays as in tiles (or Off), and the games you chose “Always” for.'),
        h('li', {}, 'Whether your pet comes along in Dango Blocks.'),
        h('li', {}, 'If you install Raku: its “Raku needs the internet” screen, for when there’s no connection.'))),
    sect('Who Raku talks to, and why',
      h('dl', { class: 'ab-who' }, ...TALKS_TO.flatMap(([who, what]) => [h('dt', {}, who), h('dd', {}, what)]))),
    sect('How tiles are kept in their box',
      h('ul', {},
        h('li', {}, 'Every tile runs on its own address, apart from Raku and from other tiles. It can’t read your shelf, your sign-in, or another tile.'),
        h('li', {}, 'A tile can’t reach the internet on its own: no fetching, no pictures from elsewhere, no tracking pixels. What it shows comes from its author’s account. (Two exceptions are below.)'),
        h('li', {}, MESSAGES_LINE),
        h('li', {}, GAMES_LINE),
        h('li', {}, SAVES_LINE),
        h('li', {}, 'Large tiles ask before they load.'),
        h('li', {}, PLAY_LINE),
        h('li', {}, ARTICLE_LINE),
        h('li', {}, 'Raku asks for your microphone only when you unmute in a room, and for your screen only when you choose to share it.')),
      h('div', { class: 'ab-exception' }, h('b', {}, 'Two exceptions:'),
        h('ul', {},
          h('li', {}, h('b', {}, 'Links:'), ` ${EXCEPTION}`),
          h('li', {}, h('b', {}, 'WebRTC, in Firefox:'), ` ${WEBRTC_EXCEPTION} ${WEBRTC_TESTING}`)))),
    h('section', { class: 'ab-part', 'data-part': 'promises' }, h('h2', {}, 'What Raku promises a game'),
      h('p', {}, PROMISES_LINE),
      h('p', {}, h('b', {}, '“Raku blocks this game from the network”:'), ` ${PROMISES_FINE_PRINT}`),
      h('p', {}, 'Which versions of which games Raku has approved, and what it promises each, are in ', outLink(recordLink(`at://${APPROVALS.did}/${APPROVALS.collection}`), 'a public list of records ↗'), '. It’s Raku’s own statement, not proof that Raku keeps its promises.')),
    sect('Install Raku',
      h('p', {}, INSTALL_INTRO),
      h('ul', {}, ...INSTALL_STEPS.map(([where, how]) => h('li', {}, h('b', {}, where), how))),
      h('p', {}, INSTALL_KEEPS)),
    sect('Hidden tiles and reporting',
      h('p', {}, 'Raku hides tiles and accounts on lexicographer.space’s hide list, and accounts that Bluesky’s moderation hides. To report a tile, see ', outLink(TAKEDOWNS_PAGE, 'Reporting and takedowns ↗'), '.')),
    h('p', { class: 'ab-foot' }, `${SITE.name} is made by `, madeBy, '. Its code is public at ', outLink(SOURCE_CODE, SOURCE_CODE.replace(/^https:\/\//, '')), '. ', outLink(BLOG_POST, 'How Raku works, on the blog\u00a0→'))));
}
