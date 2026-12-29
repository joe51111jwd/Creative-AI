// One piece gets another name by voice at once, as one undo step. While Claude answers, Claude gets the sentence.
import assert from 'node:assert/strict';
import { bench, gate, idle, openPage, speak, test, until } from './page.js';

openPage();
bench.checks = [];

const box = (id, z, depth, more) => ({ feature: { id, type: 'extrude', at: [0, 0, z], depth, shape: { kind: 'rect', w: 60, h: 40 }, ...more } });
const part = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part);
const groups = async () => (await part()).features.map((f) => f.group);
const wordsSent = () => bench.asked.filter((a) => /^NEW words:/m.test(a.prompt));
// What the page answered to the last sentence.
const answered = (want) => until((w) => {
  const rows = [...document.querySelectorAll('#log li')];
  return rows.slice(rows.findLastIndex((row) => row.className === 'you') + 1).some((row) => row.textContent === w);
}, want);

test('the lid is renamed, opens by its new name, and one Undo brings the old name back', async () => {
  bench.answers = [[box('body', 0, 30), box('plate', 30, 4, { group: 'lid' }), box('tray_body', -5, 5, { group: 'tray' }), { joint: { id: 'lid_turn', group: 'lid', axis: '-X', at: [0, 20, 30], min: 0, max: 90, now: 0 } }, { say: 'A box.' }], [{ say: 'That is the design.' }]];
  await bench.page.click('#talk'); // in front of the camera a look may be under way at any time
  await until(() => document.querySelector('#stage').dataset.mode === 'talk' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  await speak('It is a box with a lid and a tray.');
  await answered('That is the design.'); // it follows the first sketch by itself
  await idle();
  const [before, sent] = [await part(), wordsSent().length];

  await speak('Rename the lid to tray');
  await answered('Another piece is already called tray.');
  assert.deepEqual(await part(), before);

  await speak('Rename the lid to cover.');
  await answered('The lid is now called cover.');
  assert.deepEqual(await groups(), [undefined, 'cover', 'tray']);
  assert.equal((await part()).joints[0].group, 'cover');
  await bench.page.click('#undo');
  assert.deepEqual(await part(), before);
  await bench.page.click('#redo');

  await speak('Open the cover');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.joints[0].now === 90);
  assert.equal(wordsSent().length, sent, 'none of it needed Claude');
});

test('Claude hears of the new name, and gets the sentence itself while an answer is under way', async () => {
  const rest = gate();
  bench.answers = [[{ wait: rest.opened }, { say: 'Thicker.' }], [{ say: 'Renamed.' }]];
  const sent = wordsSent().length;
  await speak('The tray looks rather flimsy to me');
  await until(() => document.querySelector('#said').classList.contains('busy'));
  await speak('Rename the cover to hood');
  rest.open();
  await answered('Renamed.');
  await idle();
  assert.deepEqual(await groups(), [undefined, 'cover', 'tray']);
  const prompts = wordsSent().slice(sent).map((a) => a.prompt);
  assert.match(prompts[0], /I gave the group "lid" another name myself: it is now "cover"/);
  assert.ok(prompts.some((prompt) => prompt.includes('Rename the cover to hood')));
});
