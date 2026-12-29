// The names on the buttons under the 3D view, typed instead of pressed.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, test, until } from './page.js';

openPage();

const BOX = [
  { say: 'A box with a lid.' },
  { feature: { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 60, h: 40 } } },
  { feature: { id: 'cover', type: 'extrude', group: 'lid', at: [0, 0, 30], depth: 4, shape: { kind: 'rect', w: 60, h: 40 } } },
];
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
const pressed = (id, on) => until(([id, want]) => document.querySelector(id).getAttribute('aria-pressed') === want, [id, String(on)]);
// The height is seen end on from the top, so its label is hidden there.
const heightShown = (on) => until((want) => !document.querySelectorAll('.dim')[2].hidden === want, on);

test('they change the view on the spot, without a request to Claude', async () => {
  bench.answers = [BOX];
  await type('It is a box with a lid.');
  await dimsAre('60 mm', '40 mm', '34 mm');
  await bench.page.locator('#apart').waitFor();
  await idle();
  await bench.page.waitForTimeout(1500); // what follows the answer by itself
  const from = bench.asked.length;
  await type('take apart');
  await pressed('#apart', true);
  await type('put together');
  await pressed('#apart', false);
  await heightShown(true);
  await type('top');
  await heightShown(false);
  await type('front');
  await heightShown(true);
  await type('inside');
  await pressed('#inside', true);
  await bench.page.waitForTimeout(1500); // longer than it waits before asking about words
  assert.equal(bench.asked.length, from);
});

test('while Claude asks something, "top" is the answer', async () => {
  const question = 'Which side is the hole on?';
  bench.answers = [[{ say: 'A hole.' }, { ask: question }], [{ say: 'On the top.' }]];
  await type('It has a hole.');
  await until((want) => document.querySelector('#ask-text').textContent === want, question);
  await idle();
  const from = bench.asked.length;
  await type('top');
  for (let i = 0; i < 60 && bench.asked.length === from; i++) await bench.page.waitForTimeout(100);
  assert.match(bench.asked[from]?.prompt.split('NEW words:\n')[1] ?? '', /top/);
  await heightShown(true);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
