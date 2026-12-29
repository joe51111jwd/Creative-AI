// Pieces that are in each other only with two joints bent: a line under the sliders says so while they stand like that.
import assert from 'node:assert/strict';
import { bench, openPage, test, text, until } from './page.js';

const box = (id, group, at, [w, h], depth) => ({ id, type: 'extrude', ...(group && { group }), at, depth, shape: { kind: 'rect', w, h } });
const turn = (id, group, z, more) => ({ id, group, axis: '+Y', at: [0, 0, z], min: 0, max: 90, now: 0, ...more });
const part = {
  name: 'Arm',
  params: {},
  notes: [],
  features: [
    box('base', '', [55, 0, -40], [130, 40], 15), box('post', '', [0, -10, -25], [10, 10], 30),
    box('upper', 'upper_arm', [0, 0, 0], [10, 10], 60), box('lower', 'forearm', [0, 10, 55], [10, 10], 45),
  ],
  joints: [turn('shoulder', 'upper_arm', 0), turn('elbow', 'forearm', 60, { on: 'upper_arm' })],
};
openPage();

const bend = (id, to) => bench.page.locator(`#joint-${id}`).evaluate((input, value) => {
  input.dispatchEvent(new PointerEvent('pointerdown'));
  input.value = value;
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new Event('change'));
}, to);
const line = (want) => until((t) => document.querySelector('#meeting').textContent === t, want);
const LINE = 'The forearm runs into the fixed body like this.';

test('the line comes once both joints are bent, and goes when one is set back', async () => {
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await bench.page.locator('#joint-elbow').waitFor();
  await bend('shoulder', 90);
  assert.equal(await text('#meeting'), '');
  await bend('elbow', 90);
  await line(LINE);
  assert.equal(await bench.page.locator('#faults li, #joints .told').count(), 0, 'it is no fault, and limits no joint');
  await bend('elbow', 0);
  await line('');
  await bend('elbow', 90);
  await line(LINE);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
