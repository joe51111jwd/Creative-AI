// A ball joint has a slider for each way it can turn, also for those on a helper group without steps.
import assert from 'node:assert/strict';
import { bench, openPage, test, until } from './page.js';

openPage();

const block = (id, w, h, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more });
const hinge = (id, group, axis, at, more) => ({ id, group, axis, at, min: -40, max: 40, now: 0, ...more });
const open = (part) => bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: { params: {}, notes: [], ...part } })) });
const slidersAre = async (...want) => {
  const rows = () => bench.page.evaluate(() => [...document.querySelectorAll('#joints li')].map((row) => [row.querySelector('label').textContent, row.querySelector('.swatch').title]));
  await until((n) => document.querySelectorAll('#joints li').length === n, want.length);
  assert.deepEqual(await rows(), want);
};
const built = () => until(() => !document.querySelector('#engine').textContent);
const set = (id, value) => bench.page.locator(`#joint-${id}`).evaluate((input, v) => {
  input.dispatchEvent(new PointerEvent('pointerdown'));
  input.value = v;
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new Event('change'));
}, value);
const sizesNow = () => bench.page.evaluate(() => [...document.querySelectorAll('.dim')].map((d) => d.textContent).join());
const sizesAre = (want) => until((w) => [...document.querySelectorAll('.dim')].map((d) => d.textContent).join() === w, want)
  .catch(async () => assert.equal(await sizesNow(), want));

test('a ball mount shows three sliders, and each one turns the piece', async () => {
  const at = [0, 0, 20];
  await open({
    name: 'Ball mount',
    features: [block('foot', 10, 10, 15), block('plate', 80, 50, 6, { group: 'phone_plate', at: [0, 0, 24] })],
    joints: [hinge('mount_turn', 'ball_turn', '+Z', at), hinge('mount_tilt', 'ball_tilt', '+Y', at, { on: 'ball_turn' }), hinge('mount_roll', 'phone_plate', '+X', at, { on: 'ball_tilt' })],
  });
  await slidersAre(['mount turn', 'phone plate'], ['mount tilt', 'phone plate'], ['mount roll', 'phone plate']);
  const straight = '80 mm,50 mm,30 mm';
  await sizesAre(straight);
  const seen = new Set([straight]);
  for (const id of ['mount_turn', 'mount_tilt', 'mount_roll']) {
    await set(id, 30);
    await until((old) => [...document.querySelectorAll('.dim')].map((d) => d.textContent).join() !== old, straight);
    await built();
    assert.equal(await bench.page.locator(`#joints li[data-joint="${id}"] [type=text]`).inputValue(), '30°');
    seen.add(await sizesNow());
    await set(id, 0);
    await sizesAre(straight);
  }
  assert.equal(seen.size, 4, 'each slider turns it another way');
});

test('a rod with ball ends that is tied at its far end shows none for its helper', async () => {
  const wide = { min: -360, max: 360 };
  await open({
    name: 'Mirror',
    features: [block('arm', 6, 30, 6, { group: 'handle' }), block('rod', 60, 4, 4, { group: 'rod', at: [30, 15, 8] }), block('glass', 4, 30, 40, { group: 'mirror', at: [62, 15, 8] })],
    joints: [
      hinge('handle_turn', 'handle', '+Z', [0, 0, 0]), hinge('rod_swing', 'rod_ball', '+Z', [0, 15, 10], { on: 'handle', ...wide }),
      hinge('rod_tilt', 'rod', '+Y', [0, 15, 10], { on: 'rod_ball', ...wide }), hinge('mirror_tilt', 'mirror', '+Y', [60, 15, 30], wide),
    ],
    ties: [{ id: 'rod_end', groups: ['rod', 'mirror'], at: [60, 15, 10] }],
  });
  await until(() => document.querySelector('#joint-handle_turn'));
  await slidersAre(['handle turn', 'handle'], ['rod tilt', 'rod'], ['mirror tilt', 'mirror']);
});

test('a hinged box has the one slider of its lid', async () => {
  await open({ name: 'Box', features: [block('box', 60, 40, 20), block('lid', 60, 40, 4, { group: 'lid', at: [0, 0, 20] })], joints: [hinge('lid_hinge', 'lid', '-X', [0, 20, 20], { min: 0, max: 110 })] });
  await slidersAre(['lid hinge', 'lid']);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
