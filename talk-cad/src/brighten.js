// Makes a dark picture of the part brighter on its way to Claude, so that grooves
// and recesses show, and brings down the glare on a pale or shiny one, so that seams and
// edges do. Goes by brightness alone, whatever the picture is of.
import { greyOf } from './camera.js';

const WANTED = 0.33; // of full brightness, for the darkest quarter
const LEAST = 0.4; // stronger than this shows mostly noise
const ENOUGH = 0.95; // closer to 1 than this makes no difference worth a new JPEG
const NEAR_WHITE = 225; // of 255
const CLIPPED = 253; // from here on there is no detail left to bring out
const GLARING = 1 / 3; // of the picture near white, clipped or not
const DETAILED = 0.1; // of the picture near white but not clipped
const CALM = 0.4; // more shows steps in the bright areas better, but flattens what is a little darker
const MIDDLE = 2 / 3; // of the width and of the height, where the part is held
const LOOK_W = 160;
const LOOK_H = 120;

/** The gamma that brings the darkest quarter of these grey values, 0 to 255, to about a third of full brightness. */
export function gammaFor(grey) {
  const dark = Float32Array.from(grey).sort()[Math.floor(grey.length / 4)] / 255;
  if (!(dark < WANTED)) return 1; // bright enough, or no values at all
  return Math.max(LEAST, Math.log(WANTED) / Math.log(dark));
}

/** Whether much of these grey values is near white, with detail left in it. */
export function hasGlare(grey) {
  let white = 0;
  let clipped = 0;
  for (const v of grey) {
    if (v >= NEAR_WHITE) white++;
    if (v >= CLIPPED) clipped++;
  }
  return white > grey.length * GLARING && white - clipped > grey.length * DETAILED;
}

function lighten(data, gamma) {
  const lighter = Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round(255 * (v / 255) ** gamma));
  for (let i = 0; i < data.length; i += 4) {
    data[i] = lighter[data[i]];
    data[i + 1] = lighter[data[i + 1]];
    data[i + 2] = lighter[data[i + 2]];
  }
}

// Steepest at white, which itself stays white, and next to nothing in the dark. All three
// colours of a pixel go down by the same share, or a pale tint would become a strong one.
const calmed = Float32Array.from({ length: 256 }, (_, v) => 1 - CALM * ((v / 255) ** 2 - (v / 255) ** 11));
function calm(data) {
  const grey = greyOf(data);
  for (let i = 0; i < grey.length; i++) {
    const share = calmed[Math.round(grey[i])];
    for (let c = i * 4; c < i * 4 + 3; c++) data[c] *= share;
  }
}

/** What to do to the pixels of a picture whose part has these grey values, or null to leave them. A dark part counts as dark, however white the rest is. */
export function relightFor(grey) {
  const gamma = gammaFor(grey);
  if (gamma <= ENOUGH) return (data) => lighten(data, gamma);
  return hasGlare(grey) ? calm : null;
}

/** The box around all these pieces, each [x, y, w, h] in fractions of the picture, or null when none is known. */
export function boxOf(boxes) {
  const all = Object.values(boxes ?? {});
  if (!all.length) return null;
  const x = Math.min(...all.map((b) => b[0]));
  const y = Math.min(...all.map((b) => b[1]));
  return [x, y, Math.max(...all.map((b) => b[0] + b[2])) - x, Math.max(...all.map((b) => b[1] + b[3])) - y];
}

function drawn(bitmap, [x, y, w, h], width, height) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, x, y, w, h, 0, 0, width, height);
  return { canvas, g, pixels: g.getImageData(0, 0, width, height) };
}

async function brightened(blob, [x, y, w, h]) {
  const bitmap = await createImageBitmap(blob);
  try {
    const { width, height } = bitmap;
    const part = drawn(bitmap, [width * x, height * y, width * w, height * h], LOOK_W, LOOK_H);
    const relight = relightFor(greyOf(part.pixels.data));
    if (!relight) return blob;
    const { canvas, g, pixels } = drawn(bitmap, [0, 0, width, height], width, height);
    relight(pixels.data);
    g.putImageData(pixels, 0, 0);
    return (await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.9))) ?? blob;
  } finally {
    bitmap.close();
  }
}

const EDGE = (1 - MIDDLE) / 2;
const done = new WeakMap(); // by the picture it was made from, as most are sent more than once

/** The picture to send for this one: a new JPEG when the part in it is dark or glaring, else the same blob. Without a `box` the part is taken to be in the middle. */
export function brighten(blob, box) {
  const at = box ?? [EDGE, EDGE, MIDDLE, MIDDLE];
  const known = done.get(blob);
  if (known?.at.join() === at.join()) return known.sent;
  const sent = brightened(blob, at).catch(() => blob);
  done.set(blob, { at, sent });
  return sent;
}
