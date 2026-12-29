// Pieces that move each other, against what geometry says they must do.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLine, clone, emptyPart, movedByTie, scaleWhole, withoutChange } from '../src/model.js';
import { applySent, carrierProblems, closeSent, drive, jointsByHand, jointsOf, linkageProblems, mechanismOf, moveInTurn, moveTied, pointAt, poseOf, settleSent, wayBetween } from '../src/linkage.js';

const hinge = (group, at, more) => ({ id: group, group, type: 'hinge', dir: [0, -1, 0], at, min: -720, max: 720, ...more });
const slide = (group, dir, more) => ({ id: group, group, type: 'slide', dir, min: -500, max: 500, ...more });
const pin = (a, b, at, more) => ({ id: `${a}_${b}`, groups: [a, b], at, ...more });
const still = ({ joints }) => Object.fromEntries(joints.map((j) => [j.id, 0]));
const near = (a, b, off = 0.01) => assert.ok(Math.abs(a - b) < off, `${a} is not ${b}`);
const apart = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]));

const engine = {
  joints: [hinge('crank', [0, 0, 0], { min: 0, max: 360 }), hinge('rod', [20, 0, 0], { on: 'crank' }), slide('piston', [1, 0, 0])],
  ties: [pin('rod', 'piston', [90, 0, 0])],
};
// Ground 0 to 100, crank 30 up, coupler, rocker down to x = 100.
const bars = (crank, top = 80) => ({
  joints: [hinge('crank', [0, 0, 0]), hinge('coupler', [0, 0, crank], { on: 'crank' }), hinge('rocker', [100, 0, 0])],
  ties: [pin('coupler', 'rocker', [100, 0, top])],
});

test('drive_crank_and_piston_follow_the_formula', () => {
  let values = still(engine);
  for (let deg = 5; deg <= 360; deg += 5) {
    const moved = drive(engine, values, 'crank', deg);
    values = moved.values;
    const a = (deg * Math.PI) / 180;
    assert.equal(moved.stuck, null);
    near(values.piston, 20 * Math.cos(a) + Math.sqrt(70 ** 2 - (20 * Math.sin(a)) ** 2) - 90);
  }
});

test('drive_piston_turns_the_crank', () => {
  const start = drive(engine, still(engine), 'crank', 40).values;
  const pushed = drive(engine, start, 'piston', -25).values;
  const a = (pushed.crank * Math.PI) / 180;
  near(20 * Math.cos(a) + Math.sqrt(70 ** 2 - (20 * Math.sin(a)) ** 2) - 90, -25);
  assert.ok(pushed.crank > 40);
});

test('drive_four_bars_keep_their_lengths_all_the_way_round', () => {
  const four = bars(30);
  let values = still(four);
  for (let deg = 10; deg <= 360; deg += 10) {
    const moved = drive(four, values, 'crank', deg);
    values = moved.values;
    assert.equal(moved.stuck, null);
    const [a, b] = ['coupler', 'rocker'].map((g) => pointAt(four.joints, values, g, [100, 0, 80]));
    near(apart(a, b), 0);
  }
  near(values.rocker, 0); // back where it began, not flipped over to the other side
});

test('drive_bars_that_lock_stop_stretched_out_or_folded', () => {
  // The coupler is 104.4 long and the rocker 40, so the crank pin stays 64.4 to 144.4 from the far pivot.
  const four = bars(70, 40);
  const coupler = Math.hypot(100, 30);
  for (const [to, reach] of [[180, coupler + 40], [-180, coupler - 40]]) {
    const { values, stuck } = drive(four, still(four), 'crank', to);
    assert.equal(stuck, 'crank');
    near(apart(pointAt(four.joints, values, 'crank', [0, 0, 70]), [100, 0, 0]), reach, 0.1);
  }
});

test('drive_stops_when_a_tied_piece_reaches_its_end', () => {
  const short = { ...engine, joints: engine.joints.map((j) => (j.id === 'piston' ? { ...j, min: -10 } : j)) };
  const { values, stuck } = drive(short, still(short), 'crank', 180);
  assert.equal(stuck, 'piston');
  near(values.piston, -10, 0.1);
});

test('drive_gears_turn_the_other_way_by_their_ratio', () => {
  const gears = { joints: [hinge('small', [0, 0, 0]), hinge('large', [30, 0, 0])], ties: [{ id: 'mesh', joints: ['small', 'large'], ratio: -0.5 }] };
  near(drive(gears, still(gears), 'small', 360).values.large, -180);
  near(drive(gears, still(gears), 'large', 90).values.small, -180);
});

test('drive_rack_moves_by_the_way_round_the_gear', () => {
  const rack = { joints: [hinge('gear', [0, 0, 0]), slide('rack', [1, 0, 0])], ties: [{ id: 'mesh', joints: ['gear', 'rack'], ratio: (10 * Math.PI) / 180 }] };
  near(drive(rack, still(rack), 'gear', 90).values.rack, 5 * Math.PI);
});

const LIFT = [[0, 0], [90, 12], [180, 12], [360, 0]];
const cam = (follows = LIFT) => ({
  joints: [hinge('cam', [0, 0, 0]), slide('follower', [0, 0, 1])],
  ties: [{ id: 'lift', joints: ['cam', 'follower'], follows }],
});
const lifted = (model, to) => drive(model, still(model), 'cam', to).values.follower;

test('drive_cam_lifts_its_follower_by_the_table_without_overshoot', () => {
  for (const [at, height] of [...LIFT, [450, 12], [-270, 12], [-90, lifted(cam(), 270)]]) near(lifted(cam(), at), height, 1e-4);
  for (const at of [90, 100, 135, 179, 180]) near(lifted(cam(), at), 12, 1e-4);
  const uneven = [[0, 0], [10, 1], [80, 1.5], [90, 20], [200, 21], [360, 0]];
  for (const table of [LIFT, uneven]) {
    const heights = Array.from({ length: 361 }, (_, at) => lifted(cam(table), at));
    table.slice(1).forEach(([to, high], i) => {
      const [from, low] = table[i];
      for (let at = from + 1; at <= to; at++) assert.ok((heights[at] - heights[at - 1]) * Math.sign(high - low) >= -1e-4, `turns back at ${at}`);
      near(heights[to], high, 1e-4);
    });
  }
});

test('drive_a_table_of_two_points_is_a_ratio', () => {
  for (const at of [-100, 30, 90, 200]) near(lifted(cam([[0, 0], [90, 9]]), at), at / 10, 1e-4);
});

test('drive_geneva_wheel_turns_once_in_four_turns_and_rests_in_between', () => {
  const geneva = {
    joints: [hinge('driver', [0, 0, 0], { max: 1440 }), hinge('wheel', [40, 0, 0])],
    ties: [{ id: 'step', joints: ['driver', 'wheel'], follows: [[0, 0], [270, 0], [360, 90]] }],
  };
  const wheel = (to) => drive(geneva, still(geneva), 'driver', to).values.wheel;
  [0, 1, 2, 3, 4].forEach((turn) => near(wheel(turn * 360), turn * 90, 1e-3));
  for (const at of [100, 200, 270]) near(wheel(360 + at), 90, 1e-3);
  assert.ok(wheel(675) > 100 && wheel(675) < 170);
});

