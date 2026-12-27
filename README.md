# Raku

A browser for the web tile layer: one static page that works like a small browser whose pages are web
tiles. Tabs of running tiles, an address box, back and forward. Lives at **raku.lexicographer.space**
(GitHub Pages), beside the open tile viewer at lexicographer.space.

Public: search engines are welcome (`public/robots.txt`), and nothing says "(lab)" (`SITE.lab` in
`src/config.js`). It was a hidden lab from Oct 19 2026 until the go-public commit (`claude/raku-launch-plan.md`).

Plans and decisions: `claude/raku-plan.md` in the Web Tile Foundry project.

## Stage 1 (Oct 19 2026): skeleton, plain tabs, basic safety

- **Tabs**: a row of tabs on a computer; on a phone one tile at a time, the address across the top, and a
  bottom toolbar (back, forward, reload, and a tab count that opens the list), each a full thumb-size
  button. Up to 10 open. Background tabs keep running. The open tabs live in the page's own address (after
  `#`), so a reload or a copied link reopens them.
- **The address box** takes `at://…/ing.dasl.masl/…`, lexicographer.space and appmosphe.re tile links
  (`/@handle/rkey`), webtil.es links (`#url=at://…`), Beaver's `tile://<rkey>.<did>/`, and `@handle/rkey`
  (since Nov 2026 also PDSls and Taproot links, profile links, and records that aren't tiles: "Open links" below).
- **The first screen**: the address box and a few picks (`PICKS` in `src/config.js`).
- **Safety** (Raku's address box opens anyone's tile):
  - every request for a tile goes over https to a host that isn't obviously private, with time and size
    limits, no cookies and no referrer (`src/net.js`);
  - a tile's size is read from its record first: above 25 MB Raku asks "Open anyway?", above 500 MB it
    refuses, and no tile may download more than 500 MB in all (`LIMITS`);
  - moderation, as the viewer: a coded copy of lexicographer.space's hide list (hashes only), checked in
    the browser, and Bluesky's own moderation labels (`src/moderation.js`). The list is published by the
    viewer at https://lexicographer.space/hidden-tiles.json (step 1b);
  - the page's security policy (a `<meta>` tag on the built page): scripts and styles only from Raku, frames
    only from the tile loading server;
  - inside another site's frame Raku shows only "Open Raku in its own tab" (`src/frame-guard.js`).
- Tiles run through the shared loading server (`load.tiles.lexicographer.space`, a fresh random name per
  tile), whose worker keeps every tile off the network.

## Stage 2 (Oct 20 2026): the Shelf

- **Your shelf** (the Shelf button, or `raku:shelf`): Raku's bookmarks. Kept accounts in a row (avatar,
  handle, how many tiles), then kept tiles as cards, most recently kept first. Kept only in this browser;
  **Export** saves it as a small file and **Import** adds one (nothing is removed).
- **An account's tiles**: type a handle (`@thunderbird.cafe`, `thunderbird.cafe`) or a DID in the address
  box; suggestions with avatars appear as you type a handle (from typeahead.waow.tech; pasted tile
  addresses are never sent there). Cards, read live from the account's own server, 100 at a time with More; tiles Raku can't run are
  greyed with the reason; hidden tiles aren't listed.
- **The star** at the end of the address box keeps the tile (or, on an account's page, the account) on your
  shelf. Cards open in the same tab (Back returns), or in a new tab from a card's corner.
- The first screen shows the latest few kept tiles under the picks.

## Stage 3 (Oct 20 2026): tables against the bot

- **Seven-Up and Daisy** play in a tab (`raku:table/sevenup`, `raku:table/daisy`; Daisy's bot since stage 5 at `raku:table/daisy/bot`), from the first screen's
  **Tables** row: you at seat 1, the bot (@dicesprite.thunderbird.cafe) at seat 2, no sign-in to play
  (saving: stage 4).
- Each table loads only the pinned versions on Raku's approved list (`TABLES` in `src/config.js`, the same
  pins as the site's): a republished game is refused until the list is updated.
- A small driver per game (`src/tables/sevenup.js`, `daisy.js`) on a shared core (`frames.js`, `pinned.js`,
  `table-page.js`), with each game's own routing rules (`sevenup-relay.js`, `daisy-router.js`, copies).
- **The message panel**: what passes between a table's tiles (and what an ordinary tile asks of Raku).
- A table's own tile opened on its own says so and offers **Play Daisy**; the star keeps a table on your shelf.

## Stage 4 (Oct 20 2026): signing in and saving

Decisions: `claude/raku-stage4-plan.md` (Q35 to Q43). **Since Nov 2026 Raku asks once, for one permission, "Raku":
see "One sign-in, and writing tile posts" below.** The per-game permissions described here are history (the saving,
Always and several accounts still work as written).

- **Browsing and playing never need a sign-in.** Signing in is only for saving match results from the
  tables. Raku's promise, shown beside every sign-in: "Signing in lets raku.lexicographer.space save your
  match results from the tables you play. Each game asks for its own permission the first time you save.
  Raku doesn't touch your posts, likes, follows or anything else." (Widened in step 5b for the lounge.)
- **Where:** "Sign in to save matches" in a table's bar, or Save in a seat while signed out (Raku's prompt
  signs you in first, then asks), or the account button in the top bar (at the right on a computer, beside
  the Raku label on a phone; its menu is a sheet from the bottom there).
- **Permissions per game:** the first sign-in at a table asks for your account plus that game's permission
  set ("Play Seven-Up", "Play Daisy"); the first save at another game adds its set with one short
  Authorize. A sign-in from the account menu asks for the account only. `oauth.json` (written by the build
  from `src/config.js`) lists the most Raku may ask for: `atproto` plus each approved table's set.
- **The save prompt** is Raku's own, drawn over the table, outside the tiles: "Save this match to @x?",
  what will be saved (the record), **Allow once / Always / No**, "Use another account". Only the house's
  result is saved, as the game's own record (`src/tables/sevenup-record.js`, `daisy-record.js`, copies of
  the games' `recordFor` / `checkRecord`), stamped with the pinned house tile, checked first, to your own
  repo with the match id as its key. Your seat in the record is the account you save to.
- **Always** = this game and this account, in this browser. Every save still says "Saved to @x" with a link
  to the record; the account menu lists "Saves without asking" with Turn off.
- **Several accounts**, one current (ticked in the menu); switching to one already signed in needs no
  window. Sign out revokes the sign-in.
- **The sign-in window** opens straight from the click, so running tiles and the match stay as they are.
  When it's blocked: "Try again" or "Sign in in this tab instead" (the tab goes to the account server and
  back; the open tabs come back, other tiles restart, and a match waiting to be saved is kept for the trip
  and the prompt comes back).
- Uses `@atproto/oauth-client-browser` 0.5.8 (as the site and the Foundry), loaded only when needed. On
  this computer (127.0.0.1) the sign-in is a loopback one that needs no `oauth.json`.

## Stage 5 (Oct 21 2026): Daisy across two computers

Decisions: `claude/raku-plan.md` section 15 (Q44 to Q50).

- **One pool of tables with the Daisy page (Q44).** Raku plays the same pinned house through the same relay
  (`wss://relay.daisy.thunderbird.cafe/`, the Fly app `thunderbird-daisy-relay`) with the Daisy page's own
  join message, so a table opened in Raku can be joined from thunderbird.cafe/webtiles/daisy/ and the other
  way round. A Daisy page table link pasted into the address box opens that table in Raku.
- **Daisy's three screens:** `raku:table/daisy` is a small start screen (Q47): **Play the bot** (no
  sign-in, `raku:table/daisy/bot`, as stage 3) and **Open a table**; a table across two computers is
  `raku:table/daisy/<table id>`.
- **Open a table** seats you at seat 1 and gives the link to send: Raku's own address with that table's tab
  (`https://raku.lexicographer.space/#t=raku:table/daisy/<id>&a=0`, Q45). The friend opens it (or pastes it
  into Raku's address box), signs in and takes the other seat.
- **Sitting with someone needs a sign-in (Q46)**, with "Play Daisy" (the set saving already uses): the other
  player sees a real, checked handle, and the relay keeps each seat for an account. Playing the bot still
  needs none. You sit as the current account (the account menu switches it); already signed in with
  "Play Daisy", no window opens.
- **Your seat is kept in this browser for a day** (`raku-daisy-table:<table>:<did>`, with your house's
  secret seed; it never leaves the browser): a reload, a closed tab or **Back to the start** can come back
  to the match. The start screen says "You have a match in progress with @x. **Back to the table**".
  Mid-match, Back to the start asks first ("If you don't come back within 2 minutes, it ends by forfeit").
- The Daisy page's rules, unchanged: the real timers (nudge 1 min, turn 3 min, away 2 min); "full" for a
  third player; "already sits at this table in another browser" (held) for a seated account without the
  seat's game; the house version check (a page running another house: the table doesn't start); the
  reconnecting status and the away countdown.
- **Until the relay seats you**, "Joining the table…" stands where the seats go (the tiles load out of
  sight, so they never show their card pictures); after 5 seconds it says what's likely wrong (on this
  computer: start the stand-in relay; elsewhere: the relay can't be reached) and keeps trying.
- **Saving** at a two-computer table goes to the account sitting there (no "Use another account"), and
  the prompt says anyone can re-check the dice.
- **The lounge** stays on the Daisy page for now (Q48: it comes to Raku next, step 5b). Daisy's coin is
  its own small step after this one (Q49).
- **On this computer:** the stand-in relay (`node scripts/relay-standin.mjs` in
  `C:\thunderbird-cafe\daisy-tiles`, `ws://127.0.0.1:8787/`) is the default; `?relay=wss://relay.daisy.thunderbird.cafe/`
  tries the live relay from `npm run dev` (its origin `http://127.0.0.1:5180` is allowed there), and
  `?timers=short` the short timers. Both only on 127.0.0.1, and the table link carries them to the second
  window. The page policy (`npm run preview`) names only the live relay, so play two computers on `npm run dev`.

## Step 5b (Oct 21 2026): Daisy's lounge in Raku

Decisions: `claude/raku-stage5b-plan.md` (Q51 to Q54).

- **A Lounge on Daisy's start screen**, under the two cards: the same lounge as the Daisy page's (the same
  record, `cafe.thunderbird.daisy.lounge/self`, and the same permission set, "Daisy lounge"), so minglers in
  Raku and on the Daisy page see and invite each other. Turning mingling off in either place deletes the one
  record. Adapted from the site's `src/daisy/lounge.js` (`src/tables/daisy-lounge.js`).
- **"Here" (Q51):** you're in the lounge only while Daisy's start screen is the tab in front and Raku can be
  seen. Another Raku tab, another browser tab or a minimized browser: you quietly leave ("away") and come
  back when the start screen is in front again. (Since 5b-2 you stay connected while away, listening for the
  quiet signal below.)
- **Turning mingling on** shows the explanation first; when this browser hasn't approved "Daisy lounge" it
  opens one window (signed out: your account, "Play Daisy" and "Daisy lounge" together). Then Raku writes the
  lounge record, gets a pass from your account's server (`getServiceAuth`, for the relay's lounge only) and
  enters. "Who else is mingling?", Invite ("Invite sent", "No answer" after a minute), the knock card at
  the bottom of the tab (Play / Not now, a one-minute bar). Play: both tabs go to the new table at their
  seats (no link to send). The same account mingling in two places: the newest wins ("mingling in another
  window", Rejoin).
- **Raku's promise (Q53)** now reads: "Signing in lets raku.lexicographer.space save your match results from
  the tables you play and, if you choose to mingle, let other players see you're in a game's lounge. Each game
  asks for its own permission the first time. Raku doesn't touch your posts, likes, follows or anything else."
  `oauth.json`'s scope adds the lounge set (`include:cafe.thunderbird.daisy.authLounge?aud=…%23daisy_relay`);
  it's only ever asked when you turn mingling on. A later sign-in for a game keeps the lounge permission.
- **The quiet signal (step 5b-2, Q56 to Q59):** while Daisy's tab isn't in front (another Raku tab, another
  browser tab, the browser minimized), Raku tells the relay "away" and stays connected as a listener: not
  listed, can't be invited. When another mingler arrives (or comes back from away), the relay may say
  "someone" (never who; blocks respected; at most once every 5 minutes; nobody already there counts):
  the Daisy tab glows turquoise with ● ("Someone arrived in the Daisy lounge") and Raku's browser icon gets a
  turquoise pip. Both clear when the Daisy tab is in front again. Listening lasts up to 2 hours away. Needs
  the relay with "away" (daisy-relay, Oct 21); the explanation says so on Raku and on the Daisy page.
- **The sign-in dialogs (Q55)**, mingling, sitting at a table and saving: the heading, one short line, the
  handle box (or "Continue as @x") and its button first; the explanation, the permission and Raku's promise
  below it, smaller but always shown.

## Daisy's saved state (Dec 21 2026): a match against the bot, saved to a file and picked up again

- **Saving:** at the bot's table the save button (beside the address box) asks "Just the tile" / "With your progress", as a
  tile's does. The match is saved only between turns: mid-turn "Bank or bust first, then save."; on the bot's turn Raku
  waits. It needs a sign-in: the save is tied to your account. **Saving moves the match into the file:** it ends in that tab
  (Start a new match, or Download the file again), so nobody can play on, lose, and go back to the file.
- **The file** is the house's own tile as a plain `.tile` plus the match so far as its one state block (the house writes it
  and checks it; no secret seed in it). Raku knows such a file by the tile inside: exactly the files of Daisy's pinned house,
  or of one on `TABLES.daisy.earlier` (`src/config.js`). It always plays its own pinned tiles, never the file's copies.
  **When the house is republished, move the one it replaces to `earlier`** so its saves still open, each under its own house.
- **The checkpoint** (`cafe.thunderbird.daisy.checkpoint`, key = the match id): the match, the time and the file's CID,
  public, written before the file is handed over. Only the file it names opens, and once: Carry on marks it picked up
  first, with `swapRecord`, so two devices can't both take it.
- **Opening it** shows a welcome-back card while the house replays every roll and score; Carry on deals fresh dice. Refused
  files say why, calmly. The finished match saves as a normal record marked `resumed`, only to the account it belongs to.
- **On a phone your own tile is on top** at Raku's tables (it was at the bottom).
- Files: `src/tables/daisy-save.js` (the rules, the words, signing in for it), `daisy.js` (the card), `app.js` (the button and
  the opened file). Tests: `test/daisy-save.test.mjs`; in a browser `python3 test/browser/check_daisy_save.py <work>
  <tiles-loading-server> <daisy-tiles>` (about a minute; it starts over when the bot wins too soon; `--break=…`).

## Step 5c (Oct 21 2026): Daisy's coin, and new picks

- **Daisy's coin toss** lives in Daisy's own tiles (`C:\thunderbird-cafe\daisy-tiles`, `player/coin3d.js`
  and `shared/coin.js`): a silver coin with enamelled faces in the players' glazes, tossed on one clock
  on every screen, with a keepsake by the first player's score. Raku needs no code for it, only the new
  pins in `TABLES.daisy` once the new tiles are published (the house version check keeps old and new
  apart).
- **The first screen's picks** (`PICKS` in `src/config.js`): six tiles chosen by the owner, in order, kept
  by DID: gabriellanonino.com's sprite, jackvalinsky.com's glass lantern, justinerickson.me's Moab Red
  Hot, center.for.cybernetic.beauty's Four On The Floor, lowpoly.gg's 3D CSS Saturn, pyxorium.com's
  Roller Coaster. Two rows of three on a computer, one column on a phone. `check_page.py` serves
  stand-ins under the same addresses.

## Stage 6, step 6a (Oct 21 2026): Discover

Plan and decisions: `claude/raku-stage6-plan.md` (Q84 to Q96).

- **Discover** (`raku:discover`), a page inside a tab, opened by the compass button beside the Shelf's (a
  sixth button on the phone toolbar). Three columns on a wide window: the sources on the left, the chosen
  one in the centre with the search box above it, previews of the others on the right (click one to bring
  it to the centre). Narrower: the sources as icons, then no right column; a phone: one column with the
  sources as chips. Nothing on the page runs a tile.
- **Following** (`raku:discover/following`): the newest tiles of the accounts kept on your shelf, all mixed,
  newest first, "New" on tiles since your last visit (remembered in this browser). Asked of each account's
  own server, four at a time, kept five minutes; hidden accounts and tiles left out.
- **Search** (`raku:search/<words>`): Enter on words in the address box (a word with a dot is tried as a
  handle first; when there's no such account, a button offers the search), or the box on Discover. First
  "Already in Raku" (your shelf, Following, the picks), matched here in the browser; then appmosphe.re,
  asked only for the words, only on Enter. Raku reads just the tile addresses from appmosphe.re's answer
  and looks each tile up itself, through the usual moderation.
- **Tile news** (`raku:discover/news`): drawn and checked, but off until step 6b fills in `FEED` in
  `src/config.js` (on this computer `?feed=at://…/app.bsky.feed.generator/…` shows any feed). Posts are drawn
  by Raku as plain text and pictures (`src/posts.js`, `src/post-card.js`): links go through the link
  message, a link to a tile opens it in Raku, mentions open that account's tiles, pictures only from
  Bluesky's picture server, Bluesky's labels followed (hidden, a content warning, blurred pictures). A post
  that links to a tile (its link card, or a link in its text) shows a tile card that opens the tile in Raku.
  A reply is drawn like the Bluesky app does in a feed (Q97): the thread's first post, the post it answers
  ("More replies in between" when posts were skipped), then the reply, joined by a line, with "Open thread in
  <app>"; every post in it is checked like any other ("Post not available" when deleted, blocked or hidden),
  and a post already drawn isn't drawn again further down. The thread comes with the feed's own answer
  (`reply: { root, parent }`), so nothing more is fetched.
- **The link message** (`src/link-message.js`): before anything opens outside Raku, Raku shows the site,
  the full address, what's asking and "Only continue if you trust this site"; Open makes a new window with
  no opener and no referrer. A post's address typed in the box opens it this way (posts open outside Raku
  for now), in the app chosen for posts (`POST_APPS`; Bluesky by default, the setting comes in step 6b).
- **Raku's link card** (Q93): `public/card.png` (1200 × 630) is the picture when someone shares Raku's address;
  the Open Graph and Twitter-card tags are written into the page's head by `vite.config.js` from `CARD` /
  `cardTags()` in `src/config.js` (so the address stays named in one place). `public/banner.png` (1280 × 720)
  is a tile-style banner for places that list apps beside tiles. Check the card in Bluesky's composer after
  the push (paste the address into a new post).

## Stage 6, step 6b (Oct 21 2026): Tile news on, "Open in"

- **Tile news is on** for everyone: `FEED` in `src/config.js` is the "Web Tiles" feed
  (`at://did:plc:6vxjigxrqizmbo56gojxico3/app.bsky.feed.generator/Web-Tiles`, made with Graze), so it's
  Discover's first source.
- **The first screen** shows a Tile news row after the picks: the latest three posts (a "reply" mark on
  replies); each, and More, opens Tile news on Discover. Hidden when the feed can't be read.
- **"Open in" (Q98):** a post's link message carries "Open in [Bluesky ▾]" (Bluesky, Blacksky, mu); switching
  updates the address shown and every "Open post in …" on the page, and is remembered in this browser
  (`raku-post-app`). Ordinary links have no choice.
- **An emptied search box leaves search (Q99):** clearing Discover's search box (its × or Enter on an empty
  box), or Enter on an empty address box while on a search page, goes back to Discover and drops "Search
  results" from the sources. Searches you ran still come back with Back.

## Stage 6c, step 1 (Oct 22 2026): Recent tiles

Plan and decisions: `claude/raku-stage6c-plan.md` (Q106 to Q111).

