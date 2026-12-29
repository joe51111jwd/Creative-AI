// What moves by itself to show how a part works, and one full round of it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { mechanismOf } from '../src/linkage.js';
import { plainWords, workingJoints } from '../src/model.js';
import { driversOf, groupsPlayed, orderOf, poseBefore, roundOf, slidersOf, valuesAt } from '../src/motion.js';

const near = (a, b, off = 0.01) => assert.ok(Math.abs(a - b) < off, `${a} is not ${b}`);
const said = (name) => JSON.parse(readFileSync(new URL(`./linkages/${name}.json`, import.meta.url), 'utf8'));
const hinge = (group, more) => ({ id: group, group, axis: '-Y', at: [0, 0, 0], min: 0, max: 90, now: 0, ...more });
const slide = (group, more) => ({ id: group, type: 'slide', group, axis: '+X', min: 0, max: 30, now: 0, ...more });
const partOf = (joints, ties) => ({ name: 'Part', params: {}, features: joints.map((j) => ({ id: `${j.group}_body`, type: 'extrude', group: j.group })), joints, ties });
const names = (part) => driversOf(part).map((j) => j.id);
const range = (list) => [Math.min(...list), Math.max(...list)];

// The round, after checking what holds for every one.
function round(part, groups) {
  const { seconds, moments } = roundOf(part, groups);
  const joints = part.joints;
  assert.equal(moments[0].t, 0);
  assert.equal(moments.at(-1).t, seconds);
  moments.forEach(({ t, values }, i) => {
    assert.deepEqual(Object.keys(values).sort(), joints.map((j) => j.id).sort());
    for (const j of joints) {
      assert.ok(values[j.id] >= j.min - 1e-6 && values[j.id] <= j.max + 1e-6, `${j.id} at ${values[j.id]}`);
      if (i && j.type !== 'slide') assert.ok(Math.abs(values[j.id] - moments[i - 1].values[j.id]) < 180, `${j.id} jumps`);
    }
    if (i) assert.ok(t > moments[i - 1].t);
  });
  for (const j of joints) {
    const off = moments.at(-1).values[j.id] - moments[0].values[j.id];
    near(j.type === 'slide' ? off : off - Math.round(off / 360) * 360, 0, 0.05);
  }
  return { seconds, moments, of: (id) => moments.map(({ values }) => values[id]) };
}

test('motion_engine_is_driven_by_its_crank_and_goes_round', () => {
  const engine = said('engine');
  assert.deepEqual(names(engine), ['crank_turn']);
  const { seconds, of } = round(engine);
  assert.equal(seconds, 3);
  const crank = of('crank_turn');
  assert.deepEqual([crank[0], crank.at(-1)], [0, 360]);
  crank.slice(1).forEach((v, i) => near(v - crank[i], 4, 1e-6));
  const [low, high] = range(of('piston_slide'));
  near(high - low, 28, 0.5); // twice the throw
});

test('motion_gears_are_driven_by_one_and_end_where_they_began', () => {
  const gears = said('gears');
  assert.deepEqual(names(gears), ['small_turn']);
  const { of } = round(gears);
  assert.deepEqual(range(of('small_turn')), [0, 360]);
  near(range(of('big_turn'))[0], -180);
});

test('motion_lamp_goes_to_and_fro', () => {
  const lamp = said('lamp');
  assert.deepEqual(names(lamp), ['lower_hinge']);
  const arm = round(lamp).of('lower_hinge');
  assert.deepEqual([...range(arm), arm[0], arm.at(-1)], [-8, 55, -8, -8]);
});

test('motion_lid_opens_and_closes_calmly', () => {
  const { seconds, of } = round(partOf([hinge('lid')]));
  assert.equal(seconds, 3);
  const lid = of('lid');
  assert.deepEqual([lid[0], lid[45], lid.at(-1)], [0, 90, 0]);
  const steps = lid.slice(1, 46).map((v, i) => v - lid[i]);
  assert.ok(steps[0] < steps[22] / 10 && steps[44] < steps[22] / 10, 'slow at both ends');
});

