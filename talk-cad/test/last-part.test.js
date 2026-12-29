// A part that is there again when the page opens says that it is their last one.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, size, speak, steps, test, text, until } from './page.js';

openPage();
const tag = () => bench.page.locator('#last-tag');
const words = () => text('#last-tag p');
const shown = () => tag().isVisible();
const day = (time, year) => bench.page.evaluate(([t, y]) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', ...(y && { year: 'numeric' }) }), [time, year]);
const storedTime = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).time);
const storeTime = (time) => bench.page.evaluate((t) => localStorage.setItem('talk-cad', JSON.stringify({ ...JSON.parse(localStorage.getItem('talk-cad')), time: t })), time);
async function make(name, w) {
  const part = {
    name,
    params: { w: { value: w, unit: 'mm', source: 'said', label: 'Width' } },
    features: [{ id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } }],
  };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await dimsAre(`${w} mm`, '20 mm', '10 mm');
}

test('the example and a project they have just opened have no such tag', async () => {
  await until(() => document.querySelector('#steps li'));
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), true);
  assert.equal(await shown(), false);
  await make('Shelf block', 55);
  assert.equal(await shown(), false);
});

test('after a reload the tag names the part and the day it was changed', async () => {
  const time = await storedTime();
  assert.ok(Math.abs(Date.now() - time) < 60000);
  await bench.page.reload();
  await dimsAre('55 mm', '20 mm', '10 mm');
  assert.equal(await words(), `Your last part: Shelf block, changed ${await day(time)}`);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
  assert.equal(await storedTime(), time, 'opening the page changes nothing');
});

test('a day in another year has its year, and a part stored without a time shows no day', async () => {
  const time = new Date(2020, 4, 6, 12).getTime();
  await storeTime(time);
  await bench.page.reload();
  assert.equal(await words(), `Your last part: Shelf block, changed ${await day(time, true)}`);
  await storeTime(undefined);
  await bench.page.reload();
  assert.equal(await words(), 'Your last part: Shelf block');
});

test('its New part button empties the model, and Undo brings the part back', async () => {
  await bench.page.click('#last-new');
  await until(() => !document.querySelector('#steps li'));
  assert.equal(await shown(), false);
  assert.equal(await text('#said'), 'Started a new part. Undo brings the last one back.');
  await bench.page.reload();
  assert.equal(await shown(), false, 'an empty page');
  await bench.page.click('#undo');
  await dimsAre('55 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 1);
});

test('changing the part takes the tag away', async () => {
  await bench.page.reload();
  await tag().waitFor();
  await size('Width').fill('60');
  await size('Width').press('Enter');
  await dimsAre('60 mm', '20 mm', '10 mm');
  assert.equal(await shown(), false);
});

test('a long name stays whole beside the button on a narrow window', async () => {
  await make('Wall bracket for the long garden hose with a hook on the left and a tray below', 70);
  await bench.page.setViewportSize({ width: 360, height: 780 });
  await bench.page.reload();
  await tag().waitFor();
  const fits = await bench.page.evaluate(() => {
    const box = (sel) => document.querySelector(sel).getBoundingClientRect();
    const [pane, name, button] = ['#pane', '#last-tag p', '#last-new'].map(box);
    const p = document.querySelector('#last-tag p');
    return { inside: name.left >= pane.left && button.right <= pane.right && name.bottom <= pane.bottom, apart: name.right <= button.left, whole: p.scrollWidth <= p.clientWidth };
  });
  assert.deepEqual(fits, { inside: true, apart: true, whole: true });
  await bench.page.setViewportSize({ width: 1360, height: 850 });
});

test('Start talking takes the tag away', async () => {
  await bench.page.click('#talk');
  await until(() => document.querySelector('#stage').dataset.mode === 'talk' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  assert.equal(await shown(), false);
  bench.answers = [[{ say: 'Noted.' }]];
  await speak('it hangs on a wall');
  await until(() => document.querySelector('#said').textContent === 'Noted.');
  await idle();
  assert.equal(await shown(), false);
  assert.deepEqual(bench.errors, []);
});