test('drive_a_pushed_follower_turns_its_cam_only_where_the_table_is_not_flat', () => {
  const model = cam();
  const from = (at) => drive(model, still(model), 'cam', at).values;
  const back = drive(model, from(45), 'follower', 3);
  assert.equal(back.stuck, null);
  assert.ok(back.values.cam > 0 && back.values.cam < 45, `${back.values.cam}`);
  near(lifted(model, back.values.cam), 3);
  const top = drive(model, from(45), 'follower', 20);
  assert.equal(top.stuck, 'follower');
  assert.ok(top.values.follower <= 12.001 && top.values.cam <= 90.001, 'it stays on its side of the cam');
  const resting = from(135);
  assert.deepEqual(drive(model, resting, 'follower', 5), { values: resting, stuck: 'follower' });
});

test('drive_a_gear_takes_a_cam_past_the_places_where_it_rests', () => {
  const model = cam();
  model.joints.push(hinge('motor', [50, 0, 0], { min: -7200, max: 7200 }));
  model.ties.unshift({ id: 'gears', joints: ['motor', 'cam'], ratio: 2 });
  const { values, stuck } = drive(model, still(model), 'motor', 270);
  assert.equal(stuck, null);
  near(values.cam, 540);
  near(values.follower, 12);
});

const sum = (ratios, c = hinge('c', [60, 0, 0])) => ({
  joints: [hinge('a', [0, 0, 0]), hinge('b', [30, 0, 0]), c],
  ties: [{ id: 'both', joints: ['a', 'b', 'c'], ratios }],
});

test('drive_a_joint_that_follows_two_others_moves_by_their_sum', () => {
  const model = sum([0.5, 0.5]);
  const first = drive(model, still(model), 'a', 40).values;
  near(first.c, 20);
  assert.equal(first.b, 0, 'the other one stays');
  const { values, stuck } = drive(model, first, 'b', 20);
  assert.equal(stuck, null);
  assert.equal(values.a, 40);
  near(values.c, 30);
  const pushed = drive(model, values, 'c', 50).values;
  near((pushed.a + pushed.b) / 2, 50);
});

test('drive_two_hinges_move_a_slide_until_it_reaches_its_end', () => {
  const model = sum([0.1, -0.2], slide('c', [1, 0, 0], { max: 6 }));
  const first = drive(model, still(model), 'a', 40).values;
  near(first.c, 4);
  near(drive(model, first, 'b', 10).values.c, 2);
  const { values, stuck } = drive(model, first, 'b', -90);
  assert.equal(stuck, 'c');
  near(values.c, 6, 0.05);
  near(values.b, -10, 0.5);
  assert.equal(values.a, 40);
});

test('drive_a_motor_on_one_side_of_a_sum_leaves_the_other_side', () => {
  const model = sum([0.5, 0.5]);
  model.joints.push(hinge('motor', [90, 0, 0]), hinge('out', [120, 0, 0]));
  model.ties.push({ id: 'in', joints: ['motor', 'a'], ratio: 2 }, { id: 'on', joints: ['c', 'out'], ratio: -1 });
  const { values } = drive(model, still(model), 'motor', 20);
  near(values.a, 40);
  near(values.b, 0);
  near(values.out, -20);
  const { values: back, stuck } = drive(model, values, 'out', -30);
  assert.equal(stuck, null);
  near((back.a + back.b) / 2, 30);
  near(back.motor * 2, back.a);
});

test('drive_a_wrist_with_two_motors_tilts_and_turns', () => {
  const wrist = sum([0.5, 0.5]);
  wrist.joints.push(hinge('d', [60, 0, 0]));
  wrist.ties.push({ id: 'turn', joints: ['a', 'b', 'd'], ratios: [0.5, -0.5] });
  const one = drive(wrist, still(wrist), 'a', 40).values;
  near(one.c, 20);
  near(one.d, 20);
  const both = drive(wrist, one, 'b', 40).values;
  near(both.c, 40);
  near(both.d, 0);
  const tilted = drive(wrist, both, 'c', 10).values;
  near(tilted.a, 10);
  near(tilted.b, 10);
  near(tilted.d, 0);
});

test('drive_when_one_side_also_turns_the_sum_the_other_side_gives_way', () => {
  const model = sum([0.5, 0.5]);
  model.ties.push({ id: 'locked', joints: ['a', 'c'], ratio: 1 });
  const { values, stuck } = drive(model, still(model), 'a', 40);
  assert.equal(stuck, null);
  near(values.b, 40);
});

test('drive_pin_in_a_slot_slides_along_it', () => {
  // A crank pin in the upright slot of a slider, which then moves as a pure cosine.
  const yoke = { joints: [hinge('crank', [0, 0, 0]), slide('slider', [1, 0, 0])], ties: [pin('slider', 'crank', [25, 0, 0], { along: [0, 0, 1] })] };
  near(drive(yoke, still(yoke), 'crank', 130).values.slider, 25 * Math.cos((130 * Math.PI) / 180) - 25);
});

test('drive_pin_in_a_slanted_slot_goes_as_far_as_its_angle_says', () => {
  // A block that slides along X lifts a bolt by a pin in its slot, which rises at 30 degrees: by the way times tan(30).
  const lift = (along) => {
    const part = emptyPart();
    for (const group of ['block', 'bolt']) applyLine(part, { feature: { id: group, type: 'sphere', d: 4, group } });
    applyLine(part, { param: 'slope', value: 30, unit: 'deg', source: 'said' });
    applyLine(part, { joint: { id: 'push', type: 'slide', group: 'block', axis: '+X', min: -50, max: 50 } });
    applyLine(part, { joint: { id: 'rise', type: 'slide', group: 'bolt', axis: '+Z', min: -500, max: 500 } });
    assert.equal(applyLine(part, { tie: { id: 'pin', groups: ['block', 'bolt'], at: [10, 0, 5], along } }).kind, 'tie');
    const mechanism = mechanismOf(part);
    near(Math.hypot(...mechanism.ties[0].along), 1, 1e-9);
    const { values, stuck } = drive(mechanism, { push: 0, rise: 0 }, 'push', -20);
    assert.equal(stuck, null);
    return values.rise;
  };
  near(lift(['cos(slope)', 0, 'sin(slope)']), 20 * Math.tan(Math.PI / 6));
  near(lift([Math.sqrt(3), 0, 1]), 20 * Math.tan(Math.PI / 6));
  near(lift([1, 0, 1]), 20);
  assert.equal(lift([2, 0, 2]), lift([1, 0, 1]));
  near(lift('X'), 0);
});

