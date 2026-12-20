// Webquilt posts (claude/raku-webquilt-reader-plan.md, WQ1 to WQ11): the address rules, the records read into what
// Raku draws (never the stored html or css), facets, patches, photos, and finding a post by its web address.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTarget, opensHere } from '../src/address.js';
import { createTabs } from '../src/tabs.js';
import { WEBQUILT, ARTICLE_TILES, pageCsp } from '../src/config.js';
import { createAutoplaySetting } from '../src/play-here.js';
import { ARTICLE_LINE } from '../src/about-page.js';
import { readQuilt, quiltBlocks, quiltSegments, quiltPatch, photoChoice, sitesLink, findByPath, siteAddress, quiltDate, quiltTabTitle, blobOf, canPlayHere, embedHeight, webTileOf, patchIconCid, canShowItself, viewPictures, viewInit, viewMedia,
  seamless, readSize, seamHeight, rakuTheme, manifestHeight, createSeamPool } from '../src/webquilt.js';
import { findDocument, sendPictures } from '../src/quilt-page.js';
import { rawCid } from '../src/tables/pinned.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/webquilt/${name}`, import.meta.url), 'utf8'));
const source = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const MINE = fixture('quilt-post.json');
const WELCOME = fixture('welcome-post.json');
const NOTE = fixture('note.json');
const REPLY = fixture('reply.json');
const PATCHES = fixture('patches.json');
const PUBS = fixture('publications.json');
const ME = 'did:plc:joer5rzmwgec3dkr4srfmq45';
const CHUCK = 'did:plc:nryyzbff6hqgwnlfjycj4vk3';
const split = (rec) => { const [, did, collection, rkey] = rec.uri.match(/^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/); return { did, collection, rkey }; };
const read = (rec) => readQuilt(rec, split(rec));
const MARK = 'MARKER-never-drawn-7f3a';

// ---------- addresses (WQ3, WQ4) ----------

test('a webquilt document, note or reply opens in its own tab (quilt-post)', () => {
  const r = parseTarget(MINE.uri);
  assert.deepEqual(r, { ok: true, kind: 'quilt-post', actor: ME, collection: 'site.standard.document', rkey: '3n4ybqahqmb52', uri: MINE.uri });
  assert.equal(opensHere(r), true);
  assert.equal(parseTarget('at://chuckdries.com/ing.webquilt.note/3n4w4r335cm3j').kind, 'quilt-post');
  assert.equal(parseTarget(REPLY.uri).kind, 'quilt-post');
  assert.equal(parseTarget(`https://pdsls.dev/${MINE.uri}`).kind, 'quilt-post', 'a PDSls link to the post');
  // other records keep the record message
  assert.equal(parseTarget(`at://${ME}/site.standard.publication/3n4yaltf4ronl`).kind, 'record');
  assert.equal(parseTarget(`at://${ME}/site.standard.document`).kind, 'collection');
  assert.equal(parseTarget(`at://${ME}/site.standard.document/bad key`).ok, false);
});

test('a sites.webquilting.net address opens the post, found by its path (quilt-link)', () => {
  const r = parseTarget('https://sites.webquilting.net/@thunderbirdwine.bsky.social/a-quilt-for-a-webquilt');
  assert.deepEqual(r, { ok: true, kind: 'quilt-link', actor: 'thunderbirdwine.bsky.social', path: '/a-quilt-for-a-webquilt',
    uri: 'https://sites.webquilting.net/@thunderbirdwine.bsky.social/a-quilt-for-a-webquilt' });
  assert.equal(opensHere(r), true);
  assert.equal(parseTarget('https://sites.webquilting.net/@chuckdries.com/welcome-to-webquilting/').path, '/welcome-to-webquilting');
  assert.deepEqual(sitesLink('https://SITES.webquilting.net/@a.b/x?y=1#z'), { actor: 'a.b', path: '/x' });
  for (const s of ['https://sites.webquilting.net/@chuckdries.com', 'https://sites.webquilting.net/@chuckdries.com/a/b',
    'http://sites.webquilting.net/@chuckdries.com/x', 'https://webquilting.net/@chuckdries.com/x', 'https://evil.example/@a.b/x']) {
    assert.equal(sitesLink(s), null, s);
  }
  assert.notEqual(parseTarget('https://sites.webquilting.net/@chuckdries.com').kind, 'quilt-link');
});

test('a webquilt tab survives a #t= link (and so a reload)', () => {
  const LINK = 'https://sites.webquilting.net/@chuckdries.com/welcome-to-webquilting';
  const tabs = createTabs({ max: 10 });
  tabs.fromHash(`#t=${encodeURIComponent(MINE.uri)},${encodeURIComponent(LINK)}&a=0`);
  assert.deepEqual(tabs.list.map((t) => t.history?.[t.at] ?? null), [MINE.uri, LINK]);
});

test('the tab title (WQ4)', () => {
  assert.equal(quiltTabTitle(read(MINE), 'thunderbirdwine.bsky.social'), 'A quilt for a webquilt');
  assert.equal(quiltTabTitle(read(NOTE), 'someone.bsky.social'), 'Note by @someone.bsky.social');
  assert.equal(quiltTabTitle(read(REPLY), ''), 'Reply by someone');
  assert.equal(quiltTabTitle(null), 'Webquilt post');
});

// ---------- records (WQ1, WQ2) ----------

