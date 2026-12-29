// The review page says which side Claude saw in a picture, and shows that picture.
// Without a recording to show, it says why.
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

const PLAYER = ['.films', '.transport', '#track', '.below'];
const open = (query = '') => bench.page.goto(new URL(`/review.html${query}`, bench.page.url()).href);
async function says(sentence) {
  await until((s) => document.querySelector('#missing').textContent === `${s} Back to Talk CAD`, sentence);
  assert.equal(await bench.page.locator('#missing').isVisible(), true);
  for (const part of PLAYER) assert.equal(await bench.page.locator(part).isVisible(), false, part);
  assert.equal(await bench.page.getByRole('link', { name: 'Back to Talk CAD' }).isVisible(), true);
}
const GONE = 'That recording is not here any more. Pick another one above.';

test('an unknown recording is said to be gone, and the first one in the list can be picked', async () => {
  await open('?id=20200101-000000');
  await says(GONE);
  assert.equal(await bench.page.locator('#which').evaluate((s) => s.selectedIndex), -1);
  await bench.page.selectOption('#which', ID);
  await until(() => /Put aside for new words: look/.test(document.querySelector('#story')?.textContent));
  assert.equal(await bench.page.locator('#missing').isVisible(), false);
  for (const part of PLAYER) assert.equal(await bench.page.locator(part).isVisible(), true, part);
});

test('a recording removed after the list was read is said to be gone', async () => {
  await bench.page.route('**/summary', (route) => route.fulfill({ status: 404, json: {} }));
  await open(`?id=${ID}`);
  await says(GONE);
  assert.equal(await bench.page.locator('#which').evaluate((s) => s.selectedIndex), -1);
  await bench.page.unrouteAll();
});

test('with no recordings at all, the page says so', async () => {
  await bench.page.route('**/rec/list', (route) => route.fulfill({ json: [] }));
  for (const query of ['', `?id=${ID}`]) {
    await open(query);
    await says('There are no recordings yet.');
    assert.equal(await bench.page.locator('#which').isVisible(), false);
  }
  await bench.page.unrouteAll();
});

test('with the server gone, the page says how to start it again', async () => {
  for (const url of ['**/rec/list', '**/summary']) {
    await bench.page.route(url, (route) => route.abort());
    await open(`?id=${ID}`);
    await says('Talk CAD has stopped on this computer. Open start.command again, then reload this page.');
    await bench.page.unrouteAll();
  }
});

test('a recording at its end plays again from the start, and from anywhere else it goes on', async () => {
  const { page } = bench;
  const clock = async () => Number((await text('#clock')).split(':')[1]);
  const free = () => page.evaluate(() => document.activeElement.blur()); // a button or list in focus keeps the keys to itself
  const speed = async (value) => {
    await page.locator('#speed').selectOption(value);
    await free();
  };
  const plays = () => until(() => document.querySelector('#play').textContent === 'Pause');
  const stops = () => until(() => document.querySelector('#play').textContent === 'Play');

  await page.goto(new URL(`/review.html?id=${ID}`, page.url()).href);
  await until(() => document.querySelectorAll('#story button').length === 4);
  for (const press of [() => page.locator('#play').click(), () => page.keyboard.press(' ')]) {
    await speed('0.25');
    await page.keyboard.press('Shift+ArrowRight');
    const end = await clock();
    assert.ok(end >= 4, `the end is at ${end} s`);
    await press();
    await plays();
    assert.ok(await clock() < 1, 'it starts again near 0:00');
    await free();
    await page.keyboard.press(' ');
    await stops();

    await page.locator('#story button', { hasText: 'Asked Claude' }).click();
    await free();
    await press();
    await plays();
    assert.ok(await clock() >= 2, 'it goes on from where it was');
    await speed('4');
    await stops();
    assert.equal(await clock(), end);
  }
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_|Failed to load resource/.test(e)), []));
