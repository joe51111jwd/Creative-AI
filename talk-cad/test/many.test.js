// A long session with 45 different sides: most stay, while the strip, the requests and Stop stay small.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, test, until, wait } from './page.js';

openPage(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 960 });
  window.side = 0;
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want.video) return real(want);
    const g = canvas.getContext('2d');
    setInterval(() => {
      g.fillStyle = '#000';
      g.fillRect(0, 0, 1280, 960);
      g.fillStyle = '#ccc';
      for (let i = 0; i < 48; i++) if (Math.abs(Math.sin((window.side + 1) * 78.233 + i * 12.9898) * 43758.5453) % 1 > 0.5) g.fillRect((i % 8) * 160, Math.floor(i / 8) * 160, 160, 160);
    }, 50);
    return canvas.captureStream(20);
  };
  // The addresses of kept pictures, and those given back.
  window.made = [];
  window.freed = [];
  const { createObjectURL, revokeObjectURL } = URL;
  URL.createObjectURL = (blob) => {
    const url = createObjectURL.call(URL, blob);
    if (blob.type === 'image/jpeg') window.made.push(url);
    return url;
  };
  URL.revokeObjectURL = (url) => {
    if (window.made.includes(url)) window.freed.push(url);
    revokeObjectURL.call(URL, url);
  };
});

const SIDES = 45;
const block = [{ say: 'A rough block.' }, { param: 'w', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];
const strip = () => bench.page.locator('#views img').evaluateAll((all) => all.map((img) => img.src));

test('45 sides are shown: at least 40 stay, and the strip shows the newest six', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await until(() => window.made.length === 1);
  await speak('It is a small flat block.');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  for (let side = 1; side < SIDES; side++) {
    if (side === SIDES - 1) await bench.page.evaluate(() => document.querySelectorAll('#views img').forEach((img) => (img.marked = true)));
    const before = await bench.page.evaluate((n) => ((window.side = n), window.made.length), side);
    await until((n) => window.made.length > n, before);
  }
  const { made, freed } = await bench.page.evaluate(() => ({ made: window.made, freed: window.freed }));
  const left = made.filter((url) => !freed.includes(url));
  assert.equal(left.length, 40);
  assert.equal(new Set(freed).size, made.length - 40);
  assert.deepEqual(await strip(), left.slice(-6));
  assert.equal(await bench.page.locator('#views img').evaluateAll((all) => all.filter((img) => img.marked).length), 5, 'the five that stay are not made again');
});

test('Stop gives the waiting sides one look, and no request carries more than six pictures', async () => {
  await idle();
  await bench.page.click('#stop-recording');
  const from = bench.asked.length;
  await until(() => document.querySelector('#stage').dataset.mode !== 'live');
  await wait(4000); // longer than from one look to the next
  const after = bench.asked.slice(from);
  assert.ok(after.filter((a) => /not studied yet/.test(a.prompt)).length <= 1, `${after.length} requests after Stop`);
  assert.ok(after.length <= 2, 'one look and one comparison');
  assert.ok(bench.asked.some((a) => a.images === 6));
  for (const a of bench.asked) assert.ok(a.images <= 6, `${a.images} pictures`);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []);
});