test('motion_drawer_on_a_door_moves_after_the_door_and_back_before_it', () => {
  const { of } = round(partOf([slide('drawer', { on: 'door' }), hinge('door')]));
  const [door, drawer] = [of('door'), of('drawer')];
  [...range(door), ...range(drawer)].forEach((v, i) => near(v, [0, 90, 0, 30][i], 1e-6));
  assert.ok(drawer.every((v, i) => v < 1e-6 || door[i] > 90 - 1e-6));
});

test('motion_what_went_round_does_not_spin_back', () => {
  const { seconds, of } = round(partOf([hinge('door'), hinge('knob', { on: 'door', min: -360, max: 360 })]));
  assert.equal(seconds, 6);
  const knob = of('knob');
  assert.ok(knob.every((v, i) => !i || v >= knob[i - 1]));
  assert.equal(knob.at(-1), 360);
});

test('motion_turns_round_where_a_linkage_locks', () => {
  // The coupler is 104.4 long and the rocker 40, so the crank cannot go all the way round.
  const free = { min: -360, max: 360 };
  const part = partOf([hinge('crank', free), hinge('coupler', { ...free, on: 'crank', at: [0, 0, 70] }), hinge('rocker', { ...free, at: [100, 0, 0] })], [{ id: 'pin', groups: ['coupler', 'rocker'], at: [100, 0, 40] }]);
  assert.deepEqual(names(part), ['crank']);
  const crank = round(part).of('crank');
  const [low, high] = range(crank);
  assert.ok(low < -5 && high > 5 && high - low < 360, `${low} to ${high}`);
  assert.deepEqual([crank[0], crank.at(-1)], [low, low]);
  assert.ok(high - crank[crank.indexOf(high) - 1] < 1, 'it slows down first');
});

test('motion_set_without_a_driver_gets_one_of_its_own', () => {
  const ring = (joints) => partOf(joints, joints.map((j, i) => ({ id: `t${i}`, joints: [j.id, joints[(i + 1) % joints.length].id], ratio: 1 })));
  const wheel = { min: 0, max: 360 };
  const rack = slide('rack', { max: 400 });
  assert.deepEqual(names(ring([rack, hinge('first', wheel), hinge('second', wheel)])), ['first']);
  assert.deepEqual(names(ring([rack, hinge('arm'), hinge('wheel', wheel)])), ['arm']); // the arm holds the wheel back
  assert.deepEqual(names(ring([slide('a'), slide('b')])), ['a']);
  // A narrow lever and a wheel that move each other: the wheel goes round and the lever a tenth as far.
  const pair = [{ id: 'a', joints: ['lever', 'wheel'], ratio: 10 }, { id: 'b', joints: ['wheel', 'lever'], ratio: 0.1 }];
  assert.deepEqual(names(partOf([hinge('lever'), hinge('wheel', wheel)], pair)), ['wheel']);
});

test('motion_pinned_pair_on_a_door_is_not_driven_by_the_door', () => {
  const part = partOf([hinge('door'), slide('bolt', { on: 'door' }), hinge('knob', { on: 'door', min: -40, max: 40 })], [{ id: 'pin', groups: ['bolt', 'knob'], at: [0, 0, 20], along: '+Z' }]);
  assert.deepEqual(names(part), ['door', 'knob']);
  const { of } = round(part);
  assert.ok(range(of('bolt'))[1] > 10);
});

test('motion_rack_and_fast_gear_come_back', () => {
  const free = { min: -36000, max: 36000 };
  const { of } = round(partOf([hinge('gear', free), slide('rack', { max: 100 }), hinge('pinion', free)], [{ id: 'a', joints: ['gear', 'rack'], ratio: 0.2 }, { id: 'b', joints: ['gear', 'pinion'], ratio: -60 }]));
  near(range(of('rack'))[1], 72);
  near(range(of('pinion'))[0], -21600);
});

