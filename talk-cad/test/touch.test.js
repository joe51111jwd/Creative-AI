// Pieces that run into each other while a joint moves, with shapes simple enough to know where.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { orderOf, poseBefore } from '../src/motion.js';
import { findInPose, findTouch } from '../src/touch.js';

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
    return [a + i, b + n, b + i, a + i, a + n, b + n];
  }).flat());
  return { name, vertices, triangles };
}

// The same piece with its X axis pointing up, moved along X.
const upright = (m, x) => ({ ...m, vertices: m.vertices.map((_, i, v) => (i % 3 === 0 ? v[i + 1] + x : i % 3 === 1 ? v[i + 1] : v[i - 2])) });

const join = (name, ...list) => list.reduce((sum, m) => ({
  name, vertices: [...sum.vertices, ...m.vertices], triangles: [...sum.triangles, ...m.triangles.map((i) => i + sum.vertices.length / 3)],
}), { vertices: [], triangles: [] });

const hinge = (group, more) => ({ id: `${group}_turn`, group, type: 'hinge', dir: [0, -1, 0], at: [0, 0, 0], min: 0, max: 180, ...more });
const slide = (group, more) => ({ id: `${group}_slide`, group, type: 'slide', dir: [1, 0, 0], min: 0, max: 100, ...more });

