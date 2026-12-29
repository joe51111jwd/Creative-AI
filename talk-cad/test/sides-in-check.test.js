// A check compares the model with every side that was shown, not only with the newest pictures.
import assert from 'node:assert/strict';
import { bench, idle, openPage, test, wait } from './page.js';

openPage();

const SHOWN = ['bottom', 'inside', null, null, null, null, ...Array(6).fill('front')];
const captions = (request) => request.prompt.split('---- PICTURES ----')[1].split('---- NOW ----')[0].trim().split('\n');

test('a check holds the front, bottom and inside after six more pictures of the front', async () => {
  const { page } = bench;
  const files = await page.evaluate((n) => Array.from({ length: n }, (_, k) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
    const g = canvas.getContext('2d');
    for (let i = 0; i < 48; i++) {
      g.fillStyle = Math.sin((k + 1) * 78.233 + i * 12.9898) * 43758.5453 % 1 > 0 ? '#fff' : '#000';
      g.fillRect((i % 8) * 80, Math.floor(i / 8) * 80, 80, 80);
    }
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }), SHOWN.length);
  const says = (from, to, ...more) => [{ say: 'I see it.' }, { seen: SHOWN.slice(from, to).flatMap((side, i) => (side ? [{ picture: i + 1, side, open: side === 'inside', pieces: [], sure: true }] : [])) }, ...more];
  // Six photos fit in the first look, and five once there is a model to go with them.
  bench.looks = [says(0, 6, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 77, h: 20 } } }), says(6, 11), says(11, 12)];
  await page.setInputFiles('#photo', files.map((data, i) => ({ name: `${i}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') })));
  for (let i = 0; i < 300 && bench.asked.length < 3; i++) await wait(50);
  await idle();
  assert.equal(bench.asked.length, 3, `all photos are studied: ${JSON.stringify(bench.asked.map(captions))}`);

  await page.click('#compare');
  for (let i = 0; i < 100 && bench.asked.length < 4; i++) await wait(50);
  const check = bench.asked[3];
  assert.match(check.prompt, /whether the model matches the real part/);
  const list = captions(check);
  assert.equal(check.images, 6);
  for (const side of ['front, closed', 'bottom, closed', 'inside, open']) assert.equal(list.filter((l) => l.includes(`seen as the ${side}.`)).length, 1, list.join('\n'));
  assert.equal(list.filter((l) => /seen a little earlier/.test(l)).length, 2, list.join('\n'));
  assert.deepEqual(bench.errors, []);
});
