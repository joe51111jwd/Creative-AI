// The model of an earlier recording can be saved, and worked on again, from that recording's page.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { bench, dimsAre, idle, openPage, size, speak, steadyCamera, steps, test, text, until } from './page.js';

openPage(steadyCamera);
const recordings = () => readdirSync(process.env.TALK_CAD_RECORDINGS).sort();
const goTo = (where) => bench.page.goto(new URL(where, bench.page.url()).href);
const block = (name, w) => [
  { say: 'A block.' }, { rename: name }, { param: 'w', label: 'Width', value: w, source: 'said' },
  { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } },
  { feature: { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 5 } },
];

async function record(name, w) {
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  bench.answers = [block(name, w)];
  await speak('A small block with a hole.');
  await dimsAre(`${w} mm`, '20 mm', '10 mm');
  await idle();
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
}

test('a recording’s page saves its model', async () => {
  await record('Shelf Block', 55);
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  await record('Other block', 80);
  await goTo(`review.html?id=${recordings()[0]}`);
  for (const [name, saved] of [['Save STEP', 'shelf-block.step'], ['Save STL', 'shelf-block.stl']]) {
    const link = bench.page.getByRole('link', { name });
    await link.waitFor();
    assert.equal(await link.getAttribute('download'), saved);
    assert.equal(await link.evaluate((a) => fetch(a.href).then((r) => r.status)), 200);
  }
});

test('its model opens, and is still there after a reload', async () => {
  await bench.page.getByRole('link', { name: 'Open this model' }).click();
  await dimsAre('55 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 2);
  assert.equal(await bench.page.locator('#part-name').inputValue(), 'Shelf Block');
  assert.equal(new URL(bench.page.url()).search, '');
});

test('Undo brings back the part that was there before', async () => {
  await bench.page.click('#undo');
  await dimsAre('80 mm', '20 mm', '10 mm');
  await bench.page.click('#redo');
  await dimsAre('55 mm', '20 mm', '10 mm');
});

test('a reload keeps what was changed since', async () => {
  await size('Width').fill('60');
  await size('Width').press('Enter');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await bench.page.reload();
  await dimsAre('60 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 2);
});

test('a recording that does not exist says so, and leaves the part alone', async () => {
  await goTo('./?open=20200101-000000');
  await until(() => /No model was found/.test(document.querySelector('#idle-note').textContent));
  await dimsAre('60 mm', '20 mm', '10 mm');
  assert.equal(new URL(bench.page.url()).search, '');
});

test('when only recording, it says how to see the opened model', async () => {
  await bench.page.getByRole('checkbox', { name: /Only record/ }).check();
  await goTo(`./?open=${recordings()[0]}`);
  await until(() => /Shelf Block is open/.test(document.querySelector('#idle-note').textContent));
  await bench.page.getByRole('checkbox', { name: /Only record/ }).uncheck();
  await dimsAre('55 mm', '20 mm', '10 mm');
  assert.equal(await text('#idle-note'), '');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_|status of 404/.test(e)), []));
