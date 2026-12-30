// A sheet and a flow are steps of the page like any other: they show, change size, move, are undone and come back.
import assert from 'node:assert/strict';
import { bench, dims, idle, openPage, size, test, until } from './page.js';

openPage();
bench.checks = [];

const named = (param, label, value) => ({ param, label, value, unit: 'mm', source: 'said' });
const SHEET = [
  named('leaf_w', 'Leaf width', 60), named('leaf_t', 'Leaf thickness', 4),
  { feature: { id: 'leaf', label: 'Leaf', type: 'sheet', op: 'add', at: [0, 0, 0], t: 'leaf_t', rows: [-40, 0, 40].map((y) => [['-leaf_w/2', y, 0], [0, y, 0], ['leaf_w/2', y, 0]]) } },
];
// A knob above the middle of the sheet, with an arm that reaches past its right edge.
const FLOW = [
  named('knob_d', 'Knob diameter', 20),
  { feature: { id: 'knob', label: 'Knob', type: 'flow', op: 'add', group: 'handle', at: [0, 0, 13], melt: 4, forms: [
    { kind: 'egg', at: [0, 0, 0], size: ['knob_d', 'knob_d', 'knob_d'] },
    { kind: 'limb', path: [[0, 0, 0], [20, 0, 0], [50, 0, 0]], d: [12, 11, 10] },
  ] } },
  { joint: { id: 'handle_turn', group: 'handle', axis: '+Z', at: [0, 0, 13], min: 0, max: 90, now: 0 } },
];
const ALONE = ['64.7 mm', '84.5 mm', '4 mm'];
const BOTH = ['87.4 mm', '84.5 mm', '25 mm'];
const THICKER = ['88.3 mm', '86.3 mm', '26 mm'];
const TURNED = ['64.7 mm', '97.3 mm', '25 mm'];

// These bodies take some seconds to build, and longer beside other tests.
const patient = { timeout: 30000 };
async function sizesAre(want) {
  const there = (w) => [...document.querySelectorAll('.dim')].map((d) => d.textContent).join() === w && !document.querySelector('#engine').textContent;
  await bench.page.waitForFunction(there, want.join(), patient).catch(async () => assert.deepEqual(await dims(), want));
}
async function tell(words, say, lines) {
  bench.answers = [[{ say }, ...lines]];
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
  await until((t) => [...document.querySelectorAll('#log li')].some((row) => row.textContent === t), say);
}
const slider = () => bench.page.getByLabel('handle turn', { exact: true });

async function stepsAre(...want) {
  await until((n) => document.querySelectorAll('#steps li').length === n, want.length);
  const rows = await bench.page.evaluate(() => [...document.querySelectorAll('#steps li')].map((row) => [row.querySelector('span button')?.textContent, row.querySelector('em')?.textContent ?? '']));
  assert.deepEqual(rows, want.map((name) => [name, '']));
}

// Seen from above, a click this far above the middle of the view, in px, marks the sizes of the step that is drawn there.
async function drawnThere(up, ...labels) {
  const { page } = bench;
  await page.click('[data-view=top]');
  await page.waitForTimeout(700);
  const { x, y, width, height } = await page.locator('#view').boundingBox();
  await page.mouse.click(x + width / 2, y + height / 2 - up);
  await until((w) => [...document.querySelectorAll('#sizes .picked label')].map((l) => l.textContent).join() === w, labels.join());
}
const bothDrawn = async () => {
  await drawnThere(0, 'Knob diameter');
  await drawnThere(100, 'Leaf width', 'Leaf thickness');
};

test('a sheet and then a flow in a group of its own show in the view and in the Steps list', async () => {
  await bench.page.click('#new');
  await tell('It has a thin leaf.', 'A leaf.', SHEET);
  await sizesAre(ALONE);
  await stepsAre('Leaf');
  await tell('A knob turns on it.', 'A knob.', FLOW);
  await sizesAre(BOTH);
  await stepsAre('Leaf', 'Knob');
  await idle();
  await bothDrawn();
});

test('another thickness in the panel rebuilds the sheet, and Undo brings the old one back', async () => {
  await size('Leaf thickness').fill('6');
  await size('Leaf thickness').press('Enter');
  await sizesAre(THICKER);
  await stepsAre('Leaf', 'Knob');
  await bench.page.click('#undo');
  await sizesAre(BOTH);
  assert.equal(await size('Leaf thickness').inputValue(), '4 mm');
});

test('the slider of the joint moves the flow and leaves the sheet', async () => {
  await slider().press('End');
  await sizesAre(TURNED);
  await slider().press('Home');
  await sizesAre(BOTH);
});

test('both are still there after a reload, and the sheet still changes', async () => {
  await bench.page.reload();
  await sizesAre(BOTH);
  await stepsAre('Leaf', 'Knob');
  await bothDrawn();
  await size('Leaf thickness').fill('6');
  await size('Leaf thickness').press('Enter');
  await sizesAre(THICKER);
  await slider().press('End');
  await until(() => document.querySelector('#joints [type=text]').value === '90°');
  assert.deepEqual(bench.errors, []);
});
