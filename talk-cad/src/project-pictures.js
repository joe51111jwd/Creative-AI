// Puts the pictures of the part into a project file as text, and gets them out again.

import { FIELDS } from './kept-pictures.js';

const CHUNK = 0x8000; // bytes turned into characters at once: a whole picture is more than a call can take

async function toText(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunks = [];
  for (let i = 0; i < bytes.length; i += CHUNK) chunks.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK)));
  return btoa(chunks.join(''));
}
const toBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

// Throws when it is no picture.
async function check(blob) {
  (await createImageBitmap(blob)).close();
}

// What is known of each picture is read at once, as it may change while the pictures are turned into text.
export const picturesToText = (views) => Promise.all(views.map(async (v) => ({
  ...Object.fromEntries(FIELDS.map((k) => [k, v[k]])),
  blob: await toText(v.blob),
  close: v.close ? await toText(v.close) : null,
  sig: await toText(new Blob([v.sig])),
})));

async function pictureFrom(saved, sigLength, readable) {
  const shot = Object.fromEntries(FIELDS.map((k) => [k, saved[k]]));
  const jpeg = async (text) => {
    const blob = new Blob([toBytes(text)], { type: 'image/jpeg' });
    await readable(blob);
    return blob;
  };
  shot.sig = new Float32Array(toBytes(saved.sig).buffer);
  if (shot.sig.length !== sigLength || !shot.sig.every(Number.isFinite)) throw new Error('no signature');
  if (!Number.isSafeInteger(shot.id) || shot.id < 1 || !Number.isFinite(shot.kept)) throw new Error('no place in the row');
  if (!Array.isArray(shot.seen?.pieces)) delete shot.seen;
  shot.blob = await jpeg(saved.blob);
  shot.close = saved.close ? await jpeg(saved.close) : null;
  return shot;
}

// The pictures of a project file in the order they were saved, ready for camera.putBack(). A damaged one is left out.
// One after the other, as each takes many megabytes while it is checked.
export async function picturesFromText(list, sigLength, readable = check) {
  const shots = [];
  for (const saved of Array.isArray(list) ? list : []) {
    const shot = await pictureFrom(saved, sigLength, readable).catch(() => null);
    if (shot && !shots.some((s) => s.id === shot.id)) shots.push(shot);
  }
  return shots;
}
