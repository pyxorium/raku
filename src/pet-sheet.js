// Atmochi pets (claude/raku-atmochi-sprites-plan.md, "Sizing: trim, then 2×"): the browser's part of getting a pet's
// sheet ready for a game. An Atmochi frame is 24 px with the pet in its lower part, and a game such as Cosmic Junkyard
// sizes a character, and its hitbox, from the frame. So the empty band above the pet is cut from every frame (one crop
// for the whole sheet, found from its own transparent pixels: petCrop in sprite-games.js), and the sheet is drawn
// SPRITE_GAMES.pet.scale times bigger, pixel for pixel. The full width stays, so the pet stays centred; the bottom
// stays, so it stands where it did. Used by app.js as createCharacters' petPicture; checked in
// test/browser/check_sprite_games.py (it needs a browser's canvas).
import { SPRITE_GAMES } from './config.js';
import { petCrop } from './sprite-games.js';

function canvasOf(width, height) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  return c;
}
function pngOf(canvas) {
  if (typeof canvas.convertToBlob === 'function') return canvas.convertToBlob({ type: 'image/png' });
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), 'image/png'));
}

/**
 * petPicture(bytes, layout) → { bytes (a new PNG), layout: { columns, rows, frameWidth, frameHeight } } | null (nothing
 * on the sheet: no pet). layout: the record's (columns, rows, frame size; the picture split into 3 × 4 when it names none).
 */
export async function petPicture(bytes, layout = {}, { scale = SPRITE_GAMES.pet.scale } = {}) {
  const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  try {
    const { width, height } = bmp;
    const columns = layout.columns ?? 3, rows = layout.rows ?? 4;
    const frameWidth = layout.frameWidth ?? width / columns, frameHeight = layout.frameHeight ?? height / rows;
    const read = canvasOf(width, height);
    const rc = read.getContext('2d', { willReadFrequently: true });
    rc.drawImage(bmp, 0, 0);
    const rgba = rc.getImageData(0, 0, width, height).data;
    const alpha = new Uint8Array(width * height);
    for (let i = 0; i < alpha.length; i += 1) alpha[i] = rgba[i * 4 + 3];
    const crop = petCrop(alpha, { width, height, columns, rows, frameWidth, frameHeight });
    if (!crop) return null;
    const out = canvasOf(width * scale, rows * crop.frameHeight * scale);
    const oc = out.getContext('2d');
    oc.imageSmoothingEnabled = false;                       // pixel for pixel
    for (let r = 0; r < rows; r += 1) {
      oc.drawImage(bmp, 0, r * frameHeight + crop.top, width, crop.frameHeight,
        0, r * crop.frameHeight * scale, width * scale, crop.frameHeight * scale);
    }
    const png = await pngOf(out);
    return { bytes: new Uint8Array(await png.arrayBuffer()), layout: { columns, rows, frameWidth: frameWidth * scale, frameHeight: crop.frameHeight * scale } };
  } finally {
    bmp.close?.();
  }
}

/** A part of a picture as a new PNG, pixel for pixel: the room out of Atmochi's card (room-picture.js). box: { x, y, width, height }. */
export async function cutPicture(bytes, { x, y, width, height }) {
  const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  try {
    const out = canvasOf(width, height);
    out.getContext('2d').drawImage(bmp, x, y, width, height, 0, 0, width, height);
    return new Uint8Array(await (await pngOf(out)).arrayBuffer());
  } finally {
    bmp.close?.();
  }
}
