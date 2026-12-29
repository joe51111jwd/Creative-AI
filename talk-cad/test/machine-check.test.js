// Whether a machine works when it is moved, on machines that Claude made from words and on faults put into them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, machineCheck } from '../scripts/machine-check.mjs';
import { drive, mechanismOf, pointAt } from '../src/linkage.js';
import { MECHANISMS } from '../src/mechanisms.js';
import { applyLine, emptyPart, evaluate } from '../src/model.js';
import { test } from './part.js';

const said = (name) => JSON.parse(readFileSync(new URL(`./linkages/${name}.json`, import.meta.url), 'utf8'));
const failed = ({ lines }) => lines.filter((l) => !l.passed).map(({ check, joint }) => [joint, check].filter(Boolean).join(' '));
const wanted = ({ lines }) => lines.filter((l) => l.check.startsWith('wanted')).map((l) => l.passed);

function made({ params = {}, features, joints = [], ties = [], motions = [] }) {
  const part = emptyPart();
  for (const [param, value] of Object.entries(params)) assert.equal(applyLine(part, { param, value }).kind, 'param');
  for (const [kind, lines] of Object.entries({ feature: features, joint: joints, tie: ties, motion: motions })) {
    for (const line of lines) assert.equal(applyLine(part, { [kind]: line }).kind, kind);
  }
  return part;
}
const block = (id, group, at, w = 10) => ({ id, type: 'extrude', ...(group && { group }), at, depth: 10, shape: { kind: 'rect', w, h: 10 } });
const slider = { id: 'push', group: 'slider', type: 'slide', axis: '+X', min: 0, max: 40 };

test.slow('machine_gears_turn_at_2_and_not_at_3', async () => {
  const result = await machineCheck(said('gears'), [{ ratio: 2 }, { ratio: 0.5 }, { ratio: 3 }, { joints: 2 }, { joints: 3 }, { stroke: 10 }]);
  assert.deepEqual(wanted(result), [true, true, false, true, false, false]);
  assert.equal(result.passed, false);
  assert.match(result.lines.find((l) => l.check === 'wanted: ratio 3').reason, /big_turn and small_turn turn at 2$/);
  assert.equal((await machineCheck({ part: said('gears'), talk: [] }, [{ ratio: 2 }])).passed, true); // as a recording keeps it
});

test.slow('machine_with_a_body_in_the_air_is_not_in_one_piece', async () => {
  const part = said('gears');
  part.features.find((f) => f.id === 'crank_knob').at[2] = 80;
  const result = await machineCheck(part);
  assert.deepEqual(failed(result), ['every group is in one piece']);
  assert.match(result.lines.find((l) => !l.passed).reason, /"small"/);
});

test.slow('machine_screw_press_tells_of_each_joint_and_how_far_its_plate_goes', async () => {
  const result = await machineCheck(said('screw-press'), [{ stroke: 55 }, { stroke: 70 }]);
  for (const [id, count] of [['plate_slide', 2], ['screw_turn', 3]]) assert.equal(result.lines.filter((l) => l.joint === id).length, count);
  assert.deepEqual(wanted(result), [true, false]); // the slide's own limit of 70 is more than the screw gives it
});

// These are written by hand after their entries in src/mechanisms.js.
test.slow('machine_linear_stage_built_as_told_goes_its_whole_travel_and_no_further', async () => {
  const part = said('linear-stage');
  const { free, carriage_l: carriage, stop } = part.params;
  const stroke = free.value - carriage.value - 2 * stop.value;
  assert.deepEqual(failed(await machineCheck(part, [{ stroke }])), []);
  part.joints.find((j) => j.id === 'screw_turn').ends.max += ' + 5*360/pitch';
  part.joints.find((j) => j.id === 'screw_turn').max += (5 * 360) / part.params.pitch.value;
  assert.ok(failed(await machineCheck(part)).includes('screw_turn hits nothing on its way'));
});

test.slow('machine_xy_table_built_as_told_goes_its_whole_travel_both_ways', async () => {
  const part = said('xy-table');
  const { x_free: x, y_free: y, carriage_l: carriage, stop } = part.params;
  const wants = [x, y].map((free) => ({ stroke: free.value - carriage.value - 2 * stop.value }));
  assert.deepEqual(failed(await machineCheck(part, wants)), []);
  assert.deepEqual(part.joints.filter((j) => j.on === 'cross_carriage').map((j) => j.group), ['upper_screw', 'table']);
});

test.slow('machine_winch_built_as_told_lifts_its_hook_as_far_as_the_drum_winds_up', async () => {
  const part = said('winch');
  const drum = part.joints.find((j) => j.id === 'drum_turn');
  const stroke = (drum.max / 360) * Math.PI * part.params.drum_d.value;
  const result = await machineCheck(part, [{ stroke }]);
  assert.deepEqual(failed(result), [], describe(result));
  assert.match(result.lines.at(-1).reason, /hook_slide goes 35 mm with drum_turn/);
  part.features.find((f) => f.id === 'rope_hole').off = true;
  assert.ok(failed(await machineCheck(part)).includes('no groups run through each other'), 'the hook block needs a hole for the rope');
});

test.slow('machine_telescope_built_as_told_extends_by_its_travel_and_keeps_its_overlap', async () => {
  const part = said('telescope');
  const slides = () => part.joints.filter((j) => j.type === 'slide');
  const goes = (...far) => slides().forEach((j, i) => assert.ok(Math.abs(j.max - far[i]) < 1e-6, `${j.id} goes ${j.max}`));
  // The larger tube's length, less 1.5 times the smaller one's width and the 5.5 mm that it starts above the bottom.
  goes(120 - 1.5 * 30.4 - 5.5, 132.5 - 1.5 * 20.8 - 5.5);
  assert.deepEqual(failed(await machineCheck(part)), []);
  const tip = (at) => pointAt(mechanismOf(part).joints, Object.fromEntries(part.joints.map((j) => [j.id, j[at]])), 'inner', [0, 0, 139])[2];
  assert.ok(Math.abs(tip('max') - tip('min') - 68.9 - 95.8) < 1e-6);

  const { value: _, ...length } = part.params.tube_l;
  applyLine(part, { param: 'tube_l', ...length, value: 150 });
  goes(98.9, 125.8);
  assert.deepEqual(failed(await machineCheck(part)), []);

  const pulled = structuredClone(part);
  const slide = pulled.joints.find((j) => j.id === 'inner_slide');
  slide.ends.max += ' + 5';
  slide.max += 5;
  assert.ok(failed(await machineCheck(pulled)).includes('inner_slide hits nothing on its way'), 'the stop holds the tube');
  part.features.find((f) => f.id === 'outer_bore').at[2] += ' + 20';
  part.features.find((f) => f.id === 'outer_bore').h += ' - 20';
  assert.ok(failed(await machineCheck(part)).includes('no groups run through each other'), 'a bore that is too short');
});

test.slow('machine_pan_tilt_mount_built_as_told_turns_and_tips_over_its_plate', async () => {
  const part = said('pan-tilt');
  assert.deepEqual(failed(await machineCheck(part, [{ joints: 2 }])), []);
  assert.equal(part.joints.find((j) => j.id === 'tilt').on, 'turntable');
  part.params.axis_z.value -= 6; // less than the cradle's furthest corner needs
  assert.deepEqual(failed(await machineCheck(part)), ['tilt hits nothing on its way']);
});

const box = (id, group, op, [x1, x2], [y1, y2], [z1, z2]) => ({ id, type: 'extrude', op, ...(group && { group }), at: [(x1 + x2) / 2, (y1 + y2) / 2, z1], depth: z2 - z1, shape: { kind: 'rect', w: x2 - x1, h: y2 - y1 } });

test('machine_cam_built_as_told_lifts_its_follower_and_hits_nothing', async () => {
  const [lift, d, roller, axle] = [12, 30, 10, 40];
  const box = (id, y, z, deep, depth) => ({ id, type: 'extrude', at: [0, y, z], depth, shape: { kind: 'rect', w: 30, h: deep } });
  const round = (id, group, axis, at, across, h) => ({ id, type: 'cylinder', group, axis, at, d: across, h });
  const camMachine = (middle, y = -5) => made({
    features: [
      box('base', 0, 0, 52, 8), box('front', -23, 0, 6, 94), box('back', 23, 0, 6, 94), box('guide', 0, 80, 52, 14),
      { id: 'bearings', type: 'hole', axis: '+Y', at: [0, -26, axle], d: 8.4, depth: 'through' },
      { id: 'guide_hole', type: 'hole', axis: '-Z', at: [0, 0, 94], d: 6.4, depth: 14 },
      round('shaft', 'cam', '+Y', [0, -30, axle], 8, 60),
      { id: 'disc', type: 'cam', tie: 'lift', group: 'cam', axis: '+Y', at: [0, -4, axle], d, h: 8, roller },
      round('roller', 'follower', '+Y', [0, y, middle], roller, 10),
      round('stem', 'follower', '+Z', [0, 0, middle], 6, 50),
    ],
    joints: [
      { id: 'cam_turn', group: 'cam', axis: '+Y', at: [0, 0, axle], min: 0, max: 360 },
      { id: 'follower_slide', group: 'follower', type: 'slide', axis: '+Z', min: 0, max: lift },
    ],
    ties: [{ id: 'lift', joints: ['cam_turn', 'follower_slide'], follows: [[0, 0], [120, lift], [180, lift], [300, 0], [360, 0]] }],
  });
  const lowest = axle + d / 2 + roller / 2;
  const result = await machineCheck(camMachine(lowest), [{ stroke: lift }]);
  assert.deepEqual(failed(result), [], describe(result));
  assert.match(result.lines.at(-1).reason, /follower_slide goes 12 mm with cam_turn/);
  assert.notDeepEqual(failed(await machineCheck(camMachine(lowest - 2))), [], 'a follower that starts too low runs into the cam');
  const rests = ({ lines }) => lines.find((l) => l.check === 'followers rest on their cams');
  assert.equal(rests(result).passed, true);
  const beside = rests(await machineCheck(camMachine(lowest, 5)));
  assert.equal(beside.passed, false);
  assert.match(beside.reason, /^disc: the roller of "follower" lies beside the cam, 10 mm along its axis/);
});