test('reading the test post', () => {
  const q = read(MINE);
  assert.equal(q.kind, 'document');
  assert.equal(q.webquilt, true);
  assert.equal(q.title, 'A quilt for a webquilt');
  assert.equal(q.path, '/a-quilt-for-a-webquilt');
  assert.equal(q.site, PUBS.mine.uri);
  assert.equal(q.time, '2026-12-19T00:44:13.316Z');
  const nodes = quiltBlocks(q.blocks);
  assert.equal(nodes.length, 5, 'the empty paragraph is left out');
  assert.deepEqual(nodes.map((n) => n.t), ['patch', 'hr', 'patch', 'hr', 'patch']);
  assert.deepEqual(nodes[0].slots.caption, [{ t: 'p', segs: [{ text: 'A swatch from a quilt at the Kalamazoo Institute of Arts' }] }]);
});

test('a standard.site document made with something else is read as not webquilt (WQ1: its card)', () => {
  const leaflet = { uri: `at://${ME}/site.standard.document/3abc`, cid: 'x', value: { $type: 'site.standard.document', title: 'A Leaflet post', path: '/l',
    site: PUBS.mine.uri, publishedAt: '2026-01-02T00:00:00Z', content: { $type: 'pub.leaflet.content', pages: [] }, textContent: 'words' } };
  const q = read(leaflet);
  assert.equal(q.webquilt, false);
  assert.equal(q.title, 'A Leaflet post');
  assert.deepEqual(q.blocks, []);
  assert.equal(read({ ...leaflet, value: { ...leaflet.value, content: undefined } }).webquilt, false);
  // a note or reply without webquilt content isn't one
  assert.equal(readQuilt({ value: { content: { $type: 'other' } } }, { did: ME, collection: 'ing.webquilt.note', rkey: 'x' }), null);
  assert.equal(readQuilt({ value: {} }, { did: ME, collection: 'app.bsky.feed.post', rkey: 'x' }), null);
});

test("notes and replies (WQ2): a reply's root and parent, a quote's slot", () => {
  const n = read(NOTE);
  assert.equal(n.kind, 'note');
  assert.equal(n.time, '2026-12-18T04:47:55.184Z');
  const r = read(REPLY);
  assert.equal(r.kind, 'reply');
  assert.equal(r.parent, WELCOME.uri);
  assert.equal(r.root, WELCOME.uri);
  const nodes = quiltBlocks(r.blocks);
  assert.equal(nodes[0].t, 'quote');
  assert.deepEqual(nodes[0].kids, [{ t: 'p', segs: [{ text: "though I haven't actually tested that in production yet lol" }] }]);
  assert.equal(nodes.length, 3, 'the empty paragraph is left out');
  assert.match(nodes[1].segs[0].text, /<h1>HELLO WORLD<\/h1>/, 'markup in text stays text');
});

test("the welcome post: headings, bold and italic, overlapping bold + link, the Photo wave block", () => {
  const nodes = quiltBlocks(read(WELCOME).blocks);
  assert.equal(nodes.length, 18);
  assert.deepEqual(nodes[0].segs.slice(0, 3), [{ text: 'I have a ' }, { text: 'lot', italic: true }, { text: ' of documentation to write in the next few days, but for now, here\'s a glimpse into what\'s possible: my most recent photos as a nice animated wave. Read on to learn the basics of how things work around here.' }]);
  assert.equal(nodes[1].t, 'patch');
  assert.equal(nodes[1].align, 'full');
  assert.deepEqual(nodes[2], { t: 'h', level: 2, segs: [{ text: 'Content types' }] });
  const cli = nodes[10].segs;
  const wq = cli.findIndex((s) => s.text === 'wq ');
  assert.deepEqual(cli[wq], { text: 'wq ', bold: true, link: 'https://www.npmjs.com/package/@webquilting/cli' });
  assert.deepEqual(cli[wq + 1], { text: 'cli', link: 'https://www.npmjs.com/package/@webquilting/cli' });
  assert.equal(cli.map((s) => s.text).join(''), WELCOME.value.content.blocks[10].text, 'no text is lost or doubled');
});

// ---------- facets ----------

test('facets: UTF-8 byte ranges, every feature kind, bad ranges left out', () => {
  const t = 'Café ☕ bold link @who';
  const b = (s) => Buffer.byteLength(s);
  const at = (from, len) => ({ byteStart: b(t.slice(0, from)), byteEnd: b(t.slice(0, from + len)) });
  const f = (from, len, ...features) => ({ index: at(from, len), features: features.map(([k, x]) => ({ $type: `ing.webquilt.richtext.facet#${k}`, ...x })) });
  const segs = quiltSegments(t, [
    f(7, 4, ['bold'], ['italic']), f(12, 4, ['link', { uri: 'https://example.com/' }]), f(17, 4, ['mention', { did: ME }]),
    f(0, 4, ['strikethrough'], ['code']),
    { index: { byteStart: 4, byteEnd: 5 }, features: [{ $type: 'ing.webquilt.richtext.facet#bold' }] },   // inside "é"
    { index: { byteStart: 0, byteEnd: 999 }, features: [{ $type: 'ing.webquilt.richtext.facet#bold' }] }, // past the end
    f(0, 4, ['link', { uri: 'javascript:alert(1)' }]),                                                     // not a link Raku follows
  ]);
  assert.deepEqual(segs, [
    { text: 'Café', strike: true, code: true }, { text: ' ☕ ' }, { text: 'bold', bold: true, italic: true }, { text: ' ' },
    { text: 'link', link: 'https://example.com/' }, { text: ' ' }, { text: '@who', mention: ME },
  ]);
  assert.deepEqual(quiltSegments('plain', null), [{ text: 'plain' }]);
  assert.deepEqual(quiltSegments('', []), []);
});

