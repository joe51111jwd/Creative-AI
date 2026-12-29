// What the build report says of a pin that has no room to turn in its hole.
import assert from 'node:assert/strict';
import { finish } from '../src/kernel.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const kernel = await loadKernel();
const block = (id, group, at, w, h, depth, more) => ({ id, type: 'extrude', ...(group && { group }), at, depth, shape: { kind: 'rect', w, h }, ...more });
const round = (id, group, at, d, h, more) => ({ id, type: 'cylinder', ...(group && { group }), at, d, h, ...more });
const hole = (id, group, at, d, more) => ({ id, type: 'hole', ...(group && { group }), axis: '-Z', at, d, depth: 'through', ...more });
const hinge = (group, more) => ({ id: `${group}_turn`, group, axis: '+Z', at: [0, 0, 0], min: 0, max: 90, now: 0, ...more });
const fixed = (group, on) => ({ id: `${group}_mount`, type: 'fixed', group, on, min: 0, max: 0, now: 0 });
const partOf = (features, joints, more) => ({ name: 'x', params: {}, features, joints, ...more });

function said(part, how) {
  const { problems } = kernel.build(part, how);
  assert.deepEqual(problems.filter((p) => p.level === 'error'), []);
  return problems.filter((p) => p.kind === 'tight');
}
const quiet = (part, why) => assert.deepEqual(said(part), [], why);
function one(part, groups, room, why) {
  const found = said(part);
  assert.deepEqual(found.map((p) => p.tight), [{ groups, room }], why);
  return found[0];
}

const base = [block('base', '', [0, 0, 0], 40, 40, 5), round('pin', '', [0, 0, 5], 8, 12)];
const arm = (d, more) => [block('bar', 'arm', [20, 0, 6], 60, 16, 8), hole('bore', 'arm', [0, 0, 14], d, more)];

test('a pin of 8 in a hole of 8 gives one warning, with both pieces and both sizes', () => {
  assert.deepEqual(one(partOf([...base, ...arm(8)], [hinge('arm')]), ['', 'arm'], 0), {
    id: null, level: 'warning', kind: 'tight', groups: ['', 'arm'], tight: { groups: ['', 'arm'], room: 0 },
    text: 'the round pin of the fixed body, 8 mm across, has no room to turn in the hole of "arm", 8 mm across: make the hole 0.2 to 0.4 mm wider than the pin',
  });
  one(partOf([...base, ...arm(8.05)], [hinge('arm', { now: 40 })]), ['', 'arm'], 0.05, 'also when it stands turned');
});

test('it is quiet from 0.1 mm of room on, and comes with the later checks', () => {
  quiet(partOf([...base, ...arm(8.1)], [hinge('arm')]));
  quiet(partOf([...base, ...arm(8.3)], [hinge('arm')]));
  const tight = partOf([...base, ...arm(8)], [hinge('arm')]);
  assert.deepEqual(said(tight, { later: true }), []);
  assert.equal(finish(kernel.check()).filter((p) => p.kind === 'tight').length, 1);
});

test('a hinge along X and one on a slanted axis are looked at alike', () => {
  const alongX = (d) => partOf([
    block('base', '', [0, 0, 0], 5, 40, 40, { axis: '+Z' }), round('pin', '', [2.5, 0, 20], 8, 12, { axis: '+X' }),
    block('bar', 'arm', [4, 20, 20], 60, 16, 8, { axis: '+X' }), hole('bore', 'arm', [12, 0, 20], d, { axis: '-X' }),
  ], [hinge('arm', { axis: '-X', at: [50, 0, 20] })]);
  one(alongX(8), ['', 'arm'], 0);
  quiet(alongX(8.3));
  const rot = { about: [0, 0, 0], axis: 'Y', deg: 30 };
  const slanted = (d) => partOf([...base, ...arm(d)].map((f) => ({ ...f, rot })), [hinge('arm', { axis: ['sin(30)', 0, 'cos(30)'] })]);
  one(slanted(8), ['', 'arm'], 0);
  quiet(slanted(8.3));
});

