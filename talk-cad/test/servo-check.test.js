// What the build report says of a servo whose shaft stands beside the hinge it should turn.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { movementProblems } from '../src/engine.js';
import { servoProblems } from '../src/servo-check.js';

const servo = (at, more) => ({ id: 'motor', type: 'bought', group: 'motor', part: 'servo micro', axis: '-Y', at, ...more });
const hinge = (group, at, more) => ({ id: `${group}_turn`, group, axis: '-Y', at, min: -90, max: 90, now: 0, ...more });
const bar = (group, at, more) => ({ id: `${group}_bar`, type: 'extrude', group, at, depth: 20, shape: { kind: 'rect', w: 100, h: 20 }, ...more });
const gear = (at, more) => ({ id: 'pinion', type: 'gear', group: 'motor', axis: '-Y', at, teeth: 12, module: 1, h: 6, ...more });
const base = { id: 'base', type: 'extrude', at: [0, 60, -60], depth: 60, shape: { kind: 'rect', w: 60, h: 60 } };
const fixed = (group, on) => ({ id: `${group}_fixed`, type: 'fixed', group, on });

const machine = (motor, { turn, extra = [], joints = [], ties, params = {} } = {}) => ({ params, features: [base, bar('arm', [50, 0, -10]), motor, ...extra], joints: [hinge('arm', [0, 0, 0], turn), ...joints], ties });
const quiet = (part, why) => assert.deepEqual(servoProblems(part), [], why);
function one(part, text, id = 'motor') {
  const problems = servoProblems(part);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.deepEqual([problems[0].id, problems[0].level], [id, 'warning']);
  assert.match(problems[0].text, text);
}

test('a servo beside its hinge tells how far, which way and where to put it', () => {
  one(machine(servo([0, 14, 4])), /^servo "motor" cannot turn joint "arm_turn", as its shaft is 4 mm beside its pivot line, toward \+Z: send "at":\[0,14,0\] for "motor"/);
  one(machine(servo([-3, 14, 4])), /is 5 mm beside its pivot line, 3 mm toward -X and 4 mm toward \+Z: send "at":\[0,14,0\]/);
  assert.equal(movementProblems(machine(servo([0, 14, 4]))).filter(({ text }) => text.startsWith('servo "motor" cannot turn')).length, 1);
});

test('on the line, far off, at a right angle, no servo or off gives nothing', () => {
  for (const z of [0, 0.5, 15.5, 40]) quiet(machine(servo([0, 14, z])), `${z}`);
  for (const z of [0.6, 15]) one(machine(servo([0, 14, z])), /"at":\[0,14,0\]/);
  quiet(machine(servo([0, 14, 4], { axis: '+X' })));
  quiet(machine(servo([0, 14, 4], { part: 'stepper nema17' })));
  quiet(machine(servo([0, 14, 4], { off: true })));
  quiet(machine(servo([0, 14, 4], { op: 'cut' })));
});

test('either piece of the hinge may carry it, also through fixed joints, but no other', () => {
  const holder = bar('holder', [0, 20, 0]);
  one(machine(servo([0, 14, 4]), { joints: [fixed('motor', 'arm')] }), /"arm_turn"/);
  one(machine(servo([0, 14, 4]), { extra: [holder], joints: [fixed('motor', 'holder'), fixed('holder', 'arm')] }), /"arm_turn"/);
  quiet(machine(servo([0, 14, 4]), { extra: [holder], joints: [fixed('motor', 'holder'), hinge('holder', [90, 0, 90], { on: 'arm', axis: '+X' })] }));
});

test('a servo that drives another hinge gives nothing, and of two it is about the nearest', () => {
  const lid = (z) => ({ extra: [bar('lid', [50, 0, z])], joints: [hinge('lid', [0, 0, z])] });
  quiet(machine(servo([0, 14, 10]), lid(10)));
  one(machine(servo([0, 14, 6]), lid(10)), /"lid_turn", as .* 4 mm .* toward -Z: send "at":\[0,14,10\]/);
});

