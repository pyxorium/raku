// Raku's page: the tab strip, the address bar, and one pane per tab (a running tile, or the first screen).
//
// A tile opens in four steps, each shown in the tab:
//   1. find it (handle → account → its record), and check it isn't hidden (moderation.js);
//   2. read its size from the record: open, ask first ("Open anyway?") or refuse (config.js LIMITS);
//   3. start it through the tile loading server (a new frame, a fresh random name, a new worker);
//   4. watch it: "Still loading…" after 4 s, Try again after 8 s (as Daisy's frames.js and the blog's
//      web-tile-mount.js). Nothing restarts on its own.
// Background tabs keep running (decision 9): their panes are only moved out of sight.
// A tab can also show your shelf or an account's tiles (stage 2, src/shelf-pages.js), and a star at the
// end of the address box keeps the tile or account shown (shelf-store.js).
// Stage 4: the account menu in the top bar (account-menu.js) and saving at the tables (tables/saving.js).
// Stage 6: Discover (discover.js), a button beside the Shelf's; words typed in the address box search; a post's
// address opens through the link message (link-message.js), outside Raku.
// Rooms (rooms step 1, room-tab.js): a room is a tab (raku:room). While you're in a room, its tab stays a room:
// an address typed there opens in a new tab, and Back, Forward and Reload say to leave the room first.
// Renderer tiles (claude/raku-renderer-tiles-plan.md, RT1 to RT10): a record that isn't a tile, of a kind with a pinned
// renderer (config.js RENDERERS: places), opens in a tab: Raku reads the record, runs the renderer tile, hands it the
// record over the tiles spec's data protocol (renderers.js), opens what it asks for in a new tab (at:// only), and puts
// "Open in ▾" (PDSls, Taproot) beside the address box. Other records still open the link message.
// Ways (claude/raku-ways-plan.md, RW1 to RW8): Raku is a host for tiles with ways (a /ways.json: the maze, Winter
// Forest). It answers a tile's hello with which of its exits lead somewhere; when someone steps through one, Raku reads
// that exit's signpost and takes them on in the same tab (the tab's address becomes the way taken, raku:way/…), with a
// screen between places showing where they're going, "Pick a door" when a way leads to several places, and Back along
// the trail landing at the portal they left by. The rules are in ways.js.
// Play here and round C (claude/raku-play-here-plan.md, claude/raku-expand-plan.md): a tile post's tile runs in its post
// on Discover (playInPost), can be expanded to Raku's window (discover.js, expand-view.js), and travels by its ways
// inside the post, with a trail for "Back to …" (leavePost, travelTo, backInPost).

import { Tile } from '@dasl/tile-loader';
import { SITE, LIMITS, TIMES, PICKS, TAKEDOWNS_PAGE, TILE_POPUPS, TABLES, ROOMS, tableForTile, isRoomHouse, appmosphereCopy,
  rendererFor, pinnedRenderers, RENDER, HOST_NAME, LAB_PIECES, PRIVATE_TILES, RECORD_APPS, RECORD_APP_KEY, recordApp, explorerLink, WAYS, KEYS_AFTER_MS, PLAY_HERE, ARTICLE_TILES } from './config.js';
import { bakedPick, bakedPictureUrl } from './picks.js';
import { parseAddress, parseTarget, atUri, SHELF_URI, ABOUT_URI, ROOM_URI, roomInHash, tableUri, DISCOVER_URI, discoverUri, wayUri, WAY_PREFIX, FILE_PREFIX, fileUri, worldsPageUri, accountPageUri, useKnownSites } from './address.js';
import { createTabs, current, stateAt } from './tabs.js';
import { WAY_UP, readWays, entranceFor, readWayMessage, statusMessage, arriveMessage, testSignposts, createWayReader, chosenDoor, keepDoor,
  signpostGoTo, parseAtUri } from './ways.js';
import { describeTile, sizeVerdict, createPathLoader, blobCidOf } from './tiles.js';
import { readTileFileInWorker, filePathLoader, createOpenedFiles, draggingFiles } from './tile-file.js';
import { buildSavedTile, savedNotes, downloadFile, saveFileName, withState, TILE_COLLECTION as TILE_RECORDS } from './tile-save.js';
import { formatBytes, NetError, fetchLimited } from './net.js';
import { sniffPicture } from './moderation.js';
import { icon, ICON_WITH_PIP, brandPot, refreshBrandPots } from './icons.js';
import { createLookSetting } from './look.js';
import { h, createCardKit, bannerCid } from './cards.js';
import { drawYourShelf, drawAccountTiles, drawShelfTeaser } from './shelf-pages.js';
import { attachTypeahead } from './typeahead.js';
import { drawTable, createPanel } from './tables/table-page.js';
import { createPinnedLoader, TileChanged, rawCid } from './tables/pinned.js';
import { tableInFile, saveMatch, DAISY_SAVE_WORDS } from './tables/daisy-save.js';
import { READY, UP, DOWN, recordPayload, recordTitle, readOpenRequest, openDecision, createOpenGate, readGetRequest, getTarget, readPictureRequest,
  readAudioRequest, audioSource, sniffAudio, createAudioBudget, createProgress, readPieceRequest, readLinkRequest } from './renderers.js';
// A renderer's picture, piece and link requests are answered by renderer-host (claude/renderer-host-module-plan.md), the
// same code the blog's video player runs; Raku hands it its resolver, its kept-files store and its link message.
import { createAnswers } from 'renderer-host/answers.js';
import { createAccountMenu } from './account-menu.js';
import { createLinkMessage } from './link-message.js';
import { createDiscover, drawDiscover, drawTilePostPage } from './discover.js';
import { drawQuiltPage, useSiteOwners } from './quilt-page.js';
import { viewMedia, readSize } from './webquilt.js';
import { createPostBox } from './post-box.js';
import { createHearts } from './hearts.js';
import { createVotes } from './votes.js';
import { createHeartSignIn, createCommentSignIn, createVoteSignIn } from './heart-signin.js';
import { createComments } from './comments.js';
import { canPostTile } from './tile-post-write.js';
import { POSTABLE_KINDS, songOf } from './tile-posts.js';
import { drawAbout } from './about-page.js';
import { groupThreads } from './posts.js';
import { createRooms } from './room-tab.js';
import { setLeaveWarning, openDialog } from './signin-ui.js';
import { isInstalled } from './app-shell.js';
import { playVerdict, createOneAtATime, wayPlan, createTrail, tabFor, createAutoplaySetting } from './play-here.js';
import { createPrefetcher } from './prefetch.js';
import { readStateMessage, startMessage, createStateHost, SAVE_STATE_WORDS, SAVE_FILE_WORDS } from './save-state.js';
import { readSaveMessage, gamesForTile, runningTile, runningSource, canSaveMessage, statusMessage as saveStatusMessage, resultMessage, decideWrite, decideOpen, createSaveBudget, savedBefore } from './game-saves.js';
import { checkWithEngine, checkDeclared } from './engine-runner.js';
import { createDeclaredPlay, neverInFiles } from './declared-play.js';
import { createKeeps } from './game-keep.js';
import { createFold } from './game-promises.js';
import { createInPort, createBlueskyLists, createListChoice } from './in-port.js';
import { createPortPanel } from './in-port-panel.js';
import { createGameSaver } from './game-save-ui.js';
import { createWorldSaver } from './world-save-ui.js';
import { readWorldSaved, readWorldRecord, worldFileName, tooBigWords } from './worlds.js';
import { loadPrivateWorld, PrivateWorldError, PRIVATE_WORDS, friendCalls, rememberSharedWorld, readPrivateWorldUri, listPrivateWorlds,
  listSharedWorlds, readOwnPrivateWorld, listWorldMembers, addWorldMembers, removeWorldMember, onMemberRemoved } from './private-worlds.js';
import { signpostCalls, tripTo, keptArrival } from './private-gateways.js';
import { readPrivateTile, spaceTileLoader, privateTileIcon, PrivateTileError, PRIVATE_TILE_WORDS, SAVE_TILE_WORDS, savedFromOf, rememberSharedTile,
  savePrivateTile, publicOverlap, fileUploads, cleanSavedFrom } from './private-tiles.js';
import { newTid as newWorldKey } from './tables/daisy-shared/tid.js';
import { SignInNeeded } from './auth.js';
import { GAME_SAVES, GAME_SAVE_LIMITS, SPRITE_GAMES, WORLDS, WORLD_TRIP, WORLD_SCOPE, WORLD_SCREEN } from './config.js';
import { buildSpecks, screenPack } from './world-screen.js';
import { readBlocksMessage, answerBlocks, welcomeMessage, readPackChosen, createPackMemory, blocksGame, createBuilderMemory, BLOCKS_DOWN as BLOCKS_DOWN_ACTION } from './blocks.js';
import { drawWorlds, listWorlds } from './world-pages.js';
import { createRoomBlocks } from './room-blocks.js';
import { isPetTile, petTileCarries, readPet, findHomes, createPetMemory, readPetSwitched, gatherCompanion, PET_NOTES } from './companion.js';
import { createRoomPictures, inTime } from './room-picture.js';
import { makeHome } from './world-home.js';
const LIVE_UP_ACTION = 'tiles-protocol-up-live-payload';
import { readCw, findGateways, readGatewayList, readNamedGateways, nameGateways, gatewayAt, gateSignpostKey, readGatewayEntered,
  noteMessage, stepOutMessage, worldLoadMessage, NOTES } from './portals.js';
import { readSpriteGameMessage, statusMessage as spriteStatusMessage, spriteMessage, hostMessage, playerMessage, playerKey, createCharacters, createCharacterChoice, createCharacterNotes, peekPet, createAnswerBudget, answerHello, answerRequest } from './sprite-games.js';
import { petPicture, cutPicture } from './pet-sheet.js';
import { recognizePlayer, createPlayerCheck, playedBy, badgeWords } from './known-players.js';

