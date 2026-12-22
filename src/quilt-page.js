// A webquilt post's own page (claude/raku-webquilt-reader-plan.md, WQ1 to WQ9): a standard.site document, a note or a
// reply made with webquilting.net, drawn by Raku its own way from the record's blocks (webquilt.js), as text nodes and
// pictures. The record's own html and css are never read; no patch tile runs (the easy level). The look is Raku's own
// (WQ8): the title, the author (avatar from Bluesky's picture server, as tile posts), the date in the reader's own time
// zone, and "See it on its site ↗" through the link message.
//
//   - paragraphs, headings, quotes, lists, code, rules; bold, italic, code, strikethrough; links through the link message
//     (an address Raku opens, such as a tile or another webquilt post, opens here); mentions open the account's tiles.
//   - Image (WQ5): the photo downloaded from the author's server, its CID and its kind checked from the bytes, shown as
//     a blob: picture; over 5 MB, or with the browser's data saver on, behind "Show photo (… MB)".
//   - Web Tile (WQ13): the tile as a tile post shows it, its banner, Play here in the post, the new-tab arrow.
//   - Embed (WQ7): a card, "Open ↗" through the link message; a page on thunderbird.cafe (WQ12, WEBQUILT.playHosts) also
//     "Play here", in a walled-off frame. Any other patch: the same card with the patch tile's name, "Raku can't draw
//     this block yet" and "See it on the post's site ↗".
//   - Moderation (WQ9): a hidden author hides the post; an account's adult labels (or the post's own) blur its
//     pictures; a patch tile on the hide list turns only its block into "This block isn't shown."; a content warning
//     veils the post until "Show post".
//   - Any other standard.site post (Dec 21 2026, standard.js): a Leaflet post from its blocks (text, headings, lists,
//     quotes, code, pictures from the author's server, embedded Bluesky posts as Raku's post cards, web pages as cards);
//     a plain-text post (Sequoia, pckt, Offprint, GreenGale) from its textContent, light markdown read, MDX lines and
//     component tags left out. A line that is only a tile's address plays that tile by Raku's own rule: a tile that only
//     draws itself (a view patch, tier static) starts in the article while "Start tiles in articles" is on; any other
//     gets the card with Play here. A web link to such a post (pub-link) is found first: its account from the link, the
//     sites Raku knows, or the site's /.well-known/site.standard.publication; then its record by key or by path.
//   - A document Raku can't read (WhiteWind, or no text at all): a small card and "Open on its site ↗".
//   - The Article Poll (claude/webquilt-view-patch-plan.md, round 3, PP1 to PP12): thunderbird.cafe's poll patch sits
//     in the article like a seamless patch and may ask Raku to save the reader's vote; Raku counts everyone's and hands
//     the poll its counts (pollTalk). A copy of it from another account keeps the card, and nothing it sends is saved.

import { h } from './cards.js';
import { icon } from './icons.js';
import { fetchJson, formatBytes } from './net.js';
import { sniffPicture } from './moderation.js';
import { rawCid } from './tables/pinned.js';
import { WEBQUILT, TAKEDOWNS_PAGE } from './config.js';
import { accountPageUri, parseTarget, opensHere, opensOutside, atUri } from './address.js';
import { playCard } from './discover.js';
import { describeTile } from './tiles.js';
import { articlePoll, pollPlaces, readPoll, fingerprint } from './votes.js';
import { readQuilt, quiltBlocks, quiltPatch, photoChoice, findByPath, siteAddress, quiltDate, quiltTabTitle, splitAtUri, viewInit,
  seamless, seamHeight, rakuTheme, createSeamPool, canPlayHere, embedHeight, canShowItself } from './webquilt.js';
import { leafletNodes, textNodes, formatWord, wellKnownDid } from './standard.js';
import { readPost } from './posts.js';
import { postCard } from './post-card.js';
import { STANDARD } from './config.js';

const KIND_WORD = { document: 'Webquilt post', note: 'Webquilt note', reply: 'Webquilt reply' };

/** Find a document by its path in an account's records (WQ3): listRecords, a page at a time. → { uri, rkey } or null */
export async function findDocument({ resolver, did, path, fetchImpl = globalThis.fetch, limits = WEBQUILT }) {
  const { pds } = await resolver.account(did);
  let cursor = null;
  for (let i = 0; i < limits.listPages; i++) {
    let url = `${pds}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(did)}&collection=${limits.document}&limit=${limits.pageSize}`;
    if (cursor) url += `&cursor=${encodeURIComponent(cursor)}`;
    const r = await fetchJson(url, { timeoutMs: 10000, maxBytes: 16 * 1024 * 1024, fetchImpl });
    if (!r.ok || !Array.isArray(r.json?.records)) throw Object.assign(new Error("The account's server didn't list its posts."), { code: 'upstream' });
    const hit = findByPath(r.json.records, path);
    if (hit) { const s = splitAtUri(hit.uri); return s ? { uri: hit.uri, rkey: s.rkey } : null; }
    cursor = r.json.records.length === limits.pageSize && typeof r.json.cursor === 'string' ? r.json.cursor : null;
    if (!cursor) break;
  }
  return null;
}

