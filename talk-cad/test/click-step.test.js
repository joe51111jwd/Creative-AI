// A click on the model says which step made that spot, and marks its sizes. A drag does not.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, until, wait } from './page.js';

openPage();
const size = (param, label, value) => ({ param, label, value, unit: 'mm', source: 'said' });
const block = (id, depth, more) => ({ feature: { id, label: id, type: 'extrude', depth, shape: { kind: 'rect', w: 'width', h: 'width' }, ...more } });
const well = (z, more) => ({ feature: { id: 'well', label: 'Holes', type: 'hole', axis: '-Z', at: [0, 0, z], d: 'hole_d', depth: 5, ...more } });
const SIZES = [size('width', 'Width', 60), size('hole_d', 'Hole diameter', 30)];
const SAID = 'Holes: hole diameter 30 mm';
const marked = () => bench.page.locator('#sizes .picked label').allInnerTexts();
const markedAre = (...want) => until((w) => [...document.querySelectorAll('#sizes .picked label')].map((l) => l.textContent).join() === w, want.join());
const said = () => bench.page.locator('#said').innerText();

// The middle of the view, where the bottom of the hole is seen, or a place beside the part.
async function spot(beside = false) {
  const { x, y, width, height } = await bench.page.locator('#view').boundingBox();
  return beside ? [x + 20, y + height - 20] : [x + width / 2, y + height / 2];
}
async function drag([x, y], dx, dy) {
  await bench.page.mouse.move(x, y);
  await bench.page.mouse.down();
  await bench.page.mouse.move(x + dx, y + dy, { steps: 5 });
  await bench.page.mouse.up();
}

test('a click on a hole in a part of one piece says its name and size, and marks the row', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[{ say: 'A plate.' }, ...SIZES, block('plate', 10), well(10)]];
  await speak('It is a plate with a hole.');
  await dimsAre('60 mm', '60 mm', '10 mm');
  await idle();
  await wait(600);
  await bench.page.mouse.click(...(await spot()));
  await markedAre('Hole diameter');
  assert.equal(await said(), SAID);
  await wait(500);
  assert.deepEqual(await marked(), ['Hole diameter'], 'lighting it up leaves the mark');
});

test('a click beside the model clears the mark, and a drag marks nothing', async () => {
  await bench.page.mouse.click(...(await spot(true)));
  await markedAre();
  assert.notEqual(await said(), SAID);
  await drag(await spot(), 40, 5);
  await wait(500);
  assert.deepEqual(await marked(), []);
  assert.notEqual(await said(), SAID);
});

test('it works on a piece that was lifted out, and a change of a size clears the mark', async () => {
  await bench.page.click('#new');
  bench.answers = [[{ say: 'A box.' }, ...SIZES, block('box', 10), block('lid', 10, { group: 'lid', at: [0, 0, 10] }), well(20, { group: 'lid' })]];
  await speak('It is a box with a lid.');
  await dimsAre('60 mm', '60 mm', '20 mm');
  await idle();
  await wait(600);
  const [x, y] = await spot();
  await drag([x, y - 40], 80, -40); // a little above the middle is well inside the hole
  await wait(300);
  assert.ok(await bench.page.locator('#put-back').isVisible(), 'the lid is out of its place');
  assert.deepEqual(await marked(), [], 'the drag marks nothing');
  await bench.page.mouse.click(x + 80, y - 80);
  await markedAre('Hole diameter');
  await bench.page.fill('#size-width', '62');
  await bench.page.press('#size-width', 'Enter');
  await markedAre();
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