test('motion_begins_inside_the_way_of_a_joint', () => {
  assert.deepEqual(range(round(partOf([hinge('flap', { min: 10, max: 40 })])).of('flap')), [10, 40]);
  const pair = partOf([hinge('a'), hinge('b', { min: 20, max: 60 })], [{ id: 'mesh', joints: ['a', 'b'], ratio: 1 }]);
  range(round(pair).of('a')).forEach((v, i) => near(v, [20, 60][i], 0.05));
});

test('motion_begins_at_the_end_nearest_to_how_it_was_modelled', () => {
  for (const [min, max, first, far] of [[-90, 0, 0, -90], [-8, 55, -8, 55], [-60, -20, -20, -60]]) {
    const lid = round(partOf([hinge('lid', { min, max })])).of('lid');
    [lid[0], lid.at(-1)].forEach((v) => near(v, first, 1e-6));
    near(lid[lid.length >> 1], far, 1e-6);
  }
});

test('motion_goes_once_around_from_where_a_full_turn_fits', () => {
  for (const [min, max, first] of [[0, 360, 0], [-3600, 3600, 0], [-180, 180, -180]]) {
    const knob = round(partOf([hinge('knob', { min, max })])).of('knob');
    [knob[0], knob.at(-1)].forEach((v, i) => near(v, [first, first + 360][i], 1e-6));
  }
});

test('motion_finds_the_crank_whatever_the_order_of_the_joints', () => {
  const engine = said('engine');
  assert.deepEqual(names({ ...engine, joints: engine.joints.toReversed() }), ['crank_turn']);
});

test('motion_moves_a_joint_that_only_carries_a_piece', () => {
  const part = partOf([slide('rail'), hinge('arm', { on: 'rail' })]);
  part.features.shift();
  assert.deepEqual(names(part), ['rail', 'arm']);
  range(round(part).of('rail')).forEach((v, i) => near(v, [0, 30][i], 1e-6));
});

test('motion_nothing_to_move_gives_null', () => {
  const lid = partOf([hinge('lid')]);
  assert.equal(roundOf({ ...lid, joints: undefined }), null);
  assert.equal(roundOf({ ...lid, joints: [] }), null);
  assert.equal(roundOf({ ...lid, features: lid.features.map((f) => ({ ...f, off: true })) }), null);
  assert.equal(roundOf(partOf([hinge('lid', { max: 0 })])), null);
  assert.deepEqual(driversOf({ ...lid, joints: [] }), []);
});

const unpack = (moves, joints = [hinge('lid'), slide('tray')], ties) => ({ ...partOf(joints, ties), motion: { id: 'unpack', moves } });
const lidThenTray = [{ joint: 'lid', to: 80, s: 2 }, { joint: 'tray', to: 20, s: 1 }];

test('motion_order_plays_one_after_the_other_and_back_in_reverse', () => {
  const { seconds, moments, of } = round(unpack(lidThenTray));
  near(seconds, 6, 1e-9);
  const at = (t) => valuesAt({ seconds, moments }, t);
  for (const [t, lid, tray] of [[0, 0, 0], [1, 40, 0], [2, 80, 0], [2.5, 80, 10], [3, 80, 20], [3.5, 80, 10], [4, 80, 0], [5, 40, 0]]) {
    near(at(t).lid, lid);
    near(at(t).tray, tray);
  }
  assert.deepEqual(moments.at(-1).values, moments[0].values);
  for (const [id, most] of [['lid', 3], ['tray', 1.2]]) of(id).forEach((v, i, all) => assert.ok(!i || Math.abs(v - all[i - 1]) < most, `${id} jumps`));
  const lid = of('lid');
  assert.ok(lid[1] < 0.1 && 80 - lid[59] < 0.1, 'slow at both ends');
  // The other way round is another order, whatever the order of the joints.
  const other = round(unpack(lidThenTray.toReversed()));
  near(valuesAt(other, 1).tray, 20);
  near(valuesAt(other, 1).lid, 0);
});

