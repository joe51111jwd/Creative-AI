// Whether a machine works when it is moved, on machines that Claude made from words and on faults put into them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, machineCheck } from '../scripts/machine-check.mjs';
import { applyLine, emptyPart } from '../src/model.js';
import { test } from './part.js';

const said = (name) => JSON.parse(readFileSync(new URL(`./linkages/${name}.json`, import.meta.url), 'utf8'));
const failed = ({ lines }) => lines.filter((l) => !l.passed).map(({ check, joint }) => [joint, check].filter(Boolean).join(' '));
const wanted = ({ lines }) => lines.filter((l) => l.check.startsWith('wanted')).map((l) => l.passed);

function made({ features, joints = [], ties = [] }) {
  const part = emptyPart();
  for (const [kind, lines] of Object.entries({ feature: features, joint: joints, tie: ties })) {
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
  for (const id of ['plate_slide', 'screw_turn']) assert.equal(result.lines.filter((l) => l.joint === id).length, 2);
  assert.deepEqual(wanted(result), [true, false]); // the slide's own limit of 70 is more than the screw gives it
});

// These two are written by hand after their entries in src/mechanisms.js.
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

test.slow('machine_engine_goes_twice_its_throw_with_no_fixed_ratio', async () => {
  const result = await machineCheck(said('engine'), [{ stroke: 28 }, { ratio: 1 }]);
  assert.deepEqual(failed(result), ['wanted: ratio 1']); // the rod goes around with the crank, but not evenly
  assert.match(describe(result), /^Model engine\npassed {2}every step is built/);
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
  const part = made({ features: [block('base', '', [0, 0, 0], 100), block('cart', 'slider', [0, 0, 10.5]), block('knob', 'slider', [0, 0, 20.5])], joints: [slider] });
  assert.equal((await machineCheck(part)).passed, true);
  part.features[2].depth = 'no_such_size';
  assert.deepEqual(failed(await machineCheck(part)), ['every step is built']);
});

test('machine_wants_with_a_mistake_are_refused', async () => {
  for (const wants of [[{ rato: 3 }], [{ ratio: 0 }], [{ joints: '5' }], [{}], { ratio: 3 }]) {
    await assert.rejects(machineCheck(said('gears'), wants), /want/);
  }
});
