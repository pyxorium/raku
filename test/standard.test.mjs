// Any standard.site post (claude/raku-webquilt-reader-plan.md, "Next: reading any standard.site post", Dec 21 2026):
// Leaflet posts from their blocks, plain-text posts from textContent, tiles on lines of their own, pasted web links,
// the sites Raku learns, and pub search's answers. Real records, reduced (test/fixtures/standard/README.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTarget, opensHere, useKnownSites } from '../src/address.js';
import { STANDARD, PUB_SEARCH } from '../src/config.js';
import { readQuilt } from '../src/webquilt.js';
import { leafletNodes, textNodes, tileLine, tilesIn, inlineSegs, decodeEntities, pubLink, wellKnownDid, createKnownSites, readPubResult,
  pubWebUrl, searchPubs, formatWord, readQuery, sinceFor, pubMode, newestFirst } from '../src/standard.js';
import { findPubPost } from '../src/quilt-page.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/standard/${name}`, import.meta.url), 'utf8'));
const NIGHTBIRD = fixture('nightbird.json');
const SAVED = fixture('saved-state.json');
const OTHER = fixture('sequoia-other.json');
const PUBS = fixture('pub-search.json');
const split = (rec) => { const [, did, collection, rkey] = rec.uri.match(/^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/); return { did, collection, rkey }; };
const read = (rec) => readQuilt(rec, split(rec));
const PYX = 'did:plc:rqbqpaaluty5v47jwciowpik';
const CAFE = 'did:plc:6vxjigxrqizmbo56gojxico3';
const COUNTER = 'did:plc:fu65uxhacwbm75zdaop467wu';
const kinds = (nodes) => nodes.map((n) => n.t);
const plain = (segs) => segs.map((s) => s.text).join('');

// ---------- which kind of post ----------

test('a standard.site document is read with its format: leaflet, text, or none', () => {
  const nb = read(NIGHTBIRD.document);
  assert.equal(nb.webquilt, false);
  assert.equal(nb.format, 'leaflet');
  assert.equal(nb.leaflet.$type, STANDARD.leafletContent);
  assert.equal(nb.title, 'Nightbird Gulch');
  const saved = read(SAVED);
  assert.equal(saved.format, 'text');
  assert.equal(saved.textContent, SAVED.value.textContent, 'the whole text, not the first 2000 characters');
  assert.equal(read({ ...SAVED, value: { ...SAVED.value, textContent: '   ' } }).format, 'none');
  assert.equal(read(OTHER).tags.length, 4);
  assert.equal(formatWord('leaflet'), 'Leaflet post');
  assert.equal(formatWord('text'), 'Post');
});

// ---------- Leaflet ----------

test('a Leaflet post reads into Raku\'s nodes: text with links, pictures, rules, headings-as-bold, Bluesky posts', () => {
  const nodes = leafletNodes(read(NIGHTBIRD.document).leaflet);
  assert.deepEqual(kinds(nodes), ['p', 'p', 'img', 'hr', 'p', 'bsky', 'p', 'bsky', 'bsky', 'p', 'bsky', 'hr', 'img']);
  assert.deepEqual(nodes[0].segs, [
    { text: 'Hiking trail near Golden, with access at ' },
    { text: '607 Canyon Point Circle', link: 'https://maps.app.goo.gl/P4Ei1SX1edNjrGt29' },
    { text: '.' },
  ]);
  assert.equal(nodes[2].blob.cid, 'bafkreifd4fmu74ujzzbjzknuld3vvobwk2gx2vilpwx45ne67mx3fzu2s4');
  assert.equal(nodes[2].width, 777);
  assert.match(nodes[2].alt, /^Topographical map/);
  assert.deepEqual(nodes[4].segs, [{ text: 'April 2026', bold: true }], 'underline is dropped, bold kept');
  assert.deepEqual(nodes[5], { t: 'bsky', uri: 'at://did:plc:rqbqpaaluty5v47jwciowpik/app.bsky.feed.post/3mjvjo5apysq6', cid: 'bafyreic6le6puu6exl6szpiyqoqkdfjx54w6ig4pnrnarwdntyoluapdde' });
  assert.equal(nodes[10].uri.includes('did:plc:7v5vzcz5xn4yh4j6ruw5iomc'), true, 'another account\'s post too');
});