// A bird on a box, with the crank pin R off the shaft, as the entry 'Automaton or moving figure' tells it. The shaft runs along Y.
function flappingBird(R) {
  const [a, e, T, half, wall] = [13, 2 * R, 4, 12, 22]; // half a wing from front to back, and the inner face of a wall
  const web = R + 5;
  const axle = 4 + R + 20;
  const top = axle + web + 3;
  const hinge = axle + 9 * R;
  const wide = 2 * (a + e + 8);
  const round = (id, group, [x, z], [y1, y2], d, op) => ({ id, type: 'cylinder', op, ...(group && { group }), axis: '+Y', at: [x, y1, z], d, h: y2 - y1 });
  const both = { repeat: { mirror: 'Y' } };
  const features = [
    box('base', '', 'add', [-wide / 2, wide / 2], [-wall - 5, wall + 5], [0, 4]),
    { ...box('walls', '', 'add', [-15, 15], [wall, wall + 5], [0, top]), ...both },
    box('top', '', 'add', [-wide / 2, wide / 2], [-wall - 5, wall + 5], [top, top + 4]),
    box('rod_slot', '', 'cut', [-a - e - 4, a + e + 4], [-T - 1.2, T + 1.2], [top - 1, top + 5]),
    round('bearings', '', [0, axle], [-wall - 6, wall + 6], 8.4, 'cut'),
    { ...box('posts', '', 'add', [-3, 3], [13, 19], [top + 3, hinge]), ...both },
    box('body', '', 'add', [-8, 8], [-30, 30], [hinge - 4, hinge + 16]),
    { ...box('ears', '', 'add', [-a - 4, a + 4], [half + 1, half + 5], [hinge - 4, hinge + 4]), ...both },
    { ...round('hinge_pins', '', [a, hinge], [-half - 3, half + 3], 3), repeat: { mirror: 'X' } },
    { ...round('shaft', 'crank', [0, axle], [T + 0.6, wall + 12], 8), ...both },
    { ...round('webs', 'crank', [0, axle], [T + 0.6, T + 4.6], 2 * web), ...both },
    { ...round('collars', 'crank', [0, axle], [T + 4, wall - 0.5], 12), ...both },
    round('crank_pin', 'crank', [0, axle + R], [-T - 1, T + 1], 4),
    box('arm', 'crank', 'add', [-axle + 8, 5], [-wall - 12, -wall - 6], [axle - 5, axle + 5]),
    round('knob', 'crank', [-axle + 13, axle], [-wall - 28, -wall - 11], 9),
  ];
  const joints = [{ id: 'crank_turn', group: 'crank', axis: '+Y', at: [0, 0, axle], min: 0, max: 360 }];
  const ties = [];
  for (const [side, s] of [['left', -1], ['right', 1]]) {
    const [rod, wing] = [`${side}_rod`, `${side}_wing`];
    const ends = [[0, axle + R], [s * (a + e * Math.cos(Math.PI / 6)), hinge + e / 2]];
    const [[x1, z1], [x2, z2]] = ends;
    const y = s > 0 ? 0.2 : -T - 0.2;
    const [u, v] = [z1 - z2, x2 - x1].map((d) => (2.5 * d) / Math.hypot(x2 - x1, z2 - z1)); // half the rod's width
    const up = { rot: { axis: 'Y', deg: -30 * s, about: [s * a, 0, hinge] } };
    const out = (from, to) => (s > 0 ? [from, to] : [-to, -from]);
    const slot = Math.max(e / 2, 8);
    const eyes = (id, d, op) => ({ ...round(id, rod, ends[0], [y, y + T], d, op), at: ends.map(([x, z]) => [x, y, z]) });
    features.push(
      { id: `${rod}_bar`, type: 'extrude', group: rod, axis: '+Y', at: [0, y, 0], depth: T, shape: { kind: 'path', start: [x1 + u, z1 + v], to: [[x2 + u, z2 + v], [x2 - u, z2 - v], [x1 - u, z1 - v]] } },
      eyes(`${rod}_eyes`, 8), eyes(`${rod}_holes`, 4.4, 'cut'),
      { ...box(`${wing}_plate`, wing, 'add', out(a, a + 5 * e), [-half, half], [hinge - 2, hinge + 2]), ...up },
      round(`${wing}_knuckle`, wing, [s * a, hinge], [-half, half], 7),
      { ...box(`${wing}_slot`, wing, 'cut', out(a + e - slot, a + e + slot), [-T - 1.2, T + 1.2], [hinge - 5, hinge + 5]), ...up },
      round(`${wing}_bore`, wing, [s * a, hinge], [-half - 1, half + 1], 3.4, 'cut'),
      round(`${wing}_pin`, wing, ends[1], [-T - 3, T + 3], 4),
    );
    joints.push({ id: `${rod}_turn`, group: rod, on: 'crank', axis: '+Y', at: [0, 0, z1], min: -720, max: 720 }, { id: `${wing}_turn`, group: wing, axis: '-Y', at: [s * a, 0, hinge], min: -720, max: 720 });
    ties.push({ id: `${wing}_tie`, groups: [rod, wing], at: [x2, 0, z2] });
  }
  return made({ features, joints, ties });
}

for (const R of [6, 8, 12]) {
  test.slow(`machine_flapping_bird_built_as_told_swings_both_wings_in_a_full_turn_with_a_crank_of_${R}`, async () => {
    const result = await machineCheck(flappingBird(R), [{ joints: 5 }]);
    assert.deepEqual(failed(result), [], describe(result));
    const reason = (id) => result.lines.find((l) => l.joint === id && l.check === 'reaches both its ends').reason;
    assert.equal(reason('crank_turn'), 'goes from 0 to 360 degrees');
    for (const id of ['left_wing_turn', 'right_wing_turn']) {
      const [low, high] = reason(id).match(/from (\S+) to (\S+) degrees/).slice(1).map(Number);
      assert.ok(high - low > 60 && high - low < 70, `${id} swings ${high - low} degrees`);
    }
  });
}

// Its hinge is at [0, 0, 9], with R = 100, T = 6 and G = 0.5.
function foldingStand() {
  const rod = (id, group, op, [x1, x2], y, d) => ({ id, type: 'cylinder', op, ...(group && { group }), axis: '+X', at: [x1, y, 9], d, h: x2 - x1 });
  const notch = (y, i) => box(`notch_${i}`, '', 'cut', [-10.5, 10.5], [y - 4.7, y + 3.5], [2.5, 6]);
  return made({
    features: [
      box('plate', '', 'add', [-35, 35], [-22, 104], [0, 12]),
      box('recess', '', 'cut', [-30.5, 30.5], [-3.5, 100.5], [5.5, 13]),
      ...[27.1, 39.6, 51.9].map(notch),
      ...[[-35, -8], [8, 35]].map((x, i) => box(`lip_${i}`, '', 'add', x, [-22, -18], [11, 24])),
      ...[-12, 12].flatMap((x, i) => [box(`foot_${i}`, '', 'add', [x - 5.7, x + 5.7], [-4, 3], [5, 9]), rod(`knuckle_${i}`, '', 'add', [x - 5.7, x + 5.7], 0, 6)]),
      rod('pin', '', 'add', [-34, 34], 0, 3),
      box('back', 'rest', 'add', [-30, 30], [0, 100], [6, 12]),
      rod('back_end', 'rest', 'add', [-30, 30], 0, 6),
      ...[-12, 12].map((x, i) => box(`room_${i}`, 'rest', 'cut', [x - 6.2, x + 6.2], [-4, 3.5], [5, 13])),
      rod('bore', 'rest', 'cut', [-31, 31], 0, 3.4),
      box('window', 'rest', 'cut', [-10.5, 10.5], [30, 92.5], [5, 13]),
      rod('strut_pin', 'rest', 'add', [-12, 12], 42, 3),
      box('bar', 'strut', 'add', [-10, 10], [42, 89], [6, 12]),
      ...[42, 89].map((y, i) => rod(`bar_end_${i}`, 'strut', 'add', [-10, 10], y, 6)),
      rod('strut_bore', 'strut', 'cut', [-11, 11], 42, 3.4),
    ],
    joints: [
      { id: 'rest_turn', group: 'rest', type: 'hinge', axis: '+X', at: [0, 0, 9], min: 0, max: 90 },
      { id: 'strut_turn', group: 'strut', on: 'rest', type: 'hinge', axis: '-X', at: [0, 42, 9], min: 0, max: 144.8 },
    ],
    motions: [{ id: 'unfold', moves: [{ joint: 'rest_turn', to: 90, s: 1 }, { joint: 'strut_turn', to: 126.7, s: 1 }, { joint: 'rest_turn', to: 65, s: 1 }] }],
  });
}

test.slow('machine_folding_stand_built_as_told_opens_and_lies_flat', async () => {
  const part = foldingStand();
  assert.deepEqual(failed(await machineCheck(part)), []);
  // A way is looked at from 0, so another joint raises the rest to 90, and its own then lowers it to the lean with the strut out.
  const lowered = async (lean, out) => {
    const posed = structuredClone(part);
    const [rest, strut] = posed.joints;
    posed.joints.push({ ...rest, id: 'raise', group: 'raised' });
    Object.assign(rest, { on: 'raised', min: lean - 90, max: 0 });
    strut.max = out;
    posed.motion.moves = [['raise', 90], ['strut_turn', out], ['rest_turn', lean - 90]].map(([joint, to]) => ({ joint, to, s: 1 }));
    return (await machineCheck(posed)).lines.find((l) => l.joint === 'rest_turn' && l.check === 'hits nothing on its way');
  };
  for (const [lean, out] of [[55, 108.7], [65, 126.7], [75, 144.8]]) assert.equal((await lowered(lean, out)).reason, 'nothing in the way', `a lean of ${lean}`);
  assert.match((await lowered(65, 134)).reason, /runs into/); // the foot meets the floor beside its notch
  part.features.find((f) => f.id === 'window').at[1] += 5; // starts too close to the strut's pin
  part.features.find((f) => f.id === 'window').shape.h -= 10;
  assert.ok(failed(await machineCheck(part)).includes('strut_turn hits nothing on its way'));
});

// With two micro servos: the pan axis is [0, 0], the tilt axis is 62 high, and the cradle is 28 high and deep.
function panTilt() {
  const box = (id, group, op, [x1, x2], [y1, y2], [z1, z2]) => ({ id, type: 'extrude', op, ...(group && { group }), at: [(x1 + x2) / 2, (y1 + y2) / 2, z1], depth: z2 - z1, shape: { kind: 'rect', w: x2 - x1, h: y2 - y1 } });
  const disc = (id, group, op, d, [z1, z2]) => ({ id, type: 'cylinder', op, ...(group && { group }), axis: '+Z', at: [0, 0, z1], d, h: z2 - z1 });
  const rod = (id, group, op, d, [x1, x2]) => ({ id, type: 'cylinder', op, group, axis: '+X', at: [x1, 0, 62], d, h: x2 - x1 });
  const servo = { type: 'bought', part: 'servo micro' };
  const [pan, tilt] = [{ ...servo, axis: '+Z', at: [0, 0, 31] }, { ...servo, axis: '-X', at: [24.5, 0, 62] }];
  return made({
    features: [
      disc('housing', '', 'add', 80, [0, 36]),
      disc('inside', '', 'cut', 72, [-1, 27]),
      disc('ring_inside', '', 'cut', 60, [30, 37]),
      { id: 'pan_seat', op: 'cut', gap: 0.2, ...pan },
      { id: 'pan_servo', group: 'pan_servo', ...pan },
      disc('platform', 'yoke', 'add', 80, [36.3, 41]),
      disc('collar', 'yoke', 'add', 59.4, [32, 37]),
      disc('collar_inside', 'yoke', 'cut', 52, [31, 36.3]),
      disc('hub', 'yoke', 'add', 12, [35.3, 37]),
      disc('hub_hole', 'yoke', 'cut', 5.2, [35, 38]),
      ...[[-28.5, -22], [22, 28.5]].map((x, i) => box(`arm_${i}`, 'yoke', 'add', x, [-24, 24], [40, 72])),
      rod('pin_bore', 'yoke', 'cut', 5.6, [-29, -21]),
      { id: 'tilt_seat', group: 'yoke', op: 'cut', gap: 0.2, ...tilt },
      { id: 'tilt_servo', group: 'tilt_servo', ...tilt },
      box('tray', 'cradle', 'add', [-20, 20], [-14, 14], [48, 76]),
      box('tray_inside', 'cradle', 'cut', [-16, 16], [-15, 11], [51, 73]),
      rod('pin', 'cradle', 'add', 5, [-28, -17]),
      rod('shaft_hole', 'cradle', 'cut', 5.2, [15, 21]),
    ],
    joints: [
      { id: 'pan', group: 'yoke', type: 'hinge', axis: '+Z', at: [0, 0, 36], min: -90, max: 90 },
      { id: 'tilt_servo_mount', type: 'fixed', group: 'tilt_servo', on: 'yoke' },
      { id: 'tilt', group: 'cradle', on: 'yoke', type: 'hinge', axis: '-X', at: [0, 0, 62], min: -45, max: 90 },
    ],
  });
}

// The entry 'Gyroscope, gimbal rings or joystick' in numbers. A bar or hole along an axis is measured from the centre.
const corner = (r, h) => Math.hypot(r, h / 2);
const around = (centre) => (id, group, op, axis, d, [from, to]) => ({
  id, type: 'cylinder', op, ...(group && { group }), axis: `+${axis}`, at: centre.map((c, k) => (k === 'XYZ'.indexOf(axis) ? c + from : c)), d, h: to - from,
});
const bothSides = (between, id, group, op, axis, d, [from, to]) => [[from, to], [-to, -from]].map((ends, i) => between(`${id}_${i}`, group, op, axis, d, ends));

