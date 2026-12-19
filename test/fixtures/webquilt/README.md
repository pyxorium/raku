# Webquilt test records (Dec 18 2026)

Read from the authors' own servers on Dec 18 2026 (getRecord, through the built-in browser on the owner's computer)
for `claude/raku-webquilt-reader-plan.md` (WQ11). Used by `test/webquilt.test.mjs` and `test/browser/check_webquilt.py`.

- `quilt-post.json`: "A quilt for a webquilt", `at://did:plc:joer5rzmwgec3dkr4srfmq45/site.standard.document/3n4ybqahqmb52`
  as re-published on Dec 18 evening: an Image patch with a caption slot, a divider, an Embed patch (height 640), a
  divider, a Web Tile patch naming the Atmosphere Miner (`at://thunderbird.cafe/ing.dasl.masl/3n4frllhdpc3t`, unpinned),
  an empty paragraph.
- `welcome-post.json`: Chuck's "Welcome to Webquilting!", `at://did:plc:nryyzbff6hqgwnlfjycj4vk3/site.standard.document/3n4wb3juz62nj`
  (headings, bold, italic and overlapping bold + link facets, a Photo wave block with a data source).
- `note.json`: a note with the older Image patch (`…/ing.dasl.masl/3n4vuyleoj5pq`).
- `reply.json`: a reply to the welcome post: a quote (its `content` slot) and a paragraph whose text is
  `<h1>HELLO WORLD</h1>`, drawn as text.
- `publications.json`: the two sites' `site.standard.publication` records (`url`, used for "See it on its site").
- `patches.json`: the patch tiles' records (Image in both versions, Embed, Web Tile, Photo wave), **reduced** to what the reader reads (`tile.name`, `tile.categories`, a
  little of `ing.webquilt.patch`); the real ones also carry icons, resources and the rest of the manifest.

Left out of these copies: each record's `content.css` (replaced by a note) and the long `textContent` of the welcome post
and the reply. Raku never reads the css or the html blob; the reader draws only `blocks`.
