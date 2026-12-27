// The screen between places on a trip into a block world (claude/blocks-pack-animations-plan.md, stage 6, TR1 to TR8):
// the portal pane's specks, drawn by Raku in the destination pack's colours, taken from the game's own pane frames
// (blocks-tiles build/make_anims.py, the pane kind): the still picture's specks at their places, full at the start and
// fading on their beats, and five more coming and going between them, the middle glow rising and falling, repeated in
// mirrored patches across the screen (TR1). As the trip starts, the pane right in front (the same specks, closer) swells
// past and thins out while the calm field comes up from further in (TR4); reduce-motion shows the still picture (TR5).
// The colours are written out in src/style.css (.way-pack-…, the tiles' side, TR2, TR6). No DOM here but buildSpecks.
import { WORLD_SCREEN } from './config.js';

// The pane's specks in its 16 x 16 picture (make_anims.py pane_frame: rng(33) for the still picture's, rng(105) for the
// ones that come and go). Each pack's still picture shows as many of the first as its pane_sparkles.
export const STILL_SPECKS = Object.freeze([[13, 7], [6, 8], [12, 13], [5, 4], [8, 9], [4, 6], [13, 11], [12, 8]]);
export const EXTRA_SPECKS = Object.freeze([[4, 9], [14, 14], [10, 2], [9, 8], [7, 6]]);
export const PACK_SPECKS = Object.freeze({ storybook: 6, winter: 8, mandala: 5,
  'dango-dango': 8, 'dango-lavender': 8, 'dango-mint': 8, 'dango-peach': 8, 'dango-sky': 8, 'dango-butter': 8, 'dango-rose': 8, 'dango-ink': 8 });

/** The pack whose colours a world's screen takes: one Raku knows by name, else Storybook's (TR2: a world naming no
 *  pack, a player's own pack, or one Raku doesn't know yet). */
export function screenPack(pack) {
  return typeof pack === 'string' && Object.hasOwn(PACK_SPECKS, pack) ? pack : 'storybook';
}

// Each speck's beat, as the frames: the still picture's are full at the start (0.5 + 0.5 cos), the others none at the
// start (0.5 - 0.5 cos); the still ones at even places turn once a loop (3 s), odd ones twice (1.5 s); the others the
// other way round (make_anims.py: 1 + i % 2 and 1 + (i + 1) % 2).
const GROUPS = ['still3', 'still15', 'extra3', 'extra15'];
const groupOf = (kind, i) => (kind === 'still' ? (i % 2 ? 'still15' : 'still3') : ((i + 1) % 2 ? 'extra15' : 'extra3'));

/**
 * The specks for a screen width x height (CSS pixels) in a pack: patches `cell` px square covering the screen (centred),
 * each the pane's picture, mirrored from its neighbours (so the pattern doesn't read as a grid) and started at its own
 * point in the loop (staggered by patch, in the frames' 0.25 s steps). → { back: [patch], front: [patch] }, a patch
 * { left, top, size, delay (s, ≤ 0), groups: { still3: [[x, y]], still15, extra3, extra15 } } with x, y in px inside it.
 * front: the pane right in front, its still specks only, in patches WORLD_SCREEN.frontScale times bigger.
 */
export function speckField({ width, height, pack, cell = WORLD_SCREEN.cellPx }) {
  const n = PACK_SPECKS[screenPack(pack)];
  const w = width > 0 ? width : WORLD_SCREEN.fallbackSize[0], hgt = height > 0 ? height : WORLD_SCREEN.fallbackSize[1];
  const layer = (size, withExtra) => {
    const cols = Math.ceil(w / size) + 1, rows = Math.ceil(hgt / size) + 1;
    const ox = (w - cols * size) / 2, oy = (hgt - rows * size) / 2;
    const out = [];
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
      const groups = Object.fromEntries(GROUPS.map((g) => [g, []]));
      const at = ([x, y]) => [Math.round(((cx % 2 ? 16 - x : x) / 16) * size), Math.round(((cy % 2 ? 16 - y : y) / 16) * size)];
      STILL_SPECKS.slice(0, n).forEach((s, i) => groups[groupOf('still', i)].push(at(s)));
      if (withExtra) EXTRA_SPECKS.forEach((s, i) => groups[groupOf('extra', i)].push(at(s)));
      out.push({ left: Math.round(ox + cx * size), top: Math.round(oy + cy * size), size,
        delay: -(((cx * 5 + cy * 7) % 12) * WORLD_SCREEN.stepS), groups });
    }
    return out;
  };
  return { back: layer(cell, true), front: layer(Math.round(cell * WORLD_SCREEN.frontScale), false) };
}

/**
 * The two layers of specks for the screen element `screenEl` (a .way-screen), in pack `pack`, built with `h` (cards.js).
 * Each group of specks is one small square whose box-shadows are the other specks (a few hundred elements, not
 * thousands). → { back, front } elements, already in place just above the picture.
 */
export function buildSpecks(h, screenEl, pack) {
  const field = speckField({ width: screenEl.clientWidth, height: screenEl.clientHeight, pack });
  const draw = (patches, cls, sz) => {
    const layer = h('div', { class: `way-specks ${cls}`, 'aria-hidden': 'true' }, cls === 'way-back' ? h('div', { class: 'way-glow' }) : null);
    for (const p of patches) {
      const patch = h('div', { class: 'way-patch' });
      patch.style.cssText = `left:${p.left}px;top:${p.top}px;width:${p.size}px;height:${p.size}px`;
      for (const g of GROUPS) {
        const pts = p.groups[g];
        if (!pts.length) continue;
        const [x0, y0] = pts[0];
        const el = h('i', { class: `way-speck way-${g}` });
        el.style.cssText = `left:${x0}px;top:${y0}px;width:${sz}px;height:${sz}px;margin:${-sz / 2}px 0 0 ${-sz / 2}px;` +
          `animation-delay:${p.delay}s;box-shadow:${pts.slice(1).map(([x, y]) => `${x - x0}px ${y - y0}px 0 0 var(--way-speck)`).join(',') || 'none'}`;
        patch.append(el);
      }
      layer.append(patch);
    }
    return layer;
  };
  const back = draw(field.back, 'way-back', WORLD_SCREEN.speckPx);
  const front = draw(field.front, 'way-front', Math.round(WORLD_SCREEN.speckPx * WORLD_SCREEN.frontScale));
  const pic = screenEl.querySelector('.way-pic');
  if (pic) pic.after(back, front); else screenEl.prepend(back, front);
  return { back, front };
}