function gyroscope(D, h = 0.13 * D, reach = corner) {
  const [room, thick, wide, pin] = [1, 0.18 * D, Math.max(0.1 * D, 4), Math.max(0.05 * D, 3)];
  const r1 = reach(D / 2, thick) + room;
  const o1 = r1 + wide;
  const r2 = reach(o1, h) + room;
  const o2 = r2 + wide;
  const post = reach(o2, h) + room;
  const centre = [0, 0, 5 + post];
  const between = around(centre);
  const both = (...args) => bothSides(between, ...args);
  const hub = Math.sqrt(r1 ** 2 - pin ** 2) - 0.3;
  const ring = (id, axis, r, o) => [between(id, id, 'add', axis, 2 * o, [-h / 2, h / 2]), between(`${id}_inside`, id, 'cut', axis, 2 * r, [-h, h])];
  const turn = (group, axis, on) => ({ id: `${group}_turn`, group, ...(on && { on }), type: 'hinge', axis, at: centre, min: -360, max: 360 });
  return made({
    features: [
      box('base', '', 'add', [-0.4 * D, 0.4 * D], [-post - 6, post + 6], [0, 5]),
      ...[[-post - 6, -post], [post, post + 6]].map((y, i) => box(`post_${i}`, '', 'add', [-pin * 1.5, pin * 1.5], y, [4, centre[2] + pin * 1.5])),
      ...both('post_boss', '', 'add', 'Y', 2 * pin, [o2 + 0.3, post + 1]),
      ...both('post_pin', '', 'add', 'Y', pin, [r2 + 0.5, post + 6]),
      ...ring('outer', 'Z', r2, o2),
      ...both('outer_boss', 'outer', 'add', 'X', 2 * pin, [o1 + 0.3, r2 + 1]),
      ...both('outer_pin', 'outer', 'add', 'X', pin, [r1 + 0.5, o2]),
      between('outer_holes', 'outer', 'cut', 'Y', pin + 0.4, [-o2 - 1, o2 + 1]),
      ...ring('inner', 'Y', r1, o1),
      between('inner_holes', 'inner', 'cut', 'X', pin + 0.4, [-o1 - 1, o1 + 1]),
      between('axle_holes', 'inner', 'cut', 'Z', pin + 0.4, [-o1 - 1, o1 + 1]),
      between('wheel', 'wheel', 'add', 'Z', D, [-thick / 2, thick / 2]),
      between('hub', 'wheel', 'add', 'Z', 2 * pin, [-hub, hub]),
      between('axle', 'wheel', 'add', 'Z', pin, [-o1, o1]),
    ],
    joints: [turn('outer', '+Y'), turn('inner', '+X', 'outer'), turn('wheel', '+Z', 'inner')],
    motions: [{ id: 'tumble', moves: [['outer', 50], ['inner', 360], ['wheel', 90], ['outer', 360]].map(([group, to]) => ({ joint: `${group}_turn`, to, s: 1 })) }],
  });
}

for (const D of [40, 60, 100]) {
  test.slow(`machine_gyroscope_built_as_told_turns_every_ring_all_the_way_round_with_a_wheel_of_${D}`, async () => {
    const result = await machineCheck(gyroscope(D), [{ joints: 3 }]);
    assert.deepEqual(failed(result), [], describe(result));
    const ways = result.lines.filter((l) => l.check === 'reaches both its ends').map((l) => l.reason);
    assert.deepEqual(ways, Array(3).fill('goes from -360 to 360 degrees'));
  });
}

test.slow('machine_gyroscope_with_high_rings_needs_room_for_their_corners', async () => {
  assert.deepEqual(failed(await machineCheck(gyroscope(60, 24))), []);
});

test.slow('machine_gyroscope_with_room_for_the_width_of_its_rings_alone_hits', async () => {
  const result = await machineCheck(gyroscope(60, 24, (r) => r));
  assert.ok(failed(result).includes('outer_turn hits nothing on its way'), describe(result));
});

function joystick() {
  const rad = (deg) => (deg * Math.PI) / 180;
  const [lean, s, h, r, pin] = [rad(35), 3, 6, 8, 3];
  const o = r + 4;
  const near = corner(o, h) + 1; // the inner face of a post
  const S = (Math.hypot(near + 4, 4) + 1) / Math.cos(lean) + 2;
  const under = 0.7 * S;
  const T = under + 2.5;
  const opening = T * Math.tan(lean) + s / Math.cos(lean) + 1;
  assert.ok(Math.hypot(opening, under) >= S + 0.5);
  const knob = (T + 1 + 10 * Math.sin(lean)) / Math.cos(lean);
  const c = 4 + 0.65 * S;
  const centre = [0, 0, c];
  const between = around(centre);
  const both = (...args) => bothSides(between, ...args);
  const wall = S + 1;
  const ball = (id, op, d) => ({ id, type: 'sphere', op, group: 'stick', at: centre, d });
  return made({
    features: [
      box('housing', '', 'add', [-wall - 3, wall + 3], [-wall - 3, wall + 3], [0, c + T]),
      box('inside', '', 'cut', [-wall, wall], [-wall, wall], [4, c + under]),
      between('opening', '', 'cut', 'Z', 2 * opening, [under - 1, T + 1]),
      ...[[-near - 4, -near], [near, near + 4]].map((x, i) => box(`post_${i}`, '', 'add', x, [-4, 4], [3, c + 4])),
      ...both('post_boss', '', 'add', 'X', 2 * pin, [o + 0.3, near + 1]),
      ...both('post_pin', '', 'add', 'X', pin, [r + 0.5, near + 4]),
      between('ring', 'ring', 'add', 'Z', 2 * o, [-h / 2, h / 2]),
      between('ring_inside', 'ring', 'cut', 'Z', 2 * r, [-h, h]),
      between('ring_holes_x', 'ring', 'cut', 'X', pin + 0.4, [-o - 1, o + 1]),
      between('ring_holes_y', 'ring', 'cut', 'Y', pin + 0.4, [-o - 1, o + 1]),
      ball('dome', 'add', 2 * S), ball('dome_inside', 'cut', 2 * S - 4),
      box('dome_half', 'stick', 'cut', [-S - 1, S + 1], [-S - 1, S + 1], [c - S - 1, c]),
      between('stick', 'stick', 'add', 'Z', 2 * s, [-4, knob + 1]),
      between('stick_hub', 'stick', 'add', 'Y', 2 * pin, [-Math.sqrt(r ** 2 - pin ** 2) + 0.3, Math.sqrt(r ** 2 - pin ** 2) - 0.3]),
      between('stick_pin', 'stick', 'add', 'Y', pin, [-o, o]),
      between('knob', 'stick', 'add', 'Z', 20, [knob, knob + 8]),
    ],
    joints: [
      { id: 'ring_turn', group: 'ring', type: 'hinge', axis: '+X', at: centre, min: -25, max: 25 },
      { id: 'stick_turn', group: 'stick', on: 'ring', type: 'hinge', axis: '+Y', at: centre, min: -25, max: 25 },
    ],
    motions: [{ id: 'corners', moves: [['ring', 25], ['stick', 25], ['ring', -25], ['stick', -25], ['ring', 25]].map(([group, to]) => ({ joint: `${group}_turn`, to, s: 1 })) }],
  });
}

test.slow('machine_joystick_built_as_told_leans_both_ways_at_once_and_its_dome_clears_the_cover', async () => {
  const part = joystick();
  const result = await machineCheck(part, [{ joints: 2 }]);
  assert.deepEqual(failed(result), [], describe(result));
});

test.slow('machine_joystick_with_a_knob_that_clears_the_cover_on_one_axis_only_hits', async () => {
  const part = joystick();
  part.features.find((f) => f.id === 'knob').at[2] -= 4;
  assert.match(failed(await machineCheck(part)).join(), /hits nothing on its way/);
  part.motion.moves = [];
  assert.deepEqual(failed(await machineCheck(part)), []);
});

// The names are those of the entry: the arm's hinge is H, the tube's pin A and the rod's eye P when the cylinder is shut.
const CYLINDER = { D: 12, a: 36, shut: 82, stroke: 47, swing: 34.4 };
function cylinderArm() {
  const { D, a, shut, swing } = CYLINDER;
  const [H, A] = [[0, 0, 80], [24, 0, 20]];
  const P = [A[0] + shut * Math.cos((a * Math.PI) / 180), 0, A[2] + shut * Math.sin((a * Math.PI) / 180)];
  const across = (id, group, op, [x, , z], d, w) => ({ id, type: 'cylinder', op, ...(group && { group }), axis: '+Y', at: [x, -w / 2, z], d, h: w });
  const tilted = (id, group, op, d, from, to) => ({ id, type: 'cylinder', op, group, axis: '+X', at: [A[0] + from, 0, A[2]], d, h: to - from, rot: { axis: 'Y', deg: -a, about: A } });
  const wide = { min: -360, max: 360 };
  return made({
    features: [
      box('foot', '', 'add', [-30, 50], [-20, 20], [0, 8]),
      ...[-9, 9].map((y, i) => ({ id: `cheek_${i}`, type: 'extrude', axis: '+Y', both: true, at: [0, y, 0], depth: 4, shape: { kind: 'path', points: [[-14, 4], [34, 4], [34, 28], [10, 76], [10, 88], [-10, 88]] } })),
      across('hinge_pin', '', 'add', H, 6, 22),
      across('tube_pin', '', 'add', A, 5, 22),
      across('hub', 'arm', 'add', H, 16, 13),
      box('neck', 'arm', 'add', [0, 24], [-6.5, 6.5], [74, 88]),
      box('beam', 'arm', 'add', [20, 160], [-11, 11], [78, 92]),
      ...[-9, 9].map((y, i) => box(`lug_${i}`, 'arm', 'add', [P[0] - 7, P[0] + 7], [y - 2, y + 2], [P[2] - 7, 80])),
      across('arm_bore', 'arm', 'cut', H, 6.4, 14),
      across('eye_pin', 'arm', 'add', P, 5, 22),
      tilted('tube', 'tube', 'add', D, 0, shut - 0.7 * D),
      across('tube_eye', 'tube', 'add', A, D, 13),
      tilted('tube_inside', 'tube', 'cut', 0.55 * D + 0.4, 0.7 * D, shut),
      across('tube_bore', 'tube', 'cut', A, 5.4, 14),
      tilted('rod', 'rod', 'add', 0.55 * D, 0.75 * D, shut),
      across('rod_eye', 'rod', 'add', P, D, 13),
      across('rod_bore', 'rod', 'cut', P, 5.4, 14),
    ],
    joints: [
      { id: 'arm_turn', group: 'arm', type: 'hinge', axis: '-Y', at: H, ...wide },
      { id: 'tube_turn', group: 'tube', type: 'hinge', axis: '-Y', at: A, min: 0, max: swing },
      { id: 'rod_slide', group: 'rod', on: 'tube', type: 'slide', axis: [`cos(${a})`, 0, `sin(${a})`], ...wide },
    ],
    ties: [{ id: 'rod_end', groups: ['rod', 'arm'], at: P }],
  });
}

test.slow('machine_arm_moved_by_a_cylinder_built_as_told_swings_and_keeps_its_rod_in_the_tube', async () => {
  const { D, shut, stroke } = CYLINDER;
  assert.ok(shut >= stroke + 2.2 * D);
  const part = cylinderArm();
  const result = await machineCheck(part, [{ joints: 3 }, { stroke }]);
  assert.deepEqual(failed(result), [], describe(result));
  assert.match(result.lines.find((l) => l.joint === 'arm_turn').reason, /taken along by tube_turn, from 0 to 49\.\d+ degrees/);
  part.ties = [];
  assert.ok(failed(await machineCheck(part)).length > 0, 'without the pin at its eye the rod is not held');
});