- **Recent tiles** (`raku:discover/recent`, a clock in the sources, between Tile news and Following): the newest
  tiles on the network, as appmosphe.re lists them (`GET https://appmosphe.re/api/tiles?page=N`, 30 a page,
  newest first by each tile's `createdAt`), in appmosphe.re's own order, with More for the next page and
  "That's every tile appmosphe.re lists." after the last. Cards only: a card opens the tile's latest version
  from its author's own server, as everywhere else.
- **What a card shows:** the tile's first screenshot (else its icon, drawn whole), name, description, "by
  @handle" and how long ago it was made. Pictures come only from appmosphe.re's own copies (`/img/`), drawn as
  ordinary pictures straight from appmosphe.re, with no referrer (its `/img/` answers carry no CORS header, so a
  page can't download them to check them like the other card pictures; a picture drawn this way can't run
  anything). The page policy allows pictures from `https://appmosphe.re` for this.
- **Moderation:** tiles on the coded hide list (or whole accounts on it) are left out; each author's Bluesky
  account is checked in one request per 25 authors (`getProfiles`): a hiding label leaves out all their tiles,
  an adult or graphic label blurs their pictures. The handle shown is the one Bluesky checked (else the
  account's DID).
- **"New"** on tiles made since your last visit to Recent tiles, as in Following. The last visits (Following's
  and Recent tiles') now live in one entry on this device, `raku-marks` (`src/marks.js`, the one door to them;
  Following's older `raku-following-seen` moves in by itself). They stay on this device even when your shelf
  moves to your account later (Q111).
- Tiles already loaded in Recent tiles count in search's "Already in Raku".
- **Repeats collapse** (Oct 30 2026, `claude/raku-recent-repeats.md`, Q145 to Q148): the same account, name and
  description again (spaces tidied, capitals ignored; only tiles with a real name) is the same tile again, as when
  an account publishes a status snapshot every half hour. One card shows, the newest, with a quiet line under it,
  "+23 earlier versions", which opens the account's page. Older copies on later pages (More) add to that count. A
  page thinned by repeats fills itself from the next pages (until 12 new cards, three more pages at most:
  `RECENT.fillCards`, `fillPages`). The right column's Recent tiles shows repeats once too. Everything else is as
  before (`createCollapser`, `repeatKey` in `src/recent.js`).

## Stage 6c, Tile news fix (Oct 22 2026): one card per thread

- When the feed holds several replies from one thread, Tile news showed the thread's first post again for each
  (Q123). Now the newest card of a thread stays; later replies in the same thread aren't drawn again but counted
  on that card: "+1 more reply in this thread", which opens the thread's first post through the link message.
  A reply that arrives after More counts on the same card. The first screen's Tile news row and Discover's
  preview show one item per thread too. (`groupThreads` in `src/posts.js`.)

## Tile news: hand-picked posts (Oct 24 2026)

- Graze's manual add stops at posts about four weeks old, so older posts worth keeping in Tile news are listed
  in `NEWS_PINS` in `src/config.js` (at:// addresses by DID, oldest first). Raku reads them once with the feed
  (`app.bsky.feed.getPosts`, 25 to a request) and mixes them in by date: each page of the feed gets the ones
  dated between its oldest post and the previous page's, and the feed's last page gets all the older ones, so
  most sit after the feed's own posts, reached by scrolling. They're checked like feed posts (Bluesky's labels,
  the hide list), shown once if the feed has them too, and a deleted one drops out. They go with the real feed
  only, not a `?feed=` stand-in. If they can't be read, the feed shows without them and they're tried again.
  To add one: its at:// address in `NEWS_PINS` (the running list with notes is kept in the project docs).
- **No More button in Tile news (Oct 25):** the next batch loads by itself when you scroll near the bottom
  (an IntersectionObserver on a line under the list; it checks again after each batch, so a tall window fills
  up). "Loading more posts…" while it reads; a batch that fails says so at the bottom with Try again; at the
  end, "That's everything in Tile news." A browser without IntersectionObserver still gets More.

## Stage 6c, step 2 (Oct 22 2026): Make a tile

- **Make a tile** (`raku:discover/make`, a brush): set apart at the bottom of Discover's sources (an icon when
  narrow, the last chip on a phone), a page in Discover's centre listing tile makers in two groups (Q113):
  "No code needed" (ATMOSYNTH, Treeline, Web Tile Foundry) and "From your own files" (appmosphe.re publish),
  alphabetical inside each. Each card: a drawn mark (a letter in a glaze colour; no logos, Q118), the name,
  the site, one line on what it makes and how, and Open (the site in a new tab, no opener; Raku's own list, so
  no link message). A sentence on what a tile is and "New to tiles?" (dasl.ing) at the top. The list is
  `MAKE` in `src/config.js`.

## Faster picks, Northsky (Oct 22 2026)

Plan and decisions: `claude/raku-launch-plan.md` (Q128 to Q130).

- **The first screen's picks** draw their banners from appmosphe.re's copies (`https://appmosphe.re/img/<DID>/<CID>`,
  an ordinary picture, no referrer) instead of downloading them in full from six authors' servers; when
  appmosphe.re has no copy, the picture comes from the author's server as before. Search results that
  appmosphe.re itself gave do the same. **Your shelf, an account's tiles, Following, posts' tile cards and
  "Already in Raku" still load from the authors' servers**, so appmosphe.re never learns what you keep (Q129).
- **appmosphe.re's stand-in (Dec 20 2026):** when appmosphe.re couldn't copy a picture (Bluesky's servers answer
  `getBlob` with a redirect since about Dec 14), its `/img/` address still answers with a small grey picture outline
  (an SVG with no size; header `x-appmosphere-image: missing (PDS answered 307)`). A copy that loads no larger than
  `RECENT.standin` (300 x 150) is taken for it and the picture comes from the author's server instead; copies stay
  hidden until checked (`looksLikeStandin` in `src/cards.js`). Recent tiles' cards and Discover's Recent preview, which
  take their pictures straight from appmosphe.re's list, find the author's server from the copy's address only then
  (`copyFallback` in `src/discover.js`). Checks: `python3 test/browser/check_standin.py <work folder>` (the real stand-in
  saved in `test/fixtures/appmosphere-standin.txt`), and `check_discover.py` (Pebble Garden's copy is the stand-in).
- **Northsky** joins "Open in" for posts (`northsky.app`).

## Baked picks (Nov 2026): the first screen at once

Plan and decisions: `claude/raku-baked-picks-plan.md` (BP1 to BP3).

- **The first screen's picks are baked in:** `npm run bake-picks` (`scripts/bake-picks.mjs`), run directly in
  `C:\thunderbird-cafe\raku` on your computer, reads each pick in `PICKS` from its author's server (Raku's own careful
  lookups, the handle checked both ways), saves a 640 px WebP copy of its banner as `public/picks/<record key>.webp`, and
  writes `src/picks.baked.js` (name, description, checked handle, banner). If a pick can't be read, nothing is written;
  copies of picks no longer in `PICKS` are removed. It needs `sharp` (a development tool only:
  `npm install --save-dev sharp`).
- **The card draws at once** from those files (`pickCard` in `src/app.js`, `src/picks.js`), then checks quietly: the
  moderation check (a pick hidden since the bake is removed), the record (a changed name or description swapped in; a
  changed banner replaced by appmosphe.re's copy of the new one, else the author's file). A record that can't be read
  leaves the baked card as it is; a baked file that's missing falls back to appmosphe.re's copy of the baked banner. A
  pick with no baked copy loads as before.
- **Bake again whenever `PICKS` changes.** `test/picks.test.mjs` fails while `PICKS` and the bake disagree ("PICKS changed
  since the last bake: run npm run bake-picks"), and the deploy runs the tests first, so a stale bake never goes live
  (BP3). Changes the authors make to the same six tiles need no new bake: the quiet check picks them up.
- **The Tile news row holds its place** (NR1, NR2): its heading, More and three faint placeholder rows show at once
  (no animation; marked busy for screen readers); the posts take their place, or "No tile news just now" when the feed
  is empty or can't be read. Every item keeps room for two lines of text, so nothing below moves.

## The About page (Oct 22 2026)

Plan and decisions: `claude/raku-launch-plan.md` (Q133, Q134).

- **About Raku** (`raku:about`, `src/about-page.js`): what Raku is, that browsing needs no sign-in, what stays in
  this browser, who Raku talks to and why, how tiles are kept in their box, and how to report a tile. Linked from
  the first screen's last line, the account menu's last row and Discover's right column. **Keep it true:** when
  Raku starts talking to another server or keeps something new in the browser, change the page in the same
  commit (`test/about.test.mjs` checks the servers named in `config.js` appear on it).
- **New windows from tiles:** a tile can open a link in a new tab when you click it, and that link could carry
  information about what you did in the tile; Raku allows this, as every other tile host does (`TILE_POPUPS` in
  `src/config.js`, decided Oct 22), and says so on the About page.
- **Oct 23 2026:** the page's last line links to the blog post about Raku (`BLOG_POST` in `src/config.js`,
  https://thunderbird.cafe/blog/raku/), and the Messages line now says when the button shows: on a tile's tab only
  once the tile sends something; at a table, always, in the table's bar (`MESSAGES_LINE`).

## szzt on Make a tile (Oct 22 2026)

- **szzt** (burrito.space's drag-and-drop publisher, a testbed for the web tile specs; burrito.space agreed Oct 22)
  joins "From your own files" after appmosphe.re publish: "Drag and drop a page, a folder or a .zip, see it run in
  the preview panel, then publish. A testbed for the web tile specs." A lowercase "s" on turquoise; glazes are now
  reused as makers are added, as long as neighbours in a group differ.

## Atmochi on Make a tile (Nov 26 2026)

- **Atmochi** (atmochi.pet, Ari Gonzalez's virtual pet app) joins "No code needed", first by the alphabet: "Hatch a
  virtual pet that snacks on your atproto activity: posts, scrobbles, games, RSVPs, starred repos. "Share as a Web
  Tile" turns its room into a tile that keeps up as your pet grows." An "A" like ATMOSYNTH's, in a new soft pink glaze
  (`.mk-pink`, written out like the other marks).

## Icons for other sites (Oct 22 2026)

- (Redrawn in stage 9: the favicon is now the pot alone, the Apple icon the pot on charcoal, larger.)
- Besides `public/icon.svg` (browsers' tabs), Raku now has `public/favicon.ico` (16, 32 and 48 px),
  `public/favicon-32.png` and `public/apple-touch-icon.png` (180 px, on the bar's charcoal), all drawn from the same
  pot and linked from `index.html`. Sites that show other sites' icons (Bluesky's profile links, link previews,
  search results) usually want a PNG or `/favicon.ico` and skip SVG. They're also the start for stage 9's app icons.

## Stage 9 (Oct 29 2026): an installable web app

Plan and decisions: `claude/raku-stage9-plan.md` (S1 to S5). Raku can be installed (Chrome and Edge on computers
and Android; Add to Home Screen on an iPhone; Add to Dock in Safari on a Mac) and opens in its own window.

- `public/manifest.webmanifest`: the name, its own window (`standalone`), a mid-tone theme colour (between the light and
  dark looks, since Nov 2026; the page's own `theme-color` lines take over once it opens), `/` as start and
  scope, and the app icons: `icon-192.png` and `icon-512.png` (the pot on the rounded charcoal tile) and
  `icon-maskable-192.png` / `-512.png` (full-bleed charcoal, the pot inside Android's safe zone). The icon sheet's
  T2. `apple-touch-icon.png` is T2 too.
- The favicon (`icon.svg`, `favicon.ico`, `favicon-32.png`) is now the pot alone on transparency, enlarged, with a
  thin charcoal outline and both cracks (the sheet's B); `RAKU_ICON` in `src/icons.js` (the signal pip) is the same
  drawing, which `test/app.test.mjs` checks.
- `public/sw.js`, registered only when Raku runs installed (`src/app-shell.js`). **Its one job: with no connection,
  open `public/offline.html` ("Raku needs the internet", Try now, carries on by itself when back online) instead of
  the browser's error page.** That page is all it keeps. It answers only navigations to Raku's own address, and
  even those go to the network first (asking for a fresh copy, so an installed Raku starts on the newest version).
  Everything else is never touched: tiles, account servers, Bluesky, appmosphe.re, the hide list, Raku's own files
  and `version.json`; relays are WebSockets, which service workers never see. The page policy says
  `worker-src 'self'`.
- The update rule (`src/app-shell.js`): `npm run build` writes the build's id (the commit on GitHub) into the page and
  into `/version.json`. On start, a newer version reloads Raku once (never in a loop); while Raku is open it looks
  again when the window comes back into view (at most every ten minutes) and once an hour, and shows only a note:
  "A new version of Raku is ready. Your tabs come back after a reload, but tiles and games that are running start
  over." with Reload and ×. Nothing is ever reloaded under a running game, tile or call. `npm run dev` checks
  nothing and registers nothing.
- **The tabs in the title bar** (S7): in Chrome and Edge on a computer, installed Raku asks for "window controls
  overlay" (`display_override` in the manifest). While the window's title bar is folded away (the browser's own
  button switches), `src/app-shell.js` puts the class `wco` on the page and the tab row becomes the title bar: it
  keeps to the area the browser gives (`env(titlebar-area-*)`, clear of the window's buttons), and the window moves
  by dragging the Raku label, the space beside the tabs or the grip after + (always at least 40 px, tabs never
  cover it); tabs, + and × still click. Everywhere else the ordinary window.
- **The pot beside the Raku label** (S8), everywhere the label shows (18 px on a computer, 16 px beside the small
  label on a phone; on a phone the address box is about 20 px narrower for it). The same drawing as the favicon
  (`RAKU_ICON_URL`); in the title-bar mode it's part of the handle.
- "Install Raku: its own window and icon" in the account menu, above About, when the browser offers installing
  (Chrome and Edge) and Raku isn't already installed; the About page has an Install Raku section with the steps for
  each browser (and the iPhone's separate shelf: use Export and Import).

## Rooms, step 1 (Oct 29 2026): a room as a tab

Plan and decisions: `claude/raku-rooms-plan.md` (RR1 to RR10, FS1). Rooms (voice, one shared screen, and tiles
opened for everyone, for small meetups among friends) come from the Rooms lab:

- **The room's code is rooms-lab's**, taken as a package pinned to a GitHub tag (`package.json`:
  `"rooms-lab": "github:pyxorium/rooms-lab#v0.14.0"`; 0.11.1, Oct 29: the host's plainer house line, "House rules: when a
  guest asks for something, you decide."; 0.12.0: Expand, below; 0.13.0: the call bar and the floating room window, below;
  0.14.0: the host page's own talk with tiles, for building together, below), not copied. The Rooms lab page on thunderbird.cafe retired once this passed
  its two-computer test (Oct 29): it now says "Rooms have moved to Raku", and the rooms relay lets in only Raku. Updating rooms = a new tag in rooms-lab, the new
  tag here, `npm install`. `test/rooms.test.mjs` checks that Raku's own names for the room's servers
  (`ROOMS` in `src/config.js`: the relay, the "Rooms" permission set (since Nov 2026 inside "Raku"), the connection helpers, the pinned house tile)
  are still rooms-lab's.
- **A room is a tab**, `raku:room` (`src/room-tab.js`): the Rooms card in the first screen's "Tables and rooms" row
  opens it (New room, or paste an invite). The room code never goes into Raku's address: this browser tab keeps it
  (sessionStorage `raku-room`, and the room's own `rooms-lab-host:<code>` for the host key), so a copied Raku link
  never lets anyone in. After a reload the tab says "You were in room … Rejoin?" (one click: browsers won't play
  other people's voices without one); closing the window or the browser tab forgets the room. Invite links are
  Raku's own (`https://raku.lexicographer.space/#r=…`, the host link adds `&k=…`); opening one gives that room's
  join screen and Raku takes the code out of its address. The lab page's invite links work too (in the address box
  and the join screen's paste box) while it's still up.
- **Joining**: signed in to Raku, "Join as @handle ✓" (or "or type a name instead"); the first time an account joins
  a room, Raku asks for the **"Rooms"** permission (`cafe.thunderbird.rooms.authJoin`, a pass for the rooms relay
  only) in a small window, then one more press to go in. Signed out: "Sign in to show your handle" or a typed name
  (shown "(unverified)", can't start with "@"). did:web accounts are told rooms can't show their handle yet. Signing
  in or out from the account menu redraws the join screen.
- **One room at a time**: opening another room while in one brings the room's tab to the front and asks "You're in
  a room with Nick and Robin. Leave it and join this one?" [Leave and join] [Stay]. While you're in a room its tab
  stays a room: an address typed there opens in a new tab, and Back, Forward and Reload say to leave the room
  first. Closing the room's tab leaves the room. Other tabs keep the call going (their controls are in the room
  tab until the call bar, step 4).
- The house tile and tiles opened for everyone run through Raku's own tile loader (the house pinned by its record
  CID); the room keeps the lab's look (`room.css`), without the lab's heading and footer. The page policy names the
  rooms relay (`wss://relay.rooms.thunderbird.cafe`). On this computer `?roomsRelay=ws://…` picks another relay.
- The words: the first screen's shorter opening line (FS1) and "Tables and rooms" (RR5), the sign-in promise
  (RR8), the About page's rooms lines (RR9).

## Rooms, step 3: Expand (rooms-lab 0.12.0)

Decisions: `claude/raku-rooms-step3.md` (RR15 to RR21). **Expand** (on the staged tile's card, or in the stage's bar
for a shared screen) is each person's own view: the room's stage fills Raku's tab area and the rest of the room folds
into one slim room bar (what's on, the people, Mute, Full screen, Back to the room; at the bottom on a phone). The
room does that (rooms-lab); Raku gives it the area (`expandArea`: the tab area, `main.stage`) and, while the room tab
in front is expanded (`onExpand`, `showExpanded` in `src/app.js`), folds its own rows away: **in the installed
window the address row** (the tabs stay in the title bar), **on a phone the top bar and the toolbar**. A browser tab
on a computer keeps Raku's top bar (its tabs live there). Another tab in front brings everything back; closing the
room tab, or leaving, too.

## Rooms, step 4: the call bar and the floating room window (rooms-lab 0.13.0)

Decisions: `claude/raku-rooms-step4.md` (RR23 to RR32). While you're in a room and another Raku tab is in front, **the
call bar** shows under the address row (on a phone, just above the toolbar): what's on, or what needs you (a guest's
request for the host, with Allow / Deny; "Choose what to share…" when someone asks for your screen; "You're sharing
your screen · Stop"), the people, Mute, Pop out, Back to the room, and Leave (End room for the host), which asks in
place: "Leave? Yes · No". It folds (on a phone into a round chip at the right edge) and opens again by itself when
something new needs you. **The room's tab** shows the call's marker in place of its dot (a mic, a ring while anyone
talks, crossed while you're muted, a dot when something needs you); a click on the marker folds or unfolds the call
bar and leaves you on your tab. On a phone the room's row in the tabs sheet shows the marker. **Pop out** (Chrome and
Edge on computers) opens the floating room window, on top of every program: someone else's shared screen as a
picture, compact otherwise; while it's open the call bar is one line, "The room is in its own window · Bring it
back". The room, the bar and the window are rooms-lab's (`call-ui.js`); Raku places the bar (`showCall` in
`src/app.js`, `.call-slot`), draws the markers (`roomMarker`), and brings the room's tab forward for "Back to the
room" (`onBackToRoom`, `src/room-tab.js`).

## Open links (Nov 2026): any AT URI, and pasted links

Decisions: `claude/raku-open-links-plan.md` (OL1 to OL6). Read-only; the sign-in promise is unchanged. **The address
box** also takes links that carry an AT URI, read back to it and taken as if it had been typed: PDSls
(`https://pdsls.dev/at://…`, `https://pds.ls/at://…`), Taproot (`https://atproto.at/uri/at://…`) and webtil.es links
to anything, not only tiles. A profile link on its own (`https://bsky.app/profile/<handle or DID>`, any app's)
opens the account's tiles, like `at://<handle>`. **A record or collection that isn't a tile or a post**
(`at://<account>/<collection>/<rkey>`, `at://<account>/<collection>`) opens the link message instead of the old
error: "Raku doesn't show <collection> records yet." (for a collection, "… This opens the list of them."), with an
**Open in** menu of explorers (PDSls by default, Taproot), remembered in this browser apart from the posts menu
(`RECORD_APPS`, `RECORD_APP_KEY`, `explorerLink` in `src/config.js`). The explorer is given the account's DID (looked up for a
handle). The tab stays where it was, as for a post; these addresses never become a tab's address (`opensOutside` in
`src/address.js`). `at://<account>/ing.dasl.masl` still opens the account's tiles.

## Renderer tiles (Nov 2026): places in a tab

Decisions: `claude/raku-renderer-tiles-plan.md` (RT1 to RT10). Read-only; the sign-in promise is unchanged. **A record
whose kind has a renderer** opens in a tab instead of the link message, shown by a **renderer tile**: a tile written
to show records of that kind. The list is `RENDERERS` in `src/config.js` (`rendererFor`, `pinnedRenderers`): one
renderer per collection, pinned by its record CID like a table's tiles, loaded by the same pinned loader
(`src/tables/pinned.js`), so Raku runs exactly the checked version and refuses a changed one ("…has changed since Raku was
set up to use it"). The first is **Places** for `cafe.thunderbird.way.place` (e.g. `at://pyxorium.com/cafe.thunderbird.way.place/maze`),
published from `C:\thunderbird-cafe\renderer-tiles` (`node scripts/publish.mjs --place`, which prints the address and CID
for `RENDERERS`; the renderers lived in maze-tiles until Nov 20 2026). Until its `uri` and `cid` are filled in, places keep opening the link message.

- **How the record reaches the tile:** the tiles spec's data protocol, tp-data (`/.well-known/web-tiles/data.js`,
  which the loading server already serves). Raku reads the record from its author's server (`resolver.record`), starts
  the renderer, and answers its `tiles-protocol-up-data-ready` with one `tiles-protocol-down-data-payload`:
  `{ uri, cid, did, handle, collection, rkey, value }`, the record as stored, the same shape for every kind
  (`src/renderers.js`). Every "ready" is answered (a reloaded tile asks again); the handle goes along once it checks
  out both ways, or after 1.5 s without it. Since Nov 9 the loading server's `data.js` keeps that first payload after
  `listen()` (the context) and replays a copy to handlers a tile adds later, with one console warning; answers to a
  tile's own requests aren't replayed (`claude/raku-data-replay-plan.md`; the patch note is at the end of
  `tiles-loading-server\public\data.js`). Renderers should still add their handler before `listen()`.
- **The one thing a renderer may ask:** `{ open: "at://…" }` (`tiles-protocol-up-data-payload`), opened as if typed:
  a tile, an account or a record with a renderer in a **new tab**; a record or collection with no renderer, or a post,
  in the link message. `at://` only, at most 600 characters, and requests within a second of the last from the same
  tab are ignored (`RENDER` in config.js). Nothing it sends can write anywhere.
- **The tab:** titled with the record's own `name` (else its key); the address box shows the record's address (the
  checked handle once known); no star (the shelf keeps tiles and accounts) and no Messages button; **Open in ▾** beside
  the address box shows the record in an explorer (PDSls, Taproot), sharing the link message's remembered choice.
  A `#t=` link or a reload brings the tab back (`opensHere` in `src/address.js`). Accounts hidden by Raku's moderation
  aren't shown ("This account's records aren't shown in Raku."). A whole collection still opens the link message.
- **Signposts (Nov 6)**, the second renderer, for `cafe.thunderbird.way.signpost` (where one exit of a tile leads; e.g.
  `at://thunderbird.cafe/cafe.thunderbird.way.signpost/winter-forest.slide`), published with `node scripts/publish.mjs
  --signpost` in `C:\thunderbird-cafe\renderer-tiles`. Until its pin is filled in, signposts keep opening the link message.
  It also asks Raku to **read records for it** (the plan's "The signpost renderer", SR2 and SR6), so it can show names:
  `{ get: "at://…" }`, answered with `{ got, record }` (the same shape) or `{ got, error }` (`not-allowed`, `too-many`,
  `hidden`, `not-found`). Only a single record **named in the record the renderer was given, exactly as written there,
  or in that record's own account**; at most 20 per load (`RENDER.getMax`); hidden accounts and tiles refused
  (`getTarget`, `createGetBudget` in `src/renderers.js`; `answerGet` in `src/app.js`). Read-only, like the rest.
- **Pictures for renderers (Places' tile card, claude/raku-places-card-plan.md, PC1 to PC6):** Places asks for the tile
  record behind a place with `{ get }`, then for its banner: `{ picture: "<blob cid>", from: "at://…" }`, answered with
  `{ gotPicture, from, type, bytes }` (an `ArrayBuffer`, which the tile shows as a `blob:` picture) or `{ gotPicture,
  from, error }` (`not-allowed`, `too-many`, `too-big`, `not-a-picture`, `not-found`). Only a blob **listed in a record
  already handed to that renderer in this load** (the record it was given, or one a `{ get }` sent back, by the address
  it was sent with); fetched from that record's account's own server as a tab's icon is; a PNG, JPEG, WebP or GIF by
  its bytes (no SVG), at most 1 MB (`RENDER.pictureMaxBytes`); counted against the same 20 per load as `{ get }`
  (`readPictureRequest`, `pictureSource`, `PICTURE_TYPES` in `src/renderers.js`; `answerPicture` in `src/app.js`).
- **Songs for renderers (Tracks, Nov 15; claude/mixtape-3c-track-renderer-notes.md, R3c-1 to R3c-9):** the third
  renderer, **Tracks**, plays a song record, ours (`cafe.thunderbird.audio.track`, from the Foundry's importer) or
  plyr.fm's (`fm.plyr.track`): one tile pinned for both kinds, published with `node scripts/publish.mjs --track` in
  `C:\thunderbird-cafe\renderer-tiles`. Since Nov 20 it has a fifth look, Aurora, drawn with WebGL inside the tile. Until its pin is filled in, songs keep opening the link message. When the listener
  presses Play it asks for the song: `{ audio: "<blob cid>", from: "at://…" }`; while Raku downloads it, it sends
  `{ audioProgress, from, received, total }` (at most every 250 ms, `RENDER.progressMs`), then `{ gotAudio, from, type,
  bytes }` (an `ArrayBuffer`, handed over, not copied; the tile plays it from a `blob:` address) or `{ gotAudio, from,
  error }` (`not-allowed`, `too-many`, `too-big`, `not-audio`, `changed`, `not-found`). Only **the `audioBlob` of the
  record it was given**, by the address it was sent with (not a record a `{ get }` sent back, and no other file);
  fetched from that record's account's own server, never kept (it can be large); at most 100 MB
  (`RENDER.audioMaxBytes`; Bluesky's own limit is 50 MB a file), declared or counted; an MP3, WebM, Ogg, FLAC, WAV or
  M4A **by its bytes** (the server's label isn't trusted: Bluesky labels our Opus WebM `video/webm`); **its CID
  checked** against the record (`changed` otherwise); at most 3 per load (`RENDER.audioMax`), a separate allowance from
  `{ get }` and `{ picture }`; given up after 20 minutes (`RENDER.audioMs`) (`readAudioRequest`, `audioSource`,
  `sniffAudio`, `createAudioBudget`, `createProgress` in `src/renderers.js`; `answerAudio` in `src/app.js`;
  `fetchLimited`'s `onProgress` in `src/net.js`).
- Unit tests: `test/renderers.test.mjs`. Browser: `test/browser/check_renderer.py` (below).

## Ways (Nov 2026): carrying travellers between tiles

Decisions: `claude/raku-ways-plan.md` (RW1 to RW8). Read-only; the sign-in promise is unchanged. Raku is now a **host**
for tiles with ways (a `/ways.json` among their files: the Escher maze, Winter Forest; the format is
`claude/escher-maze-ways-plan.md`, M21 to M24), as the travel pages at `https://thunderbird.cafe/way/<tile>/<exit>`
are. Rules in `src/ways.js`; the host in `src/app.js` (`hostWays`, `fromWayTile`, `leaveBy`, `openWay`).

- **The messages** (`tiles-protocol-up-way-payload` / `tiles-protocol-down-way-payload`, v 1): a tile's `hello` is
  answered with `status` (each exit `open` or `dormant`, from its signpost, read while the tile loads); `arrive` is
  sent when the tile was reached by a way (the signpost's entrance) or by Back (the portal you left by); on `leave`
  Raku reads that exit's signpost. A tile opened by its own address gets a host but no arrival (the maze starts in its
  Courtyard with the obelisk glowing; Winter Forest, ways-only, keeps its postcard).
- **The same tab follows the traveller** (RW1): one place runs at a time. The tab's address becomes **the way just
  taken** (RW2), `raku:way/<account>/<signpost>`, e.g. `raku:way/thunderbird.cafe/winter-forest.slide`; a reload or a
  `#t=` link replays that leg (reads the signpost now). Its title is the place's name.
- **Anyone's ways** (RW3): any account's signposts, places and tiles, read from their authors' own servers; a hidden
  account or tile is a way that's blocked; a place opens exactly the version it points at (its `cid`), else blocked.
- **The screen between places** (RW4): the destination's banner, dimmed, behind its name and "by @handle" (a calm
  colour without one); it fades once the place says hello, but stays at least about 1.5 s from the moment you step
  through (RW9, `WAYS.minScreenMs` in config.js), and the place gets the keys again once it has gone. **Pick a door** on it when a way leads
  to several places, with **Stay here** on the way out of a place (Back on a way opened by its address).
  **The way is blocked.** (a dormant or unreadable signpost, a hidden or changed destination): back at that portal.
- **Back and Forward** step along the trail: each leg keeps its door beside its address in the tab's history
  (`stateAt` in `src/tabs.js`, this visit only), so Back lands at the portal you left by, Forward arrives as you did.
  Reload on a way reads its signpost again.
- **A signpost's "Go to"** (the Signposts renderer, RW5) takes that way in a new tab, to the destination chosen,
  arriving at its entrance (`signpostGoTo`). A place's own address still shows only its postcard.
- **Rooms** are left out (RW6): a tile on a room's stage gets no host.
- **The keys** (RW10, for every tile, not only ways): a tile or renderer that opens in the tab in front gets the keys
  once its page is in (`KEYS_AFTER_MS` in config.js; `focusIfFront` in app.js), however it got there: the address box,
  a card, Back and Forward, a reload; never one in a background tab, and never taken from someone typing in Raku's own
  boxes or using its menus and dialogs meanwhile.
- **Test signposts** (RW8), on 127.0.0.1 only, as the travel page's: `?sign=<signpost key>:<place key>[@<account>]/<entrance>`
  (several destinations with commas; nothing after the colon is dormant) treats that signpost as filled; a dashed
  "test signposts" mark shows beside the address box. E.g. `http://127.0.0.1:5180/?sign=winter-forest.wardrobe:maze@pyxorium.com/obelisk`.
  A block world as a destination (round 9): a tilde before its record key, e.g. `?sign=<world key>.gate-1:~<world key>@pyxorium.com/gate-2`.
  The live Raku ignores it.
- Unit tests: `test/ways.test.mjs`. Browser: `test/browser/check_ways.py` (below).

## Tile posts (Nov 2026): Discover → Tile posts

Decisions: `claude/tile-posts-notes.md` (TP1 to TP11); the plan, `claude/tile-posts-plan.md` (stage 3). Read-only;
the sign-in promise is unchanged. A **tile post** is a record of the kind `cafe.thunderbird.tile.post` in its
author's own account: a tile (by address and exact version, a strongRef), some optional text (up to 300 characters),
an optional `alt`, a time. The lexicon and a small script that writes them live in `pyxorium/tile-posts`. Bluesky
doesn't show them (TP1); Raku does, under **Discover → Tile posts** (`raku:discover/posts`), after Tile news.

- **Whose posts** (TP11): everyone's. Bluesky's relay (`TILE_POSTS.relay` in config.js) says which accounts hold tile
  posts (`com.atproto.sync.listReposByCollection`, 100 a request, up to 500 accounts); the owner's accounts
  (`TILE_POSTS.always`) and the accounts on your shelf are always read too. If the relay doesn't answer, those are
  shown with a quiet "Couldn't reach the network just now, showing accounts you know."
- **Reading:** each account's newest ten posts from its own server, four accounts at a time, kept five minutes
  (Refresh looks again). Newest first by `createdAt` (or the record key's time when that's missing or far in the
  future). A record that doesn't name an `ing.dasl.masl` record by DID and CID is left out; longer text is cut.
- **The hide list:** a hidden account's posts don't show (its server isn't even asked), and neither does a post whose
  tile, or the tile's account, is hidden.
- **Drawing** (TP10): the author (avatar, name, checked handle), the time, the text, then the tile's card (banner,
  name, description, "by @handle": the same card Raku uses elsewhere). The banner's description for screen readers is
  the post's `alt`, or the tile's own description (TP8). Tapping the card opens the tile in the tab; its corner button
  in a new tab. A tile that's gone, or whose record no longer matches the version the post names, shows
  "This tile can't be shown." under the text. Nothing runs on the page.
- **Empty:** "No tile posts yet.", with a line on how to make one (the repo).
- Code: `src/tile-posts.js` (no DOM), drawn in `src/discover.js` (`drawTilePosts`, `tilePostCard`, and its preview in
  the right column). Unit tests: `test/tile-posts.test.mjs`. Browser: `test/browser/check_posts.py` (below).

### Play here (Nov 2026): a tile post's tile running in its post

Decisions: `claude/raku-play-here-plan.md` (PH1 to PH8; mockup `claude/raku-play-here-mockup.html`). A tile post's
card has a **Play here** button on its banner: the tile loads in place of the banner, through the same loading server,
frame and sandbox as a tab (`playInPost` in `src/app.js`, beside `startTile`). Nothing on Discover runs until asked.

- **One at a time** (PH1): playing another stops the one running. The card's words still open the tile in this tab,
  and its corner button in a new tab.
- **What stops it** (PH2): its ×, another tile starting, leaving Tile posts (another page in the tab, Refresh, or the
  tab closed: the pane's `dispose`), or `PLAY_HERE.awayMs` (3 s) fully out of view; a brief scroll doesn't. Stopping
  brings the banner back; the tile's state is lost ("Open in a tab" keeps it).
- **Large tiles** (PH3): the same rule as tabs: over 25 MB, "This tile is large (60 MB). Play anyway?" in the post
  (once per visit, shared with tabs' "Open anyway"); over 500 MB, "This tile is too large to open", no Play.
- **The keys** (PH4, PH8): the tile gets them at once (as RW10), with a turquoise ring while it has them and "Keys go
  to the tile" for `PLAY_HERE.hintMs` (2.5 s); a click elsewhere gives them back to the page.
- **Ways** (PH5): a tile with ways is answered (its exits' status); a way that leads nowhere keeps the traveller at
  that portal, "The way is blocked." Stepping through a portal that leads somewhere travels inside the post (round C,
  below; until then it opened the way in a new tab). A tile in a post sends Raku nothing else that's answered or shown.
- **The phone** (PH6): the card stays a column, the tile 16:9 at the post's full width; touches on it go to the tile.
- **Tile posts only** (PH7). Discover's right column and the About page say when a tile runs.
- The rules: `src/play-here.js` (no DOM); config `PLAY_HERE`. Unit tests: `test/play-here.test.mjs`. Browser:
  `test/browser/check_posts.py` (below).

### Round C (Nov 2026): expand a tile post's tile, and travel inside the post

Decisions: `claude/raku-expand-plan.md` (EX1 to EX8, and D; mockup `claude/raku-expand-mockup.html`).

- **Expand** (EX1, EX2): a playing tile has an expand button in its corner (left of the × and the new-tab button). It
  opens the tile **in place** to fill Raku's window, over Raku's own bars, on a dark backdrop: the slot holding the tile
  is pinned (`position: fixed`) and moved, never moved in the page (which would reload the tile), so what you were
  doing carries on, bigger. The bar: the tile's name and author, New tab, **Full screen** (the browser's own, where it
  allows it: not an iPhone), ×. The tile gets the keys (with the ring); while expanded it never stops for being out of
  view; another Raku tab coming to the front shrinks it back (and it stops a few seconds later, as before). In the
  installed window with its title bar folded away, the bar's buttons keep clear of the window's own (…, minimise,
  maximise, close: the browser's title-bar area, `env(titlebar-area-*)`, with `--wco-right` from `watchTitleBar` in
  `src/app-shell.js` where that isn't given, measured again on every resize), and the bar moves the window.
- **Getting back out** (EX5): ×; Escape (when the keys are Raku's: keys pressed in a tile never reach Raku); **Back**
  (the phone's gesture, the browser's button): expanding adds one step to the browser's history, so Back closes it
  rather than leaving Raku. Raku's own address is kept as it is.
- **How it moves** (EX4, EX8): `PLAY_HERE.expand` (window), `expandMs` (400), `expandEase` (linear): the live tile is
  pinned at the stage at once and shown through a clip that opens from the post's box (closing, the reverse), so it
  isn't redrawn at every size. Chosen by the owner with the real maze (Nov 8), after trying grow (a little stutter),
  window and banner with a test switch that has since been removed. With reduced motion (the system's setting), a
  plain fade.
- **Travel inside the post** (D, EX6): stepping through a portal reads its signpost as a tab does; a small tile expands
  first, and the trip happens in the expanded view: the screen between places, **Pick a door** with Stay here, a large
  place's question ("Go anyway?"), the next place started in the same slot, arriving at the door's entrance. The bar
  then says "Now in · by @…" with **Back to …** (arriving at the portal left by). Anything in the way (hidden, changed
  since its place was pointed at it, too large, won't load): back at that portal, "The way is blocked."
- **Shrunk back after a trip** (EX7): it stays where it went, with a line on the card, "Now in: Winter Forest, by @…",
  and Back to …; the new-tab buttons open the way taken (`raku:way/…`); stopping it brings the post's own banner back,
  ready from the start.
- Code: `src/expand-view.js` (the expanded view and how it moves), `playCard` in `src/discover.js`, `playInPost`,
  `runInPost`, `leavePost`, `travelTo`, `backInPost` and the history step in `src/app.js`; the rules (`expandMotion`,
  `clipInset`, `wayPlan`, `createTrail`, `tabFor`) in `src/play-here.js`. Unit tests: `test/play-here.test.mjs`.
  Browser: `test/browser/check_posts.py`.

### Autoplay (Nov 2026): tile posts' tiles starting by themselves, if you turn it on

Decisions: `claude/raku-expand-plan.md`, "After C" (AU1 to AU6, and the sound test).

- **Off by default** (AU1), remembered in this browser (`AUTOPLAY.key`, `raku-autoplay`). **The switch** (AU5): in
  Tile posts' header beside Refresh, and a line in the account menu (signed in or not); the same choice.
- **When** (AU2): a tile post's tile starts once about two-thirds of it is on screen (`AUTOPLAY.share`) and has stayed
  so a moment (`settleMs`, 1 s): scrolling quickly past starts nothing. It stops as Play here does (3 s out of view).
  One at a time: the newest to qualify takes over, but never from a tile you started or clicked yourself, or one
  expanded. A tile you stopped with its × doesn't start again by itself while you stay on the page; when a tile stops,
  one already showing may start.
- **Before you touch it** (AU3): it takes no keys, and browsers hold back its sound (tried in Edge, Nov 8: a framed
  tile like Raku's is held silent until clicked inside). A label stays at its bottom left, "Click to play with keys
  and sound" ("Tap…" after a touch), until it's clicked or tapped; then the keys and the ring. Expanding it gives it
  the keys too.
- **Big tiles** (AU4): over 25 MB never start by themselves; they keep Play here and its question.
- **Reduced motion** (AU6): doesn't turn it off (you turned it on); expanding still fades.
- Code: `createAutoplaySetting`, `createAutoplayWatch`, `autoplaySize` in `src/play-here.js`; `autoplayFor` and
  `playCard` in `src/discover.js`; the quiet start (`quiet`) in `playInPost`, `src/app.js`; the menu row and
  `switchButton` in `src/account-menu.js`. Unit tests: `test/play-here.test.mjs`. Browser: `test/browser/check_posts.py`.

### Song posts (Nov 2026): a song in a tile post, played by Tracks

Decisions: `claude/mixtape-3c-track-renderer-notes.md`, "Part B: song posts" (PB1 to PB6; mockup
`claude/raku-song-posts-mockup.html`).

- **The record** (PB2): a tile post may carry `record`, a strongRef to the record it's about when that isn't a tile
  itself: for now a song (`cafe.thunderbird.audio.track`, or plyr.fm's `fm.plyr.track`). Its `tile` is then the
  renderer that plays it (Tracks, as pinned in `RENDERERS`). `buildPostRecord` refuses a `record` that isn't a song.
- **In Tile posts** (PB3): the song's card: its title, the band, where, when and how long; "Shared by @…" (with
  "Uploaded through plyr.fm · " before it for plyr.fm songs); in the slot, the title and words beside Tracks' jukebox.
  Hidden accounts' songs are left out, as hidden tiles are; a song that's gone says "This song can't be shown."
- **Play here** (PB4): runs the pinned Tracks in the post's slot, handed that song (`player.playRecord`,
  `playRecordInPost` in `src/app.js`); nothing of the song is fetched until ▶. The slot is short, so Tracks shows
  its compact layout (under 360 px tall: two selects, Credits, the strip); Expand gives it Raku's window and its full
  page, the same Tracks, never reloaded. Escape, Stop and the rest work as for tiles.
- **Post on a song's tab** (PB1): the Post button shows on a song's tab when the song belongs to one of your signed-in
  accounts; the post box says "Post this song", shows the song's line with Tracks' icon, and writes `tile` (Tracks)
  and `record` (the song's exact version).
- Code: `songOf`, `songRefOf`, `SONG_KINDS` in `src/tile-posts.js`; `buildPostRecord` in `src/tile-post-write.js`;
  `openForSong` in `src/post-box.js`; `tilePostCard`, `playCard` and `readySong` in `src/discover.js`. Unit tests:
  `test/tile-posts.test.mjs`, `test/tile-post-write.test.mjs`. Browser: `test/browser/check_renderer.py` (6e).

## One sign-in, and writing tile posts (Nov 2026)

Decisions: `claude/raku-write-posts-plan.md` (WP1 to WP13; the mockup `claude/raku-write-posts-mockup.html`).

- **One sign-in for everything (WP3 to WP7).** Every sign-in asks for `atproto include:cafe.thunderbird.authRaku`
  (`RAKU_SCOPE` in `src/config.js`): one permission set, titled **"Raku"** on the account server's approval screen
  ("Lets Raku save your match results, show you in rooms and game lounges, and post tiles from your account. Nothing
  else in your account is changed."). It covers the records Raku writes (`cafe.thunderbird.sevenup.match`,
  `cafe.thunderbird.daisy.match`, `cafe.thunderbird.daisy.lounge`, `cafe.thunderbird.tile.post`) and the passes it
  asks for (`cafe.thunderbird.daisy.lounge.enter`, `cafe.thunderbird.rooms.join`, any audience: Raku still asks for
  each pass addressed to the exact relay). No more per-game, lounge or Rooms windows. The set lives in this repo:
  `lexicons/cafe.thunderbird.authRaku.json`, published from thunderbird.cafe by `scripts/publish-lexicons.mjs`
  (`node scripts/publish-lexicons.mjs --dry-run`, then without; the app password from `$env:BSKY_APP_PASSWORD`;
  `lexicons-published.json` keeps what was published); the Wix TXT record `_lexicon` (at thunderbird.cafe's top)
  names its home. `test/publish-lexicons.test.mjs` checks the set lists exactly what `config.js` writes and asks for.
- **Reading a grant:** `readGrant` in `src/config.js` reads every form a server writes, including the grouped form
  Bluesky hands back (`repo?collection=…&collection=…`, `rpc?lxm=…&aud=*`, found in the probe, Nov 8 2026);
  `coversTable`, `coversLounge`, `coversRooms`, `coversPosts` and `coversRaku` all follow from it. A grant missing
  something (refused, or older) asks for "Raku" again from the click.
- **The sign-in address changed** (WP5): `client-metadata.json` (it was `oauth.json`; the build writes it from
  `SIGNIN.clientId`), so every sign-in made before asks again once.
- **The promise** (WP11): "Signing in lets Raku save your match results, show you in rooms and game lounges, and post
  tiles from your accounts. It asks once, for all of these. Raku doesn't touch your Bluesky posts, likes, follows or
  anything else." (the account menu, the sign-in dialogs, the About page).
- **Post on a tile's tab (WP8 A, WP1):** beside the address box, only when the tile belongs to one of the accounts
  signed in on this browser (the icon alone on a phone). **Write a post** in Tile posts' header (WP8 C): signed out,
  "Sign in to post" first; then your signed-in accounts' tiles, newest first, by account, hidden ones left out.
- **The post box (WP9):** the tile, Your words (300, counted by graphemes), More (alt text, the tile's description as
  the hint; a language box), **From** (any of your signed-in accounts, starting on the tile's own, WP2), **Post to
  Raku**. The record is the lexicon's (the tile's exact version, a TID key, `validate: false`), read back from the
  account's server. After posting (WP10) you stay where you are: "Posted to Tile posts.", the address, See it in Tile
  posts (a new tab), Close; the post shows in Tile posts at once. A failed write keeps your words; a failed read-back
  says "It may still have been posted; look in Tile posts before trying again."
- Who can post which tile lives in Raku's buttons: a record can't show that two accounts are one person's, so Tile
  posts shows every valid post, whatever tool wrote it (the hide list handles abuse).
- Code: `src/tile-post-write.js` (no DOM: the record, writing, reading back, your tiles), `src/post-box.js` (the box
  and Write a post), `src/tile-posts.js` (`add`: a post written here shows at once). Unit tests:
  `test/tile-post-write.test.mjs`, `test/auth.test.mjs`, `test/publish-lexicons.test.mjs`. Browser:
  `test/browser/check_write.py` (below).

## A page for each tile post, Copy link and Share (Nov 2026)

`claude/raku-post-links-plan.md` (SL1 to SL8). No new records, lexicons or permissions.
- **A tile post's own page (SL1, SL5):** at the post's own AT URI, `at://<did or handle>/cafe.thunderbird.tile.post/<rkey>`,
  typed, pasted, in a `#t=` link, or a PDSls / Taproot link to the post. A small heading, "Tile post", with **All tile
  posts** beside it (someone arriving by a shared link has no Back), then the post's card as Tile posts draws it, with
  Play here, expand and Autoplay. The tab: "@handle's post" (SL7). The whole collection (no key) still opens the link
  message. A post's page counts as one of Raku's own pages (the Discover, Shelf and About buttons stay in the tab).
- **When it can't be shown (SL6):** deleted: "There's no tile post at that address (it may have been deleted)." (tab
  "No such post"); its author or its tile hidden: "This tile post isn't shown in Raku." and Reporting and takedowns
  (tab "Not shown"; the hidden account's server isn't asked); its tile gone or changed: the card with "This tile can't
  be shown.", as in the list; the server unreachable: a note with Try again.
- **On every post card (SL2, SL3):** the time opens the post's page in this tab (Back returns; a middle click, a new
  tab), and a **Share** button (a curved arrow) opens a small menu: **Open post** (not on the page itself), **Copy
  link** (`https://raku.lexicographer.space/#t=<the post's AT URI, encoded>&a=0`: that one post, never the other open
  tabs; "Link copied"; a refused clipboard shows the link to copy by hand), and **Share via…** only where the browser
  has a share sheet (Edge and Chrome on Windows, phones): the title "@handle's tile post", the post's words, the link
  (SL8). One menu open at a time; Escape, Tab or a click outside closes it; the arrow keys move through it.
- Code: `src/address.js` (kind `tile-post`, `tilePostUri`, `shareLink`), `src/post-share.js` (the menu, `shareData`),
  `src/discover.js` (`drawTilePostPage`; `tilePostCard` with `own`), `src/app.js` (the tab, `ownPage`), `src/icons.js`
  (`share`, `link`). Unit tests: `test/post-links.test.mjs`. Browser: `test/browser/check_post_links.py` (below).

## Hearts on tile posts (Nov 2026)

`claude/raku-hearts-plan.md` (HT1 to HT15; the approved mockup `claude/raku-hearts-mockup.html`).
- **The record:** `cafe.thunderbird.tile.like` (the lexicon in pyxorium/tile-posts), Bluesky's like shape: `subject` (a
  strongRef to the tile post) and `createdAt`, in the hearting account's own repo; un-hearting deletes it. Raku's one
  permission, "Raku" (`lexicons/cafe.thunderbird.authRaku.json`), includes it since Nov 2026: publish the lexicon from
  pyxorium/tile-posts and this set (`node scripts/publish-lexicons.mjs`) before pushing Raku.
- **The row** under every tile post (the list and a post's page; not Tile news): Bluesky-family slots as wide as the
  tile card: comment (the speech bubble since Dec 2026, below) and a spare slot (empty) and the heart in a left group of
  65% (`HEARTS.left`), Share at the right edge, its menu opening leftward.
- **The heart:** an outline with its count (no number at zero, none until counted), yours filled in the accent with a
  small pop; it shows at once and saves in the background, the last choice only; a failed save puts it back with
  "Couldn't save your heart. Try again." The current account hearts; you can heart your own posts.
- **Signed out:** the counts show; a heart opens "Sign in to heart", and once signed in the heart is given. A sign-in
  from before hearts gets "Sign in again to heart" at its first heart (`coversHearts`). Signing in in this tab comes
  back and gives the heart (`keepForReturn`, kind `heart`).
- **Counting, Raku's own way:** the relay lists the accounts with hearts, each one's hearts are read from its own
  server, one pass counts every post (distinct accounts; hidden accounts left out and not read); the posts never wait
  for it; kept five minutes, Refresh reads again; your own hearts are read straight from your server.
- Code: `src/hearts.js` (reading, counting, saving; no DOM), `src/heart-row.js` (the row and the heart),
  `src/heart-signin.js` (the two panels), `src/config.js` (`HEARTS`, `coversHearts`, `PERMISSION_LINE`, the promise),
  `src/discover.js` (the card's row; counting after the posts), `src/app.js` (wiring; the return after signing in),
  `src/icons.js` (`heart`). Unit tests: `test/hearts.test.mjs`. Browser: `test/browser/check_hearts.py` (below).

## Comments on tile posts (Dec 2026)

`claude/raku-comments-plan.md` (CM1 to CM9; the approved mockup `C:\thunderbird-cafe\docs\raku-comments-mockup.html`).
- **The record:** `cafe.thunderbird.tile.comment` (the lexicon in pyxorium/tile-posts): `subject` (a strongRef to the
  tile post), `text` (plain, 300 characters), `createdAt`, optional `langs`, in the commenter's own repo; deleting it
  takes the comment back. Raku's one permission, "Raku", includes it since Dec 2026: publish the lexicon from
  pyxorium/tile-posts and this set (`node scripts/publish-lexicons.mjs`) before pushing Raku.
- **The speech bubble** in every tile post's row (the first slot), with its count (no number at zero, none until
  counted). On Tile posts it opens the post's page and goes down to the box (a short glow, the cursor in the box); on the
  page it goes down to the box.
- **Under a post's page:** "Comments" and the count; a flat list, oldest first (no replies yet); the first 20, then "Show
  more comments"; each row the avatar, name, @handle · time, the words (plain text); the name opens their tiles in Raku;
  "No comments yet." / "Reading comments…". Comments belong to the post, so a post whose tile was revised keeps them.
- **Writing one** (the current account): "Comment as @handle", the counter (graphemes, 0 / 300), "Post comment" (off
  while empty or over 300; Ctrl+Enter posts too). It shows at once, faded with "Posting…", and saves in the background;
  a failure takes it back out, keeps the words and says so. Signed out: a dashed panel, "Sign in to comment", then the
  box with the cursor in it. A sign-in from before comments gets "Sign in again to comment" when posting
  (`coversComments`), then the kept words are posted. Signing in in this tab comes back to the post and posts them
  (`keepForReturn`, kind `comment`, with the words).
- **Deleting your own** (only the writer can): ⋯ → Delete comment → "Delete this comment? It's removed from your account."
  [Delete] [Cancel]; the count drops; a failure says "Couldn't delete your comment. Try again." under it.
- **Reading, as hearts:** the relay lists the accounts with comments, each one's comments are read from its own server,
  one pass groups every post's comments (hidden accounts left out and not read; comments on anything but a tile post
  ignored); kept five minutes, Refresh reads again; your own are read straight from your server and merged in by address.
- **Not this round:** replies, links in comments, notifications, the post's author hiding comments, comments on Tile news.
- Code: `src/comments.js` (reading, grouping, posting, deleting; no DOM), `src/comment-list.js` (the section under a
  post's page), `src/heart-row.js` (the bubble), `src/heart-signin.js` (the panels, worded for hearts or comments),
  `src/config.js` (`COMMENTS`, `coversComments`, the words), `src/discover.js` (the section; reading beside the hearts),
  `src/app.js` (wiring; the return after signing in), `src/icons.js` (`comment`, `more`, `bin`). Unit tests:
  `test/comments.test.mjs`. Browser: `test/browser/check_comments.py` (below).

## Webquilt posts (Dec 2026): posts made of tiles

`claude/raku-webquilt-reader-plan.md` (WQ1 to WQ11). webquilting.net (Chuck Dries) writes posts whose content is
`ing.webquilt.content`: a tree of blocks, where every block that isn't text names a "patch", a web tile pinned by
`{uri, cid}`. Raku reads those posts as it reads tiles, and draws them its own way.
- **What opens (WQ1 to WQ3):** `at://…/site.standard.document/…` when its content is webquilt's, and
  `at://…/ing.webquilt.note/…` and `…/ing.webquilt.reply/…`, each in its own tab (kinds `quilt-post`); a post's web
  address, `https://sites.webquilting.net/@<handle>/<slug>` (kind `quilt-link`), found by the document's `path` in the
  handle's records, no page read, the box then showing its `at://` address. A standard.site document made with
  something else is read too since Dec 21 2026 (next section); one with no blocks or text Raku knows gets a small card.
- **Drawn as text nodes and pictures, never the record's `html` (a blob, never fetched) or `css`:** paragraphs,
  headings, quotes, lists, code, rules; bold, italic, code, strikethrough; links through the link message (an address
  Raku opens, such as a tile or another webquilt post, opens here); mentions open the account's tiles.
- **Patches (WQ5, WQ7):** Image and Embed are webquilt.ing's own (each has more than one version, so they're told by
  author, name and settings). Image: the photo downloaded from the author's server, its CID and kind checked from the
  bytes, a `blob:` picture; over 5 MB, or with data saver on, behind "Show photo (… MB)". Embed: a card with "Open ↗"
  through the link message; a page on thunderbird.cafe (WQ12, `WEBQUILT.playHosts`, also the page policy's only extra
  `frame-src`) gets "Play here" too: the page in a walled-off frame at the post's height (scripts, its own site, new
  windows; nothing that moves Raku's page; no camera, microphone or full screen; no referrer), "Stop" for the card.
- **Web Tile blocks (WQ13):** webquilt's Web Tile patch names a tile by its `at://` address (optionally pinned to a
  record CID). Raku shows it as a tile post shows its tile (`playCard`, exported from `src/discover.js`): the banner, the
  name and author, "Play here" in the post through Raku's own loader, the new-tab arrow; the post's title and caption
  under it. Checked against the hide list first; a pinned version that's no longer the tile's says so and doesn't play.
  No Autoplay here. Other patches' cards show the patch tile's own icon. Any other patch: the same card with the patch tile's name, "Raku can't draw
  this block yet", "See it on the post's site".
- **Patches that show themselves (Dec 19, claude/webquilt-view-patch-plan.md, VP4, VP5):** a webquilt patch (any
  author's) whose manifest says `"surfaces": ["view"]` under `ing.webquilt.patch` (a working name) and has a page gets the
  tile card with "Play here", as a Web Tile block; only the exact version the post pins, and the hide list first. Played,
  its data-ready is answered in webquilting's own shapes (`@webquilting/patch-kit` 0.4.0, `wq: 0`): `init` with the
  block's `attrs`, the patch's `attributes` schema, `surface: "view"` and `ui.colorScheme` (Raku's light or dark), then a
  `media` message for each picture its settings name, fetched from the post author's own server, a picture kind, its
  bytes checked against its CID (`WEBQUILT.viewPictures`, `viewBytes`). Nothing it sends is answered. The patch draws
  itself in its own frame; nothing of its HTML reaches Raku's page. Patches without the word keep the card.
  First one: the badge flipper (`C:\thunderbird-cafe\badge-flipper-patch`).
- **Seamless patches, tiles in articles (Dec 20, round 2, claude/webquilt-view-patch-plan.md, SV1 to SV7):** a view
  patch whose `ing.webquilt.patch.tier` is `static` sits in the article with no card: a see-through frame of its own
  (`runSeam` in `app.js`, outside the one-at-a-time player), started when the block scrolls into view and stopped once
  it has been fully out of view a few seconds (its height kept; back in view it starts again), at most four at once on a
  page (a fifth shows its card meanwhile). Its `init` also carries `theme`: Raku's colours under webquilting's theme
  names (`--wq-color-bg`, `-text`, `-accent`, `-accent-fg`, `-muted`, `-border`, `-surface`, from `WEBQUILT.theme`,
  read as the current look has them). The frame follows the height the patch reports, `{ wq: 0, type: "size", height }`,
  within 160 to 1200; none within 4 s: the manifest's `sizing.height`, else 420. A page that won't load: the card. The
  frame's colour scheme is `light` in both looks (the loader's page and the patch name none; a mismatch makes browsers
  paint the frame opaque). `theme` and `size` are working names, Chuck's to name. **"Start tiles in articles"** (the
  account menu, under Autoplay; `ARTICLE_TILES`, on unless turned off) switches it off: then each waits for Play here in
  its card. Interactive (`frame`) view patches and Web Tile blocks keep the card. The About page and Discover say these
  are the exception to "nothing runs until you ask".
- **The Article Poll: voting in an article (Dec 20, round 3, claude/webquilt-view-patch-plan.md, PP1 to PP12):**
  thunderbird.cafe's poll patch (`C:\thunderbird-cafe\article-poll-patch`) puts a question and two to six choices in
  an article. It can't save anything; Raku saves each vote in the reader's own account as a `cafe.thunderbird.tile.vote`
  record (the lexicon in pyxorium/tile-posts; in the "Raku" set) and counts everyone's (`src/votes.js`, as hearts: the
  relay, then each voter's own server; hidden accounts left out and not read; each account once, its newest vote; only
  votes whose fingerprint matches the poll as it stands). A vote names the article by address (no version), the poll's
  place among the article's Article Polls (webquilting's blocks have no lasting id), the fingerprint of its question,
  explanation and choices, and the choice; one per account per poll, through its record key. **Only that patch, as
  published by thunderbird.cafe (`VOTES.author`, its manifest's name), and only the version the post pins, may vote**
  (`articlePoll`); it sits in the article like a seamless patch whatever its tier (under "Start tiles in articles"); a
  copy under another account keeps the card, and nothing it sends is saved. Talk (`wq: 0`, working names): after
  `init`, Raku sends `{ type: "counts", counts, yours, closed, signedIn, failed? }`, again whenever they change; the poll
  sends `{ type: "vote", choice }` (a choice, or `null` to take it back), shown at once and saved in the background, the
  last choice only. Signed out: "Sign in to vote", and the vote goes through after; a sign-in from before votes: "Sign
  in again to vote" (`createVoteSignIn`); signing in in this tab keeps the vote (kind `vote`) and casts it when the
  poll draws again. The block's Closed switch: the final counts, nothing saved. Unit tests: `test/votes.test.mjs`.
  Browser: `python3 test/browser/check_article_poll.py <work folder> <tiles-loading-server folder>`.
- **Around it (WQ4, WQ8, WQ9):** Raku's own look; the title, author, the date in the reader's own time zone, "See it on
  its site"; the tab named by the title, or "Note by @handle" / "Reply by @handle"; a reply's "Open what it answers". A
  hidden author hides the post; adult labels (the account's or the post's own) blur its photos; a patch tile on the
  hide list turns only its block into "This block isn't shown."; a content warning veils the post.
- **Later:** reactions and replies under a post, read only (round 2, WQ10); the site's icon in the tab; a source tile's `query` mode (`data` for patches like the Photo wave).
- Code: `src/webquilt.js` (reading records, blocks, facets, patches, the address rule; no DOM), `src/quilt-page.js` (the
  page), `src/address.js` (`quilt-post`, `quilt-link`), `src/config.js` (`WEBQUILT`), `src/app.js` (the tab), `src/style.css`
  (`.wq-*`). Unit tests: `test/webquilt.test.mjs`, from the real records in `test/fixtures/webquilt/`. Browser:
  `python3 test/browser/check_webquilt.py <work folder>` (bundles Raku itself; stand-in servers; screens only);
  `python3 test/browser/check_view_patch.py <work folder> <tiles-loading-server folder>` (the badge flipper's own files
  from `test/fixtures/badge-flipper/`, version 3, played in a post through the loader replica, port 80: seamless, the
  fallbacks, four at once, the switch, and the card when it's off).

## Any standard.site post, and posts in search (Dec 2026)

`claude/raku-webquilt-reader-plan.md`, "Next: reading any standard.site post" (owner, Dec 21 2026). Raku reads any
standard.site post, not just webquilt's, and plays the tiles in it by its own rule. `src/standard.js` (no DOM) reads the
posts into the nodes `src/quilt-page.js` already draws, finds posts from web links, and asks pub search.
- **Leaflet posts** (`content.$type: pub.leaflet.content`): text with its facets (bold, italic, code, strikethrough,
  links, mentions; underline and highlight dropped), headers, block quotes, code, maths as code, rules, lists (nested),
  pictures (from the author's server, checked as webquilt photos are), buttons as links, web pages and frames as the
  Embed card (Play here only on `WEBQUILT.playHosts`), and embedded Bluesky posts as Raku's own post cards (all of a
  post's read in one `getPosts`, checked as Tile news posts are). Later pages follow a rule. Leaflet writes each post
  twice; Raku reads the `site.standard.document` copy (the current one).
- **Plain-text posts** (only `textContent`: Sequoia, pckt, Offprint, GreenGale): paragraphs (line breaks kept), light
  markdown (headings, rules, quotes, lists, code fences, links, bold, italic, code), HTML character references read,
  backslash escapes kept; front matter, MDX `import`/`export` lines, component tags and Hugo shortcodes left out. Bare
  `https://` and `at://` addresses become links (a full stop after one left outside).
- **Tiles in posts:** a line that is only a tile's `at://` address (or a component tag holding one, e.g.
  `<WebTile uri="at://…/ing.dasl.masl/…" />`; a Leaflet text block that is only one) plays that tile, by Raku's rule,
  not the post's: a tile that says it only draws itself (a view patch, tier static) is drawn as a view patch, so it starts
  in the article while "Start tiles in articles" is on; any other tile gets the card with Play here. The hide list first.
  The blog's cleaner (`pyxorium.github.io`, `scripts/clean_mdx_for_atproto.mjs`) now writes such lines.
- **WhiteWind** (its own collection, markdown): a card, "Raku doesn't read WhiteWind posts yet", Open on its site.
- **Web links (kind `pub-link`):** a Leaflet (`*.leaflet.pub`), pckt, Offprint or GreenGale site, the owner's blog
  (`thunderbird.cafe/blog/…`, nothing else on that site), a WhiteWind link, or a site Raku knows; a Standard Reader link
  (`standard-reader.app/a/<did>/<rkey>`) is the document itself. Whose site: the link (WhiteWind), the sites Raku knows
  (`STANDARD.knownSites`, plus every site pub search's results name, kept in this browser), else the site's own
  `/.well-known/site.standard.publication` (when it lets Raku read it; Leaflet's custom domains don't). Then the record
  by its key (Leaflet's links hold it) or by its `path` (a trailing slash is the same post). The box then shows its
  `at://` address. Any other link keeps today's behaviour.
- **Search, two sides:** a Tiles / Posts switch at the top of search results (remembered in this browser). Tiles is
  as before. Posts asks pub search (`PUB_SEARCH`, https://pub-search.waow.tech, Nate's open search engine for
  standard.site writing; its CORS lets a page ask it): hybrid mode, the words only; a platform filter, and "Tagged
  webtiles" (keyword mode by tag). Results as article rows (title, author, platform, date, the snippet), each opening
  the post in Raku's reader; publications left out; more as you scroll (More). Both sides are asked on Enter, so the
  other side shows its count, and an empty side points across ("No tiles for this, but 5+ posts"). Hybrid search
  always finds something (its semantic half), so an empty Posts side is rare.
- **Search, round 2 (Dec 21 2026; pub search's own syntax, its docs/search-syntax.md):** words match any of them (the
  last as a beginning), "quoted phrases" match exactly, `@handle` (or `@did`) picks an author, shown as a "By @handle ×"
  chip that can be taken off. A date row, Any time / Past week / Past month / Past year, sends pub search's `since`
  (`PUB_SEARCH.ranges`). A date, a quote or a tag means keyword mode (the only one that reads them), and a quiet line
  says so. "Newest first" re-orders only the posts loaded so far (pub search has no date sort; its tooltip says so).
  No AND or NOT: pub search doesn't offer them. Filters don't change the count on the switch.
- **Search help (Dec 26 2026):** the box says "Search tiles and standard.site posts" ("posts" alone reads as Bluesky
  posts, and Raku has tile posts). A round "?" left of the magnifier opens a card, "Searching standard.site posts": what
  to type and what it does, what pub search can't do yet, and its credit (through the link message). The rows are data
  (`PUB_SEARCH.help` in `src/config.js`): change them there when pub search gains something. Quoted words are required,
  so `"tiles" "leaflet"` is how to say AND. Escape, the "?" again or a click outside closes it; "Search help" under the
  posts found opens it too.
- **About page:** pub search and "A site whose post link you paste" added to who Raku talks to.
- **Checks:** `test/standard.test.mjs` (from real records, `test/fixtures/standard`); `test/browser/check_standard.py`.

## Named colours (light-mode groundwork, Nov 2026)

Step 1 of a light mode (`claude/raku-light-mode-plan.md`): nothing looks different. Every colour of Raku's own is
named on `:root` in `src/style.css` (56 names: surfaces, lines, words, turquoise, warnings, small things, the
bowl beside the Raku label, and see-through colours written `rgba(var(--tint-rgb), .06)`), so a later look, or any
colour change, is a change to the names alone.

- Use a name, never a written-out colour, in a rule. `test/colours.test.mjs` fails on a written-out colour outside
  `:root`, on a name used but not defined (or defined and never used), on a see-through `--…-rgb` out of step with
  its colour, and on `public/offline.html` (its own small `:root`, the same names and values) drifting.
- Written out on purpose, the same in any look (the tiles' side): a tile frame's white (`.tile-frame`, `.tp-frame`),
  the tables' cream (`.seat-*`), Make a tile's type marks (`.mk-cream` and the others), the screen between places (`.way-*`).
- The bowl beside the Raku label is a picture drawn in the `--pot-…` colours (`brandPot`, `potPicture`, `potColours`
  and, for a change of look, `refreshBrandPots` in `src/icons.js`). The tab and app icons stay as they are in any look.
- Checked when built: every declaration in the old and new `style.css` comes out the same colour; Raku's browser checks
  run with each screenshot also photographed with the old style sheet on the same page (computed colours of every
  element identical); fresh loads of the old and new Raku compared screen by screen.

## Light mode (Nov 2026)

The second push of `claude/raku-light-mode-plan.md` (LM1 to LM17). Raku follows the device's light or dark setting; the
account menu has a **Look** row (Match device · Light · Dark, starting at Match device) and, under it while light can
appear, a **Light style** row of six swatches: Bisque, Porcelain, Celadon, Washi, Smoke and clay, and Clear (the
default). Both are remembered in this browser (`raku-look`, `raku-light-style`). The Light style row is two lines that
never move: "Light style:", a palette bar (the style's strip, page, card, words and turquoise words) and the name, with the
swatches always on the line below; pointing at a swatch, or tabbing to it, shows its name and bar before you choose (LM18).

- `src/style.css`: `:root` is the dark look. The light styles follow it, keyed on `<html data-look="light"
  data-light="…">`: Clear is the plain `:root[data-look="light"]` block, the other five override it. Smoke and clay
  scopes the dark values to `.chrome`, `.toolbar` and `.tp-x-bar` and gives the menus in the bar their light values
  back. **A new colour name needs a value in `:root` and in every light style** (`test/colours.test.mjs` checks that,
  and that every word pair passes WCAG AA in every style).
- `public/look.js`: loaded first in `<head>` (a file, because the page policy allows only Raku's own scripts); puts the
  saved look on the page before the first paint and sets `color-scheme` and the two `theme-color` lines (each look's
  strip; Smoke and clay's is dark). `src/look.js` does the same once Raku runs, follows the device live while the choice
  is Match device, and redraws the bowl (`refreshBrandPots`). `test/look.test.mjs` runs `public/look.js` and the
  offline page's look script against `src/look.js` in every case.
- `src/config.js`: `LOOK` (keys, defaults) and `LIGHT_STYLES` (names, swatch, palette bar and theme colours; `test/look.test.mjs`
  checks them against `style.css`).
- `public/offline.html`: its seven names in each style, its own look script in `<head>` (both scripts allowed by hash).
- Browser check: `test/browser/check_look.py` (with the other browser checks, below).

## Dark styles (Dec 2026)

Stage 2 of `claude/raku-dark-mode-plan.md` (DM1 to DM12): the dark look comes in six night twins of the light six, with
the same names. Bisque at night is today's dark (`:root`, the default, DM2), with its small print (`--faint`) lifted to
#968a7b so it passes AA on cards and in menus (DM3); the other five are `:root[data-look="dark"][data-dark="…"]` blocks,
each naming all 54 colours, with the values generated in `claude/raku-dark-palette-tools/presets_dark.py` (DM10).
Smoke and clay at night is one ordinary block whose strip, address bar, address box and bowl are today's dark, so its
bar is the same in both looks (DM4). The account menu has a **Dark style** row of the same shape as the Light style row
(DM5): Light shows the light row, Dark the dark row, Match device both, each with its note. The two choices are separate
(`raku-light-style`, and `raku-dark-style` starting at `bisque`). The ✓ by the account in use is drawn in `--glaze-light`
(DM11), so it passes 4.5 in every style.

- `src/look.js` and `public/look.js`: `data-dark` on `<html>`, and the dark `theme-color` line is the night style's
  strip. The offline page reads the same key, has its seven names in each night style, and `public/sw.js`'s cache is
  `raku-offline-v3` so installed apps pick the new page up.
- `src/config.js`: `DARK_STYLES` (as `LIGHT_STYLES`), `LOOK.darkKey`, `LOOK.defaultDark`.
- **A new colour name needs a value in `:root`, in every light style and in every dark style**; `test/colours.test.mjs`
  holds all twelve to the same word pairs (37 rows for the 38 pairs; the ✓ is now the same pair as links in menus).

## Preparing a tile while its card shows (Nov 2026)

Decided in `claude/raku-prepare-tiles-plan.md` (PT1 to PT5): since the loading server's WebRTC guard (about 0.8 s on
every tile in Chromium), Raku does the waiting it can while a tile's card is on screen. Nothing on screen changes, and
nothing runs before you open a tile.

- **Tile records kept 5 minutes** (`src/resolve.js`: `tileRecord` keeps what it reads, `keptTileRecord`): opening a tile
  whose card was just drawn starts at once from that copy (the moderation check still first), and reads the record
  again once the tile's page is in. Not for a door through a place (it must be the pinned version), nor after Reload
  or Try again (they read it fresh).
- **The note** (the `table-hint` bar at the bottom of the tile): changed since it opened, "This tile has been updated
  since it opened." with Reload (the new version) and ×; deleted, "Its author has deleted this tile." with × only; the
  old version keeps running until then. Inside a tile post (Play here) the same note in the post, and Reload restarts
  it there. Nothing when the record is the same or the read fails.
- **Two sizes of early download** (`src/prefetch.js`, no DOM; `PREPARE` in `src/config.js`): a card at least half on
  screen for 1 s fetches its tile's page (`/`); the pointer resting on it 0.25 s (a mouse or pen), or a touch, fetches the
  rest, smallest first, up to 2 MB in all. At most 2 tiles at a time; a touch or a resting pointer goes first; of the
  cards merely seen, the newest first and only 4 wait. Never a tile over 25 MB (`LIMITS.askBytes`), one whose record
  doesn't give every file's size, a hidden one, or anything with the browser's data saver on. The files go into the
  kept-files store (`createFileStore`), so opening takes them from there; a tile's own 500 MB limit is charged then.
- **Where:** the first screen's picks (not the table and Rooms cards), Discover (Tile news, Following, search results,
  Recent tiles), Tile posts (the card with Play here), and the Places renderer's tile card (its page when Raku hands the
  place its tile record). The hook is `prepareCard` in `src/cards.js` (`tileCard({ prepare })`). Not rooms, ways or
  tables; not yet your shelf and account pages.
- Unit tests: `test/prefetch.test.mjs`. Browser: `test/browser/check_prepare.py` (below), and two checks in
  `check_renderer.py` for the Places card.

## Sprite games (Nov 2026): your rpg.actor character in games

Decided in `claude/raku-sprite-games-plan.md` (SG1 to SG8), after rpg.actor's Compendium tile: a game that asks gets the
signed-in account's rpg.actor character, with no handle to type. Proved with Cosmic Junkyard
(`at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3mwvoqidyqd24`), unchanged.

- **The messages are Cosmic Junkyard's** (tp-data, the renderers' envelopes): the game says `{ kind: "hello", v: 1 }`;
  Raku answers `{ kind: "sprite-status", state }` and `{ kind: "sprite", v: 1, image (a PNG Blob), frameWidth,
  frameHeight, sheetWidth, sheetHeight, handle }`; the game's button sends `{ kind: "sprite-request" }`. **Any tile that
  says the hello** is answered (SG7), only from its own tab's frame, at most 6 characters per load.
- **Signed in, "Show my character in games" on** (SG4, on unless turned off, per account, in the account menu): the
  character, with the account's handle (SG8). **Signed out, or the switch off:** `ready`, which shows the game's "Load my
  RPG actor sprite" button. **The button** (SG2, SG3) sends `cancelled` at once (the game's "Search for your handle"
  line goes) and opens the account menu with a line saying why: sign in, turn the switch on, or choose the account whose
  character plays. Signing in, switching accounts or turning the switch on hands every open game that said hello the
  character again. Like a tile's way messages, these are answered, not logged on the Messages panel (its pill would sit on
  the game's own button).
- **Where the character comes from** (SG1, SG6): rpg.actor's Compendium tile
  (`at://did:plc:kwgllf365cwmxbnxitx4pjdj/ing.dasl.masl/3n2gvvgkkok2i`): `getLatestCommit` on rpg.actor's account
  (about 100 bytes, at most every 15 s), its record (about 730 KB) only when the account has changed, its
  `/catalog.json` (about 4 MB) only when that file has changed, each checked against its CID; kept in memory only. The
  account's entry gives the picture's path and layout; the picture is fetched from rpg.actor and checked against its
  CID. **Not in the Compendium** (or it can't be read): the account's own `actor.rpg.sprite/self`. The sizes: the
  picture's own (PNG header) for the sheet, the listed layout for the frame.
- **The promise** (SG5) now says only what Raku does: "Signing in lets Raku save your match results, show you in rooms
  and game lounges, bring your rpg.actor character into games, post tiles from your accounts, and heart tile posts."
  No new permission (sprites and the Compendium are public reads). The About page names rpg.actor among who Raku talks
  to, the switch among what stays in the browser, and what a game is handed.
- **Not here:** rooms, lounges, emotes, stats, rpg.actor's own message format. (Tiles playing in a tile post answer
  games too since Nov 19: "Games in tile posts" below.)
- **Since Nov 27 2026 the switch is "Character in tiles"** (rpg.actor, Atmochi or Off): "Atmochi pets in sprite games"
  below.
- Files: `src/sprite-games.js` (no DOM: the messages, the Compendium, the account's own record, the checks, the switch),
  `src/app.js` (`fromSpriteGame`, `feedGame`), `src/account-menu.js` (the switch, `openFor`), `src/config.js`
  (`SPRITE_GAMES`, `SIGNIN_PROMISE`), `src/about-page.js`. Unit tests: `test/sprite-games.test.mjs`. Browser:
  `test/browser/check_sprite_games.py` (below).

## Atmochi pets in sprite games (Nov 27 2026): rpg.actor, Atmochi or Off

Decided in `claude/raku-atmochi-sprites-plan.md` (AS1 to AS9): each account chooses which character a game that asks
gets: its rpg.actor character, as before, or its Atmochi pet (atmochi.pet's `dev.arigonzalez.atmochi.pet/self`, which
now carries a sprite sheet). Proved with Cosmic Junkyard, unchanged.

- **"Character in tiles"** (AS1, AS2) replaces "Show my character in games" in the account menu: rpg.actor · Atmochi ·
  Off, the Look row's joined buttons, per account, rpg.actor unless chosen otherwise. **rpg.actor and Atmochi both say who
  is playing** (the kit's `player`); only Off is anonymous, as the switch's off was (HK5). Kept in localStorage
  (`raku-character-choice`: `{ did: "atmochi" | "off" }`, rpg.actor not stored); the old switch's list
  (`raku-character-off`) moves in once as Off and is removed (AS5).
- **A line under it** (AS3) says what the choice gives: "Playing as your rpg.actor character.", "Playing as popcorn
  tea." (the pet's name, from its record), "No Atmochi pet on this account yet. Hatch one at atmochi.pet.", or that it
  couldn't be read. The menu asks for a pet's record when it doesn't know yet (the record alone, no picture).
- **The pet's sheet** (AS: "Sizing"): Atmochi's frames are 24 px with the pet in their lower part, and a game sizes a
  character and its hitbox from the frame (Cosmic Junkyard: the frame × 1.75, a square hitbox 0.65 of its width, centred
  on the frame). So Raku cuts the empty band above the pet from every frame (one crop per sheet, from the union of its
  frames' opaque pixels; the full width and the bottom kept) and draws the sheet twice as big, pixel for pixel: the blob
  (24 × 24 frames) becomes 48 × 28, the bytebot with a cap 48 × 38. The picture is checked against its record's CID
  before that; the sheet sent is a new PNG. The blob sits at `value.spriteSheet.spriteSheet` (one level deeper than
  `actor.rpg.sprite`'s).
- **No `from` and no `entry` for a pet** (AS9): those are rpg.actor's in the Game Host Kit, so a game reading `entry`
  can't mistake a pet for an rpg.actor character. The bar still says "Playing as @handle" (AS7: the handle is the
  account's).
- **No silent fallback** (AS4): a chosen pet that isn't there gives the game a status (`SPRITE_GAMES.pet.missing`, now
  `no-sprite`; the owner decides later between it and `error`), never the rpg.actor character instead.
- **Choosing another character sends it again** at once to every open game that said hello: what a game was last given
  is now the account and its choice (before, the account alone, so rpg.actor → Atmochi on one account would have sent
  nothing).
- **General words** (AS8): the menu's lines and the About page say "your character" and "tiles"; source names appear only
  where you choose. The sign-in promise is unchanged for now (it still says "bring your rpg.actor character into games";
  to change later). No new permission: a pet is a public read of the account's own record.
- Files: `src/sprite-games.js` (`ownPet`, `peekPet`, `petCrop`, `createCharacters`' `forAccount(did, source)`,
  `createCharacterChoice`, `createCharacterNotes`, `choiceLine`, `CHARACTER_SOURCES`), `src/pet-sheet.js` (new),
  `src/app.js` (`feedGame`, the menu's notes), `src/account-menu.js` (the row, `MENU_REASONS`), `src/style.css`
  (`.acct-character`), `src/config.js` (`SPRITE_GAMES.pet`, `choiceKey`), `src/about-page.js`. Unit tests:
  `test/sprite-games.test.mjs`. Browser: `test/browser/check_sprite_games.py` (55 checks), with `check_kit_games.py`
  and `check_play_here_games.py` updated for the new words.

## Game saves (Nov 2026): saving a Cosmic Junkyard run to your account

Decided in `claude/cosmic-junkyard-v2-plan.md` (CJ2-1 to CJ2-14) with Cosmic Junkyard version 2 (its repo,
https://github.com/pyxorium/cosmic-junkyard-tile, has the game, the lexicon `cafe.thunderbird.cosmicjunkyard.run`,
the replay script and a README for game developers). A game tile asks Raku to save a record of its own kind; Raku decides.

- **The messages** (tp-data, the same envelopes as sprite games'): Raku answers a game's hello with `{ kind: "can-save",
  collections }` only when that tile may save; the game's "Save this run" sends `{ kind: "write-record", id, action:
  "create", collection, record }` (shaped like sōm's `writeRecord`, CJ2-5); Raku answers `{ kind: "write-record-status",
  id, state: "asking" | "saving" }` and `{ kind: "write-record-result", id, ok, uri, handle }` or `{ …, ok: false, error }`
  (`declined`, `not-allowed`, `invalid`, `failed`); its "See it" sends `{ kind: "open-record", uri }`. The four sprite
  messages are unchanged (CJ2-14). Answered, not logged on the Messages panel.
- **Only the game's own tile, only its own collection** (CJ2-9): `GAME_SAVES` in `src/config.js` names each game's
  address (any version of it) and collection. A copy of the game elsewhere isn't told it can save and is refused
  (`not-allowed`). **Raku takes only the game's own fields** (score, day, playedAt, tally, moves), fills in `game` (the
  tile's address and the version actually running) and `createdAt`, and checks the record exactly
  (`src/games/cosmicjunkyard-run.js`, a copy of the game repo's `scripts/run-record.mjs`); anything else is `invalid`,
  before asking. At most 20 saves per tile load, one at a time.
- **Asking** (CJ2-10), as the tables do: Raku's own prompt, outside the tile, with what will be saved; signed out, it signs
  you in first; Allow once / Always (per account and game, in this browser; listed in the account menu's "Saves without
  asking") / No; "Use another account". A sign-in from before game runs joined "Raku" approves it again in the small
  window first. Every save says "Saved to @x" with a link to the record; with Always, a note says it saved without asking.
- **"See it"** (CJ2-11) opens only an address Raku wrote for that tile in that load, in the link message with its usual
  "Open in" choices (PDSls, Taproot).
- **The permission set** `cafe.thunderbird.authRaku` gains `cafe.thunderbird.cosmicjunkyard.run`, and its detail now reads
  "Lets Raku save your match results, paused matches and game runs, show you in rooms and game lounges, post tiles from your account, and
  heart tile posts." The promise: "Signing in lets Raku save your match results, paused matches and game runs, show you in rooms and game
  lounges, bring your rpg.actor character into games, post tiles from your accounts, and heart tile posts." Earlier
  sign-ins keep working for everything else; only saving a run asks to approve "Raku" again. Each new game that saves
  means another collection here and another approval.
- **Not here:** rooms and lounges don't answer games' saves; a "Your runs" list; checking runs. (Tile posts do since
  Nov 19: "Games in tile posts" below.)
- Files: `src/game-saves.js` (no DOM: the messages, which tile may save, the record decided, "See it", the allowance),
  `src/game-save-ui.js` (the prompt), `src/games/cosmicjunkyard-run.js` (the copy), `src/app.js` (`fromGameSave`, the
  hello's `can-save`), `src/config.js` (`GAME_SAVES`, `GAME_SAVE_LIMITS`, `coversGame`, `savesName`), `src/auth.js`
  (`coversGame`, Always for games), `src/account-menu.js`, `src/about-page.js` (`SAVES_LINE`). Unit tests:
  `test/game-saves.test.mjs`. Browser: `test/browser/check_game_saves.py` (below).

## Games in tile posts (Nov 2026): the character and saving in Play here

Decided in `claude/raku-play-here-games-plan.md` (PG1 to PG4). A game playing in a tile post on Discover (Play here,
expanded or not, also Autoplay) is answered as in a tab; the game itself is unchanged.

- **The same answers** (PG1): the tile playing in a post gets the sprite games' messages (the signed-in player's
  character, "Show my character in games" as in a tab, the button opening the account menu) and the game saves' (for a
  game at its own address, `can-save` and saving). Answered only from the post's own frame, not logged (a post has no
  Messages panel); its way messages are answered first, as before. Signing in, switching accounts or turning the switch
  on feeds the post's game too. Autoplay's tile gets the character at once; saving still needs the player's tap and
  Raku's prompt.
- **Which tile, which version:** the place the post is at now (`runningTile` in `src/game-saves.js`): the post's own tile
  at the version it was posted with (a changed tile can't be shown, so a run names a version that replays), or a place
  reached by a way, at the version read on arrival. Only Cosmic Junkyard's own address is offered saving, as in tabs.
  A new frame there (a way, Try again, Reload) or Stop drops the last one's game states: an open prompt closes, nothing
  saved.
- **The prompt over Raku's window** (PG2): "Save this run?" is centred over the whole window, the post dimmed behind
  (also over an expanded post); when it closes, the keys go back to the post (its ring). "See it" uses the link message,
  already page-wide.
- **An expanded post's sprite button** (PG6) opens the account menu with Raku's bar brought over the expanded view while
  the menu is open (the class `rk-bar-over` on the page); the post stays expanded, and Escape closes only the menu.
- **Full screen** (PG7): the expanded view's Full screen holds only the post's slot, so when Raku needs to ask (the save
  prompt, or the menu from the sprite button) it leaves full screen first, keeping the post expanded. With Always, a
  save needs no prompt and full screen stays.
- **Signing in from a post** (PG3): as in a tab, a blocked sign-in window offers Try again or "Sign in in this tab
  instead", which says the run won't be kept. **No wording changes** (PG4): the About page's lines never said "in a tab".
- Files: `src/app.js` (the post's branch in the message listener; `endGame`; the post's prompt host; feeding;
  `barOver`, `leaveFullscreen`), `src/game-saves.js` (`runningTile`), `src/game-save-ui.js` (`wide`, `beforeOpen`,
  `onClosed`), `src/signin-ui.js` (`openDialog`'s `cls`), `src/account-menu.js` (`whenClosed`; Escape heard by the menu
  alone), `src/style.css` (`.rk-dialog.rk-wide`, `.rk-bar-over .chrome`). Unit tests: `test/game-saves.test.mjs`.
  Browser: `test/browser/check_play_here_games.py` (below).

## The Game Host Kit (Nov 2026): who's playing, the whole character, a profile

Planned in `claude/raku-kit-round-notes.md` (RK1 to RK9). Raku speaks the
[Game Host Kit](https://tangled.org/colorado.atprotocol.space/game-host-kit)'s version 1, the messages Cosmic Junkyard
already used written down plus a few optional additions, in its own code (RK2: not the kit's host helper, for now; the
kit's `PROTOCOL.md` and `CHECKLIST.md` are the spec this follows). Still on `@dasl/tile-loader` 2 and our own loading
server (RK1). Every addition is one a game can ignore, so Cosmic Junkyard is unchanged.

- **What Raku offers** (RK5): every hello is answered first with `{ kind: "host", v: 1, offers: ["player", "character",
  "save", "open-record", "open-profile"] }`, the same whether or not anyone is signed in (what's possible right now
  travels in the other messages). A hello naming a later version (v 2 or more) is answered too, with Raku's own.
- **Who's playing** (HK5): then `{ kind: "player", v: 1, did, handle }`, or `did: null` when no one is signed in or
  "Show my character in games" is off for the account, and again whenever that changes (signing in or out, another
  account, the switch), only on a change.
- **The character** (HK6): the `sprite` message gains `did`, `from` (`"compendium"` or `"record"`) and `entry`, the
  character's entry as its source has it (the Compendium catalog's entry, or the account's own `actor.rpg.sprite`
  record), passed on untouched, so stats and anything rpg.actor adds reach games without Raku changing.
- **Showing a person** (RK4): a game's `{ kind: "open-profile", did }` (a proper DID only, from a game that has said
  hello in this load, at most one a second) opens Raku's link message at the person's profile, by their checked handle
  (or the DID), with the posts' "Open in" choices and their remembered choice ("Open profiles in"). It opens only on a
  click in Raku's own dialog.
- **The kit's stress-round rules** (RK3): saying hello again keeps the load's allowances (6 characters, 20 saves, one at
  a time, the records written); only a new load (reloading the tile) starts afresh. A `write-record` over 64 KB as JSON
  or nested deeper than 32 levels is refused as `invalid` before the game's own check and before anyone is asked
  (`recordShapeOk`; the record Raku holds is already its own copy, as a window message arrives copied).
- **Saving stays per game** (RK9): only Cosmic Junkyard saves. The kit's demo tile (published from
  colorado.atprotocol.space, RK7) hears `can-save` without its collection, hides Save and says this page doesn't save
  its scores. Saving for any game is a later round (`claude/raku-kit-round-notes.md`, "Later").
- **Wording:** the account menu's switch line and the About page's games line now say a game learns which account is
  playing (its handle) as well as getting the character, and hears that no one is signed in with the switch off.
- Files: `src/sprite-games.js` (`KIT_VERSION`, `OFFERS`, `isDid`, `hostMessage`, `playerMessage`, `playerKey`; the
  hello's version; `open-profile`; `spriteMessage`'s `did`, `from`, `entry`; the entry from `catalogEntry` and
  `ownSprite`), `src/app.js` (`tellPlayer`, `showProfile`, the hello's order, `feedAllGames`), `src/game-saves.js`
  (`depthOver`, `recordShapeOk`), `src/link-message.js` (`{ profile }`), `src/config.js` (`profileLink`;
  `GAME_SAVE_LIMITS.recordChars`, `recordDepth`, `profileGapMs`), `src/account-menu.js`, `src/about-page.js`. Unit
  tests: `test/sprite-games.test.mjs`, `test/game-saves.test.mjs`. Browser: `test/browser/check_kit_games.py` (below).

## Prism (Nov 2026): a game checked by running its own engine

Planned in `claude/prism-tile-plan.md` (P2 to P9, P14; stage 4). [Prism](https://github.com/pyxorium/prism-tile), a
dice puzzle tile published from thunderbird.cafe (`at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n2ww7ntilcx6`),
saves its finished games to the player's account as `cafe.thunderbird.prism.game` records, as Cosmic Junkyard saves
runs. The difference: its rules are a small WebAssembly engine (`/engine.wasm` in the tile), and Raku checks a game by
running that engine, the first time Raku runs a tile's wasm.

- **Which engine** (P7): `GAME_SAVES.prism.engine.approved` lists the engines Raku accepts, by CID (today one:
  `bafkreierrxyrejorlhz5svmjoytchpk7cdcxifubhplz44lhj6u4l6uhra`). The tile's look can change freely (the engine's CID
  stays the same); a rules change means a new engine, so its CID added here and Raku pushed. A Prism whose engine isn't
  listed can't save (`not-allowed`; the engine is never fetched for checking).
- **The check, before anyone is asked** (P3, P6; `src/engine-runner.js`): the engine file the running version of the
  tile lists, fetched from the tile's own account (the same file store the tile loaded from), at most 64 KB, its bytes
  hashed to that CID; then run in a worker of its own (`src/engine-worker.js`: no imports, at most 1 MB of memory to
  start, ended after one second): the record's moves replayed on the game's dice (from the day, or the seed) must give
  exactly its board and score, a finished game. Anything else is `invalid`, with the reason in Raku's console. The
  record Raku writes gains `engine`: the CID it was checked with.
- **The record** (`src/games/prism-game.js`): the game's own fields only (`mode`, `day` or `seed`, `moves`, `board`,
  `filled`, `empty`, `rainbowRows`, `score`), checked exactly against the lexicon; Raku adds `$type`, `game` (the
  address and version running), `engine` and `createdAt`. A **daily** game carries its day, never a seed, and only
  today's or yesterday's America/Denver day saves (P14); **free play** carries its seed, never a day (P9).
- **One daily game a day** (P8): when Raku knows which account will save, it looks in that account's own repo
  (`listRecords`, newest first, stopping once records are older than the day) and doesn't save a second daily game for
  the same day: "Not saved", saying why, the game told `not-allowed`. If it can't tell, it doesn't save (Try again).
  Free play saves any number of times.
- **The prompt:** labelled "Prism · daily, Nov 22" or "Prism · free play", saying what the record holds; otherwise
  Cosmic Junkyard's (Allow once, Always, another account, approving "Raku" again for a sign-in from before Prism).
- **"Raku" gains the collection:** `lexicons/cafe.thunderbird.authRaku.json` lists `cafe.thunderbird.prism.game`, so
  the set is republished (`npm run publish-lexicons`) and committed (`lexicons-published.json`) before Raku is pushed;
  people signed in before approve "Raku" once more, the first time they save a Prism game.
- Copies from pyxorium/prism-tile, unchanged below their first lines: `src/games/prism-engine.js` (its
  `engine/engine.js`) and `src/games/prism-record.js` (its `tile/prism-record.js`); a test compares them when the
  prism-tile folder sits beside Raku's. Files: `src/engine-runner.js`, `src/engine-worker.js`, `src/games/prism-game.js`,
  `src/config.js` (`GAME_SAVES.prism`, `GAME_SAVE_LIMITS.once…`), `src/game-saves.js` (`runningSource`, `savedBefore`,
  `describeRecord`), `src/game-save-ui.js` (`vet`, the label, "Not saved"), `src/app.js` (`fromGameSave`, `vetSave`,
  `makeEngineWorker`). Unit tests: `test/prism-saves.test.mjs` (with `test/fixtures/prism/`: the approved engine, an
  engine whose rainbow row is worth 4, one that never ends, and a Node stand-in for the worker). Browser:
  `test/browser/check_prism_saves.py` (below).

## Contagion (Nov 2026): a game that declares itself

Planned in `claude/contagion-tile-plan.md` (CT1 to CT22; stage 4). [Contagion](https://github.com/pyxorium/contagion-tile),
House Dice's push-your-luck dice game as a tile published from thunderbird.cafe
(`at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n33t44ehtksx`), saves its finished games as
`cafe.thunderbird.contagion.game` records. Unlike Prism, **Raku keeps no copy of its rules, record check or house
rules**: the tile hands them over, and Raku approves them.

- **The approved set** (CT12; `GAME_SAVES.contagion.declared.approved`): three files of the tile, together by their
  CIDs: the declaration (`/declaration.json`, `bafkreicrfhdcr73nzby6z2xnvfz76q5kfyavhwoo3wu6kgokqbdw4frwqi`), the engine
  (`bafkreifms2aawbaemihyu7jnvk6zmpv3iuxsqcsjozo7brvdk5j4t5vrta`) and the lexicon copy
  (`bafkreihovgusssrmfxf7zjko2e36fpkrdr3m7r7zvccxd7hrvgdzdkrrwq`). The declaration's CID picks the set; the engine and
  lexicon at the paths it names must be that set's. A page-only revision changes none of them; a version with any other
  file can't save (`not-allowed`, never fetched).
- **The declaration** (CT9; `checkDeclaration` in `src/games/declared-game.js`): no network; **identity none** (so Raku
  tells the game neither who's playing nor their character: its host message offers only save and open-record,
  `GAME_SAVES.contagion.tellsPlayer`); writes one record type, one per save, at most 4 KB; reads only the player's own
  games of this kind, by Raku; the engine's limits and standard calls; the house rules as data; the statement shown
  when asking. **It may only narrow Raku's own ceilings** (`RAKU_CEILINGS`: 64 KB, 1 MB, one second; at most one daily
  game a day, today or yesterday), never widen them: a declaration asking for more is refused even if approved.
- **The check, before anyone is asked** (`checkDeclared` in `src/engine-runner.js`): the three files fetched from the
  tile's own account and hashed to their CIDs; the record's **shape** checked by one general checker driven by the
  lexicon copy (`checkShape`: required fields, nothing unknown, types and limits, `#local` objects, strongRefs); the
  **house rules** by the declaration (`checkHouseRules`: a daily game carries a day and never a seed, free play the
  reverse; the day today's or yesterday's in America/Denver); then the engine asked **the standard question** in its
  own worker (`standardCheck`, in `src/engine-worker.js`): the moves as their positions in the lexicon's list of move
  words, `std_check_daily` or `std_check_free`; its full result must equal the record's own fields exactly. The record
  gains `engine`.
- **The prompt's words and once a day** come from the engine and the declaration (`rulesFor`): the label ("Contagion ·
  daily, Nov 24"), the engine's own line, the statement ("No network. Saves one game record. Doesn't see your
  account."), and one daily game a day per account, looked up in the account's own repo as for Prism.
- **"Raku" gains the collection** (`lexicons/cafe.thunderbird.authRaku.json`): republish and commit
  `lexicons-published.json` before pushing; people signed in before approve "Raku" once more on their first save.
- A later round can lift this into a general path for any game with a declaration and an engine, and move Prism onto it.
  Files: `src/games/declared-game.js`, `src/engine-runner.js` (`fetchDeclaredSet`, `askInWorker`, `checkDeclared`),
  `src/engine-worker.js`, `src/config.js` (`GAME_SAVES.contagion`), `src/sprite-games.js` (`hostMessage({ blind })`),
  `src/app.js` (`fromGameSave`, the hello). Unit tests: `test/contagion-saves.test.mjs` (with `test/fixtures/contagion/`:
  the approved three files, an engine whose full set is worth 4, one that never ends, one asking for an import; a test
  compares the three with contagion-tile's when that folder sits beside Raku's). Browser:
  `test/browser/check_contagion_saves.py` (61 checks: `<work> <tiles-loading-server> <contagion-tile>`).

## Ship, Captain, and Crew (Dec 2026): Raku says what it promises

Planned in `claude/ship-captain-crew-plan.md` (stage 4: SC15 to SC21, SC30 to SC34).
[Ship, Captain, and Crew](https://github.com/pyxorium/shipcaptaincrew-tile), a daily dice game published from thunderbird.cafe
(`at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n5c6eujlsc5y`), declares itself as Contagion does, with a **version 2
declaration**: strict, every entry one Raku knows and agrees to, anything else refused (`checkDeclaration2` in
`src/games/declared-game.js`; `declared.version` in `GAME_SAVES`). Contagion's version 1 is checked exactly as before.

- **Raku's own line above the game** (`src/game-promises.js`): "Saves one game a day.", **Promises**, **In port** and **Fold**. Folded
  (SC40), only Raku's pot is left, faint, over the game's top right corner, and opens the promises; remembered in this browser
  (`raku-promises-folded`). Where the pot goes is the game's entry's `pot`: change it with the game's layout. Each promise shows only when Raku has checked the entry it answers. The fine
  print (WebRTC in Firefox and Safari) is on the About page.
- **Each saved record carries the declaration's CID** beside the engine's (`checkDeclared`).
- **The streak:** Raku lists the days of the player's own past dailies of this tile (`savedDays`), the game's engine counts
  (`askStreak`, `standardStreak`, in the engine's worker), and the game is told `{ kind: "streak", current, longest }` when
  it says hello and again before a save is answered. Signed out, or not readable: nothing (nulls take back earlier numbers).
- **The game remembered in this browser** (`src/game-keep.js`): the tile sends `{ type: "keep", data }` on the save-state
  channel after every move; a reload gets it back in `start`. One slot per account (`raku-kept-game:<game>:<did>`) and one
  for signed out; the daily goes when its Denver day ends, everything goes when the engine changes. Signing in brings the
  game along; switching accounts restarts the tile, unless a save is being asked about ("Use another account" saves this
  game there). `src/declared-play.js` ties these together for a tab or a tile post.
- **Free play is never saved, and no file carries progress**: the save button saves just the tile.
- **"Raku" gains the collection**: republish the set and commit `lexicons-published.json` before pushing.
- **Raku's approvals as public records**: `scripts/publish-approvals.mjs` writes one `cafe.thunderbird.game.approval` record per
  game to thunderbird.cafe, from `GAME_SAVES` (which stays in charge; Raku never reads them), and the lexicon in
  `approvals/`; TXT `_lexicon.game`. `--dry-run` shows, `--check` compares the live records with the list (run it before a
  release). `npm test` compares the list with the committed copy, `approvals-published.json`. A new approved version needs
  its date in `APPROVED_AT`; a withdrawn one moves to `WITHDRAWN`, so it stays listed.
- **"In port"** (round 3, SC41 to SC63): beside Promises, the scores and streaks of the people on a Bluesky list the player
  picks, for a game whose entry has `port` (its own words). Raku draws it; the game gets no list, name or score, and its
  frame never changes size for it. `src/in-port.js`: the names (`createBlueskyLists`, kept apart so another source can feed
  it), each person's games read from their own server and replayed with the approved engine (`readPerson`,
  `checkPastGames` in `src/engine-runner.js`, many to a worker), one day's view in an order shuffled by the date
  (`dayView`). `src/in-port-panel.js` draws it in the promises' box. Today's scores wait for the player's own save;
  Yesterday doesn't. The first 100 people on a list; the choice is kept per account in this browser (`raku-score-lists`).
  Not on a tile post's small card. It adds the promise `list-scores-not-told-to-game` to the approval lexicon and this
  game's record: run `scripts/publish-approvals.mjs` before pushing. When a second version of a game is approved, keep the
  first in `approved`: games saved under it are replayed with its engine, fetched by its CID from the tile's account, and a
  person whose games can't be replayed is said to be unread, not wrong.
- Tests: `test/shipcaptaincrew.test.mjs` (with `test/fixtures/shipcaptaincrew/`), `test/in-port.test.mjs`,
  `test/approvals.test.mjs`; browser: `test/browser/check_scc_saves.py` (166 checks: `<work> <tiles-loading-server> <shipcaptaincrew-tile>`).

## Tile files (Nov 2026): opening a .tile file

Planned in `claude/tile-files-plan.md` (part 1, the Foundry slice). A tile saved as a file, a `.tile` "CARball" as the
tiles spec describes it (a CAR whose header is the tile's manifest, every file inside as a block; the Web Tile
Foundry's "Save as .tile" writes them, as does Robin's `atile bundle`), opens in Raku without any account server.

- **Opening one:** the button beside the address box (the owner's choice A; "Open a tile file… (Ctrl+O)"), Ctrl+O (⌘O
  on a Mac), or dropping the file anywhere on Raku: while a file is dragged over Raku a cover goes over the stage, so it
  can be dropped over a running tile too. On a phone the button sits after the address box and opens the file picker.
  The picker has no type filter (phones grey out files of a type they don't know, and `.tile` has none); a file that
  isn't a tile gets a plain note. An empty tab takes the tile; otherwise it opens in a new tab.
- **Read in a worker** (`src/tile-file-worker.js`, a worker of its own per file, ended afterwards), off the page that
  holds the sign-in: `src/tile-file.js` checks the size (100 MB at most), reads the manifest warily (its size, depth,
  count, no repeated names, only CID tags), accepts only plain sha-256 file addresses (`bafkrei…`, as atproto blobs),
  checks **every file's bytes against its address**, and requires a name, a `/` page and every listed file inside;
  paths start with `/` and none may be under the loading server's `/.well-known/web-tiles/`. A refusal is one sentence
  in the note line ("Couldn't open “x.tile”: …"), and no tab opens.
- **Running it:** the same `Tile`, mothership, loading server and sandboxed frame as any tile; its files come from the
  file (`filePathLoader`), so nothing about it is fetched. The tab's address is `raku:file/<id>`; it shows the tile's
  name and icon (from the file), the file name in the address box, no star and no Post, and a note at the top:
  "Opened from a file (name) · author not verified" (it can be put away).
- **After a reload** Raku keeps no copy yet: the tab stays and says "This tile was opened from a file. Raku doesn't keep
  a copy, so open the file again to see it.", with the button.
- Files: `src/tile-file.js` (the reader, the path loader, the opened files, no DOM), `src/tile-file-worker.js`,
  `src/address.js` (`raku:file/…`, kind `file`), `src/app.js` (the button and picker, `openTileFile`, `openFileTile`,
  Ctrl+O, dropping; `ownPage` leaves a file's tab alone for rooms; `makeTileFileWorker`), `src/icons.js` (`file-open`),
  `src/style.css` (`.file-btn`, `.file-hint`, `.dropping-file`). Unit tests: `test/tile-files.test.mjs`. Browser:
  `test/browser/check_tile_files.py` (below).

## Saving a tile as a file (Nov 2026)

Planned in `claude/tile-files-plan.md` (part 2a, decisions D1 to D3). On an ordinary tile's tab (not tables, renderer
tiles or rooms) a second button after "Open a tile file", "Save this tile as a file" (D1), saves anyone's tile (D2) as a
`.tile` the Foundry's way, so it opens wherever Foundry files do.

- **Its files** come through Raku's kept files (most are already there, fetched to run it; none is fetched twice), each
  checked against its address; a tile over 100 MB (what Raku opens as a file) is refused before anything is fetched. A
  file that doesn't match its address, or can't be fetched: nothing saved, said in the note line.
- **Where it came from**, in the header under `savedFrom`: the tile's `at://` address, its author's DID, the record's CID
  (the version saved), when, `savedBy: "Raku"`, and `proof`: the root of the signed proof the author's server gives
  (`com.atproto.sync.getRecord`: the record, the repo's signed commit and the path between them), carried as extra
  DAG-CBOR blocks when it holds this very record, else left out. **Nothing checks the proof yet** (part 2b): a saved file
  still opens as "author not verified". Raku's reader keeps such blocks aside (hash-checked, never served as a tile's
  file; a tile file pointing at one is refused).
- **The note line:** "Saved “name.tile”. It's @handle's tile; it records where it came from.", and, when Raku can tell
  (D3), what won't work from the file: "Its ways to other places won't work from the file." (a `/ways.json`), "Saving
  runs won't work from the file." (a game Raku knows, config `GAME_SAVES`).
- **A game opened from a file** still gets Raku's answer to its hello (the character, by the same switch as in a tab); it
  is never told it can save (a file has no address Raku can trust until 2b).
- Files: `src/tile-save.js` (new: the DAG-CBOR writer, the manifest from a record, the proof's CAR read and checked,
  `buildSavedTile`, `savedNotes`, `saveFileName`, `downloadFile`; no DOM but the download), `src/tile-file.js` (the
  reader: DAG-CBOR blocks kept aside, `savedFrom`, `decodeDagCbor`), `src/tile-file-worker.js`, `src/app.js` (the
  button, `p.saveSource` set in `startTile`, `saveTileFile`), `src/icons.js` (`file-save`), `src/style.css`. Unit
  tests: `test/tile-save.test.mjs`, `test/tile-files.test.mjs`. Browser: `test/browser/check_tile_save.py` (below).

## The check mark (Nov 2026): a player Raku knows or chose

A small check mark at the left end of the address box (claude/muxl-blog-notes.md, P1 and P2; claude/muxl-renderer-update-notes.md),
icon only; a click opens a panel of Raku's words under the box (a click elsewhere, into the tile, or Escape closes it;
Raku holds back the keys from a new tile while it's open).

- **A tile that brings a player Raku knows** (`KNOWN_PLAYERS` in `src\config.js`; for now the squirrel's MUXL video
  player, `C:\thunderbird-cafe\muxl-tile`): recognized only when its player files (`/`, `/player.js`, `/cid.js`,
  `/style.css`) have exactly the listed addresses and headers in the tile's record, and every other file is media (video
  or audio MP4, JPEG, PNG or WebP, and `/media/index.json`), with no other header. Raku then hashes the player files'
  bytes as it fetches them (`onData` in `src\tiles.js`); the check mark shows once all of them match. A mismatch only
  means no check mark: the tile runs as any tile does. Panel: "Known player": the files match the addresses on Raku's
  list; recognizing the player says which code this is, not what it does. A revised squirrel needs its new addresses in
  the list.
- **A song or a video played by its renderer** (`PLAYED_BY`: Tracks and Clips, not Places or Signposts; Clips was called
  Videos until Nov 29): once the pinned renderer is running (the pinned loader has checked its record and every file).
  Panel: "Player chosen by Raku": "This video is played by a renderer tile, Clips, that Raku has chosen and approved.
  Raku fetches a single version of Clips by its address, and checks every one of Clips' files. Raku also checks each
  piece of the video against its CID before handing it to Clips." (a song: Tracks, and "the song's audio file"; owner,
  Nov 29), then the record line.
- The rules and words: `src\known-players.js` (no DOM); `test\known-players.test.mjs` (the squirrel's file list in
  `test\fixtures\muxl-squirrel-tile.json`).
- Also in this round: Raku's picture check walks up to 50,000 blobs (`BLOBS_MAX` in `src\renderers.js`; it was 500,
  which a 4:37 video's record passes, so its poster was refused).
- `test\browser\check_known_player.py <work> <tiles-loading-server> <renderer-tiles> <video-tracks\videos> <muxl-tile>`:
  the squirrel recognized, its panel, a changed byte, an extra script, a looser page policy, an ordinary tile, a video, the
  Otis poster before play, a song, the phone.

## Signed videos (Dec 2026): S2PA signatures checked a second at a time

Decided in `claude/s2pa-video-plan.md` (S8 to S11, S16, S19, S23): a video whose one-second pieces carry S2PA
signatures (C2PA manifests signed with a key named by a DID) is checked as Clips plays it.

- **Each piece, as it's handed over** (since Dec 1 2026 in renderer-host's `answers.js` and `s2pa.js`, same steps):
  after the CID check, Raku reads the piece's signature (`src\s2pa.js`,
  `src\s2pa-check.js`: the C2PA box, its assertions' hashes, the media hash over the piece's boxes, and the ES256K
  signature with `@noble/curves`), hands Clips the piece as before, and then sends a second message,
  `{ pieceSigned, from, signed }`, so a slow or unreachable plc.directory never holds a piece back. Only the one-second
  pieces are checked (`segment` from `pieceSource`), not index.json, the header or the inits.
- **Whose key:** the certificate names the signer's DID; the key must have been listed in that DID's document, under any
  name (S19), when the video's record was made (its `createdAt`), by the DID's PLC history (plc.directory's audit log,
  read once per account and kept 5 minutes: `plcAudit` in `src\resolve.js`). So a key removed later still counts for
  videos published while it was listed (S11). A did:key signer is its own key; did:web isn't checked (no history).
- **The answer:** `signed: { by, handle, key }` (the checked handle; the entry's name, e.g. `s2pa`) or
  `signed: { error }`: `unsigned`, `broken`, `not-listed`, or `not-checked` (the history couldn't be read). A piece
  whose signature doesn't check still plays (S9); only a CID mismatch stops a piece.
- **In Clips** (renderer-tiles): a thin line under each second, blue when signed, pink-red when not; a box at the top of
  Credits ("✓ Signed by thunderbirdwine.bsky.social: all 76 seconds checked"). An unsigned video, or a Raku without this
  check, shows neither.
- The first signed video: "Doodle-Oop" in thunderbirdwine.bsky.social, signed by its `#s2pa` key (added Nov 30 2026).
- Tests: `test\s2pa.test.mjs` (a real signed second and thunderbirdwine's real history in `test\fixtures\s2pa\`);
  `test\browser\check_video_renderer.py`'s section 8 (with the signed video's folder as a fifth argument): the marks
  and Credits through the loader, a record dated before the key was listed, the history read once, an unsigned video
  unmarked.

## The shared renderer host (Dec 2026): renderer-host

Decided in `claude/renderer-host-module-plan.md` (RH1 to RH11): what Raku does to host Clips moved into its own package,
[pyxorium/renderer-host](https://github.com/pyxorium/renderer-host), so the thunderbird.cafe blog (and later the Station
and a video library) can play the same videos with the same checks. Raku takes it as a package pinned to a GitHub tag
(`package.json`: `"renderer-host": "github:pyxorium/renderer-host#v0.4.0"`; `v0.3.0` and `v0.2.0` until Dec 4 2026, `v0.1.0` until Dec 3), as it takes rooms-lab.

- **What moved, unchanged:** careful fetching (`net.js`), the pinned loader (`pinned.js`; Raku hands it its collection
  and limits), the S2PA check (`s2pa.js`, `s2pa-check.js`, with `@noble/curves`, now renderer-host's dependency), the
  wire names and the picture, piece and link rules (`protocol.js`, with the same limits as `RENDER`), and the answers to
  a renderer's picture, piece and link requests (`answers.js`: `createAnswers`, used by `rendererAnswers` in
  `src\app.js` for a tab and a post's slot alike).
- **Clips' pin** (its record's address and CID) comes from renderer-host (`CLIPS`), with the host code it was tested with;
  `RENDERERS` still lists all four renderers. A Clips republish means a new pin there, a new tag, and a new tag here.
- **What stayed in Raku:** its tabs and panes, its link message (passed in), `{ get }`, `{ audio }`, `{ open }`, the
  known players and the check mark, Places, Signposts and Tracks. Raku's files `src\net.js`, `src\s2pa.js`,
  `src\s2pa-check.js` and `src\tables\pinned.js` now pass renderer-host's on, so every other file and test imports
  them as before; `src\renderers.js` passes on the shared rules and keeps Raku's own.
- **Raku names itself (since 0.2.0, Dec 3 2026; RH13):** with each record it hands a renderer (in a tab and in a post's
  slot), Raku sends `host: { name: "Raku" }` (`HOST_NAME` in `src\config.js`, through renderer-host's `recordPayload`).
  Clips (`3n3mocoaxjf2m`, renderer-host 0.2.0's pin) says "checked by Raku as it arrives" in a signed video's Credits and
  names Raku when it can't fetch a piece; without a name it says "the page showing this video". Places, Signposts and
  Tracks don't read it. Raku uses none of 0.2.0's player parts (the caption line, the plain link box, the resolver):
  those are for pages that aren't Raku.
- **The lab setting for mixed sources (since 0.3.0, Dec 4 2026; Round A, `claude/muxl-mixed-sources-notes.md`, MX5 to
  MX10):** off by default. Opening `https://raku.lexicographer.space/#lab-pieces=on` turns it on in that browser (kept
  in its storage; the flag is taken out of the address, and pasting it into an open Raku reloads with it);
  `#lab-pieces=off` turns it off. While on, a small "LAB" tag sits beside Raku's name and renderer-host's `other` option
  asks the muxl-pieces-lab Fly app (`LAB_PIECES` in `src\config.js`) for each video piece first, the PDS as fallback (at
  once when the app hasn't got it or fails; after 1.5 s without an answer started; when its copy fails the CID check).
  Every piece is still checked against the record's CID before Clips gets it. The console (F12) gets a line per piece and
  a summary at the end of a video; `copy(rakuLab.summary())` copies it. `src\lab.js`; `test\lab.test.mjs`;
  `test\browser\check_lab_pieces.py` (the four test cases in one play-through, then the lab off).
- **The source line in Clips (since 0.4.0, Dec 4 2026; Round B, MX13 to MX17):** renderer-host names each piece's
  source with its bytes, and Raku hands it on as it is (nothing else changed here). With the lab on, Doodle-Oop's
  seconds get a thin line above them in Clips, violet for muxl-pieces-lab.fly.dev and grey for pyxorium.com's PDS, each
  second split picture-left, sound-right, and Credits a "Sources" box with each source's count; a video from one place
  shows neither. `check_lab_pieces.py` checks the line at seconds 19, 20, 40 and 50, the box and its counts, a phone's
  width, and no line with the lab off; `check_video_renderer.py` checks no line for a video from one place.
- **The iroh gateway as the other source (Dec 4 2026; Round C, MX20 to MX27):** `#lab-pieces=iroh` turns the lab on
  with the muxl-iroh-gateway Fly app instead (`LAB_PIECES.iroh` in `src\config.js`): it fetches each piece over iroh,
  by its BLAKE3 hash, from a `sendme` holder on the owner's computer, checks it against its sha-256 CID, keeps it in
  memory and hands it on; Raku checks it again as always. One at a time: `=on` (muxl-pieces-lab), `=iroh` or `=off`;
  the LAB tag's tooltip and the console line name whichever is on. renderer-host and Clips unchanged: a video whose
  pieces all came from the gateway shows no source line (one source); if the PDS takes over, the line and Credits name
  muxl-iroh-gateway.fly.dev. `test\lab.test.mjs`; `test\browser\check_lab_iroh.py` (the real gateway and the real
  `sendme`: a cold play, a warm play, the gateway restarted and `sendme` closed at about 0:30). **Since gateway 0.2.0
  (Dec 4, the BLAKE3 round):** the gateway reads the video's record and `index.json` from the PDS and asks the holder
  for each piece by the BLAKE3 label `index.json` gives it, so `sendme` can serve the pieces from any folder under any
  names (the check serves a renamed copy); a holder that goes away costs one wait, then instant 404s until a
  background check finds it again (MX28). Nothing changed in Raku itself.
- **The matrix demo (Dec 4 2026; `claude/muxl-matrix-demo-notes.md`, MD1 to MD7):** `sendme` serves only some of
  Doodle-Oop's pieces (`C:\thunderbird-cafe\tools\doodle-oop-matrix\`, made by `make-renamed-copy.mjs --matrix`):
  5-second blocks repeating every 20 s, picture over iroh in blocks 0 and 1, sound in blocks 0 and 2. The gateway
  answers `not-held` for the rest and Raku fetches those from the PDS, so Clips' line shows the pattern: solid violet,
  violet|grey, grey|violet, solid grey, and again; Credits: muxl-iroh-gateway.fly.dev 80 pieces, pyxorium.com's PDS 72.
  Nothing changed in Raku, renderer-host, Clips or the gateway. `test\browser\check_lab_matrix.py` (the real gateway,
  the real `sendme` on a matrix folder: a cold and a warm play; every second's halves against the pattern, the PDS
  asked for exactly the 72 others, the gateway never counting the holder as down; the line's picture at 0:20 and
  Credits at the end).
- Updating: a new tag in renderer-host, the tag here, `npm install`, `npm test`.
- Tests: `test\renderers.test.mjs` checks `RENDER` has renderer-host's limits, that videos play in its Clips, and that
  both payloads carry Raku's name; `test\browser\check_video_renderer.py` checks Credits says "checked by Raku";
  renderer-host has its own tests (the moved ones, and the answers').

## Block worlds (Dec 2026): saving a Thunderbird Blocks world to your account

Planned in `claude/classicube-round7-notes.md` (round 7, stage 3: W1 to W10). [Thunderbird Blocks](https://appmosphe.re/@thunderbird.cafe/3n3zem5m6qktq)
(a block-building tile built on ClassiCube) and any tile speaking its **blocks** messages (`src/blocks.js`, the shared
layer) hand Raku each world the player saves in the game. Raku's welcome says `worlds: true` (since stage 2 it said
who Raku is, R1).

- **The record** `cafe.thunderbird.blocks.world` (W8; lexicon published from thunderbird.cafe, its source in
  `C:\thunderbird-cafe\thunderbird-blocks\lexicons\`, a copy in `test/fixtures/`): the title, the `.cw` file as the game
  wrote it, a poster (the view when it was saved, a JPEG the tile takes), the size in blocks, the licence
  (`contentRights.license`, Streamplace's values), the tile that saved it, `createdAt` / `updatedAt`; later `basedOn` for
  copies.
- **The check, before anyone is asked** (`readWorldSaved` in `src/worlds.js`): a gzip file, a size; W4's limits (files up
  to 5 MB, worlds up to 33,554,432 blocks, e.g. 512 × 128 × 512), said plainly when past them; a poster kept only when
  it is a small JPEG. A tile can't pop the sheet up over and over (`WORLDS.openGapMs`).
- **The sheet** (`src/world-save-ui.js`, Raku's own, over the tile; over Raku's window for a tile in a post): the poster,
  the size, a title from the game's file name, the licence (W3: the four, CC0, CC BY 4.0, CC BY-SA 4.0, all rights
  reserved, each with one line, asked the first time and then remembered per account in this browser,
  `raku-world-licence`, with Change), and plainly (W1, W2) that saved worlds are public and that "all rights reserved"
  is a request Raku honours, not a lock. Saving the same world again in a visit updates its record (Save) or adds
  another (Save as a new world) (W5).
- **Uploads, Raku's first** (W10): a permission set can't hold upload permissions, so the first world save asks for
  them beside "Raku": **Sign in again to allow saving worlds** asks `WORLD_SCOPE` (`include:cafe.thunderbird.authRaku
  blob:application/gzip blob:image/jpeg`; client-metadata.json declares it, `declaredScope()`); signing in from the sheet
  asks for both at once. An account that has it keeps it when it signs in again for anything else (`auth.js`,
  `keepUploads`). The file goes up as `application/gzip` (what Bluesky's account server reads it as; it stores the type
  it reads from the bytes and refuses a record naming another), then the poster, then the record with the references the
  server gave back (`auth.uploadBlob`).
- **"Raku" gains the collection**: published before pushing (Dec 7); people signed in before approve "Raku" once more
  when they first save a world.
- **Opening a world** (step 4): its address (`at://…/cafe.thunderbird.blocks.world/…`) opens in a tab: the record read and
  checked first (W4, from its own numbers: the file never fetched when it's too big), the file fetched and checked
  against its CID, then the tile the record names at its **current** version (owner, Dec 7: a republished tile
  replaces its record), or Thunderbird Blocks (`WORLDS.tile`) when it names none; the world goes to the tile in its
  welcome (`welcome.world`, so the file comes first: the tile waits 0.6 s). The tab keeps the world's title and
  address (`openWorld`, `openTile`'s `world`).
- **Copies** (W2): saving an opened world of your own updates it (its licence and `createdAt` kept); someone else's
  saves as your copy naming it (`basedOn`, the exact version) only when its licence allows: CC0, CC BY (credited),
  CC BY-SA (credited, locked to CC BY-SA); all rights reserved or any other licence: said plainly, nothing written
  (`copyRule`; the sheet's `opened()`). Renaming it in the game doesn't change that.
- **"My worlds"** (W5): the account menu's My worlds opens `raku:worlds/<handle>` (`src/world-pages.js`): each world's
  picture (checked against its CID), title, size, licence, date, 50 at a time; Open (in this tab), Copy link, and for
  your own Rename, Change licence (a copy of a CC BY-SA world stays CC BY-SA: the original is looked up) and Delete
  (asked once more). An account's tiles page links to its worlds; someone else's: Open and Copy link only. Browser:
  `test/browser/check_world_open.py` (53 checks, with posts).
- **World posts** (W6, step 5): a `cafe.thunderbird.tile.post` whose `record` is the world and whose `tile` is the tile
  that plays it, at its current version (the post lexicon unchanged; `worldRefOf` in `src/tile-posts.js`). Posted
  through Raku's post box (`openForWorld`: "Post this world", in its own words) from **Post** on your worlds in My
  worlds, or **Post it** on the "World saved" sheet. In Tile posts the world's card (its picture, title, "size ·
  licence", "by @builder"); **Play here** fetches the world (`loadWorld`) and runs the tile with it in the post
  (`playWorldInPost`), saving there as in a tab (the sheet over Raku's window). Not offered to Autoplay (the file, up to
  5 MB, is fetched only on Play). Worlds appear in Discover only when posted.
  Files: `src/worlds.js`, `src/world-save-ui.js`, `src/blocks.js`, `src/auth.js` (`uploadBlob`, `coversWorlds`,
  `coversUploads`, `keepUploads`), `src/config.js` (`WORLDS`, `WORLD_SCOPE`, `declaredScope`), `src/app.js`
  (`worldSaverFor`, `fromBlocks`), `src/style.css` (`.rk-world-…`). Unit tests: `test/worlds.test.mjs`,
  `test/blocks.test.mjs`. Browser: `test/browser/check_world_save.py` (51 checks: `<work> <tiles-loading-server>
  <Thunderbird Blocks tile folder>`, the real tile saved in its own menu, a stand-in account server that reads uploads'
  types from the bytes and refuses mismatched records), `test/browser/check_blocks_tile.py` (12).

## Portals between block worlds (Dec 2026): Thunderbird Blocks round 9

Planned in `claude/classicube-round9-notes.md` (G1 to G14). Thunderbird Blocks version 7 finds a world's **gateways**
(touching portal panes of one kind) and says when the player walks into one; Raku names them and carries the traveller
on, as it does for tiles with ways (above).

- **Names** (`src/portals.js`, G2): `gate-1`, `gate-2`, … in the world record's optional `gateways` (with `lastGateway`, so
  a removed gateway's name is never given again); a world saved before round 9 has its gateways numbered in the shared
  order (smallest x, then z, then y; north-south panes first), read from its file (`readCw`, `findGateways`: a small
  gzip/NBT reader). The rules are the tile's `build\portal_worlds.py`; its test worlds and `expected.json` are copied
  in `test/fixtures/portal-worlds/` so Raku and the tile are checked against the same answers.
- **Where a gateway leads** (G4): an ordinary signpost in the world author's own account, keyed
  `<world's record key>.<gateway's name>` (e.g. `3n43qygdbls6i.gate-1`), its destination a world (`world`, with
  `entrance` the gateway to arrive through, or none for the start point), a place or a tile. Nobody else can redirect
  your gateways.
- **The trip** (`gatewayEntered` in `src/app.js`, G6): no signpost → "This doesn't lead anywhere yet." in the game
  (the tile's `note`, a yellow chat line, G11, G13); nothing usable → "The way is blocked."; one door → the screen
  between places (the world's title, "by @builder", its poster), the tab's address the way (`raku:way/<account>/<world
  key>.<gateway>`); several → Pick a door with Stay here (`step-out`: one step out of the gateway). A world in the same
  tile is handed over **in place** (`swapWorld`: `world-load` with `uri` and `arrive`, the music carrying on); another
  tile starts afresh (`enterWorldDoor`). Back and Forward follow the same rule. The tile places the traveller one step
  out from the gateway named, facing away (G3); a gateway the world no longer has: the start point and "The gateway was
  closed; you arrive at the start." A world that isn't a record yet: "Save this world to link its gateways." In a post
  (Play here): "Open this world in its own tab to travel through its gateways." (owner, Dec 8).
- **A world saved from a tab is that tab's world** (found on the owner's local walk, Dec 8): saving it for the first time
  makes the tab's address the world's own (`tabs.replace`: the same step in its history, nothing reloaded) and the world
  Raku knows is open there (`onSaved` in `src/world-save-ui.js`, `worldSavedHere` in `src/app.js`), so its gateways
  lead somewhere at once, and Back, a reload or a shared link come back to it. Your own world saved again: its names
  and file brought up to date in place.
- **Tile → world** (G1): a tile's exit whose signpost names a world takes you there (`ways.js` reads world doors).
- **Test signposts** (RW8) name a world with a tilde before its key: `?sign=3n43qygdbls6i.gate-1:~3n4abc@pyxorium.com/gate-2`.
- **The Post button on a world's tab posts the world** (before, it posted the tile playing it).
- **Changes before leaving** (G7, step 4): your own world changed since it opened or was saved asks **Save and go / Go
  without saving / Stay** on the screen; Save and go has the game save it (`save-world`) and writes it straight back to its
  record (`saveQuietly` in `src/world-save-ui.js`: the same key, its title and licence, the gateways' names), then
  travels; when Raku can't (no upload permission yet), the ordinary sheet opens and you stay. Someone else's world: Go /
  Stay. Every save now writes the gateways' names (`gateways`, `lastGateway`, G2's overlap rule; a copy starts its own).
- **My worlds' Gateways** (G5, `src/gateway-pages.js`): each gateway of your world (its label or "Gateway 1"), where it
  leads, **Rename** (the label, in the world's record) and **Leads to…** (one of your worlds and the gateway you arrive
  through, or its start point; or a pasted Raku or `at://` link to anyone's world or tile; **Lead nowhere**); Save writes
  the signpost `<world key>.<gateway>` in your account. The "Raku" set gained `cafe.thunderbird.way.signpost`
  (`GATEWAY_SIGNPOSTS`, `coversSignposts`); a sign-in from before says **Sign in again to allow linking gateways** (the
  small window asks for "Raku" again, keeping the upload permission). The sign-in description's scope names the set, so
  it (and `deploy.yml`'s check) is unchanged.
- Unit tests: `test/portals.test.mjs`, `test/ways.test.mjs` (world doors), `test/blocks.test.mjs`. Browser:
  `test/browser/check_world_portals.py` (`<work> <tiles-loading-server> <Thunderbird Blocks tile folder> <portal worlds
  folder>`: version 7's candidate, `portal_worlds.py`'s output).

## Rolled worlds' recipes (Dec 2026): Mandala Blocks stage 4

Mandala Blocks (pyxorium/blocks-tiles, `tiles/mandala/`) rolls its worlds from a recipe: a generator, its version, a
seed and choices. The world lexicon gained an optional, generic `recipe` (`#recipe`: `generator` and `version` required,
`seed` 0 to 2147483647, `choices` an object each generator names the keys of) and `mandala` among the pack's known
values. Decisions: `claude/mandala-blocks-notes.md`, "Stage 4" (S4-1 to S4-6).
- **Checked before writing and when reading** (`readRecipe` in `src/worlds.js`): the lexicon can't limit `choices`, so
  Raku does: at most 16 keys, keys up to 32 characters, values strings up to 64 or whole numbers. A recipe that fails is
  left out; the world still saves.
- **One rule for writing** (S4-3, `src/world-save-ui.js`): the tile's recipe when `world-saved` carries one (a world it
  rolled itself), otherwise the record's own: saving again, Save as a new world, a copy (it names the original and
  carries its recipe), and a rolled world opened and saved in Thunderbird Blocks. A world the tile rolled itself in a
  tab that opened someone else's world is a new world of your own, not a copy of theirs.
- **The recipe line** (S4-4, `recipeLine`): on a world's row in My worlds and on a world post's card, under the size and
  licence, in Mandala Blocks' own words ("Rivers · 8 points · Desert stone · seed 4422"); a value Raku doesn't know is
  shown as it is; a generator or version Raku doesn't know: "Rolled by mandala v2 · seed 4422"; no recipe, no line.
  `test/fixtures/mandala-v1-titles.json` holds the generator's own title for every family, point count and palette
  (version 1 is frozen), and the unit tests compare. The post box's help line names the tile that plays the world.
- Unit tests: `test/worlds.test.mjs` (its lexicon copy, `test/fixtures/cafe.thunderbird.blocks.world.json`, is the tile
  repo's). Browser: `test/browser/check_world_recipes.py` (`<work> <tiles-loading-server> <Thunderbird Blocks tile
  folder> <Mandala Blocks tile folder> <blocks-tiles mandala folder>`: the real Mandala Blocks in Raku).

## A pet that comes along (Dec 2026): Dango Blocks

Dango Blocks (pyxorium/blocks-tiles, `tiles/dango`) is a block tile where your own Atmochi pet walks with you in a small
world rolled from it. The tile draws everything; Raku reads the pet and hands it over (`src/companion.js`; the messages are
written down at the top of the tile's `build/page-dango/tile-host.src.js`; decisions: the project's
`claude/dango-blocks-plan.md`, DG4 to DG6, DG18 to DG21, DG42).

- **Which tile:** one that ships `/dango-gen.js` and was published by an account in `PET_TILE.accounts` (thunderbird.cafe, or
  colorado.atprotocol.space for test copies). The same files published by anyone else get no pet, so they never learn who is
  signed in. A republish or a test copy needs no change here.
- **The pet:** the signed-in account's own `dev.arigonzalez.atmochi.pet/self` and `.room/self`, public records, read before the
  tile starts (it takes its welcome only in its first 0.6 s; `PET_TILE.waitMs` at most). "Character in tiles" set to Off means no
  pet: tiles then hear that no one is signed in. No pet, or signed out: the tile's own tea room. When something can't be read,
  Raku says so.
- **"Character in tiles" Off says so** (Dec 27 2026): "popcorn tea stayed home: …" in Raku's own message line, above the game, until
  closed or the setting changes. Not for an account with no pet, a pet switched off in the game, or a post that started by itself.
- **The picture of the pet's room** (Dec 27 2026; Atmochi's maker said yes), for the frame in the house (`src/room-picture.js`):
  `/banner.png` of the web tile Atmochi publishes from the account ("Share as a Web Tile"). No record points to that tile, so the
  account's tiles are looked through for one with Atmochi's six files, a description naming atmochi.pet and a picture described as
  "<the pet> in its room" (never its name alone). Its size, hash and type are checked, hidden accounts and tiles left out, and the
  record is read afresh each time (only the room is hung, cut out of Atmochi's wide card: `PET_TILE.picture.room`), since Atmochi rewrites it whenever the room changes. Your own home gets your room; a saved home
  you visit, by its address, a post or a gateway, gets its owner's (`hangRoom`, `roomFor`), read by the owner's DID alone, so nothing
  says which world is open. It holds the tile up for at most `PET_TILE.picture.waitMs`; without one the tile hangs its own dango.
  The published game forgets the picture of a visited home it starts in, so Raku sends that world once more (`fromBlocks`' hello);
  not needed once the game is rebuilt.
- **Signed in while it's open** (or another account, or "Character in tiles" turned on): when that account has a pet, a line over
  the tile offers to reload (`petLater`); never by itself, since unsaved building would go.
- **"Pet: off"** in the game (`pet-switched`) is remembered in this browser (`raku-pet-off`).
- **The saved home:** the first save of the pet's home writes `home: true` into the world's record (and into its entry in the
  private list). Opening the tile at its own address hands that world over; if several are marked, the one saved last. Saved
  again it stays the home; "Save as a new world" and copies (Make public copy too) are ordinary worlds.
- **Your home in My worlds** (Dec 27 2026; `src/world-home.js`): the world that opens says "Your home" (the same reading, `homesOf`),
  public or private, on your own page only; your other worlds that began in Dango Blocks (their recipe says so) have "Make this my
  home". It marks the new one first, dated to win, then takes the mark off the others; each record is read again just before it is
  written, and nothing but the mark (and the new home's `updatedAt`) changes. If an old mark can't be taken off, Raku says which.
  A world saved in place reads its own mark first (`homeNow`), so an old home still open somewhere doesn't take over again.
- **Gateways:** from Dango Blocks into a Thunderbird Blocks or Mandala Blocks world, Raku stays in Dango Blocks
  (`PET_TILE.carries`, `staysInTile` in `src/app.js`), so the pet comes along. Such a world saved there keeps naming its own tile,
  until it holds a block only Dango Blocks has a picture for (`petTileRef` in `src/worlds.js`).
- **Not in rooms yet:** a room's welcome carries no pet.
- **The pack of each game** (Dec 27 2026): Raku remembers the pack chosen last in Thunderbird Blocks, Mandala Blocks and Dango Blocks
  apart (`createPackMemory`, `raku-blocks-pack-<game>`), rooms included; which game a tile is comes from the files it ships
  (`blocksGame`), so a new address changes nothing. A game without its own yet has the one kept before for all of them
  (`raku-blocks-pack`). A world's own pack still wins.
- Tests: `test/companion.test.mjs`, `test/room-picture.test.mjs`, `test/world-home.test.mjs`, `test/blocks.test.mjs`. Browser: `test/browser/check_companion.py` (`<work> <tiles-loading-server> <Thunderbird
  Blocks tile> <Dango Blocks tile> <test-pets.js>`, the last from `C:\thunderbird-cafe\thunderbird-blocks\build\page-dango`; it
  holds Atmochi's art, so it's in no repo).

## Building together in a room (Dec 2026): Thunderbird Blocks, stage 3

Thunderbird Blocks' version 8 builds together in a room (`claude/blocks-multiplayer-plan.md`, BT1 to BT28): copies of
the tile shared live talk to each other through the room's live channel. Raku's part (stage 3) is answering each
person's own copy, as a tab does, through rooms-lab's `tileTalk` (0.14.0: the room page says which tile a message came
from and carries the answer back to that frame; nothing new crosses between computers). `src/room-blocks.js`:
- **The welcome** (BT6, BT22, BT27): the person's room name shortened (a signed-in handle's first part, white; a typed
  name, grey; letters, digits, `_` and `.`, at most 16), the Builder they picked last in this browser
  (`raku-blocks-builder`, as the pack), the pack; no world: every copy starts in Soria Moria. It goes at once (the tile
  waits 0.6 s).
- **"Open a world…" under the tile's card** (BT27): your worlds listed (signed in), or a pasted world link; it opens in
  your own copy only (`world-load` with `own` when it's yours), so Build together starts there with its address. Greyed
  while your copy is in a session (the tile's `session-state`; BT25: a session ignores it).
- **Saving** (BT5, BT26): Save level brings Raku's sheet over the room, as in a tab; the tile's `world-saved` says whose
  world it is (`uri`, the session's), so the owner saves in place and others a credited copy (round 7's rules). Then
  `world-recorded { uri, title, inPlace }` tells the tile, which tells everyone when it was a save in place of the
  session's own world: the yellow line in every game, and under the card "Sam saved Storybook Cove · Open in a tab"
  (the world in a new Raku tab; the room carries on). Save and join (`save-quietly`): saved in place with no sheet.
- **The session's gateway trip** (BT10): the owner's `gateway-entered` with `session: true`: the gateway named, its
  signpost read from the world author's account, Raku's own Save and go question first (over the room) when the world
  changed, then `session-trip`; a tile or a place: "This gateway leads to another tile: it opens in a Raku tab." and a new
  tab; nowhere, blocked, several doors: a note. Alone in a room, a gateway says to open the world in a Raku tab.
- **The session's next world** (`world-fetch`): read by its address by each person's own Raku (hidden accounts refused),
  with "You can build here, but only Robin can save this world." when it's all rights reserved and its owner isn't in
  the room.
- In a tab, the rooms' `live` messages aren't logged on the Messages panel (version 8 says its live hello in every tab).
- Unit tests: `test/room-blocks.test.mjs`. Browser: `test/browser/check_room_blocks.py` (`<work> <tiles-loading-server>
  <Thunderbird Blocks tile folder: version 9 since private worlds stage 3> <portal worlds folder> [--rooms-lab …]`): three
  Raku pages in one room through rooms-lab's real room page and relay (arrivals spread after a gateway trip since version 9).

## Building together on a private world (Dec 2026): private worlds stage 3

A session can be on a private world (`claude/blocks-private-worlds-stage3-scope.md`, S3-1 to S3-9), for a tile whose
hello says `together: 2` (Thunderbird Blocks version 9, Mandala Blocks version 4: their page keeps the gate). The
session's live messages still reach every copy in the room; the gate is the honest copy's (S3-1). `src/room-blocks.js`:
- **"Open a world…"** lists Private, Shared with me and Public (S3-4); a pasted `at:space/…` link opens if one of this
  browser's sign-ins can (`readPrivateAs` in `src/app.js`: the builder's, else a friend's that was added).
- **may-join** (S3-1, S3-3): before joining, the tile asks; yes when a sign-in here can open the world, with the builder's
  name for the tile's "Only people … added can join".
- **The one-tap add** (S3-2): the tile's `session-info` says a session started; its builder starting it gets a box over
  the room (the room's signed-in people ticked, typed names greyed, the line that the room carries the building to
  everyone in it), read-only through the world's memberspace; a friend starting one on someone else's world gets "Only
  @… can add people". While it runs, "Add people…" under the card: who's added, with Remove.
- **Removed while building** (S3-8): `removeWorldMember` tells anyone listening (`onMemberRemoved` in
  `src/private-worlds.js`), so a Remove in this box or in My worlds' Share box sends `session-remove` to the builder's
  copy, which takes them out of the session.
- **Saving** (S3-5, S3-6): Save and join and Save and go save the builder's private world back into its space
  (`allowPrivate`); a friend's Save is part D1's private copy; alone in the room "Who can see it" as in a tab, in a session
  no choice (a world never saved: Everyone, "To keep a world private, save it privately on your own first, then build
  together."). A save in place keeps naming the tile the world was made in when another tile saves it (MT6, `keptTile`).
- **Gateway trips** (S3-7): a private world's signpost from its own space; into a private world, its builder (leading)
  is told who can't follow, with Add them and go / Go without them / Stay; a copy whose sign-ins can't open the
  destination gets `world-fetch-failed` with `reason: 'private'`.
- Unit tests: `test/room-private.test.mjs`. Against Bluesky's own server code: the chat's
  `claude/blocks-private-worlds-tools/check-s3-pds.mjs`.

## The Wheel (Dec 2026): getting a link to a tile, and copying a tile to another of your accounts

The Wheel (`claude/raku-copy-tile-plan.md`, the owner's idea, Dec 15 2026) is Raku's workshop: a place in Discover, right
under Make a tile (`raku:discover/wheel`, a wheel icon), for tools that work on tiles and accounts. Its first
tool copies one of your tiles to another of your accounts: the same tile, every file the same, at a new address (begun
as a workaround when Colibri stopped showing tiles kept on Bluesky's servers, whose `getBlob` now redirects to Cloudflare
R2; useful for backups, moving server, publishing under a project account).
- **Where you start** (`src/wheel-page.js`): a gallery of your tiles, one section per account signed in here (the account
  in use open, the others folded until you tap their heading, each with its tile count), or a box to paste a tile's
  address (at:// or a Raku link). Only your own accounts' tiles: someone else's tile is refused plainly, as is a private
  tile. Copying lives only here, not on a tile's bar (owner: it's rare, and the bar is full).
- **The sheet:** the tile's name, which account it's in, how many files and how big; which of your other accounts it
  goes to (or Add another account, which asks for copying at once); "already has this tile" with its address, Open it,
  and Make another copy anyway; then the one extra permission, "Sign in again to allow copying tiles" (`copyScope()`:
  the set, uploads of any type, and `repo:ing.dasl.masl?action=create`, the tile record being another app's type, so it
  can't go in the set), after which the account in use stays the one you chose; then Copy: a row per file
  ("[12/21] /game.wasm 529 KB ✓"), a bar and "4.6 of 8.1 MB", Stop; the new address with Copy and Open in Raku, and a line
  that posts keep showing the old tile until edited. A failed file shows in red with plain words, the note that files
  copied so far are harmless, and Try this file again, which carries on. No CIDs anywhere (owner). Raku's sign-in
  promise is unchanged: copying is explained in the Wheel.
- **The work** (`src/copy-tile.js`, no DOM, stage 1): every file once, from Raku's kept files or the source's server
  (`sync.getBlob`, its redirect followed), checked against its CID; uploaded to the other account with its type, the
  server's reference kept only at the same CID; the same record with those references, a fresh `createdAt`, nothing
  pointing back, the manifest `cid` worked out again only if a server recorded a type differently (then said); read back
  and compared.
- `src/auth.js`: `createRecord`, `coversTileCopy`, and `keepUploads` keeping copying when an account that may copy signs
  in again for anything else. `src/config.js`: `TILE_COPY_SCOPE`, `copyScope()`, `declaredScope()` (and deploy.yml's
  line with it).
- Unit tests: `test/copy-tile.test.mjs`. Browser check: `test/browser/check_wheel.py` (both tools; file reads answered
  with a 307 to another host, as Bluesky's servers do).

**Get a link to a tile** (`claude/raku-wheel-link-plan.md`, Dec 24 2026), first on the page: paste a tile's address in any
form Raku reads, Convert, and get a link to give someone. No sign-in.
- **The forms** (`src/tile-links.js`, no DOM or network): Raku (first every time; a tile in the front tab plays by itself),
  lexicographer.space, appmosphe.re, PDSls, Taproot, the plain address (not webtil.es, whose tile page is gone; its old
  links are still read). The list shows only those that fit: a
  record that isn't a tile gets Raku only if it opens there, then the explorers. Always with the account's DID, so a link
  survives a handle change. Open goes to a new Raku tab, or through the link message.
- **The result** (`src/wheel-page.js` `drawLinkTool`) names the tile and its account; a missing tile gets no link; one whose
  server doesn't answer gets the link and a line saying it wasn't checked.
- **Private tiles and worlds** (`at:space/…`): Raku, PDSls, Taproot and the plain address (the two explorers tried with a
  real private tile). The tool never reads them, so it says "A private tile"; it says that the link adds nobody, what the
  other person needs, and where people are added. For another app's space, Raku is left out.
- `src/address.js`: an `at:space/…` address inside a PDSls or Taproot link is read back, in the address box too.
- Unit tests: `test/tile-links.test.mjs`.

## Saving a tile's state (Dec 2026): a tile post's new-tab arrows carry it

Rung 1 of a ladder for saved state (`claude/tile-save-state-notes.md`, SS1 to SS15; asked for by Colibri's popouts):
a playing tile that can save its state takes it along when you open its post in a new tab. Its own small protocol,
version 1, in the loaders' envelope (`tiles-protocol-up-state-payload` / `-down-`): the tile says
`{ type: "hello", version: 1 }`; Raku answers every hello with `{ type: "start", data }` (`null` to start fresh); Raku
asks `{ type: "save", id }` and the tile answers `{ type: "state", id, data }` with plain JSON.
- **Both arrows** on a playing tile post (the card's corner and the expanded view's New tab, SS14): Raku asks the
  post's tile, waits about a second, and takes up to 1 MB of plain JSON. Then the post's copy stops (a move, not a copy;
  Autoplay won't start it again by itself), the new tab opens, and its tile's hello is answered with the state:
  "Your progress isn’t saved when you close this. To keep it, save the tile as a file." Nothing flows back to the post.
- **When the move fails** (no answer in time, too big, not plain JSON, `null`): the new tab opens fresh, its tile gets
  `start` with `null` and the tab says "This tile started over."; the post plays on. **A tile that never says hello** is
  untouched: the arrow works as it always has, with no question, no line. After a trip through a way, the arrow opens the
  way taken, as before, with nothing carried.
- **Kept nowhere:** the state stays in Raku's memory until the new tab's tile says hello, and is handed over once (not
  in the tab's history: Back, Forward or a reload start fresh; closing the tab drops it). Only the tile asked can answer.
  None of these messages shows on the Messages panel. Rooms don't answer the hello yet (a tile there plays without it).
- `src/save-state.js` (no DOM): the messages, `jsonBytes`, `checkState`, `createStateHost` (the questions, the one-second
  wait, what each new tab is handed). `src/app.js`: `fromState`, `stateNote`, `player.canSave` / `saveState` / `carry`.
  `src/discover.js`: `openTab` behind both arrows.
- The test tile: State Counter (`at://did:plc:fu65uxhacwbm75zdaop467wu/ing.dasl.masl/3n4xmhhqp2cnx`, from
  pyxarium.com; its files in `test/fixtures/state-counter/`). Unit tests: `test/save-state.test.mjs`. Browser check:
  `test/browser/check_save_state.py` (35 checks).

### Rung 2: a tile file with its state inside (opening)

A `.tile` file may carry the tile's saved state (the "sandwich", `claude/tile-save-state-notes.md`, R2-1 to R2-10): the
plain file, then one last DAG-CBOR block `{ $type: "tile-state", version: 1, tile: <CID link of the header's bytes>,
data }`. Readers that know nothing of it open the file as a plain tile. Raku now opens it with its state:
- **The reader** (`src/tile-file.js`, in its worker) works out the header's CID (a DAG-CBOR CIDv1, sha-256 of the header's
  bytes) and takes the **first** block of that type: the tile is handed `data` only if `tile` is this file's header CID,
  the block is at most 1 MB, `version` is 1 and `data` is plain JSON (depth up to 64). It answers `state`:
  `{ status: 'ok', data }`, or `none`, `other-tile`, `too-big`, `not-json`, `other-version`. A block whose hash is wrong
  refuses the whole file, as before. Other DAG-CBOR blocks (a saved tile's proof) are passed over, also ones that don't
  decode; a state block doesn't count as a proof. The state block is read with the reference's rules, not the header's
  limits; one over 1 MB is read only far enough to see its type. Copied from `scripts/lib/tile-state-file.js` in
  `pyxorium/state-counter-tile`.
- **The file's tab** hands `data` to its tile's first hello, once, as rung 1 hands a new tab its state (Back, Forward or a
  second hello start fresh). The file's bar stays at the top; a note at the bottom says "Opened with the progress saved
  in this file. Your progress isn’t saved when you close this. To keep it, save the tile as a file." When Raku won't hand it over, the tile starts fresh and
  the note says why ("The progress saved in this file is for a different tile / too large (over 1 MB) / couldn’t be read /
  in a newer format, so this tile started over."). A file without state, or a tile that never says hello: as before, no
  note. Saving a tile with its state: below (build 3).
- Fixtures: the two real samples in `test/fixtures/tile-state/` (from `state-counter-tile` `df74f64`; tile CID
  `bafyreie5vtukjaeqhpzzabxf66hp7yec53dlw4ivjwcttmic5pkgfw72au`). Unit tests: `test/tile-file-state.test.mjs`. Browser
  check: `test/browser/check_file_state.py` (29 checks).

### Rung 2: saving a tile file with its state (build 3)

"Save this tile as a file" can now put the tile's progress in the file (`claude/tile-save-state-notes.md`, R2-7, R2-9,
R2-11 to R2-15):
- **Where:** the save button after the open-file button, on an ordinary tile's tab as before and now also on a tab
  opened from a file (R2-11). After a reload a file's tab has no file, so no button.
- **The box:** for a tile that said hello (rung 1's protocol), the button opens a small box under it: "Save this tile as
  a file", **Just the tile**, **With your progress**, and under the second, "Includes what you did in this tile. Anyone you
  send the file to can see it." Escape, a click elsewhere, the button again or another tab closes it. A tile that never
  said hello saves at one click, as before.
- **With your progress:** Raku asks the tile (`save`, about a second, up to 1 MB of plain JSON, as rung 1) at the click,
  then writes the file with the answer as its one last block, `{ $type: "tile-state", version: 1, tile: <the header's
  CID>, data }` (`withState` in `src/tile-save.js`, the reference's `addState` byte for byte). No answer, too big (also
  over 1 MB once written as DAG-CBOR) or not plain JSON: the plain tile is saved and Raku says "Saved “x.tile” without
  your progress: the tile didn’t hand it over. The file holds just the tile." (R2-15).
- **From a file's tab** (R2-9): the file's tile exactly as it came (its header untouched, so the same tile CID; a saved
  tile's proof blocks kept; "author not verified" stays), any old state block left out, the new progress last. **Just
  the tile** from a file with state gives the file without it. The file tab keeps the opened file's bytes for this: the
  reader's worker hands the whole file back once, and the tile's files are views into it (no second copy).
- **The name** is the tile's (`saveFileName`), with or without progress, from either kind of tab (R2-13). Raku's line:
  "Saved “x.tile”. Your progress is inside." (and, for a published tile, whose tile it is, as before). A save's result
  (and "Couldn't save …") stays in Raku's line until its × or the next line (R2-16; `say(text, { keep: true })`); every
  other line still goes after 6 seconds.
- `src/tile-save.js`: `stateBlockValue`, `withState`. `src/app.js`: `saveTileFile` (the box or one click), `toggleSaveBox`,
  `saveNow`; a file tab's `p.saveFile`. `src/save-state.js`: `SAVE_FILE_WORDS`. Unit tests:
  `test/tile-save-state.test.mjs` (against the reference writer, copied unchanged from `state-counter-tile` `df74f64` into
  `test/fixtures/tile-state/reference/`). Browser check: `test/browser/check_save_file_state.py` (50 checks).

## Try it

```
npm install
npm test
npm run dev
```

Then open http://127.0.0.1:5180/ (127.0.0.1, not localhost). `npm run dev` runs without the page's
security policy (Vite's dev server injects its own scripts); to see the page exactly as published:

```
npm run build
npm run preview
```

and open http://127.0.0.1:5181/.

## Files

| | |
|---|---|
| `src/config.js` | every setting: Raku's address, the loading server, limits, picks, the page policy |
| `src/lab.js` | the lab setting for mixed sources (`#lab-pieces=on` / `=iroh` / `=off`), off by default |
| `src/address.js` | the address forms the box accepts |
| `src/net.js` | careful fetching (https, public hosts, time and size limits): renderer-host's, passed on |
| `src/resolve.js` | handle → account → server → a tile's record (kept 5 minutes for opening; and any record, for renderer tiles); a DID's PLC history, for signed videos |
| `src/tiles.js` | a tile's files (adapted copy of the site's `src/lib/at-tile-loader.js`), its declared size |
| `src/prefetch.js` | preparing a tile while its card shows: its page, then its smaller files, fetched early into the kept files (no DOM) |
| `src/moderation.js` | the coded hide list and Bluesky's moderation |
| `src/tabs.js` | the tabs as data (history with a state beside each place, the cap, the page address) |
| `src/app.js` | the page: tab strip, address bar, panes, the first screen |
| `src/picks.js`, `src/picks.baked.js` | the first screen's picks as baked by `npm run bake-picks` (`scripts/bake-picks.mjs`; banners in `public/picks/`) |
| `src/wheel-page.js` | the Wheel in Discover: the link tool; the copy tool's gallery, paste box and sheet |
| `src/tile-links.js` | the link tool's forms: which links fit a pasted address, and what to say beside them |
| `src/save-state.js` | saving a tile's state: the messages, what's worth carrying, the one-second question, a new tab handed its state once (no DOM) |
| `src/copy-tile.js` | copying a tile to another of your accounts: reading, checking and uploading its files, writing its record (no DOM) |
| `src/frame-guard.js` | refusing to run inside another site's frame |
| `src/icons.js` | Raku's own icons, drawn (back, forward, reload, new tab, close, shelf, star, person; stage 6: compass, search, news, people; stage 6c: clock, brush) |
| `src/shelf-store.js` | your shelf as data (this browser's storage, Export and Import) |
| `src/shelf-pages.js` | the Shelf's pages: your shelf and an account's tiles |
| `src/typeahead.js` | handle suggestions under the address box (adapted copy of Daisy's) |
| `src/tables/` | tables: the shared core, the two games' drivers, their routing rules (copies), saving (`saving.js`) and the games' record checks (copies); stage 5: Daisy's start screen (`daisy-start.js`), a table across two computers (`daisy-online.js`), signing in to sit (`daisy-sit.js`), what this browser keeps (`daisy-keep.js`) and the relay connection (`relay-connection.js`, a copy of the Daisy page's) |
| `src/auth.js` | signing in: accounts on this browser, the current one, what each sign-in covers, Always, saving a record |
| `src/signin-ui.js` | the sign-in form, Raku's dialog, the blocked-window choices |
| `src/account-menu.js` | the account button and its menu |
| `src/cards.js` | tile cards and account chips, pictures loaded as they come near |
| `src/discover.js` | stage 6: the Discover page (sources, Tile news, Tile posts, Recent tiles, Following, search results, previews; Make a tile) |
| `src/following.js` | the newest tiles of the accounts on your shelf, and "New since your last visit" |
| `src/tile-posts.js` | tile posts (Nov 2026): finding the accounts (the relay, and its fallback), reading and checking `cafe.thunderbird.tile.post` records, newest first |
| `src/play-here.js` | Play here (Nov 2026): the size rule, one tile at a time, the out-of-view timer; round C: how expanding moves, where a portal leads, the trail of places in a post; Autoplay: the remembered choice and when a tile starts by itself (the frame itself is `playInPost` in `app.js`) |
| `src/expand-view.js` | round C: a tile post's tile expanded to Raku's window (the bar, the tile pinned and moved, never reloaded) |
| `src/recent.js` | stage 6c: Recent tiles, appmosphe.re's list read carefully and moderated |
| `src/marks.js` | stage 6c: when you last visited Following and Recent tiles (this device only) |
| `src/search.js` | search: matches here in the browser, then appmosphe.re (only the tile addresses are read) |
| `src/posts.js` | a post as data: text and facets, pictures, link cards, a linked tile, labels |
| `src/post-card.js` | a post drawn as a card |
| `src/bluesky.js` | public reads of feeds and posts (one server, `APPVIEW` in config) |
| `src/link-message.js` | the link message: where a link goes, Open / Cancel |
| `src/renderers.js` | renderer tiles: what a renderer is handed, what it may ask for (tp-data); the picture, piece and link rules are renderer-host's, passed on |
| `src/s2pa.js`, `src/s2pa-check.js` | signed videos (S2PA): a piece's signature checked (with `@noble/curves`), and whose key it was when the record was made: renderer-host's, passed on |
| `src/ways.js` | ways: reading a tile's `/ways.json`, signposts, places and doors; the way messages; test signposts |
| `src/portals.js` | portals between block worlds (round 9): reading a world's file, finding and naming its gateways, the gateway messages |
| `src/gateway-pages.js` | My worlds' gateways (round 9): where each leads, Rename, "Leads to…" |
| `src/sprite-games.js` | sprite games and the Game Host Kit: a game's messages (host, player, the character with its entry, open-profile), the character from rpg.actor's Compendium or the account's own record, or the account's Atmochi pet (its record, the trim's arithmetic), "Character in tiles" and the menu's line |
| `src/pet-sheet.js` | Atmochi pets (Nov 27 2026): the browser's part of getting a pet's sheet ready (the empty band above the pet cut, drawn twice as big, pixel for pixel) |
| `src/game-saves.js`, `src/game-save-ui.js`, `src/games/` | game saves: which tile may save what, the tile running in a tab or a tile post, the record checked and filled in, Raku's prompt (in a tab, or over the window for a tile post); each game's record check (a copy from the game's repo) |
| `src/engine-runner.js`, `src/engine-worker.js` | Prism (Nov 2026): a saved game checked by running the game's own engine: only an approved engine by CID, fetched and hashed, run in a worker with a time limit |
| `src/about-page.js` | the About page: what Raku keeps, who it talks to, how tiles are kept in their box, installing Raku |
| `src/app-shell.js` | stage 9: installed or not, the service worker's registration, the update rule, the install offer, the tabs in the title bar |
| `src/room-tab.js`, `src/room-words.js` | rooms step 1: the room tab hosting rooms-lab's room (the join screen, invites, one room at a time, the rejoin after a reload); the words and links, tested in Node |
| `src/style.css` | the look: raku pottery, turquoise, dark only for now; every colour named on `:root` (light-mode groundwork) |
| `public/` | `CNAME`, `robots.txt`, the icon (`icon.svg`, and `favicon.ico`, `favicon-32.png`, `apple-touch-icon.png` for other sites); stage 6: `card.png` (the link card) and `banner.png`; stage 9: `manifest.webmanifest`, the app icons, `sw.js` and `offline.html` |
| `.github/workflows/deploy.yml` | test, build, check the policy is on the page and the sign-in file (`client-metadata.json`) names Raku's address, publish to GitHub Pages |
| `lexicons/`, `scripts/publish-lexicons.mjs`, `lexicons-published.json` | Raku's one permission set, "Raku", and its publish script (Nov 2026) |
| `src/tile-post-write.js`, `src/post-box.js` | writing tile posts: the record and writing it (no DOM), the post box and Write a post |
| `src/tile-file.js`, `src/tile-file-worker.js` | tile files (Nov 2026): reading a `.tile` file (checked file by file, in a worker), the files for its tile, the files opened this visit; a file's saved state (Dec 2026, rung 2) |
| `src/tile-save.js` | saving a published tile as a `.tile` (Nov 2026): its files, where it came from, the signed proof carried unchecked; a tile file with its state (Dec 2026, rung 2, build 3) |

## Browser checks (in the chat sandbox)

`test/browser/` holds the checks run in the Claude chat sandbox (Playwright with Chromium): `servers.mjs`
(Raku's page and an "outside" server), `loader-replica.mjs` (the loading server's own files, run locally)
and `check_page.py` (126 checks: tabs, addresses, sizes, moderation, what a tile can reach, phone width,
framing, both tables played to the end against the bot), and `check_signin.py` (66 checks, stage 4:
signing in from the prompt, the bar and the menu; Allow once, Always and a save without asking; the sign-in
growing game by game; several accounts; signing out; a blocked window and "Sign in in this tab instead";
the saved records passing the games' own checks; the phone). They need a bundle of `src/main.js` and a copy of the loading server's `public/` folder; see the
top of each file. For the sign-in checks the bundle swaps in a stand-in for the sign-in library:
`esbuild src/main.js --bundle --format=esm --alias:@atproto/oauth-client-browser=./test/browser/oauth-standin.js`.

`check_app.py` (66 checks, stage 9) runs the same way as `check_page.py`, with the bundle made with
`--define:__RAKU_BUILD__='"test-1"'` as well (servers.mjs answers `/version.json` with that id, like the built site):
the manifest as Chromium reads it, the icons, no worker in an ordinary tab, the worker when installed (emulated) and
its ground rule, the tabs in the title bar (a stand-in `navigator.windowControlsOverlay`), the offline page and coming back online, the update note and the one start-up reload, the Install
row, the About page's section, the phone.

`check_discover.py` (206 checks, stage 6, 6c and the About page; Tile posts among the sources; since Nov 9 the first screen's Tile news row holding its place, on a computer and a phone, with the feed held back, empty or failing) runs the same way as `check_page.py`: Discover's columns at four widths,
Recent tiles (appmosphe.re's order, hidden ones, checked handles, blurred and icon pictures, More, "New"; repeats as one card with "+N earlier versions", the page filling itself, More adding to the count, the line opening the account's page, the phone), Make a tile
(the groups, the cards, Open in a new tab, the phone), the About page (its three links, its outside links, what it says, the phone),
Following (order, hidden ones, "New"), search from the box and from Discover (nothing sent while typing, one request
with only the words), a word with a dot as a handle first, Tile news from a stand-in feed with a post linking a tile,
hand-picked posts mixed in by date, loading the next batch on scroll (and More without IntersectionObserver), labels, replies with their thread, the link message (Cancel, Escape, Open with no opener), a post's address in the box, the phone.

`check_write.py` (40 checks, Nov 2026: writing tile posts and the one sign-in) needs only `servers.mjs` and a bundle
with the stand-in sign-in (which expands "Raku" into the grouped form Bluesky hands back); everything outside is a
Playwright route. `check_signin.py` and `check_lounge.py` were written for the per-game permissions
and still expect that wording (`check_room.py` was brought up to date in Dec 2026): update them the next time they're run (they need the site's game files, the loader
replica and the relays staged).

`check_hearts.py` (28 checks, Nov 2026: hearts on tile posts) runs as `check_post_links.py` does (a bundle with a
stand-in loader, `servers.mjs`, everything outside a Playwright route; the sign-in stand-in's `standin-nohearts` leaves
hearts out of the grant): the row's place, counts (distinct, hidden accounts left out), giving and taking back, the
record, quick taps, a failed save, Refresh, the Share menu leftward, switching accounts, a post's page, signed out,
an older sign-in (approved again, or not), the light look, the phone.

`check_comments.py` (52 checks, Dec 2026: comments on tile posts) runs as `check_hearts.py` does (the sign-in stand-in's
`standin-nocomments` leaves comments out of the grant): the bubble and its counts (hidden accounts left out and not read),
the bubble opening the page and going to the box, the rows (oldest first, plain text), the counter, posting (shown at
once, the record, after a reload, the count on the list), a failed post, deleting (only yours, Cancel, a failed delete),
Show more, no comments, reading, a revised tile's post, signed out, an older sign-in (approved again, or not), signing
in in this tab, the light look, the phone. It fails on a build without comments (no bubble).

`check_sprite_games.py` (55 checks since Nov 27 2026: `<work> <tiles-loading-server> <cosmic-junkyard tile folder>`)
runs the real Cosmic Junkyard through the loader replica with stand-ins for rpg.actor and an account server: signed out,
signed in (the Compendium, an own record), "Character in tiles" (Off and back; Atmochi: a pet trimmed and doubled, its
sizes, no from or entry, the size it's drawn; rpg.actor again on the same account; an account with no pet), a second
game, the old switch's list moved in, the About page, and the menu dark, light and on a phone.

`check_game_saves.py` (42 checks, Nov 2026: game saves) runs as `check_sprite_games.py` does (the real tile loader, the
loader replica with the loading server's `hosts.js` and `public\`, `servers.mjs` and the bundle made by the check
itself), with Cosmic Junkyard version 2's repo folder as its third argument (its `tile\` and `scripts\check-run.mjs`):
four real runs at once (about 45 seconds), then signed out (sign in, then ask; No; Allow once with moves, the record's
game and its replay; "Saved ✓" and See it), a sign-in from before game runs (approved again in the small window), Always
and the next run saved without asking (the menu's "Saves without asking", Turn off), a copy of the game at another
address (no can-save, not-allowed), a made-up record (invalid). The sign-in stand-in's `standin-nogames` leaves game
runs out of the grant.

`check_play_here_games.py` (48 checks, Nov 2026: games in tile posts) runs as `check_game_saves.py` does (same three
arguments), with Cosmic Junkyard posted as a tile post on Discover → Tile posts, and a post of a tile whose way leads to
it: Play here, the character (the account's own record) and can-save, the sprite button and the menu; a real run saved
with its moves (the prompt over the window, the post dimmed, Allow once, the record's game and its replay, Close giving
the keys back, See it); the way post (no can-save on its own tile, not-allowed; through the way to Cosmic Junkyard inside
the post, then can-save; expanded, the sprite button opening the menu with Raku's bar over the expanded view, Escape
closing only the menu; from Full screen, full screen left first; the prompt over the expanded view; No; Stop mid-prompt
saving nothing); the game's own post in Full screen (a save leaves full screen for the prompt; Always; the next save
without a prompt, still in full screen); signed out (the button opens the menu to sign in). Two real runs at
once (about 45 seconds).

`check_prism_saves.py` (56 checks, Nov 2026: Prism) runs as `check_game_saves.py` does, with pyxorium/prism-tile's
folder as its third argument (every file of its `tile\` folder, run as published): signed in, can-save; today's daily
game played by clicking, Save, the engine fetched by its CID and the game replayed in it before the prompt; the label and
words; Allow once, the record (its game, its engine, exactly the lexicon's fields) replaying through prism-tile's own
`engine.js` and `checkRecord`; a second daily game the same day ("Not saved", the account's repo read, nothing written,
not-allowed); free play twice (labelled, saved both times); a changed score and a free play game claiming to be daily
(invalid, no prompt); a copy at another address (no can-save, not-allowed); Cosmic Junkyard's can-save unchanged; a
version whose engine isn't approved (not-allowed, never fetched); a sign-in from before Prism (approved again in the
small window); Prism in a tile post (Play here: the prompt over the window, the record naming the version the post
plays). The engine's worker is bundled beside Raku's page, as Vite builds it.

`check_kit_games.py` (43 checks, Nov 2026: the Game Host Kit) runs as `check_sprite_games.py` does (the real tile
loader, the loader replica, the bundle made by the check itself), with a fourth argument, the Game Host Kit's folder
(`C:\thunderbird-cafe\game-host-kit`: its `examples\tile\` is the demo tile, run exactly as published) and Cosmic
Junkyard's `tile\` folder third: signed out (host, player as no one, "ready"; Save hidden and the demo's note; a v 2
hello), signed in (the player, the character with did, from and the whole entry, its stats drawn), "My profile" (the
link message, "Open profiles in", Blacksky sharing the posts' choice, Cancel, nothing opened; bad DIDs ignored; one a
second), the switch and another account (each change told once; the own record as the entry), ten hellos more (no more
characters than the load has left) and a reload (afresh), and Cosmic Junkyard (its character, can-save, a record 40
deep and one over 64 KB refused as invalid with no prompt). It listens inside the tile on the same `data.js`, so it
sees exactly what a game hears.

`check_tile_files.py` (29 checks, Nov 2026: tile files) sets itself up as `check_renderer.py` does (a copy of Raku
bundled with the stand-in sign-in, and the reader's worker bundled beside it as Vite builds it; `servers.mjs` and the
loader replica), with three arguments: the work folder, the loading server folder and a `.tile` file saved by the
Foundry (a Glass Lantern): the button beside the address box; opening with it, with Ctrl+O and by dropping (the cover
over a running tile); the lantern running on its own random name under the loading server, its program and config from
the file, nothing fetched from any account server; the tab's name, icon, address and note; no star and no Post; the
worker used; a changed file and a text file refused with a note and no tab; after a reload, the tab's "open the file
again" and its button; the phone (the button after the address box). `--break=hash` or `--break=drop` builds a copy
with one safeguard removed, to show the check catches it.

`check_file_state.py` (29 checks, Dec 2026: tile files with their saved state) sets itself up as `check_tile_files.py`
does, with two arguments (the work folder and the loading server folder): the real State Counter samples
(`test/fixtures/tile-state/`), the file with count 42 opening at 42 with the counter's "picked up where you left off" and
Raku's note at the bottom (the file's bar at the top); a tap counting on; Back starting fresh; the plain sample with no
note; a file with state dropped while another tab is in front; the broken kinds made from the plain sample (as the
reference's `madeFile`: state for another tile, too big, not JSON, another version), each at 0 with its reason; a damaged
file refused with no tab; the note's ×; the phone. `--break=carry`, `--break=once` or `--break=tile` builds a copy with
one piece taken out, to show the check catches it.

`check_save_file_state.py` (50 checks, Dec 2026: saving a tile file with its state) sets itself up as
`check_file_state.py` does, with the same two arguments, stand-in tiles opened from files and a stand-in account server
for the counter at its address: on a file's tab and a tile's tab, the save button and its box (title, both choices, the
line under "With your progress"; Escape, a click elsewhere, the button again, another tab); with progress, the file's
tile exactly as it came plus one state block (byte for byte against the samples), read back by Raku's reader and the
reference's; just the tile, no state block; saving again, one block; a file with another tile's state; tiles that don't
hand their state over (no answer, too big, not JSON, too big as DAG-CBOR) saving the plain tile with Raku's line; a tile
with no hello saving at one click; the save line staying past 6 s with its ×, replaced by the next line; the phone.
`--break=box`, `--break=state`, `--break=old`, `--break=filetab` or `--break=keep` builds
a copy with one piece taken out, to show the check catches it.

`check_tile_save.py` (28 checks, Nov 2026: saving a tile as a file) sets itself up as `check_tile_files.py` does, with
two arguments (the work folder and the loading server folder) and a stand-in account server (records, files, and the
proof as a CAR): a probe game at Cosmic Junkyard's address (it says the sprite games' hello and shows Raku's answers); the
button only on a tile's tab, after "Open a tile file"; the download and its name; the note line (the author, the game's
note, the ways note); no file fetched twice; the proof asked once; the file read back by Raku's reader (its files, where
it came from, the proof) and by Robin's `CARTileLoader` (when `/home/claude/interop/robin-reads.mjs` is there); the file
opened again (running, the hello answered, never "can-save", "author not verified", and since build 3 of rung 2 the save button there too); a file that
doesn't match its address (nothing saved); no proof from the server (saved without it); the phone. `--break=hash` builds
a copy that skips checking each file against its address, to show the check catches it.

`check_prepare.py` (39 checks, Nov 2026: preparing a tile while its card shows) runs as `check_post_links.py` does (a
bundle with a stand-in loader that asks Raku for a tile's page and then its other files, as the real worker would;
`servers.mjs`; everything outside a Playwright route): nothing in the first moment, a card on screen a second fetching
its page once, a pointer sweeping across fetching nothing, a resting pointer the small files and not one over 2 MB, a tile
over 25 MB never, opening fetching no kept file again and reading the record once after its page, the changed note
(Reload opening the new version) and the deleted one (× only), the note inside a tile post and Reload there, a touch,
data saver, the first screen's picks.

`check_post_links.py` (47 checks, Nov 2026: a tile post's page, Copy link and Share) needs only `servers.mjs` and a
bundle (tiles don't run: a stand-in for `@dasl/tile-loader` is enough); everything outside is a Playwright route, and the
share sheet and a refusing clipboard are stood in: the time and Open post (the page in this tab, Raku's Back), the page
(heading, All tile posts, the card with no ways in, the tab title), a shared link (one tab, no Back), the Discover
button from a post's page, a pasted PDSls link and a handle address, the collection's link message, the deleted, hidden
(author and tile) and tile-changed pages, the server unreachable and Try again, the menu (its items, the keys, Escape,
one at a time, a click outside), Copy link and "Link copied", Share via… (with and without words, cancelled), no share
sheet, the clipboard refused, the light look, the phone.

`check_posts.py` (152 checks, tile posts, Play here, round C and Autoplay) runs the same way as `check_discover.py`, with the loader replica
running too (`node test/browser/loader-replica.mjs <tiles-loading-server folder>`, port 80): posts from several accounts in order
(the relay's, the owner's, the shelf's), the author and time, the tile's card with its banner described by the post's
`alt` (or the tile's description), a hidden account (its server not asked) and a hidden tile, a deleted and a changed
tile ("This tile can't be shown."), over-long text cut, the right column's preview, opening a card in the tab and in a
new tab, Back, Refresh, the relay failing and unreachable (the note, the accounts Raku knows), the empty page, the phone;
Play here with stand-in tiles that really run: nothing running until Play, the tile in place of the banner in this tab,
the keys (focus, the ring, the label fading, a click elsewhere), a tile with ways (its exits' status, a dormant way
blocked at the portal), one at a time, the ×, a large tile's question (Cancel, Play anyway, not asked again) and a
too-large one, a brief scroll vs out of view, leaving Tile posts, the card's words, the About page, the phone (a tap,
16:9 at full width, a card under the sticky chips); round C: the expand button, the expanded view (over Raku's bars,
the tile opened to the stage and never reloaded, the bar, the keys, the history step, not stopping, a resized window,
Full screen), closing by ×, Escape and Back (and Escape pressed in the tile staying the tile's), stepping through while
small expanding first, travel inside the post (the screen, the place in the same slot, "Now in", Back to … arriving at
the portal, Pick a door and Stay here, a large place's question, a dormant way's note), shrunk back after a trip (the
card's line, its new-tab button opening the way taken, its Back to), the expanded view's New tab, stopping resetting
it, another tab coming to the front, the window opening and closing (400 ms, linear; an old test switch ignored) and
reduced motion's fade, the
phone (the bar in two rows, the tile edge to edge), the installed window with its title bar folded away (the bar's
buttons clear of the window's own, also after the window is resized, the bar moving the window)); Autoplay: off by default, the two switches, a tile showing starting by itself, quiet (no keys,
its label) until clicked, not taking over a clicked one, × meaning not again, never over 25 MB, scrolling past
starting nothing, remembered, expanding giving the keys, turned off stopping it, the wording, reduced motion, the
phone's "Tap".

`check_daisy.py` (63 checks, stage 5) bundles and starts everything itself (Raku's page with the stand-in
sign-in, the loader replica, daisy-tiles' stand-in relay, and the site's Daisy page bundled with a stand-in
sign-in) and plays Daisy on two and three "computers" (separate browser contexts): the start screen, opening
a table and the link, no relay to reach (the Joining box and its hint), the hover on Back to the start, signing in to sit, the join message, a reload and a relay restart mid-match, the phone
width, whole matches that re-check (`verifyMatch`), saving, full, held, leaving and coming back, a match
between Raku and the Daisy page (both ways), and the house version check. Usage at the top of the file.

`check_room.py` (100 checks, rooms steps 1, 3 and 4; its sign-in steps brought up to Raku's one permission, "Raku", in
Dec 2026) bundles and starts everything itself: Raku's page with the stand-in
sign-in, the loader replica, and the Rooms lab's own dev page and its real relay (`room-servers.mjs`, from a
rooms-lab folder: `--rooms-lab`; the relay's own sign-in check around a stand-in for Bluesky's `verifyJwt`, which
still refuses another audience or method). Raku pages and lab pages share rooms, both ways (the mixed room):
the Rooms card and the join screen, the "Rooms" window the first time, the pass for the rooms relay only, the code
never in Raku's address, the invite link, the house through Raku's loader, voice both ways, a tile opened for
everyone from Raku, a guest's screen through the house's approval, an invite opening Raku, typed names, the room
tab staying a room, one room at a time (Stay, Leave and join), a lab-made room joined from Raku, a reload and
Rejoin, closing the tab, a pasted invite, the page policy, the phone, the About page; Expand (step 3) in a browser
tab, in the installed window (the display mode stood in) with another tab in front and back, on a phone, and
closing the room tab while expanded; the call bar (step 4) under the address row with another tab in front, Mute
from it, the room tab's marker (the ring, the dot, a click folding and unfolding the bar), the bar opening by itself
for a guest's request and Allow from it, Pop out with the floating window showing a shared screen under Raku's page
policy, Back to the room from the window, and on a phone the bar above the toolbar, its chip and the tabs sheet's
marker.

`check_picks.py` (17 checks, Nov 2026: baked picks) sets itself up like `check_renderer.py` (a copy of this folder with a
test bake, bundled, `servers.mjs`; no loader replica). Usage: `python3 test/browser/check_picks.py <work folder>`. The
baked cards whole while every record read and moderation lookup is held back; Raku's own /picks/ pictures; a missing
baked file falling back to appmosphe.re; a pick hidden since the bake removed; a changed record's words and banner
swapped in (one picture); an unchanged pick asking appmosphe.re for nothing; an unreadable record leaving the baked
card; a pick with no bake loading as before; a baked card opening its tile. 8 of its checks fail on the code before
the bake.

`check_look.py` (149 checks; Nov 2026: light mode; Dec 2026: the dark styles) needs only `servers.mjs` (tiles needn't run: a small stand-in for
`@dasl/tile-loader` is enough). Usage: `python3 test/browser/check_look.py <work folder>`. A dark device dark as
before; the device turning light and back while Raku is open; the Look row and the Light style row (signed out and signed in, above
Autoplay, the note on a dark device, six named buttons); each style chosen at once, by tap and by keyboard, the focus
kept, remembered over a reload; Dark hiding the style row; the first paint already in the saved look with Raku's own
script held back; Smoke and clay's dark top bar, address box and bowl with its menu light; the phone sheet (both rows on
one line, no sideways scroll); the offline page in each look, following the device; `theme-color` throughout; nothing
refused by the page policy; the Light style row (LM18): tapping all six styles at computer and phone width, the swatches
and the palette bar never move, each bar in its style's colours, pointing and tabbing previewing a style and moving away
putting the chosen one back, the bar hidden from screen readers. The first-paint checks fail without `public/look.js`, the bowl's after a reload without
`refreshBrandPots` once the chrome is in place.
Since the dark styles (sections 10 to 16): the Dark style row (Dark shows it alone, Match device both rows, each with its
note), each night style at once (stage, strip, address box, theme-color, label), the two choices kept apart and mixed
(Smoke and clay by day, Celadon at night: Celadon's own bar at night, Smoke and clay's dark bar by day), Smoke and clay's
bar the same in both looks, the first paint at night, the Dark style row never moving and previewing, the offline page at
night, and the ✓ in `--glaze-light`. They fail without `data-dark` in `public/look.js`, with the old one-row menu, with
Smoke and clay's bar block not tied to the light look, and with the ✓ in `--glaze`.

`check_renderer.py` (119 checks, renderer tiles; since Nov 21, song posts in Tile posts: the song's card and picture, "Shared by", a gone song, Play here running Tracks compact in the post's slot, ▶ fetching the song, Expand to Tracks' full page and back; since Nov 20, Tracks' Aurora drawing with WebGL through the real loader and Tracks opened on its own saying what it is; since Nov 15, Tracks playing a song of ours and a plyr.fm one, the song fetched only on Play and only the record's own file, refused when it isn't audio, has changed or is too big, and a probe renderer refused what it mayn't have; since Nov 11, the Places card's tile page fetched early and not again on Step into; since ways, a signpost's "Go to" taking that way to the maze's tile; since Nov 9, a test renderer adding handlers after `listen()` gets the record from the loading server's `data.js`: fails with the stock one) sets everything up itself, like `check_daisy.py`: a copy of this folder
with a test pin in `RENDERERS`, bundled, Raku's page and the loader replica, and the real renderers from a
renderer-tiles folder (Winter Forest's pictures from a maze-tiles folder). Usage: `python3 test/browser/check_renderer.py
<work folder> <tiles-loading-server folder> <renderer-tiles folder> <maze-tiles folder>`. A place typed in the box opens in its tab through the real loader; the record handed over (name, checked
handle, date, the tile behind it); Open in (PDSls ticked, Taproot opening the record with the DID and no opener, the
choice shared with the link message, Escape); Step into opening the forest tile in a new tab; two presses at once
opening one tab; an https request refused, anything but `{ open }` ignored, another place asked for opening in a new
tab, a record with no renderer asked for opening the link message; a reload bringing the tab back; a collection and
another kind still opening the link message; a hidden account's place; a missing place; a renderer that changed since
it was pinned; the phone (the button in the top bar, its menu under it); the signpost renderer's reads; Places' tile
card (the tile record Raku read, its banner fetched from the author's server and shown from the bytes; a picture the
record doesn't list, from a record not handed over, over 1 MB, an SVG or not a picture refused; pictures sharing the 20
per load; a place whose tile is gone). It ignores the stand-in servers' "no such
record" lines (the first screen's picks) and the loading server's `form-src` policy typo, and fails if Raku stops
answering "ready".

`check_lounge.py` (48 checks, steps 5b and 5b-2) is set up the same way, with daisy-relay's lounge stand-in
(`test/lounge-standin.mjs`, the real server.js and lounge.js with stand-in lookups) as the relay: mingling
from signed out (one window) and from signed in (Continue, one short window), the record and the pass, who
else is mingling, Invite / Not now / No answer, Play to one table at the right seats, "here" only while the
start screen is the tab in front and Raku is seen, one lounge with the Daisy page, the same account in two
places, mingling off (the record deleted), a reload while mingling, the phone width.

`check_ways.py` (58 checks, ways) bundles and starts everything itself, as `check_renderer.py` does (usage at the top:
a work folder, a tiles-loading-server folder, a maze-tiles folder for the forest's banner): stand-in tiles that speak
the way messages through the loader replica; a tile opened directly answered with no arrival; stepping through with
the screen and its banner (up at least 1.5 s however fast the place loads), the same tab, the way's address and title; a dormant way, a hidden account's place and a
changed place (blocked, back at the portal); Pick a door with Stay here and a door chosen; Back and Forward along the
trail; a reload replaying the last leg; a ways-only place opened directly; a dormant way and several doors typed; a
tile without `/ways.json` not answered; the keys going to a tile opened from the address box or by Back, but not from
someone typing in the address box (RW10); test signposts; the phone.