test('drive_scissor_lift_rises_as_its_foot_slides_in', () => {
  // Two crossed bars of 100, pinned in the middle; one foot is fixed, one slides, one top end slides under the table.
  const [x, z] = [80, 60];
  const lift = {
    joints: [
      hinge('bar', [0, 0, 0]),
      hinge('cross', [x / 2, 0, z / 2], { on: 'bar' }),
      slide('foot', [1, 0, 0]),
      slide('table', [0, 0, 1]),
    ],
    ties: [pin('cross', 'foot', [x, 0, 0]), pin('table', 'bar', [x, 0, z], { along: [1, 0, 0] })],
  };
  const { values, stuck } = drive(lift, still(lift), 'foot', -20);
  assert.equal(stuck, null);
  near(values.table, Math.sqrt(100 ** 2 - 60 ** 2) - z);
});

// The next ones are built as src/mechanisms.js tells Claude to, by the sizes it gives.
test('drive_crank_and_piston_built_as_told_goes_round', () => {
  for (const radius of [4, 25]) {
    const rod = 3 * radius;
    const model = {
      joints: [hinge('crank', [0, 0, 0], { min: 0, max: 360 }), hinge('rod', [0, 0, radius], { on: 'crank' }), slide('piston', [0, 0, 1])],
      ties: [pin('rod', 'piston', [0, 0, radius + rod])],
    };
    const half = drive(model, still(model), 'crank', 180);
    assert.equal(half.stuck, null);
    near(half.values.piston, -2 * radius);
    const { values, stuck } = drive(model, half.values, 'crank', 360);
    assert.equal(stuck, null);
    near(values.crank, 360);
    near(values.piston, 0);
  }
});

test('drive_four_bars_of_the_told_lengths_go_round', () => {
  const [crank, base, coupler, rocker] = [30, 100, 90, 70];
  // The crank points straight up; the coupler's far pin is where the circles about both its neighbours meet.
  const span = Math.hypot(base, crank);
  const along = (coupler ** 2 - rocker ** 2 + span ** 2) / (2 * span);
  const off = Math.sqrt(coupler ** 2 - along ** 2);
  const far = [(along * base + off * crank) / span, 0, crank + (off * base - along * crank) / span];
  const model = {
    joints: [hinge('crank', [0, 0, 0]), hinge('coupler', [0, 0, crank], { on: 'crank' }), hinge('rocker', [base, 0, 0])],
    ties: [pin('coupler', 'rocker', far)],
  };
  near(apart(far, [base, 0, 0]), rocker);
  const { values, stuck } = drive(model, still(model), 'crank', 360);
  assert.equal(stuck, null);
  near(values.rocker, 0);
});

test('drive_scissor_lift_built_as_told_rises_with_one_pair_or_two', () => {
  const [long, wide] = [15, 60].map((deg) => 100 * Math.cos((deg * Math.PI) / 180));
  const [low, high] = [15, 60].map((deg) => 100 * Math.sin((deg * Math.PI) / 180));
  const joints = [
    slide('foot', [-1, 0, 0], { min: 0, max: long - wide }),
    hinge('first', [0, 0, 0]),
    hinge('second', [long, 0, 0], { on: 'foot' }),
    slide('table', [0, 0, 1]),
  ];
  const middle = pin('first', 'second', [long / 2, 0, low / 2]);
  const one = { joints, ties: [middle, pin('table', 'second', [0, 0, low]), pin('table', 'first', [long, 0, low], { along: [1, 0, 0] })] };
  const two = {
    joints: [...joints, hinge('third', [0, 0, low], { on: 'second' }), hinge('fourth', [long, 0, low], { on: 'first' })],
    ties: [middle, pin('third', 'fourth', [long / 2, 0, low * 1.5]), pin('table', 'fourth', [0, 0, 2 * low]), pin('table', 'third', [long, 0, 2 * low], { along: [1, 0, 0] })],
  };
  [one, two].forEach((lift, i) => {
    const { values, stuck } = drive(lift, still(lift), 'foot', long - wide);
    assert.equal(stuck, null);
    near(values.table, (i + 1) * (high - low));
  });
});

test('drive_joints_that_are_not_tied_stay_where_they_are', () => {
  const two = { joints: [...engine.joints, hinge('lid', [0, 50, 0])], ties: engine.ties };
  assert.equal(drive(two, { ...still(two), lid: 35 }, 'crank', 90).values.lid, 35);
});

test('drive_pinned_pair_leaves_the_door_that_carries_it_alone', () => {
  const lock = {
    joints: [hinge('door', [0, 0, 0], { min: 0, max: 90 }), slide('bolt', [1, 0, 0], { on: 'door' }), hinge('knob', [0, 0, 0], { on: 'door' })],
    ties: [pin('bolt', 'knob', [0, 0, 20], { along: [0, 0, 1] })],
  };
  const { values, stuck } = drive(lock, still(lock), 'knob', -40);
  assert.equal(stuck, null);
  assert.equal(values.door, 0);
  near(values.bolt, 20 * Math.sin((40 * Math.PI) / 180));
});

test('drive_a_whole_turn_is_quick_enough_for_every_frame', () => {
  const start = performance.now();
  drive(engine, still(engine), 'crank', 360);
  assert.ok(performance.now() - start < 500);
});

// Answers of Claude to one sentence each, as they came.
const partSaid = (name) => JSON.parse(readFileSync(new URL(`./linkages/${name}.json`, import.meta.url), 'utf8'));
const said = (name) => mechanismOf(partSaid(name));

test('drive_said_engine_goes_round', () => {
  const model = said('engine');
  const { values, stuck } = drive(model, still(model), 'crank_turn', 360);
  assert.equal(stuck, null);
  near(values.piston_slide, 0);
});

test('drive_said_lamp_keeps_its_head_level', () => {
  const lamp = said('lamp');
  const { values, stuck } = drive(lamp, still(lamp), 'lower_hinge', 55);
  assert.equal(stuck, null);
  near(values.lower_hinge + values.head_hinge, 0);
});

test('drive_said_gears_turn_against_each_other', () => {
  const gears = said('gears');
  near(drive(gears, still(gears), 'small_turn', 360).values.big_turn, -180);
});

test('drive_said_scissor_lift_rises_as_its_foot_slides_in', () => {
  const lift = said('scissor-lift');
  const { values, stuck } = drive(lift, still(lift), 'foot_slide', 32);
  assert.equal(stuck, null);
  // Arms of 100, modelled at 15 degrees.
  const [across, up] = [Math.cos, Math.sin].map((f) => 100 * f((15 * Math.PI) / 180));
  near(values.table_rise, Math.sqrt(100 ** 2 - (across - 32) ** 2) - up);
});

test('drive_said_rack_goes_from_end_to_end_with_its_gear', () => {
  const rack = said('rack-gear');
  const start = drive(rack, still(rack), 'gear_turn', -85);
  const end = drive(rack, start.values, 'gear_turn', 85);
  assert.deepEqual([start.stuck, end.stuck], [null, null]);
  near(end.values.rack_slide - start.values.rack_slide, (-170 * Math.PI) / 180 * 20); // a gear of 40 across
});