// B, P, H, D, c and the angles are those of its entry. The balls of the base are at height 20.
function motionPlatform() {
  const [B, P] = [100, 70];
  const [H, D, T, low] = [1.1 * B, 0.12 * B, 8, 20];
  const top = [0, 0, low + H];
  const around = (r, deg, z) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180), z];
  const legs = [0, 120, 240].flatMap((middle) => [1, -1].map((side) => [around(B, middle + 12 * side, low), around(P, middle + 48 * side, low + H)]));
  const cylinder = (id, group, op, [x, y], d, z, h) => ({ id, type: 'cylinder', op, ...(group && { group }), at: [x, y, z], d, h });
  const ball = (id, group, op, at, d) => ({ id, type: 'sphere', op, ...(group && { group }), at, d });
  const wide = { min: -360, max: 360 };
  const ways = [['lift', 'slide', '+Z', 10], ['turn', 'hinge', '+Z', 15], ['tilt_x', 'hinge', '+X', 12], ['tilt_y', 'hinge', '+Y', 12]];
  const carrier = (i) => (i === ways.length - 1 ? 'platform' : `${ways[i][0]}_way`);
  return made({
    features: [
      cylinder('plate', 'base', 'add', [0, 0], 2 * (B + D), 0, T),
      cylinder('top_plate', 'platform', 'add', [0, 0], 2 * (P + D), low + H + D, T),
      ...legs.flatMap(([from, to], i) => {
        const c = Math.hypot(...to.map((v, k) => v - from[k]));
        const along = (far) => from.map((v, k) => v + ((to[k] - v) * far) / c);
        const bar = (id, group, op, d, a, b) => ({ id: `${id}_${i}`, type: 'tube', op, group: `${group}_${i}`, d, path: [along(a), along(b)] });
        return [
          cylinder(`low_cup_${i}`, 'base', 'add', from, 1.5 * D, T - 1, low + 0.15 * D - T + 1),
          ball(`low_seat_${i}`, 'base', 'cut', from, D + 0.4),
          cylinder(`high_cup_${i}`, 'platform', 'add', to, 1.5 * D, low + H - 0.15 * D, 1.15 * D + 1),
          ball(`high_seat_${i}`, 'platform', 'cut', to, D + 0.4),
          ball(`low_ball_${i}`, `tube_${i}`, 'add', from, D),
          bar('neck', 'tube', 'add', 0.5 * D, 0, 1.3 * D),
          bar('barrel', 'tube', 'add', D, 1.2 * D, 0.65 * c),
          bar('bore', 'tube', 'cut', 0.5 * D + 0.4, 0.17 * c, 0.66 * c),
          bar('rod', 'rod', 'add', 0.5 * D, 0.35 * c, c),
          ball(`high_ball_${i}`, `rod_${i}`, 'add', to, D),
        ];
      }),
    ],
    joints: [
      ...ways.map(([id, type, axis, far], i) => ({ id, group: carrier(i), ...(i && { on: carrier(i - 1) }), type, axis, ...(type === 'hinge' && { at: top }), min: -far, max: far })),
      ...legs.flatMap(([from, to], i) => {
        const c = Math.hypot(...to.map((v, k) => v - from[k]));
        return [
          { id: `swing_${i}_turn`, group: `swing_${i}`, on: 'platform', axis: '+X', at: to, ...wide },
          { id: `leg_${i}_turn`, group: `leg_${i}`, on: `swing_${i}`, axis: '+Y', at: to, ...wide },
          { id: `rod_${i}_mount`, type: 'fixed', group: `rod_${i}`, on: `leg_${i}` },
          { id: `tube_${i}_slide`, type: 'slide', group: `tube_${i}`, on: `leg_${i}`, axis: from.map((v, k) => v - to[k]), min: -0.17 * c, max: 0.17 * c },
        ];
      }),
    ],
    ties: legs.map(([from], i) => ({ id: `ball_${i}`, groups: [`tube_${i}`, 'base'], at: from })),
  });
}

test.slow('machine_motion_platform_built_as_told_lifts_turns_and_tilts_on_its_legs', async () => {
  const part = motionPlatform();
  const result = await machineCheck(part, [{ joints: 22 }]);
  assert.deepEqual(failed(result), [], describe(result));
  for (const id of ['lift', 'turn', 'tilt_x', 'tilt_y']) assert.match(result.lines.find((l) => l.joint === id).reason, /^goes from -/, id);
  const mechanism = mechanismOf(part);
  let values = Object.fromEntries(part.joints.map((j) => [j.id, 0]));
  for (const [id, to] of [['lift', 6], ['tilt_x', 8], ['tilt_y', -6], ['turn', 8]]) {
    const moved = drive(mechanism, values, id, to);
    assert.equal(moved.stuck, null, id);
    values = moved.values;
    for (const { groups, at } of mechanism.ties) {
      const [tube, base] = groups.map((group) => pointAt(mechanism.joints, values, group, at));
      assert.ok(Math.hypot(...tube.map((v, k) => v - base[k])) < 0.01, `${id}: a leg comes off the base`);
    }
  }
});

// Both turn a crank about Z at the origin and slide along X. R, D, W, G, F, C and L are those of their entry.
const [R, D, W, G] = [15, 6, 5, 0.5];
const F = D / 2 + G + W;
const both = [-1, 1];
const span = (a, b) => [Math.min(a, b), Math.max(a, b)];
const post = (id, group, op, [x, y], d, [z1, z2]) => ({ id, type: 'cylinder', op, ...(group && { group }), axis: '+Z', at: [x, y, z1], d, h: z2 - z1 });
const slot = (id, group, [y1, y2], z) => box(id, group, 'cut', [-D / 2 - G, D / 2 + G], [y1, y2], z);
const wide = { min: -360, max: 360 };
const crankTurn = { id: 'crank_turn', group: 'crank', type: 'hinge', axis: '+Z', at: [0, 0, 0], min: 0, max: 360 };

// A base with the crank on it, and guides from `near` on for a bar at the height `y`, which goes `way` to each side.
function crankAndBar(group, low, y, near, way, z) {
  const far = near + 12;
  return [
    box('base', '', 'add', [-far, far], [low, 45], [0, 6]),
    post('bore', '', 'cut', [0, 0], 8 + 2 * G, [-1, 7]),
    ...both.flatMap((side) => [
      box(`guide_${side + 1}`, '', 'add', span(side * near, side * far), [y - 9, y + 9], [5, z[1] + 5]),
      box(`hole_${side + 1}`, '', 'cut', span(side * (near - 1), side * (far + 1)), [y - 3 - G, y + 3 + G], [z[0] - G, z[1] + G]),
    ]),
    post('shaft', 'crank', 'add', [0, 0], 8, [0, 7]),
    post('disc', 'crank', 'add', [0, 0], 2 * (R + D), [6.5, 11.5]),
    post('crank_pin', 'crank', 'add', [0, R], D, [11, 18]),
    box('bar', group, 'add', [-far - way - 3, far + way + 3], [y - 3, y + 3], z),
  ];
}

function scotchYoke() {
  const z = [12, 18];
  const half = R + D / 2 + G;
  return made({
    features: [
      ...crankAndBar('yoke', -45, 0, R + F + 2 * G, R, z),
      box('plate', 'yoke', 'add', [-F, F], [-half - W, half + W], z),
      slot('slot', 'yoke', [-half, half], [11, 19]),
    ],
    joints: [crankTurn, { id: 'yoke_slide', group: 'yoke', type: 'slide', axis: '+X', ...wide }],
    ties: [{ id: 'pin', groups: ['yoke', 'crank'], at: [0, R, 15], along: 'Y' }],
  });
}

function quickReturn(C, L) {
  const way = (L * R) / C;
  const end = L - C;
  const lowest = Math.sqrt(L ** 2 - way ** 2) - C;
  const room = D / 2 + G;
  const z = [18.5, 24.5];
  return made({
    features: [
      ...crankAndBar('ram', -C - 15, (end + lowest) / 2, way + F + 2 * G, way, z),
      post('shoulder', '', 'add', [0, -C], 10, [5, 11.5]),
      post('pivot', '', 'add', [0, -C], D, [11, 18]),
      box('lever_bar', 'lever', 'add', [-F, F], [-C, end], [12, 18]),
      ...[-C, end].map((y, i) => post(`lever_end_${i}`, 'lever', 'add', [0, y], 2 * F, [12, 18])),
      post('lever_hole', 'lever', 'cut', [0, -C], D + 2 * G, [11, 19]),
      slot('lever_slot', 'lever', [-R - room, R + room], [11, 19]),
      post('lever_pin', 'lever', 'add', [0, end], D, [17, 24.5]),
      box('plate', 'ram', 'add', [-F, F], [lowest - room - W, end + room + W], z),
      slot('ram_slot', 'ram', [lowest - room, end + room], [18, 25]),
    ],
    joints: [
      crankTurn,
      { id: 'lever_turn', group: 'lever', type: 'hinge', axis: '+Z', at: [0, -C, 0], ...wide },
      { id: 'ram_slide', group: 'ram', type: 'slide', axis: '+X', ...wide },
    ],
    ties: [
      { id: 'crank_pin_tie', groups: ['lever', 'crank'], at: [0, R, 15], along: 'Y' },
      { id: 'lever_pin_tie', groups: ['ram', 'lever'], at: [0, end, 21], along: 'Y' },
    ],
  });
}

test.slow('machine_pan_and_tilt_mount_built_as_told_turns_and_tilts_all_the_way', async () => {
  const part = panTilt();
  const result = await machineCheck(part, [{ joints: 2 }]);
  assert.deepEqual(failed(result), []);
  for (const id of ['pan', 'tilt']) assert.equal(result.lines.filter((l) => l.joint === id && l.passed).length, 3);
  part.features.find((f) => f.id === 'platform').h += 3; // less room under the axis than the cradle's corners need
  assert.deepEqual(failed(await machineCheck(part)), ['tilt hits nothing on its way']);
});

// The presses below have their pins along Y. T is how thick lever and ram are; D, W, G, F and the rest are those of their entry.
const T = 10;
const sin = (deg) => Math.sin((deg * Math.PI) / 180);
const cos = (deg) => Math.cos((deg * Math.PI) / 180);
const [inner, outer] = [T / 2 + G, T / 2 + G + W]; // the layer of the links and cheeks, on both sides
const across = (id, group, op, [x, z], d, y) => ({ id, type: 'cylinder', op, ...(group && { group }), axis: '+Y', at: [x, -y, z], d, h: 2 * y });
const sideways = (id, group, x, z) => both.map((side) => box(`${id}_${side + 1}`, group, 'add', x, span(side * inner, side * outer), z));

function leverPress(S, slotted) {
  const a = Math.max(slotted ? S / (2 * Math.tan((25 * Math.PI) / 180)) : S, 3 * F);
  const A = (slotted ? Math.atan(S / (2 * a)) : Math.asin(S / (2 * a))) * (180 / Math.PI);
  const e = slotted ? 0 : (a * (1 - cos(A))) / 2;
  const L = slotted ? 0 : Math.max(0.4 * a, 1.35 * (2 * F + G));
  const [K, H, X] = [Math.max(4 * F, slotted ? S : S / 2), 4 * a, a - e];
  const drop = Math.sqrt(L * L - e * e);
  const under = slotted ? 2 * F + G + W : F; // how far the ram's wide top reaches below its pin
  const reach = under + 4 * G + S + K; // from the ram's pin to its plate
  const Z = Math.max(H * sin(A) + F + 30, drop + S / 2 + reach + 20);
  const pinAt = Z - drop;
  const top = pinAt - S / 2 - under - 2 * G;
  const lean = (Math.atan2(e, drop) * 180) / Math.PI;
  const half = F + G + W;
  return made({
    features: [
      box('base', '', 'add', [-F - 10, X + 40], [-30, 30], [0, 8]),
      box('column', '', 'add', [-F, F], [-outer, outer], [7, Z]),
      across('cheek_ends', '', 'add', [0, Z], 2 * F, outer),
      box('lever_room', '', 'cut', [-F - 1, F + 1], [-inner, inner], [Z - 2 * F - G, Z + F + 1]),
      across('pivot', '', 'add', [0, Z], D, outer),
      box('guide', '', 'add', [0, X + half], [-outer, outer], [top - K, top]),
      box('guide_hole', '', 'cut', [X - F - G, X + F + G], [-inner, inner], [top - K - 1, top + 1]),
      box('lever_bar', 'lever', 'add', [0, H], [-T / 2, T / 2], [Z - F, Z + F]),
      across('lever_end', 'lever', 'add', [0, Z], 2 * F, T / 2),
      across('pivot_hole', 'lever', 'cut', [0, Z], D + 2 * G, T),
      box('ram_bar', 'ram', 'add', [X - F, X + F], [-T / 2, T / 2], [pinAt - reach - 1, slotted ? pinAt - 2 * F - G : pinAt]),
      box('plate', 'ram', 'add', [X - F - 4, X + F + 4], [-15, 15], [pinAt - reach - 6, pinAt - reach]),
      ...(slotted ? [
        box('slot', 'lever', 'cut', [a - D / 2 - G, a / cos(A) + D / 2 + G], [-T, T], [Z - D / 2 - G, Z + D / 2 + G]),
        ...sideways('prong', 'ram', [X - F, X + F], [Z - under, Z + F]),
        box('fork', 'ram', 'add', [X - F, X + F], [-outer, outer], [Z - under, Z - 2 * F - G]),
        across('ram_pin', 'ram', 'add', [X, Z], D, outer),
      ] : [
        across('links_hole', 'lever', 'cut', [a, Z], D + 2 * G, T),
        across('ram_end', 'ram', 'add', [X, pinAt], 2 * F, T / 2),
        across('ram_hole', 'ram', 'cut', [X, pinAt], D + 2 * G, T),
        ...sideways('link', 'links', [a - F, a + F], [Z - L, Z]).map((f) => ({ ...f, rot: { axis: 'Y', deg: lean, about: [a, 0, Z] } })),
        ...[[a, Z], [X, pinAt]].flatMap((at, i) => [
          across(`link_ends_${i}`, 'links', 'add', at, 2 * F, outer),
          across(`link_room_${i}`, 'links', 'cut', at, 2 * F + 1, inner),
        ]),
        ...[[a, Z], [X, pinAt]].map((at, i) => across(`link_pin_${i}`, 'links', 'add', at, D, outer)),
      ]),
    ],
    joints: [
      { id: 'lever_turn', group: 'lever', type: 'hinge', axis: '+Y', at: [0, 0, Z], min: -A, max: A },
      ...(slotted ? [] : [{ id: 'links_turn', group: 'links', on: 'lever', type: 'hinge', axis: '+Y', at: [a, 0, Z], min: -90, max: 90 }]),
      { id: 'ram_slide', group: 'ram', type: 'slide', axis: '-Z', min: -S, max: S },
    ],
    ties: [{ id: 'ram_pin_tie', groups: [slotted ? 'lever' : 'links', 'ram'], at: [X, 0, pinAt], ...(slotted && { along: 'X' }) }],
  });
}