test('motion_order_leaves_out_what_is_gone_and_holds_to_the_limits', () => {
  const [lid, tray] = lidThenTray;
  const gone = { joint: 'door', to: 50, s: 3 };
  assert.deepEqual(roundOf(unpack([gone, lid, { together: [gone, tray] }])), roundOf(unpack(lidThenTray)));
  assert.deepEqual(roundOf(unpack([{ ...lid, to: 500 }, { ...tray, to: 99 }])), roundOf(unpack([{ ...lid, to: 90 }, { ...tray, to: 30 }])));
  const hidden = unpack(lidThenTray);
  hidden.features[1].off = true;
  assert.deepEqual(roundOf(hidden), roundOf(unpack([lid])));
});

test('motion_order_without_a_move_is_as_no_order', () => {
  const none = roundOf(partOf([hinge('lid'), slide('tray')]));
  for (const moves of [[], [{ joint: 'door', to: 50, s: 1 }], [{ joint: 'lid', to: 0, s: 1 }]]) assert.deepEqual(roundOf(unpack(moves)), none);
});

test('motion_order_moves_joints_together_each_in_its_own_time', () => {
  const made = round(unpack([{ together: lidThenTray }]));
  near(made.seconds, 4, 1e-9);
  for (const [t, lid, tray] of [[0.5, 11.72, 10], [1, 40, 20], [2, 80, 20], [3, 40, 20], [3.5, 11.72, 10]]) {
    near(valuesAt(made, t).lid, lid);
    near(valuesAt(made, t).tray, tray);
  }
});

test('motion_order_takes_tied_pieces_along_and_slows_down_where_they_stop', () => {
  const ties = [{ id: 'mesh', joints: ['lid', 'tray'], ratio: 0.5 }];
  const { of } = round(unpack([{ joint: 'lid', to: 90, s: 1 }], undefined, ties));
  const [lid, tray] = [of('lid'), of('tray')];
  lid.forEach((v, i) => near(tray[i], v / 2));
  near(range(tray)[1], 30, 0.1); // its end, so the lid stops at 60
  const top = lid.indexOf(range(lid)[1]);
  assert.ok(lid[top] - lid[top - 1] < 0.5);
});

test('motion_plays_one_piece_alone_and_leaves_the_others_where_they_are', () => {
  const box = partOf([hinge('lid', { now: 40 }), slide('drawer', { now: 12 })]);
  const lid = round(box, ['lid']);
  assert.equal(lid.seconds, 3);
  assert.deepEqual(range(lid.of('lid')), [0, 90]);
  assert.deepEqual(range(lid.of('drawer')), [12, 12]);
  const drawer = round(box, ['drawer']);
  assert.deepEqual(range(drawer.of('lid')), [40, 40]);
  near(range(drawer.of('drawer'))[1], 30);
  assert.deepEqual(roundOf(box, ['lid', 'drawer']), roundOf(box));
  assert.equal(roundOf(box, ['handle']), null);
});

test('motion_one_piece_alone_takes_along_what_is_tied_to_it', () => {
  const engine = said('engine');
  const { features, joints } = partOf([hinge('hatch', { now: 25 })]);
  const part = { ...engine, features: [...engine.features, ...features], joints: [...engine.joints, ...joints] };
  for (const { group } of engine.joints) {
    const { of } = round(part, [group]);
    assert.deepEqual(range(of('crank_turn')), [0, 360], group);
    const [low, high] = range(of('piston_slide'));
    near(high - low, 28, 0.5);
    assert.deepEqual(range(of('hatch')), [25, 25]);
  }
  const { of } = round(part, ['hatch']);
  for (const { id, now } of engine.joints) assert.deepEqual(range(of(id)), [now, now], id);
});

test('motion_one_piece_alone_leaves_what_carries_it', () => {
  const { of } = round(partOf([hinge('door', { now: 50 }), slide('drawer', { on: 'door' })]), ['drawer']);
  assert.deepEqual(range(of('door')), [50, 50]);
  near(range(of('drawer'))[1], 30);
});

test('motion_order_of_one_piece_alone_keeps_its_own_moves', () => {
  const [lid, tray] = lidThenTray;
  for (const moves of [lidThenTray, [{ together: lidThenTray }]]) {
    const { seconds, of } = round(unpack(moves, [hinge('lid', { now: 15 }), slide('tray')]), ['tray']);
    near(seconds, 2 * tray.s, 1e-9);
    near(range(of('tray'))[1], tray.to);
    assert.deepEqual(range(of('lid')), [15, 15]);
  }
  near(range(round(unpack([lid]), ['tray']).of('tray'))[1], 30); // it has no move of its own in the order
});

