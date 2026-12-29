// A finished part is still there when its undo steps are gone.
import assert from 'node:assert/strict';
import { bench, dimsAre, openPage, size, steps, test, text, until } from './page.js';

openPage();

const names = () => bench.page.locator('#earlier-list span').allTextContents();
const kept = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part);
const listed = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad-earlier') ?? '[]'));
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}
async function make(name, w) {
  const part = {
    name,
    params: { w: { value: w, unit: 'mm', source: 'said', label: 'Width' } },
    features: [
      { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } },
      { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 5 },
    ],
  };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await dimsAre(`${w} mm`, '20 mm', '10 mm');
}
async function setWidth(value) {
  await size('Width').fill(String(value));
  await size('Width').press('Enter');
  await until((v) => JSON.parse(localStorage.getItem('talk-cad')).part.params.w.value === v, value);
}
async function openList() {
  await bench.page.click('#save > summary');
  await bench.page.click('#earlier > summary');
}

test('the example is never listed', async () => {
  await until(() => document.querySelector('#steps li'));
  await bench.page.click('#save > summary');
  assert.equal(await bench.page.locator('#earlier').isVisible(), false);
  await bench.page.click('#save > summary');
  await make('Shelf block', 55);
  assert.deepEqual(await listed(), []);
});

test('a part left 25 changes ago is listed after a reload, and opens with its sizes and steps', async () => {
  await type('new part');
  await until(() => !document.querySelector('#steps li'));
  await make('Door stop', 80);
  for (let w = 81; w <= 105; w++) await setWidth(w);
  await bench.page.reload();
  await dimsAre('105 mm', '20 mm', '10 mm');
  await openList();
  assert.deepEqual(await names(), ['Shelf block']);
  await bench.page.click('#earlier-list button');
  await dimsAre('55 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 2);
  assert.equal(await size('Width').inputValue(), '55 mm');
  assert.equal(await text('#said'), 'Opened Shelf block. Undo brings the last part back.');
  assert.equal(await bench.page.locator('#save').getAttribute('open'), null);
});

test('Undo brings the second part back', async () => {
  await bench.page.click('#undo');
  await dimsAre('105 mm', '20 mm', '10 mm');
  assert.equal(await bench.page.locator('#part-name').inputValue(), 'Door stop');
});

test('leaving the same part twice lists it once', async () => {
  await bench.page.click('#new');
  await bench.page.click('#undo');
  await dimsAre('105 mm', '20 mm', '10 mm');
  await bench.page.click('#new');
  assert.deepEqual((await listed()).map((p) => p.name), ['Door stop', 'Shelf block']);
});

test('Remove takes one off the list, and the list goes with the last one', async () => {
  await bench.page.click('#save > summary');
  await bench.page.getByRole('button', { name: /^Remove Door stop/ }).click();
  assert.deepEqual(await names(), ['Shelf block']);
  await bench.page.getByRole('button', { name: /^Remove Shelf block/ }).click();
  assert.equal(await bench.page.locator('#earlier').isVisible(), false);
  assert.deepEqual(await listed(), []);
  await bench.page.click('#save > summary');
});

test('with full storage the earlier parts make room for the part on screen', async () => {
  await make('Big block', 60);
  await bench.page.click('#new');
  await make('Small block', 30);
  await bench.page.evaluate(() => {
    localStorage.removeItem('talk-cad-undo');
    for (let size = 1 << 22, n = 0; size >= 1; size >>= 1) {
      try {
        while (true) {
          localStorage.setItem(`filler-${n}`, 'x'.repeat(size));
          n++;
        }
      } catch { /* full for this size */ }
    }
  });
  await bench.page.fill('#part-name', `${'Long '.repeat(15)}block`);
  await bench.page.press('#part-name', 'Tab');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.name.startsWith('Long'));
  assert.equal((await kept()).params.w.value, 30);
  assert.deepEqual(await listed(), []);
  assert.equal(await bench.page.locator('#problem').isVisible(), false);
});