// ---------- blocks ----------

test('every native block type in the lexicon (paragraph, heading, code, quote, list, list-item, horizontal-rule)', () => {
  const P = (text) => ({ type: 'paragraph', text });
  const nodes = quiltBlocks([
    { type: 'heading', text: 'Top', attrs: { level: 1 } }, { type: 'heading', text: 'Odd', attrs: { level: 9 } },
    { type: 'code', text: 'const a = 1;\n<b>x</b>' }, { type: 'horizontal-rule' },
    { type: 'list', attrs: { ordered: true }, slots: [{ name: 'items', blocks: [{ type: 'list-item', text: 'one' }, { type: 'list-item', text: 'two', slots: [{ name: 'children', blocks: [{ type: 'list', slots: [{ name: 'items', blocks: [{ type: 'list-item', text: 'two a' }] }] }] }] }] }] },
    { type: 'list', slots: [{ name: 'items', blocks: [P('loose')] }] },
    { type: 'callout-ish', text: 'an unknown type with text' }, { type: 'mystery', slots: [{ name: 'x', blocks: [P('inside')] }] }, { type: 'mystery' },
    P('   '), { text: 'no type' }, null, 'a string',
  ]);
  assert.deepEqual(nodes.map((n) => n.t), ['h', 'h', 'code', 'hr', 'list', 'list', 'p', 'quote', 'p']);
  assert.equal(nodes[0].level, 1);
  assert.equal(nodes[1].level, 2, 'a level out of range is 2');
  assert.equal(nodes[2].text, 'const a = 1;\n<b>x</b>');
  assert.equal(nodes[4].ordered, true);
  assert.equal(nodes[4].items.length, 2);
  assert.equal(nodes[4].items[1][1].t, 'list', 'a list inside a list item');
  assert.equal(nodes[5].ordered, false);
  assert.equal(nodes[7].plain, true);
});

test('limits: blocks in all, slots inside slots', () => {
  const many = Array.from({ length: 50 }, (_, i) => ({ type: 'paragraph', text: `p${i}` }));
  assert.equal(quiltBlocks(many, { ...WEBQUILT, maxBlocks: 10 }).length, 10);
  let deep = { type: 'paragraph', text: 'bottom' };
  for (let i = 0; i < 20; i++) deep = { type: 'quote', slots: [{ name: 'content', blocks: [deep] }] };
  const depth = (n) => (n && n.kids ? 1 + depth(n.kids[0]) : 0);
  assert.ok(depth(quiltBlocks([deep])[0]) <= WEBQUILT.maxDepth + 1);
});

// ---------- never the stored html or css (WQ11) ----------

test('the stored html and css never reach what Raku draws', () => {
  const rec = structuredClone(MINE);
  rec.value.content.css = `.x::after{content:"${MARK}"}`;
  rec.value.content.html = `<p>${MARK}</p>`;                    // (a string here, a blob in the real record: neither is read)
  rec.value.content.blocks.push({ type: 'paragraph', text: 'kept' });
  const q = read(rec);
  const drawn = JSON.stringify([q.title, q.blocks.length, quiltBlocks(q.blocks)]);
  assert.ok(!drawn.includes(MARK));
  assert.ok(!JSON.stringify(Object.entries(q).filter(([k]) => k !== 'blocks')).includes(MARK));
  // the page's code doesn't touch them or write markup
  for (const f of ['src/webquilt.js', 'src/quilt-page.js']) {
    const s = source(f).split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
    assert.ok(!/content\.(html|css)\b|\.html\b\s*[,)]|innerHTML|outerHTML|insertAdjacentHTML|srcdoc|<iframe|createElement\(['"]iframe/.test(s), `${f} draws no stored markup`);
  }
});

// ---------- patches (WQ5, WQ7) ----------

test('Image and Embed are told by author, name and settings (both versions of each)', () => {
  const [imgNode, , embNode] = quiltBlocks(read(MINE).blocks);
  const im = quiltPatch(imgNode, PATCHES.image);
  assert.equal(im.kind, 'image');
  assert.deepEqual(im.blob, { cid: 'bafkreiaxp5ezzf5fxyyumyzdtk3iyt4lrnfgl4xgxtngfdksi4meb7dmjm', mime: 'image/jpeg', size: 1910037 });
  assert.equal(im.width, 2400);
  assert.equal(im.caption.length, 1);
  const em = quiltPatch(embNode, PATCHES.embed);
  assert.deepEqual(em, { kind: 'embed', url: 'https://thunderbird.cafe/webtiles/station/', host: 'thunderbird.cafe', title: 'Thunderbird Café Station', caption: '',
    height: 640, playable: true });
  assert.equal(quiltPatch({ ...embNode, attrs: { url: 'https://google.com', title: 'google', height: 420 } }, PATCHES.embed).playable, false);
  const [old] = quiltBlocks(read(NOTE).blocks);
  assert.equal(quiltPatch(old, PATCHES.imageOld).kind, 'image', 'the older Image patch too');
  // someone else's "Image", a record that couldn't be read, settings that don't fit: the card
  const copy = { ...imgNode, patch: { ...imgNode.patch, did: CHUCK } };
  assert.deepEqual(quiltPatch(copy, PATCHES.image), { kind: 'unknown', name: 'Image', icon: '' });
  assert.deepEqual(quiltPatch(imgNode, null), { kind: 'unknown', name: '', icon: '' });
  assert.equal(quiltPatch({ ...imgNode, attrs: { image: { ref: { $link: 'nope' } } } }, PATCHES.image).kind, 'unknown');
  assert.equal(quiltPatch({ ...imgNode, attrs: { ...imgNode.attrs, image: { ...imgNode.attrs.image, mimeType: 'image/svg+xml' } } }, PATCHES.image).kind, 'unknown');
  assert.equal(quiltPatch({ ...embNode, attrs: { url: 'javascript:alert(1)' } }, PATCHES.embed).kind, 'unknown');
  assert.equal(quiltPatch({ ...embNode, attrs: { url: 'http://thunderbird.cafe/' } }, PATCHES.embed).kind, 'unknown', 'https only');
});

test("the Photo wave block is an unknown patch, named by its tile", () => {
  const wave = quiltBlocks(read(WELCOME).blocks)[1];
  assert.deepEqual(quiltPatch(wave, PATCHES.photoWave), { kind: 'unknown', name: 'Photo wave', icon: '' });
});

test('photos: shown at once up to 5 MB, else (or with data saver) behind a button (WQ5)', () => {
  assert.equal(WEBQUILT.photoBytes, 5 * 1024 * 1024);
  assert.equal(photoChoice(1910037), 'show');
  assert.equal(photoChoice(6 * 1024 * 1024), 'ask');
  assert.equal(photoChoice(1000, { saveData: true }), 'ask');
  assert.equal(photoChoice(0), 'show');
  assert.equal(blobOf({ ref: { $link: 'bafkreiaxp5ezzf5fxyyumyzdtk3iyt4lrnfgl4xgxtngfdksi4meb7dmjm' } }).size, 0);
  assert.equal(blobOf({ ref: {} }), null);
});

test('adult self-labels blur pictures; a content warning is read', () => {
  const rec = structuredClone(NOTE);
  rec.value.labels = { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'nudity' }] };
  rec.value.content.contentWarning = 'Spiders';
  const q = read(rec);
  assert.equal(q.adult, true);
  assert.equal(q.contentWarning, 'Spiders');
  assert.equal(read(NOTE).adult, false);
});