function find(meshes, joints, ties = [], id = joints[0].id, off = 0, start = undefined) {
  const steps = findTouch(meshes, { joints, ties }, id, off, start);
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

test('touch_names_the_end_it_was_going_to_and_whether_the_pieces_began_in_each_other', () => {
  const block = box('block', [0, 0, 0], [10, 10, 10]);
  const walls = [box('right', [40, 0, 0], [45, 10, 10]), box('left', [-25, 0, 0], [-20, 10, 10])];
  const told = (...args) => (({ end, sunk }) => ({ end, sunk }))(find(...args));
  assert.deepEqual(told([block, ...walls], [slide('block', { min: -100 })]), { end: -100, sunk: false });
  assert.deepEqual(told([block, walls[0]], [slide('block', { min: -100 })]), { end: 100, sunk: false });
  assert.deepEqual(told([block, box('', [9, 0, 0], [30, 10, 10])], [slide('block')]), { end: 100, sunk: true });
});

test('touch_a_piece_that_is_moved_along_by_a_tie', () => {
  const pieces = [box('knob', [0, 90, 0], [10, 95, 10]), box('rack', [0, 0, 0], [10, 10, 10]), box('', [40, 0, 0], [45, 10, 10])];
  const joints = [hinge('knob', { at: [5, 92, 5], max: 360 }), slide('rack')];
  near(find(pieces, joints, [{ id: 'mesh', joints: ['knob_turn', 'rack_slide'], ratio: 0.2 }]), 150, 1, ['', 'rack']);
});

// The same for a joint of a part whose pieces move in an order.
const findIn = (moves, meshes, joints, id, ties = []) => find(meshes, joints, ties, id, 0, poseBefore({ joints, ties }, orderOf({ moves }), id));

// The front of the closed lid hangs down before the tray.
const flap = join('lid', box('', [0, -20, 10], [60, 20, 13]), box('', [60, -20, 0], [63, 20, 13]));
const tray = box('tray', [0, -18, 0], [50, 18, 8]);
const lidAndTray = [hinge('lid', { at: [0, 0, 13], max: 110 }), slide('tray', { max: 40 })];
const [openLid, pullTray] = [{ joint: 'lid_turn', to: 110 }, { joint: 'tray_slide', to: 40 }];

test('touch_tray_that_slides_out_once_the_lid_is_open_is_not_reported', () => {
  const look = (moves) => findIn(moves, [flap, tray], lidAndTray, 'tray_slide');
  assert.equal(look([openLid, pullTray]), null);
  for (const moves of [undefined, [pullTray, openLid], [{ together: [openLid, pullTray] }]]) near(look(moves), 10, 0.2, ['lid', 'tray']);
});

test('touch_arm_that_hits_a_post_only_after_an_earlier_move_is_reported', () => {
  const pieces = [box('arm', [0, -5, 0], [50, 5, 10]), box('post', [70, -5, 20], [75, 5, 60])];
  const joints = [slide('arm'), slide('post', { dir: [0, 0, -1], max: 20 })];
  const [arm, post] = [{ joint: 'arm_slide', to: 100 }, { joint: 'post_slide', to: 20 }];
  assert.equal(findIn(undefined, pieces, joints, 'arm_slide'), null);
  assert.equal(findIn([arm, post], pieces, joints, 'arm_slide'), null);
  near(findIn([post, arm], pieces, joints, 'arm_slide'), 20, 0.2, ['arm', 'post']);
});

test('touch_piece_that_a_tie_took_along_in_an_earlier_move_is_met_where_it_is_then', () => {
  const pieces = [box('arm', [0, -5, 0], [50, 5, 10]), box('knob', [0, 90, 0], [10, 95, 10]), box('post', [70, -5, 20], [75, 5, 60])];
  const joints = [slide('arm'), hinge('knob', { at: [5, 92, 5] }), slide('post', { dir: [0, 0, -1] })];
  const moves = [{ joint: 'knob_turn', to: 100 }, { joint: 'arm_slide', to: 100 }];
  near(findIn(moves, pieces, joints, 'arm_slide', [{ id: 'mesh', joints: ['knob_turn', 'post_slide'], ratio: 0.2 }]), 20, 0.2, ['arm', 'post']);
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
  // Of three joints the last one is tied to both others, which are not tied to each other.
  const three = [...joints, hinge('third', { at: [90, 0, 0], min: -360, max: 360 })];
  const sum = (...names) => [{ id: 'both', joints: names.map((name) => `${name}_turn`), ratios: [-0.5, 0.5] }];
  assert.equal(find(wheels, three, sum('small', 'third', 'large')), null);
  assert.ok(find(wheels, three, sum('small', 'large', 'third')));
});

// A drawer 20 above the floor that slides onto rails which are `over` too high.
const drawer = box('drawer', [0, -20, 0], [50, 20, 20]);
const rails = (over) => [box('', [60, -20, -5], [200, -15, over]), box('', [60, 15, -5], [200, 20, over])];

test('touch_drawer_that_slides_onto_tight_rails_is_not_reported', () => {
  assert.equal(find([drawer, join('', ...rails(0.4))], [slide('drawer')]), null);
  near(find([drawer, join('', ...rails(2))], [slide('drawer')]), 10, 0.2, ['', 'drawer']);
});

test('touch_wall_at_the_end_of_tight_rails_is_found_at_the_wall', () => {
  for (const thick of [30, 5]) {
    near(find([drawer, join('', ...rails(0.4), box('', [120, -25, -5], [120 + thick, 25, 30]))], [slide('drawer')]), 70, 1, ['', 'drawer']);
  }
});

test('touch_sheet_too_thin_to_go_deep_into_is_still_found', () => {
  near(find([drawer, box('', [80, -30, -30], [81, 30, 30])], [slide('drawer')]), 30, 0.2, ['', 'drawer']);
});

test('touch_sheet_that_runs_into_a_pin_is_found_at_the_pin', () => {
  // [length, width, thickness] of the sheet and the width of the pin, which goes right through it.
  for (const [long, wide, thick, pin] of [[80, 20, 1, 1], [150, 30, 1, 1.5], [200, 40, 2, 2], [300, 100, 3, 3], [600, 400, 5, 8]]) {
    const sheet = box('sheet', [0, -wide / 2, 0], [long, wide / 2, thick]);
    const plate = box('', [-50, -wide, -35], [long + 150, wide, -30]);
    const x = long + 20;
    const pins = [box('', [x, -pin / 2, -30], [x + pin, pin / 2, 30]), upright(lathe('', [[0.01, -30], [pin / 2, -30], [pin / 2, 30], [0.01, 30]], 24), x + pin / 2)];
    for (const post of pins) {
      // `off` as the app gives it, for the whole model: it is no reason to miss what is flat.
      for (const off of [0, Math.hypot(long + 200, 2 * wide, 65) / 1500]) near(find([sheet, join('', post, plate)], [slide('sheet')], [], undefined, off), 20, 0.25, ['', 'sheet']);
    }
  }
});

test('touch_sheet_with_a_large_round_hole_that_runs_into_a_pin_is_found', () => {
  const [r, round] = [100, 24];
  const disc = upright(lathe('sheet', [[r, 0], [r + 50, 0], [r + 50, 1], [r, 1]], round), 0);
  near(find([disc, box('', [170, -1, -30], [172, 1, 30])], [slide('sheet')]), 20, 0.5, ['', 'sheet']);
});

test('touch_block_that_runs_into_a_low_step_is_found_at_the_step', () => {
  for (const k of [1, 5]) {
    const block = box('block', [0, -50 * k, 0], [200 * k, 50 * k, 50 * k]);
    const step = box('', [200 * k + 20, -60 * k, -20], [400 * k, 60 * k, 1]);
    near(find([block, step], [slide('block')]), 20, 0.25, ['', 'block']);
  }
});

test('touch_wall_just_before_the_end_of_the_way_is_found', () => {
  near(find([drawer, box('', [80, -30, -30], [90, 30, 30])], [slide('drawer', { max: 30.4 })]), 30, 0.2, ['', 'drawer']);
});

test('touch_flat_slope_is_found_where_it_first_goes_in', () => {
  // Rises 1 in 10 from below the drawer, which it meets at 80.
  const ramp = box('', [60, -30, -20], [160, 30, 8]);
  for (const i of [4, 6]) ramp.vertices[i * 3 + 2] = -2;
  const { at } = find([drawer, ramp], [slide('drawer')]);
  assert.ok(at >= 30 && at <= 34, `${at}`);
});

test('touch_large_round_piston_that_enters_its_guide_is_not_reported', () => {
  // The corners of one lie halfway between those of the other, so that the facets go into each other.
  const [r, round] = [200, 32];
  const PIECE = (360 / round) * RAD;
  const turned = (m) => {
    const [c, s] = [Math.cos(PIECE / 2), Math.sin(PIECE / 2)];
    return { ...m, vertices: m.vertices.map((v, i, all) => (i % 3 === 0 ? v : i % 3 === 1 ? v * c - all[i + 1] * s : all[i - 1] * s + v * c)) };
  };
  const wide = lathe('', [[r, 0], [r, 300], [r + 50, 300], [r + 50, 0]].reverse(), round);
  const wheel = turned(lathe('piston', [[0.01, -260], [0.01, -10], [r, -10], [r, -260]].reverse(), round));
  assert.ok(r * (1 - Math.cos(PIECE / 2)) > 0.9);
  assert.equal(find([wide, wheel], [slide('piston', { max: 250 })]), null);
});

function inPose(meshes, joints, values, ties = []) {
  const steps = findInPose(meshes, { joints, ties }, values);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value.map(({ groups }) => [...groups].sort());
  }
}