test('motion_pose_before_a_joint_first_moves', () => {
  const before = (id, moves, joints, ties) => {
    const part = unpack(moves, joints, ties);
    return poseBefore(mechanismOf(part), orderOf(part.motion), id);
  };
  const [lid, tray] = lidThenTray;
  const back = { ...lid, to: 0 };
  assert.deepEqual(before('tray', [lid, tray, back, tray]), { lid: 80, tray: 0 }, 'only what comes before its first move');
  assert.deepEqual(before('tray', [lid, { ...tray, to: 0 }, back, tray]), { lid: 0, tray: 0 }, 'a move to where it stands is none');
  for (const [id, moves] of [['lid', [lid, tray]], ['tray', [{ together: [lid, tray] }]], ['tray', [lid]], ['tray', []]]) assert.equal(before(id, moves), undefined);

  const three = [hinge('lid'), slide('tray'), slide('rack')];
  const ties = [{ id: 'gear', joints: ['tray', 'rack'], ratio: 0.5 }];
  assert.deepEqual(before('rack', [lid, tray], three, ties), { lid: 80, tray: 0, rack: 0 }, 'moved by its tie');
  near(before('lid', [tray, lid], three, ties).rack, 10);
});

test('motion_values_between_two_moments_repeat_for_ever', () => {
  const made = { seconds: 2, moments: [{ t: 0, values: { lid: 0 } }, { t: 0.5, values: { lid: 10 } }, { t: 2, values: { lid: 0 } }] };
  for (const [t, lid] of [[0, 0], [0.25, 5], [0.5, 10], [1.25, 5], [2, 0], [2.25, 5], [200.25, 5], [-0.75, 5]]) near(valuesAt(made, t).lid, lid, 1e-9);
});

test('motion_goes_into_the_3d_file', async () => {
  const { writeGLB } = await import('../src/glb.js');
  const engine = said('engine');
  const mesh = { vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], triangles: [0, 1, 2] };
  const file = writeGLB([{ name: 'piston', color: '#cfd6dc', mesh }], mechanismOf(engine), roundOf(engine).moments);
  assert.ok(new TextDecoder().decode(file).includes('"animations"'));
});

test('motion_a_screw_goes_all_its_turns_and_comes_back', () => {
  const { of } = round(partOf([hinge('lid', { axis: '+Z', rise: 4, max: 1080 })]));
  const lid = of('lid');
  assert.deepEqual(range(lid), [0, 1080]);
  near(lid.at(-1), 0);
});

test('motion_a_crank_that_turns_a_screw_takes_it_back', () => {
  const { of } = round(partOf([hinge('crank', { max: 360 }), hinge('screw', { rise: 4, min: -2000, max: 2000 })], [{ id: 'gears', joints: ['crank', 'screw'], ratio: 1 }]));
  assert.deepEqual([of('crank').at(-1), of('screw').at(-1)].map((v) => Math.round(v)), [0, 0]);
});

const sliders = (part) => slidersOf(part).map(({ joint, piece }) => [joint.id, piece]);
const without = (part, ...groups) => ({ ...part, features: part.features.filter((f) => !groups.includes(f.group)) });
const mount = () => without(partOf([hinge('turn', { axis: '+Z' }), hinge('tilt', { on: 'turn' }), hinge('plate', { axis: '+X', on: 'tilt' })]), 'turn', 'tilt');