// ---------- the post's web address, the date ----------

test("the post's own web address: its publication's url and its path", () => {
  assert.equal(siteAddress(PUBS.mine.value.url, '/a-quilt-for-a-webquilt'), 'https://sites.webquilting.net/@thunderbirdwine.bsky.social/a-quilt-for-a-webquilt');
  assert.equal(siteAddress('https://example.com/blog/', '/x'), 'https://example.com/blog/x');
  assert.equal(siteAddress('http://example.com', '/x'), '');
  assert.equal(siteAddress('javascript:alert(1)', '/x'), '');
  assert.equal(siteAddress('https://example.com', 'x'), '');
});

test("the date in the reader's own time zone (WQ8)", () => {
  assert.equal(quiltDate('2026-12-19T00:44:13.316Z', 'en-US', 'America/Detroit').text, 'December 18, 2026');
  assert.equal(quiltDate('2026-12-19T00:44:13.316Z', 'en-US', 'UTC').text, 'December 19, 2026');
  assert.match(quiltDate('2026-12-19T00:44:13.316Z', 'en-US', 'America/Detroit').title, /7:44/);
  assert.deepEqual(quiltDate('not a date'), { text: '', title: '' });
});

// ---------- finding a post by its path (WQ3) ----------

test('findByPath prefers the webquilt document', () => {
  const other = { uri: `at://${ME}/site.standard.document/1`, value: { path: '/a-quilt-for-a-webquilt', content: { $type: 'pub.leaflet.content' } } };
  assert.equal(findByPath([other, MINE], '/a-quilt-for-a-webquilt'), MINE);
  assert.equal(findByPath([other], '/a-quilt-for-a-webquilt'), other);
  assert.equal(findByPath([MINE], '/nope'), null);
});