// An arm on a base that is wide in front. With both joints at 90 the forearm points down in front, 15 deep in the base.
const twoJointArm = [
  join('', box('', [-10, -20, -40], [10, 20, -6]), box('', [10, -20, -40], [120, 20, -25])),
  box('upper_arm', [-5, -5, 0], [5, 5, 60]),
  box('forearm', [-5, 5, 55], [5, 15, 100]),
];
const twoJoints = [
  { id: 'shoulder', group: 'upper_arm', type: 'hinge', dir: [0, 1, 0], at: [0, 0, 0], min: 0, max: 90 },
  { id: 'elbow', group: 'forearm', on: 'upper_arm', type: 'hinge', dir: [0, 1, 0], at: [0, 0, 60], min: 0, max: 90 },
];

test('pose_forearm_that_is_in_the_base_only_with_both_joints_bent_is_found_there', () => {
  const at = (shoulder, elbow) => inPose(twoJointArm, twoJoints, { shoulder, elbow });
  for (const pose of [[0, 0], [90, 0], [0, 90]]) assert.deepEqual(at(...pose), [], `${pose}`);
  assert.deepEqual(at(90, 90), [['', 'forearm']]);
  for (const { id } of twoJoints) assert.equal(find(twoJointArm, twoJoints, [], id), null, `${id} alone`);
});