test('Leaflet: lists, quotes, code, headers, embeds, buttons, mentions, and a text block that is only a tile', () => {
  const blk = (block) => ({ $type: 'pub.leaflet.pages.linearDocument#block', block });
  const content = { $type: 'pub.leaflet.content', pages: [
    { $type: 'pub.leaflet.pages.linearDocument', blocks: [
      blk({ $type: 'pub.leaflet.blocks.header', level: 2, plaintext: 'Heading' }),
      blk({ $type: 'pub.leaflet.blocks.unorderedList', children: [
        { content: { $type: 'pub.leaflet.blocks.text', plaintext: 'one' }, children: [{ content: { $type: 'pub.leaflet.blocks.text', plaintext: 'one.a' } }] },
        { content: { $type: 'pub.leaflet.blocks.text', plaintext: 'two' } }] }),
      blk({ $type: 'pub.leaflet.blocks.orderedList', startIndex: 1, children: [{ $type: 'pub.leaflet.blocks.orderedList#listItem', content: { $type: 'pub.leaflet.blocks.text', plaintext: 'first' } }] }),
      blk({ $type: 'pub.leaflet.blocks.blockquote', plaintext: 'quoted' }),
      blk({ $type: 'pub.leaflet.blocks.code', plaintext: 'let x = 1;', language: 'js' }),
      blk({ $type: 'pub.leaflet.blocks.text', plaintext: 'at://thunderbird.cafe/ing.dasl.masl/3n4frllhdpc3t' }),
      blk({ $type: 'pub.leaflet.blocks.website', src: 'https://thunderbird.cafe/webtiles/station/', title: 'Station', description: 'A page' }),
      blk({ $type: 'pub.leaflet.blocks.iframe', url: 'http://insecure.example/' }),
      blk({ $type: 'pub.leaflet.blocks.button', text: 'Read more', url: 'https://example.com/more' }),
      blk({ $type: 'pub.leaflet.blocks.text', plaintext: 'hi @pyxorium.com', facets: [{ index: { byteStart: 3, byteEnd: 16 }, features: [{ $type: 'pub.leaflet.richtext.facet#didMention', did: PYX }] }] }),
      blk({ $type: 'pub.leaflet.blocks.poll', pollRef: {} }),
    ] },
    { $type: 'pub.leaflet.pages.linearDocument', blocks: [blk({ $type: 'pub.leaflet.blocks.text', plaintext: 'page two' })] },
  ] };
  const n = leafletNodes(content);
  assert.deepEqual(kinds(n), ['h', 'list', 'list', 'quote', 'code', 'tile', 'embed', 'p', 'p', 'hr', 'p']);
  assert.equal(n[0].level, 2);
  assert.equal(n[1].ordered, false);
  assert.equal(n[1].items.length, 2);
  assert.deepEqual(kinds(n[1].items[0]), ['p', 'list'], 'a nested list inside its item');
  assert.equal(n[2].ordered, true);
  assert.deepEqual(n[5], { t: 'tile', actor: 'thunderbird.cafe', rkey: '3n4frllhdpc3t', pin: '' });
  assert.equal(n[6].url, 'https://thunderbird.cafe/webtiles/station/');
  assert.deepEqual(n[7].segs, [{ text: 'Read more', link: 'https://example.com/more' }]);
  assert.deepEqual(n[8].segs[1], { text: '@pyxorium.com', mention: PYX });
  assert.equal(plain(n[10].segs), 'page two', 'later pages follow a rule');
});