test('drive_said_folding_leg_swings_all_the_way_with_its_brace', () => {
  const leg = said('folding-leg');
  const { values, stuck } = drive(leg, still(leg), 'leg_hinge', 90);
  assert.equal(stuck, null);
  assert.equal(values.leg_hinge, 90);
  const [a, b] = ['upper', 'lower'].map((g) => pointAt(leg.joints, values, g, leg.ties[0].at));
  near(apart(a, b), 0);
});

test('drive_said_screw_press_goes_down_by_its_pitch', () => {
  const press = said('screw-press');
  near(drive(press, still(press), 'screw_turn', 360).values.plate_slide, 4);
  assert.equal(drive(press, still(press), 'screw_turn', 4950).stuck, null);
});

test('move_tied_turns_the_crank_and_the_rest_follows', () => {
  const part = partSaid('engine');
  const { values, stuck } = moveTied(part, 'crank_turn', 90);
  assert.equal(stuck, null);
  assert.equal(values.crank_turn, 90);
  near(values.piston_slide, -12.34);
  near(values.rod_swing, -76.5, 0.05);
  assert.ok(part.joints.every((j) => j.now === 0), 'the part itself is left alone');
});

test('move_tied_pushes_the_piston_and_the_crank_turns', () => {
  const { values, stuck } = moveTied(partSaid('engine'), 'piston_slide', -8);
  assert.equal(stuck, null);
  assert.equal(values.piston_slide, -8);
  near(moveTied(partSaid('engine'), 'crank_turn', values.crank_turn).values.piston_slide, -8);
  assert.ok(Math.abs(values.crank_turn) > 10);
});

test('move_tied_tells_a_piece_at_its_end_from_pieces_that_lock', () => {
  const short = partSaid('engine');
  short.joints.find((j) => j.id === 'piston_slide').min = -5;
  const end = moveTied(short, 'crank_turn', 90);
  assert.deepEqual([end.stuck, end.locked], ['piston_slide', false]);
  near(end.values.piston_slide, -5, 0.1);
  const lock = moveTied(partSaid('engine'), 'piston_slide', 20);
  assert.deepEqual([lock.stuck, lock.locked], ['piston_slide', true]);
});

test('move_tied_moves_only_the_one_joint_when_there_are_no_ties_or_they_cannot_be_worked_out', () => {
  const alone = { values: { crank_turn: 360, rod_swing: 0, piston_slide: 0 }, stuck: null, locked: false };
  const [untied, sizeless, jointless] = [partSaid('engine'), partSaid('engine'), partSaid('engine')];
  delete untied.ties;
  delete sizeless.params.rod_len;
  jointless.ties.push({ id: 'gone', joints: ['cam_turn', 'crank_turn'], ratio: 1 });
  for (const part of [untied, sizeless, jointless]) assert.deepEqual(moveTied(part, 'crank_turn', 500), alone);
});

test('move_tied_reports_a_follower_that_rests_on_its_cam_as_locked', () => {
  const part = { ...emptyPart(), params: { lift: { label: 'Lift', value: 12, unit: 'mm', source: 'said' } } };
  for (const line of [
    { joint: { id: 'cam_turn', group: 'cam', axis: 'Z', at: [0, 0, 0], min: 0, max: 360 } },
    { joint: { id: 'follower_slide', type: 'slide', group: 'follower', axis: 'X', min: -50, max: 50 } },
    { tie: { id: 'lift_by', joints: ['cam_turn', 'follower_slide'], follows: [[0, 0], [90, 'lift'], [180, 'lift'], [360, 0]] } },
  ]) assert.equal(applyLine(part, line).changed, true);
  const { values } = moveTied(part, 'cam_turn', 120);
  near(values.follower_slide, 12);
  assert.deepEqual(moveTied(part, 'follower_slide', 4, values), { values, stuck: 'follower_slide', locked: true });
  assert.deepEqual(linkageProblems(part), []);
  part.joints.forEach((j) => (j.now = values[j.id]));
  part.params.lift.value = 20;
  near(poseOf(part).follower_slide, 20);
});

test('move_in_turn_leaves_a_joint_that_an_earlier_one_brought_to_its_place', () => {
  const gears = partSaid('gears');
  const { values, stuck } = moveInTurn(gears, [['small_turn', 90], ['big_turn', -45]]);
  assert.equal(stuck, null);
  assert.equal(values.small_turn, 90);
  near(values.big_turn, -45);
});

test('move_in_turn_forgets_a_stop_that_a_later_joint_moved_away_from', () => {
  const short = partSaid('engine');
  short.joints.find((j) => j.id === 'piston_slide').min = -5;
  assert.equal(moveInTurn(short, [['crank_turn', 90]]).stuck, 'piston_slide');
  assert.equal(moveInTurn(short, [['crank_turn', 90], ['piston_slide', -2]]).stuck, null);
});

// What an answer with these places for the joints makes of the part.
function answered(part, places, kept) {
  const sent = new Map();
  for (const [id, now] of Object.entries(places)) applySent(part, { joint: { ...part.joints.find((j) => j.id === id), now } }, sent);
  const moved = settleSent(part, sent, kept);
  return { moved, values: Object.fromEntries(part.joints.map((j) => [j.id, j.now])) };
}
function wristGap(part) {
  const { joints, ties: [pin] } = mechanismOf(part);
  const values = Object.fromEntries(joints.map((j) => [j.id, j.now]));
  const [a, b] = pin.groups.map((g) => pointAt(joints, values, g, pin.at));
  return Math.hypot(...a.map((v, k) => v - b[k]));
}

test('an_answer_that_turns_the_crank_takes_the_rest_along_whatever_it_sent_for_them', () => {
  const want = moveTied(partSaid('engine'), 'crank_turn', 60).values;
  for (const places of [{ crank_turn: 60, piston_slide: 9 }, { piston_slide: 9, rod_swing: 80, crank_turn: 60 }]) {
    const part = partSaid('engine');
    const { values } = answered(part, places);
    assert.equal(values.crank_turn, 60);
    near(values.piston_slide, want.piston_slide);
    assert.ok(wristGap(part) < 0.01);
  }
});

test('an_answer_without_the_crank_drives_the_first_joint_it_sent', () => {
  const part = partSaid('engine');
  const { values } = answered(part, { piston_slide: -8, rod_swing: 5 });
  assert.equal(values.piston_slide, -8);
  assert.ok(wristGap(part) < 0.01);
});

test('an_answer_goes_on_from_where_the_joints_stand', () => {
  const part = partSaid('engine');
  answered(part, { crank_turn: 200 });
  const { values } = answered(part, { crank_turn: 220 });
  const { rod_swing: rod } = moveTied(partSaid('engine'), 'crank_turn', 220).values;
  near(values.rod_swing, rod);
});

