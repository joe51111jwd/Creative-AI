// Makes a dark picture of the part brighter on its way to Claude, so that grooves
// and recesses show. Goes by brightness alone, whatever the picture is of.
import { greyOf } from './camera.js';

const WANTED = 0.33; // of full brightness, for the darkest quarter
const LEAST = 0.4; // stronger than this shows mostly noise
const ENOUGH = 0.95; // closer to 1 than this makes no difference worth a new JPEG
const MIDDLE = 2 / 3; // of the width and of the height, where the part is held
const LOOK_W = 160;
const LOOK_H = 120;

/** The gamma that brings the darkest quarter of these grey values, 0 to 255, to about a third of full brightness. */
export function gammaFor(grey) {
  const dark = Float32Array.from(grey).sort()[Math.floor(grey.length / 4)] / 255;
  if (!(dark < WANTED)) return 1; // bright enough, or no values at all
  return Math.max(LEAST, Math.log(WANTED) / Math.log(dark));
}

function drawn(bitmap, [x, y, w, h], width, height) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, x, y, w, h, 0, 0, width, height);
  return { canvas, g, pixels: g.getImageData(0, 0, width, height) };
}

async function brightened(blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    const { width, height } = bitmap;
    const edge = (1 - MIDDLE) / 2;
    const middle = drawn(bitmap, [width * edge, height * edge, width * MIDDLE, height * MIDDLE], LOOK_W, LOOK_H);
    const gamma = gammaFor(greyOf(middle.pixels.data));
    if (gamma > ENOUGH) return blob;
    const { canvas, g, pixels } = drawn(bitmap, [0, 0, width, height], width, height);
    const { data } = pixels;
    const lighter = Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round(255 * (v / 255) ** gamma));
    for (let i = 0; i < data.length; i += 4) {
      data[i] = lighter[data[i]];
      data[i + 1] = lighter[data[i + 1]];
      data[i + 2] = lighter[data[i + 2]];
    }
    g.putImageData(pixels, 0, 0);
    return (await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.9))) ?? blob;
  } finally {
    bitmap.close();
  }
}

const done = new WeakMap(); // by the picture it was made from, as most are sent more than once

/** The picture to send for this one: a brighter JPEG when it is dark, else the same blob. */
export function brighten(blob) {
  if (!done.has(blob)) done.set(blob, brightened(blob).catch(() => blob));
  return done.get(blob);
}
