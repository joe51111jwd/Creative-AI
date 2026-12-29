// The review page says which side Claude saw in a picture, and shows that picture.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { bench, openPage, test, text, until } from './page.js';

const ID = '20261201-101500';
const dir = path.join(process.env.TALK_CAD_RECORDINGS, ID);
mkdirSync(path.join(dir, 'views'), { recursive: true });
writeFileSync(path.join(dir, 'views/014.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
writeFileSync(path.join(dir, 'events.ndjson'), [
  { t: 1000, type: 'view', view: 14, file: 'views/014.jpg', width: 1920, height: 1080 },
  { t: 2000, type: 'request', task: 'look', pictures: 2, file: 'requests/001.json', sent: true },
  { t: 3000, type: 'seen', cause: 2, picture: 2, view: 14, side: 'front', open: false, pieces: [], sure: false },
  { t: 4000, type: 'overtaken', cause: 2, task: 'look' },
].map((e, i) => `${JSON.stringify({ id: i + 1, ...e })}\n`).join(''));

openPage();

test('a side Claude saw is in the list, and its details show the picture', async () => {
  await bench.page.goto(new URL(`/review.html?id=${ID}`, bench.page.url()).href);
  await until(() => /Put aside for new words: look/.test(document.querySelector('#story').textContent));
  await bench.page.locator('#story button', { hasText: 'Claude saw the front in picture 2 (views/014.jpg), closed, not sure' }).click();
  await until(() => document.querySelector('#detail figure img'));
  assert.match(await bench.page.locator('#detail figure img').getAttribute('src'), /\/file\/views\/014\.jpg$/);
  assert.match(await text('#detail'), /Claude saw the front/);
});
