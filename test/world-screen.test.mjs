// The screen between places on a trip into a block world (claude/blocks-pack-animations-plan.md, stage 6, TR1 to TR8):
// the pane's specks from the game's own frames, each pack's colours, the pass, the poster asked for early, reduce-motion.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STILL_SPECKS, EXTRA_SPECKS, PACK_SPECKS, screenPack, speckField } from '../src/world-screen.js';
import { WORLD_SCREEN } from '../src/config.js';

const file = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const css = file('src/style.css');
const app = file('src/app.js');

test('the pane\'s specks: the places in the game\'s pane frames (make_anims.py, rng 33 and 105), and each pack\'s count', () => {
  assert.deepEqual(STILL_SPECKS.slice(0, 6), [[13, 7], [6, 8], [12, 13], [5, 4], [8, 9], [4, 6]]);
  assert.deepEqual(EXTRA_SPECKS, [[4, 9], [14, 14], [10, 2], [9, 8], [7, 6]]);
  const { storybook, winter, mandala, ...dango } = PACK_SPECKS;
  assert.deepEqual({ storybook, winter, mandala }, { storybook: 6, winter: 8, mandala: 5 });
  // Dango Blocks' eight colours (make_dango.py: eight sparkles each), each with its own glow in style.css
  assert.deepEqual(Object.keys(dango).sort(), ['butter', 'dango', 'ink', 'lavender', 'mint', 'peach', 'rose', 'sky'].map((c) => `dango-${c}`));
  for (const k of Object.keys(dango)) { assert.equal(dango[k], 8); assert.match(css, new RegExp(`\\.way-pack-${k} \\{ --way-speck: #ffffff; --way-glow: #[0-9a-f]{6}; \\}`)); }
  for (const [x, y] of [...STILL_SPECKS, ...EXTRA_SPECKS]) assert.ok(x >= 1 && x <= 14 && y >= 1 && y <= 14, 'inside the pane (1 to 14)');
});

test('the screen\'s pack (TR2): a pack Raku knows by name; none, a player\'s own or an unknown one → Storybook\'s', () => {
  assert.equal(screenPack('winter'), 'winter');
  assert.equal(screenPack('mandala'), 'mandala');
  assert.equal(screenPack('storybook'), 'storybook');
  for (const v of [null, undefined, '', 'my-pack', 'toString', 'constructor', 42]) assert.equal(screenPack(v), 'storybook', String(v));
});

test('speckField (TR1): patches cover the screen, each the pane\'s picture mirrored from its neighbours, staggered by patch', () => {
  const f = speckField({ width: 1000, height: 600, pack: 'winter', cell: 200 });
  const cols = Math.ceil(1000 / 200) + 1, rows = Math.ceil(600 / 200) + 1;
  assert.equal(f.back.length, cols * rows);
  const left = Math.min(...f.back.map((p) => p.left)), top = Math.min(...f.back.map((p) => p.top));
  const right = Math.max(...f.back.map((p) => p.left + p.size)), bottom = Math.max(...f.back.map((p) => p.top + p.size));
  assert.ok(left <= 0 && top <= 0 && right >= 1000 && bottom >= 600, 'the whole screen covered');
  const count = (p) => Object.values(p.groups).reduce((n, g) => n + g.length, 0);
  assert.ok(f.back.every((p) => count(p) === 8 + 5), 'Winter: its 8 still specks and the 5 that come and go, in every patch');
  // the beats as the frames: still specks at even places 3 s, odd 1.5 s; the others the other way round
  const p0 = f.back[0];
  assert.equal(p0.groups.still3.length, 4); assert.equal(p0.groups.still15.length, 4);
  assert.equal(p0.groups.extra3.length, 2); assert.equal(p0.groups.extra15.length, 3);
  // first patch as the pane; its right-hand neighbour mirrored left to right
  const at = (x, y, size) => [Math.round((x / 16) * size), Math.round((y / 16) * size)];
  assert.deepEqual(p0.groups.still3[0], at(13, 7, 200));
  assert.deepEqual(f.back[1].groups.still3[0], at(16 - 13, 7, 200));
  // staggered in the frames' 0.25 s steps, never ahead of the loop's start
  const delays = new Set(f.back.map((p) => p.delay));
  assert.ok(delays.size > 4, 'patches start at different points');
  assert.ok([...delays].every((d) => d <= 0 && d > -3 && Math.abs(d / 0.25 - Math.round(d / 0.25)) < 1e-9));
});

test('speckField: the pane in front is bigger and has only the still specks; the pack sets the count; no size → a fallback', () => {
  const f = speckField({ width: 1000, height: 600, pack: 'mandala', cell: 200 });
  assert.equal(f.front[0].size, Math.round(200 * WORLD_SCREEN.frontScale));
  assert.ok(f.front.every((p) => p.groups.extra3.length + p.groups.extra15.length === 0));
  assert.ok(f.front.every((p) => p.groups.still3.length + p.groups.still15.length === 5), 'Mandala: 5');
  assert.equal(speckField({ width: 1000, height: 600, pack: null, cell: 200 }).front[0].groups.still3.length, 3, 'none named: Storybook\'s 6');
  assert.ok(speckField({ width: 0, height: 0, pack: 'winter' }).back.length > 1);
});

