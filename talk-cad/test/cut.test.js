// Cutting one piece out of a kept picture, with a real picture in a real browser.
import assert from 'node:assert/strict';
import { bench, openPage, test } from './page.js';

openPage();

// The size of the cut, and how far its pixels are from the same place in the picture.
const cut = (box) => bench.page.evaluate(async (at) => {
  const { cutPiece } = await import('/src/camera.js');
  const blob = await (await fetch('example/1.jpg')).blob();
  const piece = await cutPiece({ blob }, at.box);
  const [whole, image] = await Promise.all([blob, piece].map((b) => createImageBitmap(b)));
  const pixels = (source, x, y) => {
    const g = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d');
    g.drawImage(source, -x, -y);
    return g.getImageData(0, 0, image.width, image.height).data;
  };
  const [a, b] = [pixels(whole, at.x, at.y), pixels(image, 0, 0)];
  return { type: piece.type, size: [image.width, image.height], off: a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length };
}, box);

test('a cut from a photo has the size of the piece and its margin, and stays inside at the edges', async () => {
  for (const [box, x, y, size] of [
    [[0.25, 0.25, 0.5, 0.5], 224, 168, [832, 624]],
    [[0, 0, 0.25, 0.25], 0, 0, [368, 276]],
    [[0.75, 0.75, 0.25, 0.25], 912, 684, [368, 276]],
    [[0, 0, 1, 1], 0, 0, [1280, 960]],
  ]) {
    const got = await cut({ box, x, y });
    assert.equal(got.type, 'image/jpeg');
    assert.deepEqual(got.size, size);
    assert.ok(got.off < 4, `${box} is ${got.off} off`);
  }
  assert.deepEqual(bench.errors, []);
});