function nutcracker(N) {
  const g = 0.4 * N;
  const n = Math.max(1.5 * (N - g), 3 * F);
  const [H, begin, open] = [4 * n, F + g + G, (Math.asin((N - g) / n) * 180) / Math.PI + 3];
  const arm = (group, z) => box(`${group || 'lower'}_bar`, group, 'add', [begin, H], [-outer, outer], z);
  return made({
    features: [
      arm('', [-g / 2 - 10, -g / 2]),
      ...sideways('ear', '', [0, begin + 1], [-g / 2 - 10, 0]),
      across('ear_ends', '', 'add', [0, 0], 2 * F, outer),
      box('tongue_room', '', 'cut', [-F - 1, begin], [-inner, inner], [-F - 11, F + 1]),
      across('pin', '', 'add', [0, 0], D, outer),
      arm('upper_arm', [g / 2, g / 2 + 10]),
      box('tongue', 'upper_arm', 'add', [0, begin + 1], [-T / 2, T / 2], [0, g / 2 + 10]),
      across('tongue_end', 'upper_arm', 'add', [0, 0], 2 * F, T / 2),
      across('tongue_hole', 'upper_arm', 'cut', [0, 0], D + 2 * G, T),
    ],
    joints: [{ id: 'arm_turn', group: 'upper_arm', type: 'hinge', axis: '-Y', at: [0, 0, 0], min: 0, max: open }],
  });
}

test.slow('machine_lever_press_built_as_told_pushes_its_ram_the_wanted_stroke', async () => {
  for (const [S, slotted] of [[20], [90], [20, true], [60, true]]) {
    const result = await machineCheck(leverPress(S, slotted), [{ stroke: S }]);
    assert.deepEqual(failed(result), [], `${S} mm${slotted ? ' with a slot' : ''}: ${describe(result)}`);
    assert.match(result.lines.find((l) => l.joint === 'lever_turn').reason, /^goes from -/); // it is the one that is driven
  }
  const part = leverPress(90);
  part.features.find((f) => f.id === 'lever_room').depth -= 2 * F; // open on top only, so the lever hits the column
  part.features.find((f) => f.id === 'lever_room').at[2] += 2 * F;
  assert.notDeepEqual(failed(await machineCheck(part)), []);
});

test.slow('machine_nutcracker_built_as_told_opens_for_its_nut', async () => {
  for (const N of [25, 40]) {
    const result = await machineCheck(nutcracker(N));
    assert.deepEqual(failed(result), [], `${N} mm: ${describe(result)}`);
  }
});

// Every size follows from M, S and P as the entry says, with the shafts along X and the pin along Z.
function differential() {
  const [M, S, P] = [2, 16, 10];
  const tips = (teeth, partner) => (M * teeth) / 2 + 1.3 * M * Math.hypot(1, teeth / partner);
  const [x, z, A, B, thick, wide] = [(M * P) / 2, (M * S) / 2, tips(P, S) + 0.5, tips(S, P) + 0.5, 2 * M, 0.5 * M * S];
  const [shaft, pin, tube, wall] = [0.2 * M * S, 0.2 * M * P, 0.2 * M * S + 5, A + thick + 0.5];
  const under = -Math.hypot(B + thick, wide / 2) - 1;
  const box = (id, group, op, [x1, x2], y, [z1, z2]) => ({ id, type: 'extrude', op, ...(group && { group }), at: [(x1 + x2) / 2, 0, z1], depth: z2 - z1, shape: { kind: 'rect', w: x2 - x1, h: y } });
  const rod = (id, group, op, axis, from, to, d) => ({ id, type: 'cylinder', op, ...(group && { group }), axis, at: axis[1] === 'X' ? [from, 0, 0] : [0, 0, from], d, h: Math.abs(to - from) });
  const gear = (id, group, axis, at, teeth, partner, more) => ({ id, type: 'gear', op: 'add', group, axis, at, teeth, partner, module: M, h: 0.35 * Math.hypot(...at), bore: 0, ...more });
  const sides = [['left', -1, '-X', '+X'], ['right', 1, '+X', '-X']];
  const planets = [['upper', 1, '+Z', '-Z'], ['lower', -1, '-Z', '+Z']];
  return made({
    features: [
      box('base', '', 'add', [-wall - 5, wall + 5], 30, [under - 4, under]),
      ...sides.flatMap(([side, k, out]) => [
        box(`${side}_wall`, '', 'add', [k * wall, k * (wall + 5)].toSorted((a, b) => a - b), 30, [under - 1, 12]),
        rod(`${side}_bearing`, '', 'cut', out, k * (wall - 1), k * (wall + 6), tube + 0.4),
      ]),
      box('frame', 'carrier', 'add', [-A - thick, A + thick], wide, [-B - thick, B + thick]),
      box('opening', 'carrier', 'cut', [-A, A], wide + 2, [-B, B]),
      ...sides.map(([side, k, out]) => rod(`${side}_tube`, 'carrier', 'add', out, k * (A + 1), k * (wall + 5), tube)),
      ...sides.map(([side, k, out]) => rod(`${side}_bore`, 'carrier', 'cut', out, k * (A - 1), k * (wall + 6), shaft + 0.4)),
      rod('cross_pin', 'carrier', 'add', '+Z', -B - thick, B + thick, pin),
      ...sides.flatMap(([side, k, out, inwards]) => [
        gear(`${side}_gear`, side, inwards, [k * x, 0, 0], S, P, { turn: 90 + 180 / S }),
        rod(`${side}_collar`, side, 'add', out, k * (x - 1), k * (A - 0.3), (M * S) / 2),
        rod(`${side}_shaft`, side, 'add', out, k * (x - 1), k * (wall + 16), shaft),
        rod(`${side}_wheel`, side, 'add', out, k * (wall + 6), k * (wall + 14), 50),
      ]),
      ...planets.flatMap(([planet, k, out, inwards]) => [
        gear(`${planet}_gear`, planet, inwards, [0, 0, k * z], P, S),
        rod(`${planet}_collar`, planet, 'add', out, k * (z - 1), k * (B - 0.3), (M * P) / 2),
        rod(`${planet}_bore`, planet, 'cut', out, 0, k * B, pin + 0.4),
      ]),
    ],
    joints: [
      ...['carrier', 'left', 'right'].map((group) => ({ id: `${group}_turn`, group, type: 'hinge', axis: '+X', at: [0, 0, 0], min: -360, max: 360 })),
      ...planets.map(([group, , axis]) => ({ id: `${group}_turn`, group, on: 'carrier', type: 'hinge', axis, at: [0, 0, 0], min: (-360 * S) / P, max: (360 * S) / P })),
    ],
    ties: [
      { id: 'half', joints: ['left_turn', 'right_turn', 'carrier_turn'], ratios: [0.5, 0.5] },
      ...planets.map(([planet]) => ({ id: `${planet}_mesh`, joints: ['left_turn', 'right_turn', `${planet}_turn`], ratios: [S / P / 2, -S / P / 2] })),
    ],
  });
}

test.slow('machine_scotch_yoke_built_as_told_goes_twice_the_distance_of_its_pin', async () => {
  const part = scotchYoke();
  const result = await machineCheck(part, [{ stroke: 2 * R }]);
  assert.deepEqual(failed(result), []);
  assert.match(result.lines.find((l) => l.joint === 'crank_turn').reason, /^goes from 0 to 360 degrees/); // it is the one that is driven
  part.features.find((f) => f.id === 'slot').shape.h -= 6;
  assert.notDeepEqual(failed(await machineCheck(part)), []);
});

test.slow('machine_quick_return_built_as_told_swings_its_lever_and_pushes_its_ram', async () => {
  for (const [C, L] of [[2 * R, 2 * R + R + 2 * F], [3 * R, 3 * R + R + 2 * F]]) {
    const result = await machineCheck(quickReturn(C, L), [{ stroke: (2 * L * R) / C }]);
    assert.deepEqual(failed(result), [], `C = ${C}`);
    assert.match(result.lines.find((l) => l.joint === 'crank_turn').reason, /^goes from 0 to 360 degrees/);
  }
  const part = quickReturn(2 * R, 3 * R + 2 * F);
  part.features.find((f) => f.id === 'crank_pin').h += 6; // into the layer of the ram
  assert.ok(failed(await machineCheck(part)).includes('no groups run through each other'));
});

test('machine_differential_built_as_told_shares_the_turn_of_its_carrier', () => {
  const mechanism = mechanismOf(differential());
  const rest = Object.fromEntries(mechanism.joints.map((j) => [j.id, 0]));
  const goes = (values, id, to, held) => {
    const moved = drive(mechanism, values, id, to, held);
    assert.equal(moved.stuck, null, id);
    return moved.values;
  };
  const stands = (values, wanted) => Object.entries(wanted).forEach(([id, to]) => assert.ok(Math.abs(values[`${id}_turn`] - to) < 0.01, `${id} is at ${values[`${id}_turn`]}, not ${to}`));
  stands(goes(rest, 'carrier_turn', 90), { left: 90, right: 90, upper: 0, lower: 0 });
  stands(goes(goes(rest, 'left_turn', 90), 'right_turn', 90), { left: 90, carrier: 90, upper: 0, lower: 0 });
  stands(goes(rest, 'carrier_turn', 90, ['right_turn']), { left: 180, right: 0, upper: 144, lower: 144 });
  stands(goes(rest, 'right_turn', 90), { left: 0, carrier: 45, upper: -72, lower: -72 });
  stands(goes(rest, 'upper_turn', 144), { left: 90, right: -90, carrier: 0, lower: 144 });
});

test.slow('machine_differential_built_as_told_turns_without_running_into_itself', async () => {
  const result = await machineCheck(differential(), [{ joints: 5 }, { ratio: 2 }]);
  assert.deepEqual(failed(result), [], describe(result));
});

// Three stages, fully out 300 long, with T = 2, G = 0.3, H = 1, E = 8 and V = 36.
const [STAGES, LONGEST, WALL, GAP, STEP, OUT, OVERLAP] = [3, 300, 2, 0.3, 1, 8, 36];
const STAGE = (LONGEST + (STAGES - 1) * OVERLAP) / STAGES;
const TRAVEL = STAGE - OUT - OVERLAP;
function telescope({ square = false, tied = false } = {}) {
  const [collar, ring] = [20, OVERLAP - 20.5];
  const group = (k) => (k ? `stage_${k}` : '');
  const features = [];
  for (let k = 0; k < STAGES; k++) {
    const foot = k * OUT;
    const mouth = foot + STAGE;
    const wide = 30 - 2 * k * (WALL + STEP + GAP);
    const bore = wide - 2 * WALL;
    const piece = (id, op, d, from, to) => features.push({
      id: `${id}_${k}`, op, ...(k && { group: group(k) }), at: [0, 0, from],
      ...(square ? { type: 'extrude', depth: to - from, shape: { kind: 'rect', w: d, h: d } } : { type: 'cylinder', d, h: to - from }),
    });
    piece('tube', 'add', wide, foot, mouth);
    if (k) piece('ring', 'add', wide + 2 * STEP, foot, foot + ring);
    if (k === STAGES - 1) continue;
    piece('bore', 'cut', bore, foot - 1, mouth - collar);
    piece('mouth', 'cut', bore - 2 * STEP, foot - 1, mouth + 1);
    features.push({ id: `screw_${k}`, type: 'cylinder', op: 'add', ...(k && { group: group(k) }), axis: '+X', at: [bore / 2 - STEP + 0.2, 0, mouth - 4], d: 5, h: 12 });
  }
  const slide = (k) => ({ id: `slide_${k}`, group: group(k), ...(k > 1 && { on: group(k - 1) }), type: 'slide', axis: '+Z', min: tied && k > 1 ? -200 : 0, max: tied && k > 1 ? 200 : TRAVEL });
  return made({ features, joints: [slide(1), slide(2)], ties: tied ? [{ id: 'together', joints: ['slide_1', 'slide_2'], ratio: 1 }] : [] });
}