// ---------- plain text ----------

test("the saved state post: paragraphs, its tile addresses as links inside sentences (the full stop left out)", () => {
  const nodes = textNodes(read(SAVED).textContent);
  assert.deepEqual(kinds(nodes), ['p', 'p', 'p', 'p', 'list']);
  const shot = nodes[2].segs;
  const link = shot.find((s) => s.link);
  assert.equal(link.link, 'at://pyxorium.com/ing.dasl.masl/3n4xmhhqp2cnx');
  assert.equal(plain(shot), 'Screenshot of Raku with State Counter in a new tab, opened from a tile post. The address box shows at://pyxorium.com/ing.dasl.masl/3n4xmhhqp2cnx. The counter reads 3.');
  assert.equal(nodes[4].items.length, 3);
  assert.equal(nodes[4].items[0][0].segs.find((s) => s.link).link, `at://${COUNTER}/ing.dasl.masl/3n54oxerjqc7m`);
  assert.equal(nodes.some((x) => x.t === 'tile'), false, 'no tile line yet: the cleanup script will add them');
});

test('a line that is only a tile address plays the tile (the blog cleanup script\'s lines)', () => {
  const t = `${SAVED.value.textContent.split('\n\n')[0]}\n\nat://${COUNTER}/ing.dasl.masl/3n54oxerjqc7m\n\nMore words.`;
  const nodes = textNodes(t);
  assert.deepEqual(kinds(nodes), ['p', 'tile', 'p']);
  assert.deepEqual(nodes[1], { t: 'tile', actor: COUNTER, rkey: '3n54oxerjqc7m', pin: '' });
  assert.deepEqual(tileLine(`  at://pyxorium.com/ing.dasl.masl/3n4xmhhqp2cnx.  `), { t: 'tile', actor: 'pyxorium.com', rkey: '3n4xmhhqp2cnx', pin: '' });
  assert.deepEqual(tileLine('<at://PyXorium.com/ing.dasl.masl/3n4xmhhqp2cnx?cid=bafyreiaoqfas3ixjvocdr7ydztvkpnfwjydnrlfmbkpql2riiqzg3p4rby>'),
    { t: 'tile', actor: 'pyxorium.com', rkey: '3n4xmhhqp2cnx', pin: 'bafyreiaoqfas3ixjvocdr7ydztvkpnfwjydnrlfmbkpql2riiqzg3p4rby' });
  assert.equal(tileLine('See at://pyxorium.com/ing.dasl.masl/3n4xmhhqp2cnx'), null, 'inside a sentence it stays a link');
  assert.equal(tileLine('at://pyxorium.com/app.bsky.feed.post/3n4xmhhqp2cnx'), null);
  assert.equal(tileLine('at://pyxorium.com/ing.dasl.masl/..'), null);
});

test('MDX: imports and exports left out, a component tag gives its tile, other tags dropped; front matter skipped', () => {
  const t = [
    '---', 'title: "Hello"', 'atUri: "at://x/y/z"', '---',
    "import WebTile from '../../components/WebTile.astro';",
    "import { Clip } from '../../components/Clip.astro'",
    '',
    '# A heading',
    '',
    `<WebTile uri="at://${COUNTER}/ing.dasl.masl/3n54oxerjqc7m"`,
    '  height={400} />',
    '',
    '<Aside type="note">',
    'Inside an aside.',
    '</Aside>',
    '',
    '<div class="x">',
    '',
    'export const meta = { a: 1 };',
    'Words with `code`, **bold** and a [link](https://example.com).',
    '',
    '```js',
    'const x = "at://not/a/tile";',
    '```',
  ].join('\n');
  const nodes = textNodes(t);
  assert.deepEqual(kinds(nodes), ['h', 'tile', 'p', 'code']);
  assert.equal(nodes[1].rkey, '3n54oxerjqc7m');
  assert.deepEqual(nodes[2].segs, [{ text: 'Words with ' }, { text: 'code', code: true }, { text: ', ' }, { text: 'bold', bold: true }, { text: ' and a ' }, { text: 'link', link: 'https://example.com' }, { text: '.' }]);
  assert.equal(nodes[3].text, 'const x = "at://not/a/tile";');
});