test("findDocument pages through the account's documents", async () => {
  const seen = [];
  const filler = (i) => ({ uri: `at://${ME}/site.standard.document/f${i}`, value: { path: `/f${i}`, content: { $type: WEBQUILT.content, blocks: [] } } });
  const fetchImpl = async (url) => {
    seen.push(url);
    const u = new URL(url);
    const page = u.searchParams.get('cursor') ? 2 : 1;
    const records = page === 1 ? Array.from({ length: 100 }, (_, i) => filler(i)) : [MINE];
    return new Response(JSON.stringify({ records, cursor: page === 1 ? 'next' : undefined }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const resolver = { account: async () => ({ pds: 'https://pds.fakepds.net' }) };
  const got = await findDocument({ resolver, did: ME, path: '/a-quilt-for-a-webquilt', fetchImpl });
  assert.deepEqual(got, { uri: MINE.uri, rkey: '3n4ybqahqmb52' });
  assert.equal(seen.length, 2);
  assert.match(seen[0], /listRecords\?repo=did%3Aplc%3Ajoer5rzmwgec3dkr4srfmq45&collection=site\.standard\.document&limit=100$/);
  assert.equal(await findDocument({ resolver, did: ME, path: '/nope', fetchImpl }), null);
});

// ---------- Play here (WQ12) ----------

test('only thunderbird.cafe pages may play in Raku, and the page policy names exactly those', () => {
  assert.deepEqual(WEBQUILT.playHosts, ['thunderbird.cafe']);
  assert.equal(canPlayHere('https://thunderbird.cafe/webtiles/station/'), true);
  for (const u of ['http://thunderbird.cafe/', 'https://www.thunderbird.cafe/', 'https://evil.thunderbird.cafe/', 'https://thunderbird.cafe.evil.example/',
    'https://thunderbird.cafe:8443/', 'https://user:pw@thunderbird.cafe/', 'https://google.com/', 'javascript:alert(1)', 'not a url']) {
    assert.equal(canPlayHere(u), false, u);
  }
  const frames = pageCsp().match(/frame-src ([^;]+)/)[1].split(' ');
  assert.deepEqual(frames.slice(2), ['https://thunderbird.cafe'], 'after the loading server, only the play sites');
  assert.ok(!frames.some((f) => f === 'https:' || f === '*' || f.startsWith('http:')));
});

test("the frame's height and walls", () => {
  assert.equal(embedHeight(420), 420);
  assert.equal(embedHeight(50), 160);
  assert.equal(embedHeight(99999), 1200);
  assert.equal(embedHeight(undefined), 420);
  assert.equal(embedHeight('tall'), 420);
  const sb = WEBQUILT.embedSandbox.split(' ');
  assert.ok(sb.includes('allow-scripts') && sb.includes('allow-same-origin'));
  assert.ok(!sb.some((x) => x.startsWith('allow-top-navigation') || x === 'allow-modals' || x === 'allow-downloads'), 'it can\'t move Raku\'s page');
  for (const f of ['camera', 'microphone', 'fullscreen']) assert.match(WEBQUILT.embedAllow, new RegExp(`${f} 'none'`));
  // the frame is made only in drawEmbed, from the checked address, never from stored markup
  const page = source('src/quilt-page.js');
  assert.equal((page.match(/h\('iframe'/g) || []).length, 1);
  assert.match(page, /e\.playable \? h\('button'/);
});

// ---------- Web Tile blocks (WQ13) ----------

test('a Web Tile block names a tile by its at:// address, a pinned version when it gives one', () => {
  const node = quiltBlocks(read(MINE).blocks)[4];
  assert.deepEqual(quiltPatch(node, PATCHES.webTile), { kind: 'tile', actor: 'thunderbird.cafe', rkey: '3n4frllhdpc3t', pin: '',
    title: 'Atmosphere Miner Vol. I No. 1', caption: 'News from Tile Gulch', height: 640 });
  const PIN = 'bafyreig7cytkd3bcow574ql3hcfb4qdexzvzkloemsfzaztccrvwwnydni';
  assert.equal(webTileOf({ uri: `at://${ME}/ing.dasl.masl/abc`, cid: PIN }).pin, PIN);
  assert.equal(webTileOf({ uri: `at://${ME}/ing.dasl.masl/abc?cid=${PIN}` }).pin, PIN);
  assert.equal(webTileOf({ uri: `at://${ME}/ing.dasl.masl/abc?manifestCid=${PIN}` }).pin, '', 'a manifest CID pins nothing here');
  assert.equal(webTileOf({ uri: 'at://Thunderbird.Cafe/ing.dasl.masl/abc' }).actor, 'thunderbird.cafe');
  for (const uri of ['https://thunderbird.cafe/', `at://${ME}/app.bsky.feed.post/abc`, `at://${ME}/ing.dasl.masl/..`, 'at://not a handle/ing.dasl.masl/x', '', null]) {
    assert.equal(webTileOf({ uri }), null, String(uri));
  }
  // someone else's "Web Tile", or settings that don't name a tile: the card
  assert.equal(quiltPatch({ ...node, patch: { ...node.patch, did: CHUCK } }, PATCHES.webTile).kind, 'unknown');
  assert.equal(quiltPatch({ ...node, attrs: { uri: 'https://x.example/' } }, PATCHES.webTile).kind, 'unknown');
});

test("an unknown patch's card carries the patch tile's own icon", () => {
  const ICON = 'bafkreibr6ttb53dqsm7vya6sirjponnazntpkp44xcgdb3o5mzanex2754';
  const rec = structuredClone(PATCHES.photoWave);
  rec.value.tile.icons = [{ src: '/icon.svg', sizes: 'any' }];
  rec.value.tile.resources = { '/icon.svg': { src: { $type: 'blob', ref: { $link: ICON }, mimeType: 'image/svg+xml', size: 900 } } };
  assert.equal(patchIconCid(rec), ICON);
  assert.equal(quiltPatch(quiltBlocks(read(WELCOME).blocks)[1], rec).icon, ICON);
  assert.equal(patchIconCid(PATCHES.photoWave), '');
  assert.equal(patchIconCid(null), '');
});

// ---------- patches with a view mode (claude/webquilt-view-patch-plan.md, VP4, VP5) ----------

const FLIPPER_DID = 'did:plc:ro563p5faldqu44apudq44k4';
const picBlob = (cid, mimeType = 'image/png') => ({ $type: 'blob', ref: { $link: cid }, mimeType, size: 1234 });
const PIC_A = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy';
const PIC_B = 'bafkreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm';
// A patch record as `wq publish` writes one (reduced): a webquilt patch that says it can show itself, with a page.
const flipperRecord = (surfaces = ['view'], extra = {}) => ({
  uri: `at://${FLIPPER_DID}/ing.dasl.masl/3n5aaaaaaaaaa`, cid: 'bafyreiflipperflipperflipperflipperflipperflipperflipperfl',
  value: { $type: 'ing.dasl.masl', tile: {
    name: 'Badge Flipper', categories: ['webquilt-patch'],
    icons: [{ src: '/icon.svg', sizes: 'any', purpose: 'monochrome' }],
    'ing.webquilt.patch': { tier: 'static', render: '/render.js', surfaces,
      attributes: { type: 'object', properties: { images: { type: 'array', items: { type: 'object', properties: { image: { type: 'blob' } } } } } } },
    resources: { '/': { src: picBlob('bafkreiaaaapagepagepagepagepagepagepagepagepagepagepagea', 'text/html') }, '/icon.svg': { src: picBlob('bafkreiaaaaiconiconiconiconiconiconiconiconiconiconicona', 'image/svg+xml') } },
    ...extra } },
});
const flipperBlock = (attrs) => ({ t: 'patch', patch: { uri: `at://${FLIPPER_DID}/ing.dasl.masl/3n5aaaaaaaaaa`, cid: 'bafyreiflipperflipperflipperflipperflipperflipperflipperfl', did: FLIPPER_DID, rkey: '3n5aaaaaaaaaa' }, attrs, slots: {} });

test('a patch that says it can show itself is a view block, with its settings, schema and pictures', () => {
  const attrs = { images: [{ image: picBlob(PIC_A), alt: 'blue' }, { image: picBlob(PIC_B) }, { image: picBlob(PIC_A) }], layout: 'stack' };
  const v = quiltPatch(flipperBlock(attrs), flipperRecord());
  assert.equal(v.kind, 'view');
  assert.equal(v.name, 'Badge Flipper');
  assert.equal(v.attrs, attrs);
  assert.deepEqual(Object.keys(v.schema.properties), ['images']);
  assert.deepEqual(v.pictures.map((p) => p.cid), [PIC_A, PIC_B], 'in order, once each');
  assert.ok(v.icon, "its card keeps the patch's icon");
});

test("a patch without the word, or without a page, keeps today's card; webquilt.ing's own patches are unchanged", () => {
  assert.equal(quiltPatch(flipperBlock({}), flipperRecord([])).kind, 'unknown');
  assert.equal(quiltPatch(flipperBlock({}), flipperRecord(['inspector'])).kind, 'unknown');
  assert.equal(quiltPatch(flipperBlock({}), flipperRecord('view')).kind, 'unknown', 'surfaces must be a list');
  const noPage = flipperRecord(['view']);
  noPage.value.tile.resources = { '/icon.svg': noPage.value.tile.resources['/icon.svg'] };
  assert.equal(quiltPatch(flipperBlock({}), noPage).kind, 'unknown');
  const notPatch = flipperRecord(['view'], { categories: ['game'] });
  assert.equal(canShowItself(notPatch.value.tile), false);
  assert.equal(canShowItself(null), false);
  // the Photo wave (no view mode yet) is still a card
  const wave = WELCOME.value.content.blocks.find((b) => b.patch && b.source);
  const n = { t: 'patch', patch: { uri: wave.patch.uri, cid: wave.patch.cid, ...split({ uri: wave.patch.uri }) }, attrs: wave.attrs, slots: {} };
  assert.equal(quiltPatch(n, PATCHES.photoWave).kind, 'unknown');
});

test("a view patch's pictures: blob refs anywhere in its settings, pictures only, a limit on how many", () => {
  const deep = { a: { b: [{ c: picBlob(PIC_A) }] }, doc: picBlob(PIC_B, 'application/pdf'), bad: { $type: 'blob', ref: { $link: 'nope' } } };
  assert.deepEqual(viewPictures(deep).map((p) => p.cid), [PIC_A]);
  const many = { images: Array.from({ length: 60 }, (_, i) => ({ image: picBlob(`bafkrei${'a'.repeat(40)}${'abcdefghijklmnopqrstuvwxyz234567'[i % 32]}${'abcdefghijklmnopqrstuvwxyz234567'[Math.floor(i / 32)]}`) })) };
  assert.equal(viewPictures(many).length, WEBQUILT.viewPictures);
  let tooDeep = picBlob(PIC_A);
  for (let i = 0; i < 12; i++) tooDeep = { x: tooDeep };
  assert.equal(viewPictures(tooDeep).length, 0);
  assert.deepEqual(viewPictures(null), []);
});

test("the messages are webquilting's own shapes (patch-kit 0.4.0): init with surface view, then media", () => {
  const schema = { type: 'object', properties: {} };
  assert.deepEqual(viewInit({ layout: 'row' }, schema, 'dark'), { wq: 0, type: 'init', attrs: { layout: 'row' }, schema, surface: 'view', ui: { colorScheme: 'dark' } });
  assert.deepEqual(viewInit(null, schema, 'anything').ui, { colorScheme: 'light' });
  assert.deepEqual(viewInit(null, schema).attrs, {});
  const b = new Blob(['x']);
  assert.deepEqual(viewMedia(PIC_A, b), { wq: 0, type: 'media', blobs: { [PIC_A]: b } });
});

test("a view patch's pictures come from the post author's server, checked against their CIDs, within the limits", async () => {
  const png = (n) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, n]);
  const good = png(1), other = png(2), notPic = new TextEncoder().encode('just text, not a picture at all');
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  const cGood = await rawCid(good), cOther = await rawCid(other), cText = await rawCid(notPic), cSvg = await rawCid(svg);
  const store = new Map([[cGood, good], [cOther, other], [cText, notPic], [cSvg, svg], [PIC_A, good]]);   // PIC_A: bytes that don't match it
  const asked = [];
  const view = { q: { did: ME }, ctx: {
    resolver: { account: async (did) => ({ pds: `https://pds.for/${did}` }) },
    files: { get: async (pds, did, cid, budget) => { asked.push([pds, did, cid, budget.left]); const b = store.get(cid); return b ? b.slice().buffer : null; } },
  } };
  const sent = [];
  await sendPictures(view, [cGood, PIC_A, cText, cSvg, 'bafkreimissingmissingmissingmissingmissingmissingmissin', cOther].map((cid) => ({ cid })), (cid, blob) => sent.push([cid, blob.type]));
  assert.deepEqual(sent, [[cGood, 'image/png'], [cOther, 'image/png']], 'only matching pictures, in order');
  assert.ok(asked.every(([pds, did]) => pds === `https://pds.for/${ME}` && did === ME), "from the post author's own server");
  assert.ok(asked.every(([, , , left]) => left <= WEBQUILT.photoBytes));
  // stopping part way sends nothing more
  const sent2 = [];
  let stopped = false;
  await sendPictures(view, [{ cid: cGood }, { cid: cOther }], (cid) => { sent2.push(cid); stopped = true; }, () => !stopped);
  assert.deepEqual(sent2, [cGood]);
});

test('a view patch plays through the post player, answered with init and media on each ready (source check)', () => {
  const app = source('src/app.js');
  assert.match(app, /if \(pane\.patchView\) \{ fromPatchView\(pane, d\); return; \}/, "the playing post's frame goes to fromPatchView first");
  const from = app.slice(app.indexOf('function fromPatchView(pane, d) {'), app.indexOf('pane.patchView.media(', app.indexOf('function fromPatchView(pane, d) {')));
  assert.match(from, /if \(d\.action === UP\) \{\n\s+if \(pane\.seam\) \{ const hgt = readSize\(d\.payload\); if \(hgt !== null\) \{ pane\.onSize\(hgt\); return; \} \}\n\s+if \(pane\.patchView\.hear\) pane\.patchView\.hear\(d\.payload\);\n\s+return;\n\s+\}\n\s+if \(d\.action !== READY\) return;/,
    'only data-ready is answered (and, from a seamless patch, its size; from the Article Poll, hear: round 3)');
  assert.match(app, /if \(pane\.patchView\.talk\) pane\.patchView\.talk\(send, alive\);/);
  const page = source('src/quilt-page.js');
  assert.match(page, /rec\.cid !== n\.patch\.cid\) return drawUnknown/, 'only the exact version the post pins plays');
  assert.match(source('src/discover.js'), /player\.play\(\{[^}]*patchView \}\)/);
});

// ---------- round 2: seamless view patches (claude/webquilt-view-patch-plan.md, SV1 to SV7) ----------

test('only a static view patch goes seamless, and only while "Start tiles in articles" is on (SV4, SV7)', () => {
  const v = quiltPatch(flipperBlock({}), flipperRecord());
  assert.equal(v.tier, 'static');
  assert.equal(seamless(v, true), true);
  assert.equal(seamless(v, false), false, 'switched off: the card');
  const framed = flipperRecord(['view']);
  framed.value.tile['ing.webquilt.patch'].tier = 'frame';
  assert.equal(seamless(quiltPatch(flipperBlock({}), framed), true), false, 'an interactive (frame) patch keeps the card');
  const untiered = flipperRecord(['view']);
  delete untiered.value.tile['ing.webquilt.patch'].tier;
  assert.equal(seamless(quiltPatch(flipperBlock({}), untiered), true), false);
  assert.equal(seamless(quiltPatch(flipperBlock({}), flipperRecord([])), true), false, 'no view word: the unknown card');
  assert.equal(seamless({ kind: 'tile', tier: 'static' }, true), false, 'a Web Tile block (Pong) keeps the card');
});

test('"Start tiles in articles" is on until this browser turns it off; Autoplay stays off until turned on', () => {
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) };
  const articles = createAutoplaySetting({ storage, key: ARTICLE_TILES.key, fallback: true });
  const autoplay = createAutoplaySetting({ storage });
  assert.equal(articles.on, true);
  assert.equal(autoplay.on, false);
  articles.set(false);
  assert.equal(store.get('raku-article-tiles'), 'off');
  assert.equal(createAutoplaySetting({ storage, key: ARTICLE_TILES.key, fallback: true }).on, false, 'remembered');
  assert.equal(createAutoplaySetting({ storage: { getItem: () => { throw new Error('no'); } }, key: ARTICLE_TILES.key, fallback: true }).on, true);
  // the menu and the About page say so
  const menu = source('src/account-menu.js');
  assert.match(menu, /'Start tiles in articles'/);
  assert.match(menu, /parts\.push\(lookRows\(\), autoplayRow\(\), articleRow\(\)/, 'under Autoplay');
  assert.match(source('src/app.js'), /createAutoplaySetting\(\{ storage, key: ARTICLE_TILES\.key, fallback: true \}\)/);
  assert.match(ARTICLE_LINE, /Start tiles in articles/);
  assert.match(source('src/discover.js'), /Start tiles in articles/);
});

