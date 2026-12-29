// Pieces that run into each other while a joint moves, with shapes simple enough to know where.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findTouch } from '../src/touch.js';

const RAD = Math.PI / 180;

function box(name, [x, y, z], [X, Y, Z]) {
  const vertices = Array.from({ length: 8 }, (_, i) => [i & 1 ? X : x, i & 2 ? Y : y, i & 4 ? Z : z]).flat();
  const triangles = [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5];
  return { name, vertices, triangles };
}

// A closed outline of [radius, x] turned about the X axis through [y, z], in `round` by `along` squares.
function lathe(name, outline, round, [y, z] = [0, 0]) {
  const vertices = outline.flatMap(([r, x]) => Array.from({ length: round }, (_, i) => [x, y + r * Math.cos((i / round) * 360 * RAD), z + r * Math.sin((i / round) * 360 * RAD)]).flat());
  const triangles = outline.flatMap((_, k) => Array.from({ length: round }, (_, i) => {
    const [a, b] = [k * round, ((k + 1) % outline.length) * round];
    const n = (i + 1) % round;
    return [a + i, b + i, b + n, a + i, b + n, a + n];
  }).flat());
  return { name, vertices, triangles };
}

const join = (name, ...list) => list.reduce((sum, m) => ({
  name, vertices: [...sum.vertices, ...m.vertices], triangles: [...sum.triangles, ...m.triangles.map((i) => i + sum.vertices.length / 3)],
}), { vertices: [], triangles: [] });

const hinge = (group, more) => ({ id: `${group}_turn`, group, type: 'hinge', dir: [0, -1, 0], at: [0, 0, 0], min: 0, max: 180, ...more });
const slide = (group, more) => ({ id: `${group}_slide`, group, type: 'slide', dir: [1, 0, 0], min: 0, max: 100, ...more });