test("someone else's Sequoia post: plain text, a character reference read, a shortcode line left out, an escape kept", () => {
  const nodes = textNodes(read(OTHER).textContent);
  assert.equal(nodes.every((x) => x.t === 'p'), true);
  const text = nodes.map((x) => plain(x.segs));
  assert.equal(text.some((x) => x.includes('{{<')), false);
  assert.equal(text.some((x) => x.includes('&#x20;')), false);
  assert.equal(text.some((x) => x.includes('a <link rel="site.standard.document"> element')), true);
  assert.equal(text[text.length - 1], 'For more information about customizing the Recommend button, see sequoia.pub.');
  assert.equal(decodeEntities('a&amp;b &#39;c&#39; &#x1F600; &bogus; &#xD800;'), "a&b 'c' 😀 &bogus; &#xD800;");
});

test('plain text: quotes, ordered and unordered lists, rules, headings; snake_case and lone stars stay words', () => {
  const nodes = textNodes('> a quote\n> more\n\n1. one\n2. two\n\n- x\n- y\n\n***\n\n## Two\n\nsnake_case_name and 2 * 3 * 4');
  assert.deepEqual(kinds(nodes), ['quote', 'list', 'list', 'hr', 'h', 'p']);
  assert.equal(nodes[1].ordered, true);
  assert.equal(nodes[2].ordered, false);
  assert.equal(nodes[4].level, 2);
  assert.deepEqual(nodes[5].segs, [{ text: 'snake_case_name and 2 * 3 * 4' }]);
  assert.deepEqual(inlineSegs('visit https://a.example/x, then'), [{ text: 'visit ' }, { text: 'https://a.example/x', link: 'https://a.example/x' }, { text: ', then' }]);
  assert.deepEqual(tilesIn(`<T a="at://${COUNTER}/ing.dasl.masl/abc" b="at://${COUNTER}/ing.dasl.masl/abc" />`).length, 1);
});

test('limits: a very long text stops at maxBlocks nodes', () => {
  const nodes = textNodes(Array.from({ length: 50 }, (_, i) => `para ${i}`).join('\n\n'), { ...STANDARD, maxBlocks: 10 });
  assert.equal(nodes.length, 10);
});

// ---------- pasted web links ----------

test('web links to posts open the post page (pub-link); a Standard Reader link is the document itself', () => {
  const lf = parseTarget('https://chrispardy.leaflet.pub/3n3mpla3rrc2g');
  assert.equal(lf.kind, 'pub-link');
  assert.equal(lf.platform, 'leaflet');
  assert.equal(lf.rkey, '3n3mpla3rrc2g');
  assert.equal(opensHere(lf), true);
  const blog = parseTarget('https://thunderbird.cafe/blog/tile-saved-state/');
  assert.deepEqual({ k: blog.kind, p: blog.path, d: blog.did }, { k: 'pub-link', p: '/blog/tile-saved-state', d: CAFE });
  const pyx = parseTarget('https://home.pyxorium.com/3m6ipf6po7k2v');
  assert.deepEqual({ k: pyx.kind, d: pyx.did, r: pyx.rkey }, { k: 'pub-link', d: PYX, r: '3m6ipf6po7k2v' }, 'a seeded custom domain');
  const sr = parseTarget(`https://standard-reader.app/a/${PYX}/3m6ipf6po7k2v`);
  assert.equal(sr.kind, 'quilt-post');
  assert.equal(sr.uri, `at://${PYX}/site.standard.document/3m6ipf6po7k2v`);
  const ww = parseTarget('https://whtwnd.com/did:plc:kxdz5wll2okrittyexjvldyh/3n4nthhciuczy');
  assert.deepEqual({ k: ww.kind, p: ww.platform, a: ww.actor, r: ww.rkey }, { k: 'pub-link', p: 'whitewind', a: 'did:plc:kxdz5wll2okrittyexjvldyh', r: '3n4nthhciuczy' });
  for (const h of ['https://devlog.pckt.blog/some-slug', 'https://dalisay.offprint.app/a/3me5ucj7vxf23-title-slug', 'https://3fz.greengale.app/001']) assert.equal(parseTarget(h).kind, 'pub-link', h);
});

