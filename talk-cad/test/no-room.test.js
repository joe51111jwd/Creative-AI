// A browser that cannot keep the part over a reload says so, for as long as that is true.
import assert from 'node:assert/strict';
import { bench, idle, openPage, size, test, until } from './page.js';

openPage();

const NO_ROOM = 'This browser has no room to keep your model. Save the project from the Save menu before you close or reload the page.';
const part = {
  name: 'Box',
  params: { w: { value: 40, unit: 'mm', source: 'said', label: 'Width' } },
  features: [{ id: 'base', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 'w', h: 20 } }],
};
const problemIs = (want) => until((w) => {
  const box = document.querySelector('#problem');
  return (box.hidden ? '' : box.firstElementChild.textContent) === w;
}, want);
const full = (on) => bench.page.evaluate((v) => (window.full = v), on);
const keptWidth = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.params.w.value);
async function setWidth(value) {
  await size('Width').fill(String(value));
  await size('Width').press('Enter');
}
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
  await until((w) => document.querySelector('#log').textContent.includes(w), words);
}

test('a part that cannot be kept is told, and the next sentence does not clear it', async () => {
  const { page } = bench;
  await page.evaluate(() => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (window.full && k === 'talk-cad') throw new DOMException('full', 'QuotaExceededError');
      real.call(this, k, v);
    };
  });
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await until(() => document.querySelector('#size-w')?.value === '40 mm');
  await setWidth(50);
  await problemIs('');
  await full(true);
  await setWidth(60);
  await problemIs(NO_ROOM);
  assert.equal(await keptWidth(), 50);
  await type('the top is flat');
  await idle();
  await problemIs(NO_ROOM);
});

test('a message about Claude stands beside it, with its button', async () => {
  bench.down = Object.assign(new Error('signed out'), { code: 'signed_out' });
  await type('the back is flat');
  await until((w) => {
    const words = document.querySelector('#problem span').textContent;
    return words.endsWith(` ${w}`) && !document.querySelector('#retry').hidden;
  }, NO_ROOM);
  await setWidth(65);
  await until((w) => document.querySelector('#problem span').textContent.endsWith(` ${w}`), NO_ROOM);
  assert.equal(await bench.page.locator('#retry').isVisible(), true);
  bench.down = null;
  await bench.page.click('#retry');
  await problemIs(NO_ROOM);
  await idle();
});

test('it is not shown over the example, and is back with their own part', async () => {
  await bench.page.evaluate(() => document.querySelector('#example').click());
  await problemIs('');
  await type('the front is flat');
  await problemIs(NO_ROOM);
  await idle();
});

test('it goes away once a save works', async () => {
  await full(false);
  await setWidth(70);
  await problemIs('');
  assert.equal(await keptWidth(), 70);
});
