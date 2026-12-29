// The review page says which side Claude saw in a picture, and shows that picture.
// Without a recording to show, it says why.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { bench, gate, openPage, test, text, until, wait } from './page.js';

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

const OTHER = '20261201-111500';
mkdirSync(path.join(process.env.TALK_CAD_RECORDINGS, OTHER));
writeFileSync(path.join(process.env.TALK_CAD_RECORDINGS, OTHER, 'events.ndjson'), '');

openPage();

test('a side Claude saw is in the list, and its details show the picture', async () => {
  await bench.page.goto(new URL(`/review.html?id=${ID}`, bench.page.url()).href);
  await until(() => /Put aside for new words: look/.test(document.querySelector('#story').textContent));
  await bench.page.locator('#story button', { hasText: 'Claude saw the front in picture 2 (views/014.jpg), closed, not sure' }).click();
  await until(() => document.querySelector('#detail figure img'));
  assert.match(await bench.page.locator('#detail figure img').getAttribute('src'), /\/file\/views\/014\.jpg$/);
  assert.match(await text('#detail'), /Claude saw the front/);
});

const kept = (id = ID) => JSON.parse(readFileSync(path.join(process.env.TALK_CAD_RECORDINGS, id, 'session.json'), 'utf8')).notes;
const review = async (id) => {
  await bench.page.goto(new URL(`/review.html?id=${id}`, bench.page.url()).href);
  await shows(id);
};
// The hint in the details is the last thing the page puts up.
const shows = (id) => until((want) => new URLSearchParams(location.search).get('id') === want && document.querySelector('#which')?.value === want && document.querySelector('#detail p'), id);
const noted = (words) => until((want) => document.querySelector('#noted').textContent === want, words);
let sent = 0;

test('choosing another recording keeps the notes just typed, and sends nothing when there are none', async () => {
  const { page } = bench;
  page.on('request', (r) => (sent += r.url().endsWith('/notes')));
  await page.selectOption('#which', OTHER);
  await shows(OTHER);
  await page.selectOption('#which', ID);
  await shows(ID);
  assert.equal(sent, 0);
  await page.fill('#notes', 'The lid is too thick.');
  await page.selectOption('#which', OTHER);
  await shows(OTHER);
  assert.equal(sent, 1);
  await review(ID);
  assert.equal(await page.inputValue('#notes'), 'The lid is too thick.');
});

test('so does “Talk CAD”, and leaving in any other way', async () => {
  const { page } = bench;
  await page.fill('#notes', 'The hinge is missing.');
  await page.getByRole('link', { name: 'Talk CAD' }).click();
  await page.waitForURL((url) => url.pathname === '/');
  assert.equal(kept(), 'The hinge is missing.');
  await review(ID);
  await page.fill('#notes', 'The hinge is on the wrong side.');
  await page.goto('about:blank');
  for (let i = 0; i < 50 && kept() !== 'The hinge is on the wrong side.'; i++) await wait(100);
  assert.equal(kept(), 'The hinge is on the wrong side.');
  await page.goBack();
  await shows(ID);
});

test('they save by themselves, also when emptied, and an older text never lands on a newer one', async () => {
  const { page } = bench;
  await page.fill('#notes', '');
  await noted('Notes saved.');
  assert.equal(kept(), '');
  const first = gate();
  const bodies = [];
  await page.route('**/notes', async (r) => {
    bodies.push(r.request().postDataJSON().notes);
    if (bodies.length === 1) await first.opened;
    await r.continue();
  });
  await page.fill('#notes', 'One');
  await page.getByRole('button', { name: 'Save notes' }).click();
  await page.fill('#notes', 'Two');
  await page.getByRole('button', { name: 'Save notes' }).click();
  await wait(300);
  assert.deepEqual(bodies, ['One']);
  first.open();
  for (let i = 0; i < 50 && kept() !== 'Two'; i++) await wait(100);
  assert.deepEqual(bodies, ['One', 'Two']);
  assert.equal(kept(), 'Two');
  await noted('Notes saved.');
  await page.unroute('**/notes');
});

test('when they cannot be saved, the page stays on this recording with the text in place', async () => {
  const { page } = bench;
  await page.route('**/notes', (r) => r.fulfill({ status: 500, body: '{}' }));
  await page.fill('#notes', 'Three');
  await page.selectOption('#which', OTHER);
  await noted('The notes could not be saved.');
  await shows(ID);
  assert.equal(await page.inputValue('#notes'), 'Three');
  assert.equal(kept(), 'Two');
  await page.unroute('**/notes');
  await page.selectOption('#which', OTHER);
  await shows(OTHER);
  assert.equal(kept(), 'Three');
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

test('a request whose file is missing still shows the rest of its details', async () => {
  await bench.page.goto(new URL(`/review.html?id=${ID}`, bench.page.url()).href);
  await bench.page.locator('#story button', { hasText: 'Asked Claude' }).click();
  await until(() => /^Asked Claude[^]*Everything recorded[^]*requests\/001\.json/.test(document.querySelector('#detail').textContent));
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