test("links that aren't posts keep today's behaviour", () => {
  assert.equal(parseTarget('https://example.com/a-post').ok, false, 'a site Raku knows nothing about');
  assert.equal(parseTarget('https://chrispardy.leaflet.pub/').ok, false, 'a publication\'s front page');
  assert.equal(parseTarget('https://thunderbird.cafe/webtiles/station/').ok, false, "the owner's site: only its blog");
  assert.equal(parseTarget('https://thunderbird.cafe/webtiles/daisy/?table=7kq3abcdmn').uri, 'raku:table/daisy/7kq3abcdmn', 'Daisy links unchanged');
  assert.equal(parseTarget('http://chrispardy.leaflet.pub/3n3mpla3rrc2g').ok, false, 'https only');
  assert.equal(pubLink('https://user:pw@x.leaflet.pub/3n3mpla3rrc2g'), null);
  assert.equal(parseTarget('https://sites.webquilting.net/@thunderbirdwine.bsky.social/a-quilt-for-a-webquilt').kind, 'quilt-link', 'webquilting links as before');
});

test('a site learned from pub search opens its links; the seed stays fixed; storage is optional', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const known = createKnownSites({ storage });
  assert.equal(known.get('home.pyxorium.com'), PYX);
  assert.equal(known.learn('paperpilot.dev', 'did:plc:tm5ljd4btjezsbctht47weye'), true);
  assert.equal(known.learn('paperpilot.dev', 'did:plc:tm5ljd4btjezsbctht47weye'), false, 'already known');
  assert.equal(known.learn('thunderbird.cafe', 'did:plc:tm5ljd4btjezsbctht47weye'), false, "the seed's are fixed");
  assert.equal(known.learn('atpota.to/blog', 'did:plc:qntsxa2i4sb24noi45fx4np2'), false, 'a host only');
  assert.equal(known.learn('www.Example.org', 'not a did'), false);
  assert.equal(createKnownSites({ storage }).get('paperpilot.dev'), 'did:plc:tm5ljd4btjezsbctht47weye', 'remembered in this browser');
  const broken = createKnownSites({ storage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } } });
  assert.equal(broken.learn('paperpilot.dev', 'did:plc:tm5ljd4btjezsbctht47weye'), true);
  useKnownSites(known.get);
  try {
    const t = parseTarget('https://paperpilot.dev/garden/webtiles');
    assert.deepEqual({ k: t.kind, p: t.platform, d: t.did, path: t.path }, { k: 'pub-link', p: 'site', d: 'did:plc:tm5ljd4btjezsbctht47weye', path: '/garden/webtiles' });
  } finally { useKnownSites(null); }
  assert.equal(parseTarget('https://paperpilot.dev/garden/webtiles').ok, false, 'back to the seed');
});

test("a site's /.well-known/site.standard.publication names its owner", () => {
  assert.equal(wellKnownDid('at://did:plc:6vxjigxrqizmbo56gojxico3/site.standard.publication/3mwhy6xsszo27\n'), CAFE);
  assert.equal(wellKnownDid('<html>not found</html>'), '');
  assert.equal(wellKnownDid('at://did:plc:6vxjigxrqizmbo56gojxico3/app.bsky.feed.post/3mwhy6xsszo27'), '');
});

