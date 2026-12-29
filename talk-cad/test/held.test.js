// What the build report says of a hinge with nothing that holds its piece on the axis.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { finish } from '../src/kernel.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const kernel = await loadKernel();
const block = (id, group, at, w, h, depth, more) => ({ id, type: 'extrude', ...(group && { group }), at, depth, shape: { kind: 'rect', w, h }, ...more });
const round = (id, group, at, d, h, more) => ({ id, type: 'cylinder', ...(group && { group }), at, d, h, ...more });
const hole = (id, group, at, d) => ({ id, type: 'hole', ...(group && { group }), axis: '-Z', at, d, depth: 'through' });
const bought = (id, group, part, at, more) => ({ id, type: 'bought', group, part, at, ...more });
const hinge = (group, more) => ({ id: `${group}_turn`, group, axis: '+Z', at: [0, 0, 0], min: 0, max: 90, now: 0, ...more });
const partOf = (features, joints = [hinge('bar')], more) => ({ name: 'x', params: {}, features, joints, ...more });
const unheld = (problems) => problems.filter((p) => p.kind === 'unheld');
function said(part) {
  const { problems } = kernel.build(part);
  assert.deepEqual(problems.filter((p) => p.level === 'error'), []);
  return unheld(problems);
}
const quiet = (part, why) => assert.deepEqual(said(part), [], why);
const one = (part, why) => assert.equal(said(part).length, 1, why);

const plate = block('plate', '', [0, 0, 0], 40, 40, 5);
const bar = block('bar', 'bar', [20, 0, 5], 60, 16, 5);
const plateHole = hole('plate_hole', '', [0, 0, 5], 6.4);
const barHole = hole('bar_hole', 'bar', [0, 0, 10], 6.4);

test('a bar that only lies on its plate gives one warning, also in the later checks', () => {
  const part = partOf([plate, bar]);
  const warning = {
    id: null, level: 'warning', kind: 'unheld', joint: 'bar_turn', groups: ['bar', ''],
    text: 'nothing holds "bar" on its pivot "bar_turn", it only lies against the fixed body: a pin through both is missing, or a peg on one with a hole for it in the other',
  };
  assert.deepEqual(said(part), [warning]);
  kernel.build(part, { later: true });
  assert.deepEqual(unheld(finish(kernel.check())), [warning]);
});

test('holes without a pin, a pin through only one of the two and a round plate that lies on another hold nothing', () => {
  one(partOf([plate, bar, plateHole, barHole]), 'two holes and no pin');
  one(partOf([plate, bar, barHole, round('pin', 'pin', [0, 0, 7.5], 6, 10)]), 'a pin that ends above the plate');
  one(partOf([plate, round('disc', 'bar', [0, 0, 5], 36, 5)]), 'a disc on a plate');
  one(partOf([plate, bar, round('peg', 'bar', [30, 0, 10], 6, 10)]), 'a peg somewhere else');
});

test('a peg in a hole holds, whichever of the two has it', () => {
  quiet(partOf([plate, bar, barHole, round('peg', '', [0, 0, 5], 6, 8)]));
  quiet(partOf([plate, bar, plateHole, round('peg', 'bar', [0, 0, 0], 6, 6)]));
});

test('a pin or a screw in a group of its own holds', () => {
  const pin = round('pin', 'pin', [0, 0, -1], 6, 14);
  quiet(partOf([plate, bar, plateHole, barHole, pin]));
  quiet(partOf([plate, bar, pin]), 'through solid pieces');
  quiet(partOf([plate, bar, plateHole, barHole, pin], [hinge('bar'), { id: 'pin_fixed', type: 'fixed', group: 'pin', on: 'bar', min: 0, max: 0, now: 0 }]), 'fastened to the bar');
});

test('a bearing between the two and the shaft of a stepper hold', () => {
  const thick = [block('plate', '', [0, 0, 0], 40, 40, 7), hole('seat', '', [0, 0, 7], 22.2)];
  const above = block('bar', 'bar', [20, 0, 7], 60, 16, 5);
  quiet(partOf([...thick, above, round('peg', 'bar', [0, 0, 0], 7.9, 8), bought('bearing', 'bearing', 'bearing 608', [0, 0, 0])]));
  quiet(partOf([plate, hole('boss_hole', '', [0, 0, 5], 23), bar, hole('hub', 'bar', [0, 0, 10], 5.1), bought('motor', 'motor', 'stepper nema17', [0, 0, 0])]));
});

test('a ball in a round seat and a slanted pin hold', () => {
  const ball = [block('foot', '', [0, 0, -20], 40, 40, 20), { id: 'seat', type: 'sphere', op: 'cut', at: [0, 0, 0], d: 20.6 }, { id: 'ball', type: 'sphere', group: 'bar', at: [0, 0, 0], d: 20 }];
  quiet(partOf(ball));
  const rot = { axis: 'Y', deg: 30, about: [0, 0, 0] };
  const tilted = { axis: [0.5, 0, Math.sqrt(3) / 2] };
  const slanted = [plate, bar].map((f) => ({ ...f, rot }));
  one(partOf(slanted, [hinge('bar', tilted)]));
  quiet(partOf([...slanted, round('pin', 'pin', [0, 0, -1], 6, 14, { rot })], [hinge('bar', tilted)]));
});

test('nothing is said where it is not a plain hinge, or where what holds it may be missing', () => {
  quiet(partOf([plate, bar], [{ id: 'bar_slide', type: 'slide', group: 'bar', axis: '+X', min: 0, max: 20, now: 0 }]), 'a slide');
  quiet(partOf([plate, bar], [hinge('bar', { rise: 2 })]), 'a screw');
  quiet(partOf([plate, bar], [hinge('helper'), hinge('bar', { on: 'helper' })]), 'a helper group without steps');
  quiet(partOf([bar]), 'nothing to turn on yet');
  quiet(partOf([plate, bar, round('pin', 'pin', [0, 0, -1], 6, 14, { off: true })]), 'the pin is hidden');
  quiet(partOf([plate, { ...bar, at: [20, 0, 25] }]), 'far above the plate, which is said already');
  const box = block('box', '', [0, 0, 0], 80, 60, 40, { hollow: { t: 2, open: ['+Z'] } });
  quiet(partOf([box, block('lid', 'lid', [0, 0, 40], 80, 60, 4)], [hinge('lid', { axis: '-X', at: [0, 30, 40] })]), 'a lid on the edge of its box');
  const link = block('link', 'link', [45, 0, 10], 20, 10, 5);
  const tied = said(partOf([plate, bar, link], [hinge('bar'), hinge('link', { on: 'bar', at: [40, 0, 0] })], { ties: [{ id: 'pin', groups: ['link', ''], at: [50, 0, 10] }] }));
  assert.ok(!tied.some((p) => p.joint === 'link_turn'), 'a pin tie holds the link');
});

const linkages = new URL('./linkages/', import.meta.url);
for (const file of readdirSync(linkages)) {
  test.slow(`the hinges of ${file} give nothing`, () => quiet(JSON.parse(readFileSync(new URL(file, linkages), 'utf8'))));
}
