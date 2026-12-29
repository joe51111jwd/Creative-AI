// Where the pieces go when a model is taken apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boxAround, shiftBox, spreadOut } from '../src/apart.js';
import { jointsOf } from '../src/linkage.js';

const piece = (group, ...box) => ({ name: group, box });
const body = piece('', [-30, -20, 0], [30, 20, 30]);
const slide = (group, axis, min = 0, max = 40) => ({ id: group, type: 'slide', group, axis, min, max });

function moved(groups, joints) {
  const shifts = spreadOut(groups, joints);
  const boxes = groups.map((g, i) => shiftBox(g.box, shifts[i]));
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b, j) => {
    assert.ok([0, 1, 2].some((k) => a[1][k] < b[0][k] || b[1][k] < a[0][k]), `${groups[i].name} and ${groups[i + 1 + j].name} touch`);
  }));
  return shifts;
}
const ways = (shifts) => shifts.map((s) => s.map(Math.sign).join());

test('a lid and what lies in the middle go up, with the lid still on top', () => {
  const shifts = moved([piece('lid', [-30, -20, 30], [30, 20, 34]), body, piece('ball', [-5, -5, 10], [5, 5, 20])]);
  assert.deepEqual(ways(shifts), ['0,0,1', '0,0,0', '0,0,1']);
  assert.ok(30 + shifts[0][2] > 20 + shifts[2][2]);
});

test('a piece leaves on the side where it lies furthest out', () => {
  const shifts = moved([body, piece('knob', [-34, -2, 12], [-28, 2, 16]), piece('foot', [-10, -10, -2], [10, 10, 1])]);
  assert.deepEqual(ways(shifts), ['0,0,0', '-1,0,0', '0,0,-1']);
});

test('a sliding piece goes the way it opens', () => {
  const drawer = piece('drawer', [-25, -20, 5], [25, 18, 25]);
  assert.deepEqual(ways(moved([body, drawer], [slide('drawer', '-Y')]))[1], '0,-1,0');
  assert.deepEqual(ways(moved([body, drawer], [slide('drawer', 'X')]))[1], '1,0,0');
  assert.deepEqual(ways(moved([body, drawer], [slide('drawer', '+Y', -40, 0)]))[1], '0,-1,0');
});

test('a slide on a turned piece goes along its turned axis', () => {
  const hinge = { id: 'h', group: 'lid', axis: '-Y', at: [-30, 0, 30], min: 0, max: 90 };
  const groups = [body, piece('lid', [-34, -20, 30], [-30, 20, 90]), piece('bolt', [-33, -2, 80], [-31, 2, 91])];
  const bolt = { ...slide('bolt', 'X'), on: 'lid' };
  const [, , up] = moved(groups, [{ ...hinge, now: 90 }, bolt]);
  assert.ok(up[2] > 5 && Math.abs(up[0]) < 1e-6);
  const [, slanted] = moved([body, piece('bolt', [-5, -5, 10], [5, 5, 20])], [{ ...hinge, now: 45 }, bolt]);
  assert.ok(slanted[0] > 1 && Math.abs(slanted[0] - slanted[2]) < 1e-6);
});

test('a slide on a slanted axis leaves along it', () => {
  const drawer = piece('drawer', [-25, -20, 5], [25, 18, 25]);
  const [, way] = moved([body, drawer], [slide('drawer', [0, -3, 3])]);
  assert.ok(way[2] > 1 && Math.abs(way[1] + way[2]) < 1e-6 && way[0] === 0);
  const part = (axis) => ({ params: { reach: { value: 7, unit: 'mm' } }, features: [], joints: [slide('drawer', axis)] });
  const [, sized] = moved([body, drawer], jointsOf(part([0, '-reach', 7])));
  way.forEach((v, k) => assert.ok(Math.abs(v - sized[k]) < 1e-6));
  assert.deepEqual(ways(moved([body, drawer], jointsOf(part([0, 'gone', 0]))))[1], '0,-1,0', 'without one that can be worked out it leaves where it lies furthest out');
});

test('without a fixed group, the first one with no joint stays', () => {
  const [lid, tray] = [piece('lid', [0, 0, 10], [20, 20, 12]), piece('tray', [0, 0, 0], [20, 20, 10])];
  assert.deepEqual(ways(moved([lid, tray], [{ id: 'j', group: 'lid', axis: 'X', at: [0, 0, 10], min: 0, max: 90 }])), ['0,0,1', '0,0,0']);
});

test('many pieces in one place all come free', () => {
  const many = Array.from({ length: 12 }, (_, i) => piece(`p${i}`, [i - 8, -4, 8], [i, 4, 16 + i]));
  moved([body, ...many]);
  assert.deepEqual(boxAround([body.box, [[0, 0, -5], [1, 40, 2]]]), [[-30, -20, -5], [30, 40, 30]]);
});