test('something on its shaft may turn the hinge', () => {
  quiet(machine(servo([0, 14, 12]), { extra: [gear([0, 10, 12])] }), 'a gear');
  one(machine(servo([0, 14, 12]), { extra: [gear([0, 10, 0], { group: 'arm' })] }), /"arm_turn"/); // on the hinge, not on the shaft
  quiet(machine(servo([0, 14, 12]), { extra: [servo([0, 10, 12], { id: 'wheel', part: 'pulley GT2-20 5mm' })] }), 'a pulley');
  one(machine(servo([0, 14, 12]), { extra: [servo([0, 6, 12], { id: 'horn', part: 'horn micro' })] }), /"arm_turn"/);
  const crank = (group) => bar(group, [20, 5, 2], { id: 'crank', shape: { kind: 'rect', w: 50, h: 8 } });
  quiet(machine(servo([0, 14, 12]), { extra: [crank('motor')] }), 'a crank');
  one(machine(servo([0, 14, 12]), { extra: [crank('arm')] }), /"arm_turn"/);
});

test('a tie to the hinge may turn it, and one further out does not', () => {
  const rod = { extra: [bar('link', [50, 0, 50]), bar('tip', [100, 0, 0])], joints: [hinge('link', [0, 0, 50]), hinge('tip', [100, 0, 0], { on: 'arm' })] };
  const tied = (tie) => machine(servo([0, 14, 4]), { ...rod, ties: [{ id: 't', ...tie }] });
  quiet(tied({ joints: ['link_turn', 'arm_turn'], ratio: 1 }));
  quiet(tied({ groups: ['link', 'arm'], at: [100, 0, 0] }));
  quiet(tied({ groups: ['link', 'tip'], at: [100, 0, 50] }), 'a loop by way of another piece');
  one(tied({ groups: ['tip', 'arm'], at: [100, 0, 50] }), /"arm_turn"/);
});

test('the place to send fits how the servo is written', () => {
  const params = { deep: { label: 'x', value: 14, unit: 'mm', source: 'guess' } };
  one(machine(servo([0, 'deep', 4]), { params }), /"at":\[0,"deep",0\]/);
  one(machine(servo([[0, 14, 200], [0, 14, 4]])), /"at":\[\[0,14,200\],\[0,14,0\]\]/);
  one(machine(servo([0, 14, 4], { repeat: { linear: { step: [0, 0, 100], count: 2 } } })), /: move "motor" by that much/);
  // Turned about the origin, its shaft stands at x = 4 and points along -Y.
  one(machine(servo([0, 14, 4], { rot: { axis: 'Y', deg: 90, about: [0, 0, 0] } })), /4 mm beside its pivot line, toward \+X: send "at":\[0,14,0\]/);
  const twin = { id: 'twin', type: 'copy', group: 'twin', of: 'motor', move: [0, 0, -36] };
  one(machine(servo([0, 14, 40]), { extra: [twin] }), /toward \+Z: send "move":\[0,0,-40\] for "twin"/, 'twin');
  one(machine(servo([0, 14, 4]), { extra: [{ ...twin, move: undefined, mirror: 'Y' }] }), /"at":\[0,14,0\] for "motor"/);
});

test('a hinge that slants or stands upright works too', () => {
  one(machine(servo([4, 0, -20], { axis: '+Z' }), { turn: { axis: '+Z' } }), /4 mm .* toward \+X: send "at":\[0,0,-20\]/);
  one(machine(servo([4, 0, 0], { rot: { axis: 'X', deg: -45 } }), { turn: { axis: [0, -1, 1] } }), /toward \+X: send "at":\[0,0,0\]/);
});

test('the machines that are known to be right give nothing', () => {
  const folder = new URL('./linkages/', import.meta.url);
  for (const name of readdirSync(folder)) {
    const part = JSON.parse(readFileSync(new URL(name, folder)));
    if (part.features) quiet(part, name);
  }
});
