// Ctrl+Z takes back what was typed where someone types, and a change to the model everywhere else.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, until, wait } from './page.js';

openPage();
const FIRST = ['60 mm', '20 mm', '10 mm'];
const CHANGED = ['60 mm', '20 mm', '15 mm'];
const block = (depth) => [{ say: `${depth} mm high.` }, { feature: { id: 'body', type: 'extrude', depth, shape: { kind: 'rect', w: 60, h: 20 } } }];
const key = (name) => bench.page.keyboard.press(name);
const words = () => bench.page.locator('#words');
// Long enough for a change to the model to show.
const staysChanged = async () => {
  await wait(700);
  await dimsAre(...CHANGED);
  assert.equal(await bench.page.locator('#redo').isDisabled(), true);
};

test('after a typed change, the key in the empty word box takes it back and puts it back', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent > '0:00');
  bench.answers = [block(10)];
  await speak('It is a small flat block.');
  await dimsAre(...FIRST);
  await idle();
  bench.answers = [block(15)];
  await words().fill('it is a bit higher than that');
  await words().press('Enter');
  await dimsAre(...CHANGED);
  await idle();
  assert.equal(await bench.page.evaluate(() => document.activeElement.id), 'words');
  await key('Control+z');
  await dimsAre(...FIRST);
  await key('Control+Shift+z');
  await dimsAre(...CHANGED);
});

test('with text in the word box the model stays', async () => {
  await words().pressSequentially('the hole');
  await key('Control+z');
  await staysChanged();
  await words().fill('');
});

test('in the notes after a recording the model stays', async () => {
  const { page } = bench;
  await page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  const notes = page.getByLabel('Notes', { exact: true });
  await notes.pressSequentially('The bend is sharp.');
  await key('Control+z');
  await staysChanged();
});

test('on a checkbox the key is for the model', async () => {
  const { page } = bench;
  await page.getByRole('button', { name: 'All recordings' }).click();
  await page.getByLabel('Only record, do not build').focus();
  await key('Control+z');
  await dimsAre(...FIRST);
  await key('Control+Shift+z');
  await dimsAre(...CHANGED);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors, []));