function find(meshes, joints, ties = [], id = joints[0].id) {
  const steps = findTouch(meshes, { joints, ties }, id);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

const near = (found, at, off, groups) => {
  assert.ok(found, 'nothing found');
  assert.ok(Math.abs(found.at - at) <= off, `${found.at} is not ${at}`);
  assert.deepEqual([...found.groups].sort(), [...groups].sort());
};

const lid = box('lid', [0, -20, 0], [80, 20, 3]);
const shell = box('', [0, -20, -30], [80, 20, 0]);

test('touch_lid_hits_a_post_at_a_known_angle', () => {
  // The top of the lid, 3 above the hinge, meets the edge of the post at (-30, 40).
  const post = box('post', [-60, -5, 0], [-30, 5, 40]);
  const angle = Math.atan2(40, -30) / RAD - Math.asin(3 / 50) / RAD;
  const found = find([shell, lid, post], [hinge('lid')]);
  near(found, angle, 0.5, ['lid', 'post']);
  assert.equal(found.joint, 'lid_turn');
});

test('touch_lid_that_rests_on_its_case_is_not_reported', () => {
  assert.equal(find([shell, lid], [hinge('lid', { max: 90 })]), null);
});

test('touch_lid_pressed_down_into_its_case_is_reported', () => {
  near(find([shell, lid], [hinge('lid', { min: -90, max: 90 })]), 0, 0.5, ['', 'lid']);
});

test('touch_drawer_hits_a_wall', () => {
  const drawer = box('drawer', [0, -20, 0], [50, 20, 20]);
  for (const [y, z] of [[60, 60], [20, 20], [5, 90]]) { // larger than the drawer, just as large, and a post
    near(find([drawer, box('', [73.4, -y, 20 - z], [75.4, y, z])], [slide('drawer')]), 23.4, 0.2, ['', 'drawer']);
  }
});

test('touch_thin_wall_far_away_is_not_jumped_over', () => {
  const plate = box('plate', [0, -20, 0], [1, 20, 20]);
  near(find([plate, box('', [700, -30, -30], [701, 30, 30])], [slide('plate', { max: 900 })]), 699, 0.2, ['', 'plate']);
});

test('touch_edges_that_cross_with_no_corner_inside', () => {
  const across = box('', [40, -50, 9], [44, 50, 13]);
  near(find([box('bar', [0, -2, 0], [100, 2, 4]), across], [slide('bar', { dir: [0, 0, 1] })]), 5, 0.2, ['', 'bar']);
});

test('touch_the_nearest_of_both_ways_counts', () => {
  const block = box('block', [0, 0, 0], [10, 10, 10]);
  const walls = [box('right', [40, 0, 0], [45, 10, 10]), box('left', [-25, 0, 0], [-20, 10, 10])];
  near(find([block, ...walls], [slide('block', { min: -100 })]), -20, 0.2, ['block', 'left']);
});

test('touch_a_piece_that_is_moved_along_by_a_tie', () => {
  const pieces = [box('knob', [0, 90, 0], [10, 95, 10]), box('rack', [0, 0, 0], [10, 10, 10]), box('', [40, 0, 0], [45, 10, 10])];
  const joints = [hinge('knob', { at: [5, 92, 5], max: 360 }), slide('rack')];
  near(find(pieces, joints, [{ id: 'mesh', joints: ['knob_turn', 'rack_slide'], ratio: 0.2 }]), 150, 1, ['', 'rack']);
});

const guide = lathe('', [[10, 0], [10, 60], [16, 60], [16, 0]].reverse(), 48);
const rod = lathe('piston', [[0.01, 5], [0.01, 45], [10, 45], [10, 5]].reverse(), 48);

test('touch_piston_in_its_guide_is_not_reported', () => {
  assert.equal(find([guide, rod], [slide('piston', { min: -40, max: 60 })]), null);
});

test('touch_piston_that_hits_a_stop_beyond_its_guide_is_reported', () => {
  const stop = box('', [80, -5, -5], [85, 5, 5]);
  near(find([join('', guide, stop), rod], [slide('piston', { min: -40, max: 60 })]), 35, 0.2, ['', 'piston']);
});

test('touch_piece_sunk_whole_in_another_counts_as_there_from_the_start', () => {
  const core = box('core', [20, -3, -3], [26, 3, 3]);
  assert.equal(find([core, box('', [0, -20, -20], [60, 20, 20])], [slide('core', { max: 90 })]), null);
});

test('touch_tied_gears_are_left_out', () => {
  // Square wheels, whose corners surely go through each other.
  const wheels = [box('small', [-5, 0, -5], [5, 4, 5]), box('large', [6, 0, -10], [26, 4, 10])];
  const joints = [hinge('small', { max: 360 }), hinge('large', { at: [16, 0, 0], min: -360, max: 360 })];
  assert.equal(find(wheels, joints, [{ id: 'teeth', joints: ['small_turn', 'large_turn'], ratio: -0.5 }]), null);
  assert.ok(find(wheels, joints));
});

test('touch_can_be_stopped_after_any_step', () => {
  const steps = findTouch([shell, lid], { joints: [hinge('lid')], ties: [] }, 'lid_turn');
  for (let i = 0; i < 3; i++) assert.equal(steps.next().done, false);
  assert.equal(steps.return().done, true);
});

test('touch_two_pieces_of_5000_triangles_take_less_than_a_second', (t) => {
  const ring = (r, x0, x1, n) => Array.from({ length: n }, (_, i) => [r, x0 + ((x1 - x0) * i) / (n - 1)]);
  const tube = lathe('', [...ring(10, 0, 60, 25), ...ring(16, 60, 0, 25)].reverse(), 50);
  const piston = lathe('piston', [...ring(0.01, 5, 45, 25), ...ring(10, 45, 5, 25)].reverse(), 50);
  const swung = lathe('arm', [...ring(0.01, 5, 45, 25), ...ring(10, 45, 5, 25)].reverse(), 50, [0, 30]);
  for (const [name, meshes, joint] of [['slide', [tube, piston], slide('piston', { min: -40, max: 60 })], ['swing', [tube, swung], hinge('arm', { max: 360 })]]) {
    assert.ok(meshes.every((m) => m.triangles.length === 15000));
    let best = Infinity; // of three, as other work on the computer slows this down too
    for (let i = 0; i < 3 && best >= 1000; i++) {
      const start = process.cpuUsage();
      find(meshes, [joint]);
      const { user, system } = process.cpuUsage(start);
      best = Math.min(best, (user + system) / 1000);
    }
    t.diagnostic(`${name}: ${Math.round(best)} ms`);
    assert.ok(best < 1000, `${name} took ${best} ms`);
  }
});