test('style.css: each pack\'s colours (TR2, written out on the tiles\' side), the beats, the pass (TR4) and the poster (TR3)', () => {
  assert.match(css, /\.way-pack-storybook \{ --way-speck: #fff2b0; --way-glow: #6f8cc8; \}/);
  assert.match(css, /\.way-pack-winter \{ --way-speck: #ffffff; --way-glow: #93c2e8; \}/);
  assert.match(css, /\.way-pack-mandala \{ --way-speck: #fff6dc; --way-glow: #e0dce8; \}/);
  assert.match(css, /\.way-speck \{[^}]*animation: way-still 3s linear infinite;/);
  assert.match(css, /@keyframes way-still \{ 0% \{ opacity: \.55; \}[^\n]*50% \{ opacity: 0; \}/, 'still specks full at the start');
  assert.match(css, /@keyframes way-extra \{ 0% \{ opacity: 0; \}[^\n]*50% \{ opacity: \.55; \}/, 'the others none at the start');
  assert.match(css, /\.way-front \{ animation: way-pass-front 1\.13s /);
  assert.match(css, /\.way-back \{ animation: way-pass-back 1\.13s /);
  assert.match(css, /to \{ transform: scale\(1\.93\); opacity: 0;/);
  assert.match(css, /from \{ transform: scale\(\.75\); opacity: 0; \}/);
  assert.match(css, /\.way-world \.way-pic \{ opacity: \.2;/);
  assert.match(css, /\.way-world \.way-pic\.way-pic-out \{ opacity: 0; transition: opacity \.35s ease-in; \}/, 'the poster fades away before the screen goes (TR10)');
  assert.doesNotMatch(css, /way-through/, 'no longer brightened as the trip ends');
  assert.match(css, /\.way-screen \{[^}]*background: #10131c;/, 'the screen stays dark in every style (TR6)');
});

test('style.css: reduce-motion (TR5): no pass, the pane\'s still picture (its own specks, none of the others), the glow at rest', () => {
  const m = css.match(/@media \(prefers-reduced-motion: reduce\) \{\n  \.way-speck, \.way-glow, \.way-back \{ animation: none; \}\n  \.way-still3, \.way-still15 \{ opacity: \.55; \}\n  \.way-front \{ display: none; \}/);
  assert.ok(m, 'the reduce-motion block');
});

test('app.js: the look and the poster as soon as a world door is known (TR3), before the world\'s file; rooms unchanged (TR7)', () => {
  assert.match(app, /pane\.gateBusy = false; pane\.tripStarted = sc\.since;\n\s+\/\/ \(stage 6[^\n]*\n\s+worldDoorLook\(pane, door\);/, 'a gateway: from the signpost read');
  assert.match(app, /if \(!fresh && st\.door\) worldDoorLook\(p, st\.door\);/, 'a way with its door kept');
  assert.match(app, /if \(door\.world\) \{ worldDoorLook\(p, door\); enterWorldDoor\(p, tab, door, arrival\); return; \}/);
  assert.match(app, /onTitle\(r\.world\.title\);\n\s+onRecord\(\{ pack: r\.world\.pack, poster: r\.world\.poster, pds \}\);\n\s+const got = await fetchLimited\(/, 'the record read, before the file');
  assert.match(app, /function worldDoorLook\(p, door\) \{\n\s+if \(!door \|\| !door\.world\) return;\n\s+worldLook\(p, door\.pack\);\n\s+worldPoster\(p, door\.did, null, door\.poster\);/);
  assert.match(app, /if \(!sc \|\| !cid \|\| !did \|\| sc\.posterCid === cid\) return;/, 'once per screen');
  assert.match(app, /const wait = Math\.max\(after, WAYS\.minScreenMs - \(Date\.now\(\) - sc\.since\)\);\n\s+sc\.goesAt = Date\.now\(\) \+ wait;/, 'RW9 unchanged (TR8)');
  assert.match(app, /minScreenMs: 1500/.test(file('src/config.js')) ? /./ : /^$/);
  assert.doesNotMatch(file('src/room-blocks.js'), /worldLook|way-world/);
});

test('app.js: gateways read ahead (the owner\'s local walk): once a world\'s gateways are known, their signposts are read quietly', () => {
  assert.match(app, /pane\.gateList = readGatewayList\(msg\.list\);\n\s+pane\.blocksRunning = true;\n\s+readAhead\(pane\);/);
  assert.match(app, /const view = await gateView\(pane, w, key\)\.catch\(/, 'stepping in uses a read ahead when there is one');
  assert.match(app, /if \(kept && Date\.now\(\) - kept\.at < WORLD_SCREEN\.aheadMs\) \{/, 'only while fresh');
  assert.deepEqual([WORLD_SCREEN.aheadMax, WORLD_SCREEN.aheadAtOnce, WORLD_SCREEN.aheadMs], [16, 3, 60000]);
});
