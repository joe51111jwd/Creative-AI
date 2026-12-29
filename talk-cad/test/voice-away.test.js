// Before a recording, the panel says where the voice goes to be turned into words, and that depends on whether it builds.
import assert from 'node:assert/strict';
import { bench, openPage, test } from './page.js';

openPage();

const line = () => bench.page.locator('#record .where').filter({ hasText: 'into words' }).innerText();
const only = () => bench.page.getByLabel('Only record, do not build');
const AWAY = /your browser may send your voice to its maker .* Your words and some pictures go to Claude\./;

test('while building is on, the voice may leave the computer', async () => assert.match(await line(), AWAY));

test('the line changes at once when the box is ticked, and back again', async () => {
  await only().check();
  assert.equal(await line(), 'Your voice is turned into words on this computer.');
  await only().uncheck();
  assert.match(await line(), AWAY);
});

test('it is right from the start when the box was left ticked', async () => {
  await only().check();
  await bench.page.reload();
  assert.equal(await line(), 'Your voice is turned into words on this computer.');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