export function drawQuiltPage(ctx, target) {
  const { p, tab, tabs, resolver, moderation, drawChrome, alive, linkMessage, files } = ctx;
  p.title = target.kind === 'pub-link' ? 'Post' : 'Webquilt post';
  p.shownAddress = target.uri;
  p.keep = null;
  p.state = 'loading';
  drawChrome();
  const urls = [];
  const cleanups = [];            // (seamless patches: their frames and the switch's listeners, SV6)
  const before = p.dispose;
  // (a Web Tile block playing here stops when the page goes, as on a tile post's page; no Autoplay here)
  ctx.auto = null;
  p.dispose = () => { ctx.player?.stop(); for (const f of cleanups.splice(0)) { try { f(); } catch { /* fine */ } } for (const u of urls.splice(0)) URL.revokeObjectURL(u); if (before) before(); };
  const status = h('p', { class: 'dv-status', role: 'status' }, 'Finding this post…');
  const page = h('div', { class: 'tp-page wq-page' }, status);
  p.el.append(page);

  const note = (title, state, ...words) => {
    page.replaceChildren(h('p', { class: 'post-note tpp-note' }, ...words));
    p.title = title;
    p.state = state;
    drawChrome();
  };
  const gone = (words = "There's no post at that address (it may have been deleted).") => note('No such post', 'error', words);
  const hidden = () => note('Not shown', 'hidden', "This post isn't shown in Raku. ",
    h('a', { href: TAKEDOWNS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'Reporting and takedowns ↗'));

  const notFound = (words) => {
    page.replaceChildren(h('p', { class: 'post-note tpp-note' }, words, ' ',
      h('button', { type: 'button', class: 'linkish', onclick: () => linkMessage.show({ url: target.uri, from: 'A link pasted into Raku.' }) }, 'Open it on its site ', icon('newtab', 13))));
    p.title = 'Post';
    p.state = 'error';
    drawChrome();
  };

  (async () => {
    // A web link to a post (Dec 21 2026): whose site it is first.
    let actor = target.actor;
    if (target.kind === 'pub-link' && !actor) {
      status.textContent = 'Finding whose site this is…';
      actor = await siteOwner(target.host);
      if (!alive()) return;
      if (!actor) { notFound("Raku can't tell whose site this is yet (searching for its posts teaches Raku), so it can't find this post."); return; }
    }
    const did = await resolver.didFor(actor);
    if (!alive()) return;
    if (await moderation.isAccountHidden(did)) { if (alive()) hidden(); return; }
    let collection = target.collection;
    let rkey = target.rkey;
    if (target.kind === 'pub-link') {
      status.textContent = 'Finding this post…';
      const found = await findPubPost({ resolver, did, target });
      if (!alive()) return;
      if (!found) { notFound("Raku couldn't find this post among the account's posts."); return; }
      if (found.whitewind) {
        page.replaceChildren(drawWhiteWind({ ctx, target, did, rec: found.whitewind }));
        p.title = found.whitewind.value?.title ? String(found.whitewind.value.title).slice(0, 200) : 'WhiteWind post';
        p.state = 'ready';
        drawChrome();
        return;
      }
      collection = WEBQUILT.document;
      rkey = found.rkey;
    }
    if (target.kind === 'quilt-link') {
      status.textContent = 'Finding this post on its site…';
      const found = await findDocument({ resolver, did, path: target.path });
      if (!alive()) return;
      if (!found) { gone(`There's no post at ${target.path} on @${target.actor}'s site that Raku can find.`); return; }
      collection = WEBQUILT.document;
      rkey = found.rkey;
    }
    const rec = await resolver.record(did, collection, rkey);
    if (!alive()) return;
    const q = readQuilt(rec, { did, collection, rkey });
    if (!q) { gone(); return; }
    if (target.kind === 'quilt-link' || target.kind === 'pub-link') { p.shownAddress = q.uri; drawChrome(); }
    const [prof, site] = await Promise.all([
      moderation.profile(did).catch(() => ({})),
      publicationOf(resolver, q).catch(() => ''),
    ]);
    if (!alive()) return;
    if (prof.hidden) { hidden(); return; }
    const handle = prof.handle || (await resolver.checkedHandle(did).catch(() => null)) || '';
    if (!alive()) return;
    const who = { did, handle, displayName: prof.displayName || '', avatar: prof.avatar || null };
    const view = { ctx, q, who, site: site || (target.kind === 'pub-link' ? target.uri : ''), urls, blur: !!prof.blur || q.adult, patchReads: new Map(), cleanups, seams: createSeamPool() };
    const readable = q.format === 'leaflet' || q.format === 'text';
    page.replaceChildren(q.webquilt ? drawPost(view) : readable ? drawArticle(view) : drawOther(view));
    p.title = q.webquilt ? quiltTabTitle(q, handle) : (q.title || (readable ? 'Post' : 'A post'));
    p.state = 'ready';
    drawChrome();
  })().catch((err) => {
    if (!alive()) return;
    if (err && (err.code === 'not-found' || err.code === 'no-handle')) { gone(); return; }
    note(target.kind === 'pub-link' ? 'Post' : 'Webquilt post', 'error', "Couldn't reach the post's server just now. ",
      h('button', { type: 'button', class: 'linkish', onclick: () => tabs.go(tab.id, target.uri) }, 'Try again'));
  });

  return page;
}

// The post's web address: its publication's url plus the document's path (WQ8). '' when unknown.
async function publicationOf(resolver, q) {
  if (q.kind !== 'document') return '';
  if (/^https:\/\//.test(q.site)) return siteAddress(q.site, q.path);
  const s = splitAtUri(q.site);
  if (!s || s.collection !== WEBQUILT.publication) return '';
  const pub = await resolver.record(s.did, s.collection, s.rkey);
  return siteAddress(pub?.value?.url, q.path);
}

// A site's owner, for a pasted link (Dec 21 2026): the sites Raku knows (address.js has the same table), else the site's
// own /.well-known/site.standard.publication, when the site lets Raku read it (thunderbird.cafe does; Leaflet's
// custom domains don't). → a DID or ''.
let ownerOf = (host) => STANDARD.knownSites[host] || '';
export function useSiteOwners(get) { if (typeof get === 'function') ownerOf = get; }
async function siteOwner(host, fetchImpl = globalThis.fetch) {
  const known = ownerOf(host);
  if (known) return known;
  try {
    const r = await fetchImpl(`https://${host}/.well-known/site.standard.publication`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout?.(6000) });
    if (!r.ok) return '';
    return wellKnownDid((await r.text()).slice(0, 600));
  } catch { return ''; }
}

/**
 * A pasted link's post among the account's records (Dec 21 2026): by its record key when the link holds one (Leaflet,
 * WhiteWind), else by its path. A WhiteWind post that isn't a standard.site document: its own record, for the card.
 * → { rkey } | { whitewind: record } | null
 */
export async function findPubPost({ resolver, did, target, fetchImpl = globalThis.fetch }) {
  if (target.rkey) {
    try {
      const rec = await resolver.record(did, WEBQUILT.document, target.rkey);
      if (rec && rec.value) return { rkey: target.rkey };
    } catch (err) { if (!err || err.code !== 'not-found') throw err; }
    if (target.platform === 'whitewind') {
      try {
        const ww = await resolver.record(did, STANDARD.whitewindCollection, target.rkey);
        if (ww && ww.value) return { whitewind: ww };
      } catch (err) { if (!err || err.code !== 'not-found') throw err; }
      return null;
    }
  }
  if (!target.path) return null;
  const found = await findDocument({ resolver, did, path: target.path, fetchImpl });
  return found ? { rkey: found.rkey } : null;
}

// ---------- the post ----------

function header(view, { kindWord }) {
  const { ctx, q, who, site } = view;
  const { tabs, tab, linkMessage } = ctx;
  const date = quiltDate(q.time);
  const av = h('span', { class: 'post-av' }, who.avatar ? h('img', { src: who.avatar, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }) : null);
  const by = h('button', { type: 'button', class: 'post-who', title: 'Their tiles in Raku', onclick: () => tabs.go(tab.id, accountPageUri(who.did)) },
    av, h('span', { class: 'post-names' },
      who.displayName ? h('span', { class: 'post-name' }, who.displayName) : null,
      h('span', { class: 'post-handle' }, who.handle ? `@${who.handle}` : who.did)));
  const onSite = site ? h('button', { type: 'button', class: 'linkish wq-onsite', onclick: () => linkMessage.show({ url: site, from: `${fromWho(who, view.word)}: the post on its own site.` }) },
    'See it on its site ', icon('newtab', 13)) : null;
  return h('header', { class: 'wq-head' },
    h('p', { class: 'wq-kind' }, kindWord),
    q.kind === 'document' && q.title ? h('h1', { class: 'wq-title' }, q.title) : null,
    h('div', { class: 'wq-byline' }, by,
      date.text ? h('time', { class: 'wq-date', datetime: q.time, title: date.title }, date.text) : null,
      onSite));
}
const fromWho = (who, word = 'webquilt post') => (who.handle ? `A ${word} by @${who.handle}` : `A ${word}`);

function drawPost(view) {
  const { ctx, q } = view;
  const art = h('article', { class: 'wq-post', 'data-uri': q.uri }, header(view, { kindWord: KIND_WORD[q.kind] }));
  if (q.kind === 'reply' && q.parent) art.append(replyLine(view));
  const nodes = quiltBlocks(q.blocks);
  // PP2: each Article Poll's place among the article's polls (only documents: a vote's subject is the article).
  view.places = q.kind === 'document'
    ? pollPlaces(nodes, async (n) => articlePoll(n.patch.did, await patchRecord(view, n)) === 'ours').catch(() => new Map())
    : Promise.resolve(new Map());
  const body = h('div', { class: 'wq-body' }, drawNodes(view, nodes));
  if (!body.childNodes.length) body.append(h('p', { class: 'post-note' }, 'This post has nothing Raku can draw.'));
  if (q.contentWarning) {
    const veil = h('div', { class: 'post-warn wq-warn' },
      h('p', {}, 'Content warning: ', q.contentWarning),
      h('button', { type: 'button', onclick: () => veil.replaceWith(body) }, 'Show post'));
    art.append(veil);
  } else art.append(body);
  return art;
}

// A reply: what it answers, opened here when Raku can (WQ2).
function replyLine(view) {
  const { ctx, q } = view;
  const t = parseTarget(q.parent);
  const open = t.ok && opensHere(t) ? () => ctx.tabs.go(ctx.tab.id, t.uri) : () => ctx.linkMessage.show({ record: { uri: q.parent }, from: 'What a webquilt reply answers.' });
  return h('p', { class: 'wq-reply-to' }, 'A reply. ', h('button', { type: 'button', class: 'linkish', onclick: open }, 'Open what it answers'));
}

// Any other standard.site post Raku reads (Dec 21 2026): a Leaflet post from its blocks, a plain-text one from its
// textContent, drawn by the same code as webquilt posts' text; tiles on lines of their own play by Raku's rule.
function drawArticle(view) {
  const { q } = view;
  view.word = q.format === 'leaflet' ? 'Leaflet post' : 'post';
  const art = h('article', { class: `wq-post wq-std wq-${q.format}`, 'data-uri': q.uri, 'data-format': q.format }, header(view, { kindWord: formatWord(q.format) }));
  const nodes = q.format === 'leaflet' ? leafletNodes(q.leaflet) : textNodes(q.textContent);
  view.bskyPosts = bskyPosts(view, nodes);
  const body = h('div', { class: 'wq-body' }, drawNodes(view, nodes));
  if (!body.childNodes.length) body.append(h('p', { class: 'post-note' }, 'This post has nothing Raku can draw.'));
  art.append(body);
  return art;
}

// A standard.site document Raku can't read yet (no blocks it knows, no text).
function drawOther(view) {
  const { ctx, q, who, site } = view;
  const date = quiltDate(q.time);
  const open = site
    ? h('button', { type: 'button', class: 'wq-open', onclick: () => ctx.linkMessage.show({ url: site, from: `${who.handle ? `A post by @${who.handle}` : 'A post'} that Raku can't draw yet.` }) },
      'Open on its site ', icon('newtab', 14))
    : h('button', { type: 'button', class: 'wq-open', onclick: () => ctx.linkMessage.show({ record: { uri: q.uri }, from: "A post Raku can't draw yet." }) },
      'Open in an explorer ', icon('newtab', 14));
  return h('article', { class: 'wq-other', 'data-uri': q.uri },
    h('p', { class: 'wq-kind' }, 'A post'),
    h('h1', { class: 'wq-title' }, q.title || 'Untitled'),
    h('p', { class: 'wq-other-by' }, who.handle ? `@${who.handle}` : who.did, date.text ? ` · ${date.text}` : ''),
    h('p', { class: 'post-note' }, "Raku can't draw this post yet: it has no text or blocks Raku knows."),
    open);
}

// A WhiteWind post (its own collection, markdown): the card for now.
function drawWhiteWind({ ctx, target, did, rec }) {
  const title = rec.value && typeof rec.value.title === 'string' ? rec.value.title.slice(0, 300) : '';
  return h('article', { class: 'wq-other', 'data-uri': `at://${did}/${STANDARD.whitewindCollection}/${target.rkey}` },
    h('p', { class: 'wq-kind' }, 'A WhiteWind post'),
    h('h1', { class: 'wq-title' }, title || 'Untitled'),
    h('p', { class: 'post-note' }, "Raku doesn't read WhiteWind posts yet."),
    h('button', { type: 'button', class: 'wq-open', onclick: () => ctx.linkMessage.show({ url: target.uri, from: 'A WhiteWind post.' }) }, 'Open on its site ', icon('newtab', 14)));
}

// The Bluesky posts a post embeds, read together (25 to a request) when the post is drawn. → Map uri → Promise<view|null>
function bskyPosts(view, nodes) {
  const uris = [];
  const walk = (list) => { for (const n of list || []) { if (n.t === 'bsky') uris.push(n.uri); if (n.kids) walk(n.kids); if (n.items) n.items.forEach(walk); } };
  walk(nodes);
  const map = new Map();
  const reads = view.ctx.discover?.reads;
  const list = [...new Set(uris)];
  for (let i = 0; i < list.length; i += STANDARD.bskyAtOnce) {
    const part = list.slice(i, i + STANDARD.bskyAtOnce);
    const job = reads ? reads.getPosts(part).catch(() => []) : Promise.resolve([]);
    for (const u of part) map.set(u, job.then((views) => views.find((v) => v && v.uri === u) || null));
  }
  return map;
}

// ---------- blocks, drawn as text nodes and pictures ----------

function drawNodes(view, nodes) {
  return nodes.map((n) => drawNode(view, n)).filter(Boolean);
}

function drawNode(view, n) {
  switch (n.t) {
    case 'p': return h('p', { class: n.lines ? 'wq-p wq-lines' : 'wq-p' }, drawSegs(view, n.segs));
    case 'h': return h(`h${Math.min(6, Math.max(2, n.level + 1))}`, { class: 'wq-h' }, drawSegs(view, n.segs));
    case 'code': return h('pre', { class: 'wq-code' }, h('code', {}, n.text));
    case 'hr': return h('hr', { class: 'wq-hr' });
    case 'quote': return h(n.plain ? 'div' : 'blockquote', { class: n.plain ? 'wq-group' : 'wq-quote' }, drawNodes(view, n.kids));
    case 'list': return h(n.ordered ? 'ol' : 'ul', { class: 'wq-list' }, n.items.map((kids) => h('li', {}, drawNodes(view, kids))));
    case 'item': return h('div', { class: 'wq-group' }, drawNodes(view, n.kids));
    case 'patch': return drawPatch(view, n);
    case 'tile': return drawTileLine(view, n);
    case 'img': return h('div', { class: 'wq-block' }, drawImage(view, { blob: n.blob, alt: n.alt, width: n.width, height: n.height, caption: [] }));
    case 'bsky': return drawBsky(view, n);
    case 'embed': return h('div', { class: 'wq-block' }, drawEmbedLink(view, n));
    default: return null;
  }
}

function drawSegs(view, segs) {
  const styled = (s) => {
    let el = document.createTextNode(s.text);
    if (s.code) el = h('code', {}, el);
    if (s.bold) el = h('strong', {}, el);
    if (s.italic) el = h('em', {}, el);
    if (s.strike) el = h('s', {}, el);
    return el;
  };
  // Pieces of one link (or mention) side by side, styled differently ("wq cli": bold, then plain), make one button, so
  // the space between them stays.
  const out = [];
  for (let i = 0; i < segs.length;) {
    const s = segs[i];
    const key = s.link ? `l ${s.link}` : s.mention ? `m ${s.mention}` : null;
    if (!key) { out.push(styled(s)); i++; continue; }
    const run = [];
    while (i < segs.length && (segs[i].link ? `l ${segs[i].link}` : segs[i].mention ? `m ${segs[i].mention}` : null) === key) run.push(segs[i++]);
    out.push(s.link
      ? h('button', { type: 'button', class: 'post-link', title: s.link, onclick: () => goLink(view, s.link) }, run.map(styled))
      : h('button', { type: 'button', class: 'post-link', title: 'Their tiles in Raku', onclick: () => view.ctx.tabs.go(view.ctx.tab.id, accountPageUri(s.mention)) }, run.map(styled)));
  }
  return out;
}

// A link in a post (WQ6): an address Raku opens (a tile, a webquilt post, an account) opens in this tab; a record that
// opens outside gets the record's message; any other link, the link message.
function goLink(view, link) {
  const { ctx, who } = view;
  const t = parseTarget(link);
  if (t.ok && opensHere(t) && t.kind !== 'search') { ctx.tabs.go(ctx.tab.id, t.uri); return; }
  if (t.ok && opensOutside(t.kind) && /^at:\/\//i.test(link)) { ctx.linkMessage.show({ record: { uri: link }, from: `A link in ${fromWho(who, view.word).replace(/^A /, 'a ')}.` }); return; }
  if (/^https?:\/\//i.test(link)) ctx.linkMessage.show({ url: link, from: `A link in ${fromWho(who, view.word).replace(/^A /, 'a ')}.` });
}

// ---------- patches ----------

function drawPatch(view, n) {
  const { ctx } = view;
  const holder = h('div', { class: `wq-block${n.align ? ` wq-${n.align}` : ''}` }, h('p', { class: 'post-note' }, 'Loading this block…'));
  (async () => {
    if (await ctx.moderation.isHidden(n.patch.did, n.patch.rkey)) { holder.replaceChildren(h('p', { class: 'post-note wq-hidden' }, "This block isn't shown.")); return; }
    const rec = await patchRecord(view, n);
    const what = quiltPatch(n, rec);
    if (what.kind === 'image') holder.replaceChildren(drawImage(view, what));
    else if (what.kind === 'embed') holder.replaceChildren(drawEmbed(view, what));
    else if (what.kind === 'tile') holder.replaceChildren(drawWebTile(view, what));
    else if (what.kind === 'view') holder.replaceChildren(drawViewPatch(view, what, n, rec));
    else holder.replaceChildren(drawUnknown(view, what, n));
  })().catch(() => holder.replaceChildren(drawUnknown(view, { name: '' })));
  return holder;
}

// A patch block's tile record, read once per page (null when it couldn't be read).
function patchRecord(view, n) {
  const key = `${n.patch.did} ${n.patch.rkey}`;
  if (!view.patchReads.has(key)) view.patchReads.set(key, view.ctx.resolver.tileRecord(n.patch.did, n.patch.rkey).catch(() => null));
  return view.patchReads.get(key);
}

// One card for Embed and for patches Raku can't draw (WQ7); pic: a holder for the patch tile's icon (unknown patches).
function card({ badge, title, words, button, pic = null }) {
  const words2 = h('div', { class: 'wq-card-text' },
    h('p', { class: 'wq-card-badge' }, badge),
    title ? h('p', { class: 'wq-card-title' }, title) : null,
    words ? h('p', { class: 'wq-card-words' }, words) : null,
    button);
  return h('div', { class: `wq-card${pic ? ' wq-card-pic' : ''}` }, pic, words2);
}

// Embed (WQ7, WQ12): a card; a page on WEBQUILT.playHosts also gets "Play here", which puts the page in a walled-off
// frame at the post's height (its own site's address, scripts and new windows; no camera, microphone or full screen;
// it can't move Raku's page; no referrer). "Stop" puts the card back.
function drawEmbed(view, e) {
  const open = () => h('button', { type: 'button', class: 'wq-open', onclick: () => goLink(view, e.url) }, 'Open ', icon('newtab', 14));
  const box = h('div', { class: 'wq-embed' });
  const showCard = () => box.replaceChildren(card({
    badge: `Embedded page · ${e.host}`,
    title: e.title || e.host,
    words: e.caption,
    button: h('div', { class: 'wq-card-buttons' },
      e.playable ? h('button', { type: 'button', class: 'wq-open wq-play', onclick: play }, icon('play', 14), 'Play here') : null,
      open()),
  }));
  const play = () => {
    const frame = h('iframe', { class: 'wq-frame', src: e.url, title: e.title || e.host, sandbox: WEBQUILT.embedSandbox, allow: WEBQUILT.embedAllow,
      referrerpolicy: 'no-referrer', height: String(e.height) });
    box.replaceChildren(
      h('div', { class: 'wq-frame-bar' },
        h('span', { class: 'wq-card-badge' }, `${e.title || e.host} · ${e.host}`),
        h('button', { type: 'button', class: 'linkish wq-stop', onclick: showCard }, 'Stop')),
      frame);
  };
  showCard();
  return box;
}

function drawUnknown(view, u, n = null) {
  const { ctx, site, who } = view;
  // The patch tile's own icon (its manifest's first icon), drawn as a picture only, fetched and checked as card pictures.
  let pic = null;
  if (u.icon && n) {
    pic = h('span', { class: 'wq-patch-icon', 'aria-hidden': 'true' });
    ctx.resolver.account(n.patch.did).then(({ pds }) => ctx.kit.picture(pic, { pds, did: n.patch.did, cid: u.icon, alt: '' })).catch(() => {});
  }
  return card({
    pic,
    badge: u.name ? `${u.name} · a patch tile` : 'A patch block',
    title: null,
    words: "Raku can't draw this block yet.",
    button: site ? h('button', { type: 'button', class: 'wq-open', onclick: () => ctx.linkMessage.show({ url: site, from: `${fromWho(who)}: the post on its own site.` }) },
      "See it on the post's site ", icon('newtab', 14)) : null,
  });
}

// A Web Tile block (WQ13): the tile as a tile post shows it (playCard: its banner, name, by @handle, Play here in the
// post, the new-tab arrow), checked against the hide list first; a block pinned to a version that's no longer the tile's
// says so and doesn't play (as tile posts). The post's own title and caption for it go under the card.
function drawWebTile(view, w) {
  const { ctx } = view;
  const box = h('div', { class: 'wq-tile' });
  const say = (words) => box.replaceChildren(h('p', { class: 'post-note wq-hidden' }, words));
  const under = [w.title, w.caption].filter(Boolean).join(' · ');
  (async () => {
    const did = await ctx.resolver.didFor(w.actor);
    if (await ctx.moderation.isHidden(did, w.rkey)) { say("This block isn't shown."); return; }
    const [rec, acct] = await Promise.all([ctx.resolver.tileRecord(did, w.rkey), ctx.resolver.account(did)]);
    const d = describeTile(rec);
    if (!d.ok) { say("This tile can't be shown."); return; }
    if (w.pin && rec.cid !== w.pin) { say('This tile has changed since the post was written, so it isn\'t played here.'); return; }
    const t = { uri: atUri(did, w.rkey), did, rkey: w.rkey };
    const c = playCard(ctx, t);
    box.replaceChildren(...[c.el, under ? h('p', { class: 'wq-caption wq-tile-caption' }, under) : null].filter(Boolean));
    c.ready({ d, pds: acct.pds, alt: w.caption || d.description || d.name || '' });
    ctx.resolver.checkedHandle(did).then((hd) => c.set({ by: hd || '' }));
  })().catch((err) => say(err && err.code === 'not-found' ? "This tile can't be shown (it may have been deleted)." : "Couldn't reach the tile's server just now."));
  box.append(h('p', { class: 'post-note' }, 'Loading the tile…'));
  return box;
}

// A tile named on a line of its own in any post (Dec 21 2026): played by Raku's own rule, not the post's. A tile that
// says it only draws itself (a view patch, tier static; webquilt.js canShowItself) is drawn as a view patch block with
// no settings, so it starts in the article while "Start tiles in articles" is on; any other tile gets the card with
// Play here (drawWebTile). A line pinned to a version (?cid=) that's no longer the tile's says so, as Web Tile blocks.
function drawTileLine(view, n) {
  const { ctx } = view;
  const box = h('div', { class: 'wq-block wq-tile-line', 'data-tile': `at://${n.actor}/ing.dasl.masl/${n.rkey}` }, h('p', { class: 'post-note' }, 'Loading the tile…'));
  const asCard = () => box.replaceChildren(drawWebTile(view, { actor: n.actor, rkey: n.rkey, pin: n.pin, title: '', caption: '' }));
  (async () => {
    const did = await ctx.resolver.didFor(n.actor);
    if (await ctx.moderation.isHidden(did, n.rkey)) { box.replaceChildren(h('p', { class: 'post-note wq-hidden' }, "This tile isn't shown.")); return; }
    const rec = await ctx.resolver.tileRecord(did, n.rkey);
    const tile = rec && rec.value && typeof rec.value.tile === 'object' ? rec.value.tile : null;
    if (!canShowItself(tile) || (n.pin && rec.cid !== n.pin)) { asCard(); return; }
    const pn = { t: 'patch', patch: { uri: `at://${did}/ing.dasl.masl/${n.rkey}`, cid: rec.cid, did, rkey: n.rkey }, attrs: {}, slots: {}, align: '' };
    const v = quiltPatch(pn, rec);
    if (v.kind !== 'view') { asCard(); return; }
    box.replaceChildren(drawViewPatch(view, v, pn, rec));
  })().catch(() => asCard());
  return box;
}

// An embedded Bluesky post (Leaflet's bskyPost block): Raku's own post card, read with the post's others (bskyPosts),
// checked as Tile news checks posts (Bluesky's labels, the hide list).
function drawBsky(view, n) {
  const { ctx } = view;
  const box = h('div', { class: 'wq-block wq-bsky' }, h('p', { class: 'post-note' }, 'Loading the post…'));
  const say = (words) => box.replaceChildren(h('p', { class: 'post-note wq-hidden' }, words));
  (async () => {
    const pv = await (view.bskyPosts?.get(n.uri) || Promise.resolve(null));
    if (!pv) { say("This Bluesky post isn't available."); return; }
    const post = readPost(pv);
    if (!post || post.moderation.hide || await ctx.moderation.isAccountHidden(post.did)) { say("This post isn't shown."); return; }
    const { tabs, tab, openNew, kit, resolver, moderation, linkMessage } = ctx;
    box.replaceChildren(postCard(post, {
      kit, resolver, moderation, linkMessage, from: fromWho(view.who, view.word).replace(/^A /, 'a '), app: ctx.discover?.app?.() || null,
      openTile: (uri) => tabs.go(tab.id, uri), openTileNew: (uri) => openNew(uri), openAccount: (did) => tabs.go(tab.id, accountPageUri(did)),
    }));
  })().catch(() => say("This Bluesky post couldn't be loaded."));
  return box;
}

// A web page a post embeds (Leaflet's website and iframe blocks): Embed's card (WQ7, WQ12: Play here only on
// WEBQUILT.playHosts).
function drawEmbedLink(view, n) {
  let host = '';
  try { host = new URL(n.url).hostname.replace(/^www\./, ''); } catch { host = ''; }
  return drawEmbed(view, { url: n.url, host, title: n.title, caption: n.caption, height: embedHeight(0), playable: canPlayHere(n.url) });
}

// A patch with a view mode (claude/webquilt-view-patch-plan.md, VP4, VP5): the patch tile itself, played on a click as
// a Web Tile block is (playCard: Play here, one at a time, the new-tab arrow; no Autoplay on these pages). Only the
// exact version the post pins (a patch that has changed since keeps the card). Once its page says it's ready, it is
// handed the block's settings (init, surface "view", Raku's light or dark) and then each picture the settings name,
// fetched from the post author's own server and checked against its CID (media). Nothing it sends is answered.
// Round 2 (SV1 to SV7): a static one, while "Start tiles in articles" is on (ctx.articleTiles), sits in the article with
// no card instead (drawSeam); the switch turned either way redraws the block.
function drawViewPatch(view, v, n, rec) {
  const { ctx } = view;
  const d = describeTile(rec);
  if (!d.ok || !n.patch.cid || rec.cid !== n.patch.cid) return drawUnknown(view, v, n);
  const box = h('div', { class: 'wq-tile wq-view' });
  const t = { uri: atUri(n.patch.did, n.patch.rkey), did: n.patch.did, rkey: n.patch.rkey };
  const media = (send, alive) => sendPictures(view, v.pictures, send, alive);
  // PP8: thunderbird.cafe's Article Poll (only that exact version, pinned above) sits in the article whatever its tier
  // and may vote; a copy from another account keeps the card, and nothing it sends is answered.
  const poll = articlePoll(n.patch.did, rec);
  const talk = poll === 'ours' && ctx.votes ? pollTalk(view, v, n) : {};
  const showCard = () => {
    box.className = 'wq-tile wq-view';
    box.replaceChildren(h('p', { class: 'post-note' }, 'Loading this block…'));
    (async () => {
      const acct = await ctx.resolver.account(n.patch.did);
      const patchView = { init: () => viewInit(v.attrs, v.schema, lookNow()), media, ...talk };
      const c = playCard(ctx, t, { patchView });
      box.replaceChildren(c.el);
      c.ready({ d, pds: acct.pds, alt: d.description || d.name || '' });
      ctx.resolver.checkedHandle(n.patch.did).then((hd) => c.set({ by: hd || '' }));
    })().catch(() => box.replaceChildren(drawUnknown(view, v, n)));
  };
  let seam = null;
  const draw = () => {
    if (seam) { seam.end(); seam = null; }
    const slot = ctx.player?.current;
    if (slot && box.contains(slot)) ctx.player.stop(slot);
    const small = !ctx.player?.verdict || ctx.player.verdict(d.declaredBytes, t.uri) === 'start';
    const flat = poll === 'ours' ? !!ctx.articleTiles?.on : poll === 'copy' ? false : seamless(v, ctx.articleTiles?.on);
    if (flat && small && typeof IntersectionObserver === 'function' && ctx.player?.seam) seam = drawSeam(view, { v, n, d, t, box, showCard, media, talk });
    else showCard();
  };
  draw();
  if (ctx.articleTiles && (poll === 'ours' || (poll !== 'copy' && seamless(v, true)))) {
    const off = ctx.articleTiles.onChange(() => draw());
    if (typeof off === 'function') view.cleanups.push(off);
  }
  view.cleanups.push(() => { if (seam) seam.end(); });
  return box;
}
// The Article Poll's talk with Raku (claude/webquilt-view-patch-plan.md, round 3, PP5 to PP7), for thunderbird.cafe's
// poll only. talk(send, alive), after init: the counts ({ wq: 0, type: "counts", counts, yours, closed, signedIn,
// failed? }), sent again whenever they change; the counting pass starts (kept a few minutes, as hearts) and yours is read
// from your own server. hear(payload): { wq: 0, type: "vote", choice } (a choice, or null to take the vote back) is
// saved as the current account, shown at once; signed out, "Sign in to vote", and the vote goes through after signing
// in; a sign-in from before votes, "Sign in again to vote". Closed (the block's switch): nothing is saved. A poll that
// isn't ready (no question, not 2 to 6 choices) or isn't in an article gets counts null and saves nothing.
function pollTalk(view, v, n) {
  const { ctx, q } = view;
  const p = readPoll(v.attrs);
  let ref = null;                 // { subject, place, fingerprint, size }, once known
  const known = (async () => {
    if (!p.ready || q.kind !== 'document') return null;
    const place = (await view.places).get(n);
    if (!place) return null;
    return { subject: q.uri, place, fingerprint: await fingerprint(p), size: p.choices.length };
  })().then((r) => { ref = r; return r; }).catch(() => null);
  const talks = new Set();
  let off = null;
  let failed = false;
  const me = () => ctx.auth?.current?.() || null;
  const message = () => {
    const a = me();
    const m = { wq: 0, type: 'counts', counts: ref ? ctx.votes.counts(ref, a?.did || null) : null,
      yours: ref && a ? ctx.votes.choiceOf(a.did, ref) : null, closed: p.closed, signedIn: !!a };
    if (failed) m.failed = true;
    return m;
  };
  const tell = () => {
    for (const t of [...talks]) { if (!t.alive()) talks.delete(t); else t.send(message()); }
    failed = false;
    if (!talks.size && off) { off(); off = null; }
  };
  const target = (choice) => ({ uri: q.uri, cid: '', vote: { ...ref, choice } });
  const save = (did, choice) => {
    ctx.votes.set(did, ref, choice, { closed: p.closed }).catch((err) => {
      if (err && err.code === 'scope') { const a = me(); if (a) ctx.voteSignIn.again(a, target(choice), (d) => give(d, choice)); else tell(); return; }
      if (err && err.code === 'closed') { tell(); return; }
      failed = true;
      tell();
      if (err && err.code === 'signin') ctx.say?.('This account is no longer signed in here. Sign in again, then vote.');
    });
  };
  // After signing in (or in again): cast the vote, if the sign-in allows votes.
  const give = (did, choice) => {
    if (!ctx.auth.coversVotes(did)) { ctx.say?.('“Raku” wasn’t approved, so Raku can’t save votes.'); tell(); return; }
    ctx.votes.readYours(did).catch(() => null).finally(() => save(did, choice));
  };
  return {
    talk(send, alive) {
      talks.add({ send, alive });
      if (!off) { off = ctx.votes.onChange(() => tell()); view.cleanups.push(() => { if (off) { off(); off = null; } }); }
      send(message());
      known.then(() => {
        tell();
        if (!ref) return;
        ctx.votes.pass().catch(() => null);
        const a = me();
        if (a) ctx.votes.readYours(a.did).catch(() => null);
        // back from signing in in this tab to vote (PP5): the kept vote, if it was for this poll
        const kept = a && ctx.auth.coversVotes(a.did) && !p.closed ? ctx.votes.claimAfterSignIn(ref) : null;
        if (kept !== null) give(a.did, kept);
      });
    },
    hear(payload) {
      if (!payload || typeof payload !== 'object' || payload.wq !== 0 || payload.type !== 'vote') return;
      const choice = payload.choice === null ? null : payload.choice;
      if (choice !== null && !Number.isInteger(choice)) return;
      known.then(() => {
        if (!ref || p.closed || (choice !== null && (choice < 0 || choice >= ref.size))) { tell(); return; }
        const a = me();
        if (!a) { if (choice === null) tell(); else ctx.voteSignIn.signIn(target(choice), (did) => give(did, choice)); return; }
        if (ctx.auth.known?.(a.did) && !ctx.auth.coversVotes(a.did)) { ctx.voteSignIn.again(a, target(choice), (did) => give(did, choice)); return; }
        save(a.did, choice);
      });
    },
  };
}

const lookNow = () => (globalThis.document?.documentElement?.getAttribute('data-look') === 'dark' ? 'dark' : 'light');

// SV2: Raku's colours now, each name in its palette resolved to a plain colour by the browser (a probe on the page).
function themeNow() {
  const probe = h('span', { hidden: true });
  document.body.append(probe);
  try {
    return rakuTheme((name) => { probe.style.color = ''; probe.style.color = `var(${name})`; return probe.style.color ? getComputedStyle(probe).color : ''; });
  } finally { probe.remove(); }
}

// A seamless view patch (round 2, SV1 to SV6): no card; a see-through frame of its own (ctx.player.seam, outside the
// one-at-a-time player), started when the block comes into view and stopped once it has been fully out of view
// WEBQUILT.seamAwayMs (its height kept, so the page doesn't move; back in view, it starts again). At most
// WEBQUILT.seamMax at once on the page (view.seams): one with no room shows the card meanwhile, and goes seamless when
// room comes, unless its card is playing. Its frame follows the height it reports (within 160 to 1200); none within
// WEBQUILT.seamWaitMs: the manifest's height, else 420. A page that won't load: the card. init carries Raku's colours.
function drawSeam(view, { v, n, d, t, box, showCard, media, talk = {} }) {
  const { ctx } = view;
  const id = Symbol(t.uri);
  const holder = h('div', { class: 'wq-seam', 'data-tile': t.uri });
  holder.style.height = `${WEBQUILT.embedHeight.min}px`;
  let state = 'idle';             // idle | running | waiting (no room: the card) | paused | failed | ended
  let run = null;                 // the frame's { stop }
  let wait = null, away = null, inView = false;
  const setHeight = (px) => { holder.style.height = `${seamHeight(px)}px`; holder.dataset.height = String(seamHeight(px)); };
  const showHolder = () => { box.className = 'wq-tile wq-view wq-seam-box'; if (holder.parentNode !== box) box.replaceChildren(holder); };
  const stopFrame = () => {
    clearTimeout(wait);
    if (run) { run.stop(); run = null; }
    holder.classList.remove('wq-seam-on');
  };
  const start = async () => {
    if (state === 'ended' || state === 'failed') { view.seams.done(id); return; }
    // room came while the card was showing: not if someone pressed its Play here meanwhile
    if (state === 'waiting') {
      const slot = ctx.player.current;
      if ((slot && box.contains(slot)) || !inView) { view.seams.done(id); return; }
    }
    state = 'running';
    showHolder();
    let pds;
    try { ({ pds } = await ctx.resolver.account(n.patch.did)); } catch { fail(); return; }
    if (state !== 'running') return;
    let sized = false;
    const reveal = () => holder.classList.add('wq-seam-on');
    wait = setTimeout(() => { if (state === 'running' && !sized) { setHeight(v.height || WEBQUILT.embedHeight.fallback); reveal(); } }, WEBQUILT.seamWaitMs);
    run = ctx.player.seam({
      holder, uri: t.uri, did: t.did, pds, d,
      patchView: { init: () => viewInit(v.attrs, v.schema, lookNow(), themeNow()), media, ...talk },
      onSize: (px) => { if (state !== 'running') return; sized = true; setHeight(px); reveal(); },
      onFail: () => fail(),
    });
  };
  const fail = () => {
    stopFrame();
    view.seams.done(id);
    state = 'failed';
    observer.disconnect();
    showCard();                   // (a failed load: today's card back)
  };
  const want = () => {
    if (state !== 'idle' && state !== 'paused' && state !== 'waiting') return;
    if (!view.seams.ask(id, () => start())) { if (state !== 'waiting') { state = 'waiting'; showCard(); } }
  };
  const observer = new IntersectionObserver((entries) => {
    for (const en of entries) {
      inView = en.isIntersecting;
      if (inView) {
        clearTimeout(away); away = null;
        want();
      } else if (!away) {
        away = setTimeout(() => {
          away = null;
          if (inView) return;
          if (state === 'running') { stopFrame(); view.seams.done(id); state = 'paused'; }
          else if (state === 'waiting') view.seams.done(id);      // (no longer asking; its card stays until it's back)
        }, WEBQUILT.seamAwayMs);
      }
    }
  }, { rootMargin: '120px 0px' });
  showHolder();
  observer.observe(box);
  return {
    end() {
      if (state === 'ended') return;
      state = 'ended';
      clearTimeout(away);
      observer.disconnect();
      stopFrame();
      view.seams.done(id);
    },
  };
}

// The pictures for a view patch, one at a time in the block's order: from the post author's server, a picture kind
// (never SVG), its bytes matching its CID; each up to WEBQUILT.photoBytes, WEBQUILT.viewBytes in all. send(cid, blob)
// for each one that passes; alive() false (the tile stopped or reloaded) ends it. A picture that fails is left out.
export async function sendPictures(view, pictures, send, alive = () => true) {
  const { ctx, q } = view;
  let left = WEBQUILT.viewBytes;
  let pds = null;
  try { ({ pds } = await ctx.resolver.account(q.did)); } catch { return; }
  for (const p of pictures) {
    if (!alive() || left <= 0) return;
    try {
      const budget = { left: Math.min(left, WEBQUILT.photoBytes) };
      const buf = await ctx.files.get(pds, q.did, p.cid, budget);
      if (!buf || !alive()) continue;
      left -= buf.byteLength;
      const bytes = new Uint8Array(buf);
      const type = sniffPicture(bytes);
      if (!type || type === 'image/svg+xml') continue;
      if ((await rawCid(bytes)) !== p.cid) continue;
      if (alive()) send(p.cid, new Blob([buf], { type }));
    } catch { /* this one is left out; the rest still go */ }
  }
}

// The Image patch (WQ5).
function drawImage(view, im) {
  const { ctx, q, urls } = view;
  const fig = h('figure', { class: 'wq-image' });
  const frame = h('div', { class: `wq-photo${view.blur ? ' blurred' : ''}` });
  const say = (words) => frame.replaceChildren(h('p', { class: 'post-note wq-photo-note' }, words));
  const load = async () => {
    frame.replaceChildren(h('p', { class: 'post-note wq-photo-note' }, 'Loading the photo…'));
    try {
      const { pds } = await ctx.resolver.account(q.did);
      const budget = { left: Math.min(WEBQUILT.photoMaxBytes, Math.max(WEBQUILT.photoBytes, im.blob.size + 1024)) };
      const buf = await ctx.files.get(pds, q.did, im.blob.cid, budget);
      if (!buf) { say("This photo couldn't be loaded."); return; }
      const bytes = new Uint8Array(buf);
      const type = sniffPicture(bytes);
      if (!type || type === 'image/svg+xml') { say("This photo isn't a picture Raku shows."); return; }
      if ((await rawCid(bytes)) !== im.blob.cid) { say("This photo didn't match its address, so it isn't shown."); return; }
      const url = URL.createObjectURL(new Blob([buf], { type }));
      urls.push(url);
      const img = h('img', { src: url, alt: im.alt, width: im.width || null, height: im.height || null });
      frame.replaceChildren(img);
      if (view.blur) frame.append(h('button', { type: 'button', class: 'post-show', onclick: (ev) => { frame.classList.remove('blurred'); ev.currentTarget.remove(); } }, 'Show picture'));
    } catch (err) {
      say(err && err.code === 'too-large' ? 'This photo is too large to show here.' : "This photo couldn't be loaded.");
    }
  };
  const saveData = !!globalThis.navigator?.connection?.saveData;
  if (photoChoice(im.blob.size, { saveData }) === 'ask') {
    frame.append(h('button', { type: 'button', class: 'wq-show-photo', onclick: load },
      im.blob.size ? `Show photo (${formatBytes(im.blob.size)})` : 'Show photo'),
      im.alt ? h('p', { class: 'post-note' }, im.alt) : null);
  } else load();
  fig.append(frame);
  const cap = drawNodes(view, im.caption);
  if (cap.length) fig.append(h('figcaption', { class: 'wq-caption' }, cap));
  return fig;
}