test('a_joint_moved_by_hand_wins_over_the_answer', () => {
  const part = partSaid('engine');
  answered(part, { crank_turn: 30 });
  const { moved, values } = answered(part, { crank_turn: 60, piston_slide: 3 }, new Set(['crank_turn', 'rod_swing', 'piston_slide']));
  assert.equal(moved, false);
  assert.equal(values.crank_turn, 30);
});

test('a_new_tie_brings_the_pieces_together_with_the_crank_where_it_stands', () => {
  const part = partSaid('engine');
  const { ties } = part;
  delete part.ties;
  const sent = new Map();
  for (const [id, now] of [['piston_slide', 9], ['crank_turn', 60]]) applySent(part, { joint: { ...part.joints.find((j) => j.id === id), now } }, sent);
  assert.equal(part.joints.find((j) => j.id === 'piston_slide').now, 9, 'nothing is tied yet');
  part.ties = ties;
  for (const order of [sent, new Map()]) {
    const one = structuredClone(part);
    assert.equal(settleSent(one, order), true);
    assert.equal(one.joints[0].now, 60);
    assert.ok(wristGap(one) < 0.01);
  }
});

// As answered(), for a design that nobody asked to see open.
function answeredClosed(part, places, { before, kept } = {}) {
  const sent = new Map();
  for (const [id, now] of Object.entries(places)) applySent(part, { joint: { ...part.joints.find((j) => j.id === id), now } }, sent);
  closeSent(part, sent, before);
  settleSent(part, sent, kept);
  return Object.fromEntries(part.joints.map((j) => [j.id, j.now]));
}
const hinged = (more) => ({ ...emptyPart(), joints: [{ id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 0, ...more }] });

test('a_design_that_nobody_asked_to_see_open_ends_closed', () => {
  assert.equal(answeredClosed(hinged(), { lid_hinge: 45 }).lid_hinge, 0);
  assert.equal(answeredClosed(hinged({ min: 10 }), { lid_hinge: 45 }).lid_hinge, 10, 'the end nearest to 0');
  assert.equal(answeredClosed(hinged({ min: -90, max: -5 }), { lid_hinge: -45 }).lid_hinge, -5);
});

test('closing_a_design_leaves_what_stood_there_before_or_was_moved_by_hand', () => {
  assert.equal(answeredClosed(hinged({ now: 45 }), { lid_hinge: 45 }, { before: hinged({ now: 45 }).joints }).lid_hinge, 45);
  assert.equal(answeredClosed(hinged(), { lid_hinge: 45 }, { kept: new Set(['lid_hinge']) }).lid_hinge, 45);
});

test('tied_pieces_of_a_design_still_meet_once_it_is_closed', () => {
  const part = partSaid('engine');
  const values = answeredClosed(part, { crank_turn: 60, piston_slide: 9, rod_swing: 80 });
  for (const id of ['crank_turn', 'piston_slide', 'rod_swing']) near(values[id], 0);
  assert.ok(wristGap(part) < 0.01);
  const held = partSaid('engine');
  held.joints.find((j) => j.id === 'crank_turn').min = 20;
  near(answeredClosed(held, { crank_turn: 60 }).crank_turn, 20);
  assert.ok(wristGap(held) < 0.01);
});

test('an_answer_that_asks_too_much_stops_at_the_last_place_within_reach', () => {
  const part = partSaid('engine');
  part.joints.find((j) => j.id === 'piston_slide').min = -5;
  const { values } = answered(part, { crank_turn: 90 });
  near(values.piston_slide, -5, 0.1);
  assert.ok(values.crank_turn > 10 && values.crank_turn < 90);
  assert.ok(wristGap(part) < 0.01);
});

test('an_answer_turns_joints_as_sent_when_ties_are_missing_or_cannot_be_worked_out', () => {
  const [untied, sizeless] = [partSaid('engine'), partSaid('engine')];
  delete untied.ties;
  delete sizeless.params.rod_len;
  for (const part of [untied, sizeless]) assert.deepEqual(answered(part, { crank_turn: 60, piston_slide: 9 }).values, { crank_turn: 60, rod_swing: 0, piston_slide: 9 });
});

// The part with a joint moved, with all that is tied to it, and then with other sizes.
const resized = (part, [id, to], sizes) => {
  const { values } = moveTied(part, id, to);
  for (const j of part.joints) j.now = values[j.id];
  for (const [name, value] of Object.entries(sizes)) part.params[name].value = value;
  return part;
};
const nows = (part) => Object.fromEntries(part.joints.map((j) => [j.id, j.now]));
const pinGap = (part, values) => {
  const { joints, ties: [tie] } = mechanismOf(part);
  return apart(...tie.groups.map((g) => pointAt(joints, values, g, tie.at)));
};

test('pose_brings_the_pin_together_after_a_size_changed', () => {
  const part = resized(partSaid('engine'), ['crank_turn', 90], { rod_len: 80 });
  assert.ok(pinGap(part, nows(part)) > 0.1, 'the old pose is apart');
  const pose = poseOf(part);
  near(pinGap(part, pose), 0);
  assert.equal(pose.crank_turn, 90);
  near(pose.piston_slide, 80 - 14 - Math.sqrt(80 ** 2 - 14 ** 2));
});

test('pose_stays_when_a_tie_cannot_be_worked_out_and_the_report_names_it', () => {
  const part = resized(partSaid('engine'), ['crank_turn', 90], { rod_len: 10 });
  assert.deepEqual(poseOf(part), nows(part));
  assert.match(linkageProblems(part)[0].text, /"wrist_pin".*rod_len = 10 mm, throw = 14 mm/);
});

test('pose_stays_exactly_where_the_pieces_still_meet_or_nothing_is_tied', () => {
  const met = resized(partSaid('engine'), ['piston_slide', -8], { base_w: 90 });
  assert.deepEqual(poseOf(met), nows(met));
  const untied = resized(partSaid('engine'), ['crank_turn', 90], { rod_len: 80 });
  delete untied.ties;
  assert.deepEqual(poseOf(untied), nows(untied));
  assert.deepEqual(poseOf({ params: {}, features: [] }), {});
});

test('pose_follows_the_first_gear_when_the_ratio_changed', () => {
  const gears = resized(partSaid('gears'), ['small_turn', 90], {});
  gears.ties[0].ratio = -0.25;
  const pose = poseOf(gears);
  assert.equal(pose.small_turn, 90);
  near(pose.big_turn, -22.5);
});

test('pose_stops_at_the_last_place_the_pieces_can_reach', () => {
  const part = resized(limited(partSaid('engine'), 'piston_slide', -14, 14), ['crank_turn', 90], { throw: 20 });
  const pose = poseOf(part);
  near(pinGap(part, pose), 0);
  near(pose.piston_slide, -14, 0.1);
  assert.ok(pose.crank_turn > 45 && pose.crank_turn < 90, `${pose.crank_turn}`);
});

