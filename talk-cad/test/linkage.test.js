// Pieces that move each other, against what geometry says they must do.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { drive, mechanismOf, pointAt } from '../src/linkage.js';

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

test('drive_pin_in_a_slot_slides_along_it', () => {
  // A crank pin in the upright slot of a slider, which then moves as a pure cosine.
  const yoke = { joints: [hinge('crank', [0, 0, 0]), slide('slider', [1, 0, 0])], ties: [pin('slider', 'crank', [25, 0, 0], { along: [0, 0, 1] })] };
  near(drive(yoke, still(yoke), 'crank', 130).values.slider, 25 * Math.cos((130 * Math.PI) / 180) - 25);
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

test('drive_joints_that_are_not_tied_stay_where_they_are', () => {
  const two = { joints: [...engine.joints, hinge('lid', [0, 50, 0])], ties: engine.ties };
  assert.equal(drive(two, { ...still(two), lid: 35 }, 'crank', 90).values.lid, 35);
});

test('drive_a_whole_turn_is_quick_enough_for_every_frame', () => {
  const start = performance.now();
  drive(engine, still(engine), 'crank', 360);
  assert.ok(performance.now() - start < 500);
});

// Three answers of Claude to one sentence each, as they came.
const said = (name) => mechanismOf(JSON.parse(readFileSync(new URL(`./linkages/${name}.json`, import.meta.url), 'utf8')));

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
