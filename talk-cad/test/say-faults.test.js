// What is wrong with the pieces is told on the page when they ask, without waiting for Claude.
import assert from 'node:assert/strict';
import { bench, idle, openPage, size, test, text, until } from './page.js';

openPage();

const block = (id, at, more) => ({ id, type: 'extrude', at, depth: 20, shape: { kind: 'rect', w: 40, h: 20 }, ...more });
const part = { params: { roll_x: { label: 'Roll place', value: 30, unit: 'mm', source: 'said' } }, joints: [], notes: [], features: [block('base', [0, 0, 0]), block('roll', ['roll_x', 0, 0], { group: 'paper_roll' })] };
const answers = async (words, want) => {
  const asked = bench.asked.length;
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
  await until((w) => document.querySelector('#said').textContent === w, want).catch(async () => assert.equal(await text('#said'), want));
  assert.equal(bench.asked.length, asked, words);
};
const place = async (value) => {
  await size('Roll place').fill(value);
  await size('Roll place').press('Enter');
};
const OVERLAP = 'The paper roll and the fixed body run into each other by about 10 mm. Say "fix it" and Claude mends it.';
const NONE = 'No, no pieces run into each other as far as I checked.';

test('the pieces that run into each other are named, and only when those are asked about', async () => {
  await idle();
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await until(() => document.querySelector('#faults li'));
  await answers('does anything collide', OVERLAP);
  await answers('is anything loose', 'No, no piece has parts that do not touch each other as far as I checked.');
  await answers('are there any problems', OVERLAP);
});

test('right after a change the answer is about the model as it is then', async () => {
  await place('40');
  await answers('does anything collide', NONE);
  await place('30');
  await answers('does anything collide', OVERLAP);
});