test('pose_puts_each_linkage_right_and_leaves_the_other_joints', () => {
  const [part, gears] = [resized(partSaid('engine'), ['crank_turn', 90], { rod_len: 10 }), partSaid('gears')];
  gears.joints[0].now = 40;
  const lid = { id: 'lid', group: 'lid', axis: '+X', at: [0, 0, 0], min: 0, max: 90, now: 35 };
  const both = { params: { ...gears.params, ...part.params }, joints: [...part.joints, ...gears.joints, lid], ties: [...part.ties, ...gears.ties] };
  const pose = poseOf(both);
  near(pose.big_turn, -20);
  assert.deepEqual({ ...pose, big_turn: 0 }, nows(both));
});

test('pose_brings_two_leading_joints_back_to_where_they_stood', () => {
  // Five bars: a crank at either end, each with a rod, and the rods pinned together.
  const turn = (group, at, now, on) => ({ id: group, group, ...(on && { on }), axis: '-Y', at, min: -360, max: 360, now });
  const five = {
    params: {},
    joints: [turn('left', [0, 0, 0], 20), turn('right', [100, 0, 0], -15), turn('left_rod', [0, 0, 40], 0, 'left'), turn('right_rod', [100, 0, 40], 0, 'right')],
    ties: [{ id: 'top_pin', groups: ['left_rod', 'right_rod'], at: [50, 0, 90] }],
  };
  const pose = poseOf(five);
  near(pinGap(five, pose), 0);
  near(pose.left, 20);
  near(pose.right, -15);
});

// The same part with other limits for one joint.
const limited = (part, id, min, max) => ({ ...part, joints: part.joints.map((j) => (j.id === id ? { ...j, min, max } : j)) });
// Four bars as a part: the crank pin 70 up and the rocker 40 long, which lock.
const locking = (max = 360) => {
  const turn = (group, at, more) => ({ id: `${group}_turn`, group, axis: '-Y', at, min: -720, max: 720, now: 0, ...more });
  return {
    params: { top: { value: 40, unit: 'mm' }, wide: { value: 5, unit: 'mm' } },
    joints: [turn('crank', [0, 0, 0], { min: 0, max }), turn('coupler', [0, 0, 70], { on: 'crank' }), turn('rocker', [100, 0, 0])],
    ties: [{ id: 'far_pin', groups: ['coupler', 'rocker'], at: [100, 0, 'top'] }],
  };
};

test('problems_none_where_everything_goes_its_whole_way', () => {
  for (const name of ['engine', 'gears', 'lamp', 'scissor-lift', 'rack-gear', 'folding-leg', 'screw-press', 'linear-stage', 'xy-table']) assert.deepEqual(linkageProblems(partSaid(name)), [], name);
  assert.deepEqual(linkageProblems({ params: {}, features: [] }), []);
});

test('problems_name_the_joint_that_reaches_its_end', () => {
  const problems = linkageProblems(limited(partSaid('engine'), 'piston_slide', -10, 10));
  assert.equal(problems.length, 1);
  assert.deepEqual([problems[0].id, problems[0].level], ['crank_turn', 'warning']);
  assert.match(problems[0].text, /^joint "crank_turn" is allowed -360 to 360 but the linkage stops at [\d.]+ because "piston_slide" reaches its end and stops at -[\d.]+ because "piston_slide"/);
});

test('problems_tell_where_bars_lock_and_that_place_works_as_a_limit', () => {
  const problems = linkageProblems(locking());
  assert.equal(problems.length, 1);
  const reach = Number(/"crank_turn" is allowed 0 to 360 but the linkage locks at ([\d.]+), where "far_pin"/.exec(problems[0].text)[1]);
  const four = bars(70, 40);
  near(reach, drive(four, still(four), 'crank', 360).values.crank, 0.2);
  assert.deepEqual(linkageProblems(locking(reach)), []);
});

test('problems_of_a_linkage_that_cannot_be_worked_out_are_one_warning', () => {
  const engine = partSaid('engine');
  engine.params.rod_len.value = 10; // shorter than the crank, so its root is of less than nothing
  const [first, ...more] = linkageProblems(engine);
  assert.deepEqual([first.level, more], ['warning', []]);
  assert.match(first.text, /"wrist_pin".*not a finite number/);
  const gears = partSaid('gears');
  gears.joints.pop();
  assert.match(linkageProblems(gears)[0].text, /there is no joint "big_turn"/);
});

test('problems_of_one_linkage_leave_the_others_out_of_it', () => {
  const [gears, four] = [partSaid('gears'), locking()];
  const both = { params: { ...gears.params, ...four.params }, joints: [...gears.joints, ...four.joints], ties: [...gears.ties, ...four.ties] };
  assert.deepEqual(linkageProblems(both).map((p) => p.id), ['crank_turn']);
});

// A horn that pushes a flap by a rod with ball ends: the rod turns on a group without a body, for the second way it can tilt.
const ballRod = (reach = 30) => {
  const turn = (id, group, axis, at, more) => ({ id, group, axis, at, min: -180, max: 180, now: 0, ...more });
  const body = (group) => ({ id: `${group}_body`, type: 'box', group, at: [0, 0, 0], size: [5, 5, 5] });
  return {
    params: {},
    features: ['base', 'horn', 'rod', 'flap'].map(body),
    joints: [
      turn('horn_turn', 'horn', '+Z', [0, 0, 10], { on: 'base', min: -reach, max: reach }),
      turn('sw1', 'swivel', '+Y', [20, 0, 10], { on: 'horn' }),
      turn('sw2', 'rod', '+Z', [20, 0, 10], { on: 'swivel' }),
      turn('flap_turn', 'flap', '+X', [60, 0, 60], { on: 'base' }),
    ],
    ties: [{ id: 'ball', groups: ['rod', 'flap'], at: [60, 30, 10] }],
  };
};

test('problems_leave_out_the_helper_joint_of_a_rod_with_ball_ends', () => {
  const part = ballRod(40);
  const made = mechanismOf(part);
  const start = drive(made, still(made), 'horn_turn', -30);
  assert.deepEqual([start.stuck, drive(made, start.values, 'horn_turn', 30).stuck], [null, null]);
  assert.deepEqual(linkageProblems(part), []);
});

test('problems_of_a_rod_with_ball_ends_still_name_the_horn_that_is_allowed_too_much', () => {
  assert.deepEqual(linkageProblems(ballRod(180)).map((p) => p.id), ['horn_turn']);
});

test('problems_name_a_joint_without_a_body_once_it_gets_one', () => {
  const part = ballRod();
  const ids = () => linkageProblems(part).map((p) => p.id);
  assert.deepEqual(ids(), []);
  const block = { id: 'block', type: 'box', group: 'swivel', at: [0, 0, 0], size: [5, 5, 5] };
  part.features.push(block);
  assert.deepEqual(ids(), ['sw1']);
  block.off = true;
  assert.deepEqual(ids(), []);
  part.features.push({ ...block, group: 'cap', off: false });
  part.joints.push({ id: 'cap_fix', group: 'cap', on: 'swivel', type: 'fixed' });
  assert.deepEqual(ids(), ['sw1'], 'a body fastened to it counts');
});

