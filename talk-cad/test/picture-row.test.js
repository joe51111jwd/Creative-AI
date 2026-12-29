// Every kept picture is in the row under the camera, which scrolls sideways and follows the newest.
import assert from 'node:assert/strict';
import { bench, openPage, test, until } from './page.js';

openPage();

const count = (n) => until((want) => document.querySelectorAll('#views button').length === want, n);
const mode = (want) => until((m) => document.querySelector('#stage').dataset.mode === m, want);
const inView = (i) => until((at) => {
  const row = document.querySelector('#views').getBoundingClientRect();
  const b = [...document.querySelectorAll('#views button')].at(at).getBoundingClientRect();
  return b.width > 0 && b.left >= row.left && b.right <= row.right;
}, i);
const scrollTo = async (left) => {
  await bench.page.evaluate((x) => (document.querySelector('#views').scrollLeft = x), left);
  await bench.page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))); // until the page has heard of it
};
const srcs = () => bench.page.locator('#views img').evaluateAll((all) => all.map((img) => img.src));
const labels = () => bench.page.locator('#views button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
const numbered = (n) => Array.from({ length: n }, (_, i) => `Measure on picture ${i + 1}`);

// Photos that all differ: a pattern of blocks for each number.
async function add(...numbers) {
  const made = await bench.page.evaluate((all) => all.map((n) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 960 });
    const g = canvas.getContext('2d');
    for (let i = 0; i < 48; i++) {
      g.fillStyle = Math.abs(Math.sin((n + 1) * 78.233 + i * 12.9898) * 43758.5453) % 1 > 0.5 ? '#fff' : '#000';
      g.fillRect((i % 8) * 160, Math.floor(i / 8) * 160, 160, 160);
    }
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }), numbers);
  await bench.page.setInputFiles('#photo', made.map((data, i) => ({ name: `${numbers[i]}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') })));
}

test('eight photos are all in the row, with the newest in view and no wider page', async () => {
  const { page } = bench;
  await page.setViewportSize({ width: 400, height: 850 });
  await add(1);
  await count(1);
  const height = () => page.evaluate(() => document.querySelector('#views').offsetHeight);
  const one = await height();
  await add(2, 3, 4, 5, 6, 7, 8);
  await count(8);
  await inView(-1);
  assert.deepEqual(await labels(), numbered(8));
  assert.equal(await height(), one);
  const { wide, row, under } = await page.evaluate(() => ({
    wide: document.documentElement.scrollWidth,
    row: document.querySelector('#views').getBoundingClientRect().bottom,
    under: document.querySelector('#corner').getBoundingClientRect().top,
  }));
  assert.ok(wide <= 400, `the page is ${wide} px wide`);
  assert.ok(row <= under, 'the captions and buttons stay free');
});

test('after measuring, the newest is still in view', async () => {
  await bench.page.locator('#views button').last().click();
  await mode('measure');
  await bench.page.click('#measure-close');
  await inView(-1);
});

test('the first is reached with the keyboard, and can be taken out', async () => {
  const { page } = bench;
  const before = await srcs();
  await page.evaluate(() => document.querySelectorAll('#views img').forEach((img) => (img.marked = true)));
  await page.locator('#views button').last().focus();
  for (let i = 0; i < 7; i++) await page.keyboard.press('Shift+Tab');
  await inView(0);
  await page.keyboard.press('Enter');
  await mode('measure');
  await page.click('#remove-picture');
  await count(7);
  assert.deepEqual(await srcs(), before.slice(1));
  assert.deepEqual(await labels(), numbered(7));
  assert.ok(await page.locator('#views img').evaluateAll((all) => all.every((img) => img.marked)), 'the others are not made again');
});

test('a new photo moves the row only when the person has not scrolled back', async () => {
  await scrollTo(0);
  await add(9);
  await count(8);
  await inView(0);
  await scrollTo(9999);
  await add(10);
  await count(9);
  await inView(-1);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
