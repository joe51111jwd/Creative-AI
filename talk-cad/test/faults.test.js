// Pieces that run into each other or hang loose are told above the steps, in plain words.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, size, test, until } from './page.js';

openPage();

const block = (id, at, more) => ({ id, type: 'extrude', at, depth: 20, shape: { kind: 'rect', w: 40, h: 20 }, ...more });
const base = block('base', [0, 0, 0]);
const roll = (x) => block('roll', [x, 0, 0], { group: 'paper_roll' });
const arm = (x) => [block('arm', [0, 60, 0], { group: 'arm' }), block('tip', [x, 60, 0], { group: 'arm' })];
const mm = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
const params = { roll_x: mm('Roll place', 30), tip_x: mm('Tip place', 60) };
const type = async (label, value) => {
  await size(label).fill(value);
  await size(label).press('Enter');
};
const open = (...features) => bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: { params, joints: [], notes: [], features } })) });
const told = async (count, ...lines) => {
  const want = [count ? `Steps, ${count} with a problem` : 'Steps', ...lines];
  const now = () => bench.page.evaluate(() => [document.querySelector('#steps-box summary').textContent, ...[...document.querySelectorAll('#faults li')].map((row) => row.textContent)]);
  await until((w) => JSON.stringify([document.querySelector('#steps-box summary').textContent, ...[...document.querySelectorAll('#faults li')].map((row) => row.textContent)]) === w, JSON.stringify(want)).catch(async () => assert.deepEqual(await now(), want));
};
const OVERLAP = 'The paper roll and the fixed body run into each other by about 10 mm.';
const LOOSE = '2 separate pieces of the arm do not touch each other.';

test('two pieces that overlap and one that hangs loose each get a line, which counts', async () => {
  await idle();
  await open(base, roll('roll_x'), ...arm('tip_x'));
  await told(2, OVERLAP, LOOSE);
  const above = await bench.page.evaluate(() => Boolean(document.querySelector('#faults').compareDocumentPosition(document.querySelector('#steps')) & Node.DOCUMENT_POSITION_FOLLOWING));
  assert.ok(above);
});

test('a line stays in place while it stays the same, and goes when the fault is gone', async () => {
  await bench.page.evaluate(() => {
    window.line = document.querySelector('#faults li');
    window.moved = 0;
    new MutationObserver((changes) => (window.moved += changes.filter((c) => [...c.removedNodes].includes(window.line)).length)).observe(document.querySelector('#faults'), { childList: true });
  });
  await type('Tip place', '40'); // the tip now meets the arm
  await told(1, OVERLAP);
  assert.deepEqual(await bench.page.evaluate(() => [window.line.isConnected, window.moved]), [true, 0]);
  await type('Roll place', '60');
  await told(0);
  await dimsAre('100 mm', '80 mm', '20 mm');
});

test('a hidden piece runs into nothing', async () => {
  await type('Roll place', '30');
  await told(1, OVERLAP);
  await bench.page.click('#steps-box summary');
  await bench.page.locator('#steps li[data-step="roll"]').getByRole('button', { name: 'Hide' }).click();
  await told(0);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors, []));
