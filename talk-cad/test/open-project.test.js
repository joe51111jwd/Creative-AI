// Opening a saved project from the start screen, and asking for it in words.
import assert from 'node:assert/strict';
import { bench, dimsAre, openPage, test, text, until } from './page.js';

openPage();

const NO_PROJECT = 'That file is not a Talk CAD project.';
const box = { name: 'Saved box', named: true, params: {}, features: [{ id: 'b', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 44, h: 20 } }] };
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
const said = (words) => until((want) => document.querySelector('#said').textContent === want, words);
const menuOpen = () => bench.page.locator('#save').evaluate((el) => el.open);

// Presses the button and picks a file in the window that opens.
async function pick(data, name = 'part.json') {
  const [chooser] = await Promise.all([bench.page.waitForEvent('filechooser'), bench.page.click('#open-label')]);
  await chooser.setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
}

test('asked for in words, it says where to press, asks Claude nothing and leaves the example', async () => {
  const { page } = bench;
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(await page.locator('#open-label').isVisible(), true);
  await type('open a project');
  await said('Press “Open a project”, below the two ways to start.');
  await page.waitForTimeout(500); // a request would go out after 100 ms
  assert.equal(bench.asked.length + bench.quick.length, 0);
  assert.equal(await page.locator('#sample-tag').isVisible(), true);
  await dimsAre('60 mm', '40 mm', '35 mm');
});

test('a file that is no project says so on the start screen, and leaves the example', async () => {
  await pick({ name: 'something else' });
  await until((want) => document.querySelector('#idle-note').textContent === want, NO_PROJECT);
  assert.equal(await menuOpen(), false);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), true);
});

test('a file from another program is named by its kind, on the start screen and under Save', async () => {
  const noStl = 'Talk CAD opens only its own project files and photos, not STL files.';
  await pick('solid part', 'part.stl');
  await until((want) => document.querySelector('#idle-note').textContent === want, noStl);
  await bench.page.setInputFiles('#open', { name: 'part.stl', mimeType: 'model/stl', buffer: Buffer.from('solid part') });
  await until((want) => document.querySelector('#save-result').textContent === want, noStl);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), true);
  await bench.page.keyboard.press('Escape');
});

test('a project opens, and the message goes', async () => {
  await pick({ part: box });
  await dimsAre('44 mm', '20 mm', '10 mm');
  assert.equal(await text('#said'), 'Opened Saved box.');
  assert.equal(await bench.page.locator('#idle-note').textContent(), '');
});

test('picked under Save, a file that is no project still says so there', async () => {
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await until((want) => document.querySelector('#save-result').textContent === want, NO_PROJECT);
  assert.equal(await menuOpen(), true);
  assert.equal(await bench.page.locator('#idle-note').textContent(), '');
  await bench.page.keyboard.press('Escape');
});

test('away from the start screen, it names the Save menu and leaves the part', async () => {
  await bench.page.click('#talk');
  await until(() => document.querySelector('#stage').dataset.mode === 'talk');
  const before = bench.asked.length + bench.quick.length;
  await type('open my project');
  await said('Press Save, then “Open a project”.');
  await bench.page.waitForTimeout(500);
  assert.equal(bench.asked.length + bench.quick.length, before);
  await dimsAre('44 mm', '20 mm', '10 mm');
  assert.equal(await bench.page.locator('#part-name').inputValue(), 'Saved box');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors, []));