test('problems_of_a_linkage_without_any_body_are_told_as_before', () => {
  assert.deepEqual(linkageProblems({ ...ballRod(), features: [] }).map((p) => p.id), ['sw1']);
});

test('problems_are_worked_out_again_only_when_joints_ties_or_their_sizes_change', () => {
  const part = locking();
  const first = linkageProblems(part);
  part.joints[0].now = 20;
  part.params.wide.value = 9; // of no joint or tie
  assert.equal(linkageProblems(structuredClone(part)), first, 'the very same answer');
  part.params.top.value = 45;
  assert.notEqual(linkageProblems(part), first);
});

// An arm of three pieces, sent line by line as in an answer.
const armLine = (group) => ({ feature: { id: `${group}_body`, type: 'sphere', group, at: [0, 0, 0], d: 5 } });
const armJoint = (id, group, on) => ({ joint: { id, group, on, axis: '+Y', at: [0, 0, 0], max: 90 } });
const arm = (on, lines = ['upper', 'forearm', 'hand'].map(armLine)) => {
  const part = emptyPart();
  for (const line of [...lines, armJoint('elbow', 'forearm', 'upper'), armJoint('wrist', 'hand', on)]) assert.notEqual(applyLine(part, line).kind, 'error');
  return part;
};

test('carrier_that_does_not_exist_is_one_warning_with_the_most_similar_name_first', () => {
  const text = (on, names) => `joint "wrist" is on "${on}", but there is no such piece, so nothing carries it: the pieces are ${names}`;
  for (const on of ['forarm', 'Forearm', 'fore_arm', 'arm']) {
    assert.deepEqual(carrierProblems(arm(on)), [{ id: 'wrist', level: 'warning', text: text(on, '"forearm", "upper"') }]);
  }
  assert.equal(carrierProblems(arm('uper'))[0].text, text('uper', '"upper", "forearm"'));
});

test('carrier_that_exists_or_is_not_named_gives_no_warning', () => {
  for (const on of ['forearm', undefined]) assert.deepEqual(carrierProblems(arm(on)), []);
  const part = arm('forearm');
  part.features.find((f) => f.group === 'forearm').off = true;
  assert.deepEqual(carrierProblems(part), [], 'a hidden piece is still there');
  assert.deepEqual(carrierProblems({ params: {} }), []);
});

test('carrier_whose_steps_come_after_the_joint_gives_no_warning_once_they_are_in', () => {
  const part = arm('palm');
  assert.deepEqual(carrierProblems(part).map((p) => p.id), ['wrist']);
  applyLine(part, armLine('palm'));
  assert.deepEqual(carrierProblems(part), []);
});

test('carrier_is_not_missed_before_the_joint_has_a_piece_of_its_own', () => {
  assert.deepEqual(carrierProblems(arm('ghost', ['upper', 'forearm'].map(armLine))), []);
});

test('carrier_is_never_offered_from_what_the_joint_carries_itself', () => {
  const part = arm('forearm');
  applyLine(part, armJoint('elbow', 'forearm', 'base'));
  assert.deepEqual(carrierProblems(part).map((p) => p.text), ['joint "elbow" is on "base", but there is no such piece, so nothing carries it: the only other piece is "upper"'], 'the hand is on the forearm, so it cannot carry it');
});

test('carrier_that_is_a_helper_joint_counts_and_its_own_carrier_is_looked_at_too', () => {
  const part = ballRod();
  assert.deepEqual(carrierProblems(part), []);
  part.joints.find((j) => j.id === 'sw1').on = 'hron';
  const problems = carrierProblems(part);
  assert.deepEqual(problems.map((p) => p.id), ['sw1']);
  assert.match(problems[0].text, /the pieces are "horn", /);
});

test('mechanismOf_takes_a_slanted_axis_of_any_length', () => {
  const joint = (axis, more) => {
    const part = { ...emptyPart(), params: { reach: { label: 'Reach', value: 3, unit: 'cm', source: 'said' } } };
    assert.equal(applyLine(part, { joint: { id: 'j', group: 'flap', axis, at: [0, 0, 0], max: 180, ...more } }).kind, 'joint');
    return mechanismOf(part).joints;
  };
  const at = (joints, value, p) => pointAt(joints, { j: value }, 'flap', p);
  const same = (a, b) => a.forEach((v, k) => near(v, b[k], 1e-9));
  // Half a turn about the line x = y swaps x and y, and a quarter turn lifts what lies beside it.
  same(at(joint([1, 1, 0]), 180, [10, 0, 5]), [0, 10, -5]);
  same(at(joint([1, 1, 0]), 90, [0, 10, 0]), [5, 5, Math.SQRT1_2 * 10]);
  same(at(joint(['reach', 30, '0']), 180, [10, 0, 5]), [0, 10, -5]);
  same(at(joint([3, 0, 4], { type: 'slide' }), 10, [0, 0, 0]), [6, 0, 8]);
  for (const more of [{}, { type: 'slide' }]) {
    same(at(joint([1, 0, 0], more), 30, [1, 2, 3]), at(joint('+X', more), 30, [1, 2, 3]));
    same(at(joint([0, -7, 0], more), 30, [1, 2, 3]), at(joint('-Y', more), 30, [1, 2, 3]));
  }
});

test('a_hinge_with_a_rise_moves_along_its_axis_as_it_turns', () => {
  const lid = (more) => ({ joints: [{ id: 'lid', group: 'lid', axis: '+Z', at: [5, 0, 0], min: 0, max: 1080, now: 0, ...more }], params: { pitch: { value: 4, unit: 'mm' } } });
  const at = (deg, more) => pointAt(mechanismOf(lid(more)).joints, { lid: deg }, 'lid', [15, 0, 20]);
  const same = (got, want) => got.forEach((v, k) => near(v, want[k], 1e-9));
  same(at(720, { rise: 'pitch' }), [15, 0, 28]);
  same(at(90, { rise: 4 }), [5, 10, 21]);
  same(at(90, { rise: -4 }), [5, 10, 19]);
  same(at(720, { rise: 4, axis: [3, 0, 4], at: [15, 0, 20] }), [15 + 8 * 0.6, 0, 20 + 8 * 0.8]);
  const { joints } = mechanismOf(lid({ rise: 4 }));
  same(wayBetween(joints, { lid: 0 }, { lid: 720 }, 'lid'), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 8, 1]);
  assert.equal('rise' in mechanismOf(lid()).joints[0], false);
});