test('finding a pasted link\'s post: by record key, else by path (a trailing slash is the same post), WhiteWind\'s own record', async () => {
  const records = { [`${CAFE} site.standard.document`]: [SAVED] };
  const notFound = () => Object.assign(new Error('nope'), { code: 'not-found' });
  const resolver = {
    account: async () => ({ pds: 'https://fibercap.us-west.host.bsky.network' }),
    record: async (did, col, rkey) => {
      if (did === PYX && col === 'site.standard.document' && rkey === '3m6ipf6po7k2v') return NIGHTBIRD.document;
      if (col === STANDARD.whitewindCollection && rkey === '3n4nthhciuczy') return { value: { title: 'huzaifa ahmed', content: '# hi' } };
      throw notFound();
    },
  };
  const fetchImpl = async (url) => {
    const u = new URL(url);
    const list = records[`${u.searchParams.get('repo')} ${u.searchParams.get('collection')}`] || [];
    return new Response(JSON.stringify({ records: list }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  assert.deepEqual(await findPubPost({ resolver, did: PYX, target: parseTarget('https://home.pyxorium.com/3m6ipf6po7k2v'), fetchImpl }), { rkey: '3m6ipf6po7k2v' });
  assert.deepEqual(await findPubPost({ resolver, did: CAFE, target: parseTarget('https://thunderbird.cafe/blog/tile-saved-state/'), fetchImpl }), { rkey: '3n552lob6dx2d' });
  assert.equal(await findPubPost({ resolver, did: CAFE, target: parseTarget('https://thunderbird.cafe/blog/no-such-post'), fetchImpl }), null);
  const ww = await findPubPost({ resolver, did: 'did:plc:kxdz5wll2okrittyexjvldyh', target: parseTarget('https://whtwnd.com/did:plc:kxdz5wll2okrittyexjvldyh/3n4nthhciuczy'), fetchImpl });
  assert.equal(ww.whitewind.value.title, 'huzaifa ahmed');
});

// ---------- pub search ----------

const answer = (json, status = 200) => async (url) => {
  answer.last = url;
  return new Response(JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } });
};

test('pub search: words in hybrid mode; a tag in keyword mode; platform and offset; publications left out', async () => {
  const r = await searchPubs('webtiles', { fetchImpl: answer(PUBS.webtiles) });
  const u = new URL(answer.last);
  assert.equal(`${u.origin}${u.pathname}`, PUB_SEARCH.url);
  assert.deepEqual(Object.fromEntries(u.searchParams), { q: 'webtiles', mode: 'hybrid', format: 'v2', limit: '20' });
  assert.equal(r.results.length, 5, 'the publication result is left out');
  assert.equal(r.hasMore, true);
  assert.equal(r.nextOffset, 5);
  assert.deepEqual(r.results[0], {
    uri: `at://${CAFE}/site.standard.document/3mwu6ozmlu324`, did: CAFE, collection: 'site.standard.document', rkey: '3mwu6ozmlu324',
    title: 'A Live Gallery of Every Web Tile', snippet: '...a history of when each tile was first seen. - More under /webtiles/.',
    createdAt: '2026-10-01T06:00:00.000Z', platform: 'other', basePath: 'thunderbird.cafe', path: '/blog/web-tiles-gallery', handle: '',
    url: 'https://thunderbird.cafe/blog/web-tiles-gallery',
  });
  assert.equal(r.results[4].platform, 'whitewind');
  const t = await searchPubs('', { tag: 'webtiles', platform: 'leaflet', offset: 20, fetchImpl: answer(PUBS.tag) });
  assert.deepEqual(Object.fromEntries(new URL(answer.last).searchParams), { tag: 'webtiles', mode: 'keyword', platform: 'leaflet', format: 'v2', limit: '20', offset: '20' });
  assert.equal(t.results.length, 2);
  assert.equal(t.hasMore, false);
  const none = await searchPubs('zzqxjvbwkplmn', { fetchImpl: answer(PUBS.none) });
  assert.deepEqual(none, { results: [], hasMore: false, nextOffset: null, mode: 'hybrid' });
  assert.deepEqual(await searchPubs('  ', { fetchImpl: answer(PUBS.none) }), { results: [], hasMore: false, nextOffset: null, mode: '' }, 'nothing to ask');
  await searchPubs('x', { platform: 'not-one', fetchImpl: answer(PUBS.none) });
  assert.equal(new URL(answer.last).searchParams.has('platform'), false, 'only known platforms');
});

test('pub search: an error or an unreadable answer is a NetError', async () => {
  await assert.rejects(searchPubs('x', { fetchImpl: answer({}, 503) }), /pub search answered 503/);
  await assert.rejects(searchPubs('x', { fetchImpl: answer({ nope: 1 }) }), /couldn't be read/);
});

test("a result is read carefully: odd addresses and fields dropped, web addresses https only", () => {
  assert.equal(readPubResult({ uri: 'https://x' }), null);
  assert.equal(readPubResult({ uri: 'at://not-a-did/site.standard.document/x' }), null);
  assert.equal(readPubResult({ type: 'publication', uri: `at://${CAFE}/site.standard.publication/x` }), null);
  const r = readPubResult({ uri: `at://${CAFE}/site.standard.document/abc`, url: 'javascript:alert(1)', basePath: 'thunderbird.cafe', path: '/blog/x', platform: 'Other!' });
  assert.equal(r.url, 'https://thunderbird.cafe/blog/x', 'built from basePath and path instead');
  assert.equal(r.platform, 'other');
  assert.equal(r.title, 'Untitled');
  assert.equal(readPubResult({ uri: `at://${CAFE}/site.standard.document/abc`, snippet: '[Webtiles](https://webtil.es/) are\n ![a picture](https://x/y.png) cool' }).snippet, 'Webtiles are cool', 'markdown links and pictures tidied in snippets');
  assert.equal(pubWebUrl({ platform: 'leaflet', basePath: 'gyst.leaflet.pub', path: '', did: CAFE, rkey: '3ldasifz7bs2l' }), 'https://gyst.leaflet.pub/3ldasifz7bs2l');
  assert.equal(pubWebUrl({ platform: 'whitewind', basePath: '', path: '', did: CAFE, rkey: 'abc' }), `https://whtwnd.com/${CAFE}/abc`);
});

test("Raku's page policy already lets it ask pub search (connect-src https:), and nothing new may frame", async () => {
  const { pageCsp } = await import('../src/config.js');
  const csp = pageCsp();
  assert.match(csp, /connect-src 'self' https:/);
  assert.doesNotMatch(csp, /pub-search/);
});

// ---------- search, round 2 (pub search's own syntax, Dec 21 2026) ----------

test('the words of a search: an @handle is the author (once, outside quotes); quotes are phrases', () => {
  assert.deepEqual(readQuery('@zat.dev up'), { text: 'up', author: 'zat.dev', phrase: false });
  assert.deepEqual(readQuery('up @Zat.Dev'), { text: 'up', author: 'zat.dev', phrase: false }, 'anywhere, lowercased');
  assert.deepEqual(readQuery('"@zat.dev" up'), { text: '"@zat.dev" up', author: '', phrase: true }, 'quoted: literal');
  assert.deepEqual(readQuery(`@${CAFE}`), { text: '', author: CAFE, phrase: false });
  assert.deepEqual(readQuery('@a.com @b.com tiles'), { text: '@b.com tiles', author: 'a.com', phrase: false }, 'one author');
  assert.deepEqual(readQuery('python "machine learning'), { text: 'python "machine learning', author: '', phrase: true }, 'an unclosed quote is a phrase');
  assert.deepEqual(readQuery('me@example tiles'), { text: 'me@example tiles', author: '', phrase: false }, 'not a handle');
});

test('dates: Past week, month, year as a YYYY-MM-DD date; any time none', () => {
  const now = Date.parse('2026-12-21T12:00:00Z');
  assert.equal(sinceFor('week', now), '2026-12-14');
  assert.equal(sinceFor('month', now), '2026-11-20');
  assert.equal(sinceFor('year', now), '2025-12-20');
  assert.equal(sinceFor('', now), '');
  assert.equal(sinceFor('toString', now), '', 'only the named ranges');
});

test('keyword mode when a tag, a date or a quote needs it; hybrid otherwise', () => {
  assert.equal(pubMode({ text: 'webtiles' }), 'hybrid');
  assert.equal(pubMode({ text: '"web tiles"' }), 'keyword');
  assert.equal(pubMode({ text: 'x', since: '2026-12-14' }), 'keyword');
  assert.equal(pubMode({ tag: 'webtiles' }), 'keyword');
});

test('the search help card: its title, six rows as data, what is not there yet; and the search box names standard.site', () => {
  const { title, rows, notYet } = PUB_SEARCH.help;
  assert.equal(title, 'Searching standard.site posts');
  assert.deepEqual(rows.map((r) => r.code || r.name), ['tiles games', '"web tiles"', '"tiles" "leaflet"', '@handle tiles', 'The date row', 'Tagged webtiles']);
  for (const r of rows) assert.ok(r.text && !r.code !== !r.name, 'each row has its words, and either code or a name');
  assert.match(rows[0].text, /prefix-searched \(truncated\) if it\u2019s three letters or more/);
  assert.match(notYet, /^Not yet: AND, NOT, title-only or sorting by date\./);
  // the examples do what the card says: quotes mean keyword mode, bare words don't
  assert.deepEqual(rows.filter((r) => r.code).map((r) => pubMode({ text: r.code })), ['hybrid', 'keyword', 'keyword', 'hybrid']);
  const src = readFileSync(new URL('../src/discover.js', import.meta.url), 'utf8');
  assert.ok(src.includes("placeholder: 'Search tiles and standard.site posts'"));
  assert.ok(!src.includes('Search tiles and posts'));
});

test('pub search is asked with the author, the date and the mode', async () => {
  await searchPubs('@zat.dev up', { fetchImpl: answer(PUBS.none) });
  assert.deepEqual(Object.fromEntries(new URL(answer.last).searchParams), { q: 'up', mode: 'hybrid', author: 'zat.dev', format: 'v2', limit: '20' });
  await searchPubs(`@${CAFE}`, { fetchImpl: answer(PUBS.none) });
  assert.deepEqual(Object.fromEntries(new URL(answer.last).searchParams), { mode: 'hybrid', author: CAFE, format: 'v2', limit: '20' }, 'an author alone is a search');
  const r = await searchPubs('"web tiles" raku', { since: '2026-12-14', fetchImpl: answer(PUBS.none) });
  assert.deepEqual(Object.fromEntries(new URL(answer.last).searchParams), { q: '"web tiles" raku', mode: 'keyword', since: '2026-12-14', format: 'v2', limit: '20' });
  assert.equal(r.mode, 'keyword');
  await searchPubs('x', { since: 'last week', fetchImpl: answer(PUBS.none) });
  assert.equal(new URL(answer.last).searchParams.has('since'), false, 'only a date');
});

test('Newest first re-orders the posts loaded (undated last), leaving the list as it was', async () => {
  const r = await searchPubs('webtiles', { fetchImpl: answer(PUBS.webtiles) });
  const before = r.results.map((x) => x.title);
  const sorted = newestFirst([...r.results, { uri: 'x', createdAt: '' }]);
  assert.deepEqual(sorted.map((x) => x.createdAt.slice(0, 10)), ['2026-12-14', '2026-12-01', '2026-12-01', '2026-10-03', '2026-10-01', '']);
  assert.deepEqual(r.results.map((x) => x.title), before);
});
