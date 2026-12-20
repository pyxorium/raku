// Raku's colours (claude/raku-light-mode-plan.md). The groundwork (step 1): every colour of Raku's own is named on :root
// in src/style.css, so a look (or any colour change) is a change to the names alone. Written-out colours are kept only
// where they belong to the tiles' side and stay the same in any look. The second push: :root is the dark look, and the
// light look comes in six styles (LM12 to LM15), each naming every colour, with every word pair passing WCAG AA. The dark
// styles (claude/raku-dark-mode-plan.md, stage 2): :root is Bisque at night (DM2, DM3), and five [data-dark] blocks are
// the other night twins (DM10), held to the same pairs as the light six (no exception).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const css = file('src/style.css');
const COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d|\bhsla?\(|\b(?:white|black)\b(?![-\w])/g;
// The tiles' side: a tile frame's white, the tables' cream, Make a tile's type marks, the screen between places, a song
// post's picture (the jukebox's night, PB4).
const FIXED = /^(\.tile-frame|\.tp-frame|\.tp-song(-[\w-]+)?( img)?|\.seat-frame|\.seat-status( button)?|\.mk-(cream|turquoise|copper|smoke|pink)|\.way-[\w-]+( button)?|button\.way-door:hover, button\.way-door:focus-visible)$/;
const LIGHT = ':root[data-look="light"]';
const DARK_LOOK = ':root[data-look="dark"]';

const rootEnd = css.indexOf('}', css.indexOf(':root {')) + 1;
const root = css.slice(css.indexOf(':root {'), rootEnd);
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const allRules = [...noComments(css.slice(rootEnd)).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(([, sel, body]) => ({ sel: sel.trim().replace(/^@media[^{]*$/m, '').trim(), body }));
const palette = allRules.filter((r) => r.sel.startsWith(LIGHT));
const nights = allRules.filter((r) => r.sel.startsWith(DARK_LOOK));
const rules = allRules.filter((r) => !r.sel.startsWith(LIGHT) && !r.sel.startsWith(DARK_LOOK));
const decls = (body) => Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, n, v]) => [n, v.trim()]));
const DARK = decls(noComments(root));
const NAMES = Object.keys(DARK).filter((n) => !/^--(bar-h|strip-h)$/.test(n));

// The light blocks, by style: Clear is the plain [data-look="light"] block (the default, LM13); Smoke and clay's
// pages-and-menus block starts with its bare selector; its top-bar block (the dark values, scoped) does not.
const STYLE_IDS = ['bisque', 'porcelain', 'celadon', 'washi', 'smoke', 'clear'];
const styleOf = (sel) => {
  const first = sel.split(',')[0].trim();
  if (first === LIGHT) return 'clear';
  const m = first.match(/^:root\[data-look="light"\]\[data-light="(\w+)"\]$/);
  if (m) return m[1];
  if (/^:root\[data-look="light"\]\[data-light="smoke"\] \.chrome$/.test(first)) return 'smoke-bar';
  return `? ${first}`;
};
const LIGHT_SETS = Object.fromEntries(palette.map((r) => [styleOf(r.sel), decls(r.body)]));
// The night blocks, by style: Bisque at night is :root itself (DM2); each other is one block, its bare selector alone.
const nightOf = (sel) => { const m = sel.match(/^:root\[data-look="dark"\]\[data-dark="(\w+)"\]$/); return m ? m[1] : `? ${sel}`; };
const DARK_SETS = { bisque: DARK, ...Object.fromEntries(nights.map((r) => [nightOf(r.sel), decls(r.body)])) };

test('style.css: colours are named on :root, not written out in the rules', () => {
  const written = rules.filter((r) => !FIXED.test(r.sel) && (r.body.match(COLOUR) || []).length)
    .map((r) => `${r.sel}: ${r.body.match(COLOUR).join(' ')}`);
  assert.deepEqual(written, [], 'use a name from :root (add one there, and in each light style, if needed)');
});

test('style.css: the written-out colours left are only the tiles\' side', () => {
  const fixed = rules.filter((r) => FIXED.test(r.sel)).map((r) => r.sel);
  for (const sel of ['.tile-frame', '.tp-frame', '.seat-frame', '.seat-status', '.mk-cream', '.way-screen']) assert.ok(fixed.includes(sel), sel);
});