test("the init carries Raku's colours as a theme only when given; the size message is read loosely (SV2, SV3)", () => {
  const schema = { type: 'object', properties: {} };
  const theme = { '--wq-color-bg': 'rgb(23, 20, 17)' };
  assert.deepEqual(viewInit({}, schema, 'dark', theme).theme, theme);
  assert.equal('theme' in viewInit({}, schema, 'dark'), false, 'a card gets none, as before');
  assert.equal('theme' in viewInit({}, schema, 'dark', {}), false);
  assert.equal(readSize({ wq: 0, type: 'size', height: 212.4 }), 213);
  for (const bad of [null, {}, { wq: 1, type: 'size', height: 10 }, { wq: 0, type: 'size', height: '10' }, { wq: 0, type: 'size', height: -1 },
    { wq: 0, type: 'size', height: Infinity }, { wq: 0, type: 'init' }]) assert.equal(readSize(bad), null, JSON.stringify(bad));
  assert.deepEqual([seamHeight(20), seamHeight(212), seamHeight(5000), seamHeight('x')], [160, 212, 1200, 160]);
});

test("Raku's theme: each of webquilting's names from its own palette name; bad or empty values left out", () => {
  const palette = { '--stage': 'rgb(23, 20, 17)', '--text': 'rgb(239, 230, 216)', '--glaze-btn': 'rgb(47, 165, 150)', '--glaze-ink': 'rgb(6, 32, 28)',
    '--muted': 'rgb(185, 173, 156)', '--line': 'rgb(82, 70, 59)', '--card': 'rgb(34, 29, 25)' };
  const t = rakuTheme((n) => palette[n]);
  assert.deepEqual(Object.keys(t), ['--wq-color-bg', '--wq-color-text', '--wq-color-accent', '--wq-color-accent-fg', '--wq-color-muted', '--wq-color-border', '--wq-color-surface']);
  assert.equal(t['--wq-color-accent'], 'rgb(47, 165, 150)');
  const bad = rakuTheme((n) => (n === '--text' ? 'red; background: url(x)' : n === '--card' ? '' : n === '--muted' ? (() => { throw new Error('x'); })() : 'rgb(1, 2, 3)'));
  assert.equal('--wq-color-text' in bad, false);
  assert.equal('--wq-color-surface' in bad, false);
  assert.equal('--wq-color-muted' in bad, false);
  // every name it reads is one of Raku's own (src/style.css :root)
  const css = source('src/style.css');
  for (const ours of Object.values(WEBQUILT.theme)) assert.match(css, new RegExp(`\\n\\s+${ours}: `), ours);
});