test('sliders_a_ball_joint_has_one_for_each_way_it_turns', () => {
  const ball = mount();
  assert.deepEqual(sliders(ball), [['turn', 'plate'], ['tilt', 'plate'], ['plate', 'plate']]);
  assert.deepEqual(sliders(ball).map(([id]) => id), names(ball));
  const carrying = { ...ball, joints: [hinge('clamp', { on: 'plate' }), ...ball.joints], features: [{ id: 'clamp_body', type: 'extrude', group: 'clamp' }, ...ball.features] };
  assert.deepEqual(sliders(carrying), [['clamp', 'clamp'], ['turn', 'plate'], ['tilt', 'plate'], ['plate', 'plate']], 'the shade is that of the nearest piece');
  const fastened = { ...ball, joints: ball.joints.map((j) => (j.id === 'plate' ? { id: 'plate', type: 'fixed', group: 'plate', on: 'tilt', min: 0, max: 0, now: 0 } : j)) };
  assert.deepEqual(sliders(fastened), [['turn', 'plate'], ['tilt', 'plate']]);
});

test('sliders_leave_out_a_helper_that_carries_nothing_to_see_or_that_a_tie_moves', () => {
  const ball = mount();
  assert.deepEqual(sliders({ ...ball, features: ball.features.map((f) => ({ ...f, off: true })) }), []);
  assert.deepEqual(sliders({ ...ball, joints: ball.joints.slice(0, 2) }), []);
  const rod = without(partOf(
    [hinge('handle', { axis: '+Z' }), hinge('rod_ball', { axis: '+Z', on: 'handle' }), hinge('rod', { on: 'rod_ball' }), hinge('mirror')],
    [{ id: 'rod_end', groups: ['rod', 'mirror'], at: [60, 0, 0] }],
  ), 'rod_ball');
  assert.deepEqual(sliders(rod), ['handle', 'rod', 'mirror'].map((id) => [id, id]));
});

test('sliders_of_pieces_with_steps_stay_as_they_were', () => {
  const engine = said('engine');
  assert.deepEqual(slidersOf(engine).map(({ joint }) => joint), workingJoints(engine));
  const arm = partOf([hinge('upper'), hinge('lower', { on: 'upper' })]);
  arm.features[0].off = true;
  assert.deepEqual(sliders(arm), [['lower', 'lower']], 'a hidden piece is no helper');
  assert.deepEqual(slidersOf({ features: [] }), []);
});

test('one piece plays when it is asked for by name with words for repeating', () => {
  const played = (said, part) => groupsPlayed(plainWords(said), part);
  const arm = partOf([hinge('upper_arm', { id: 'shoulder' }), hinge('forearm', { id: 'elbow', on: 'upper_arm' })]);
  const box = partOf([hinge('lid', { id: 'lid_hinge' }), slide('drawer')]);
  const engine = partOf([hinge('crank', { min: -360, max: 360 }), hinge('wheel', { min: -360, max: 360 }), slide('piston')]);
  const cases = [
    [arm, 'Swing the shoulder back and forth.', ['upper_arm']],
    [arm, 'Move the elbow back and forth', ['forearm']],
    [arm, 'Can you bend the elbow up and down over and over again, please?', ['forearm']],
    [box, 'Open and close the lid over and over', ['lid']],
    [box, 'Open the lid again and again', ['lid']],
    [box, 'Keep opening and closing the lid', ['lid']],
    [box, 'Slide the drawer in and out', ['drawer']],
    [box, 'Swing the lid and the drawer back and forth', ['lid', 'drawer']],
    [box, 'Show me how the lid opens and closes', ['lid']],
    [box, 'Play only the drawer', ['drawer']],
    [engine, 'Keep turning the crank', ['crank']],
    [engine, 'Keep the wheel spinning', ['wheel']],
    [engine, 'Move the piston up and down', ['piston']],
    [engine, 'Keep moving the piston up and down', ['piston']],
  ];
  for (const [part, said, groups] of cases) assert.deepEqual(played(said, part), groups, said);

  for (const said of ['turn the crank', 'move the piston up', 'keep the crank', 'keep the wheel from spinning', 'keep moving the piston up', 'keep turning the handle', 'it moves the piston up and down']) assert.equal(played(said, engine), null, said);
  for (const said of ['open the lid', 'open and close the lid', 'open the lid again', 'keep the lid closed', 'move the holes up and down a bit', 'move the holes up and down', 'move the lid up and down a bit']) assert.equal(played(said, box), null, said);
});