test('pose_pin_in_its_hole_is_not_found', () => {
  for (const angle of [0, 3.75, 90]) {
    for (const over of [0, 0.4]) { // as modelled, the pin may be a little too wide
      const pin = lathe('pin', [[0.01, 5], [0.01, 45], [10 + over, 45], [10 + over, 5]].reverse(), 48);
      assert.deepEqual(inPose([guide, pin], [hinge('pin', { dir: [1, 0, 0] })], { pin_turn: angle }), [], `${angle} ${over}`);
    }
  }
  assert.deepEqual(inPose([drawer, join('', ...rails(0.4))], [slide('drawer')], { drawer_slide: 60 }), []);
});

test('pose_leaves_out_tied_pieces_and_what_was_modelled_that_deep', () => {
  const wheels = [box('small', [-5, 0, -5], [5, 4, 5]), box('large', [6, 0, -10], [26, 4, 10])];
  const joints = [hinge('small', { max: 360 }), hinge('large', { at: [16, 0, 0], min: -360, max: 360 })];
  const values = { small_turn: 45, large_turn: 0 };
  assert.deepEqual(inPose(wheels, joints, values), [['large', 'small']]);
  assert.deepEqual(inPose(wheels, joints, values, [{ id: 'teeth', joints: ['small_turn', 'large_turn'], ratio: -0.5 }]), []);
  const sunk = [box('block', [0, 0, 0], [10, 10, 10]), box('', [-50, -50, -30], [50, 50, 2])];
  assert.deepEqual(inPose(sunk, [slide('block')], { block_slide: 20 }), []);
});

test('touch_can_be_stopped_after_any_step', () => {
  const steps = findTouch([shell, lid], { joints: [hinge('lid')], ties: [] }, 'lid_turn');
  for (let i = 0; i < 3; i++) assert.equal(steps.next().done, false);
  assert.equal(steps.return().done, true);
});

test('touch_two_pieces_of_5000_triangles_take_less_than_a_second', (t) => {
  const ring = (r, x0, x1, n) => Array.from({ length: n }, (_, i) => [r, x0 + ((x1 - x0) * i) / (n - 1)]);
  const rod = (name, n, at) => lathe(name, [...ring(0.01, 5, 45, n), ...ring(10, 45, 5, n)].reverse(), n * 2, at);
  const pieces = (n, name, at) => [lathe('', [...ring(10, 0, 60, n), ...ring(16, 60, 0, n)].reverse(), n * 2), rod(name, n, at)];
  const time = (meshes, joint) => {
    const start = process.cpuUsage();
    find(meshes, [joint]);
    const { user, system } = process.cpuUsage(start);
    return (user + system) / 1000;
  };
  for (const [name, at, joint] of [['slide', [0, 0], slide('piston', { min: -40, max: 60 })], ['swing', [0, 30], hinge('arm', { max: 360 })]]) {
    const [large, small] = [25, 13].map((n) => pieces(n, joint.group, at));
    assert.ok(large.every((m) => m.triangles.length === 15000));
    // The computers of GitHub are several times slower on one day than on another, so there a quarter of the triangles is the measure.
    const limit = () => (process.env.GITHUB_ACTIONS ? 8 * Math.min(...Array.from({ length: 3 }, () => time(small, joint))) : 1000);
    let [best, most] = [Infinity, 0]; // of three, as other work on the computer slows this down too
    for (let i = 0; i < 3 && best >= most; i++) {
      most = limit();
      best = Math.min(best, time(large, joint));
    }
    t.diagnostic(`${name}: ${Math.round(best)} ms, at most ${Math.round(most)}`);
    assert.ok(best < most, `${name} took ${best} ms`);
  }
});