test('the round faces tell, whatever steps made them', () => {
  const ring = (id, group, inner, outer) => ({ id, type: 'revolve', group, axis: 'Z', at: [0, 0, 6], profile: [[inner, 0], [outer, 0], [outer, 8], [inner, 8]] });
  one(partOf([...base, ring('ring', 'arm', 4, 10)], [hinge('arm')]), ['', 'arm'], 0, 'a revolve');
  one(partOf([...base, { id: 'pipe', type: 'tube', group: 'arm', d: 14, wall: 3, at: [0, 0, 6], path: [[0, 0, 0], [0, 0, 8]] }], [hinge('arm')]), ['', 'arm'], 0, 'a tube');
  one(partOf([...base, block('bar', 'arm', [20, 0, 6], 60, 16, 8), round('cut', 'arm', [0, 0, 5], 8, 10, { op: 'cut' })], [hinge('arm')]), ['', 'arm'], 0, 'a cut');
  one(partOf([block('base', '', [0, 0, 0], 40, 40, 5), hole('bore', '', [0, 0, 5], 8), round('pin', 'arm', [0, 0, 0], 8, 20)], [hinge('arm')]), ['arm', ''], 0, 'the pin turns');
  const slot = block('slot', 'arm', [-10, 0, 6], 20, 2, 8, { op: 'cut' });
  one(partOf([...base, ...arm(8), slot], [hinge('arm')]), ['', 'arm'], 0, 'a hole with a slot in it');
});

test('pieces that do not turn in each other give nothing', () => {
  const free = [block('far', 'arm', [60, 0, 0], 10, 10, 10)];
  quiet(partOf([block('base', '', [0, 0, 0], 40, 40, 5), hole('bore', '', [0, 0, 5], 8), round('pin', '', [0, 0, 0], 8, 9), ...free], [hinge('arm')]), 'a pin in its own group');
  quiet(partOf([...base, ...arm(8)], [fixed('arm', '')]), 'a fixed joint');
  const loose = round('pin', 'pin', [0, 0, 5], 8, 12);
  const plate = block('base', '', [0, 0, 0], 40, 40, 5);
  quiet(partOf([plate, loose, ...arm(8)], [hinge('arm'), fixed('pin', 'arm')]), 'carried together');
  one(partOf([plate, loose, ...arm(8)], [hinge('arm'), fixed('pin', '')]), ['pin', 'arm'], 0);
  const both = [hinge('arm'), hinge('pin')];
  quiet(partOf([plate, loose, ...arm(8)], both, { ties: [{ id: 'same', joints: ['arm_turn', 'pin_turn'], ratio: 1 }] }), 'tied to turn alike');
  quiet(partOf([...base, ...arm(8)], [hinge('arm', { at: [30, 0, 0] })]), 'a hinge on another axis');
});

test('a slide is left to the check of pieces in their guides, so it is told once', () => {
  const { text } = one(partOf([...base, ...arm(8)], [{ ...hinge('arm'), type: 'slide', at: undefined }]), ['arm', ''], 0);
  assert.match(text, /is wedged in its slide/);
});

test('bought parts, a lid on a rim, threads and pieces that run into each other give nothing', () => {
  const bearing = (group) => ({ id: 'bearing', type: 'bought', group, part: 'bearing 608', axis: '+Z', at: [0, 0, 6] });
  quiet(partOf([...base, bearing('bearing')], [hinge('bearing')]), 'a bearing');
  const wheel = [round('wheel', 'wheel', [0, 0, 6], 40, 7), hole('seat', 'wheel', [0, 0, 13], 22), bearing('wheel')];
  quiet(partOf([...base, ...wheel], [hinge('wheel')]), 'a bearing in the group of its wheel');
  const box = round('box', '', [0, 0, 0], 40, 20, { hollow: { t: 2, open: ['+Z'] } });
  quiet(partOf([box, round('lid', 'lid', [0, 0, 20], 40, 3)], [hinge('lid')]), 'a lid on a rim');
  const [bar, bore] = arm(8);
  quiet(partOf([...base, bar, { ...bore, thread: 'M10' }], [hinge('arm')]), 'a tapped hole');
  const thread = { id: 'thread', type: 'thread', group: 'arm', op: 'cut', axis: '+Z', at: [0, 0, 6], d: 10, pitch: 2, h: 3, depth: 1 };
  quiet(partOf([...base, { ...bar, depth: 3 }, { ...bore, at: [0, 0, 9] }, thread], [hinge('arm')]), 'a thread');
  const found = kernel.build(partOf([...base, ...arm(7)], [hinge('arm')])).problems;
  assert.deepEqual(found.filter((p) => p.groups).map((p) => p.kind), ['overlap']);
});