test("no height from the patch: the manifest's, else 420 (SV6)", () => {
  const v = quiltPatch(flipperBlock({}), flipperRecord(['view'], { sizing: { fit: 'height', height: 420 } }));
  assert.equal(v.height, 420);
  assert.equal(manifestHeight({ sizing: { height: 9000 } }), 1200);
  assert.equal(manifestHeight({ sizing: { height: 'tall' } }), 0);
  assert.equal(manifestHeight({}), 0);
  assert.equal(WEBQUILT.embedHeight.fallback, 420);
  assert.equal(WEBQUILT.seamMax, 4);
});

test('at most four at once on a page; the next waiting one starts when one stops (SV6)', () => {
  const pool = createSeamPool({ max: 4 });
  const started = [];
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const results = ids.map((id) => pool.ask(id, () => started.push(id)));
  assert.deepEqual(results, [true, true, true, true, false, false]);
  assert.deepEqual(started, ['a', 'b', 'c', 'd']);
  assert.equal(pool.ask('a', () => started.push('a again')), true, 'asking again while running starts nothing');
  pool.done('f');                            // no longer wanted (scrolled away while waiting)
  pool.done('b');
  assert.deepEqual(started, ['a', 'b', 'c', 'd', 'e']);
  assert.equal(pool.running, 4);
  pool.done('zzz');
  assert.equal(pool.running, 4);
  pool.done('a'); pool.done('c');
  assert.equal(pool.running, 2);
  assert.equal(pool.waiting, 0);
});