export function mountRaku(root, { mothership, resolver, moderation, files, shelf, auth, storage = null, session = null, returned = null, keepForReturn = () => {}, loc = globalThis.location, hist = globalThis.history, tableDeps = {}, install = null,
  // The lab setting for mixed sources (src/lab.js, main.js): { on, base }. Off unless the owner turned it on on this device.
  lab = { on: false },
  // The private tiles lab (part E1, E-9; lab.js labSwitch): { on }. Off unless the owner turned it on on this device.
  labTiles = { on: false },
  // Tile files (claude/tile-files-plan.md): each picked or dropped .tile is read in a worker of its own, off this page.
  makeTileFileWorker = () => new Worker(new URL('./tile-file-worker.js', import.meta.url), { type: 'module' }),
  // Game engines (claude/prism-tile-plan.md, P3): a saved game replayed in the game's own engine, each in a worker of its own.
  makeEngineWorker = () => new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' }) }) {
  // Preparing a tile while its card shows (claude/raku-prepare-tiles-plan.md): the early downloads (prefetch.js), asked
  // for by the cards (cards.js prepareCard) and by the Places renderer's { get } (answerGet).
  const prefetch = createPrefetcher({ files, resolver, moderation });
  const kit = createCardKit({ files, prefetch });
  // Discover (stage 6): what it keeps while Raku is open, shared by every Discover tab.
  const discover = createDiscover({ resolver, moderation, shelf, storage, loc });
  // Sites whose owners Raku knows (Dec 21 2026): a pasted link to a post on one opens it; pub search's answers add more.
  useKnownSites(discover.knownSites.get);
  useSiteOwners(discover.knownSites.get);
  // Tables (stage 3): their tiles load through Raku's one mothership, but only the pinned versions.
  // Renderer tiles too (RT2): the same pinned loading, for the renderers on Raku's list.
  mothership.addLoader(createPinnedLoader({ Tile, pins: [...Object.values(TABLES).flatMap((t) => [t.house, t.player, ...(t.earlier || [])]), ...pinnedRenderers()], resolver }));
  const tabs = createTabs();
  // Ways (RW8): on this computer, ?sign=… in Raku's address can fill a signpost for testing; the live Raku ignores it.
  const wayOverrides = testSignposts(loc);
  const ways = createWayReader({ resolver, moderation, overrides: wayOverrides, readWorld: readWorldRecord, defaultTile: WORLDS.tile });
  const panes = new Map();          // tab id -> pane state
  const labAnswers = [];            // the lab setting: each renderer's answers this visit, for rakuLab.summary()
  const largeOk = new Set();        // tiles the visitor said "Open anyway" to, this visit
  let notice = null;

  // ---------- the frame of the page ----------
  // The pot beside the Raku label (stage 9, S8: everywhere the label shows). In the installed window with the
  // tabs in the title bar, the pot and the label are a handle for moving the window. Its picture is drawn in the
  // named --pot-… colours (light-mode groundwork, claude/raku-light-mode-plan.md).
  const pot = () => brandPot();
  // The lab setting's tag (src/lab.js), beside the name in the title bar and, on phones, beside the small name by the address.
  const labTag = () => (lab.on ? h('span', { class: 'lab lab-pieces', title: `Lab: video pieces from ${new URL(lab.base).host} first, the PDS as fallback. To turn it off, open ${loc.origin}/#${LAB_PIECES.flag}=off` }, ' LAB')
    : labTiles.on ? h('span', { class: 'lab lab-private-tiles', title: `Lab: Add test tile on your private worlds in My worlds. To turn it off, open ${loc.origin}/#${PRIVATE_TILES.lab.flag}=off` }, ' LAB') : null);
  const brand = h('span', { class: 'brand' }, pot(), SITE.name, SITE.lab ? h('span', { class: 'lab' }, ' (lab)') : null, labTag());
  const strip = h('div', { class: 'tabstrip', role: 'tablist', 'aria-label': 'Open tabs' });
  const newTabBtn = h('button', { class: 'newtab', type: 'button', title: 'New tab', 'aria-label': 'New tab', onclick: () => openNew() }, icon('plus', 18));
  const backBtn = h('button', { class: 'nav-btn', type: 'button', title: 'Back', 'aria-label': 'Back', onclick: () => tabs.back(tabs.active.id) }, icon('back', 18));
  const fwdBtn = h('button', { class: 'nav-btn', type: 'button', title: 'Forward', 'aria-label': 'Forward', onclick: () => tabs.forward(tabs.active.id) }, icon('forward', 18));
  const reloadBtn = h('button', { class: 'nav-btn', type: 'button', title: 'Reload this tile', 'aria-label': 'Reload this tile', onclick: () => reload(tabs.active.id) }, icon('reload', 18));
  const input = h('input', {
    class: 'addr', type: 'text', name: 'address', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off',
    'aria-label': "A tile's address, someone's handle, or words to search for", placeholder: "Paste a tile's address, type a handle, or search tiles",
  });
  input.addEventListener('focus', () => input.select());
  // The star (decision Q30): keeps the tile or the account this tab shows; filled turquoise when kept.
  const starBtn = h('button', { class: 'star-btn', type: 'button', hidden: true, onclick: () => toggleKeep() });
  // The check mark (claude/muxl-blog-notes.md, P1 and P2; claude/muxl-renderer-update-notes.md): at the left end of the
  // address box, on a tab whose player Raku knows (a known player's tile, known-players.js) or chose (a song or a video
  // played by its pinned renderer). Icon only; a click opens a small panel of Raku's words under the address box.
  const checkBtn = h('button', { class: 'check-btn', type: 'button', hidden: true, 'aria-expanded': 'false', 'aria-controls': 'rk-check-panel',
    onclick: () => toggleCheck() }, icon('check', 16));
  const checkPanel = h('div', { class: 'check-panel', id: 'rk-check-panel', role: 'note', hidden: true });
  const form = h('form', { class: 'addr-form', role: 'search', onsubmit: (ev) => { ev.preventDefault(); submitAddress(); } }, checkBtn, input, starBtn, checkPanel);
  // "Open in ▾" (renderer tiles, RT3): on a tab showing a record through its renderer, the record in an explorer (PDSls,
  // Taproot), the same list and the same remembered choice as the link message's (config.js RECORD_APPS, RECORD_APP_KEY).
  const openInBtn = h('button', { class: 'openin-btn', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
    title: 'Open this record in an explorer', onclick: () => toggleOpenIn() }, 'Open in', h('span', { class: 'openin-caret', 'aria-hidden': 'true' }, '▾'));
  const openInMenu = h('div', { class: 'openin-menu', role: 'menu', 'aria-label': 'Open this record in', hidden: true });
  const openIn = h('span', { class: 'openin', hidden: true }, openInBtn, openInMenu);
  // Post (claude/raku-write-posts-plan.md, WP8 A): on a tile's tab, beside the address box, only when the tile belongs to
  // one of the accounts signed in on this browser (WP1); it opens the post box (post-box.js). On a phone, the icon alone.
  // Also on a song's tab (PB1, PB3), when the song's account is signed in here and its audio is on that account's own
  // server (Tracks can play it): the post names the song and the pinned Tracks.
  const postBtn = h('button', { class: 'post-btn', type: 'button', hidden: true, title: 'Post this tile to Tile posts', 'aria-label': 'Post this tile to Tile posts',
    onclick: () => {
      const pn = paneFor(tabs.active);
      const k = pn.keep;
      // a world's tab posts the world, not the tile playing it (round 9's rider: the first world post showed the tile's card)
      const wo = pn.worldOpen && pn.worldOpen.uri && !pn.worldOpen.byTile ? pn.worldOpen : null;
      if (wo) postBox.openForWorld({ did: wo.did, rkey: wo.rkey });
      else if (k && k.kind === 'tile') postBox.openForTile({ did: k.did, rkey: k.rkey });
      else if (pn.record?.song) postBox.openForSong(pn.record.song);
    } },
  icon('posts', 16), h('span', { class: 'lbl' }, 'Post'));
  // Tile files (claude/tile-files-plan.md, part 1, owner's choice A): "Open a tile file…" beside the address box, and
  // Ctrl+O; dropping a file anywhere on Raku does the same. No accept filter on the picker: phones' pickers grey out
  // files whose type they don't know, and .tile has none; the reader says plainly when a file isn't a tile.
  const filePicker = h('input', { type: 'file', class: 'file-picker', hidden: true, tabindex: '-1', 'aria-hidden': 'true',
    onchange: () => { const f = filePicker.files && filePicker.files[0]; filePicker.value = ''; if (f) openTileFile(f); } });
  const openFileBtn = h('button', { class: 'nav-btn file-btn', type: 'button', title: 'Open a tile file… (Ctrl+O)', 'aria-label': 'Open a tile file',
    onclick: () => pickTileFile() }, icon('file-open', 18));
  const openedFiles = createOpenedFiles();
  // Saving a published tile as a file (part 2a, owner's D1: a second button after the open-file one), on an ordinary
  // tile's tab (not tables, renderer tiles or rooms); anyone's tile (D2). Since rung 2, build 3 (R2-9, R2-11) also on a
  // tab opened from a file. For a tile that said it can save its state, the button opens a small box first (R2-7, R2-14):
  // "Just the tile" or "With your progress".
  const saveFileBtn = h('button', { class: 'nav-btn save-file-btn', type: 'button', hidden: true, title: 'Save this tile as a file', 'aria-label': 'Save this tile as a file',
    'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': 'rk-save-box', onclick: () => saveTileFile() }, icon('file-save', 18));
  const saveBox = h('div', { class: 'savefile-box', id: 'rk-save-box', role: 'dialog', 'aria-label': SAVE_FILE_WORDS.title, hidden: true });
  // Ways (RW8): a quiet mark while some signposts come from the address (this computer only).
  const testMark = h('span', { class: 'testmark', hidden: !wayOverrides.size, title: 'This computer only: some signposts come from the address (?sign=…)' }, 'test signposts');
  // Handle suggestions under the box (typeahead.js): choosing one opens that account's tiles.
  attachTypeahead(input, form, { onChoose: (handle) => { input.value = handle; submitAddress(); } });
  const shelfBtn = h('button', { class: 'nav-btn', type: 'button', title: 'Your shelf', 'aria-label': 'Your shelf', onclick: () => goShelf() }, icon('shelf', 18));
  const discoverBtn = h('button', { class: 'nav-btn', type: 'button', title: 'Discover', 'aria-label': 'Discover', onclick: () => goDiscover() }, icon('compass', 18));
  // On a phone (decision, Oct 19: option A) the address gets the whole top row, and these four go in a
  // toolbar along the bottom, each a full thumb-size target. On a computer the toolbar is hidden.
  const toolBtn = (label, title, onclick) => h('button', { class: 'tool-btn', type: 'button', title, 'aria-label': title, onclick }, label);
  const backTool = toolBtn(icon('back'), 'Back', () => tabs.back(tabs.active.id));
  const fwdTool = toolBtn(icon('forward'), 'Forward', () => tabs.forward(tabs.active.id));
  const reloadTool = toolBtn(icon('reload'), 'Reload this tile', () => reload(tabs.active.id));
  const shelfTool = toolBtn(icon('shelf'), 'Your shelf', () => goShelf());
  const discoverTool = toolBtn(icon('compass'), 'Discover', () => goDiscover());
  const countBtn = h('button', { class: 'count', type: 'button', title: 'Open tabs', 'aria-label': 'Show open tabs', onclick: () => toggleSheet(true) }, h('span', {}, '1'));
  const toolbar = h('nav', { class: 'toolbar', 'aria-label': 'Browsing' }, backTool, fwdTool, reloadTool, shelfTool, discoverTool, countBtn);
  const noteLine = h('div', { class: 'note', role: 'status', 'aria-live': 'polite', hidden: true });
  // Stage 9 (S2): a new version of Raku is out. Only a note: the person chooses when to reload, so a game, a
  // tile or a call is never cut off. It stays until Reload or ×; × hides it for that version (a newer one shows again).
  let updateDismissed = null;
  const updateText = h('span', { class: 'update-text' }, 'A new version of Raku is ready. Your tabs come back after a reload, but tiles and games that are running start over.');
  const updateLine = h('div', { class: 'update-line', role: 'status', 'aria-live': 'polite', hidden: true },
    updateText,
    h('span', { class: 'update-actions' },
      h('button', { type: 'button', class: 'update-reload', onclick: () => loc.reload() }, 'Reload'),
      h('button', { type: 'button', class: 'update-close', 'aria-label': 'Hide this note', title: 'Hide this note', onclick: () => { updateLine.hidden = true; updateDismissed = updateLine.dataset.build || null; } }, icon('close', 14))));
  function showUpdate(build) {
    if (build && build === updateDismissed) return;
    updateLine.dataset.build = build || '';
    updateLine.hidden = false;
  }
  // "Sign in in this tab instead" (Q41): what to pick up afterwards, with the open tabs.
  const keep = (info) => keepForReturn({ ...info, hash: tabs.toHash() });
  // Autoplay (AU1, AU5): one choice for this browser, shown in the account menu and Tile posts' header.
  const autoplay = createAutoplaySetting({ storage });
  // "Start tiles in articles" (claude/webquilt-view-patch-plan.md, SV7): its own choice, on until turned off, in the
  // account menu under Autoplay; read by webquilt posts' seamless patches (quilt-page.js).
  const articleTiles = createAutoplaySetting({ storage, key: ARTICLE_TILES.key, fallback: true });
  // The look (claude/raku-light-mode-plan.md): Match device / Light / Dark and the light style, in the account menu;
  // public/look.js put the saved choice on the page before the first paint, this keeps it (and follows the device).
  const look = createLookSetting({ storage, doc: root.ownerDocument });
  // Sprite games (claude/raku-sprite-games-plan.md): each account's "Character in tiles" (rpg.actor, Atmochi or Off;
  // claude/raku-atmochi-sprites-plan.md, AS1 to AS5), in the account menu; the characters themselves, from rpg.actor's
  // Compendium or the account's own record (SG1), or the account's Atmochi pet, its sheet made ready here (pet-sheet.js).
  // notes: what was last found for each account's choice, for the menu's line (AS3).
  const character = createCharacterChoice({ storage });
  const packs = createPackMemory({ storage });   // the block pack chosen last in each game, in this browser (Thunderbird Blocks round 8, B4)
  const roomPictures = createRoomPictures({ resolver, moderation, cut: cutPicture });   // an Atmochi pet's room, for Dango Blocks' frame (DG23, DG30)
  const petOn = createPetMemory({ storage });    // "Pet: on" / "Pet: off" in Dango Blocks, in this browser (DG21)
  const builders = createBuilderMemory({ storage });   // the Builder picked last, in this browser (building together, BT12, BT22)
  const characterNotes = createCharacterNotes();
  const characters = createCharacters({ resolver, petPicture });
  // The menu asks when it has no note for the chosen pet yet: the pet's record alone (its name, or none).
  const noteFor = (did, choice) => {
    if (choice !== 'atmochi' || characterNotes.get(did, choice)) return;
    characterNotes.set(did, choice, { kind: 'checking' });
    peekPet({ resolver, did }).then((p) => characterNotes.set(did, choice, p ? { kind: 'found', name: p.name } : { kind: 'none' }),
      () => characterNotes.set(did, choice, { kind: 'error' }));
  };
  const menu = createAccountMenu({ auth, moderation, keepForReturn: keep, say: (t) => say(t), onAbout: () => goAbout(), install, autoplay, articleTiles, look,
    character, characterNotes, noteFor, onWorlds: (a) => goWorlds(a), onTiles: (a) => goTiles(a) });
  let pendingReturn = returned && returned.pending ? returned.pending : null;
  const stage = h('main', { class: 'stage' });
  const sheetList = h('ul', { class: 'sheet-list' });
  // Rooms step 4 (RR24, RR29): the call bar's place: under the address row on a computer, just above the toolbar on a
  // phone (style.css). The room tab in a call puts its bar here; it shows while another tab is in front.
  const callSlot = h('div', { class: 'call-slot' });
  const sheet = h('div', { class: 'sheet', hidden: true, role: 'dialog', 'aria-label': 'Open tabs' },
    h('div', { class: 'sheet-head' },
      h('span', {}, 'Open tabs'),
      h('button', { type: 'button', class: 'sheet-new', onclick: () => { toggleSheet(false); openNew(); } }, icon('plus', 16), 'New tab'),
      h('button', { type: 'button', class: 'sheet-done', onclick: () => toggleSheet(false) }, 'Done')),
    sheetList);

  root.replaceChildren(
    h('header', { class: 'chrome' },
      // Stage 9 (S7): in an installed window with its title bar folded away, this row is the title bar. The window
      // moves by the Raku label, the free space beside the tabs and this grip, which tabs never cover.
      h('div', { class: 'strip-row' }, brand, strip, newTabBtn, h('span', { class: 'wco-grip', 'aria-hidden': 'true' })),
      h('div', { class: 'bar' }, h('span', { class: 'brand brand-small' }, pot(), SITE.name, labTag()),
        h('div', { class: 'nav' }, backBtn, fwdBtn, reloadBtn, shelfBtn, discoverBtn), form, openFileBtn, saveFileBtn, saveBox, filePicker, postBtn, openIn, testMark, menu.button),
      updateLine, noteLine, menu.panel),
    callSlot, stage, toolbar, sheet);
  // The bowls are drawn before they're in the page: now in place, each takes its own colours (Smoke and clay's dark bar).
  refreshBrandPots(root.ownerDocument);
  // Links out of Raku (a post, a link in a post): Raku says where they go and opens them on a click.
  const linkMessage = createLinkMessage(root, { storage });
  // Writing tile posts (claude/raku-write-posts-plan.md): the post box over the stage. "See it in Tile posts" opens Tile
  // posts in a new tab, so a tile you posted from keeps running (WP10); from Tile posts itself, the page is drawn again.
  const POSTS_URI = discoverUri('posts');
  const postBox = createPostBox({
    auth, resolver, moderation, kit, tilePosts: discover.tilePosts, host: () => stage, say: (t) => say(t), keepForReturn: (info) => keep(info),
    onSeePosts: () => { if (current(tabs.active) === POSTS_URI) reload(tabs.active.id); else openNew(POSTS_URI); },
    onAfterPost: () => { if (current(tabs.active) === POSTS_URI) reload(tabs.active.id); },
  });
  // Hearts on tile posts (claude/raku-hearts-plan.md): counted Raku's own way, yours read from your own server; the two
  // panels a heart can open ("Sign in to heart", "Sign in again to heart").
  const hearts = createHearts({ resolver, moderation, auth });
  const heartSignIn = createHeartSignIn({ auth, host: () => stage, keepForReturn: (info) => keep(info) });
  // Comments on tile posts (claude/raku-comments-plan.md): read as hearts are, yours from your own server; the same two
  // panels worded for comments ("Sign in to comment", "Sign in again to comment").
  const comments = createComments({ resolver, moderation, auth });
  const commentSignIn = createCommentSignIn({ auth, host: () => stage, keepForReturn: (info) => keep(info) });
  // Votes in Article Polls (claude/webquilt-view-patch-plan.md, round 3): counted as hearts are, yours from your own
  // server; "Sign in to vote" and "Sign in again to vote".
  const votes = createVotes({ resolver, moderation, auth });
  const voteSignIn = createVoteSignIn({ auth, host: () => stage, keepForReturn: (info) => keep(info) });
  // The Post button follows the accounts signed in here (signing in or out, another account added); so do the hearts
  // shown as yours (HT7: the current account's).
  auth.onChange(() => {
    drawChrome();
    const a = auth.current();
    if (a && a.did) { hearts.readYours(a.did).catch(() => null); comments.readYours(a.did).catch(() => null); votes.readYours(a.did).catch(() => null); }
    else { hearts.redraw(); comments.redraw(); votes.redraw(); }
  });

  // Rooms (rooms step 1): at most one room in this window (RR6). A raku:page tab (not a room) or a first screen can
  // become the room tab; otherwise a new tab.
  // Raku's own pages: the first screen, raku:… (not the room), and a tile post's page (SL1, at its AT URI).
  const ownPage = (uri) => !uri || (uri.startsWith('raku:') && uri !== ROOM_URI && !uri.startsWith(FILE_PREFIX)) || ['tile-post', 'quilt-post', 'quilt-link', 'pub-link'].includes(parseTarget(uri).kind);
  function openRoomTab() {
    if (ownPage(current(tabs.active))) rawGo(tabs.active.id, ROOM_URI);
    else openNew(ROOM_URI);
  }
  const rooms = createRooms({
    auth, mothership, resolver, session, storage, loc, tabs, stage, say: (t) => say(t),
    keepForReturn: (info) => keep(info), openRoomTab, closeTab: (id) => tabs.close(id),
    onExpand: () => showExpanded(),
    onCall: () => drawChrome(),
    roomBlocks: () => roomBlocksNow(),
  });
  // Rooms step 3 (Expand, RR19 and RR20): while the room tab in front has its stage expanded, Raku hides its own rows
  // so the stage gets the room: in the installed window the address row (the tabs stay, in the title bar); on a phone
  // the top bar and the toolbar. A browser tab on a computer keeps Raku's top bar (its tabs live in it). Another tab in
  // front brings everything back.
  function showExpanded() {
    const html = root.ownerDocument?.documentElement;
    if (!html) return;
    const on = rooms.isExpanded(tabs.active.id);
    html.classList.toggle('room-expanded', on);
    html.classList.toggle('room-expanded-app', on && isInstalled(root.ownerDocument.defaultView || globalThis));
  }
  // Rooms step 4 (RR23 to RR32): the call bar of the room you're in, while another tab is in front (never with the room
  // itself in front: its own controls are there).
  function showCall() {
    const live = rooms.call;
    const bar = live ? live[1].bar : null;
    if (callSlot.firstChild && callSlot.firstChild !== bar?.el) { callSlot.replaceChildren(); }
    if (!bar) return;
    if (callSlot.firstChild !== bar.el) callSlot.append(bar.el);
    bar.show(live[0] !== tabs.active.id);
  }
  // "Sign in in this tab instead" while in a room would hang up: the sign-in's blocked-window box says so first.
  setLeaveWarning(() => (rooms.live ? 'This leaves your room: you can rejoin it afterwards.' : ''));
  // A room tab you're in stays a room (it would hang up otherwise): addresses open in a new tab; Back, Forward and
  // Reload ask you to leave the room first.
  const rawGo = tabs.go, rawBack = tabs.back, rawForward = tabs.forward;
  const inRoomHere = (id) => rooms.isLive(id);
  const leaveFirst = () => say('You’re in a room in this tab. Leave the room first, or use another tab.');
  tabs.go = (id, uri, state = null) => {
    if (inRoomHere(id) && uri !== ROOM_URI) { openNew(uri, state); return; }
    if (inRoomHere(id)) { tabs.activate(id); return; }
    rawGo(id, uri, state);
  };
  tabs.back = (id) => (inRoomHere(id) ? leaveFirst() : rawBack(id));
  tabs.forward = (id) => (inRoomHere(id) ? leaveFirst() : rawForward(id));
  // The Rooms card (and raku:room typed or kept on the shelf): a room tab comes to the front if there is one.
  function goRooms(tab, { inNew = false } = {}) {
    if (rooms.openRooms()) return;
    if (inNew) openNew(ROOM_URI); else tabs.go(tab.id, ROOM_URI);
  }

  // Raku's line under the bar: gone after 6 s, or, with keep (R2-16: a save's result), until its × or the next line.
  function say(text, { keep = false } = {}) {
    clearTimeout(notice);
    const kept = !!(text && keep);
    noteLine.classList.toggle('kept', kept);
    if (kept) {
      noteLine.replaceChildren(h('span', { class: 'note-text' }, text),
        h('button', { type: 'button', class: 'note-x', 'aria-label': 'Hide this message', title: 'Hide this message', onclick: () => say('') }, icon('close', 14)));
    } else noteLine.textContent = text || '';
    noteLine.hidden = !text;
    if (text && !kept) notice = setTimeout(() => { noteLine.hidden = true; }, 6000);
  }

  function openNew(uri = null, state = null) {
    const t = tabs.open(uri, { state });
    if (!t) { say(`Raku keeps up to ${tabs.max} tabs open. Close one to open another.`); return null; }
    if (!uri) setTimeout(() => input.focus(), 0);
    return t;
  }

  function submitAddress() {
    // An emptied address box on a search page leaves search (Q99): back to Discover, without "Search results".
    if (!input.value.trim() && String(current(tabs.active) || '').startsWith('raku:search/')) {
      discover.lastQuery = null;
      input.blur();
      tabs.go(tabs.active.id, DISCOVER_URI);
      return;
    }
    const r = parseTarget(input.value);
    if (!r.ok) { say(r.reason); return; }
    say('');
    input.blur();               // first, so the box shows the tab's own address afterwards (a table's, say)
    // A post opens outside Raku for now (stage 6, Q87/Q88), in the app chosen for posts, after the link message.
    // The tab stays where it was, so the box goes back to the tab's own address (open links: it kept what was typed).
    if (r.kind === 'post') { tabAddress(); linkMessage.show({ post: { actor: r.actor, rkey: r.rkey }, from: 'A post address you typed. Raku shows tiles, so posts open in their app.' }); return; }
    // A record whose kind has a renderer (renderer tiles, RT2, RT8): in this tab, shown by the renderer.
    if (r.kind === 'record' && rendererFor(r.collection)) { tabs.go(tabs.active.id, r.uri); return; }
    // A block world (W5): Thunderbird Blocks with that world, in this tab.
    if (r.kind === 'record' && r.collection === WORLDS.collection) { tabs.go(tabs.active.id, r.uri); return; }
    // A private world (stage 2, part B): at:space/…, in this tab, as a public world.
    if (r.kind === 'private-world') { tabs.go(tabs.active.id, r.uri); return; }
    // A private tile (part E1): at:space/…, in this tab, run from its own files in the space.
    if (r.kind === 'private-tile') { tabs.go(tabs.active.id, r.uri); return; }
    // A record or collection that isn't tiles (open links, OL1/OL5): the link message with the explorers' menu.
    if (r.kind === 'record' || r.kind === 'collection') { tabAddress(); showRecord(r); return; }
    // An invite link (rooms step 1): the room's join screen, the code kept out of the address (RR2); one room at a
    // time (RR6). raku:room on its own: the room tab if there is one.
    if (r.kind === 'room-invite') { rooms.takeInvite({ room: r.room, hostKey: r.hostKey }); return; }
    if (r.kind === 'room' && !rooms.isRoomTab(tabs.active.id)) { goRooms(tabs.active); return; }
    tabs.go(tabs.active.id, r.uri);
  }

  function tabAddress() { input.value = paneFor(tabs.active).shownAddress || ''; }
  // The explorers (PDSls, Taproot) are given the account's DID (OL3): looked up for a handle, or the handle as typed
  // when the lookup fails. The tab stays where it was, as for a post.
  async function showRecord(r) {
    let did = r.actor;
    if (!did.startsWith('did:')) { try { did = await resolver.didFor(r.actor); } catch { did = r.actor; } }
    const uri = r.kind === 'record' ? `at://${did}/${r.collection}/${r.rkey}` : `at://${did}/${r.collection}`;
    const from = r.kind === 'record'
      ? `Raku doesn't show ${r.collection} records yet.`
      : `Raku doesn't show ${r.collection} records yet. This opens the list of them.`;
    linkMessage.show({ record: { uri }, from });
  }

  // The Discover button: like the Shelf button. A tab already on Discover comes to the front; else this tab if it
  // shows a first screen or one of Raku's pages; else a new tab (a running tile stays open).
  // The About page (Q134): an open About tab comes forward; else this tab if it shows one of Raku's own pages (so a
  // running tile stays open), else a new tab.
  // "My worlds" (W5) from the account menu: the current account's worlds page, in this tab when it shows one of Raku's
  // own pages, else in a new one (as About).
  function goWorlds(account) {
    const uri = worldsPageUri(account.handle && account.handle.includes('.') ? account.handle : account.did);
    const open = tabs.list.find((t) => current(t) === uri);
    if (open) { tabs.activate(open.id); return; }
    if (ownPage(current(tabs.active))) tabs.go(tabs.active.id, uri);
    else openNew(uri);
  }
  // "My tiles" (part E2, E2-6) from the account menu: the current account's tiles page, as My worlds.
  function goTiles(account) {
    const uri = accountPageUri(account.handle && account.handle.includes('.') ? account.handle : account.did);
    const open = tabs.list.find((t) => current(t) === uri);
    if (open) { tabs.activate(open.id); return; }
    if (ownPage(current(tabs.active))) tabs.go(tabs.active.id, uri);
    else openNew(uri);
  }
  function goAbout() {
    const open = tabs.list.find((t) => current(t) === ABOUT_URI);
    if (open) { tabs.activate(open.id); return; }
    const here = current(tabs.active);
    if (ownPage(here)) tabs.go(tabs.active.id, ABOUT_URI);
    else openNew(ABOUT_URI);
  }
  const onDiscover = (uri) => !!uri && (uri === DISCOVER_URI || uri.startsWith(`${DISCOVER_URI}/`) || uri.startsWith('raku:search/'));
  function goDiscover() {
    const open = tabs.list.find((t) => onDiscover(current(t)));
    if (open) { tabs.activate(open.id); return; }
    const here = current(tabs.active);
    if (ownPage(here)) tabs.go(tabs.active.id, DISCOVER_URI);
    else openNew(DISCOVER_URI);
  }

  // The Shelf button: your shelf comes to the front. If a tab already shows it, that tab; if this tab
  // shows a first screen or a shelf page, here; otherwise a new tab (so a running tile isn't closed).
  function goShelf() {
    const open = tabs.list.find((t) => current(t) === SHELF_URI);
    if (open) { tabs.activate(open.id); return; }
    const here = current(tabs.active);
    if (ownPage(here)) tabs.go(tabs.active.id, SHELF_URI);
    else openNew(SHELF_URI);
  }

  function toggleKeep() {
    const k = paneFor(tabs.active).keep;
    if (!k) return;
    if (k.kind === 'tile') {
      if (shelf.hasTile(k.did, k.rkey)) { shelf.removeTile(k.did, k.rkey); say('Removed from your shelf.'); }
      else if (shelf.keepTile(k)) say(shelf.saved ? 'Kept on your shelf.' : "Kept on your shelf for this visit (this browser isn't saving it).");
      else say('Your shelf is full.');
    } else {
      if (shelf.hasAccount(k.did)) { shelf.removeAccount(k.did); say('Removed from your shelf.'); }
      else if (shelf.keepAccount(k)) say(shelf.saved ? 'Account kept on your shelf.' : "Account kept for this visit (this browser isn't saving it).");
      else say('Your shelf is full.');
    }
    drawChrome();
  }

  function toggleSheet(open) { sheet.hidden = !open; if (open) drawSheet(); }

  // ---------- one pane per tab ----------
  function paneFor(tab) {
    let p = panes.get(tab.id);
    if (!p) {
      const el = h('section', { class: 'pane', 'data-tab': tab.id });
      p = { el, uri: undefined, attempt: 0, timers: [], frame: null, title: 'New tab', icon: null, shownAddress: '', state: 'new', keep: null, dispose: null, panel: null, table: null, mark: null, record: null, renderer: null,
        ways: null, screen: null, arrival: null, freshWay: false, tripStarted: null, spriteGame: null, gameSave: null, onlyReady: null };
      panes.set(tab.id, p);
      // Step 5b-2: a page can put a quiet mark on its tab (Daisy's lounge: someone arrived while it was behind).
      const pane = p;
      el.addEventListener('raku:mark', (e) => { pane.mark = e.detail || null; drawChrome(); });
      stage.append(el);
    }
    return p;
  }

  function clearPane(p) {
    p.attempt++;
    p.timers.forEach(clearTimeout);
    p.timers = [];
    if (p.frame) { p.frame.remove(); p.frame = null; }
    if (p.icon) { URL.revokeObjectURL(p.icon); p.icon = null; }
    if (p.dispose) { try { p.dispose(); } catch { /* fine */ } p.dispose = null; }
    p.keep = null;
    p.panel = null;
    p.table = null;
    p.mark = null;
    p.record = null;
    p.renderer = null;
    p.badge = null;                    // the check mark (known-players.js)
    p.playedBy = null;                 // a song's or a video's: shown once its renderer is running
    p.ways = null;
    p.spriteGame = null;
    declaredPlay.end(p);
    if (p.gameSave) { p.gameSave.saver.dispose(); p.gameSave = null; }
    if (p.worldSave) { p.worldSave.saver.dispose(); p.worldSave = null; }
    p.worldOpen = null;
    p.blocksGame = null;               // which block game it is (blocks.js), for its own pack
    p.petTile = false; p.companion = null; p.petAsked = undefined;      // Dango Blocks: the pet and the saved home it was handed (companion.js)
    p.gateList = null; p.gatesAhead = null; p.gateBusy = false; p.blocksRunning = false; p.pendingNote = null; p.swapToken = null; p.saveAndGo = null;
    p.onlyReady = null;
    p.stateHello = false;
    p.saveSource = null;
    p.saveFile = null;                 // (rung 2, build 3: the file a file tab was opened from, to save it again)
    p.saveBox = null;                  // (part E2: a file tab's "Save privately" box)
    p.spaceTile = null;                // a private tile's (part E1): where its files come from, and its note
    if (p.screen?.url) URL.revokeObjectURL(p.screen.url);
    p.screen = null;
    p.arrival = null;
    p.el.replaceChildren();
  }

  function show(tab) {
    const p = paneFor(tab);
    const uri = current(tab);
    if (p.uri === uri) return;
    // (part D2, D2-6: a trip through a private world's gateway keeps its arrival beside the destination's own address)
    const arrival = arrivalFor(tab) || keptArrival(stateAt(tab), tab.moved, !!p.freshRecord);
    const trip = tripState(tab, p);
    // Round 9 (G6): a trip from one block world to another in the same tile swaps the world in place (no reload, the
    // music carries on); anything else starts afresh.
    const inPlace = swapPlan(p, tab, uri);
    p.uri = uri;
    if (inPlace) { swapWorld(p, tab, uri, inPlace, arrival); return; }
    clearPane(p);
    if (!uri) { p.title = 'New tab'; p.shownAddress = ''; p.state = 'new'; drawFirstScreen(p, tab); return; }
    const target = parseTarget(uri);
    if (target.ok && target.kind === 'shelf') { drawYourShelf(pageContext(p, tab)); drawChrome(); return; }
    if (target.ok && target.kind === 'about') { drawAbout(pageContext(p, tab)); return; }
    if (target.ok && target.kind === 'room') { rooms.draw(p, tab); drawChrome(); return; }
    if (target.ok && target.kind === 'account') { drawAccountTiles(pageContext(p, tab), target.actor); return; }
    if (target.ok && target.kind === 'worlds') { drawWorlds(pageContext(p, tab), target.actor); return; }
    // (D2-6: a public world reached through a private world's gateway: the screen between places, as a way's door)
    if (target.ok && target.kind === 'record' && target.collection === WORLDS.collection && trip && trip.door && trip.door.world === uri) {
      p.shownAddress = uri; enterDoor(p, tab, trip.door, arrival); return;
    }
    if (target.ok && target.kind === 'record' && target.collection === WORLDS.collection) { openWorld(p, tab, target, arrival); return; }
    if (target.ok && target.kind === 'private-world') {
      if (trip) showScreen(p, { name: 'A private world' }).forWorld = true;
      openPrivateWorld(p, tab, target, arrival);
      return;
    }
    if (target.ok && target.kind === 'private-tile') { openPrivateTile(p, tab, target); return; }
    if (target.ok && target.kind === 'table') { openTable(p, tab, target.id, target.sub); return; }
    if (target.ok && target.kind === 'discover') { drawDiscover(pageContext(p, tab), { source: target.source }); return; }
    if (target.ok && target.kind === 'search') { drawDiscover(pageContext(p, tab), { source: 'search', query: target.query }); return; }
    // A tile post's own page (claude/raku-post-links-plan.md, SL1): drawn by Raku, like Discover.
    if (target.ok && target.kind === 'tile-post') { drawTilePostPage(pageContext(p, tab), target); return; }
    // A webquilt post, note or reply (claude/raku-webquilt-reader-plan.md): drawn by Raku from its blocks, its own page.
    if (target.ok && (target.kind === 'quilt-post' || target.kind === 'quilt-link' || target.kind === 'pub-link')) { drawQuiltPage(pageContext(p, tab), target); return; }
    if (target.ok && target.kind === 'record' && rendererFor(target.collection)) { openRecord(p, tab, target); return; }
    if (target.ok && target.kind === 'way') { openWay(p, tab, target, arrival); return; }
    if (target.ok && target.kind === 'file') { openFileTile(p, tab, target); return; }
    openTile(p, tab, uri, { arrival });
  }
  // A trip through a private world's gateway (D2-6): the state tripTo kept beside the destination's address, when this
  // tab has just gone there (or Forward again); never on Reload (which opens the world at its start point).
  function tripState(tab, p) {
    const st = stateAt(tab);
    return st && st.from && !p.freshRecord && (tab.moved === 'go' || tab.moved === 'forward') ? st : null;
  }
  // Back along a trail (ways): the place you go back to puts you at the portal you left it by (the next leg's exit),
  // when that place has an entrance of that name (else its first entrance).
  function arrivalFor(tab) {
    if (tab.moved !== 'back') return null;
    const after = stateAt(tab, tab.at + 1);
    return after && after.from && after.from.exit ? { entrance: after.from.exit, back: true } : null;
  }

  // A table (stage 3): the game's driver on the shared table core (src/tables/). Daisy's addresses can name
  // a screen (stage 5): raku:table/daisy/bot, or one table across two computers, raku:table/daisy/<id>.
  function openTable(p, tab, id, sub = null) {
    const table = TABLES[id];
    p.title = table ? table.name : 'No such table';
    p.shownAddress = tableUri(id, sub);
    p.state = 'ready';
    if (!table) { p.state = 'error'; status(p, 'error', `Raku has no table called "${id}". The tables are on the first screen.`); drawChrome(); return; }
    const [did, , rkey] = table.player.uri.replace(/^at:\/\//, '').split('/');
    p.keep = { kind: 'tile', did, rkey, name: table.name, by: '' };
    // Back from "Sign in in this tab instead" at this table: hand over the match kept for the trip.
    const pending = pendingReturn && pendingReturn.table === id ? pendingReturn : null;
    if (pending) pendingReturn = null;
    // A saved match, from a file just opened (openTileFile): handed to this one table, once.
    const resume = savedTable && savedTable.uri === tableUri(id, sub) ? savedTable : null;
    if (resume) savedTable = null;
    const t = drawTable({ p, mothership, resolver, auth, keepForReturn: keep, pending, say, go: (uri) => tabs.go(tab.id, uri), resume,
      onSavable: () => { if (p.table) drawChrome(); }, onPickedUp: () => stateNote(p, 'table'), ...tableDeps }, id, sub);
    if (!t) { p.state = 'error'; status(p, 'error', `Raku doesn't know that ${table.name} address.`, button(`Open ${table.name}`, () => tabs.go(tab.id, tableUri(id)))); drawChrome(); return; }
    p.dispose = t.dispose;
    p.table = t;
    drawChrome();
  }

  // What the shelf pages need from the page.
  function pageContext(p, tab) {
    const mine = p.attempt;
    return {
      p, tab, kit, shelf, tabs, resolver, moderation, openNew, say, drawChrome, discover, linkMessage, player, autoplay, articleTiles, postBox, ways,
      auth, hearts, heartSignIn, comments, commentSignIn, votes, voteSignIn, labTiles,
      // the Wheel (Dec 15 2026): Raku's kept files (a tile open in a tab is copied from memory), where its sheet goes,
      // and keeping the open tabs over a sign-in in this tab
      files, host: () => stage, keepForReturn: (info) => keep(info),
      homesOf, chooseHome,             // My worlds: which world is your home, and choosing another
      alive: () => mine === p.attempt,
      status: (kind, text, ...actions) => status(p, kind, text, ...actions),
      hideStatus: () => hideStatus(p),
    };
  }

  function reload(id) {
    const tab = tabs.list.find((t) => t.id === id);
    if (!tab) return;
    if (rooms.isLive(id)) { leaveFirst(); return; }
    const p = paneFor(tab);
    p.uri = undefined;
    p.freshRecord = true;            // (a reload reads the tile's record again, PT1; as does Try again)
    // Reload on a way taken reads its signpost again (RW2), as a page reload does.
    p.freshWay = String(current(tab) || '').startsWith(WAY_PREFIX);
    show(tab);
  }

  function status(p, kind, text, ...actions) {
    // While the screen between places shows (ways), loading lines go on it; anything else takes its place.
    if (p.screen) {
      if (kind === 'loading') { p.screen.say(text, actions.filter(Boolean)); return; }
      removeScreen(p);
    }
    let box = p.el.querySelector('.tile-status');
    if (!box) { box = h('div', { class: 'tile-status' }); p.el.append(box); }
    box.dataset.kind = kind;
    actions = actions.filter(Boolean);
    box.replaceChildren(h('p', {}, text), ...(actions.length ? [h('div', { class: 'actions' }, actions)] : []));
    box.hidden = false;
  }
  function hideStatus(p) { const b = p.el.querySelector('.tile-status'); if (b) b.hidden = true; }
  const button = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, label);

  // opts.arrival: { entrance } to send once the tile says hello, if it has ways (Back along a trail). opts.way: the tile
  // is a door a way led to ({ door, entrance }): the tab keeps the way's address and the place's name, and the tile must
  // be the version the place was pointed at (its pinned CID), as on the travel page.
  async function openTile(p, tab, uri, opts = {}) {
    const mine = p.attempt;
    const alive = () => mine === p.attempt;
    const parsed = parseAddress(uri);
    const way = opts.way || null;
    p.arrival = way ? { entrance: way.entrance } : opts.arrival || null;
    p.state = 'finding';
    // (a world opened in its tile, step 4: the tab keeps the world's title and address)
    const world = opts.world || null;
    if (world) p.worldOpen = world;
    if (!way && !world) {
      p.title = parsed.ok ? parsed.rkey : 'Tile';
      p.shownAddress = uri;
    }
    drawChrome();
    status(p, 'loading', 'Finding this tile…');
    if (!parsed.ok) { p.state = 'error'; status(p, 'error', parsed.reason); return; }

    let did, record, account;
    // PT1: a tile whose record was read in the last 5 minutes (its card was just drawn) starts at once from that copy and
    // is checked again once its page is in (checkRecord); not a door through a place (it must be the pinned version, as
    // now), nor after Reload or Try again.
    const fresh = !!p.freshRecord;
    p.freshRecord = false;
    let kept = null;
    try {
      did = await resolver.didFor(parsed.actor);
      if (!alive()) return;
      if (await moderation.isHidden(did, parsed.rkey) || (way && await moderation.isAccountHidden(did))) {
        if (!alive()) return;
        if (way) { wayBlocked(p, tab, "Where it leads isn't shown in Raku."); return; }
        p.state = 'hidden';
        p.title = 'Not shown';
        drawChrome();
        status(p, 'hidden', "This tile isn't shown in Raku.",
          h('a', { href: TAKEDOWNS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'Reporting and takedowns ↗'));
        return;
      }
      kept = way || fresh ? null : resolver.keptTileRecord(did, parsed.rkey);
      [record, account] = await Promise.all([kept || resolver.tileRecord(did, parsed.rkey), resolver.account(did)]);
      if (!alive()) return;
    } catch (err) {
      if (!alive()) return;
      const msg = err instanceof NetError ? err.message : "Couldn't find this tile.";
      if (way) { wayBlocked(p, tab, msg); return; }
      p.state = 'error';
      // Try again only when trying again could help (not for a missing tile or a refused address).
      const retry = !(err instanceof NetError) || ['network', 'timeout', 'upstream'].includes(err.code);
      status(p, 'error', msg, retry ? button('Try again', () => reload(tab.id)) : null);
      return;
    }

    const d = describeTile(record);
    if (!d.ok) { if (way) { wayBlocked(p, tab, d.reason); return; } p.state = 'error'; status(p, 'error', d.reason); return; }
    // A door through a place opens exactly the version the place points at (as the travel page, and the tables' pins).
    if (way && way.door.pinned && record.cid !== way.door.pinned) { wayBlocked(p, tab, 'The tile there has changed since its place was pointed at it.'); return; }
    // (cid: the version that will run, for a game's saved records: CJ2-9)
    const keep = { kind: 'tile', did, rkey: parsed.rkey, name: d.name, by: '', cid: record.cid };
    p.keep = keep;
    if (way) {
      if (p.screen) screenPicture(p, did, account.pds, d.manifest);
      resolver.checkedHandle(did).then((handle) => { if (handle) keep.by = handle; });
      drawChrome();
    } else if (world) {
      p.title = world.title;
      if (!opts.viaWay) p.shownAddress = world.uri;   // (reached by a way: the tab keeps the way's address, RW2)
      resolver.checkedHandle(did).then((handle) => { if (handle) keep.by = handle; });
      drawChrome();
    } else {
      p.title = d.name;
      p.shownAddress = atUri(did, parsed.rkey);
      drawChrome();
      const didForm = p.shownAddress;
      resolver.checkedHandle(did).then((handle) => {
        // (the tile may have started meanwhile, so check the address rather than the attempt)
        if (handle && p.uri === uri && p.shownAddress === didForm) { p.shownAddress = atUri(handle, parsed.rkey); keep.by = handle; drawChrome(); }
      });
    }

    const verdict = sizeVerdict(d.declaredBytes);
    if (verdict === 'refuse') {
      p.state = 'error';
      status(p, 'refused', `This tile is too large to open here (${formatBytes(d.declaredBytes)}). Raku opens tiles up to ${formatBytes(LIMITS.maxBytes)}.`);
      return;
    }
    const sizeKey = atUri(did, parsed.rkey);
    const check = { did, rkey: parsed.rkey, cid: record.cid };
    // Dango Blocks (companion.js): the account's pet, and its saved home when no world was named, before the tile starts
    // (it takes its welcome only in its first 0.6 s)
    if (isPetTile(did, d.manifest)) {
      status(p, 'loading', 'Finding your pet…');
      const [companion] = await Promise.all([companionFor({ world }), hangRoom(world)]);
      if (!alive()) return;
      p.petTile = true;
      p.companion = companion;
      if (companion && companion.home) p.worldOpen = companion.home;
    }
    if (verdict === 'ask' && !largeOk.has(sizeKey)) {
      p.state = 'asking';
      status(p, 'ask', `This tile is large (${formatBytes(d.declaredBytes)}). Open anyway?`,
        button('Open anyway', () => { largeOk.add(sizeKey); startTile(p, tab, uri, did, account.pds, d, kept ? check : null); }, 'primary'),
        button('Not now', () => (tabs.canBack(tab.id) ? tabs.back(tab.id) : tabs.go(tab.id, null))));
      return;
    }
    startTile(p, tab, uri, did, account.pds, d, kept ? check : null);
  }

  // check (PT1, PT5): { did, rkey, cid } when the tile started from a kept copy of its record: read again once its page
  // is in, and a note if it has changed or been deleted since.
  function startTile(p, tab, uri, did, pds, d, check = null) {
    const keep = p.keep, screen = p.screen, arrival = p.arrival, worldOpen = p.worldOpen, spaceTile = p.spaceTile;
    const petTile = p.petTile, companion = p.companion;
    p.screen = null;                                   // (kept: clearPane would let go of its picture)
    clearPane(p);
    p.keep = keep;
    p.arrival = arrival;
    p.worldOpen = worldOpen;                           // (a world the tab opened, handed to the tile in its welcome)
    p.spaceTile = spaceTile;                           // (part E1: a private tile, its files from its space)
    p.petTile = petTile; p.companion = companion;
    p.blocksGame = blocksGame(d.manifest);
    if (screen) { p.screen = screen; p.el.append(screen.el); }
    // What "Save this tile as a file" saves (part 2a): this tile, at the version read (an ordinary tile only: tables,
    // renderer tiles and the rooms house open elsewhere and never reach here).
    p.saveSource = keep && keep.kind === 'tile' ? { did, rkey: keep.rkey, pds, tile: d.manifest, recordCid: d.cid, name: d.name } : null;
    const mine = p.attempt;
    const alive = () => mine === p.attempt;
    p.state = 'loading';
    status(p, 'loading', 'Loading tile…');
    p.timers = [
      setTimeout(() => { if (alive() && p.state === 'loading') status(p, 'loading', 'Still loading…'); }, TIMES.still),
      setTimeout(() => { if (alive() && p.state === 'loading') status(p, 'loading', 'Still loading…', button('Try again', () => startTile(p, tab, uri, did, pds, d))); }, TIMES.retry),
    ];
    // A known player (P1, U2): recognized from the record's file list, then each player file's bytes hashed as fetched;
    // the check mark shows once they all match (never anything more: the tile runs the same either way).
    const player = recognizePlayer(d.manifest);
    const playerCheck = player ? createPlayerCheck(player) : null;
    // A private tile (part E1): the same loader shape, its files read from the space and checked against their CIDs.
    const makeLoader = spaceTile ? (o) => spaceTileLoader({ getBlob: spaceTile.getBlob, manifest: d.manifest, onData: o.onData, onFile: o.onFile }) : createPathLoader;
    const loader = makeLoader({
      files, pds, did, manifest: d.manifest,
      onData: playerCheck ? (path, bytes) => {
        playerCheck.see(path, bytes).then((st) => { if (st === 'yes' && alive() && !p.badge) { p.badge = { kind: 'player', player }; drawChrome(); } });
      } : null,
      onFile(path, ok, err) {
        if (!alive()) return;
        if (path === '/' || path === '/index.html') {
          p.timers.forEach(clearTimeout);
          if (ok) {
            p.state = 'ready'; hideStatus(p); drawChrome();
            if (check) { const c = check; check = null; checkRecord(c, alive, (kind) => recordNote(p.el, kind, () => reload(tab.id))); }
            // The screen between places (ways): a destination without ways shows after a moment; one with ways when it
            // says hello (fromWayTile), or after a while if it never does.
            if (p.screen) { const s = p.screen; p.timers.push(setTimeout(() => { if (alive() && p.screen === s) revealScreen(p, 0); }, p.worldOpen ? WORLD_TRIP.loadMs : p.ways ? WAYS.helloMs : WAYS.plainMs)); }
            // RW10: a tile opened in the tab in front gets the keys once its page is in (twice, as its page settles); with
            // the screen between places up, revealScreen hands them over when it goes.
            else for (const ms of KEYS_AFTER_MS) p.timers.push(setTimeout(() => { if (alive() && !p.screen) focusIfFront(p); }, ms));
          }
          else { p.state = 'error'; status(p, 'error', err?.message || "Couldn't load this tile.", button('Try again', () => startTile(p, tab, uri, did, pds, d))); }
        } else if (!ok && err?.code === 'too-large') {
          say(`"${d.name}" asked for more than ${formatBytes(LIMITS.maxBytes)} of files; Raku stopped there.`);
        }
      },
    });
    const tile = new Tile(mothership, uri, d.manifest, loader);
    const frame = tile.renderContent(600);
    frame.className = 'tile-frame';
    frame.removeAttribute('style');
    frame.title = d.name;
    frame.setAttribute('allow', '');                 // no camera, microphone, location… for tiles (stage 1)
    frame.setAttribute('referrerpolicy', 'no-referrer');
    if (!TILE_POPUPS) frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-downloads');
    p.frame = frame;
    p.el.prepend(frame);
    if (!spaceTile) declaredPlay.start(p);             // (a game Raku makes promises about: its line above the frame, SC15)
    if (spaceTile) loadPrivateIcon(p, spaceTile, d.manifest, alive);
    else loadIcon(p, did, pds, d.manifest, alive);
    // A tile with ways (a /ways.json): Raku is its host (ways.js). Not a private tile's (E-5: later).
    if (!spaceTile && d.manifest.resources?.['/ways.json']) hostWays(p, did, pds, d.manifest);
    // What this tile asks of Raku (decision 12): a small Messages button appears with its first message.
    p.panel = createPanel({ label: `What "${d.name}" asks of Raku` });
    p.panel.button.classList.add('panel-pill');
    p.panel.button.hidden = true;
    // Its × (Thunderbird Blocks round 7, R3): hides the pill for the rest of this visit (messages are still logged;
    // the pill comes back when the tile is opened again, which makes a new one). Shown only with the pill.
    const pill = h('div', { class: 'panel-pill-wrap' }, p.panel.button,
      h('button', { type: 'button', class: 'panel-pill-x', 'aria-label': 'Hide the Messages button until this tile is opened again',
        title: 'Hide until this tile is opened again', onclick: () => { p.panel.toggle(false); pill.hidden = true; } }, icon('close', 14)));
    p.el.append(p.panel.el, pill);
    // A private tile (E-2): said plainly at the bottom, with who built it and that it opens only in Raku.
    if (spaceTile) {
      const hint = h('div', { class: 'table-hint private-tile-hint', role: 'note', 'data-kind': 'private-tile' },
        icon('info', 16), h('span', {}, PRIVATE_TILE_WORDS.note(spaceTile.by), spaceTile.from ? h('span', { class: 'private-tile-from' }, ` · ${SAVE_TILE_WORDS.from(spaceTile.from)}`) : null),
        h('button', { type: 'button', class: 'table-hint-x', 'aria-label': 'Hide this note', title: 'Hide this note', onclick: () => hint.remove() }, icon('close', 14)));
      p.el.append(hint);
    }
    // One of a table's own tiles, opened on its own: say so, and offer the table (decision Q34).
    const table = keep && tableForTile(keep.did, keep.rkey);
    if (keep && isRoomHouse(keep.did, keep.rkey)) {
      const hint = h('div', { class: 'table-hint' }, h('span', {}, 'This tile holds the rules of Raku’s rooms.'),
        h('button', { type: 'button', class: 'primary', onclick: () => goRooms(tab) }, 'Open a room'),
        h('button', { type: 'button', class: 'table-hint-x', 'aria-label': 'Hide this note', onclick: () => hint.remove() }, icon('close', 14)));
      p.el.append(hint);
    }
    if (table) {
      const hint = h('div', { class: 'table-hint' }, h('span', {}, 'This tile is part of a table.'),
        h('button', { type: 'button', class: 'primary', onclick: () => tabs.go(tab.id, tableUri(table.id)) }, `Play ${table.name}`),
        h('button', { type: 'button', class: 'table-hint-x', 'aria-label': 'Hide this note', onclick: () => hint.remove() }, icon('close', 14)));
      p.el.append(hint);
    }
  }

  // PT1: a tile started from a kept copy of its record, read again in the background: changed → 'changed', deleted →
  // 'deleted'; the same, or the read failing (no connection, a slow server), says nothing.
  function checkRecord({ did, rkey, cid }, alive, onNews) {
    resolver.tileRecord(did, rkey).then((rec) => { if (alive() && rec.cid !== cid) onNews('changed'); })
      .catch((err) => { if (alive() && err instanceof NetError && err.code === 'not-found') onNews('deleted'); });
  }
  // PT5: the note at the bottom of the tile (the table-hint bar): "updated" with Reload (the new version) and ×, or
  // "deleted" with × only. The old version keeps running until then. One note at a time, in place of any other bar.
  function recordNote(holder, kind, onReload) {
    for (const old of holder.querySelectorAll(':scope > .table-hint')) old.remove();
    const hint = h('div', { class: 'table-hint record-hint', 'data-kind': kind, role: 'status' },
      h('span', {}, kind === 'changed' ? 'This tile has been updated since it opened.' : 'Its author has deleted this tile.'),
      kind === 'changed' ? h('button', { type: 'button', class: 'primary', onclick: () => { hint.remove(); onReload(); } }, 'Reload') : null,
      h('button', { type: 'button', class: 'table-hint-x', 'aria-label': 'Hide this note', onclick: () => hint.remove() }, icon('close', 14)));
    holder.append(hint);
    return hint;
  }

  // ---------- tile files (claude/tile-files-plan.md, part 1) ----------
  // A .tile file, picked with the button beside the address box (or Ctrl+O) or dropped on Raku, is read in a worker
  // (tile-file.js: its size, its manifest, every file against its address), then runs in a tab through the same loader,
  // loading server and sandbox as any other tile; its files come from the file, so nothing about it is fetched. The tab's
  // address is raku:file/<id>; Raku keeps no copy, so after a reload the tab says to open the file again.
  function pickTileFile() {
    try { if (typeof filePicker.showPicker === 'function') { filePicker.showPicker(); return; } } catch { /* fall back */ }
    filePicker.click();
  }
  let readingFile = false;
  let savedTable = null;      // a table's saved match on its way to the tab that opens for it
  async function openTileFile(file) {
    if (readingFile) { say('Still reading the last file…'); return; }
    readingFile = true;
    const fileName = String(file && file.name ? file.name : 'tile file').slice(0, 120);
    say(`Opening “${fileName}”…`);
    let r;
    try { r = await readTileFileInWorker(file, { makeWorker: makeTileFileWorker }); }
    catch { r = { ok: false, reason: "This file couldn't be read as a tile file." }; }
    finally { readingFile = false; }
    if (!r.ok) { say(`Couldn't open “${fileName}”: ${r.reason}`); return; }
    // A saved match of a table Raku knows (Daisy; daisy-save.js): the table, with its welcome-back card, not a file tab.
    let found;
    try { found = await tableInFile(r, { tables: TABLES, tileRecord: resolver.tileRecord }); }
    catch { say(`Couldn't open “${fileName}” just now: Raku couldn't reach the table's tiles. Try again in a moment.`); return; }
    if (found) {
      const at = tableUri(found.table.id, 'bot');
      savedTable = { uri: at, house: found.house, status: r.state.status, data: r.state.data, file: await rawCid(r.bytes), fileName };
      say('');
      const front = tabs.active;
      if (!current(front) && !rooms.isRoomTab(front.id)) tabs.go(front.id, at);
      else if (!openNew(at)) savedTable = null;
      return;
    }
    const uri = fileUri(openedFiles.add({ fileName, name: r.name, manifest: r.manifest, files: r.files, bytes: r.bytes }));
    say('');
    // Its saved state (tile save state, rung 2): handed to the tile's first hello in this tab, once, as rung 1 hands a
    // new tab its state (fromState); a state Raku won't hand over starts the tile fresh, with the reason. No state: as before.
    // (a game whose declaration says no file carries progress, SC20: whatever the file holds, the tile starts afresh)
    const st = neverInFiles(Object.values(GAME_SAVES), r.manifest) ? { status: 'none' } : r.state || { status: 'none' };
    const entry = st.status === 'ok' ? { uri, data: st.data, note: 'file' }
      : st.status !== 'none' ? { uri, over: true, note: `file-${st.status}` } : null;
    const tab = tabs.active;
    if (!current(tab) && !rooms.isRoomTab(tab.id)) { if (entry) stateHost.carry(tab.id, entry); tabs.go(tab.id, uri); }
    else { const t = openNew(uri); if (t && entry) stateHost.carry(t.id, entry); }
  }
  function openFileTile(p, tab, target) {
    const mine = p.attempt;
    const alive = () => mine === p.attempt;
    const f = openedFiles.get(target.id);
    if (!f) {
      p.title = 'Tile file';
      p.shownAddress = '';
      p.state = 'error';
      status(p, 'file-gone', "This tile was opened from a file. Raku doesn't keep a copy, so open the file again to see it.",
        button('Open a tile file…', () => pickTileFile(), 'primary'));
      drawChrome();
      return;
    }
    p.title = f.name;
    p.shownAddress = f.fileName;
    p.saveFile = f.bytes ? f : null;   // saving it again (R2-9): its own bytes, kept since it was opened
    p.state = 'loading';
    status(p, 'loading', 'Opening the tile…');
    const loader = filePathLoader(f, (path, ok) => {
      if (!alive() || path !== '/') return;
      if (ok) {
        p.state = 'ready'; hideStatus(p); drawChrome();
        for (const ms of KEYS_AFTER_MS) p.timers.push(setTimeout(() => { if (alive()) focusIfFront(p); }, ms));
      } else { p.state = 'error'; status(p, 'error', "This tile file's page couldn't be shown."); }
    });
    const tile = new Tile(mothership, target.uri, f.manifest, loader);
    const frame = tile.renderContent(600);
    frame.className = 'tile-frame';
    frame.removeAttribute('style');
    frame.title = f.name;
    frame.setAttribute('allow', '');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    if (!TILE_POPUPS) frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-downloads');
    p.frame = frame;
    p.el.prepend(frame);
    // Its icon, from the file (a picture by its bytes, at most 512 KB, as loadIcon).
    const ic = Array.isArray(f.manifest.icons) && f.manifest.icons[0] ? f.files.get(f.manifest.icons[0].src) : null;
    const type = ic && ic.length <= 512 * 1024 ? sniffPicture(ic) : null;
    if (type) p.icon = URL.createObjectURL(new Blob([ic], { type }));
    // Said plainly, and kept to the tab: nobody vouches for a file's maker.
    const hint = h('div', { class: 'table-hint file-hint', role: 'note', 'data-kind': 'file' },
      icon('info', 16), h('span', {}, 'Opened from a file', h('span', { class: 'file-hint-name' }, ` (${f.fileName})`), ' · author not verified'),
      // Saving it privately (part E2, E2-1): at the end of this bar, files only (E2-2)
      h('button', { type: 'button', class: 'file-save-private', onclick: () => askSavePrivately(p, tab, f, hint) }, SAVE_TILE_WORDS.button),
      h('button', { type: 'button', class: 'table-hint-x', 'aria-label': 'Hide this note', title: 'Hide this note', onclick: () => { p.saveBox?.remove(); hint.remove(); } }, icon('close', 14)));
    p.el.append(hint);
    drawChrome();
  }

  // Part E2 (claude/blocks-private-worlds-stage2e2-scope.md, E2-3 to E2-5, E2-12): a tile opened from a file, saved into
  // a new private tile space of the current account. A small box over the bar first: what private means here, where the
  // file says it came from (not verified), and which of its files are already public on this account (E1-F2: they stay
  // public; said, never blocking). A sign-in without the upload permission (or from before private tiles) gets the small
  // sign-in window from this click (E1-F1), then the save. Afterwards the tab opens the tile at its at:space/… address.
  function askSavePrivately(p, tab, f, hint) {
    if (p.saveBox && p.saveBox.isConnected) { p.saveBox.querySelector('button.primary')?.focus(); return; }
    const mine = p.attempt;
    const alive = () => mine === p.attempt && !!box.isConnected;
    const cur = auth.current();
    const words = h('div', { class: 'private-save-words' });
    const lineFrom = h('p', { class: 'small private-save-from', hidden: true });
    const lineOverlap = h('p', { class: 'small private-save-overlap' });
    const statusLine = h('p', { class: 'small rk-status', role: 'status', 'aria-live': 'polite' });
    const saveBtn = h('button', { type: 'button', class: 'primary' }, SAVE_TILE_WORDS.save);
    const cancelBtn = h('button', { type: 'button', onclick: () => box.remove() }, 'Cancel');
    const box = h('div', { class: 'private-save-box', role: 'dialog', 'aria-label': SAVE_TILE_WORDS.ask(f.name) },
      h('h3', {}, SAVE_TILE_WORDS.ask(f.name)), words, lineFrom, lineOverlap, statusLine, h('div', { class: 'world-edit' }, saveBtn, cancelBtn));
    p.saveBox = box;
    hint.before(box);
    if (!cur) {
      words.append(h('p', { class: 'small' }, 'Sign in to Raku (the account menu) to save tiles privately.'));
      saveBtn.hidden = true; lineOverlap.hidden = true;
      return;
    }
    words.append(h('p', { class: 'small' }, SAVE_TILE_WORDS.line), h('p', { class: 'small' }, `It’s saved to @${cur.handle}.`));
    const sf = cleanSavedFrom(f.manifest && f.manifest.savedFrom);
    if (sf) {
      lineFrom.hidden = false;
      lineFrom.textContent = SAVE_TILE_WORDS.from(sf.did);
      resolver.checkedHandle(sf.did).then((hd) => { if (hd && alive()) lineFrom.textContent = SAVE_TILE_WORDS.from(`@${hd}`); }).catch(() => {});
    }
    // E1-F2 (E2-4): which files this account already publishes in its public tiles
    lineOverlap.textContent = 'Checking your public tiles…';
    (async () => {
      const ups = await fileUploads(f);
      const o = await publicOverlap({ cids: ups.map((u) => u.cid), listPublic: (c) => resolver.listTiles(cur.did, c) });
      if (!alive()) return;
      lineOverlap.textContent = !o ? SAVE_TILE_WORDS.overlapUnknown : o.count ? SAVE_TILE_WORDS.overlap(o.count, ups.length, o.names, o.more) : '';
      lineOverlap.hidden = !lineOverlap.textContent;
    })().catch(() => { if (alive()) lineOverlap.textContent = SAVE_TILE_WORDS.overlapUnknown; });
    let busy = false;
    saveBtn.addEventListener('click', () => {
      if (busy) return;
      const did = cur.did;
      if (auth.coversAnyUploads(did) && auth.coversPrivateTiles(did)) { doSave(did); return; }
      // (the small window opened first, from this click, as the world save sheet and Add test tile do)
      const popup = auth.openWindow();
      if (!popup) { statusLine.textContent = SAVE_TILE_WORDS.popup; return; }
      const waiting = new AbortController();
      busy = true; saveBtn.disabled = true;
      statusLine.replaceChildren(SAVE_TILE_WORDS.approve, ' ', h('button', { type: 'button', class: 'linkish', onclick: () => waiting.abort() }, 'Cancel'));
      auth.signIn(cur.handle && cur.handle.includes('.') ? cur.handle : did, WORLD_SCOPE, { signal: waiting.signal }).then((who) => {
        busy = false; saveBtn.disabled = false;
        if (!alive()) return;
        if (who !== did || !auth.coversAnyUploads(did) || !auth.coversPrivateTiles(did)) { statusLine.textContent = SAVE_TILE_WORDS.notAllowed; return; }
        doSave(did);
      }, (err) => { busy = false; saveBtn.disabled = false; if (alive()) statusLine.textContent = err?.message || 'Couldn’t sign in.'; });
    });
    async function doSave(did) {
      busy = true; saveBtn.disabled = true; cancelBtn.disabled = true;
      statusLine.textContent = 'Saving…';
      try {
        const out = await savePrivateTile({ auth, did, file: f, newKey: newWorldKey, indexKnown: privateTileIndexKnown,
          onProgress: (n, total) => { if (alive()) statusLine.textContent = SAVE_TILE_WORDS.progress(n, total); } });
        console.info('[raku] tile saved privately', out.uri);
        if (mine !== p.attempt) { say(out.listed ? SAVE_TILE_WORDS.saved : SAVE_TILE_WORDS.notListed); return; }
        box.remove();
        tabs.go(tab.id, out.uri);
        say(out.listed ? SAVE_TILE_WORDS.saved : SAVE_TILE_WORDS.notListed);
      } catch (err) {
        if (!alive()) return;
        statusLine.textContent = err instanceof PrivateTileError ? err.message
          : err instanceof SignInNeeded ? 'Your sign-in has run out. Sign in again (the account menu), then try again.'
          : `Couldn’t save it privately: ${err?.message || 'try again'}.`;
      } finally { busy = false; saveBtn.disabled = false; cancelBtn.disabled = false; }
    }
    setTimeout(() => { if (alive()) saveBtn.focus(); }, 0);
  }

  // Part 2a: the tile in the front tab, saved as a file. Its files come through Raku's kept files (most are there already,
  // fetched to run it), each checked against its address; the author's server is asked for the record's signed proof,
  // carried in the file unchecked (2b checks it). D3: a line says what won't work from the file, when Raku can tell.
  // Rung 2, build 3 (claude/tile-save-state-notes.md, R2-7, R2-9, R2-11 to R2-15): a tile that said hello gets the box
  // first; "With your progress" asks the tile (rung 1's save, about 1 s) and puts its answer in the file as the last block,
  // naming the file's own header (withState). A tab opened from a file saves that file's tile exactly as it came (the
  // same header, the same tile CID, its proof blocks kept), its old progress replaced or, for "Just the tile", left out.
  // No answer, too big or not JSON: just the tile, said so (R2-15). The file is named after the tile either way (R2-13).
  function saveTileFile() {
    const p = paneFor(tabs.active);
    if (!p.saveSource && !p.saveFile && !tableSaves(p)) return;
    if (!saveBox.hidden) { toggleSaveBox(false); return; }
    // (no "With your progress" for a game whose declaration rules it out, SC20)
    const plainOnly = neverInFiles(Object.values(GAME_SAVES), p.saveSource ? p.saveSource.tile : p.saveFile && p.saveFile.manifest);
    if (tableSaves(p) || (p.frame && p.stateHello && !plainOnly)) { toggleSaveBox(true); return; }
    saveNow(p, false);
  }
  let saveBoxPane = null;
  function toggleSaveBox(open) {
    if (!open) { saveBox.hidden = true; saveBoxPane = null; saveFileBtn.setAttribute('aria-expanded', 'false'); return; }
    const p = paneFor(tabs.active);
    const choose = (withProgress) => {
      const same = saveBoxPane === p && paneFor(tabs.active) === p;
      toggleSaveBox(false);
      saveFileBtn.focus();
      if (same) (tableSaves(p) ? saveTable : saveNow)(p, withProgress);
    };
    const words = tableSaves(p) ? { ...SAVE_FILE_WORDS, title: DAISY_SAVE_WORDS.title, line: DAISY_SAVE_WORDS.line } : SAVE_FILE_WORDS;
    saveBox.replaceChildren(
      h('p', { class: 'savefile-title' }, words.title),
      h('button', { type: 'button', class: 'savefile-choice', 'data-choice': 'plain', onclick: () => choose(false) }, words.plain),
      h('button', { type: 'button', class: 'savefile-choice', 'data-choice': 'progress', 'aria-describedby': 'rk-save-box-line', onclick: () => choose(true) }, words.progress),
      h('p', { class: 'savefile-line', id: 'rk-save-box-line' }, words.line));
    // Pinned to the screen under the button, within the width you can see (as the check mark's panel).
    const vw = document.documentElement.clientWidth || innerWidth;
    const at = saveFileBtn.getBoundingClientRect();
    const width = Math.min(300, vw - 16);
    saveBox.style.width = `${width}px`;
    saveBox.style.left = `${Math.round(Math.max(8, Math.min(at.right - width, vw - 8 - width)))}px`;
    saveBox.style.top = `${Math.round(at.bottom + 6)}px`;
    saveBoxPane = p;
    saveBox.hidden = false;
    saveFileBtn.setAttribute('aria-expanded', 'true');
    saveBox.querySelector('.savefile-choice')?.focus();
  }
  document.addEventListener('pointerdown', (e) => { if (!saveBox.hidden && !saveFileBtn.contains(e.target) && !saveBox.contains(e.target)) toggleSaveBox(false); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !saveBox.hidden) { toggleSaveBox(false); saveFileBtn.focus(); } });
  // a click into a tile never reaches Raku's page, but Raku's window loses the focus: close it then too, and on a resize
  addEventListener('blur', () => { if (!saveBox.hidden) toggleSaveBox(false); });
  addEventListener('resize', () => { if (!saveBox.hidden) toggleSaveBox(false); });

  // A tile's record as a plain .tile file: its files through Raku's kept files, and the record's signed proof.
  const savedTile = (src, onProgress) => buildSavedTile({
    source: src,
    getFile: (cid, budget) => files.get(src.pds, src.did, cid, budget),
    fetchProof: async () => {
      const url = `${src.pds}/xrpc/com.atproto.sync.getRecord?did=${encodeURIComponent(src.did)}&collection=${TILE_RECORDS}&rkey=${encodeURIComponent(src.rkey)}`;
      const got = await fetchLimited(url, { timeoutMs: LIMITS.lookupMs, maxBytes: 256 * 1024 });
      return got.ok ? got.bytes : null;
    },
    ...(onProgress ? { onProgress } : {}),
  });
  // A table whose house can save an unfinished match (Daisy against the bot; tables/daisy-save.js): the same button and
  // box. Its file is the house's tile, plain or with the match so far.
  const tableSaves = (p) => !!(p.table && p.table.driver && p.table.driver.canSaveFile);
  function saveTable(p, withProgress) {
    if (savingFile) { say('Still saving the last tile…'); return; }
    const { table, driver, host } = p.table;
    const houseTile = async () => {
      const [did, , rkey] = table.house.uri.replace(/^at:\/\//, '').split('/');
      const [rec, { pds }] = await Promise.all([resolver.tileRecord(did, rkey), resolver.account(did)]);
      if (rec.cid !== table.house.cid) throw new Error('the table’s tiles have changed');
      const r = await savedTile({ did, rkey, pds, tile: rec.value.tile, recordCid: rec.cid, name: rec.value.tile.name });
      if (!r.ok) throw new Error(r.reason);
      return r;
    };
    const busy = (on) => { savingFile = on; saveFileBtn.disabled = on; };
    if (!withProgress) {
      busy(true);
      houseTile().then((r) => { downloadFile(r.bytes, r.fileName); say(`Saved “${r.fileName}”: the table’s house tile, without your match.`, { keep: true }); },
        () => say('Couldn’t save the tile just now. Try again in a moment.', { keep: true })).finally(() => busy(false));
      return;
    }
    // (not held busy while a sign-in window is open: the person may close it and try again)
    let held = false;
    saveMatch({
      auth, table, host, say, download: downloadFile,
      driver: { get account() { return driver.account; }, askMatch: (o) => { if (savingFile) return Promise.resolve({ ok: false, why: 'no-answer' }); held = true; busy(true); return driver.askMatch(o); }, hold: driver.hold, moved: driver.moved },
      houseFile: async () => (await houseTile()).bytes,
      onDone: () => { if (held) busy(false); held = false; },
    });
  }

  let savingFile = false;
  async function saveNow(p, withProgress) {
    const src = p.saveSource, f = p.saveFile;
    if (!src && !f) return;
    if (savingFile) { say('Still saving the last tile…'); return; }
    savingFile = true;
    saveFileBtn.disabled = true;
    const name = src ? src.name : f.name;
    try {
      // The progress first, so it's what it was at the click (the tile asked is the tile in this tab, R2-7).
      let got = null;
      if (withProgress) {
        const frame = p.frame;
        got = frame && p.stateHello ? await stateHost.ask((m) => frame.contentWindow.postMessage(m, '*'), p) : { ok: false, why: 'no-answer' };
      }
      let bytes, fileName;
      if (f) {
        bytes = f.bytes;
        fileName = saveFileName(f.name);
      } else {
        const r = await savedTile(src, (n, total) => { if (total > 3) say(`Saving “${name}”… ${n} of ${total} files`); });
        if (!r.ok) { say(`Couldn't save “${name}”: ${r.reason}`, { keep: true }); return; }
        bytes = r.bytes;
        fileName = r.fileName;
      }
      let inside = false;
      if (got && got.ok) {
        const w = await withState(bytes, got.data);
        if (w.ok) { bytes = w.bytes; inside = true; }
      }
      // A file's old progress never goes along when this save doesn't carry new progress.
      if (!inside && f) {
        const w = await withState(bytes, null);
        if (!w.ok) { say(`Couldn't save “${name}” just now. Try again in a moment.`, { keep: true }); return; }
        bytes = w.bytes;
      }
      downloadFile(bytes, fileName);
      const lines = [withProgress && !inside ? SAVE_FILE_WORDS.without(fileName) : `Saved “${fileName}”.${inside ? ` ${SAVE_FILE_WORDS.inside}` : ''}`];
      if (src) {
        const by = p.keep && p.keep.by ? `@${p.keep.by}` : src.did;
        lines.push(`It's ${by}'s tile; it records where it came from.`, ...savedNotes(src.tile, { did: src.did, rkey: src.rkey, games: gamesForTile }));
      }
      say(lines.join(' '), { keep: true });   // R2-16: a save's result stays until its × or the next line
    } catch {
      say(`Couldn't save “${name}” just now. Try again in a moment.`, { keep: true });
    } finally {
      savingFile = false;
      saveFileBtn.disabled = false;
    }
  }

  // ---------- ways (claude/raku-ways-plan.md, RW1 to RW8) ----------
  // A way taken (raku:way/<account>/<signpost>, RW2): read the signpost (or take the door this tab's history kept, for
  // Back and Forward), then open where it leads in this tab, arriving at the signpost's entrance (or, going back, at
  // the portal you left by). Dormant: "This doesn't lead anywhere yet."; several places: "Pick a door"; anything in the
  // way (hidden, unreadable, changed since its place was pointed at it): "The way is blocked."
  async function openWay(p, tab, target, arrival) {
    const mine = p.attempt;
    const alive = () => mine === p.attempt;
    const st = stateAt(tab) || {};
    const fresh = p.freshWay;
    p.freshWay = false;
    p.state = 'finding';
    p.title = 'On the way…';
    p.shownAddress = target.uri;
    drawChrome();
    showScreen(p);
    // (a block world's door kept in the tab's history: its specks and poster at once, stage 6)
    if (!fresh && st.door) worldDoorLook(p, st.door);
    let did;
    try {
      did = await resolver.didFor(target.actor);
      if (!alive()) return;
      if (await moderation.isAccountHidden(did)) { if (alive()) wayBlocked(p, tab, "This signpost isn't shown in Raku."); return; }
    } catch (err) {
      if (alive()) wayBlocked(p, tab, err instanceof NetError ? err.message : "Couldn't find this signpost's account.");
      return;
    }
    if (!alive()) return;
    const didForm = wayUri(did, target.rkey);
    p.shownAddress = didForm;
    drawChrome();
    // (the place's tile may have started meanwhile, which begins a new load on the pane: so check the address shown, as
    // openTile does, rather than the load; on Back and Forward the door is kept, and the tile starts at once)
    const shownFor = p.uri;
    resolver.checkedHandle(did).then((hd) => { if (hd && p.uri === shownFor && p.shownAddress === didForm) { p.shownAddress = wayUri(hd, target.rkey); drawChrome(); } });
    let door = !fresh && st.door ? st.door : null;
    if (!door) {
      const view = await ways.lookUp(did, target.rkey).catch(() => ({ state: 'error', doors: [] }));
      if (!alive()) return;
      if (view.state === 'dormant') {
        removeScreen(p);
        p.state = 'error';
        p.title = 'Leads nowhere yet';
        drawChrome();
        status(p, 'dormant', `This doesn't lead anywhere yet.${view.note ? ` (${view.note})` : ''}`, tabs.canBack(tab.id) ? button('Back', () => tabs.back(tab.id)) : null);
        return;
      }
      if (view.state !== 'open') { wayBlocked(p, tab, "The signpost couldn't be read just now."); return; }
      const usable = view.doors.filter((d) => !d.broken);
      const one = chosenDoor(view, st.pick) || (view.doors.length === 1 ? usable[0] : null);
      if (!one && !usable.length) { wayBlocked(p, tab, (view.doors[0] && view.doors[0].broken) || "Where it leads couldn't be opened."); return; }
      if (!one) {
        // Several places and none chosen yet (a reload, or a link): pick one here.
        p.state = 'ready';
        p.title = 'Pick a door';
        drawChrome();
        pickDoors(p, view, {
          onGo: (d) => { const kept = keepDoor(d); setWayState(tab, { ...st, door: kept }); enterDoor(p, tab, kept, arrival); },
          onBack: tabs.canBack(tab.id) ? () => tabs.back(tab.id) : null,
        });
        return;
      }
      door = keepDoor(one);
      setWayState(tab, { ...st, door });
    }
    enterDoor(p, tab, door, arrival);
  }
  // Keep the door with this place in the tab's history (Back and Forward come back to it without reading again).
  function setWayState(tab, state) { if (tab.states) tab.states[tab.at] = state; }

  function enterDoor(p, tab, door, arrival) {
    p.title = door.name;
    drawChrome();
    showScreen(p, { name: door.name, by: door.by });
    if (door.world) { worldDoorLook(p, door); enterWorldDoor(p, tab, door, arrival); return; }
    openTile(p, tab, door.tile, { way: { door, entrance: (arrival && arrival.entrance) || door.entrance } });
  }

  function wayBlocked(p, tab, why) {
    removeScreen(p);
    p.state = 'error';
    p.title = 'The way is blocked';
    drawChrome();
    status(p, 'error', `The way is blocked. ${why || ''}`.trim(),
      button('Try again', () => reload(tab.id)),
      tabs.canBack(tab.id) ? button('Back', () => tabs.back(tab.id)) : null);
  }

  // Raku as a host (RW3): read the tile's /ways.json and each exit's signpost (open or dormant) while the tile loads, so
  // its hello can be answered at once. A /ways.json that can't be read leaves Raku a plain viewer for that tile.
  function hostWays(p, did, pds, manifest) {
    const host = { ways: null, statuses: null, arrived: false, helloed: false, busy: false };
    p.ways = host;
    host.ready = (async () => {
      const cid = blobCidOf(manifest.resources['/ways.json']);
      if (!cid) return false;
      const buf = await files.get(pds, did, cid, { left: WAYS.waysBytes });
      const w = buf ? readWays(JSON.parse(new TextDecoder().decode(buf))) : null;
      if (!w) return false;
      const statuses = {};
      await Promise.all(w.exits.map(async (x) => { statuses[x.id] = await ways.state(x.signpost); }));
      host.ways = w;
      host.statuses = statuses;
      return true;
    })().catch(() => false);
  }

  const postTo = (pane, msg) => { try { pane.frame?.contentWindow?.postMessage(msg, '*'); } catch { /* the tile has gone */ } };
  // The keys to the tile (as the travel page's W40): its own window is inside the loader's frame, and a page may call
  // focus() on another site's window, so arrow keys reach the place without a click.
  function focusTile(pane) {
    try { pane.frame?.focus(); } catch { /* fine */ }
    try { const inner = pane.frame?.contentWindow?.frames[0]; if (inner) inner.focus(); } catch { /* fine */ }
  }

  // RW10: a tile that opens in the tab in front gets the keys, as a page does in an ordinary browser, however it got
  // there (the address box, a card, Back and Forward, a reload); one in a background tab never does. Never taken from
  // someone typing in one of Raku's own boxes or using one of its menus or dialogs meanwhile.
  function focusIfFront(pane) {
    if (!pane.frame || !tabs.active || panes.get(tabs.active.id) !== pane) return;
    if (!checkPanel.hidden) return;      // the check mark's panel is open: the person is reading Raku's words
    const a = document.activeElement;
    if (a && a !== document.body && a !== pane.frame
      && (a.matches?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]') || a.closest?.('[role="dialog"], [role="menu"]'))) return;
    focusTile(pane);
  }

  // ---------- "Play here" (claude/raku-play-here-plan.md, PH1 to PH8) ----------
  // A tile post's tile running inside its post on Discover, built as a tab builds one (startTile: the same loader, frame
  // and sandbox, the same size rule) but held by the post's slot. One at a time across Raku (play-here.js); it stops on
  // its ×, when another starts, when its page goes (the pane's dispose), or a few seconds fully out of view.
  // Round C (claude/raku-expand-plan.md): discover.js can expand the slot to Raku's window (the frame is never moved);
  // and a tile with ways travels inside the post (D, EX6, EX7): the screen between places and "Pick a door" on the
  // slot, the next place started in the same slot, a trail of the places passed through for "Back to …".
  const postSlots = createOneAtATime({ awayMs: PLAY_HERE.awayMs });
  // Saving a tile's state, rung 1 (save-state.js, claude/tile-save-state-notes.md): who said hello, the questions
  // waiting, and what each new tab's tile is handed on its first hello.
  const stateHost = createStateHost();
  let playing = null;          // the tile playing: { el (its slot), slot, frame, ways, attempt, arrival, timers, observer, trail, … }
  // onState(kind, detail): 'starting' | 'slow' | 'playing' | 'keys' (detail: true/false) | 'stopped' | 'error' (detail: words)
  //   | 'place' (detail: { name, by, travelled, backTo, tab }: the place now, after a trip or Back) | 'note' (detail: words)
  // expand(): the slot expanded to Raku's window (a promise, once it has grown); expanded(): whether it is.
  // quiet (Autoplay, AU3): started by itself, so it takes no keys until it is clicked or tapped (or expanded).
  // Games in tile posts (claude/raku-play-here-games-plan.md, PG1 to PG4): spriteGame and gameSave as a tab's, per frame.
  // patchView (a webquilt patch with a view mode, quilt-page.js, claude/webquilt-view-patch-plan.md VP5): { init(), media(send,
  // alive) }: its page's data-ready is answered with init and then each picture (fromPatchView).
  function playInPost({ slot, uri, did, pds, d, onState, expand = null, expanded = () => false, quiet = false, world = null, patchView = null }) {
    const pane = { post: true, el: slot, slot, frame: null, ways: null, attempt: 0, arrival: null, timers: [], observer: null, state: 'loading', failed: null,
      onState, expand, expanded, quiet, inView: true, big: false, screen: null, tripStarted: null, trip: 0, spriteGame: null, gameSave: null,
      worldOpen: world, patchView, trail: createTrail({ uri, did, pds, d, name: d.name, by: null }) };
    postSlots.start(slot, () => endPost(pane));
    playing = pane;
    onState('starting');
    const start = () => runInPost(pane, pane.trail.here, { first: true });
    if (isPetTile(did, d.manifest)) {                 // (Dango Blocks: as in a tab, openTile)
      Promise.all([companionFor({ world }), hangRoom(world)]).then(([c]) => {
        if (playing !== pane) return;
        pane.petTile = true; pane.companion = c;
        if (c && c.home) pane.worldOpen = c.home;
        start();
      });
    } else start();
    resolver.checkedHandle(did).then((hd) => { if (hd && pane.trail.length && pane.trail.here.did === did && !pane.trail.here.by) pane.trail.here.by = hd; }).catch(() => {});
    if (typeof IntersectionObserver === 'function') {
      pane.observer = new IntersectionObserver((entries) => {
        for (const en of entries) { pane.inView = en.isIntersecting; postSlots.seen(slot, pane.big || en.isIntersecting); }
      });
      pane.observer.observe(slot);
    }
  }
  // A world post's Play here (W6): the world fetched and checked first (loadWorld; the tile waits only 0.6 s for its
  // welcome), then its tile in the slot as any tile post's, the world handed over in the welcome (fromBlocks). The tile is
  // the one the card worked out (W11: the current version of the tile the world names).
  function playWorldInPost({ slot, world, tile, onState, expand = null, expanded = () => false, quiet = false }) {
    onState('starting');
    const mark = Symbol('world');
    playWorldLoads.set(slot, mark);
    loadWorld(world.did, world.rkey).then((loaded) => {
      if (playWorldLoads.get(slot) !== mark) return;
      playWorldLoads.delete(slot);
      playInPost({ slot, uri: tile.uri, did: tile.did, pds: tile.pds, d: tile.d, onState, expand, expanded, quiet, world: loaded.info });
    }, (err) => {
      if (playWorldLoads.get(slot) !== mark) return;
      playWorldLoads.delete(slot);
      onState('error', err instanceof NetError ? err.message : "Couldn't open this world.");
    });
  }
  const playWorldLoads = new Map();
  // A song post's Play here (PB1, PB5): the pinned renderer for the record's kind (Tracks) in the slot, handed that record
  // over the data protocol as in a tab (fromRenderer answers its ready, its audio and picture requests, its opens). The
  // song record is the one the card read (rec), by its address with the DID. Expand, Stop and one-at-a-time as for tiles.
  function playRecordInPost({ slot, record, rec, title = '', onState, expand = null, expanded = () => false, quiet = false }) {
    const renderer = rendererFor(record.collection);
    const rdid = (/^at:\/\/([^/]+)\//.exec(renderer?.uri || '') || [])[1];
    const pane = { post: true, el: slot, slot, frame: null, ways: null, attempt: 0, arrival: null, timers: [], observer: null, state: 'loading', failed: null,
      onState, expand, expanded, quiet, inView: true, big: false, screen: null, tripStarted: null, trip: 0, spriteGame: null, gameSave: null, renderer: null,
      title, trail: createTrail({ uri: record.uri, did: record.did, pds: null, d: { name: title }, name: title, by: null }) };
    postSlots.start(slot, () => endPost(pane));
    playing = pane;
    onState('starting');
    const mine = ++pane.attempt;
    const alive = () => playing === pane && pane.attempt === mine;
    pane.timers.push(setTimeout(() => { if (alive() && pane.state === 'loading') pane.onState('slow'); }, TIMES.retry));
    (async () => {
      let tile = null, error = null;
      if (!renderer || !rdid) error = new Error('Raku has no tile that plays this kind of record.');
      else { try { tile = await mothership.loadTile(renderer.uri); } catch (err) { error = err; } }
      if (!alive()) return;
      if (!tile) {
        pane.failed = error instanceof TileChanged ? `The tile that plays songs (${renderer.name}) has changed since Raku was set up to use it, so Raku doesn't run it.`
          : (error?.message || `Raku couldn't load the tile that plays songs (${renderer?.name || 'Tracks'}).`);
        postSlots.stop(slot);
        return;
      }
      const frame = tile.renderContent(600);
      frame.className = 'tp-frame';
      frame.removeAttribute('style');
      frame.title = title || renderer.name;
      frame.setAttribute('allow', '');
      frame.setAttribute('referrerpolicy', 'no-referrer');
      if (!TILE_POPUPS) frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-downloads');
      pane.frame = frame;
      slot.prepend(frame);
      const handleSoon = Promise.race([resolver.checkedHandle(record.did).catch(() => null), new Promise((r) => setTimeout(() => r(null), RENDER.handleMs))]);
      handleSoon.then((hd) => { if (hd && pane.trail.here) pane.trail.here.by = hd; });
      const given = { uri: record.uri, did: record.did, value: rec.value, handle: handleSoon };
      pane.renderer = { payload: async () => recordPayload({ did: record.did, collection: record.collection, rkey: record.rkey, cid: rec.cid, value: rec.value, handle: await handleSoon, host: HOST_NAME }),
        given, ...rendererAnswers(pane, given) };
    })();
    if (typeof IntersectionObserver === 'function') {
      pane.observer = new IntersectionObserver((entries) => {
        for (const en of entries) { pane.inView = en.isIntersecting; postSlots.seen(slot, pane.big || en.isIntersecting); }
      });
      pane.observer.observe(slot);
    }
  }
  // Start a place's tile in the slot (the post's own, or one reached by a way): a new frame in place of the last one.
  // first: the post's own tile, as Play starts it (its "Starting…" panel, Try again on failing); a place reached by a
  // way shows the screen between places until it says hello (or a moment after, without ways), as a tab does.
  function runInPost(pane, place, { first = false, arrival = null } = {}) {
    const mine = ++pane.attempt;
    const alive = () => playing === pane && pane.attempt === mine;
    pane.timers.forEach(clearTimeout);
    pane.timers = [];
    if (pane.frame) { pane.frame.remove(); pane.frame = null; }
    for (const n of pane.slot.querySelectorAll(':scope > .record-hint')) n.remove();   // (PT5's note belongs to the tile left)
    endGame(pane);                      // (a way, Try again, Reload: the tile left takes its game states and prompt with it)
    pane.ways = null;
    pane.stateHello = false;            // (each frame says its own hello: a place reached by a way starts unknown)
    pane.arrival = arrival;
    pane.state = 'loading';
    if (first) pane.timers.push(setTimeout(() => { if (alive() && pane.state === 'loading') pane.onState('slow'); }, TIMES.retry));
    const { did, pds, d } = place;
    const loader = createPathLoader({
      files, pds, did, manifest: d.manifest,
      onFile(path, ok, err) {
        if (!alive() || (path !== '/' && path !== '/index.html')) return;
        if (!ok) {
          if (first || !pane.trail.travelled) { pane.failed = err?.message || "Couldn't load this tile."; postSlots.stop(pane.slot); return; }
          // A place reached by a way that won't load: back where you came from, at the portal left by.
          backInPost(pane, { note: `The way is blocked. ${err?.message || "Couldn't load where it leads."}` });
          return;
        }
        pane.state = 'ready';
        if (first) pane.onState('playing');
        // PT5: the post's own tile ran from the card's copy of its record: read it again, with the note inside the post
        if (first && !pane.checked && place.d.cid) {
          pane.checked = true;
          checkRecord({ did, rkey: place.uri.split('/').pop(), cid: place.d.cid }, alive,
            (kind) => recordNote(pane.slot, kind, () => reloadPost(pane)));
        }
        if (pane.screen) { const s = pane.screen; pane.timers.push(setTimeout(() => { if (alive() && pane.screen === s) revealScreen(pane, 0); }, pane.ways ? WAYS.helloMs : WAYS.plainMs)); }
        // PH4: the keys at once, as a tab gives them (RW10), twice as its page settles
        else if (!pane.quiet) for (const ms of KEYS_AFTER_MS) pane.timers.push(setTimeout(() => { if (alive() && !pane.screen) focusPost(pane); }, ms));
      },
    });
    const tile = new Tile(mothership, place.uri, d.manifest, loader);
    const frame = tile.renderContent(600);
    frame.className = 'tp-frame';
    frame.removeAttribute('style');
    frame.title = d.name;
    frame.setAttribute('allow', '');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    if (!TILE_POPUPS) frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-downloads');
    pane.frame = frame;
    declaredPlay.start(pane);           // (a game Raku makes promises about, SC15)
    pane.slot.prepend(frame);           // (under the screen between places, which stays on top while it shows)
    if (d.manifest.resources?.['/ways.json']) hostWays(pane, did, pds, d.manifest);
  }
  // PT5's Reload inside a post: the post's own tile, its record read again, restarted in the same slot (expanded or not);
  // the post's card takes the new version too ('update'), for its next Play.
  async function reloadPost(pane) {
    if (playing !== pane || pane.trail.travelled) return;
    const here = pane.trail.here;
    try {
      const rec = await resolver.tileRecord(here.did, here.uri.split('/').pop());
      const d = describeTile(rec);
      if (playing !== pane || pane.trail.travelled) return;
      if (!d.ok) { postNote(pane, d.reason); return; }
      here.d = d;
      here.name = d.name;
      pane.onState('update', d);
      pane.onState('starting');
      runInPost(pane, here, { first: true });
    } catch (err) {
      if (playing === pane) postNote(pane, err instanceof NetError ? err.message : "Couldn't load this tile.");
    }
  }
  function endPost(pane) {
    if (playing === pane) playing = null;
    endGame(pane);                      // (Stop mid-prompt: the prompt closes, nothing saved)
    pane.timers.forEach(clearTimeout);
    if (pane.observer) pane.observer.disconnect();
    if (pane.frame) { pane.frame.remove(); pane.frame = null; }
    removeScreen(pane);
    pane.onState(pane.failed ? 'error' : 'stopped', pane.failed || undefined);
  }
  // ---------- Seamless patches in articles (claude/webquilt-view-patch-plan.md, round 2, SV1 to SV7) ----------
  // A webquilt patch that only draws itself, in a see-through frame of its own in the article, outside the one-at-a-time
  // player (quilt-page.js decides when, and keeps at most WEBQUILT.seamMax running). Built as Play here builds a frame
  // (the same loader, sandbox and policy), held by `holder`. Its data-ready is answered as a played patch's is
  // (fromPatchView: init, then the pictures); its size messages go to onSize; onReady when it first asks; onFail(words)
  // if its page won't load. → { stop() }.
  const seams = new Set();
  function runSeam({ holder, uri, did, pds, d, patchView, onSize = () => {}, onReady = () => {}, onFail = () => {} }) {
    const pane = { seam: true, frame: null, attempt: 1, patchView, onSize, onReady };
    const stop = () => { seams.delete(pane); if (pane.frame) { pane.frame.remove(); pane.frame = null; } };
    const loader = createPathLoader({
      files, pds, did, manifest: d.manifest,
      onFile(path, ok, err) {
        if (!seams.has(pane) || (path !== '/' && path !== '/index.html') || ok) return;
        stop();
        onFail(err?.message || "Couldn't load this tile.");
      },
    });
    const tile = new Tile(mothership, uri, d.manifest, loader);
    const frame = tile.renderContent(600);
    frame.className = 'wq-seam-frame';
    frame.removeAttribute('style');
    frame.title = d.name;
    frame.setAttribute('allow', '');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    if (!TILE_POPUPS) frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-downloads');
    pane.frame = frame;
    seams.add(pane);
    holder.append(frame);
    return { stop };
  }

  // A look changed while patches in articles run (claude/webquilt-view-patch-plan.md, round 3 live test): each running
  // seamless patch, and a patch playing in its card, gets init again with Raku's colours as they are now (both the
  // badge flipper and the Article Poll redraw on a fresh init; the poll keeps its counts). Raku's look is the data-look,
  // data-light and data-dark attributes on <html> (look.js applyLook), set together, so one call per change.
  const lookFollow = () => {
    for (const s of seams) if (s.again) s.again();
    if (playing && playing.patchView && playing.again) playing.again();
  };
  if (typeof MutationObserver === 'function' && globalThis.document?.documentElement) {
    new MutationObserver(lookFollow).observe(document.documentElement, { attributes: true, attributeFilter: ['data-look', 'data-light', 'data-dark'] });
  }

  // PH4: the keys go to the tile unless someone is typing in one of Raku's boxes or using a menu meanwhile (as focusIfFront).
  function focusPost(pane) {
    if (!pane.frame || !pane.slot.isConnected) return;
    const a = document.activeElement;
    if (a && a !== document.body && a !== pane.frame
      && (a.matches?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]') || a.closest?.('[role="dialog"], [role="menu"]'))) return;
    focusTile(pane);
  }
  // The ring (PH4): on while the tile's frame holds the keys. Focus moving into a frame blurs Raku's window.
  const keysToPost = () => {
    if (!playing) return;
    const has = document.activeElement === playing.frame;
    if (has) playing.quiet = false;          // (an auto-started tile, clicked or tapped: it has the keys now, AU3)
    playing.onState('keys', has);
  };
  addEventListener('blur', () => setTimeout(keysToPost, 0));
  addEventListener('focus', () => setTimeout(keysToPost, 0));
  document.addEventListener('focusin', keysToPost);
  document.addEventListener('pointerdown', (e) => { if (playing && !playing.frame?.contains(e.target)) setTimeout(keysToPost, 0); }, true);

  // A tile with ways in a post: its exits' status on hello, and the arrival when it was reached by a way or by Back;
  // stepping through a portal travels inside the post (leavePost).
  async function fromWayPost(pane, d) {
    const m = readWayMessage(d);
    const host = pane.ways;
    if (!m || !host) return;
    const mine = pane.attempt;
    if (!(await host.ready) || playing !== pane || mine !== pane.attempt || pane.ways !== host) return;
    if (m.kind === 'hello') {
      postTo(pane, statusMessage(host.statuses));
      if (pane.arrival && !host.arrived) {
        host.arrived = true;
        const e = entranceFor(host.ways, pane.arrival.entrance);
        if (e) postTo(pane, arriveMessage(e));
      }
      if (!host.helloed) { host.helloed = true; if (pane.screen) revealScreen(pane); }
      return;
    }
    if (m.kind === 'leave') leavePost(pane, m.exit);
  }
  const placeInfo = (pane) => {
    const t = pane.trail;
    return { name: t.here.name, by: t.here.by || null, travelled: t.travelled, backTo: t.before ? t.before.name : null, tab: tabFor(t, wayUri) };
  };
  const postNote = (pane, text) => pane.onState('note', text);
  // Stepping through a portal (D): the signpost read as a tab reads it: nowhere to go → back at that portal, "The way is
  // blocked."; one place → there, in this post; several → "Pick a door", with "Stay here". A small tile expands first
  // (EX6): the trip happens only in the expanded view.
  async function leavePost(pane, exitId) {
    const host = pane.ways;
    const exit = host && host.ways ? host.ways.exits.find((x) => x.id === exitId) : null;
    if (!exit || host.busy) return;
    host.busy = true;
    const mine = pane.attempt;
    const live = () => playing === pane && pane.attempt === mine;
    // Expanded: the screen at once, as a tab shows it. Small: the signpost first (a way that leads nowhere keeps the
    // tile where it is), then expand, then the screen.
    if (pane.expanded()) showScreen(pane);
    const at = parseAtUri(exit.signpost);
    const view = await ways.lookUp(at.did, at.rkey).catch(() => ({ state: 'error', doors: [] }));
    if (!live()) return;
    const stay = (note) => {
      removeScreen(pane);
      host.busy = false;
      const e = entranceFor(host.ways, exit.id);
      if (e) postTo(pane, arriveMessage(e));
      if (note) postNote(pane, note);
      focusPost(pane);
    };
    const plan = wayPlan(view);
    if (plan.kind === 'blocked') { stay('The way is blocked.'); return; }
    if (!pane.expanded() && pane.expand) { await pane.expand(); if (!live()) return; }
    showScreen(pane);
    // (the screen stays up from here to the next place, so its minimum time counts from stepping through, RW9)
    const go = (door) => travelTo(pane, door, { exit: exit.id, way: { did: at.did, rkey: at.rkey }, stay });
    if (plan.kind === 'go') { go(plan.door); return; }
    pickDoors(pane, view, { onGo: go, onStay: () => stay(null) });
  }
  // Through a door (D): the screen names the place; its tile is checked as a tab checks a way's door (hidden, the
  // place's pinned version, the size rule), then started in the same slot, arriving at the door's entrance. Anything
  // in the way: back at the portal, "The way is blocked." (the tile left keeps running underneath until then).
  async function travelTo(pane, door, { exit, way, stay }) {
    const mine = pane.attempt;
    const live = () => playing === pane && pane.attempt === mine;
    const sc = showScreen(pane, { name: door.name, by: door.by });
    const blocked = (why) => { if (live()) stay(`The way is blocked. ${why || ''}`.trim()); };
    // Round 9: worlds travel in tabs (owner, Dec 8), so a way into a block world stops here, saying so.
    if (door.world) { if (live()) stay('This way leads to a block world: open this tile in its own tab to go there.'); return; }
    let record, account;
    try {
      if (await moderation.isAccountHidden(door.did) || await moderation.isHidden(door.did, door.rkey)) { blocked("Where it leads isn't shown in Raku."); return; }
      [record, account] = await Promise.all([resolver.tileRecord(door.did, door.rkey), resolver.account(door.did)]);
    } catch (err) { blocked(err instanceof NetError ? err.message : "Couldn't find where it leads."); return; }
    if (!live()) return;
    const d = describeTile(record);
    if (!d.ok) { blocked(d.reason); return; }
    if (door.pinned && record.cid !== door.pinned) { blocked('The tile there has changed since its place was pointed at it.'); return; }
    const key = atUri(door.did, door.rkey);
    const arrive = () => {
      if (!live()) return;
      screenPicture(pane, door.did, account.pds, d.manifest);
      const place = pane.trail.go({ uri: door.tile, did: door.did, pds: account.pds, d, name: door.name, by: door.by || null },
        { exit, way: { ...way, door: keepDoor(door) } });
      if (pane.ways) pane.ways.busy = false;
      runInPost(pane, place, { arrival: { entrance: door.entrance } });
      pane.onState('place', placeInfo(pane));
    };
    const v = player.verdict(d.declaredBytes, key);
    if (v === 'refuse') { blocked(`This tile is too large to open here (${formatBytes(d.declaredBytes)}).`); return; }
    if (v === 'ask') {
      sc.say(`This tile is large (${formatBytes(d.declaredBytes)}). Go anyway?`, [
        button('Go anyway', () => { player.allow(key); arrive(); }, 'primary'),
        button('Stay here', () => stay(null))]);
      return;
    }
    arrive();
  }
  // "Back to …" (EX7): the place before, started again in the slot, arriving at the portal it was left by.
  function backInPost(pane, { note = null } = {}) {
    if (playing !== pane || !pane.trail.travelled) return;
    const before = pane.trail.before;
    pane.tripStarted = null;
    showScreen(pane, { name: before.name, by: before.by });
    screenPicture(pane, before.did, before.pds, before.d.manifest);
    const { place, entrance } = pane.trail.back();
    runInPost(pane, place, { arrival: entrance ? { entrance, back: true } : null });
    pane.onState('place', placeInfo(pane));
    if (note) postNote(pane, note);
  }

  // Expanding adds one step to the browser's history (EX5), so Back (the phone's gesture, the browser's button) closes
  // the expanded view rather than leaving Raku. Closing it another way (×, Escape) takes the step back off. Raku's own
  // address (the tabs, #t=…) is kept as it is now, whichever entry the browser lands on.
  let step = null;             // { onBack, leaving, done }
  function pushStep(onBack) {
    if (step) return;
    try { hist.pushState({ raku: 'expanded' }, ''); step = { onBack, leaving: false, done: null }; } catch { step = null; }
  }
  function dropStep() {
    return new Promise((resolve) => {
      if (!step) { resolve(); return; }
      step.leaving = true;
      step.done = resolve;
      const s = step;
      setTimeout(() => { if (step === s) { step = null; resolve(); } }, 700);
      try { hist.back(); } catch { step = null; resolve(); }
    });
  }
  globalThis.addEventListener?.('popstate', () => {
    if (!step) return;
    const s = step;
    step = null;
    const hash = tabs.toHash();
    if (loc.hash !== hash) { try { hist.replaceState(null, '', hash); } catch { /* fine */ } }
    if (s.leaving) { s.done(); return; }
    s.onBack();
  });

  // What Discover's tile posts use (discover.js tilePostCard).
  const playOk = new Set();      // tiles the visitor said "Play anyway" to, this visit (as largeOk for tabs)
  const playingIn = (slot) => (playing && playing.slot === slot ? playing : null);
  const player = {
    verdict: (bytes, key) => playVerdict(bytes, key, new Set([...largeOk, ...playOk])),
    allow: (key) => { playOk.add(key); largeOk.add(key); },
    play: playInPost,
    seam: runSeam,
    playRecord: playRecordInPost,
    playWorld: playWorldInPost,
    stop: (slot) => (slot ? postSlots.stop(slot) : postSlots.stop()),
    get current() { return postSlots.current; },
    // round C
    big(slot, on) {            // expanded or not: while expanded it never stops for being out of view
      const pane = playingIn(slot);
      if (!pane) return;
      pane.big = !!on;
      postSlots.seen(slot, pane.big || pane.inView);
    },
    focus(slot) { const pane = playingIn(slot); if (pane) focusPost(pane); },
    back(slot) { const pane = playingIn(slot); if (pane) backInPost(pane); },
    place(slot) { const pane = playingIn(slot); return pane ? placeInfo(pane) : null; },
    pushStep, dropStep,
    // Saving a tile's state (save-state.js): whether the post's own tile said it can (not a place reached by a way:
    // its new tab opens the way taken); asking it (about a second); and what the new tab's tile is to be handed.
    canSave(slot) { const pane = playingIn(slot); return !!(pane && pane.frame && pane.stateHello && !pane.trail.travelled); },
    saveState(slot) {
      const pane = playingIn(slot);
      if (!pane || !pane.frame) return Promise.resolve({ ok: false, why: 'gone' });
      const frame = pane.frame;
      return stateHost.ask((m) => frame.contentWindow.postMessage(m, '*'), pane);
    },
    carry(tabId, entry) { stateHost.carry(tabId, entry); },
  };

  // A tile's way messages: hello (answered with its exits' status, and the arrival when it was reached by a way or
  // by Back), leave (take the traveller on).
  async function fromWayTile(pane, tabId, d) {
    const m = readWayMessage(d);
    const host = pane.ways;
    if (!m || !host) return;
    const mine = pane.attempt;
    if (!(await host.ready) || mine !== pane.attempt || pane.ways !== host) return;
    if (m.kind === 'hello') {
      postTo(pane, statusMessage(host.statuses));
      if (pane.arrival && !host.arrived) {
        host.arrived = true;
        const e = entranceFor(host.ways, pane.arrival.entrance);
        if (e) postTo(pane, arriveMessage(e));
      }
      if (!host.helloed) { host.helloed = true; if (pane.screen) revealScreen(pane); if (tabs.active.id === tabId) focusTile(pane); }
      return;
    }
    if (m.kind === 'leave') leaveBy(pane, tabId, m.exit);
  }

  // Someone stepped through an exit: read its signpost; nowhere to go → back at that portal, "The way is blocked.";
  // one place → on, in this tab; several → "Pick a door" over the place, with "Stay here".
  async function leaveBy(pane, tabId, exitId) {
    const host = pane.ways;
    const exit = host && host.ways ? host.ways.exits.find((x) => x.id === exitId) : null;
    const tab = tabs.list.find((t) => t.id === tabId);
    if (!exit || !tab || host.busy) return;
    host.busy = true;
    const mine = pane.attempt;
    const sc = showScreen(pane);
    const at = parseAtUri(exit.signpost);
    const view = await ways.lookUp(at.did, at.rkey).catch(() => ({ state: 'error', doors: [] }));
    if (mine !== pane.attempt) return;
    const usable = view.state === 'open' ? view.doors.filter((d) => !d.broken) : [];
    const stay = (blocked) => {
      removeScreen(pane);
      host.busy = false;
      const e = entranceFor(host.ways, exit.id);
      if (e) postTo(pane, arriveMessage(e));
      if (blocked) say('The way is blocked.');
      focusTile(pane);
    };
    if (!usable.length) { stay(true); return; }
    const from = { exit: exit.id };
    // (the next place's screen counts its minimum time from this moment, RW9)
    const go = (door) => { host.busy = false; pane.tripStarted = sc.since; tabs.go(tab.id, wayUri(at.did, at.rkey), { door: keepDoor(door), from }); };
    if (view.doors.length === 1) { go(usable[0]); return; }
    pickDoors(pane, view, { onGo: go, onStay: () => stay(false) });
  }

  // The screen between places (RW4): the destination's banner, dimmed, behind its name and "by @handle"; a calm colour
  // until (or without) a banner. Loading lines go on it (status); it fades once the place has said hello.
  function showScreen(p, { name = '', by = '' } = {}) {
    let sc = p.screen;
    if (!sc) {
      const pic = h('img', { class: 'way-pic', alt: '', hidden: true });
      const nameEl = h('p', { class: 'way-name' });
      const byEl = h('p', { class: 'way-by' });
      const msgEl = h('p', { class: 'way-msg', role: 'status' });
      const acts = h('div', { class: 'way-actions' });
      const doorsEl = h('div', { class: 'way-doors', hidden: true });
      const el = h('div', { class: 'way-screen' }, pic, h('div', { class: 'way-inner' }, nameEl, byEl, msgEl, doorsEl, acts));
      // since: when the trip began (stepping through, carried over from the place left; else now), for RW9's minimum
      sc = { el, pic, nameEl, byEl, msgEl, acts, doorsEl, url: null, since: p.tripStarted || Date.now(),
        say(text, actions = []) { msgEl.textContent = text || ''; acts.replaceChildren(...actions); } };
      p.tripStarted = null;
      p.screen = sc;
      p.el.append(el);
    }
    sc.el.classList.remove('going');
    sc.nameEl.textContent = name;
    sc.byEl.textContent = by ? `by @${by}` : '';
    sc.msgEl.textContent = '';
    sc.acts.replaceChildren();
    sc.doorsEl.hidden = true;
    sc.doorsEl.replaceChildren();
    return sc;
  }
  function removeScreen(p) {
    const sc = p.screen;
    if (!sc) return;
    if (sc.url) URL.revokeObjectURL(sc.url);
    sc.el.remove();
    p.screen = null;
  }
  // The screen goes `after` ms from now, but never before WAYS.minScreenMs since the trip began (RW9); once it has gone,
  // the place gets the keys again (as the travel page: the first time, at its hello, the screen still covered it).
  function revealScreen(p, after = WAYS.revealMs) {
    const sc = p.screen;
    if (!sc) return;
    const wait = Math.max(after, WAYS.minScreenMs - (Date.now() - sc.since));
    sc.goesAt = Date.now() + wait;
    posterOut(sc);
    setTimeout(() => {
      if (p.screen !== sc) return;
      sc.el.classList.add('going');
      setTimeout(() => {
        if (p.screen !== sc) return;
        removeScreen(p);
        if (p.post) { if (playing === p) focusPost(p); }
        else if (tabs.active && panes.get(tabs.active.id) === p) focusTile(p);
      }, WAYS.fadeMs);
    }, wait);
  }
  // (Only the screen itself decides whether the picture still belongs: starting the tile begins a new attempt on the
  // pane, but the screen stays up through it.)
  async function screenPicture(p, did, pds, manifest) {
    const sc = p.screen;
    const cid = bannerCid(manifest);
    if (!sc || !cid) return;
    try {
      const buf = await files.get(pds, did, cid, { left: WAYS.bannerBytes });
      const type = buf && sniffPicture(new Uint8Array(buf));
      if (!type || p.screen !== sc) return;
      sc.url = URL.createObjectURL(new Blob([buf], { type }));
      sc.pic.src = sc.url;
      showPicture(sc);
    } catch { /* the calm colour stays */ }
  }
  // ---------- portals between block worlds (Thunderbird Blocks round 9, claude/classicube-round9-notes.md) ----------
  // The tile finds a world's gateways and says when the player walks into one (gateway-entered); Raku names the gateway
  // (portals.js: the world record's names, or for a world saved before round 9 the shared order), reads its signpost from
  // the world author's own account (<world's key>.<gateway's name>: nobody else can redirect your gateways, G4), and
  // takes the traveller on as a tile's exit does: nowhere yet or blocked → a note in the game and you stay; one door →
  // the screen, then there; several → "Pick a door" with "Stay here" (back one step out of the gateway). A trip to a
  // world in the same tile swaps the world in place (world-load: G6, the music carries on); otherwise the destination
  // starts afresh. You arrive one step out from the gateway named (G3; the tile places you), or at the start point with
  // "The gateway was closed; you arrive at the start." In a post, a note: worlds travel in tabs (owner, Dec 8).
  const paneTab = (pane) => { for (const [id, x] of panes) if (x === pane) return tabs.list.find((t) => t.id === id) || null; return null; };
  async function gatewayEntered(pane, msg) {
    const e = readGatewayEntered(msg);
    if (!e || !pane.frame) return;
    if (pane.post) { sendGame(pane, noteMessage(NOTES.inPost)); return; }
    const tab = paneTab(pane);
    const w = pane.worldOpen;
    if (!tab) return;
    if (!w || !w.uri) { sendGame(pane, noteMessage(NOTES.save)); return; }      // a world that isn't a record yet (G8)
    // (busy with a trip already, or the screen between places still up as the last trip's arrival fades: the player can't
    // see the world yet, so a step into a gateway now doesn't count; stepping out and in again does)
    if (pane.gateBusy || pane.screen) return;
    const named = nameGateways(pane.gateList && pane.gateList.length ? pane.gateList : [{ box: e.box, axis: e.axis }], w.gates).gateways;
    const g = gatewayAt(named, e.box, e.axis);
    if (!g) { sendGame(pane, noteMessage(NOTES.nowhere)); return; }
    pane.gateBusy = true;
    const mine = pane.attempt;
    const key = gateSignpostKey(w.rkey, g.id);
    // (a private world's signpost from its own space, D2-2: the builder's sign-in, or the friend's space credential)
    const view = await gateView(pane, w, key).catch(() => ({ state: 'error', doors: [] }));
    if (mine !== pane.attempt || pane.worldOpen !== w) { pane.gateBusy = false; return; }
    if (view.state === 'dormant') { pane.gateBusy = false; sendGame(pane, noteMessage(NOTES.nowhere)); return; }
    const usable = view.state === 'open' ? view.doors.filter((d) => !d.broken) : [];
    if (!usable.length) { pane.gateBusy = false; sendGame(pane, noteMessage(NOTES.blocked)); return; }
    const stay = () => { removeScreen(pane); pane.gateBusy = false; sendGame(pane, stepOutMessage(g)); focusTile(pane); };
    // G7: changes since the world opened or was saved: your own world asks Save and go / Go without saving / Stay;
    // someone else's, Go (the changes not kept) / Stay. No changes: straight through.
    if (e.changed) {
      const choice = await askBeforeLeaving(pane, w);
      if (mine !== pane.attempt || pane.worldOpen !== w) { pane.gateBusy = false; return; }
      if (choice === 'stay') { stay(); return; }
      if (choice === 'save') {
        const saved = await saveAndGo(pane, w);
        if (mine !== pane.attempt || pane.worldOpen !== w) { pane.gateBusy = false; return; }
        if (!saved) { pane.gateBusy = false; sendGame(pane, stepOutMessage(g)); return; }   // (said in the game or on the sheet; you stay)
      }
    }
    const sc = showScreen(pane);
    const from = { exit: g.id, world: w.uri };
    // (the next place's screen counts its minimum time from this moment, RW9)
    const go = (door) => {
      pane.gateBusy = false; pane.tripStarted = sc.since;
      // (stage 6: the destination's specks and poster from the signpost read, before anything else is fetched)
      worldDoorLook(pane, door);
      if (!w.private) { tabs.go(tab.id, wayUri(w.did, key), { door: keepDoor(door), from }); return; }
      // D2-6: no public way address for a private signpost: the tab shows where it leads, the arrival kept beside it
      const t = tripTo(door.world ? keepDoor(door) : door, from);
      if (!t) { removeScreen(pane); sendGame(pane, noteMessage(NOTES.blocked)); sendGame(pane, stepOutMessage(g)); return; }
      tabs.go(tab.id, t.uri, t.state);
    };
    if (view.doors.length === 1) { go(usable[0]); return; }
    pickDoors(pane, view, { onGo: go, onStay: stay });
  }
  // A gateway's signpost and where it leads (the world's author's account, or a private world's own space).
  async function readGate(w, key) {
    const view = await (w.private ? privateLookUp(w, key) : ways.lookUp(w.did, key));
    return view;
  }
  // Gateways read ahead (stage 6, the owner's local walk: at an ordinary pace the player was a block past the pane before
  // the screen came up, while Raku read the signpost): once a world's gateways are known, each one's signpost and where it
  // leads are read quietly, a few at a time (WORLD_SCREEN), so stepping in finds them waiting. A read ahead is used while
  // fresh (aheadMs), then read again in the background for the next step in; otherwise read as before.
  function readAhead(pane) {
    const w = pane.worldOpen;
    const ahead = new Map();
    pane.gatesAhead = ahead;
    if (!w || !w.uri || pane.post || !pane.gateList || !pane.gateList.length) return;
    const keys = nameGateways(pane.gateList, w.gates).gateways.slice(0, WORLD_SCREEN.aheadMax).map((g) => gateSignpostKey(w.rkey, g.id));
    let next = 0;
    const run = async () => {
      while (next < keys.length && pane.gatesAhead === ahead && pane.worldOpen === w) {
        const key = keys[next++];
        const view = readGate(w, key).catch(() => null);
        ahead.set(key, { at: Date.now(), view });
        await view;
      }
    };
    for (let i = 0; i < WORLD_SCREEN.aheadAtOnce; i++) run();
  }
  async function gateView(pane, w, key) {
    const ahead = pane.gatesAhead;
    const kept = ahead && ahead.get(key);
    if (kept && Date.now() - kept.at < WORLD_SCREEN.aheadMs) {
      const view = await kept.view;
      if (view) {
        if (pane.gatesAhead === ahead && pane.worldOpen === w) ahead.set(key, { at: Date.now(), view: readGate(w, key).catch(() => null) });
        return view;
      }
    }
    return readGate(w, key);
  }
  // A private world's gateway signpost, read from the world's own space (part D2): as its builder, with their own
  // sign-in; as a friend (w.sharedWith), with the space credential the world was opened with. → as ways.lookUp.
  async function privateLookUp(w, key) {
    const sp = await signpostCalls({ auth, w, friendCalls });
    const s = await sp.read(key);
    if (s.state === 'error') return { state: 'error', doors: [] };
    return ways.lookUpRead(s, { owner: w.did });
  }
  // G7's question, on the screen between places: → 'save' | 'go' | 'stay'.
  function askBeforeLeaving(pane, w) {
    const yours = auth.list().some((a) => a.did === w.did);
    const sc = showScreen(pane, { name: w.title });
    return new Promise((resolve) => {
      if (yours) {
        sc.say('You changed this world since it was saved. Save it before you go?', [
          button('Save and go', () => resolve('save'), 'primary'), button('Go without saving', () => resolve('go')), button('Stay', () => resolve('stay'))]);
      } else {
        sc.say('Your changes to this world won’t be kept if you go. (Stay, and Save level in the game can save a copy where its licence allows.)', [
          button('Go', () => resolve('go'), 'primary'), button('Stay', () => resolve('stay'))]);
      }
    });
  }
  // "Save and go" (G7): the game saves the world it has open (save-world), and Raku writes it straight back to its record
  // (the same key, its title and licence; the gateways' names kept, G2), with no sheet. → true when saved. When it can't be
  // done that way (no permission to upload yet), the ordinary sheet opens instead and the traveller stays.
  async function saveAndGo(pane, w) {
    const sc = pane.screen;
    if (sc) sc.say('Saving…', []);
    const msg = await new Promise((resolve) => {
      const t = setTimeout(() => { if (pane.saveAndGo) { pane.saveAndGo = null; resolve(null); } }, WORLD_TRIP.saveMs);
      pane.saveAndGo = (m) => { clearTimeout(t); pane.saveAndGo = null; resolve(m); };
      sendGame(pane, { action: BLOCKS_DOWN_ACTION, payload: { kind: 'save-world' } });
    });
    const found = msg ? readWorldSaved(msg) : { error: 'none' };
    const account = auth.list().find((a) => a.did === w.did) || null;
    if (!found.world) { removeScreen(pane); sendGame(pane, noteMessage("The game couldn't save this world.")); return false; }
    try {
      const r = await worldSaverFor(pane).saver.saveQuietly(found, account, { allowPrivate: true });   // (a private world too: part D2)
      if (r) return true;
    } catch (err) {
      removeScreen(pane);
      sendGame(pane, noteMessage(`Couldn't save: ${(err && err.message) || 'try again'}`));
      return false;
    }
    // (not your own world any more, or Raku needs another permission first: the sheet says what)
    removeScreen(pane);
    const ws = worldSaverFor(pane);
    ws.saver.request(found);
    return false;
  }
  // A door that is a block world (from a gateway, or from a tile's exit: G1's tile → world), opened afresh: its record
  // and file read, the arrival worked out, then the tile it names started with the world in its welcome. The tab keeps the
  // way's address (RW2); the screen shows the world's poster and goes once the world has opened.
  async function enterWorldDoor(p, tab, door, arrival) {
    const mine = p.attempt;
    const alive = () => mine === p.attempt;
    if (p.screen) p.screen.forWorld = true;
    try {
      const loaded = await loadWorld(door.did, door.rkey, { onRecord: (w) => { if (alive()) recordLook(p, door.did, w); } });
      if (!alive()) return;
      worldPoster(p, door.did, loaded.pds, loaded.info.poster);
      const a = await arrivalIn(loaded.info, (arrival && arrival.entrance) || door.entrance);
      if (!alive()) return;
      openTile(p, tab, loaded.tileUri, { world: { ...loaded.info, ...a }, viaWay: true });
    } catch (err) {
      if (alive()) wayBlocked(p, tab, err instanceof NetError ? err.message : "Couldn't open this world.");
    }
  }
  // Whether a new address in this tab can swap the world in place (G6): the tile running is a block tile with a world
  // open, and the destination is a world in that same tile (a world door kept in the tab's history, or a world's own
  // address reached by Back or Forward, e.g. back to where a trip began). Not on Reload, nor for a way read afresh.
  function swapPlan(p, tab, uri) {
    if (p.noSwap) { p.noSwap = false; return null; }
    if (!p.frame || !p.blocksRunning || p.post || p.freshRecord) return null;
    const run = runningTile(p);
    const target = parseTarget(uri);
    if (!run || !target.ok) return null;
    const st = stateAt(tab) || {};
    if (target.kind === 'way' && st.door && st.door.world && !p.freshWay) {
      return staysInTile(p, run, st.door.tile) ? { door: st.door } : null;
    }
    // (D2-6: a public world reached through a private world's gateway, its door kept beside its own address)
    if (target.kind === 'record' && target.collection === WORLDS.collection && tab.moved === 'go' && st.from && st.door && st.door.world === uri) {
      return staysInTile(p, run, st.door.tile) ? { door: st.door } : null;
    }
    // (a world's own address: only going Back or Forward along a trail; typed or opened afresh, it starts afresh)
    if (target.kind === 'record' && target.collection === WORLDS.collection && (tab.moved === 'back' || tab.moved === 'forward')) return { target };
    return null;
  }
  // Does a world naming this tile open in the tile running here? The same tile; or a Thunderbird Blocks or Mandala Blocks
  // world reached from Dango Blocks, which carries their packs, so the pet comes along (DG20; the owner, Dec 26).
  function staysInTile(p, run, tileUri) {
    const t = parseAtUri(tileUri);
    return !!run && !!t && ((t.did === run.did && t.rkey === run.rkey) || (!!p.petTile && petTileCarries(`at://${t.did}/ing.dasl.masl/${t.rkey}`)));
  }
  async function swapWorld(p, tab, uri, plan, arrival) {
    const token = Symbol('swap');
    p.swapToken = token;
    const live = () => p.swapToken === token && p.uri === uri;
    const door = plan.door || null;
    hideStatus(p);
    p.title = door ? door.name : 'World';
    p.shownAddress = door ? uri : plan.target.uri;
    drawChrome();
    const sc = showScreen(p, door ? { name: door.name, by: door.by } : {});
    sc.forWorld = true;
    if (door) worldDoorLook(p, door);
    try {
      let did = door && door.did, rkey = door && door.rkey;
      if (!door) {
        did = await resolver.didFor(plan.target.actor);
        if (await moderation.isAccountHidden(did)) throw new Error('hidden');
        rkey = plan.target.rkey;
      }
      // (Back and Forward: the specks and poster once the record is read, before the world's file, stage 6 TR3)
      const loaded = await loadWorld(did, rkey, { onRecord: (w) => { if (live()) recordLook(p, did, w); } });
      if (!live()) return;
      if (!staysInTile(p, runningTile(p), loaded.tileUri)) throw new Error('another tile');
      if (!door) { sc.nameEl.textContent = loaded.title; sc.byEl.textContent = loaded.info.handle && loaded.info.handle !== did ? `by @${loaded.info.handle}` : ''; }
      worldPoster(p, did, loaded.pds, loaded.info.poster);
      const [a] = await Promise.all([arrivalIn(loaded.info, (arrival && arrival.entrance) || (door && door.entrance) || null), p.petTile ? hangRoom(loaded.info) : null]);
      if (!live()) return;
      const info = { ...loaded.info, ...a };
      p.worldOpen = info;
      p.gateList = [];
      p.gateBusy = false;
      p.title = info.title;
      if (!door) p.shownAddress = info.uri;
      if (a.closed) p.pendingNote = NOTES.closed;
      worldSaverFor(p).saver.opened(info);
      if (door) {
        // the way's account by its handle once checked, as openWay shows it (RW2)
        const wt = parseTarget(uri), shown = p.shownAddress;
        if (wt.ok && wt.kind === 'way') resolver.didFor(wt.actor).then((d) => resolver.checkedHandle(d)).then((hd) => {
          if (hd && live() && p.shownAddress === shown) { p.shownAddress = wayUri(hd, wt.rkey); drawChrome(); }
        }).catch(() => {});
      }
      drawChrome();
      sendGame(p, worldLoadMessage({ name: info.name, bytes: info.bytes, pack: info.pack, uri: info.uri, arrive: info.arrive, home: opensAsHome(p, info), picture: roomFor(p, info) }));
      setTimeout(() => { if (p.screen === sc) revealScreen(p, 0); }, WORLD_TRIP.loadMs);
    } catch {
      if (!live()) return;
      // anything else (hidden, unreadable, another tile): start afresh the ordinary way, which says plainly what's wrong
      p.tripStarted = sc.since;
      removeScreen(p);
      p.noSwap = true;
      p.uri = undefined;
      show(tab);
    }
  }
  // A world's poster on the screen between places (as a tile's banner, RW4). Asked for as soon as the door is known
  // (stage 6, TR3; pds looked up when not given); once per screen (the file store shares a fetch already under way).
  async function worldPoster(p, did, pds, cid) {
    const sc = p.screen;
    if (!sc || !cid || !did || sc.posterCid === cid) return;
    sc.posterCid = cid;
    try {
      if (!pds) pds = (await resolver.account(did)).pds;
      const buf = pds ? await files.get(pds, did, cid, { left: WAYS.bannerBytes }) : null;
      const type = buf && sniffPicture(new Uint8Array(buf));
      if (p.screen !== sc || sc.posterCid !== cid) return;
      if (!type) { sc.posterCid = null; return; }
      if (sc.url) URL.revokeObjectURL(sc.url);
      sc.url = URL.createObjectURL(new Blob([buf], { type }));
      sc.pic.src = sc.url;
      showPicture(sc);
    } catch { if (p.screen === sc && sc.posterCid === cid) sc.posterCid = null; /* the calm colour stays */ }
  }
  // The picture shown on the screen: a tile's banner at once, as before; on a trip into a block world it fades in at 20%
  // and fades away just before the screen goes, so the world comes up out of the specks, not out of a picture taken
  // somewhere else in it (TR3, changed in the owner's local walk: TR10).
  function showPicture(sc) {
    const world = sc.el.classList.contains('way-world');
    if (world) sc.pic.classList.add('way-pic-wait');
    sc.pic.hidden = false;
    if (world) requestAnimationFrame(() => requestAnimationFrame(() => { sc.pic.classList.remove('way-pic-wait'); posterOut(sc); }));
  }
  function posterOut(sc) {
    if (!sc.goesAt || sc.posterOut || sc.pic.hidden || sc.pic.classList.contains('way-pic-wait') || !sc.el.classList.contains('way-world')) return;
    sc.posterOut = setTimeout(() => sc.pic.classList.add('way-pic-out'), Math.max(0, sc.goesAt - Date.now() - WORLD_SCREEN.posterOutMs));
  }
  // A trip into a block world (claude/blocks-pack-animations-plan.md, stage 6): the portal pane's specks on the screen, in
  // the destination pack's colours (a pack Raku doesn't know, or none: Storybook's), the pass starting at once (TR1, TR2,
  // TR4); built once a screen, the pack kept up to date.
  function worldLook(p, pack) {
    const sc = p.screen;
    if (!sc) return;
    const name = screenPack(pack);
    if (sc.pack !== name) {
      if (sc.pack) sc.el.classList.remove(`way-pack-${sc.pack}`);
      sc.el.classList.add(`way-pack-${name}`);
      sc.pack = name;
    }
    if (sc.specks) return;
    sc.el.classList.add('way-world');
    sc.specks = buildSpecks(h, sc.el, name);
  }
  // A door that is a block world (a signpost's, or kept in the tab's history): its look and its poster.
  function worldDoorLook(p, door) {
    if (!door || !door.world) return;
    worldLook(p, door.pack);
    worldPoster(p, door.did, null, door.poster);
  }
  // A world's record just read (loadWorld's onRecord): its look and its poster, before its file comes.
  function recordLook(p, did, w) {
    worldLook(p, w.pack);
    worldPoster(p, did, w.pds, w.poster);
  }

  // "Pick a door": the places a way leads to, on the screen; "Stay here" on the way out of a place, Back on a way
  // opened by its address.
  function pickDoors(p, view, { onGo, onStay = null, onBack = null }) {
    const sc = showScreen(p, { name: 'Pick a door' });
    if (view.note) sc.msgEl.textContent = view.note;
    sc.doorsEl.hidden = false;
    sc.doorsEl.replaceChildren(h('ul', { class: 'way-door-list' }, ...view.doors.map((d) => h('li', {},
      d.broken
        ? h('div', { class: 'way-door broken' }, d.label ? h('span', { class: 'way-door-label' }, d.label) : null, h('span', { class: 'way-door-by' }, d.broken))
        : h('button', { type: 'button', class: 'way-door', onclick: () => onGo(d) },
          d.label ? h('span', { class: 'way-door-label' }, d.label) : null,
          h('span', { class: 'way-door-name' }, d.name),
          d.by ? h('span', { class: 'way-door-by' }, `by @${d.by}`) : null)))));
    sc.acts.replaceChildren(...[onStay ? button('Stay here', onStay) : null, onBack ? button('Back', onBack) : null].filter(Boolean));
  }

  // A record shown by its renderer (renderer tiles, RT1 to RT8): find the record (its account, moderation, the record
  // from the author's own server), then start the pinned renderer tile; the record is handed over when the tile says
  // it's ready (fromRenderer below). The address box shows the record's address; the star stays hidden (the shelf keeps
  // tiles and accounts); "Open in ▾" shows the record in an explorer.
  async function openRecord(p, tab, target) {
    const mine = p.attempt;
    const alive = () => mine === p.attempt;
    const renderer = rendererFor(target.collection);
    p.state = 'finding';
    p.title = target.rkey;
    p.shownAddress = target.uri;
    drawChrome();
    status(p, 'loading', 'Finding this record…');
    let did, rec;
    try {
      did = await resolver.didFor(target.actor);
      if (!alive()) return;
      if (await moderation.isAccountHidden(did)) {
        if (!alive()) return;
        p.state = 'hidden';
        p.title = 'Not shown';
        drawChrome();
        status(p, 'hidden', "This account's records aren't shown in Raku.",
          h('a', { href: TAKEDOWNS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'Reporting and takedowns ↗'));
        return;
      }
      rec = await resolver.record(did, target.collection, target.rkey);
      if (!alive()) return;
    } catch (err) {
      if (!alive()) return;
      p.state = 'error';
      const msg = err instanceof NetError ? err.message : "Couldn't find this record.";
      const retry = !(err instanceof NetError) || ['network', 'timeout', 'upstream'].includes(err.code);
      status(p, 'error', msg, retry ? button('Try again', () => reload(tab.id)) : null);
      return;
    }
    const didForm = `at://${did}/${target.collection}/${target.rkey}`;
    p.title = recordTitle(rec.value, target.rkey);
    p.shownAddress = didForm;
    p.record = { uri: didForm };                    // for "Open in ▾": the explorers are given the DID (OL3)
    // the check mark (P2, U1): a song or a video, played by the renderer Raku pinned; shown once it's running
    const plays = playedBy(target.collection);
    p.playedBy = plays ? { kind: 'played', what: plays, name: renderer.name } : null;
    // a song or a video (PB1): what the Post button needs
    if (POSTABLE_KINDS.includes(target.collection)) {
      const s = songOf(rec.value, target.collection);
      p.record.song = { did, collection: target.collection, rkey: target.rkey, playable: s.playable, video: s.video };
    }
    drawChrome();
    const handle = resolver.checkedHandle(did).catch(() => null);
    handle.then((hd) => {
      if (hd && alive() && p.shownAddress === didForm) { p.shownAddress = `at://${hd}/${target.collection}/${target.rkey}`; drawChrome(); }
    });
    // The record goes out with the handle once it checks out, or without one after a moment (the tile shows the DID).
    const handleSoon = Promise.race([handle, new Promise((r) => setTimeout(() => r(null), RENDER.handleMs))]);
    const record = { did, collection: target.collection, rkey: target.rkey, cid: rec.cid, value: rec.value };
    startRenderer(p, tab, renderer, async () => recordPayload({ ...record, handle: await handleSoon, host: HOST_NAME }), { uri: didForm, did, value: rec.value, handle: handleSoon });
  }

  // A renderer's allowances and its answers to picture, piece and link requests (renderer-host's answers.js, with RENDER's
  // limits), for a tab or a post's slot: sent to its frame while it's that pane's current load; its links shown in Raku's
  // link message. The open gate, the read allowance and the records seen are shared with the requests Raku answers itself
  // ({ get }, { audio }, { open }); audios is Raku's own.
  function rendererAnswers(p, given) {
    const answers = createAnswers({ given, limits: RENDER, files, resolver,
      post: (payload, transfer) => p.frame.contentWindow.postMessage({ action: DOWN, payload }, '*', transfer || []),
      begin: () => { const mine = p.attempt; return () => mine === p.attempt && !!p.frame; },
      showLink: ({ url, label }) => linkMessage.show({ url, from: `"${p.title}" asks to open ${label ? `"${label}", ` : ''}a link its record lists.` }),
      // The lab setting (src/lab.js): the other source first for each piece, with the console log (renderer-host 0.3.0).
      ...(lab.on ? { other: { base: lab.base, raceMs: LAB_PIECES.raceMs } } : {}) });
    if (lab.on) { labAnswers.push(answers); if (labAnswers.length > 20) labAnswers.shift(); }
    return { gate: answers.gate, gets: answers.gets, audios: createAudioBudget(), pieces: answers.pieces, links: answers.links, seen: answers.seen, answers };
  }

  async function startRenderer(p, tab, renderer, payload, given) {
    const mine = p.attempt;
    const alive = () => mine === p.attempt;
    p.state = 'loading';
    status(p, 'loading', 'Loading…');
    const again = () => button('Try again', () => reload(tab.id));
    p.timers = [
      setTimeout(() => { if (alive() && p.state === 'loading') status(p, 'loading', 'Still loading…'); }, TIMES.still),
      setTimeout(() => { if (alive() && p.state === 'loading') status(p, 'loading', 'Still loading…', again()); }, TIMES.retry),
    ];
    let tile = null;
    let error = null;
    try { tile = await mothership.loadTile(renderer.uri); } catch (err) { error = err; }
    if (!alive()) return;
    if (!tile) {
      p.timers.forEach(clearTimeout);
      p.state = 'error';
      if (error instanceof TileChanged) status(p, 'error', `The tile that shows these records (${renderer.name}) has changed since Raku was set up to use it, so Raku doesn't run it. "Open in" still shows the record.`);
      else status(p, 'error', `Raku couldn't load the tile that shows these records (${renderer.name}).`, again());
      return;
    }
    const frame = tile.renderContent(600);
    frame.className = 'tile-frame';
    frame.removeAttribute('style');
    frame.title = p.title;
    frame.setAttribute('allow', '');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    if (!TILE_POPUPS) frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-downloads');
    p.frame = frame;
    p.el.prepend(frame);
    // seen: every record handed to this renderer in this load, by the address it was sent with (PC6: the pictures it
    // may ask for are the ones these records list).
    p.renderer = { payload, given, ...rendererAnswers(p, given) };
    // RT12: the record's tab shows its renderer's own icon (the carved door, the trail signpost), read from the
    // renderer's record as a tile's tab reads its tile's; the dot until then, and if it has none.
    const rdid = (/^at:\/\/([^/]+)\//.exec(renderer.uri) || [])[1];
    if (rdid && tile.manifest) resolver.account(rdid).then(({ pds }) => loadIcon(p, rdid, pds, tile.manifest, alive)).catch(() => { /* the dot stays */ });
  }

  // A webquilt patch with a view mode (claude/webquilt-view-patch-plan.md, VP4, VP5), playing in a webquilt post: each
  // data-ready (a reloaded page asks again) is answered with webquilting's own init (surface "view") and then the block's
  // pictures, one media message each, as they arrive. Nothing else it sends is answered (no setAttrs, no wishes).
  // A seamless one (round 2, SV3) also says its height: { wq: 0, type: "size", height } (pane.onSize).
  // The Article Poll (round 3, PP5), and only it: patchView.talk(send, alive) after init (the counts), and each other
  // message it sends goes to patchView.hear(payload) (a vote); quilt-page.js gives these only to thunderbird.cafe's poll.
  function fromPatchView(pane, d) {
    if (d.action === UP) {
      if (pane.seam) { const hgt = readSize(d.payload); if (hgt !== null) { pane.onSize(hgt); return; } }
      if (pane.patchView.hear) pane.patchView.hear(d.payload);
      return;
    }
    if (d.action !== READY) return;
    const mine = pane.attempt;
    const alive = () => (pane.seam ? seams.has(pane) : playing === pane) && pane.attempt === mine && !!pane.frame;
    if (pane.seam) pane.onReady();
    const send = (payload) => { if (alive()) pane.frame.contentWindow.postMessage({ action: DOWN, payload }, '*'); };
    pane.again = () => send(pane.patchView.init());       // a look change: init again, with the new colours (lookFollow)
    send(pane.patchView.init());
    pane.patchView.media((cid, blob) => send(viewMedia(cid, blob)), alive);
    if (pane.patchView.talk) pane.patchView.talk(send, alive);
  }

  // A renderer's messages (RT1, RT5, SR6): "ready" is answered with the record (every time: a reloaded tile asks again);
  // { open: "at://…" } opens that address as if it had been typed, a tile or a record with a renderer in a new tab;
  // { get: "at://…" } is answered with that record when it's named in the record the renderer was given, or is in
  // that record's own account (at most RENDER.getMax per load; hidden accounts and tiles refused); { picture, from }
  // with that picture's bytes when one of the records it was handed lists it (PC6, the same allowance). Nothing else
  // is answered, and nothing a renderer sends can write anywhere.
  async function fromRenderer(pane, d) {
    const r = pane.renderer;
    if (d.action === READY) {
      const mine = pane.attempt;
      const payload = await r.payload();
      if (mine !== pane.attempt || !pane.frame) return;
      pane.frame.contentWindow.postMessage({ action: DOWN, payload }, '*');
      if (pane.post) {                   // a song post's Tracks (PB1): playing in the post; the keys to it (PH4)
        if (pane.state !== 'ready') { pane.timers.forEach(clearTimeout); pane.state = 'ready'; pane.onState('playing'); if (!pane.quiet) for (const ms of KEYS_AFTER_MS) pane.timers.push(setTimeout(() => { if (playing === pane) focusPost(pane); }, ms)); }
        return;
      }
      if (pane.playedBy && !pane.badge) { pane.badge = pane.playedBy; if (pane.state === 'ready') drawChrome(); }
      if (pane.state !== 'ready') { pane.timers.forEach(clearTimeout); pane.state = 'ready'; hideStatus(pane); drawChrome(); focusIfFront(pane); }
      return;
    }
    if (d.action !== UP) return;
    const wanted = readGetRequest(d.payload);
    if (wanted) { answerGet(pane, wanted); return; }
    const pic = readPictureRequest(d.payload);
    if (pic) { answerPicture(pane, pic); return; }
    const song = readAudioRequest(d.payload);
    if (song) { answerAudio(pane, song); return; }
    const piece = readPieceRequest(d.payload);
    if (piece) { answerPiece(pane, piece); return; }
    const link = readLinkRequest(d.payload);
    if (link) { answerLink(pane, link); return; }
    const address = readOpenRequest(d.payload);
    if (!address || !r.gate.take()) return;
    // A signpost's "Go to" (RW5): that way, in a new tab, to the place chosen, arriving at the signpost's entrance.
    const goTo = signpostGoTo(r.given, address);
    if (goTo) { openNew(wayUri(goTo.did, goTo.rkey), { pick: goTo.pick }); return; }
    const decision = openDecision(address);
    if (decision.action === 'tab') openNew(decision.uri);
    else if (decision.action === 'record') showRecord(decision.target);
    else if (decision.action === 'post') linkMessage.show({ post: { actor: decision.target.actor, rkey: decision.target.rkey }, from: `"${pane.title}" asked to open a post. Raku shows tiles, so posts open in their app.` });
    else say(decision.reason);
  }

  // A renderer's { get } (SR6): read the record from its author's own server, as for the record itself, and send it back
  // in the same shape (RT4), or { got, error } with error one of not-allowed, too-many, hidden, not-found.
  async function answerGet(pane, address) {
    const mine = pane.attempt;
    const send = (payload) => { if (mine === pane.attempt && pane.frame) pane.frame.contentWindow.postMessage({ action: DOWN, payload }, '*'); };
    const r = pane.renderer;
    const handle = await r.given.handle;
    const t = getTarget(address, { ...r.given, handle });
    if (!t) return send({ got: address, error: 'not-allowed' });
    if (!r.gets.take()) return send({ got: address, error: 'too-many' });
    try {
      const did = await resolver.didFor(t.actor);
      if (await moderation.isAccountHidden(did) || (t.collection === 'ing.dasl.masl' && await moderation.isHidden(did, t.rkey))) return send({ got: address, error: 'hidden' });
      const rec = await resolver.record(did, t.collection, t.rkey);
      const hd = await Promise.race([resolver.checkedHandle(did).catch(() => null), new Promise((ok) => setTimeout(() => ok(null), RENDER.handleMs))]);
      const record = recordPayload({ did, handle: hd, collection: t.collection, rkey: t.rkey, cid: rec.cid, value: rec.value });
      if (mine === pane.attempt) r.seen.set(record.uri, { did, value: rec.value });
      send({ got: address, record });
      // PT3: a tile handed to a renderer (the Places card) is likely opened next: its page, early (no hover inside a tile)
      if (t.collection === 'ing.dasl.masl') prefetch.seen(atUri(did, t.rkey));
    } catch {
      send({ got: address, error: 'not-found' });
    }
  }

  // A renderer's { picture, from } (PC6): one blob listed in a record already handed to it in this load, a PNG, JPEG, WebP
  // or GIF (by its bytes) of at most RENDER.pictureMaxBytes, counted against the same allowance as { get }: answered by
  // renderer-host (answers.js).
  function answerPicture(pane, req) { return pane.renderer.answers.picture(req); }

  // A renderer's { audio, from } (claude/mixtape-3c-track-renderer-notes.md, R3c-4): the song file of the record it was
  // handed (its audioBlob), fetched from that record's account's own server, never kept (it can be large), at most
  // RENDER.audioMaxBytes, an audio file by its bytes and the very file the record names (its CID checked); while it comes,
  // { audioProgress, from, received, total }; then { gotAudio, from, type, bytes } (the bytes handed over, not copied) or
  // { gotAudio, from, error } with error one of not-allowed, too-many, too-big, not-audio, changed, not-found. At most
  // RENDER.audioMax per load (a separate allowance from { get } and { picture }).
  async function answerAudio(pane, req) {
    const mine = pane.attempt;
    const r = pane.renderer;
    const send = (payload, transfer) => { if (mine === pane.attempt && pane.frame) pane.frame.contentWindow.postMessage({ action: DOWN, payload: { from: req.from, ...payload } }, '*', transfer || []); };
    const source = audioSource(req, r.given);
    if (!source) return send({ gotAudio: req.cid, error: 'not-allowed' });
    if (source.size > RENDER.audioMaxBytes) return send({ gotAudio: req.cid, error: 'too-big' });
    if (!r.audios.take()) return send({ gotAudio: req.cid, error: 'too-many' });
    try {
      const { pds } = await resolver.account(source.did);
      if (mine !== pane.attempt) return;
      const progress = createProgress((received, total) => send({ audioProgress: req.cid, received, total: total || source.size }));
      const url = `${pds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(source.did)}&cid=${encodeURIComponent(req.cid)}`;
      const got = await fetchLimited(url, { timeoutMs: RENDER.audioMs, maxBytes: RENDER.audioMaxBytes, onProgress: progress });
      if (!got.ok) return send({ gotAudio: req.cid, error: 'not-found' });
      const type = sniffAudio(got.bytes);
      if (!type) return send({ gotAudio: req.cid, error: 'not-audio' });
      if ((await rawCid(got.bytes)) !== req.cid) return send({ gotAudio: req.cid, error: 'changed' });
      const bytes = got.bytes.buffer.byteLength === got.bytes.byteLength ? got.bytes.buffer : got.bytes.slice().buffer;
      send({ gotAudio: req.cid, type, bytes }, [bytes]);
    } catch (err) {
      send({ gotAudio: req.cid, error: err instanceof NetError && err.code === 'too-large' ? 'too-big' : 'not-found' });
    }
  }

  // A video renderer's { piece, from } (claude/muxl-concert-plan.md): one media file the record it was handed lists in its
  // muxl section, fetched through the kept-files store, its CID checked, then for a one-second piece its S2PA signature
  // ({ pieceSigned }); and its { link, from }: one of the https links its record lists, shown in the link message. Both
  // answered by renderer-host (answers.js), with RENDER's limits.
  function answerPiece(pane, req) { return pane.renderer.answers.piece(req); }
  function answerLink(pane, req) { pane.renderer.answers.link(req); }

  // "Open in ▾" (RT3): the explorers, the remembered one ticked; choosing one opens the record in a new window (no
  // opener, no referrer) and remembers it for records, as the link message does.
  function toggleOpenIn(open = openInMenu.hidden) {
    if (!open) { openInMenu.hidden = true; openInBtn.setAttribute('aria-expanded', 'false'); return; }
    const uri = paneFor(tabs.active).record?.uri;
    if (!uri) return;
    const chosen = recordApp(storage);
    openInMenu.replaceChildren(
      ...RECORD_APPS.map((a) => h('button', { type: 'button', role: 'menuitemradio', 'aria-checked': a.id === chosen.id ? 'true' : 'false', class: 'openin-item',
        onclick: () => {
          try { storage?.setItem(RECORD_APP_KEY, a.id); } catch { /* fine: this visit only */ }
          toggleOpenIn(false);
          globalThis.open(explorerLink(a, uri), '_blank', 'noopener,noreferrer');
        } }, h('span', { class: 'openin-tick', 'aria-hidden': 'true' }, a.id === chosen.id ? '✓' : ''), a.name)),
      h('p', { class: 'openin-note' }, 'Remembered for records in this browser.'));
    openInMenu.hidden = false;
    openInBtn.setAttribute('aria-expanded', 'true');
    openInMenu.querySelector('[aria-checked="true"]')?.focus();
  }
  document.addEventListener('pointerdown', (e) => { if (!openInMenu.hidden && !openIn.contains(e.target)) toggleOpenIn(false); }, true);

  // The check mark's panel (P1, P2): Raku's words about the player, under the address box; a click on the check mark
  // again, anywhere else, or Escape closes it.
  function toggleCheck(open = checkPanel.hidden) {
    const words = open ? badgeWords(paneFor(tabs.active).badge) : null;
    if (!words) { checkPanel.hidden = true; checkBtn.setAttribute('aria-expanded', 'false'); return; }
    checkPanel.dataset.title = words.title;
    checkPanel.replaceChildren(h('p', { class: 'check-head' }, icon('check', 14), words.title), ...words.lines.map((t) => h('p', {}, t)));
    // Pinned to the screen (position: fixed), under the address box, within the width you can actually see: on a phone the
    // address box starts after the account button, and a panel placed by it could stick out and widen the page (Nov 28,
    // owner's phone: innerWidth then reports the widened page, so measure with the root's clientWidth).
    const vw = document.documentElement.clientWidth || innerWidth;
    const box = form.getBoundingClientRect();
    const width = Math.min(400, vw - 16);
    checkPanel.style.width = `${width}px`;
    checkPanel.style.left = `${Math.round(Math.max(8, Math.min(box.left, vw - 8 - width)))}px`;
    checkPanel.style.top = `${Math.round(box.bottom + 6)}px`;
    checkPanel.hidden = false;
    checkBtn.setAttribute('aria-expanded', 'true');
  }
  document.addEventListener('pointerdown', (e) => { if (!checkPanel.hidden && !checkBtn.contains(e.target) && !checkPanel.contains(e.target)) toggleCheck(false); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !checkPanel.hidden) { toggleCheck(false); checkBtn.focus(); } });
  // a click into a tile never reaches Raku's page, but Raku's window loses the focus: close it then too, and on a resize
  addEventListener('blur', () => { if (!checkPanel.hidden) toggleCheck(false); });
  addEventListener('resize', () => { if (!checkPanel.hidden) toggleCheck(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !openInMenu.hidden) { toggleOpenIn(false); openInBtn.focus(); } });

  // ---------- sprite games (claude/raku-sprite-games-plan.md, SG1 to SG8) ----------
  // A tile that says { kind: "hello", v: 1 } on the data channel (Cosmic Junkyard's messages) gets the current account's
  // character, with its handle (SG7, SG8): its rpg.actor character or its Atmochi pet, as its "Character in tiles" says
  // (claude/raku-atmochi-sprites-plan.md, AS1); with Off, "ready", which shows the game's own button (as when signed
  // out). That button opens the account menu with a line saying why (SG2, SG3, AS6). Signing in, switching accounts or
  // choosing another character hands every open game that said hello the character again (AS: the choice is part of
  // what a game was last given, so rpg.actor → Atmochi on one account is sent again).
  // Like a tile's way messages, these are answered, not logged on the Messages panel (its pill would sit on the game's
  // own button). Nothing a game sends can write anywhere.
  // The Game Host Kit (claude/raku-kit-round-notes.md, RK1 to RK9): every hello is answered first with what Raku offers
  // (host, the same whoever is signed in: RK5), then who's playing (player, again whenever it changes), then the
  // character or "ready", then can-save for a game at its own address. A game may ask Raku to show someone
  // (open-profile, RK4): Raku's link message, with the posts' "Open in" choices, opened only by the person's click.
  const sendGame = (pane, msg) => { try { pane.frame?.contentWindow?.postMessage(msg, '*'); } catch { /* the tile has gone */ } };
  function sendGameStatus(pane, state) { sendGame(pane, spriteStatusMessage(state)); }
  // Who's playing (the kit's player message): the current account when its switch is on, else no one (HK5).
  // force: tell the game even when nothing has changed since it was last told (its hello).
  function tellPlayer(pane, force = false) {
    const g = pane.spriteGame;
    if (!g || g.attempt !== pane.attempt || !pane.frame || g.blind) return;
    const a = auth.current();
    const m = playerMessage(a, !!a && character.isOn(a.did));
    const key = playerKey(m);
    if (!force && g.player === key) return;
    g.player = key;
    sendGame(pane, m);
  }
  function fromSpriteGame(pane, msg) {
    if (msg.kind === 'hello') {
      // (a tile saying hello again within one load keeps its allowances: characters here, saves in gameSaveFor; only a
      // new load, pane.attempt, starts afresh: RK3)
      if (!pane.spriteGame || pane.spriteGame.attempt !== pane.attempt) pane.spriteGame = { attempt: pane.attempt, budget: createAnswerBudget(), last: null, player: null, profiles: null };
      // Its handshake (data-ready) may already have shown the Messages pill, over the game's own button: when that's all
      // it has sent, the pill goes again.
      if (pane.panel && pane.onlyReady) pane.panel.button.hidden = true;
      // A game that isn't told who's playing (its declaration says identity none: Contagion, CT9): no player, no
      // character, then or later (pane.spriteGame.blind); the rest as for any game.
      const games = runningGames(pane);
      pane.spriteGame.blind = games.some((gm) => gm.tellsPlayer === false);
      sendGame(pane, hostMessage({ blind: pane.spriteGame.blind }));
      tellPlayer(pane, true);
      feedGame(pane, true);
      // A game that may save its own records here (CJ2-14: an addition a host can leave out) is told so.
      if (games.length) sendGame(pane, canSaveMessage(games));
      declaredPlay.gameHello(pane);                    // (its player's streak, SC18, once Raku has counted it)
      return;
    }
    if (pane.spriteGame && pane.spriteGame.attempt === pane.attempt && pane.spriteGame.blind) return;      // (CT9: nothing about who's playing)
    if (msg.kind === 'profile') { showProfile(pane, msg.did); return; }
    // The game's button (SG2 to SG4): Raku has no search box, so the game's "Search for your handle…" goes at once,
    // and the account menu opens: sign in, turn the switch on, or choose another account.
    sendGameStatus(pane, 'cancelled');
    const a = auth.current();
    const why = answerRequest(a, a ? character.isOn(a.did) : false);
    // A game in a tile post (claude/raku-play-here-games-plan.md): out of full screen first (PG7: the menu is outside the
    // post); expanded, Raku's bar comes over the expanded view while the menu is open (PG6), the post staying expanded.
    openMenuOver(pane, why);
  }
  // The account menu, asked for from a game's pane.
  function openMenuOver(pane, why) {
    if (!pane.post) { menu.openFor(why); return; }
    leaveFullscreen().then(() => {
      if (pane.expanded()) { barOver(true); menu.whenClosed(() => barOver(false)); }
      menu.openFor(why);
    });
  }
  // PG6: Raku's bar over an expanded tile post (the class on <html>; see .rk-bar-over in style.css).
  const barOver = (on) => document.documentElement.classList.toggle('rk-bar-over', on);
  // PG7: the browser's full screen holds only a post's slot, so anything Raku asks would be out of sight: leave it first
  // (the post stays expanded). → a promise, settled once out (or at once when not in full screen).
  function leaveFullscreen() {
    if (!document.fullscreenElement || typeof document.exitFullscreen !== 'function') return Promise.resolve();
    try { return document.exitFullscreen().catch(() => {}); } catch { return Promise.resolve(); }
  }
  // force: answer even when nothing has changed since this game's last answer (its hello).
  async function feedGame(pane, force = false) {
    const g = pane.spriteGame;
    if (!g || g.attempt !== pane.attempt || !pane.frame || g.blind) return;
    const a = auth.current();
    const choice = a ? character.get(a.did) : 'off';
    const on = !!a && choice !== 'off';
    const key = answerHello(a, on) === 'feed' ? `${a.did}|${choice}` : 'ready';
    if (!force && g.last === key) return;
    g.last = key;
    if (key === 'ready') { sendGameStatus(pane, 'ready'); return; }
    if (!g.budget.take()) return;                     // (as many characters as Raku hands one load)
    const mine = pane.attempt, did = a.did, handle = a.handle;
    const still = () => mine === pane.attempt && pane.spriteGame === g && g.last === key;
    sendGameStatus(pane, 'loading');
    let c = null;
    try { c = await characters.forAccount(did, choice); } catch {
      characterNotes.set(did, choice, { kind: 'error' });
      if (still()) sendGameStatus(pane, 'error');
      return;
    }
    // AS4: a chosen character that isn't there is the game's status, never the other character.
    if (!c) {
      characterNotes.set(did, choice, { kind: 'none' });
      if (still()) sendGameStatus(pane, choice === 'atmochi' ? SPRITE_GAMES.pet.missing : 'no-sprite');
      return;
    }
    characterNotes.set(did, choice, { kind: 'found', name: c.name ?? null });
    if (!still()) return;
    // (a pet carries no from and no entry: AS9; spriteMessage leaves out what's null)
    sendGame(pane, spriteMessage({ image: new Blob([c.bytes], { type: 'image/png' }), ...c.sizes, handle, did, from: c.from, entry: c.entry }));
  }
  // A game's open-profile (RK4): only from a game that has said hello in this load, at most one every profileGapMs; the
  // person's handle (checked against the DID, or the DID when it doesn't check out in time) in Raku's link message.
  async function showProfile(pane, did) {
    const g = pane.spriteGame;
    if (!g || g.attempt !== pane.attempt || !pane.frame) return;
    if (!g.profiles) g.profiles = createOpenGate({ gapMs: GAME_SAVE_LIMITS.profileGapMs });
    if (!g.profiles.take()) return;
    const mine = pane.attempt;
    const handle = await Promise.race([resolver.checkedHandle(did).catch(() => null), new Promise((r) => setTimeout(() => r(null), RENDER.handleMs))]);
    if (mine !== pane.attempt || pane.spriteGame !== g) return;
    const title = pane.post ? (pane.trail && pane.trail.here ? pane.trail.here.name : 'A game') : pane.title;
    const who = handle ? `@${handle}` : 'a player';
    const shown = () => linkMessage.show({ profile: { actor: handle || did }, from: `"${title}" asked to show ${who}'s profile.` });
    if (!pane.post) { shown(); return; }
    leaveFullscreen().then(shown);                                  // (PG7: out of the post's full screen first)
  }
  const feedAllGames = () => {
    for (const p of panes.values()) if (p.spriteGame) { tellPlayer(p); feedGame(p); }
    if (playing && playing.spriteGame) { tellPlayer(playing); feedGame(playing); }          // (a game in a tile post, PG1)
  };
  // A pane's game states, gone with its tile (a tab's clearPane does the same; a post's frame ends: endPost, runInPost).
  function endGame(pane) {
    pane.spriteGame = null;
    declaredPlay.end(pane);
    if (pane.gameSave) { const g = pane.gameSave; pane.gameSave = null; g.saver.dispose(); }
    if (pane.worldSave) { const w = pane.worldSave; pane.worldSave = null; w.saver.dispose(); }
  }
  // A game with a version 2 declaration (Ship, Captain, and Crew; declared-play.js): Raku's own line above it with what
  // Raku promises, the player's streak, and the game remembered in this browser, one slot per account.
  const keeps = createKeeps(storage);
  keeps.sweep();
  // "In port" (SC41 to SC63; in-port.js): the people on a Bluesky list, picked per account in this browser; what was read
  // is shared by every open copy of the game.
  const portNames = createBlueskyLists({ didFor: resolver.didFor }), portChoice = createListChoice(storage), portCache = new Map();
  const makePort = ({ game, set, source, pane }) => {
    const port = createInPort({ game, set, source, names: portNames, choice: portChoice, moderation, auth, files, makeWorker: makeEngineWorker, cache: portCache,
      pdsFor: async (did) => (await resolver.account(did)).pds });
    return { saved: port.saved, panel: createPortPanel({ port, words: game.port, onSignIn: () => openMenuOver(pane, 'signin') }) };
  };
  const declaredPlay = createDeclaredPlay({
    auth, files, makeWorker: makeEngineWorker, keeps, session, fold: createFold(storage), makePort,
    pdsFor: async (did) => (await resolver.account(did)).pds,
    send: sendGame, gamesIn: runningGames, sourceOf: runningSource,
    restart: (pane) => {
      if (!pane.post) { const tab = paneTab(pane); if (tab) reload(tab.id); return; }
      if (playing !== pane) return;
      const first = !pane.trail.travelled;
      if (first) pane.onState('starting');
      runInPost(pane, pane.trail.here, { first });
    },
    onAbout: () => { goAbout(); setTimeout(() => paneFor(tabs.active).el.querySelector('[data-part="promises"]')?.scrollIntoView({ block: 'start' }), 0); },
  });
  auth.onChange(feedAllGames);
  character.onChange(feedAllGames);

  // ---------- game saves (claude/cosmic-junkyard-v2-plan.md, CJ2-5 to CJ2-11) ----------
  // A game tile's write-record: only the tile at a game's own address, only into that game's collection (CJ2-9), the
  // record checked and its game filled in from the version running (game-saves.js), then Raku's own prompt (Allow once /
  // Always, CJ2-10; game-save-ui.js), the answers going back to the tile. Its "See it" (open-record) opens only an address
  // Raku wrote for it in this load, with the usual "Open in" choices (CJ2-11). Answered, not logged, like a game's other
  // messages (the Messages pill would sit on the game's own button).
  function runningGames(pane) { const t = runningTile(pane); return t ? gamesForTile(t.did, t.rkey) : []; }
  function gameSaveFor(pane) {
    if (!pane.gameSave || pane.gameSave.attempt !== pane.attempt) {
      if (pane.gameSave) pane.gameSave.saver.dispose();
      pane.gameSave = { attempt: pane.attempt, budget: createSaveBudget(), written: new Set(), gate: createOpenGate({ gapMs: GAME_SAVE_LIMITS.openGapMs }),
        // A tile post's game (PG2): the prompt over Raku's window, not in the post's small slot; when it closes, the
        // keys back to the tile (its ring, PH4), unless the post has stopped or moved on meanwhile.
        saver: pane.post
          ? createGameSaver({ auth, host: stage, wide: true, say, vet: vetSave, ...keptOverReload(pane), beforeOpen: () => { leaveFullscreen(); },        // (PG7)
              onClosed: () => { if (playing === pane) focusPost(pane); } })
          : createGameSaver({ auth, host: pane.el, say, vet: vetSave, ...keptOverReload(pane) }) };
    }
    return pane.gameSave;
  }
  // A sign-in "in this tab" reloads Raku: a game Raku remembers comes back (SC33), and the box says so.
  const keptOverReload = (pane) => ({ survivesReload: (did) => declaredPlay.survivesReload(pane, did), beforeReload: () => declaredPlay.leaving(pane) });
  // Once per key per account (Prism's daily game, P8): just before writing, a look in the account's own repo.
  async function vetSave(account, game, record) {
    const key = game.oncePer ? game.oncePer(record) : null;
    if (key === null) return null;
    let pds;
    try { pds = (await resolver.account(account.did)).pds; } catch { pds = null; }
    const r = pds ? await savedBefore({ pds, did: account.did, game, key }) : { unknown: true };
    if (r.unknown) return { retry: `Raku couldn't check whether @${account.handle} already saved this ${game.name} ${game.what}. Try again.` };
    if (r.found !== null) return { refuse: game.onceTaken(account.handle, record) };
    return null;
  }
  function fromGameSave(pane, msg) {
    const mine = pane.attempt;
    const reply = (m) => { if (mine === pane.attempt) sendGame(pane, m); };
    const running = runningTile(pane);
    if (msg.kind === 'open') {
      const g = pane.gameSave && pane.gameSave.attempt === mine ? pane.gameSave : null;
      const uri = g && decideOpen(msg, g.written);
      const title = pane.post ? pane.trail.here.name : pane.title;
      if (uri && g.gate.take()) linkMessage.show({ record: { uri }, from: `"${title}" asked to open the record Raku just saved for it.` });
      return;
    }
    if (!msg.id) return;
    const decided = decideWrite(msg, running);
    if (decided.error) {
      if (decided.problem) console.warn(`[raku] a game's record was refused (${decided.problem})`);
      reply(resultMessage(msg.id, { ok: false, error: decided.error }));
      return;
    }
    const g = gameSaveFor(pane);
    if (!g.budget.start(msg.id)) { reply(resultMessage(msg.id, { ok: false, error: 'failed' })); return; }
    const ask = (record, game = decided.game) => g.saver.request({ game, record, tell: (state, extra) => {
      if (state === 'asking' || state === 'saving') { reply(saveStatusMessage(msg.id, state)); return; }
      g.budget.end();
      if (state === 'saved') {
        g.written.add(extra.uri);
        const done = () => reply(resultMessage(msg.id, { ok: true, uri: extra.uri, handle: extra.handle }));
        // (a game that's told its streak: the new count first, SC30, so its card never shows the old one)
        if (pane.declared) declaredPlay.saved(pane, { uri: extra.uri, record }).then(done, done); else done();
        return;
      }
      reply(resultMessage(msg.id, { ok: false, error: ['declined', 'not-allowed'].includes(state) ? state : 'failed' }));
      if (mine === pane.attempt) declaredPlay.notSaved(pane);
    } });
    if (decided.game.declared) {
      // A game that declares itself (Contagion, CT2): its approved declaration, lexicon and engine checked first, off
      // Raku's page; the prompt's words and the once-a-day rule then come from them (rules).
      checkDeclared(decided.game, decided.record, runningSource(pane), { files, makeWorker: makeEngineWorker }).then((r) => {
        if (mine !== pane.attempt || g !== pane.gameSave) return;
        if (!r.record) {
          console.warn(`[raku] a ${decided.game.name} ${decided.game.what} was refused (${r.problem})`);
          g.budget.end();
          reply(resultMessage(msg.id, { ok: false, error: r.error || 'invalid' }));
          declaredPlay.notSaved(pane);
          return;
        }
        ask(r.record, { ...decided.game, ...r.rules });
      }).catch((err) => {
        console.error('[raku] checking a declared game failed', err);
        if (mine === pane.attempt && g === pane.gameSave) { g.budget.end(); reply(resultMessage(msg.id, { ok: false, error: 'failed' })); declaredPlay.notSaved(pane); }
      });
      return;
    }
    if (!decided.game.engine) { ask(decided.record); return; }
    // A game with an engine (Prism, P3): replayed in its own engine first, off Raku's page, before anyone is asked.
    checkWithEngine(decided.game, decided.record, runningSource(pane), { files, makeWorker: makeEngineWorker }).then((r) => {
      if (mine !== pane.attempt || g !== pane.gameSave) return;        // (the tile went meanwhile)
      if (!r.record) {
        console.warn(`[raku] a ${decided.game.name} ${decided.game.what} was refused (${r.problem})`);
        g.budget.end();
        reply(resultMessage(msg.id, { ok: false, error: r.error || 'invalid' }));
        return;
      }
      ask(r.record);
    }).catch((err) => {
      console.error('[raku] checking a game with its engine failed', err);
      if (mine === pane.attempt && g === pane.gameSave) { g.budget.end(); reply(resultMessage(msg.id, { ok: false, error: 'failed' })); }
    });
  }

  // ---------- block worlds (claude/classicube-round7-notes.md, stage 3: W1 to W10) ----------
  // A block-building tile's messages (R1, R2): the hello answered (since worlds: worlds: true, so the tile hands over each
  // world the player saves in the game); a saved world checked (worlds.js: a gzip .cw, its size, W4's limits) and offered
  // to save to the player's account on Raku's own sheet (world-save-ui.js), over the tile, or over Raku's window for a
  // tile playing in a post. Any tile speaking the blocks messages may hand worlds over (the shared layer, CC6); the record
  // names the tile that saved it. A tile can't pop the sheet up over and over (WORLDS.openGapMs); while the sheet is open,
  // a newer save of the world takes the older one's place. Nothing logged.
  // Building together (stage 3, claude/blocks-multiplayer-plan.md): a Blocks tile opened in a room talks to Raku through the
  // room page (room-tab.js, rooms-lab's tileTalk); room-blocks.js answers it with the same pieces a tab uses.
  let roomBlocks = null;
  const roomGames = new Map();
  function roomBlocksNow() {
    if (!roomBlocks) {
      roomBlocks = createRoomBlocks({
        auth, packs, builders, h, openDialog,
        // (a room says only a tile's address: its record says which game it is; kept for the visit)
        gameOf: (uri) => {
          if (roomGames.has(uri)) return roomGames.get(uri);
          const t = parseAtUri(uri);
          if (!t) return 'other';
          const keep = (rec) => { const g = blocksGame(rec.value.tile); roomGames.set(uri, g); return g; };
          const kept = resolver.keptTileRecord(t.did, t.rkey);
          return kept ? keep(kept) : resolver.tileRecord(t.did, t.rkey).then(keep);
        },
        makeSaver: ({ host, tileRef, onSaved }) => createWorldSaver({ auth, host, tileRef, onPost: (w) => postBox.openForWorld(w), onSaved }),
        openGate: () => createOpenGate({ gapMs: WORLDS.openGapMs }),
        loadWorld: (did, rkey) => loadWorld(did, rkey),
        isHidden: (did) => moderation.isAccountHidden(did),
        lookUp: (did, key) => ways.lookUp(did, key),
        arrivalIn: (info, entrance) => arrivalIn(info, entrance),
        openTab: (uri) => openNew(uri),
        wayUri: (did, key) => wayUri(did, key),
        // private worlds stage 3 (S3-4): Private and Shared with me too, for a tile that keeps the gate
        myWorlds: async ({ withPrivate = false } = {}) => {
          const a = auth.current();
          if (!a) return { private: [], shared: [], public: [] };
          const { pds } = await resolver.account(a.did);
          const [{ records }, priv, shared] = await Promise.all([listWorlds({ pds, did: a.did }),
            withPrivate && auth.coversPrivateWorlds(a.did) ? listPrivateWorlds({ auth, did: a.did }).catch(() => []) : [],
            withPrivate && auth.coversSharedList && auth.coversSharedList(a.did) ? listSharedWorlds({ auth, did: a.did }).catch(() => []) : []]);
          return {
            private: priv.map((e) => ({ uri: e.uri, title: e.title || 'A private world' })),
            shared: shared.map((e) => ({ uri: e.uri, title: e.title || 'A private world' })),
            public: records.map((r) => ({ uri: r.uri, title: (r.value && typeof r.value.title === 'string' && r.value.title) || 'A world' })),
          };
        },
        readLink: async (text, { withPrivate = false } = {}) => {
          const t = parseTarget(String(text || '').trim());
          if (withPrivate && t.ok && t.kind === 'private-world') return { uri: t.uri };
          if (!t.ok || t.kind !== 'record' || t.collection !== WORLDS.collection || !t.rkey) return null;
          return { uri: `at://${await resolver.didFor(t.actor)}/${WORLDS.collection}/${t.rkey}` };
        },
        loadPrivate: async (uri) => {
          const target = readPrivateWorldUri(uri);
          if (!target) throw new Error('not a world');
          try { return (await readPrivateAs({ ...target, uri })).info; } catch (err) {
            if (err instanceof PrivateWorldError && (err.code === 'private' || err.code === 'signin')) throw new Error('private');
            throw err;
          }
        },
        privateLookUp: (w, key) => privateLookUp(w, key),
        didFor: (handle) => resolver.didFor(handle),
        handleOf: (did) => resolver.checkedHandle(did),
        listMembers: (did, space) => listWorldMembers({ auth, did, space }),
        addMembers: (did, space, dids) => addWorldMembers({ auth, did, space, dids }),
        removeMember: (did, space, member) => removeWorldMember({ auth, did, space, member }),
        onMemberRemoved: (fn) => onMemberRemoved(fn),
      });
    }
    return roomBlocks;
  }
  // Private worlds (stage 2): "Who can see it" for everyone since part B (part A: behind a lab flag); your list space,
  // once made, known for this load.
  const privateOn = () => true;
  const privateIndexKnown = new Set();
  const privateTileIndexKnown = new Set();      // (part E2: accounts whose private tiles list is known to be made)
  function worldSaverFor(pane) {
    if (!pane.worldSave || pane.worldSave.attempt !== pane.attempt) {
      if (pane.worldSave) pane.worldSave.saver.dispose();
      const tileRef = () => { const t = runningTile(pane); return t ? { uri: `at://${t.did}/ing.dasl.masl/${t.rkey}`, cid: t.cid } : null; };
      pane.worldSave = { attempt: pane.attempt, gate: createOpenGate({ gapMs: WORLDS.openGapMs }),
        saver: pane.post
          ? createWorldSaver({ auth, host: stage, wide: true, tileRef, onPost: (w) => postBox.openForWorld(w), beforeOpen: () => { leaveFullscreen(); }, onClosed: () => { if (playing === pane) focusPost(pane); }, privateOn, petHome: () => petHomeOf(pane), homeNow, indexKnown: privateIndexKnown })
          : createWorldSaver({ auth, host: pane.el, tileRef, onPost: (w) => postBox.openForWorld(w), onSaved: (info) => worldSavedHere(pane, info), privateOn, petHome: () => petHomeOf(pane), homeNow, indexKnown: privateIndexKnown }) };
    }
    return pane.worldSave;
  }
  // Round 9 (found on the owner's local walk, Dec 8): a world saved from a tab is the world open there from then on, so
  // its gateways lead somewhere (not "Save this world…") and the tab's address becomes the world's (Back, reload and a
  // shared link come back to it, as opening it from My worlds does). Your own world saved again: the same object kept
  // (a trip waiting on Save and go goes on), its names and file brought up to date.
  function worldSavedHere(pane, info) {
    const was = pane.worldOpen;
    if (was && was.uri === info.uri) { Object.assign(was, info); worldSaverFor(pane).saver.opened(was); return; }
    pane.worldOpen = { ...info, arrive: null };
    worldSaverFor(pane).saver.opened(pane.worldOpen);
    const tab = paneTab(pane);
    if (!tab || current(tab) !== pane.uri) return;
    pane.uri = info.uri;
    pane.title = info.title;
    // (a private world's address is its at:space/… one, DIDs only: stage 2, part B)
    pane.shownAddress = !info.private && info.handle && info.handle !== info.did ? `at://${info.handle}/${WORLDS.collection}/${info.rkey}` : info.uri;
    tabs.replace(tab.id, info.uri);
    drawChrome();
  }
  // Dango Blocks (companion.js): what it is handed for the account signed in now, or null (signed out, or "Character in
  // tiles" set to Off, which promises that tiles hear no one is signed in). The saved home is looked for only when the tab
  // names no world: among the public worlds, and the private ones where this sign-in reads them.
  async function companionFor({ world = null } = {}) {
    const a = auth.current();
    if (!a || !character.isOn(a.did)) return null;
    return gatherCompanion({ did: a.did, readPet: () => readPet({ resolver, did: a.did }), readHome: world ? null : () => savedHome(a), readPicture: () => roomPictures.of(a.did) });
  }
  // DG30: a world that is somebody's home gets the picture of that person's room with it (info.picture), if it comes in time.
  async function hangRoom(info) {
    if (info && info.home) info.picture = await inTime(roomPictures.of(info.did));
  }
  // (your own home, opened as one, hangs the picture that came with the pet)
  const roomFor = (pane, w) => (w && w.home && !opensAsHome(pane, w) ? w.picture || null : null);
  // The worlds marked as an account's home, the one that opens first: what Dango Blocks opens and what My worlds marks both
  // come from here, so they agree. → { homes, privates }
  async function homesOf(did) {
    // (just after Raku loads the sign-in isn't ready yet, and a home saved privately would be missed)
    await auth.whenReady();
    await auth.restore(did);
    const { pds } = await resolver.account(did);
    const privates = auth.coversPrivateWorlds(did) ? await listPrivateWorlds({ auth, did }) : [];
    return { homes: await findHomes({ publicPage: (cursor) => listWorlds({ pds, did, cursor }), privates }), privates };
  }
  // "Make this my home" in My worlds (world-home.js). The tabs with one of these worlds open hear of it, so saving the old
  // home there again doesn't make it the home once more.
  async function chooseHome(did, target) {
    const { homes, privates } = await homesOf(did);
    const out = await makeHome({ auth, did, target, homes, privates, readPublic: (uri) => resolver.record(did, WORLDS.collection, uri.split('/').pop()) });
    for (const pane of runningPanes()) {
      for (const c of out.changed) {
        if (pane.worldOpen && pane.worldOpen.uri === c.uri) pane.worldOpen.home = c.value.home === true;
        pane.worldSave?.saver.homeChanged(c.uri, c.value.home === true);
      }
    }
    return { ...out, homes };
  }
  async function savedHome(a) {
    const { homes: [found] } = await homesOf(a.did);
    if (!found) return null;
    const info = found.private
      ? (await loadPrivateWorld({ auth, did: a.did, handle: a.handle, target: readPrivateWorldUri(found.uri) })).info
      : (await loadWorld(a.did, found.uri.split('/').pop())).info;
    return { ...info, byTile: true };             // (byTile: the tab is the tile's: its address, and Post posts the tile)
  }
  // Signed in, another account, or "Character in tiles" turned on while Dango Blocks is open: the tile takes its welcome only
  // as it starts, so when that account has a pet, a line offers to reload (never by itself: what was built since the last
  // save would go).
  function petLater() {
    const a = auth.current();
    const want = a && character.isOn(a.did) ? a.did : null;
    for (const pane of runningPanes()) {
      if (!pane.petTile || !pane.frame) continue;
      if (pane.petAsked === want) continue;
      pane.petAsked = want;
      pane.el.querySelector(':scope > .pet-hint')?.remove();
      if (!want || (pane.companion && pane.companion.did === want)) continue;
      const mine = pane.attempt;
      peekPet({ resolver, did: want }).then((pet) => {
        if (!pet || pane.petAsked !== want || pane.attempt !== mine || !pane.frame) return;
        const hint = h('div', { class: 'table-hint record-hint pet-hint', role: 'status' },
          h('span', {}, `${pet.name || 'Your pet'} can come along now. Save anything you’ve built first, then reload.`),
          h('button', { type: 'button', class: 'primary', onclick: () => { hint.remove(); reloadWithPet(pane); } }, 'Reload'),
          h('button', { type: 'button', class: 'table-hint-x', 'aria-label': 'Hide this note', onclick: () => hint.remove() }, icon('close', 14)));
        pane.el.append(hint);
      }).catch(() => {});
    }
  }
  const runningPanes = () => [...panes.values(), ...(playing ? [playing] : [])];
  function reloadWithPet(pane) {
    if (!pane.post) { const tab = paneTab(pane); if (tab) reload(tab.id); return; }
    pane.onState('starting');
    const named = pane.worldOpen && !pane.worldOpen.byTile ? pane.worldOpen : null;
    companionFor({ world: named }).then((c) => {
      if (playing !== pane) return;
      pane.companion = c; pane.petAsked = undefined;
      pane.worldOpen = named || (c && c.home) || null;
      runInPost(pane, pane.trail.here, { first: true });
    });
  }
  auth.onChange(petLater);
  character.onChange(petLater);
  // "Character in tiles" set to Off keeps the pet at home, which looks broken unless it is said (the owner, Dec 27): in Raku's own
  // line, above the game, so it covers nothing. Only for an account that has a pet, and not when the pet was switched off in
  // the game, nor for a post that started by itself (Autoplay). It goes once the setting or the account changes.
  let offLine = null;                // { did, text }
  function sayStayedHome(pane) {
    const a = auth.current();
    if (!a || character.isOn(a.did) || !petOn.on || pane.quiet) return;
    const mine = pane.attempt;
    peekPet({ resolver, did: a.did }).then((pet) => {
      if (!pet || pane.attempt !== mine || !pane.frame || auth.current()?.did !== a.did || character.isOn(a.did)) return;
      offLine = { did: a.did, text: PET_NOTES.off(pet.name) };
      say(offLine.text, { keep: true });
    }).catch(() => {});
  }
  const offLineGoes = () => {
    // (a sign-in says it is ready, or restored, some time after the page has loaded: nothing has changed then)
    const a = auth.current();
    if (!offLine || (a && a.did === offLine.did && !character.isOn(a.did))) return;
    if (noteLine.querySelector('.note-text')?.textContent === offLine.text) say('');
    offLine = null;
  };
  auth.onChange(offLineGoes);
  character.onChange(offLineGoes);
  // Is this world of yours marked as your home now? before: as world-save-ui.js keeps a world saved earlier.
  async function homeNow(before) {
    const { value } = before.private
      ? await readOwnPrivateWorld({ auth, did: before.did, entry: { target: readPrivateWorldUri(before.uri) } })
      : await resolver.record(before.did, WORLDS.collection, before.rkey);
    return value.home === true;
  }
  // Whose pet's home a save in this pane may be (world-save-ui.js), or null in any other tile.
  const petHomeOf = (pane) => (pane.petTile ? { did: pane.companion ? pane.companion.did : null } : null);
  // Is this world the player's own saved home, opened as one (from above, DG80)? Not when they come through a gateway:
  // they step out of it.
  const opensAsHome = (pane, w) => !!(w && w.home && !w.arrive && pane.companion && pane.companion.pet && w.did === pane.companion.did);
  // Which block game runs in this pane (a post's: the place it is at now), for the pack kept for it.
  const gameOf = (pane) => (pane.post ? blocksGame(pane.trail.here.d.manifest) : pane.blocksGame || 'other');
  function fromBlocks(pane, msg) {
    if (msg.kind === 'gateways') {
      // Round 9: the world's gateways as the tile found them (after every world opens); the first also says the game
      // is running a world, so a later trip can swap worlds in place.
      pane.gateList = readGatewayList(msg.list);
      pane.blocksRunning = true;
      readAhead(pane);
      if (pane.pendingNote) { sendGame(pane, noteMessage(pane.pendingNote)); pane.pendingNote = null; }
      if (pane.screen && pane.screen.forWorld) revealScreen(pane, 0);
      return;
    }
    if (msg.kind === 'arrived') return;
    if (msg.kind === 'gateway-entered') { gatewayEntered(pane, msg); return; }
    if (msg.kind === 'world-save-failed') { if (pane.saveAndGo) pane.saveAndGo(null); return; }
    if (msg.kind === 'world-saved' && pane.saveAndGo) { pane.saveAndGo(msg); return; }     // (Save and go: no sheet)
    if (msg.kind === 'world-saved') {
      const found = readWorldSaved(msg);
      if (found.error) { console.warn(`[raku] a saved world was let go (${found.error})`); return; }
      const w = worldSaverFor(pane);
      if (!w.saver.open && !w.gate.take()) return;
      w.saver.request(found);
      return;
    }
    if (msg.kind === 'pack-chosen') {
      // Round 8 (B4): the player picked a pack in the game; kept in this browser for the next load (null forgets it).
      const chosen = readPackChosen(msg);
      if (chosen) packs.set(gameOf(pane), chosen.pack);
      return;
    }
    if (msg.kind === 'pet-switched') {
      const on = readPetSwitched(msg);
      if (on !== null && pane.petTile) petOn.set(on);
      return;
    }
    if (msg.kind === 'hello') {
      // A world the tab opened (step 4): handed over in the welcome, and the sheet told whose it is (saving it again,
      // or a copy, W2). Round 8 (B4): with the pack chosen last, and the world's own pack, which wins.
      const w = pane.worldOpen || null;
      const c = pane.companion || null;
      sendGame(pane, welcomeMessage({ world: w ? { name: w.name, bytes: w.bytes, pack: w.pack, uri: w.uri, arrive: w.arrive, home: opensAsHome(pane, w), picture: roomFor(pane, w) } : null, pack: packs.get(gameOf(pane)),
        pet: c ? c.pet : null, petOn: petOn.on }));
      if (c && c.note) { say(c.note, { keep: true }); c.note = null; }     // (Raku's own line: the view from above hides the game's chat)
      // (the published game lets go of a visited home's picture when that is the world it starts in, but keeps it for a world sent
      // after: so it is sent once more, and the game opens it again as soon as it is up. Not needed once the game is rebuilt:
      // claude/dango-blocks-plan.md, DG104)
      const theirRoom = pane.petTile ? roomFor(pane, w) : null;
      if (theirRoom) sendGame(pane, worldLoadMessage({ name: w.name, bytes: w.bytes, pack: w.pack, uri: w.uri, arrive: w.arrive, picture: theirRoom }));
      if (pane.petTile && !c) sayStayedHome(pane);
      if (w && w.closed) pane.pendingNote = NOTES.closed;
      if (w) worldSaverFor(pane).saver.opened(w);
      return;
    }
    const reply = answerBlocks(msg, { pack: packs.get(gameOf(pane)) });
    if (reply) sendGame(pane, reply);
  }

  // Opening a world (W5, step 4): its record read and checked (W4: the size and the file's size from the record, before
  // anything is fetched), its file fetched and checked against its address (the CID), then the tile the record names
  // started at its current version (owner, Dec 7: option A; Thunderbird Blocks when it names none), the tab keeping the
  // world's title and address. The tile gets the world in its welcome (it waits only 0.6 s, so the file comes first).
  // A world's record and file, checked (W4 from the record's own numbers first; the file against its CID), ready to hand
  // a tile: → { info: { uri, cid, did, rkey, name, title, license, handle, createdAt, basedOn, pack, bytes, recipe }, tileUri, title }.
  // (recipe, Mandala Blocks stage 4: the record's own, kept when the world is saved again or copied, S4-3)
  // NetError otherwise ('too-big' and 'unreadable' are not worth trying again).
  async function loadWorld(did, rkey, { onTitle = () => {}, onRecord = () => {} } = {}) {
    const [rec, { pds }] = await Promise.all([resolver.record(did, WORLDS.collection, rkey), resolver.account(did)]);
    const r = readWorldRecord(rec.value);
    if (r.tooBig) throw new NetError('too-big', `This world is too big to open here. ${tooBigWords(r)}`);
    if (!r.world) throw new NetError('unreadable', "Raku can't open this world: its record isn't one it can read.");
    onTitle(r.world.title);
    onRecord({ pack: r.world.pack, poster: r.world.poster, pds });
    const got = await fetchLimited(`${pds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(r.world.file.cid)}`,
      { timeoutMs: WORLDS.fetchMs, maxBytes: WORLDS.maxBytes, fetchImpl: globalThis.fetch });
    if (!got.ok) throw new NetError('upstream', "The world's file couldn't be downloaded.");
    if ((await rawCid(got.bytes)) !== r.world.file.cid) throw new NetError('changed', "The world's file didn't match its record.");
    if (got.bytes[0] !== 0x1f || got.bytes[1] !== 0x8b) throw new NetError('changed', "The world's file isn't one the game can open.");
    const handle = await resolver.checkedHandle(did).catch(() => null);
    const w = r.world;
    return { title: w.title, tileUri: w.tile || WORLDS.tile, pds,
      info: { uri: `at://${did}/${WORLDS.collection}/${rkey}`, cid: rec.cid, did, rkey, name: worldFileName(w.title), title: w.title, license: w.license,
        handle: handle || did, createdAt: w.createdAt, basedOn: w.basedOn, pack: w.pack, bytes: got.bytes.slice().buffer,
        gates: readNamedGateways(rec.value), poster: w.poster, recipe: w.recipe, home: w.home, tileRef: w.tileRef || null } };
  }
  // Round 9 (G3): where a traveller arriving through gateway `entrance` stands: that gateway's box in the world just
  // loaded (its record's names, or, for a world saved before round 9, its file's gateways numbered in the shared order).
  // → { arrive: { box, axis } | null, closed: true when a gateway was asked for and the world has none of that name }
  async function arrivalIn(info, entrance) {
    if (!entrance) return { arrive: null, closed: false };
    let named = info.gates && info.gates.named ? info.gates.gateways : null;
    if (!named) {
      const cw = await readCw(new Uint8Array(info.bytes));
      named = cw ? nameGateways(findGateways(cw)).gateways : [];
    }
    const g = named.find((x) => x.id === entrance);
    return g ? { arrive: { box: g.box, axis: g.axis }, closed: false } : { arrive: null, closed: true };
  }
  async function openWorld(p, tab, target, arrival = null) {
    const mine = p.attempt;
    const alive = () => mine === p.attempt;
    p.title = 'World';
    p.shownAddress = target.uri;
    p.state = 'finding';
    drawChrome();
    status(p, 'loading', 'Finding this world…');
    try {
      const did = await resolver.didFor(target.actor);
      if (!alive()) return;
      if (await moderation.isAccountHidden(did)) {
        if (!alive()) return;
        p.state = 'hidden'; p.title = 'Not shown'; drawChrome();
        status(p, 'hidden', "This world isn't shown in Raku.", h('a', { href: TAKEDOWNS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'Reporting and takedowns ↗'));
        return;
      }
      const loaded = await loadWorld(did, target.rkey, { onTitle: (t) => { if (alive()) { p.title = t; drawChrome(); status(p, 'loading', `Opening “${t}”…`); } } });
      if (!alive()) return;
      const a = await arrivalIn(loaded.info, arrival && arrival.entrance);
      if (!alive()) return;
      openTile(p, tab, loaded.tileUri, { world: { ...loaded.info, ...a } });
    } catch (err) {
      if (!alive()) return;
      p.state = 'error';
      if (err instanceof NetError && err.code === 'too-big') { status(p, 'refused', err.message); return; }
      const retry = !(err instanceof NetError) || ['network', 'timeout', 'upstream'].includes(err.code);
      status(p, 'error', err instanceof NetError ? err.message : "Couldn't open this world.", retry ? button('Try again', () => reload(tab.id)) : null);
    }
  }


  // A private world (stage 2, part B; claude/blocks-private-worlds-notes.md): read from its own space with the sign-in of
  // the account that built it (any account signed in on this browser, not only the current one), then opened as a public
  // world is. Part C: nobody here built it, so each account signed in on this browser that may read friends' worlds is
  // tried (the current one first) with a space credential (private-worlds.js friendCalls, @atproto/lex-space loaded
  // only now); the first one the builder added opens it, read-only, and the world goes into that account's "Shared
  // with me" (PW9, best effort). Nobody added: "This world is private" (PW9: the same answer whether it exists or not).
  // Private worlds stage 3 (S3-1, S3-4): a private world read with whichever of this browser's sign-ins can open it (its
  // builder's, else a friend's that was added), as openPrivateWorld does, without a tab (a room's building together):
  // → loadPrivateWorld's { title, tileUri, info }; PrivateWorldError('private') when none can. Hidden accounts refused.
  async function readPrivateAs(target) {
    if (await moderation.isAccountHidden(target.authority)) throw new Error('hidden');
    const builder = auth.list().find((a) => a.did === target.authority);
    if (builder) return loadPrivateWorld({ auth, did: builder.did, handle: builder.handle, target });
    const cur = auth.current();
    const readers = [cur, ...auth.list().filter((a) => a.did !== cur?.did)].filter(Boolean)
      .filter((a) => !!auth.coversFriendWorlds && auth.coversFriendWorlds(a.did));
    if (!readers.length) throw new PrivateWorldError('private', PRIVATE_WORDS.title);
    const builderHandle = await resolver.checkedHandle(target.authority).catch(() => null);
    for (const a of readers) {
      const friend = await friendCalls({ auth, did: a.did, target });
      try { return await loadPrivateWorld({ auth, did: a.did, handle: a.handle, target, friend, builderHandle }); } catch (err) {
        friend.forget();
        if (err instanceof PrivateWorldError && err.code === 'private') continue;
        throw err;
      }
    }
    throw new PrivateWorldError('private', PRIVATE_WORDS.title);
  }
  async function openPrivateWorld(p, tab, target, arrival = null) {
    const mine = p.attempt;
    const alive = () => mine === p.attempt;
    p.title = 'Private world';
    p.shownAddress = target.uri;
    p.state = 'finding';
    drawChrome();
    status(p, 'loading', 'Opening this private world…');
    const isPrivate = () => {
      p.state = 'refused'; p.title = PRIVATE_WORDS.title; drawChrome();
      status(p, 'refused', PRIVATE_WORDS.title, h('p', { class: 'small' }, PRIVATE_WORDS.line));
    };
    try {
      if (await moderation.isAccountHidden(target.authority)) {
        if (!alive()) return;
        p.state = 'hidden'; p.title = 'Not shown'; drawChrome();
        status(p, 'hidden', "This world isn't shown in Raku.", h('a', { href: TAKEDOWNS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'Reporting and takedowns ↗'));
        return;
      }
      const onTitle = (t) => { if (alive()) { p.title = t; drawChrome(); status(p, 'loading', `Opening “${t}”…`); } };
      const builder = auth.list().find((a) => a.did === target.authority);
      if (builder) {
        const loaded = await loadPrivateWorld({ auth, did: builder.did, handle: builder.handle, target, onTitle });
        if (!alive()) return;
        // (part D2: arriving through a gateway, or Back to the one you left by)
        const a = await arrivalIn(loaded.info, arrival && arrival.entrance);
        if (!alive()) return;
        if (p.screen) p.screen.nameEl.textContent = loaded.title;
        if (p.screen && p.screen.forWorld) worldLook(p, loaded.info.pack);
        openTile(p, tab, loaded.tileUri, { world: { ...loaded.info, ...a } });
        return;
      }
      // (part C) a friend
      const cur = auth.current();
      const signedIn = [cur, ...auth.list().filter((a) => a.did !== cur?.did)].filter(Boolean);
      const readers = signedIn.filter((a) => !!auth.coversFriendWorlds && auth.coversFriendWorlds(a.did));
      if (!readers.length) {
        if (!alive()) return;
        if (signedIn.length) { p.state = 'refused'; p.title = PRIVATE_WORDS.title; drawChrome(); status(p, 'refused', PRIVATE_WORDS.title, h('p', { class: 'small' }, PRIVATE_WORDS.signin)); }
        else isPrivate();
        return;
      }
      const builderHandle = await resolver.checkedHandle(target.authority).catch(() => null);
      if (!alive()) return;
      let loaded = null, reader = null;
      for (const a of readers) {
        const friend = await friendCalls({ auth, did: a.did, target });
        try {
          loaded = await loadPrivateWorld({ auth, did: a.did, handle: a.handle, target, onTitle, friend, builderHandle });
          reader = a;
          break;
        } catch (err) {
          friend.forget();
          if (err instanceof PrivateWorldError && err.code === 'private') continue;      // (not added with this account)
          throw err;
        }
      }
      if (!alive()) return;
      if (!loaded) { isPrivate(); return; }
      console.info('[raku] opened a private world shared with', `@${reader.handle}`, target.uri);
      const a = await arrivalIn(loaded.info, arrival && arrival.entrance);
      if (!alive()) return;
      if (p.screen) { p.screen.nameEl.textContent = loaded.title; p.screen.byEl.textContent = builderHandle ? `by @${builderHandle}` : ''; }
      if (p.screen && p.screen.forWorld) worldLook(p, loaded.info.pack);
      openTile(p, tab, loaded.tileUri, { world: { ...loaded.info, ...a } });
      // "Shared with me" (PW9, PW12): found again rather than written twice; never holds the world back
      rememberSharedWorld({ auth, did: reader.did, target, title: loaded.title, newKey: newWorldKey, indexKnown: privateIndexKnown })
        .then((r) => { if (r !== 'skipped') console.info(`[raku] shared with me: ${r}`, target.uri); })
        .catch((err) => console.warn('[raku] the world opened, but it couldn’t be added to Shared with me', err));
    } catch (err) {
      if (!alive()) return;
      if (err instanceof PrivateWorldError && err.code === 'private') {
        p.state = 'refused'; p.title = PRIVATE_WORDS.title; drawChrome();
        status(p, 'refused', err.message === PRIVATE_WORDS.title ? PRIVATE_WORDS.title : err.message, err.message === PRIVATE_WORDS.title ? h('p', { class: 'small' }, PRIVATE_WORDS.line) : null);
        return;
      }
      p.state = 'error';
      if (err instanceof SignInNeeded) { status(p, 'error', 'Your sign-in has run out. Sign in again (the account menu) to open your private worlds.'); return; }
      if (err instanceof PrivateWorldError && ['too-big', 'unreadable', 'changed', 'signin'].includes(err.code)) { status(p, 'refused', err.message); return; }
      status(p, 'error', err?.message || "Couldn't open this world.", button('Try again', () => reload(tab.id)));
    }
  }

  // A private tile (part E1; claude/blocks-private-worlds-stage2e-notes.md, E-1 to E-13; PW8): an ing.dasl.masl record in
  // one of Raku's own private spaces (a private world's, PW13, or a private tile's own, E2), run from its own files in
  // the space through the same loading server and sandbox as any tile. Who may open it as a private world: the builder
  // (any account signed in on this browser), then each signed-in account that may read friends' spaces of this type
  // (the current one first) with a space credential; nobody added: "This tile is private" (PW9, E-13). The tab: the
  // tile's own name and icon, its at:space/… address, a note at the bottom (E-2); no Post, no Keep, no Save as a file
  // (E-4: p.keep and p.saveSource stay empty); its record saves are refused (E-3) and its ways aren't hosted (E-5).
  async function openPrivateTile(p, tab, target) {
    const mine = p.attempt;
    const alive = () => mine === p.attempt;
    p.title = PRIVATE_TILE_WORDS.tab;
    p.shownAddress = target.uri;
    p.state = 'finding';
    drawChrome();
    status(p, 'loading', PRIVATE_TILE_WORDS.opening);
    const refuse = (line = PRIVATE_TILE_WORDS.line) => {
      p.state = 'refused'; p.title = PRIVATE_TILE_WORDS.title; drawChrome();
      status(p, 'refused', PRIVATE_TILE_WORDS.title, h('p', { class: 'small' }, line));
    };
    try {
      if (await moderation.isAccountHidden(target.authority)) {
        if (!alive()) return;
        p.state = 'hidden'; p.title = 'Not shown'; drawChrome();
        status(p, 'hidden', "This tile isn't shown in Raku.", h('a', { href: TAKEDOWNS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'Reporting and takedowns ↗'));
        return;
      }
      let loaded = null, reader = null;
      const builder = auth.list().find((a) => a.did === target.authority);
      if (builder) {
        loaded = await readPrivateTile({ auth, did: builder.did, target });
        reader = builder;
      } else {
        const cur = auth.current();
        const signedIn = [cur, ...auth.list().filter((a) => a.did !== cur?.did)].filter(Boolean);
        const readers = signedIn.filter((a) => !!auth.coversFriendSpace && auth.coversFriendSpace(a.did, target.spaceType));
        if (!readers.length) { if (!alive()) return; refuse(signedIn.length ? PRIVATE_TILE_WORDS.signin : PRIVATE_TILE_WORDS.line); return; }
        for (const a of readers) {
          const friend = await friendCalls({ auth, did: a.did, target });
          try {
            loaded = await readPrivateTile({ auth, did: a.did, target, friend });
            reader = a;
            break;
          } catch (err) {
            friend.forget();
            if (err instanceof PrivateTileError && err.code === 'private') continue;      // (not added with this account)
            throw err;
          }
        }
        if (!alive()) return;
        if (!loaded) { refuse(); return; }
        console.info('[raku] opened a private tile shared with', `@${reader.handle}`, target.uri);
      }
      if (!alive()) return;
      const d = loaded.d;
      const builderHandle = loaded.own ? builder.handle : await resolver.checkedHandle(target.authority).catch(() => null);
      if (!alive()) return;
      p.title = d.name;
      p.keep = null;
      // where its file said it came from (E2-3: "not verified"), its account's handle when it can be checked
      const sf = savedFromOf(loaded.value);
      const fromHandle = sf ? await resolver.checkedHandle(sf.did).catch(() => null) : null;
      if (!alive()) return;
      p.spaceTile = { getBlob: loaded.getBlob, by: builderHandle ? `@${builderHandle}` : target.authority, target,
        from: sf ? (fromHandle ? `@${fromHandle}` : sf.did) : null };
      drawChrome();
      const verdict = sizeVerdict(d.declaredBytes);
      if (verdict === 'refuse') {
        p.state = 'error';
        status(p, 'refused', `This tile is too large to open here (${formatBytes(d.declaredBytes)}). Raku opens tiles up to ${formatBytes(LIMITS.maxBytes)}.`);
        return;
      }
      if (verdict === 'ask' && !largeOk.has(target.uri)) {
        p.state = 'asking';
        status(p, 'ask', `This tile is large (${formatBytes(d.declaredBytes)}). Open anyway?`,
          button('Open anyway', () => { largeOk.add(target.uri); startTile(p, tab, target.uri, target.authority, null, d); }, 'primary'),
          button('Not now', () => (tabs.canBack(tab.id) ? tabs.back(tab.id) : tabs.go(tab.id, null))));
        return;
      }
      startTile(p, tab, target.uri, target.authority, null, d);
      // "Shared with me" for tiles (E2-7): a friend's open of a tile from its own space; found again rather than written
      // twice; never holds the tile back. (rememberSharedTile skips the maker and a tile in a world's space.)
      if (!loaded.own) {
        rememberSharedTile({ auth, did: reader.did, target, name: d.name, newKey: newWorldKey, indexKnown: privateTileIndexKnown })
          .then((r) => { if (r !== 'skipped') console.info(`[raku] shared with me (tile): ${r}`, target.uri); })
          .catch((err) => console.warn('[raku] the tile opened, but it couldn’t be added to Shared with me', err));
      }
    } catch (err) {
      if (!alive()) return;
      if (err instanceof PrivateTileError && err.code === 'private') { refuse(err.message === PRIVATE_TILE_WORDS.title ? PRIVATE_TILE_WORDS.line : err.message); return; }
      p.state = 'error';
      if (err instanceof SignInNeeded) { status(p, 'error', 'Your sign-in has run out. Sign in again (the account menu) to open your private tiles.'); return; }
      if (err instanceof PrivateTileError && ['too-big', 'unreadable', 'changed', 'signin'].includes(err.code)) { status(p, 'refused', err.message); return; }
      status(p, 'error', err?.message || "Couldn't open this tile.", button('Try again', () => reload(tab.id)));
    }
  }
  // What a private tile may not ask of Raku this round (E-3, E-5): saving records (a game's, or a block world's: a public
  // record coming from a private tile would show that it exists) and ways. Refused plainly, said once per visit; true when
  // the message was answered here.
  function fromPrivateTile(pane, d) {
    const once = (words) => { if (pane.spaceTile.said !== words) { pane.spaceTile.said = words; say(words); } };
    const saving = readSaveMessage(d);
    if (saving) {
      if (saving.kind !== 'open' && saving.id) sendGame(pane, resultMessage(saving.id, { ok: false, error: 'not-allowed' }));
      once(PRIVATE_TILE_WORDS.noSaves);
      return true;
    }
    const blocks = readBlocksMessage(d);
    if (blocks && blocks.kind === 'world-saved') { once(PRIVATE_TILE_WORDS.noSaves); return true; }
    if (d.action === WAY_UP) {
      if (pane.panel) { pane.panel.log({ dir: 'page', from: 'tile', to: 'Raku', kind: 'ways', note: PRIVATE_TILE_WORDS.noWays }); pane.panel.button.hidden = false; }
      once(PRIVATE_TILE_WORDS.noWays);
      return true;
    }
    return false;
  }

  // Saving a tile's state (save-state.js): every hello is answered with a start, carrying the state only to the first
  // hello in a tab that was opened with some (for that same address), null otherwise; a tile whose move failed gets null
  // and the tab says "This tile started over." A tile file's saved state (rung 2) comes the same way, with its own line
  // (the entry's note). The answer to Raku's question settles it (only from the tile asked).
  function fromState(pane, st, tabId = null) {
    if (!pane.frame) return;
    if (st.type === 'hello') {
      pane.stateHello = true;
      const tab = tabId ? tabs.list.find((t) => t.id === tabId) : null;
      let entry = tab ? stateHost.take(tabId) : null;
      if (entry && entry.uri !== current(tab)) entry = null;
      // A game Raku remembers (SC33): what this browser kept, and no note (nothing is lost when the tab closes).
      if (declaredPlay.stateHello(pane, entry && entry.data !== undefined ? entry.data : null)) return;
      pane.frame.contentWindow.postMessage(startMessage(entry && entry.data !== undefined ? entry.data : null), '*');
      if (entry) stateNote(pane, entry.note || (entry.over ? 'over' : 'moved'));
      return;
    }
    if (st.type === 'state') stateHost.answer(st, pane);
    if (st.type === 'keep') declaredPlay.keepState(pane, st.data);
  }
  // The tab's line about it (SS4, SS7): a note at the bottom of the tile, as Raku's other notes, with ×.
  function stateNote(p, kind) {
    for (const old of p.el.querySelectorAll(':scope > .save-state-hint')) old.remove();
    const hint = h('div', { class: 'table-hint save-state-hint', role: 'status', 'data-kind': kind },
      icon('info', 16), h('span', {}, SAVE_STATE_WORDS[kind]),
      h('button', { type: 'button', class: 'table-hint-x', 'aria-label': 'Hide this note', title: 'Hide this note', onclick: () => hint.remove() }, icon('close', 14)));
    p.el.append(hint);
  }

  // Messages from ordinary tiles (tiles-protocol-up-…): logged on their tab's panel. Raku doesn't answer
  // other protocols yet; the panel just shows what was asked. (A renderer's are answered: fromRenderer; a tile with
  // ways has its way messages answered: fromWayTile; a block-building tile's: blocks.js.)
  addEventListener('message', (e) => {
    const d = e.data;
    if (!d || typeof d.action !== 'string' || !d.action.startsWith('tiles-protocol-up-')) return;
    // The tile playing in a tile post (Play here): its way messages, and a game's, as a tab's (PG1: the character and,
    // for a game at its own address, saving); nothing logged (a post has no Messages panel).
    // A seamless patch in an article (round 2): its ready and its height, nothing else.
    for (const s of seams) if (s.frame && s.frame.contentWindow === e.source) { fromPatchView(s, d); return; }
    if (playing && playing.frame && playing.frame.contentWindow === e.source) {
      const pane = playing;
      if (pane.patchView) { fromPatchView(pane, d); return; }   // a webquilt patch showing itself (VP5)
      const st = readStateMessage(d);
      if (st) { fromState(pane, st); return; }
      if (pane.renderer) { fromRenderer(pane, d); return; }     // a song post's Tracks (PB1)
      if (pane.ways && d.action === WAY_UP) { fromWayPost(pane, d); return; }
      // A block-building tile (Thunderbird Blocks, R1 and R2): its hello answered with who Raku is; none of its
      // messages logged.
      const blocks = readBlocksMessage(d);
      if (blocks) { fromBlocks(pane, blocks); return; }
      const saving = readSaveMessage(d);
      if (saving) { fromGameSave(pane, saving); return; }
      const game = readSpriteGameMessage(d);
      if (game) fromSpriteGame(pane, game);
      return;
    }
    for (const [id, pane] of panes) {
      if (!pane.frame || pane.frame.contentWindow !== e.source) continue;
      if (pane.spaceTile && fromPrivateTile(pane, d)) return;
      // Saving a tile's state: answered, never logged on the Messages panel.
      const st = readStateMessage(d);
      if (st) { fromState(pane, st, id); return; }
      if (pane.renderer) { fromRenderer(pane, d); return; }
      if (pane.ways && d.action === WAY_UP) { fromWayTile(pane, id, d); return; }
      // A block-building tile (Thunderbird Blocks, R1 and R2): its hello answered with who Raku is; none of its
      // messages logged.
      const blocks = readBlocksMessage(d);
      if (blocks) { fromBlocks(pane, blocks); return; }
      // The rooms' `live` envelope (a live tile's copies talking: rooms-live-tiles-plan.md): only a room answers it; in
      // a tab the tile plays alone, so it isn't logged (Thunderbird Blocks' version 8 says its live hello before its
      // blocks hello, so the Messages pill would show on every world).
      if (d.action === LIVE_UP_ACTION) return;
      // A game saving a record (CJ2-5): answered, whichever tile asks (only its own game's tile is allowed).
      const saving = readSaveMessage(d);
      if (saving && pane.frame) { fromGameSave(pane, saving); return; }
      // A game asking for a character (sprite games, SG7): any tile that says the hello.
      const game = readSpriteGameMessage(d);
      if (game && pane.frame) { fromSpriteGame(pane, game); return; }
      if (!pane.panel) continue;
      // (a game's data-channel handshake isn't a request: once it has said hello, it isn't logged either)
      if (d.action === READY && pane.spriteGame) return;
      pane.onlyReady = d.action === READY && pane.onlyReady !== false;
      const what = d.action.slice('tiles-protocol-up-'.length);
      const kind = d.payload && typeof d.payload === 'object' && typeof d.payload.kind === 'string' ? `${what} · ${d.payload.kind}` : what;
      pane.panel.log({ dir: 'page', from: 'tile', to: 'Raku', kind: kind.slice(0, 80), note: "Raku doesn't answer this yet" });
      pane.panel.button.hidden = false;
      return;
    }
  });

  // A private tile's icon (E-2): from its space, checked against its CID (private-tiles.js privateTileIcon).
  async function loadPrivateIcon(p, spaceTile, manifest, alive) {
    const bytes = await privateTileIcon({ getBlob: spaceTile.getBlob, manifest });
    const type = bytes && sniffPicture(bytes);
    if (!type || !alive()) return;
    p.icon = URL.createObjectURL(new Blob([bytes], { type }));
    drawChrome();
  }

  async function loadIcon(p, did, pds, manifest, alive) {
    const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
    const entry = icons.length ? manifest.resources?.[icons[0].src] : null;
    const cid = blobCidOf(entry);
    if (!cid) return;
    try {
      const buf = await files.get(pds, did, cid, { left: 512 * 1024 });
      const type = buf && sniffPicture(new Uint8Array(buf));
      if (!type || !alive()) return;
      p.icon = URL.createObjectURL(new Blob([buf], { type }));
      drawChrome();
    } catch { /* no icon: the dot stays */ }
  }

  // ---------- the first screen ----------
  function drawFirstScreen(p, tab) {
    const grid = h('div', { class: 'cards picks' });
    const box = h('div', { class: 'first' },
      h('h1', {}, SITE.name, SITE.lab ? h('span', { class: 'lab' }, ' (lab)') : null),
      h('p', { class: 'lede' }, 'A browser for web tiles. Paste a tile\'s address or someone\'s handle above, or start with one of these.'),
      grid);
    p.el.append(box);
    for (const uri of PICKS) grid.append(pickCard(uri, tab));
    box.append(h('div', { class: 'first-discover' },
      h('button', { type: 'button', class: 'more', onclick: () => goDiscover() }, icon('compass', 16), 'Discover more tiles'),
      h('span', { class: 'small-lede' }, 'Search, and new tiles from the accounts you keep.')));
    drawNewsRow(p, tab, box);
    // "Tables and rooms" (RR5, owner's wording): the tables, then the Rooms card.
    const tables = h('div', { class: 'cards tables' });
    box.append(h('h2', {}, 'Tables and rooms'), h('p', { class: 'small-lede' }, 'Groups of tiles that play together, and rooms for meeting up.'), tables);
    for (const t of Object.values(TABLES)) tables.append(tableCard(t, tab));
    tables.append(roomsCard(tab));
    drawShelfTeaser(pageContext(p, tab), box);
    box.append(h('p', { class: 'small first-about' }, 'Tiles run in their own sealed frames, loaded from their authors\' own accounts. Raku has no sign-in for browsing. ',
      h('button', { type: 'button', class: 'linkish', onclick: () => tabs.go(tab.id, ABOUT_URI) }, 'About Raku: what it keeps, who it talks to \u2192')));
  }

  // The first screen's Tile news row (step 6b, Q85): the latest three posts from the Web Tiles feed, each opening
  // Tile news on Discover; More does too. Hidden when the feed can't be read or is empty.
  function drawNewsRow(p, tab, box) {
    if (!discover.feed) return;
    const mine = p.attempt;
    // NR1, NR2 (claude/raku-baked-picks-plan.md): the row holds its place from the start: three faint placeholders the
    // size of real items, replaced by the posts, or by a quiet line when the feed fails or has none. Nothing below moves.
    const placeholder = () => h('div', { class: 'news-item news-placeholder', 'aria-hidden': 'true' },
      h('span', { class: 'news-av' }),
      h('span', { class: 'news-words' }, h('span', { class: 'news-who' }, h('span', { class: 'news-ph' })),
        h('span', { class: 'news-text' }, h('span', { class: 'news-ph' }), h('span', { class: 'news-ph short' }))));
    const list = h('div', { class: 'news-row', 'aria-busy': 'true' }, placeholder(), placeholder(), placeholder());
    const part = h('section', { class: 'first-news' },
      h('div', { class: 'first-news-head' }, h('h2', {}, 'Tile news'),
        h('button', { type: 'button', class: 'linkish', onclick: () => tabs.go(tab.id, discoverUri('news')) }, 'More')),
      list);
    box.append(part);
    const nothing = () => {
      list.style.minHeight = `${list.getBoundingClientRect().height}px`;   // the line keeps the placeholders' space (exactly)
      list.replaceChildren(h('p', { class: 'news-none' }, 'No tile news just now.'));
      list.removeAttribute('aria-busy');
    };
    discover.news().then((r) => {
      if (mine !== p.attempt) return;
      // one item per thread, as on Discover (Q123)
      const items = groupThreads(r.items).added.slice(0, 3).map((g) => g.item);
      if (!items.length) { nothing(); return; }
      list.replaceChildren(...items.map((it) => {
        const a = it.post.author;
        const reply = !!(it.context || it.post.replyTo);
        return h('button', { type: 'button', class: 'news-item', onclick: () => tabs.go(tab.id, discoverUri('news')) },
          h('span', { class: 'news-av' }, a.avatar ? h('img', { src: a.avatar, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }) : null),
          h('span', { class: 'news-words' },
            h('span', { class: 'news-who' }, a.displayName || (a.handle ? `@${a.handle}` : 'Someone'),
              reply ? h('span', { class: 'news-reply' }, 'reply') : null),
            h('span', { class: 'news-text' }, (it.post.text || '').split('\n')[0].slice(0, 140) || (it.post.tile ? 'A web tile' : 'A post'))));
      }));
      list.removeAttribute('aria-busy');
    }).catch(() => { if (mine === p.attempt) nothing(); });   // the feed couldn't be read just now
  }

  function tableCard(t, tab) {
    const card = kit.tileCard({ name: t.name, description: t.blurb, onOpen: () => tabs.go(tab.id, tableUri(t.id)), onOpenNew: () => openNew(tableUri(t.id)) });
    (async () => {
      const [did, , rkey] = t.player.uri.replace(/^at:\/\//, '').split('/');
      const [rec, acct] = await Promise.all([resolver.tileRecord(did, rkey), resolver.account(did)]);
      const d = describeTile(rec);
      if (d.ok) card.picture({ pds: acct.pds, did, cid: bannerCid(d.manifest) });
    })().catch(() => { /* the card stays without a picture */ });
    return card.el;
  }

  // The Rooms card (RR5): opens a room tab with the join screen; its picture is the house tile's banner.
  function roomsCard(tab) {
    const card = kit.tileCard({ name: ROOMS.name, description: ROOMS.blurb, onOpen: () => goRooms(tab), onOpenNew: () => goRooms(tab, { inNew: true }) });
    card.el.classList.add('rooms-card');
    (async () => {
      const [did, , rkey] = ROOMS.house.uri.replace(/^at:\/\//, '').split('/');
      const [rec, acct] = await Promise.all([resolver.tileRecord(did, rkey), resolver.account(did)]);
      const d = describeTile(rec);
      if (d.ok) card.picture({ pds: acct.pds, did, cid: bannerCid(d.manifest) });
    })().catch(() => { /* the card stays without a picture */ });
    return card.el;
  }

  function pickCard(uri, tab) {
    const parsed = parseAddress(uri);
    const pickTable = parsed.ok && parsed.actor.startsWith('did:') ? tableForTile(parsed.actor, parsed.rkey) : null;
    const target = pickTable ? tableUri(pickTable.id) : parsed.ok && parsed.actor.startsWith('did:') && isRoomHouse(parsed.actor, parsed.rkey) ? ROOM_URI : uri;
    // Baked picks (claude/raku-baked-picks-plan.md, BP1): a pick baked into Raku draws its whole card at once from
    // Raku's own files; the checks below then run quietly and only change the card if something changed since the
    // bake. A pick with no baked copy waits for them, as before.
    const baked = bakedPick(uri);
    const card = kit.tileCard({ name: baked ? baked.name : '…', description: baked?.description || '', by: baked?.handle || '',
      onOpen: () => tabs.go(tab.id, target), onOpenNew: () => openNew(target), prepare: parsed.ok && target === uri ? uri : null });
    if (baked?.banner) card.picture({ url: bakedPictureUrl(baked), fallback: { url: appmosphereCopy(baked.did, baked.banner.cid), cid: baked.banner.cid } });
    (async () => {
      if (!parsed.ok) throw new Error('bad pick');
      const did = await resolver.didFor(parsed.actor);
      if (await moderation.isHidden(did, parsed.rkey)) { card.el.remove(); return; }
      const [rec, acct] = await Promise.all([resolver.tileRecord(did, parsed.rkey), resolver.account(did)]);
      const d = describeTile(rec);
      if (!d.ok) throw new Error(d.reason);
      card.set({ name: d.name, description: d.description });
      // the banner from appmosphe.re's copy (one fast server; the picks are the same for everyone, so this reveals
      // nothing), else from the author's own server as before (Q128, Q129); a baked pick keeps its own copy unless
      // the banner changed since the bake
      const cid = bannerCid(d.manifest);
      if (!baked || cid !== (baked.banner?.cid || null)) card.picture({ url: appmosphereCopy(did, cid), fallback: { pds: acct.pds, did, cid } }, { replace: !!baked });
      // a baked handle stays unless a different one checks out now
      resolver.checkedHandle(did).then((hd) => { if (!baked || hd) card.set({ by: hd || '' }); });
    })().catch(() => { if (!baked) card.set({ name: "Couldn't load this pick", greyed: true }); });   // a baked card stays as baked
    return card.el;
  }

  // ---------- drawing the chrome ----------
  // Rooms step 4 (RR28): a room tab in a call shows the call's marker instead of its dot. Its own small target: a click
  // folds or unfolds the call bar and leaves you on the tab you're on (the rest of the tab brings the room forward).
  function roomMarker(tab, { sheetRow = false } = {}) {
    const e = rooms.inCall(tab.id);
    if (!e) return null;
    if (sheetRow) return e.sheetMarker;
    e.marker.onclick = (ev) => {
      if (tab.id === tabs.active.id) return;            // the room is in front: its controls are right there
      ev.stopPropagation();
      e.bar.toggle();
    };
    e.marker.title = `${e.marker.getAttribute('aria-label') || 'In a room'}. Click to ${e.bar.folded ? 'show' : 'fold'} the call bar.`;
    return e.marker;
  }
  function tabButton(tab) {
    const p = paneFor(tab);
    const on = tab.id === tabs.active.id;
    const mark = roomMarker(tab) || (p.icon ? h('img', { class: 'tab-icon', src: p.icon, alt: '' }) : h('span', { class: 'tab-dot', 'data-state': p.state }));
    const close = h('span', { class: 'tab-x', role: 'button', 'aria-label': `Close ${p.title}`, title: 'Close tab',
      onclick: (ev) => { ev.stopPropagation(); tabs.close(tab.id); } }, icon('close', 14));
    const b = h('div', { class: `tab${on ? ' on' : ''}`, role: 'tab', tabindex: '0', 'aria-selected': on ? 'true' : 'false', title: p.title,
      onclick: () => tabs.activate(tab.id),
      onauxclick: (ev) => { if (ev.button === 1) tabs.close(tab.id); },
      onkeydown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); tabs.activate(tab.id); } } },
    mark, h('span', { class: 'tab-title' }, p.title),
    p.mark ? h('span', { class: 'tab-signal', title: p.mark.title, 'aria-label': p.mark.title }, '●') : null, close);
    if (p.mark) { b.classList.add('signal'); b.title = `${p.title}: ${p.mark.title}`; }
    return b;
  }

  function drawSheet() {
    sheetList.replaceChildren(...tabs.list.map((tab) => {
      const p = paneFor(tab);
      const on = tab.id === tabs.active.id;
      return h('li', { class: on ? 'on' : '' },
        h('button', { type: 'button', class: 'sheet-tab', onclick: () => { tabs.activate(tab.id); toggleSheet(false); } },
          roomMarker(tab, { sheetRow: true }) || (p.icon ? h('img', { class: 'tab-icon', src: p.icon, alt: '' }) : h('span', { class: 'tab-dot', 'data-state': p.state })),
          h('span', { class: 'tab-title' }, p.title),
          p.mark ? h('span', { class: 'tab-signal', title: p.mark.title, 'aria-label': p.mark.title }, '●') : null),
        h('button', { type: 'button', class: 'sheet-x', 'aria-label': `Close ${p.title}`, onclick: () => { tabs.close(tab.id); drawSheet(); } }, icon('close', 18)));
    }));
  }

  function drawChrome() {
    showExpanded();
    showCall();
    strip.replaceChildren(...tabs.list.map(tabButton));
    const tab = tabs.active;
    const p = paneFor(tab);
    if (document.activeElement !== input) input.value = p.shownAddress || '';
    backBtn.disabled = backTool.disabled = !tabs.canBack(tab.id);
    fwdBtn.disabled = fwdTool.disabled = !tabs.canForward(tab.id);
    reloadBtn.disabled = reloadTool.disabled = !current(tab);
    const k = p.keep;
    starBtn.hidden = !k;
    const song = p.record?.song;
    const wo = p.worldOpen && p.worldOpen.uri && !p.worldOpen.byTile ? p.worldOpen : null;
    postBtn.hidden = wo ? (!!wo.private || !canPostTile(wo.did, auth.list()))
      : !((k && k.kind === 'tile' && canPostTile(k.did, auth.list())) || (song && song.playable && canPostTile(song.did, auth.list())));
    const postWhat = wo ? 'this world' : song && !k ? (song.video ? 'this video' : 'this song') : 'this tile';
    postBtn.title = postBtn.ariaLabel = `Post ${postWhat} to Tile posts`;
    postBtn.setAttribute('aria-label', `Post ${postWhat} to Tile posts`);
    saveFileBtn.hidden = !p.saveSource && !p.saveFile && !tableSaves(p);
    const saveWhat = tableSaves(p) ? DAISY_SAVE_WORDS.title : SAVE_FILE_WORDS.title;
    if (saveFileBtn.title !== saveWhat) { saveFileBtn.title = saveWhat; saveFileBtn.setAttribute('aria-label', saveWhat); }
    if (!saveBox.hidden && (saveFileBtn.hidden || saveBoxPane !== p)) toggleSaveBox(false);
    const words = badgeWords(p.badge);
    checkBtn.hidden = !words;
    form.classList.toggle('has-check', !!words);
    if (words) { checkBtn.title = words.title; checkBtn.setAttribute('aria-label', `${words.title}: what this means`); }
    if (!checkPanel.hidden && (!words || checkPanel.dataset.title !== words.title)) toggleCheck(false);
    openIn.hidden = !p.record;
    if (!p.record && !openInMenu.hidden) toggleOpenIn(false);
    if (k) {
      const kept = k.kind === 'tile' ? shelf.hasTile(k.did, k.rkey) : shelf.hasAccount(k.did);
      const what = k.kind === 'tile' ? 'this tile' : 'this account';
      starBtn.replaceChildren(icon(kept ? 'star-filled' : 'star', 18));
      starBtn.classList.toggle('kept', kept);
      starBtn.setAttribute('aria-pressed', kept ? 'true' : 'false');
      starBtn.title = kept ? `Remove ${what} from your shelf` : `Keep ${what} on your shelf`;
      starBtn.setAttribute('aria-label', starBtn.title);
    }
    const onShelf = current(tab) === SHELF_URI;
    shelfBtn.classList.toggle('on', onShelf);
    shelfTool.classList.toggle('on', onShelf);
    const onDisc = onDiscover(current(tab));
    discoverBtn.classList.toggle('on', onDisc);
    discoverTool.classList.toggle('on', onDisc);
    newTabBtn.disabled = tabs.full;
    countBtn.firstChild.textContent = String(tabs.list.length);
    // A pane coming to the front or going behind tells its page (step 5b: Daisy's lounge counts you as "here"
    // only while its tab is in front).
    for (const [id, pane] of panes) {
      const on = id === tab.id;
      if (pane.el.classList.contains('front') !== on) { pane.el.classList.toggle('front', on); pane.el.dispatchEvent(new CustomEvent('raku:front', { detail: on })); }
    }
    document.title = current(tab) ? `${p.title} · ${SITE.name}${SITE.lab ? ' (lab)' : ''}` : `${SITE.name}${SITE.lab ? ' (lab)' : ''}`;
    if (!sheet.hidden) drawSheet();
    drawIcon();
  }

  // Raku's browser icon: a turquoise pip while any tab has a quiet mark (step 5b-2, owner: the pip only, no
  // change to the title).
  let iconMarked = null;
  function drawIcon() {
    const marked = [...panes.values()].some((x) => x.mark);
    countBtn.classList.toggle('signal', marked);                 // on a phone: the tab count shows it too
    if (marked === iconMarked) return;
    iconMarked = marked;
    // every icon link (favicon.ico, the PNG and the SVG, Oct 22), so the pip shows whichever one the browser uses;
    // each goes back to its own picture when the mark goes
    for (const link of document.querySelectorAll('link[rel="icon"]')) {
      if (!link.dataset.own) link.dataset.own = link.getAttribute('href');
      link.href = marked ? ICON_WITH_PIP : link.dataset.own;
    }
  }

  function sync() {
    for (const id of [...panes.keys()]) {
      if (!tabs.list.some((t) => t.id === id)) { const p = panes.get(id); clearPane(p); p.el.remove(); panes.delete(id); stateHost.drop(id); }
    }
    for (const tab of tabs.list) show(tab);
    drawChrome();
    const hash = tabs.toHash();
    if (loc.hash !== hash) { try { hist.replaceState(null, '', hash); } catch { /* fine */ } }
  }

  tabs.onChange((what) => {
    if (what?.type === 'reload') { const p = panes.get(what.id); if (p) { p.uri = undefined; p.freshRecord = true; } }
    sync();
  });
  // When the shelf changes (the star, Import, another Raku tab), redraw the panes that show it, except
  // the one whose own card made the change (it already updated itself).
  shelf.onChange(({ source }) => {
    for (const tab of tabs.list) {
      const p = panes.get(tab.id);
      const uri = current(tab);
      if (!p || !(uri === SHELF_URI || uri === null)) continue;
      if (source === 'card' && tab.id === tabs.active.id) continue;
      p.uri = undefined;
      show(tab);
    }
    drawChrome();
  });
  // Raku opened from an invite link (#r=…, rooms step 1): a room tab with that room's join screen; Raku's address
  // then holds the tab (raku:room), never the code (RR2).
  const startInvite = roomInHash(loc.hash);
  if (startInvite) { sync(); rooms.takeInvite(startInvite); } else if (!tabs.fromHash(loc.hash)) sync();
  // Back from "Sign in in this tab instead" at a room's join screen: that room's join screen again.
  if (pendingReturn && pendingReturn.kind === 'room') { const r = pendingReturn; pendingReturn = null; if (r.code) rooms.takeInvite({ room: r.code, hostKey: null }); }
  // Back from signing in in this tab to heart a post (HT6, HT14): give the heart, if the sign-in allows hearts.
  if (pendingReturn && pendingReturn.kind === 'heart') {
    const r = pendingReturn; pendingReturn = null;
    const a = auth.current();
    if (a && a.did && auth.coversHearts(a.did) && typeof r.uri === 'string' && typeof r.cid === 'string') {
      hearts.readYours(a.did).catch(() => null).finally(() => { if (!hearts.hearted(a.did, r.uri)) hearts.set(a.did, { uri: r.uri, cid: r.cid }, true).catch(() => say("Couldn't save your heart. Try again.")); });
    }
  }
  // Back from signing in in this tab to vote (PP5): the tab is back on the article; the vote is cast when its poll draws
  // again (quilt-page.js claims it), if the sign-in allows votes.
  if (pendingReturn && pendingReturn.kind === 'vote') {
    const r = pendingReturn; pendingReturn = null;
    const a = auth.current();
    if (a && a.did && auth.coversVotes(a.did) && r.vote && typeof r.vote === 'object') votes.keepAfterSignIn(r.vote);
  }
  // Back from signing in in this tab to comment (CM3): the tab is back on the post's page; post the kept words, if the
  // sign-in allows comments (shown at once, as from the box).
  if (pendingReturn && pendingReturn.kind === 'comment') {
    const r = pendingReturn; pendingReturn = null;
    const a = auth.current();
    if (a && a.did && auth.coversComments(a.did) && typeof r.uri === 'string' && typeof r.cid === 'string' && typeof r.text === 'string' && r.text.trim()) {
      comments.post(a.did, { uri: r.uri, cid: r.cid }, r.text).catch(() => say("Couldn't post your comment. Try again."));
    }
  }
  if (returned) say(returned.did && auth.current() ? `Signed in as @${auth.current().handle}.` : "Sign-in didn't finish. Try again.");
  // Tile files: Ctrl+O (⌘O on a Mac), and a file dropped anywhere on Raku. While a file is dragged over Raku a cover goes
  // over the stage, so it can be dropped over a running tile too (a tile's own frame would otherwise take the drop).
  globalThis.addEventListener?.('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && String(ev.key).toLowerCase() === 'o') { ev.preventDefault(); pickTileFile(); }
  });
  let dragDepth = 0;
  const dropping = (on) => root.classList.toggle('dropping-file', on);
  root.addEventListener('dragenter', (ev) => { if (!draggingFiles(ev.dataTransfer)) return; ev.preventDefault(); dragDepth++; dropping(true); });
  root.addEventListener('dragover', (ev) => { if (!draggingFiles(ev.dataTransfer)) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; });
  root.addEventListener('dragleave', () => { if (dragDepth > 0 && --dragDepth === 0) dropping(false); });
  root.addEventListener('drop', (ev) => {
    if (!draggingFiles(ev.dataTransfer)) return;
    ev.preventDefault();
    dragDepth = 0; dropping(false);
    const f = ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (f) openTileFile(f);
  });
  globalThis.addEventListener?.('hashchange', () => {
    const inv = roomInHash(loc.hash);
    if (inv) { hist.replaceState(null, '', tabs.toHash()); rooms.takeInvite(inv); return; }
    if (loc.hash !== tabs.toHash()) tabs.fromHash(loc.hash);
  });
  // The lab's summary for copying from the console (src/lab.js): copy(rakuLab.summary()).
  // The latest renderer that asked for pieces (a video), not just the latest opened.
  if (lab.on) globalThis.rakuLab = { summary: () => labAnswers.map((a) => a.pieceLog()).filter(Boolean).at(-1)?.summary() || 'Raku lab: no video pieces asked for yet in this window.' };
  // (for the checks and curious eyes: the table in the front tab, if any; the rooms)
  return { tabs, openNew, say, menu, showUpdate, rooms, openTileFile, saveTileFile, get table() { return paneFor(tabs.active).table; } };
}