test('a_pin_on_a_piece_that_a_screw_carries_still_meets', () => {
  // The screw lifts the near end of a link, whose far end is pinned to a slide along X.
  const jack = (rise) => ({
    joints: [
      { id: 'screw', group: 'screw', type: 'hinge', dir: [0, 0, 1], at: [0, 0, 0], rise, min: 0, max: 1800 },
      { id: 'swivel', group: 'swivel', on: 'screw', type: 'hinge', dir: [0, 0, 1], at: [0, 0, 0], min: -3600, max: 3600 },
      { id: 'link', group: 'link', on: 'swivel', type: 'hinge', dir: [0, -1, 0], at: [0, 0, 30], min: -90, max: 90 },
      slide('block', [1, 0, 0]),
    ],
    ties: [pin('link', 'block', [40, 0, 0])],
  });
  for (const rise of [3, -3]) {
    const made = jack(rise);
    const { values, stuck } = drive(made, still(made), 'screw', 1800);
    assert.equal(stuck, null);
    near(apart(...['link', 'block'].map((g) => pointAt(made.joints, values, g, [40, 0, 0]))), 0);
    near(40 + values.block, Math.sqrt(50 ** 2 - (30 + rise * 5) ** 2)); // five turns
    const back = drive(made, values, 'block', 0);
    assert.equal(back.stuck, null);
    near(apart(...['link', 'block'].map((g) => pointAt(made.joints, back.values, g, [40, 0, 0]))), 0);
  }
});

test('each_joint_of_a_ball_mount_is_moved_by_hand_and_turns_the_piece', () => {
  const part = emptyPart();
  const lines = [
    { feature: { id: 'foot', type: 'cylinder', d: 40, h: 5 } },
    { feature: { id: 'plate', type: 'cylinder', group: 'phone', at: [0, 0, 30], d: 60, h: 4 } },
    ...[['phone_turn', 'turner', 'Z'], ['phone_tilt', 'tilter', 'X', 'turner'], ['phone_roll', 'phone', 'Y', 'tilter']]
      .map(([id, group, axis, on]) => ({ joint: { id, group, axis, on, at: [0, 0, 20], min: -28, max: 28 } })),
    { joint: { id: 'spare', group: 'nothing', axis: 'Z', at: [0, 0, 0] } },
  ];
  for (const line of lines) assert.equal(applyLine(part, line).changed, true);
  const byHand = () => jointsByHand(part).map((j) => [j.id, j.piece]);
  assert.deepEqual(byHand(), ['phone_turn', 'phone_tilt', 'phone_roll'].map((id) => [id, 'phone']));
  for (const [id] of byHand()) {
    const { values } = moveTied(part, id, 20);
    assert.equal(values[id], 20);
    assert.ok(apart(pointAt(jointsOf(part), values, 'phone', [10, 10, 30]), [10, 10, 30]) > 1, id);
  }

  applyLine(part, { joint: { id: 'phone_roll', type: 'fixed', group: 'phone', on: 'tilter' } });
  assert.deepEqual(byHand(), [['phone_turn', 'phone'], ['phone_tilt', 'phone']], 'also when the piece is fastened to a helper');
  part.features.find((f) => f.id === 'plate').off = true;
  assert.deepEqual(byHand(), []);
  assert.deepEqual(jointsByHand({ features: [] }), []);
});

test('only_a_carrier_without_steps_counts_as_part_of_a_ball_joint', () => {
  const part = emptyPart();
  const joint = (group, axis, at, on, max = 360) => applyLine(part, { joint: { id: `${group}_turn`, group, axis, at, on, min: -max, max } });
  for (const id of ['wheel', 'rod', 'flap']) applyLine(part, { feature: { id, type: 'cylinder', group: id, d: 4, h: 10 } });
  joint('wheel', 'Z', [0, 0, 0], undefined, 30);
  joint('ball', 'Z', [0, 15, 0], 'wheel');
  joint('rod', 'Y', [0, 15, 0], 'ball');
  joint('flap', 'Y', [60, 15, 20]);
  applyLine(part, { tie: { id: 'end', groups: ['rod', 'flap'], at: [60, 15, 0] } });
  assert.deepEqual(part.joints.filter((j) => movedByTie(j, part)).map((j) => j.group), ['ball', 'rod', 'flap']);
  assert.deepEqual(jointsByHand(part).map((j) => j.group), ['wheel', 'rod', 'flap'], 'the helper has no slider');
  assert.deepEqual(linkageProblems(part), []);
  applyLine(part, { feature: { id: 'ball', type: 'sphere', group: 'ball', d: 6 } });
  assert.deepEqual(part.joints.filter((j) => movedByTie(j, part)).map((j) => j.group), ['rod', 'flap']);
  assert.deepEqual(linkageProblems(part).map((p) => p.id), ['ball_turn']);
});

// A slide that two hinges move, as a part.
const differential = () => {
  const turn = (id) => ({ joint: { id, group: id, axis: 'Z', at: [10, 0, 0], min: -360, max: 360 } });
  const lines = [{ param: 'pitch', value: 36, unit: 'mm', source: 'said' }, turn('a'), turn('b'), { joint: { id: 'c', type: 'slide', group: 'c', axis: 'X', min: -50, max: 50 } },
    { tie: { id: 'both', joints: ['a', 'b', 'c'], ratios: [0.1, 'pitch/360'] } }];
  const part = emptyPart();
  for (const line of lines) assert.equal(applyLine(part, line).changed, true);
  return part;
};
const standAt = (part, [id, to]) => {
  const { values } = moveTied(part, id, to);
  for (const j of part.joints) j.now = values[j.id];
};

test('a_part_moves_a_slide_by_two_hinges_and_names_what_stops_it', () => {
  const part = differential();
  assert.deepEqual(linkageProblems(part), []);
  standAt(part, ['a', 40]);
  standAt(part, ['b', 20]);
  near(nows(part).c, 6);
  assert.deepEqual(poseOf(part), nows(part));
  part.ties[0].ratios = [0.2, 0.1];
  near(poseOf(part).c, 10);
  const short = limited(differential(), 'c', -50, 5);
  const { stuck, locked } = moveTied(short, 'a', 90);
  assert.deepEqual([stuck, locked], ['c', false]);
  assert.match(linkageProblems(short)[0].text, /joint "a" .*because "c" reaches its end/);
});

test('a_part_twice_as_big_moves_its_slide_twice_as_far_for_two_hinges', () => {
  const part = differential();
  standAt(part, ['a', 40]);
  scaleWhole(part, 2);
  assert.deepEqual(part.ties[0].ratios, [0.2, 'pitch/360']);
  const { a, b, c } = moveTied(part, 'b', 20).values;
  assert.deepEqual([a, b], [40, 20]);
  near(c, 12);
});

test('undo_and_removing_a_joint_keep_a_sum_of_two_right', () => {
  const before = differential();
  const after = clone(before);
  applyLine(after, { tie: { id: 'both', joints: ['a', 'b', 'c'], ratios: [0.3, 0.3] } });
  assert.deepEqual(withoutChange(clone(after), before, after).ties, before.ties);
  for (const id of ['a', 'b', 'c']) {
    const part = differential();
    applyLine(part, { remove: id });
    assert.equal(part.ties, undefined);
    assert.deepEqual(withoutChange(clone(part), before, part), before);
  }
});