test.slow('machine_telescoping_pole_built_as_told_goes_all_the_way_out_and_stays_together', async () => {
  for (const square of [false, true]) {
    assert.deepEqual(failed(await machineCheck(telescope({ square }))), []); // each pulled by hand
    assert.deepEqual(failed(await machineCheck(telescope({ square, tied: true }), [{ stroke: TRAVEL }])), []); // all at once
  }

  const { joints } = mechanismOf(telescope());
  const out = Object.fromEntries(joints.map((j) => [j.id, j.max]));
  const height = (k, z) => (k ? pointAt(joints, out, `stage_${k}`, [0, 0, z])[2] : z);
  for (let k = 1; k < STAGES; k++) assert.ok(Math.abs(height(k - 1, (k - 1) * OUT + STAGE) - height(k, k * OUT) - OVERLAP) < 1e-6, `stage ${k}`);
  assert.ok(Math.abs(height(STAGES - 1, (STAGES - 1) * OUT + STAGE) - LONGEST) < 1e-6);

  const far = telescope();
  for (const j of far.joints) j.max += 5; // the ring at the foot meets the collar
  assert.deepEqual(failed(await machineCheck(far)), ['slide_1 hits nothing on its way', 'slide_2 hits nothing on its way']);
});

test.slow('machine_engine_goes_twice_its_throw_with_no_fixed_ratio', async () => {
  const result = await machineCheck(said('engine'), [{ stroke: 28 }, { ratio: 1 }]);
  assert.deepEqual(failed(result), ['wanted: ratio 1']); // the rod goes around with the crank, but not evenly
  assert.match(describe(result), /^Model engine\npassed {2}every step is built/);
  assert.ok(!result.lines.some((l) => l.check === 'gears that are tied fit each other')); // its only tie is a pin between two groups
});

test('machine_that_hits_something_or_runs_through_it_fails', async () => {
  const hit = await machineCheck(made({ features: [block('base', '', [0, 0, 0], 100), block('wall', '', [35, 0, 10]), block('cart', 'slider', [0, 0, 10.5])], joints: [slider] }));
  assert.deepEqual(failed(hit), ['push hits nothing on its way']);
  assert.match(hit.lines.find((l) => !l.passed).reason, /runs into the fixed body at 25/);
  const sunk = await machineCheck(made({ features: [block('base', '', [0, 0, 0], 100), block('cart', 'slider', [0, 0, 5])], joints: [slider] }));
  assert.ok(failed(sunk).includes('no groups run through each other'));
});

test('machine_piece_that_sticks_out_through_the_wall_of_another_group_runs_through_it', async () => {
  const shell = { ...block('shell', '', [0, 0, 0], 40), depth: 30, shape: { kind: 'rect', w: 40, h: 40 }, hollow: { t: 2, open: '+Z' } };
  const result = await machineCheck(made({ features: [shell, block('bar', 'slider', [15, 0, 10], 30)], joints: [{ ...slider, max: 5 }] }));
  assert.match(result.lines.find((l) => l.check === 'no groups run through each other').reason, /sticks out through the wall/);
});

test.slow('machine_joint_that_is_stopped_short_or_cannot_be_worked_out_fails', async () => {
  const short = said('gears');
  Object.assign(short.joints.find((j) => j.id === 'big_turn'), { min: -90, max: 90 });
  const stopped = await machineCheck(short);
  assert.deepEqual(failed(stopped), ['small_turn reaches both its ends']);
  assert.match(stopped.lines.find((l) => !l.passed).reason, /because big_turn is at its end/);
  const lost = said('gears');
  lost.ties[0].joints[1] = 'gone';
  assert.equal(failed(await machineCheck(lost, [{ ratio: 2 }])).length, 5); // both lines of both joints, and what is wanted
});

test('machine_without_joints_or_with_a_step_that_fails_does_not_pass', async () => {
  assert.deepEqual(failed(await machineCheck(made({ features: [block('base', '', [0, 0, 0])] }))), ['it moves']);
  const mount = { id: 'mount', type: 'fixed', group: 'motor', on: 'slider' };
  assert.deepEqual(failed(await machineCheck(made({ features: [block('base', '', [0, 0, 0]), block('motor', 'motor', [30, 0, 0])], joints: [mount] }))), ['every joint is carried by a piece that exists', 'it moves']); // there is no slider
  const part = made({ features: [block('base', '', [0, 0, 0], 100), block('cart', 'slider', [0, 0, 10.5]), block('knob', 'slider', [0, 0, 20.5])], joints: [slider] });
  assert.equal((await machineCheck(part)).passed, true);
  part.features[2].depth = 'no_such_size';
  assert.deepEqual(failed(await machineCheck(part)), ['every step is built']);
});

test('machine_with_an_arm_in_the_air_fails_until_a_post_holds_it', async () => {
  const plate = { ...block('base', '', [0, 0, 0], 100), depth: 5 };
  const arm = block('beam', 'arm', [0, 0, 40], 60);
  const joints = [{ id: 'swing', group: 'arm', axis: '+Z', at: [0, 0, 0], min: -90, max: 90 }];
  const hanging = await machineCheck(made({ features: [plate, arm], joints }));
  assert.deepEqual(failed(hanging), ['nothing floats in the air']);
  assert.match(hanging.lines.find((l) => !l.passed).reason, /"arm" floats 35 mm away from the fixed body/);
  const post = { ...block('post', '', [0, 0, 5]), depth: 34.5 };
  const peg = { id: 'peg', type: 'cylinder', at: [0, 0, 39], d: 6, h: 11 };
  const bore = { id: 'bore', type: 'hole', group: 'arm', axis: '-Z', at: [0, 0, 50], d: 6.4, depth: 'through' };
  assert.deepEqual(failed(await machineCheck(made({ features: [plate, post, peg, arm, bore], joints }))), []);
});

test('machine_with_a_bar_that_only_lies_on_its_plate_fails_until_a_peg_holds_it', async () => {
  const check = 'is held on its pivot';
  const plate = { ...block('plate', '', [0, 0, 0], 40), depth: 5 };
  const bar = { ...block('bar', 'bar', [20, 0, 5.2], 60), depth: 5 };
  const joints = [{ id: 'bar_turn', group: 'bar', axis: '+Z', at: [0, 0, 0], min: 0, max: 90 }];
  const lying = await machineCheck(made({ features: [plate, bar], joints }));
  assert.deepEqual(failed(lying), [`bar_turn ${check}`]);
  assert.equal(lying.passed, false);
  assert.match(lying.lines.find((l) => l.check === check).reason, /^nothing holds "bar" on its pivot "bar_turn"/);
  assert.match(describe(lying), /^FAILED {2}bar_turn is held on its pivot +nothing holds "bar"/m);

  const peg = { id: 'peg', type: 'cylinder', at: [0, 0, 5], d: 6, h: 8 };
  const bore = { id: 'bore', type: 'hole', group: 'bar', axis: '-Z', at: [0, 0, 10.2], d: 6.4, depth: 'through' };
  const held = await machineCheck(made({ features: [plate, bar, peg, bore], joints }));
  assert.deepEqual(failed(held), [], describe(held));
  assert.equal(held.lines.find((l) => l.check === check).joint, 'bar_turn');

  const mount = { id: 'mount', type: 'fixed', group: 'clip', on: 'cart' };
  const sliding = await machineCheck(made({ features: [plate, block('cart', 'cart', [0, 0, 5.2]), block('clip', 'clip', [0, 0, 15.2])], joints: [{ ...slider, group: 'cart' }, mount] }));
  assert.ok(!sliding.lines.some((l) => l.check === check), 'only a hinge has a pivot');
});

test('machine_with_a_pin_as_wide_as_its_hole_fails_until_the_hole_is_wider', async () => {
  const check = 'moving pieces have room';
  const arm = (d) => made({
    features: [
      { ...block('base', '', [0, 0, 0], 40), depth: 5 }, { id: 'pin', type: 'cylinder', at: [0, 0, 5], d: 8, h: 12 },
      { ...block('bar', 'arm', [20, 0, 5.5], 60), depth: 8, shape: { kind: 'rect', w: 60, h: 16 } },
      { id: 'bore', type: 'hole', group: 'arm', axis: '-Z', at: [0, 0, 13.5], d, depth: 'through' },
    ],
    joints: [{ id: 'arm_turn', group: 'arm', axis: '+Z', at: [0, 0, 0], min: 0, max: 90 }],
  });
  const jammed = await machineCheck(arm(8));
  assert.deepEqual(failed(jammed), [check]);
  assert.match(jammed.lines.find((l) => l.check === check).reason, /pin of the fixed body, 8 mm across, has no room to turn in the hole of "arm", 8 mm across/);
  assert.match(describe(jammed), /^FAILED {2}moving pieces have room +the round pin/m);
  const free = await machineCheck(arm(8.3));
  assert.deepEqual(failed(free), [], describe(free));
  assert.equal(free.lines.find((l) => l.check === check).passed, true);
});

const wheel = (group, teeth, x, turn = 0) => ({ id: `${group}_gear`, type: 'gear', group, at: [x, 0, 5.5], teeth, module: 2, h: 8, turn });
const geared = (ratio, reach = 360) => made({
  features: [{ ...block('base', '', [0, 0, 0], 100), depth: 5 }, wheel('small', 12, 0), wheel('big', 24, 36, 187.5)],
  joints: [['small', 0], ['big', 36]].map(([group, x]) => ({ id: `${group}_turn`, group, axis: '+Z', at: [x, 0, 0], min: -reach, max: reach })),
  ties: ratio ? [{ id: 'mesh', joints: ['small_turn', 'big_turn'], ratio }] : [],
});

test('machine_with_tied_gears_fails_when_their_ratio_is_not_that_of_their_teeth', async () => {
  const check = 'gears that are tied fit each other';
  const line = async (ratio) => (await machineCheck(geared(ratio))).lines.find((l) => l.check === check);
  const wrong = await line(-1);
  assert.equal(wrong.passed, false);
  assert.match(wrong.reason, /ratio of -1 but 12 and 24 teeth turn at -0\.5/);
  assert.equal((await line(-0.5)).passed, true);
  assert.equal(await line(), undefined); // nothing is tied
});

// Each part is right with the first value and wrong with the second.
const turning = (group, at, more) => ({ id: `${group}_turn`, group, axis: '+Z', at, min: -90, max: 90, ...more });
const sliding = (group, axis) => ({ id: `${group}_slide`, group, type: 'slide', axis, min: -5, max: 5 });
const tied = (a, b, ratio) => [{ id: 'drive', joints: [a, b], ratio }];
const thread = (group, more) => ({ id: `${group}_thread`, type: 'thread', group, axis: '+Z', at: [0, 0, 10], d: 20, pitch: 2, h: 20, depth: 1, ...more });
const FITS = [
  ['belts turn their pulleys at the right ratio', [0.5, 2], /ratio of 2 but the belt in "band" .* at 0\.5$/, (ratio) => ({
    features: [
      { id: 'a_disc', type: 'cylinder', group: 'a', at: [0, 0, 0], d: 20, h: 8 },
      { id: 'b_disc', type: 'cylinder', group: 'b', at: [80, 0, 0], d: 40, h: 8 },
      { id: 'band', type: 'extrude', group: 'band', depth: 6, shape: { kind: 'belt', around: [{ c: [0, 0], d: 20 }, { c: [80, 0], d: 40 }], t: 2 } },
    ],
    joints: [turning('a', [0, 0, 0]), turning('b', [80, 0, 0])],
    ties: tied('a_turn', 'b_turn', ratio),
  })],
  ['racks fit their gears', [(Math.PI * 40) / 360, 3], /ratio of 3 but 20 teeth of module 2 need 0\.3491 mm per degree$/, (ratio) => ({
    features: [
      { id: 'wheel', type: 'gear', group: 'pinion', at: [0, 20, 0], teeth: 20, module: 2, h: 8, bore: 5 },
      { id: 'bar', type: 'extrude', group: 'rack', at: [0, 0, 0], depth: 8, shape: { kind: 'rack', teeth: 11, module: 2, h: 8 } },
    ],
    joints: [turning('pinion', [0, 20, 0]), sliding('rack', '+X')],
    ties: tied('pinion_turn', 'rack_slide', ratio),
  })],
  ['ring gears fit the gears inside', [10, 11], /11 mm from the axis of ring gear "ring" but the teeth mesh at 10 mm$/, (apart) => ({
    features: [
      { id: 'ring', type: 'gear', at: [0, 0, 0], teeth: 30, module: 1, h: 8, od: 42, inside: true },
      { id: 'sun_gear', type: 'gear', group: 'sun', at: [0, 0, 0], teeth: 10, module: 1, h: 8, bore: 3 },
      { id: 'planet_gear', type: 'gear', group: 'planet', at: [apart, 0, 0], teeth: 10, module: 1, h: 8, bore: 3 },
    ],
    joints: [turning('sun', [0, 0, 0]), turning('planet', [apart, 0, 0])],
    ties: tied('sun_turn', 'planet_turn', -1),
  })],
  ['screws move as their thread does', ['-2/360', -0.1], /36 mm for each turn, .* pitch of 2 mm: send "ratio":"-2\/360"$/, (ratio) => ({
    features: [thread('screw'), thread('nut', { op: 'cut', gap: 0.3 })],
    joints: [turning('screw', [0, 0, 0]), sliding('nut', '+Z')],
    ties: tied('screw_turn', 'nut_slide', ratio),
  })],
];

