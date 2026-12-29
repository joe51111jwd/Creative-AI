// Cmd+S and Ctrl+S open the Save menu, where the browser would save the web page.
import assert from 'node:assert/strict';
import { bench, openPage, test, until } from './page.js';

openPage();
const press = (key) => bench.page.keyboard.press(key);
const menuOpen = () => bench.page.locator('#save').evaluate((d) => d.open);
const focused = () => bench.page.evaluate(() => document.activeElement.id || document.activeElement.dataset.save);
const words = () => bench.page.inputValue('#words');

test('Ctrl+S while typing opens the Save menu on STEP, and Escape goes back to the words', async () => {
  await bench.page.evaluate(() => addEventListener('keydown', (e) => e.key === 's' && (window.prevented = e.defaultPrevented)));
  await bench.page.click('#words');
  await bench.page.keyboard.type('The hole i');
  await press('Control+s');
  assert.equal(await menuOpen(), true);
  assert.equal(await focused(), 'step');
  assert.equal(await bench.page.evaluate(() => window.prevented), true);
  assert.equal(await words(), 'The hole i');

  await press('Escape');
  assert.equal(await menuOpen(), false);
  assert.equal(await focused(), 'words');
  await bench.page.keyboard.type('s 8 mm');
  assert.equal(await words(), 'The hole is 8 mm');
});

test('with the menu open only the focus moves, and Escape still goes back to the words', async () => {
  await press('Meta+s');
  await press('Tab');
  assert.equal(await focused(), 'stl');
  await press('Meta+s');
  assert.equal(await menuOpen(), true);
  assert.equal(await focused(), 'step');
  await press('Escape');
  assert.equal(await focused(), 'words');
});

test('with Shift or Alt the key is left to the browser', async () => {
  for (const key of ['Control+Shift+s', 'Control+Alt+s']) {
    await press(key);
    assert.equal(await menuOpen(), false);
  }
});

test('Escape from the menu leaves the measuring open that they came from', async () => {
  const mode = () => bench.page.locator('#stage').getAttribute('data-mode');
  await bench.page.setInputFiles('#photo', 'example/2.jpg');
  await until(() => document.querySelector('#stage').dataset.mode === 'photo');
  await bench.page.click('#freeze');
  await until(() => document.querySelector('#marks-todo').textContent);
  await bench.page.fill('#measured-name', 'Slot wi');
  await press('Control+s');
  await press('Escape');
  assert.equal(await mode(), 'measure');
  assert.equal(await focused(), 'measured-name');
  assert.equal(await bench.page.inputValue('#measured-name'), 'Slot wi');
  await press('Escape');
  assert.equal(await mode(), 'photo');
});