test('seamless patches run outside the one-at-a-time player, in see-through frames (source check)', () => {
  const app = source('src/app.js');
  assert.match(app, /for \(const s of seams\) if \(s\.frame && s\.frame\.contentWindow === e\.source\) \{ fromPatchView\(s, d\); return; \}/);
  assert.match(app, /seam: runSeam,/);
  assert.doesNotMatch(app.slice(app.indexOf('function runSeam('), app.indexOf('// PH4: the keys go to the tile')), /postSlots|playing =/, 'not the post player');
  const page = source('src/quilt-page.js');
  assert.match(page, /seamless\(v, ctx\.articleTiles\?\.on\)/);
  assert.match(page, /onFail: \(\) => fail\(\)/);
  assert.match(page, /showCard\(\);\s+\/\/ \(a failed load: today's card back\)/);
  const css = source('src/style.css');
  assert.match(css, /\.wq-seam-frame \{[^}]*background: transparent;[^}]*color-scheme: light;/);
});

// Round 3 live test (Dec 20): a look changed while a patch in an article runs reaches it (init again, the new colours).
test('a look change sends each running seamless patch, and a patch playing in its card, init again (source check)', () => {
  const app = source('src/app.js');
  assert.match(app, /pane\.again = \(\) => send\(pane\.patchView\.init\(\)\);/, 'the init kept for again, through the same live send');
  const follow = app.slice(app.indexOf('const lookFollow = () => {'), app.indexOf('// PH4: the keys go to the tile'));
  assert.match(follow, /for \(const s of seams\) if \(s\.again\) s\.again\(\);/);
  assert.match(follow, /if \(playing && playing\.patchView && playing\.again\) playing\.again\(\);/);
  assert.match(follow, /attributeFilter: \['data-look', 'data-light', 'data-dark'\]/, 'look.js sets these three together');
});