for (const [check, [right, wrong], reason, partWith] of FITS) {
  test(`machine_fails_unless_${check.replaceAll(' ', '_')}`, async () => {
    const line = async (value, more) => (await machineCheck(made({ ...partWith(value), ...more }))).lines.find((l) => l.check === check);
    assert.equal((await line(right)).passed, true);
    const bad = await line(wrong);
    assert.equal(bad.passed, false);
    assert.match(bad.reason, reason);
    assert.equal(await line(right, { ties: [] }), undefined); // nothing is tied
  });
}

test('machine_with_a_screw_that_leaves_its_fixed_nut_fails_without_a_tie', async () => {
  const line = async (h) => (await machineCheck(made({
    features: [thread('screw', { at: [0, 0, 70 - h], h }), thread(undefined, { id: 'nut_thread', op: 'cut', gap: 0.3, at: [0, 0, 60], h: 10 })],
    joints: [turning('screw', [0, 0, 0], { rise: 2, min: 0, max: 10800 })],
  }))).lines.find((l) => l.check === 'screws move as their thread does');
  assert.equal((await line(65)).passed, true);
  const short = await line(50);
  assert.equal(short.passed, false);
  assert.match(short.reason, /15 mm of thread are missing/);
});

test('machine_with_a_joint_on_a_piece_that_is_missing_fails', async () => {
  const check = 'every joint is carried by a piece that exists';
  const features = [block('base', '', [0, 0, 0], 100), block('lower', 'upper', [0, 0, 10]), block('end', 'hand', [0, 0, 20])];
  const line = async (on) => (await machineCheck(made({ features, joints: on ? [turning('upper', [0, 0, 0]), turning('hand', [0, 0, 0], { on })] : [] }))).lines.find((l) => l.check === check);
  assert.equal((await line('upper')).passed, true);
  const wrong = await line('uper');
  assert.equal(wrong.passed, false);
  assert.match(wrong.reason, /^hand_turn: joint "hand_turn" is on "uper", but there is no such piece/);
  assert.equal(await line(), undefined); // it has no joints
});

// A crank of 20, a rod of 80 and a rocker of 40, with the two pivots on the base 80 apart. Discs carry the pins.
function crankAndRocker() {
  const [crank, rod, rocker, apart] = [20, 80, 40, 80];
  const along = (rod ** 2 - rocker ** 2 + (apart - crank) ** 2) / (2 * (apart - crank));
  const pin = [crank + along, Math.sqrt(rod ** 2 - along ** 2)];
  const disc = (id, x, d) => ({ id, type: 'cylinder', group: id, at: [x, 0, 5.5], d, h: 5 });
  const turn = (group, at, reach, on) => ({ id: `${group}_turn`, group, ...(on && { on }), axis: '+Z', at: [...at, 0], min: -reach, max: reach });
  const part = made({
    features: [
      { ...block('base', '', [40, 0, 0]), depth: 5, shape: { kind: 'rect', w: 180, h: 100 } },
      disc('crank', 0, 48), disc('rocker', apart, 86),
      { id: 'peg', type: 'cylinder', at: [0, 0, 5], d: 8, h: 5.5 },
      { id: 'bore', type: 'hole', group: 'crank', axis: '-Z', at: [0, 0, 10.5], d: 8.4, depth: 'through' },
      { id: 'rod', type: 'extrude', group: 'rod', at: [0, 0, 11], depth: 4, shape: { kind: 'path', start: [crank, -4], to: [[pin[0] + 4, pin[1]], [pin[0] - 4, pin[1] + 4], [crank - 4, 4]] } },
    ],
    joints: [turn('crank', [0, 0], 360), turn('rod', [crank, 0], 720, 'crank'), turn('rocker', [apart, 0], 180)],
    ties: [{ id: 'rod_pin', groups: ['rod', 'rocker'], at: [...pin, 11] }],
  });
  // The rocker is at an end when the crank and the rod lie in one line.
  const [near, far] = [rod - crank, rod + crank].map((reach) => (Math.acos((rocker ** 2 + apart ** 2 - reach ** 2) / (2 * rocker * apart)) * 180) / Math.PI);
  return { part, swing: far - near };
}

test('machine_rocker_swings_as_far_as_its_bars_let_it_and_no_further', async () => {
  const { part, swing } = crankAndRocker();
  const result = await machineCheck(part, [{ swing }, { swing: swing * 1.2 }, { swing: 360 }]);
  assert.deepEqual(failed(result), [`wanted: swing ${swing * 1.2}`, 'wanted: swing 360'], describe(result));
  assert.match(result.lines.find((l) => l.check === `wanted: swing ${swing}`).reason, new RegExp(`rocker_turn swings ${swing.toFixed(1)}\\d* degrees with crank_turn`));
});

test('machine_gears_that_turn_each_other_do_not_swing', async () => {
  for (const reach of [360, 80]) { // more than a whole turn, and less
    const { lines } = await machineCheck(geared(-0.5, reach), [{ swing: reach }]);
    assert.deepEqual([lines.at(-1).passed, lines.at(-1).reason], [false, 'no hinge swings back and forth with another joint']);
  }
});

// The anchor swings 3 degrees to each side for each tooth of the wheel. With `train`, a crank turns the wheel so many times as fast.
const TOOTH = 12;
const escapement = (train) => made({
  params: { pitch: TOOTH, half: 3 },
  features: [
    { ...block('base', '', [0, 0, 0], 200), depth: 5 },
    ...[['wheel', 0], ['anchor', 40], ...(train ? [['crank', -40]] : [])].map(([group, x]) => ({ id: group, type: 'cylinder', group, at: [x, 0, 5.5], d: 20, h: 5 })),
  ],
  joints: [
    turning('wheel', [0, 0, 0], { min: 0, max: 360 * (train ?? 1) }), turning('anchor', [40, 0, 0], { min: -3, max: 3 }),
    ...(train ? [turning('crank', [-40, 0, 0], { min: 0, max: 360 })] : []),
  ],
  ties: [
    { id: 'beat', joints: ['wheel_turn', 'anchor_turn'], follows: [[0, 0], ['pitch/4', 'half'], ['pitch*3/4', '-half'], ['pitch', 0]] },
    ...(train ? [{ id: 'train', joints: ['crank_turn', 'wheel_turn'], ratio: train }] : []),
  ],
});
const swingWith = ({ lines }, by) => Number(lines.find((l) => l.check.startsWith('wanted: swing')).reason.match(new RegExp(`anchor_turn swings ([\\d.]+) degrees with ${by}`))?.[1]);

test('machine_anchor_swings_as_far_as_its_table_says_once_for_each_tooth', async () => {
  const swing = swingWith(await machineCheck(escapement(), [{ swing: 6 }]), 'wheel_turn');
  assert.ok(Math.abs(swing - 6) < 0.1, `swings ${swing}`);
});

test('machine_anchor_swings_as_far_when_a_crank_turns_its_wheel_through_gears', async () => {
  const result = await machineCheck(escapement(60), [{ swing: 6 }, { ratio: 60 }]); // the wheel goes on by whole teeth between two even places
  const swing = swingWith(result, 'crank_turn');
  assert.ok(Math.abs(swing - 6) < 0.1, `swings ${swing}`);
  assert.deepEqual(wanted(result), [true, true], describe(result));
});

test('machine_gear_has_to_fit_the_shaft_of_its_motor', async () => {
  const motor = { id: 'motor', type: 'bought', group: 'motor', part: 'stepper nema17', axis: '+Z', at: [0, 0, 0] };
  const pinion = (bore) => ({ id: 'pinion', type: 'gear', group: 'pinion', at: [0, 0, 8], teeth: 20, module: 1, h: 8, ...(bore && { bore }) });
  const fits = async (...features) => (await machineCheck(made({ features }))).lines.find((l) => l.check === 'gears fit the shaft of their motor');
  const loose = await fits(motor, pinion(6));
  assert.equal(loose.passed, false);
  assert.match(loose.reason, /^pinion: gear "pinion" has a bore of 6 mm but sits on the shaft of "motor", which is 5 mm across, so it spins loose/);
  assert.equal((await fits(motor, pinion(5.2))).passed, true);
  assert.equal(await fits(motor, pinion()), undefined, 'a gear without a bore');
  assert.equal(await fits(pinion(6)), undefined, 'no motor');
  assert.equal(await fits({ ...motor, part: 'bearing 608' }, pinion(6)), undefined, 'a bought part that is no motor');
  assert.equal(await fits({ ...motor, id: 'rod', group: 'rod', part: 'rod 8mm', len: 60 }, pinion(8.2)), undefined, 'a rod is no motor');
});

test('machine_without_a_cam_or_a_motor_has_no_lines_about_them', async () => {
  const { lines } = await machineCheck(made({ features: [block('base', '', [0, 0, 0]), block('push', 'slider', [0, 0, 10.5])], joints: [slider] }));
  assert.deepEqual(lines.filter((l) => /cams|motor/.test(l.check)), []);
});

test('machine_wants_with_a_mistake_are_refused', async () => {
  for (const wants of [[{ rato: 3 }], [{ ratio: 0 }], [{ joints: '5' }], [{}], { ratio: 3 }]) {
    await assert.rejects(machineCheck(said('gears'), wants), /want/);
  }
});

// Drawn from the text of its entry, with the sizes of the example there.
function cycloidalDrive() {
  const { about } = MECHANISMS.find((m) => m.name === 'Cycloidal drive');
  const [, ...example] = about.match(/Example: N = (\d+), R = (\d+), D = (\d+), E = (\d+), G = ([\d.]+)\./).map(Number);
  const sizes = Object.fromEntries(['N', 'R', 'D', 'E', 'G'].map((name, i) => [name, example[i]]));
  const [W, x, y] = [/with W = (.*):$/m, /^x = (.*)$/m, /^y = (.*)$/m].map((line) => about.match(line)[1]);
  const point = (t) => [x, y].map((text) => text.replace(/\bW\b/, W).replace(/\bt\b/g, `(${t})`));
  const rod = (id, group, op, at, d, h, count) => ({
    id, type: 'cylinder', op, ...(group && { group }), axis: '+Z', at, d, h,
    ...(count && { repeat: { circle: { count, axis: 'Z', center: [group === 'disc' ? 'E' : 0, 0, 0] } } }),
  });
  const lobe = { kind: 'path', start: [0, 0], to: [point('0'), { curve: Array.from({ length: 12 }, (_, i) => point(`${30 * (i + 1)}/N`)) }] };
  const part = emptyPart();
  for (const [param, value] of Object.entries(sizes)) applyLine(part, { param, value, unit: param === 'N' ? '' : 'mm', source: 'guess', label: param });
  const lines = {
    feature: [
      rod('cup', '', 'add', [0, 0, 0], '2.6*R', 18.5),
      rod('room', '', 'cut', [0, 0, 4], '2*(R + 2*E - D/2 + 0.5)', 20),
      rod('input_hole', '', 'cut', [0, 0, -1], 10.4, 10),
      rod('ring_pins', '', 'add', ['R', 0, 3], 'D', 9.7, 'N+1'),
      rod('cover', '', 'add', [0, 0, 18.5], '2.6*R', 4),
      rod('output_hole', '', 'cut', [0, 0, 17], 20.4, 10),
      rod('input_shaft', 'input', 'add', [0, 0, -10], 10, 14.5),
      rod('eccentric', 'input', 'add', ['E', 0, 4.4], '0.5*R', 8.1),
      { id: 'lobes', type: 'extrude', group: 'disc', at: ['E', 0, 4.5], depth: 8, shape: lobe, repeat: { circle: { count: 'N', axis: 'Z', center: ['E', 0, 0] } } },
      rod('disc_bore', 'disc', 'cut', ['E', 0, 0], '0.5*R + 2*G', 20),
      rod('disc_holes', 'disc', 'cut', ['E + 0.575*R', 0, 0], '6 + 2*E + 2*G', 20, 6),
      rod('plate', 'output', 'add', [0, 0, 13], '1.5*R', 5),
      rod('output_pins', 'output', 'add', ['0.575*R', 0, 4.5], 6, 9, 6),
      rod('output_shaft', 'output', 'add', [0, 0, 17], 20, 16),
    ],
    joint: [
      { id: 'input_turn', group: 'input', axis: '+Z', at: [0, 0, 0], min: 0, max: 360 },
      { id: 'disc_turn', group: 'disc', on: 'input', axis: '+Z', at: ['E', 0, 0], min: '-360*(N+1)', max: 0 },
      { id: 'output_turn', group: 'output', axis: '+Z', at: [0, 0, 0], min: -360, max: 0 },
    ],
    tie: [
      { id: 'roll', joints: ['input_turn', 'disc_turn'], ratio: about.match(/input to disc, ratio "(.*?)"/)[1] },
      { id: 'reduction', joints: ['input_turn', 'output_turn'], ratio: about.match(/Input to output, ratio "(.*?)"/)[1] },
    ],
  };
  for (const [kind, all] of Object.entries(lines)) for (const line of all) assert.equal(applyLine(part, { [kind]: line }).kind, kind);
  return part;
}

