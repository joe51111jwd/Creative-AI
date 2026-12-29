// A part that is turned without ever stopping: its sides are kept all the same, each at its sharpest.
import assert from 'node:assert/strict';
import { bench, openPage, test, until, wait } from './page.js';

openPage(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 960 });
  // Each scene is a pattern of blocks in a color of its own, so a kept picture tells which it shows.
  const colors = ['rgb(255, 40, 40)', 'rgb(40, 170, 40)', 'rgb(80, 80, 255)', 'rgb(170, 170, 170)'];
  window.scene = { side: 0, blur: 0, moving: true };
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want.video) return real(want);
    const g = canvas.getContext('2d');
    setInterval(() => {
      const { side, blur, moving } = window.scene;
      const slide = moving ? Math.abs(((performance.now() / 1000) % 1) - 0.5) * 80 : 0; // to and fro, 80 pixels a second
      g.filter = 'none';
      g.fillStyle = '#000';
      g.fillRect(0, 0, 1280, 960);
      g.filter = blur ? `blur(${blur}px)` : 'none';
      g.fillStyle = colors[side];
      g.beginPath();
      for (let i = 0; i < 63; i++) if (Math.sin((side + 1) * 78.233 + i * 12.9898) > 0) g.rect((i % 9) * 160 - slide, Math.floor(i / 9) * 160, 160, 160);
      g.fill();
    }, 50);
    return canvas.captureStream(20);
  };
});

const show = (scene) => bench.page.evaluate((s) => Object.assign(window.scene, s), scene);
// For each kept picture: which scene it shows, and its largest step between neighboring pixels.
const kept = () => bench.page.evaluate(() => Promise.all([...document.querySelectorAll('#views img')].map(async (img) => {
  await img.decode();
  const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const { data } = g.getImageData(0, 0, c.width, c.height);
  const sum = [0, 0, 0];
  let step = 0;
  for (let i = 0; i < data.length; i++) {
    if (i % 4 < 3) sum[i % 4] += data[i];
    if (i >= 4 && (i >> 2) % c.width) step = Math.max(step, Math.abs(data[i] - data[i - 4]));
  }
  const most = Math.max(...sum);
  return { side: Math.min(...sum) > most * 0.8 ? 3 : sum.indexOf(most), step };
})));

test('three sides shown without ever stopping are all kept, the sharp picture of each', async () => {
  await show({ blur: 14 });
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await wait(700);
  for (const side of [0, 1, 2]) {
    await show({ side, blur: 14 });
    await wait(700);
    await show({ blur: 0 });
    await wait(1100);
  }
  await until(() => document.querySelectorAll('#views img').length >= 3);
  // On a slow computer the last side may be kept while still blurred. Its sharp picture then follows soon.
  let views = await kept();
  for (let i = 0; i < 20 && views.at(-1).step <= 60; i++) {
    await wait(200);
    views = await kept();
  }
  assert.deepEqual(views.map((v) => v.side), [0, 1, 2]);
  for (const v of views) assert.ok(v.step > 60, `side ${v.side} is blurred: ${v.step}`);
});

test('a side held still is kept within about a second', async () => {
  const took = await bench.page.evaluate(async () => {
    const from = performance.now();
    Object.assign(window.scene, { side: 3, moving: false });
    while (document.querySelectorAll('#views img').length < 4 && performance.now() - from < 5000) await new Promise((ok) => setTimeout(ok, 20));
    return performance.now() - from;
  });
  assert.ok(took < 1500, `${took} ms`);
  assert.equal((await kept()).at(-1).side, 3);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []);
});