test('style.css: every name used is defined, and every colour name is used', () => {
  const defined = new Set([...root.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const body = rules.map((r) => r.body).join('\n');
  const used = new Set([...body.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
  // set from code, not on :root: round C's --wco-right (src/app-shell.js); a swatch's own colours and the palette bar's
  // (src/account-menu.js, from config.js); a tile post's row, the left group's width (src/heart-row.js, HEARTS.left); the
  // screen into a block world's specks and glow, set by its pack's class (.way-pack-…, the tiles' side, stage 6)
  const missing = [...used].filter((n) => !defined.has(n) && !['--wco-right', '--sw-strip', '--sw-dot', '--band', '--ha-left', '--way-speck', '--way-glow'].includes(n));
  assert.deepEqual(missing, [], 'used but not on :root');
  const rgbUsed = new Set([...body.matchAll(/rgba\(var\((--[\w-]+-rgb)\)/g)].map((m) => m[1]));
  // the --pot-… colours are read by src/icons.js, which draws the bowl beside the Raku label in them
  const icons = file('src/icons.js');
  assert.match(icons, /getPropertyValue\(`--pot-\$\{part\}`\)/);
  const unused = [...defined].filter((n) => !used.has(n) && !rgbUsed.has(n) && !/^--(bar-h|strip-h|pot-(edge|body|crackle|rim))$/.test(n));
  assert.deepEqual(unused, [], 'on :root but never used');
});

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ');
const FOLLOWERS = ['--glaze', '--glaze-light', '--warn', '--stage', '--kiln'];

test('style.css: each see-through colour matches the named colour it copies (each dark and each light style)', () => {
  for (const [look, set] of [...Object.entries(DARK_SETS).map(([id, s]) => [`${id} at night`, s]), ...Object.entries(LIGHT_SETS)]) {
    for (const n of FOLLOWERS) assert.equal(set[`${n}-rgb`], hexRgb(set[n]), `${look}: ${n}`);
  }
});

test('style.css: six light styles, each naming every colour of :root (no more, no fewer)', () => {
  assert.deepEqual(Object.keys(LIGHT_SETS).sort(), [...STYLE_IDS, 'smoke-bar'].sort());
  assert.equal(NAMES.length, 54, '45 colours and 9 see-through');
  for (const [id, set] of Object.entries(LIGHT_SETS)) {
    assert.deepEqual(Object.keys(set).sort(), [...NAMES].sort(), `${id}: the same names as :root`);
    if (id === 'smoke-bar') continue;   // the dark values, checked below
    for (const n of NAMES) assert.match(set[n], n.endsWith('-rgb') ? /^\d{1,3}, \d{1,3}, \d{1,3}$/ : /^#[0-9a-f]{6}$/, `${id} ${n}`);
  }
  for (const r of palette) assert.match(r.body, styleOf(r.sel) === 'smoke-bar' ? /color-scheme: dark;/ : /color-scheme: light;/, r.sel);
  assert.match(root, /color-scheme: dark;/, ':root is the dark look');
});

test('style.css: the styles as built (LM15: claude/raku-light-palette-tools/presets.py), Clear the default', () => {
  // strip / page / card / words / small print / turquoise words, as listed in the plan doc
  const MAIN = {
    bisque: ['#e4dccf', '#ece5d9', '#fbf8f2', '#2a231d', '#716455', '#1a6b62'],
    porcelain: ['#dee1e6', '#eceef1', '#fbfbfc', '#1e2329', '#5e6d82', '#106f65'],
    celadon: ['#dae2de', '#e8edeb', '#f8f9f9', '#1d2b27', '#4d6f69', '#17705f'],
    washi: ['#efe6cf', '#f5f0e2', '#fbf9f4', '#402e21', '#8c6548', '#217166'],
    smoke: ['#e4ded7', '#efebe7', '#faf9f7', '#2a231d', '#786653', '#196c61'],
    clear: ['#e7e6e4', '#f4f4f3', '#ffffff', '#161413', '#665e57', '#0d665b'],
  };
  for (const [id, want] of Object.entries(MAIN)) {
    const s = LIGHT_SETS[id];
    assert.deepEqual(['--kiln', '--stage', '--card', '--text', '--faint', '--glaze-light'].map((n) => s[n]), want, id);
  }
  assert.ok(palette.some((r) => r.sel === LIGHT), 'Clear is the plain light block, so an unknown style shows Clear');
});

test('style.css: six dark styles (DM1): :root is Bisque at night, and five blocks each name every colour of :root', () => {
  assert.deepEqual(Object.keys(DARK_SETS).sort(), [...STYLE_IDS].sort());
  assert.deepEqual(nights.map((r) => nightOf(r.sel)), ['porcelain', 'celadon', 'washi', 'smoke', 'clear'], 'one block each, nothing scoped');
  for (const [id, set] of Object.entries(DARK_SETS)) {
    assert.deepEqual(Object.keys(set).filter((n) => NAMES.includes(n)).sort(), [...NAMES].sort(), `${id}: the same names as :root`);
    if (id === 'bisque') continue;
    assert.deepEqual(Object.keys(set).sort(), [...NAMES].sort(), `${id}: no other names`);
    for (const n of NAMES) assert.match(set[n], n.endsWith('-rgb') ? /^\d{1,3}, \d{1,3}, \d{1,3}$/ : /^#[0-9a-f]{6}$/, `${id} ${n}`);
  }
  for (const r of nights) assert.match(r.body, /color-scheme: dark;/, r.sel);
});

test('style.css: the night styles as built (DM10: claude/raku-dark-palette-tools/presets_dark.py), DM3 on today\'s dark', () => {
  // strip / page / card / words / small print / turquoise button / turquoise words, as listed in the plan doc
  const MAIN = {
    bisque: ['#26211d', '#171411', '#221d19', '#efe6d8', '#968a7b', '#2fa596', '#7fd6c8'],
    porcelain: ['#1b1d1f', '#0d0e0f', '#191b1d', '#d8e2ef', '#818c9a', '#29a391', '#76d7c6'],
    celadon: ['#1d211f', '#0f1110', '#1a1f1d', '#d6f0e9', '#76938c', '#36a897', '#8ad5c7'],
    washi: ['#252018', '#13100c', '#241e16', '#ead4c3', '#9b8a7e', '#3aa594', '#8dd3c6'],
    smoke: ['#26211d', '#11100e', '#201d19', '#f1e3d6', '#99897b', '#2fa596', '#7fd6c8'],
    clear: ['#1c1c1b', '#0c0c0b', '#1a1a18', '#f5f2f0', '#918a85', '#2fa596', '#7fd6c8'],
  };
  for (const [id, want] of Object.entries(MAIN)) {
    assert.deepEqual(['--kiln', '--stage', '--card', '--text', '--faint', '--glaze-btn', '--glaze-light'].map((n) => DARK_SETS[id][n]), want, id);
  }
  // DM4: Smoke and clay at night keeps today's dark bar (strip, address bar, address box, the bowl), as by day
  for (const n of ['--kiln', '--clay', '--well', '--pot-edge', '--pot-body', '--pot-crackle', '--pot-rim']) assert.equal(DARK_SETS.smoke[n], DARK[n], `Smoke and clay's ${n}`);
});

test('style.css: Smoke and clay keeps today\'s dark top bar, with its menus and update line light', () => {
  const bar = palette.find((r) => styleOf(r.sel) === 'smoke-bar');
  const sels = bar.sel.split(',').map((s) => s.trim());
  assert.deepEqual(sels, ['.chrome', '.toolbar', '.tp-x-bar'].map((c) => `${LIGHT}[data-light="smoke"] ${c}`));
  for (const n of NAMES) assert.equal(LIGHT_SETS['smoke-bar'][n], DARK[n], `the bar's ${n} is the dark look's`);
  const pages = palette.find((r) => styleOf(r.sel) === 'smoke').sel.split(',').map((s) => s.trim());
  assert.deepEqual(pages, [`${LIGHT}[data-light="smoke"]`, ...['.account-menu', '.update-line', '.openin-menu', '.check-panel', '.savefile-box', '.rk-ta-list']
    .map((c) => `${LIGHT}[data-light="smoke"] .chrome ${c}`)], 'what sits in the bar but belongs to the page stays light');
  assert.equal(palette.filter((r) => /\.chrome/.test(r.sel)).length, 2, 'only Smoke and clay scopes the bar');
});

// WCAG contrast (https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio)
const lum = (h) => {
  const f = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// The words on the surfaces they sit on in Raku: the light round's 35 pairs, and the dark round's 3 from the new screens
// (claude/raku-dark-palette-tools/pairs.py; AA 4.5, the focus ring 3). The third of those, the ✓ by the account in use,
// was --glaze on --raised as a mark (3); since DM11 it is drawn in --glaze-light, the same pair as links in menus, so it
// is held to 4.5 there and adds no row here: 37 rows for the 38 pairs.
const PAIRS = [
  ['text', 'card', 4.5], ['text', 'stage', 4.5], ['text', 'clay', 4.5], ['text', 'raised', 4.5], ['text', 'sunk', 4.5], ['text', 'shelf', 4.5], ['text', 'update-bg', 4.5],
  ['muted', 'card', 4.5], ['muted', 'stage', 4.5], ['muted', 'raised', 4.5], ['muted', 'sunk', 4.5], ['muted', 'kiln', 4.5],
  ['faint', 'card', 4.5], ['faint', 'stage', 4.5], ['faint', 'raised', 4.5], ['faint', 'sunk', 4.5], ['faint', 'well', 4.5],
  ['ink-soft', 'clay', 4.5], ['ink-soft', 'well', 4.5], ['ink-tab-on', 'clay', 4.5], ['ink-tool', 'clay', 4.5], ['ink-count', 'clay', 4.5],
  ['ink-mono', 'sunk', 4.5], ['ink-quiet', 'raised', 4.5], ['ink-table', 'card', 4.5], ['ink-table', 'stage', 4.5],
  ['glaze-light', 'kiln', 4.5], ['glaze-light', 'stage', 4.5], ['glaze-light', 'card', 4.5], ['glaze-light', 'raised', 4.5],
  ['glaze-ink', 'glaze-btn', 4.5], ['warn', 'shelf', 4.5], ['warn', 'card', 4.5], ['warn', 'stage', 4.5], ['glaze', 'stage', 3],
  // new on the dark round's screens: My worlds' picture note; the phone's Raku label and the Post button's word
  ['muted', 'pic', 4.5], ['glaze-light', 'clay', 4.5],
];

test('style.css: every word pair passes WCAG AA in every style, light and dark', () => {
  assert.equal(PAIRS.length, 37);
  for (const [look, sets] of [['light', LIGHT_SETS], ['dark', DARK_SETS]]) {
    for (const id of STYLE_IDS) {
      const s = sets[id];
      const low = PAIRS.filter(([fg, bg, need]) => ratio(s[`--${fg}`], s[`--${bg}`]) < need)
        .map(([fg, bg]) => `${fg} on ${bg} ${ratio(s[`--${fg}`], s[`--${bg}`]).toFixed(2)}`);
      assert.deepEqual(low, [], `${id} (${look})`);
    }
  }
});

test('style.css: the ✓ by the account in use is drawn in --glaze-light (DM11), held to 4.5 as links in menus', () => {
  const tick = rules.filter((r) => r.sel.split(',').map((s) => s.trim()).includes('.tick'));
  assert.equal(tick.length, 1);
  assert.match(tick[0].body, /color: var\(--glaze-light\);/);
  assert.ok(PAIRS.some(([fg, bg, need]) => fg === 'glaze-light' && bg === 'raised' && need === 4.5));
});

test('offline.html: its colours use the same names, with the same values as style.css, each dark and each light style', () => {
  const html = file('public/offline.html');
  const style = noComments(html.match(/<style>([\s\S]*?)<\/style>/)[1]);
  const blocks = [...style.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), body }));
  const own = blocks.find((b) => b.sel === ':root');
  for (const [n, v] of Object.entries(decls(own.body))) assert.equal(v, DARK[n], `${n} is the same as in style.css`);
  const light = blocks.filter((b) => b.sel.startsWith(LIGHT));
  assert.deepEqual(light.map((b) => styleOf(b.sel)).sort(), [...STYLE_IDS].sort());
  for (const b of light) {
    const id = styleOf(b.sel);
    const set = decls(b.body);
    assert.deepEqual(Object.keys(set).sort(), Object.keys(decls(own.body)).sort(), id);
    for (const [n, v] of Object.entries(set)) assert.equal(v, LIGHT_SETS[id][n], `${id} ${n}`);
  }
  const dark = blocks.filter((b) => b.sel.startsWith(DARK_LOOK));
  assert.deepEqual(dark.map((b) => nightOf(b.sel)), ['porcelain', 'celadon', 'washi', 'smoke', 'clear']);
  for (const b of dark) {
    const id = nightOf(b.sel);
    const set = decls(b.body);
    assert.deepEqual(Object.keys(set).sort(), Object.keys(decls(own.body)).sort(), `${id} at night`);
    for (const [n, v] of Object.entries(set)) assert.equal(v, DARK_SETS[id][n], `${id} at night ${n}`);
    assert.match(b.body, /color-scheme: dark;/);
  }
  const rest = blocks.filter((b) => b.sel !== ':root' && !b.sel.startsWith(LIGHT) && !b.sel.startsWith(DARK_LOOK));
  assert.deepEqual(rest.flatMap((b) => b.body.match(COLOUR) || []), [], 'no written-out colours outside its colour blocks');
});