test.slow('machine_cycloidal_drive_built_as_told_turns_at_10_and_its_disc_hits_no_pin', async () => {
  const part = cycloidalDrive();
  const result = await machineCheck(part, [{ ratio: 10 }, { joints: 3 }]);
  assert.deepEqual(failed(result), [], describe(result));
  assert.match(result.lines.find((l) => l.joint === 'input_turn').reason, /^goes from 0 to 360 degrees/);
  assert.match(result.lines.find((l) => l.check === 'wanted: ratio 10').reason, /input_turn and output_turn/);
  part.ties.find((t) => t.id === 'roll').ratio = '-(N-1)/N';
  assert.ok(failed(await machineCheck(part)).includes('disc_turn hits nothing on its way'), 'a disc that turns at a wrong ratio runs into the pins');
});

// Drawn from the text of its entry, with the sizes of the example there. `turned` is how far the middle dial is out of line.
function combinationLock(turned = 0) {
  const { about } = MECHANISMS.find((m) => m.name === 'Combination lock');
  const sizes = Object.fromEntries([...about.match(/^Example: (.*)\.$/m)[1].matchAll(/(\w) = ([\d.]+)/g)].map(([, name, value]) => [name, Number(value)]));
  const { N, L, G, E, D, R, A, K, B, W, T, P, S } = sizes;
  for (const [told, right] of [[T, (L - 2 * E - (N + 1) * G) / N], [P, T + G], [S, P - G - B]]) assert.ok(Math.abs(told - right) < 1e-9, `${told} is ${right}`);
  const rod = (id, group, op, from, to, d) => ({ id, type: 'cylinder', op, ...(group && { group }), axis: '+X', at: [from, 0, 0], d, h: to - from });
  const across = (w) => [-w / 2, w / 2];
  const rail = -D / 2 - 1;
  const dials = Array.from({ length: N }, (_, k) => ({ group: `dial_${k + 1}`, x: E + G + k * P, out: k === 1 ? turned : 0 }));
  return made({
    features: [
      ...[[0, E], [L - E, L]].map((x, i) => box(`plate_${i + 1}`, '', 'add', x, across(D), [rail - 5, D / 2])),
      box('rail', '', 'add', [0, L], across(0.4 * D), [rail - 5, rail]),
      rod('tube', '', 'add', E - 1, L - E + 1, A),
      rod('tube_bore', '', 'cut', -1, L + 1, R + 2 * G),
      box('slot', '', 'cut', [E, L - E], across(W + 2 * G), [0, A / 2 + 1]),
      ...dials.flatMap(({ group, x, out }) => [
        rod(`${group}_ring`, group, 'add', x, x + T, D),
        rod(`${group}_bore`, group, 'cut', x - 1, x + T + 1, A + 2 * G),
        rod(`${group}_space`, group, 'cut', x - 1, x + B + G, 2 * (K + G)),
        { ...box(`${group}_gap`, group, 'cut', [x + B, x + T + 1], across(W + 1), [0, K + G]), rot: { axis: 'X', deg: out, about: [x, 0, 0] } },
      ]),
      rod('rod', 'bar', 'add', -S, L + G + 1, R),
      rod('knob', 'bar', 'add', L + G, L + G + 6, 0.3 * L),
      ...dials.map(({ x }, k) => box(`tooth_${k + 1}`, 'bar', 'add', [x, x + B], across(W), [0, K])),
    ],
    joints: [
      ...dials.map(({ group }) => ({ id: `${group}_turn`, group, axis: '+X', at: [0, 0, 0], min: 0, max: 360 })),
      { id: 'bar_slide', group: 'bar', type: 'slide', axis: '+X', min: 0, max: S },
    ],
  });
}

test.slow('machine_combination_lock_built_as_told_opens_only_with_all_its_dials_in_line', async () => {
  const open = await machineCheck(combinationLock(), [{ joints: 4 }]);
  assert.deepEqual(failed(open), [], describe(open));
  const reach = (id) => open.lines.find((l) => l.joint === id).reason;
  for (const k of [1, 2, 3]) assert.match(reach(`dial_${k}_turn`), /^goes from 0 to 360 degrees/);
  assert.match(reach('bar_slide'), /^goes from 0 to 10\.6 mm/);
  for (const turned of [36, 180]) { // one number off, and the other way round
    const locked = await machineCheck(combinationLock(turned));
    assert.deepEqual(failed(locked), ['bar_slide hits nothing on its way'], describe(locked));
    assert.match(locked.lines.find((l) => !l.passed).reason, /runs into the dial 2 at 0\.5 mm/);
  }
});


// Drawn from the text of its entry, with the sizes of the example there. `slips` is how much deeper each cut is than its key pin was made for.
function lockWithKey(slips = [0, 0, 0, 0]) {
  const { about } = MECHANISMS.find((m) => m.name === 'Lock with a key');
  const example = about.match(/^Example in mm: (.*)\.$/m)[1];
  const sizes = Object.fromEntries([...example.matchAll(/([A-Z]) = ([\d.]+)/g)].map(([, name, value]) => [name, Number(value)]));
  const cuts = example.match(/cuts (.*)$/)[1].split(', ').map(Number);
  const { R, G, D, S, K, H, C } = sizes;
  const lengthOf = about.match(/Length of a key pin = (.*?)\. /)[1];
  const [, axis, min, max] = about.match(/hinge on its axis, "(.*?)", (\d+) to (\d+)/);
  const [, bolted] = about.match(/slide along "\+X", from "(.*?)" to 0/);
  const [stroke, side] = [-evaluate(bolted, sizes), C * Math.cos(Math.PI / 4)];
  const [deep, thick, hole] = [36, 0.6 * D, D + 2 * G];
  const roof = R + G + 1.5 * D + 2 * D;
  const back = deep + G + 3; // of the disc
  const [near, far] = [back + G, back + G + 5]; // the bolt
  const inSlot = [side - D / 2 - G, C + D / 2 + G];
  const bar = [inSlot[0] - 3, inSlot[1] + 3];
  const rod = (id, group, op, d, [y1, y2], [x, z] = [0, 0]) => ({ id, type: 'cylinder', op, ...(group && { group }), axis: '+Y', at: [x, y1, z], d, h: y2 - y1 });
  const pins = cuts.map((cut, i) => ({ i, y: 6 + i * S, floor: K - cut - slips[i], long: evaluate(lengthOf, { ...sizes, cut }), slip: slips[i] }));
  const flat = D / 2 + G;
  const [first, last] = [pins[0], pins.at(-1)];
  const under = K - Math.max(...cuts) - 1; // the floor of the pin holes
  const tip = last.y + flat + last.floor - under + 0.5;
  const edge = [ // the cuts, seen from the side, with slopes of 45 degrees that meet between two of them
    [first.y - flat - (K - first.floor), K],
    ...pins.flatMap(({ y, floor }, i) => {
      const rise = i + 1 < pins.length && (pins[i + 1].floor - floor + S - 2 * flat) / 2;
      return [[y - flat, floor], [y + flat, floor], ...(rise > 0 ? [[y + flat + rise, floor + rise]] : [])];
    }),
    [tip, under - 0.5],
  ];
  const part = made({
    features: [
      box('block', '', 'add', [-0.2 * sizes.L, 0.2 * sizes.L], [0, deep], [-15, roof + 3]),
      box('case', '', 'add', [-32, 22], [deep, far + G + 3], [-15, 15]),
      rod('bore', '', 'cut', 2 * (R + G), [-1, deep + 1]),
      box('room', '', 'cut', [-R - 4, R + 4], [deep, far + G], [-R - 4, R + 4]),
      box('channel', '', 'cut', [-30, 23], [near - G, far + G], [bar[0] - G, bar[1] + G]),
      ...pins.map(({ i, y }) => post(`driver_hole_${i}`, '', 'cut', [0, y], hole, [0, roof])),
      ...pins.flatMap(({ i, y, slip }) => {
        const low = R + G - slip;
        return [
          post(`driver_${i}`, '', 'add', [0, y], D, [low, low + 1.5 * D]),
          { id: `spring_${i}`, type: 'spring', axis: '+Z', at: [0, y, low + 1.5 * D - 0.4], d: 0.9 * D, wire: 0.8, h: 2 * D + slip + 0.8, turns: 5 },
        ];
      }),
      rod('plug_body', 'plug', 'add', 2 * R, [-G - 2, deep + G]),
      rod('rim', 'plug', 'add', 2 * (R + 2), [-G - 2, -G]),
      rod('disc', 'plug', 'add', 2 * (R + 2), [deep + G, back]),
      rod('crank_pin', 'plug', 'add', D, [back - 1, far], [side, side]),
      box('key_slot', 'plug', 'cut', [-thick / 2 - G, thick / 2 + G], [-3, tip + 1], [K - H - G, K + G]),
      ...pins.map(({ i, y }) => post(`pin_hole_${i}`, 'plug', 'cut', [0, y], hole, [under, R + 1])),
      { id: 'blade', type: 'extrude', group: 'plug', axis: '+X', at: [-thick / 2, 0, 0], depth: thick, shape: { kind: 'path', start: [-G - 2, K - H], to: [[-G - 2, K], ...edge, [tip, K - H]] } },
      box('bow', 'plug', 'add', [-thick / 2, thick / 2], [-G - 20, -G - 2], [-10, 10]),
      ...pins.map(({ i, y, floor, long }) => post(`key_pin_${i}`, 'plug', 'add', [0, y], D, [floor, floor + long])),
      box('bar', 'bolt', 'add', [-20, 22 + stroke], [near, far], bar),
      box('bolt_slot', 'bolt', 'cut', [side - D / 2 - G, side + D / 2 + G], [near - 1, far + 1], inSlot),
    ],
    joints: [
      { id: 'plug_turn', group: 'plug', axis, at: [0, 0, 0], min: Number(min), max: Number(max) },
      { id: 'bolt_slide', group: 'bolt', type: 'slide', axis: '+X', min: -stroke, max: 0 },
    ],
    ties: [{ id: 'crank', groups: ['bolt', 'plug'], at: [side, near, side], along: 'Z' }],
  });
  return { part, stroke };
}

test.slow('machine_lock_with_a_key_built_as_told_draws_its_bolt_and_a_wrong_cut_stops_it', async () => {
  const { part, stroke } = lockWithKey();
  const result = await machineCheck(part, [{ stroke }]);
  assert.deepEqual(failed(result), [], describe(result));
  assert.match(result.lines.find((l) => l.joint === 'plug_turn').reason, /^goes from 0 to 90 degrees/);
  assert.match(result.lines.at(-1).reason, /bolt_slide goes 8\.49 mm with plug_turn/);
  // One cut 1 mm too deep drops its driver pin into the plug, one 1 mm too shallow lifts its key pin into the housing.
  for (const slips of [[0, 1, 0, 0], [0, 0, -1, 0]]) {
    const wrong = await machineCheck(lockWithKey(slips).part);
    assert.deepEqual(failed(wrong).filter((l) => l.startsWith('plug_turn')), ['plug_turn hits nothing on its way'], describe(wrong));
    assert.ok(!failed(wrong).includes('no groups run through each other'), describe(wrong)); // it fits until it is turned
  }
});
