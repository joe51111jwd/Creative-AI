// "How far does the piston move" and "what is the stroke": the real way of a piece that a tie moves.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { followed } from '../src/linkage.js';
import { applyLine, clone, emptyPart, howFarAsked, howFarSaid, plainWords } from '../src/model.js';
import { wayOf } from '../src/stroke.js';

const linkage = (name) => JSON.parse(readFileSync(new URL(`./linkages/${name}.json`, import.meta.url), 'utf8'));
const hinge = (group, more) => ({ id: `${group}_joint`, group, axis: '+Y', at: [0, 0, 0], min: -360, max: 360, ...more });
const slide = (group, more) => ({ id: `${group}_joint`, type: 'slide', group, axis: '+X', min: -500, max: 500, ...more });
const tie = (from, to, how) => ({ id: `${from}_${to}`, joints: [`${from}_joint`, `${to}_joint`], ...how });
function partOf(joints, ties) {
  const part = emptyPart();
  const lines = [...joints.map(({ group }) => ({ feature: { id: `${group}_body`, group, type: 'cylinder', d: 5, h: 5 } })), ...joints.map((joint) => ({ joint })), ...ties.map((one) => ({ tie: one }))];
  for (const line of lines) assert.notEqual(applyLine(part, line).kind, 'error', JSON.stringify(line));
  return part;
}
// What the page answers, or null when the words go to Claude. The part stays as it was.
const answers = (part, unit = 'mm') => (words) => {
  const before = clone(part);
  const asked = howFarAsked(plainWords(words), part);
  const said = asked && howFarSaid(asked, part, unit, wayOf(part, asked.joint.id));
  assert.deepEqual(part, before, words);
  return said;
};

// A crank of 20 mm with a rod of 80 mm. `first` are joints and ties that come before the crank.
const engine = (joints = [], ties = []) => partOf(
  [...joints, hinge('crank'), hinge('rod', { on: 'crank', at: [20, 0, 0] }), slide('piston')],
  [...ties, { id: 'wrist', groups: ['rod', 'piston'], at: [100, 0, 0] }],
);
const lift = (more) => partOf([hinge('cam'), slide('lift', { axis: '+Z' }), ...more], [tie('cam', 'lift', { follows: [[0, 0], [90, 0], [200, 12.5], [360, 0]] })]);
const STROKE = 'The piston moves 40 mm back and forth when the crank turns.';

test('a crank and piston give the stroke, in the unit in use', () => {
  const said = answers(engine());
  for (const words of ['How far does the piston move?', 'how far can the piston go', 'how far does the piston travel', 'What is the stroke of the piston?', "what's the stroke", 'what is the stroke', 'how long is the stroke', 'how long is the stroke of the piston', 'tell me the stroke of the piston', "what is the piston's stroke", 'what is the piston stroke']) assert.equal(said(words), STROKE, words);
  assert.equal(answers(engine(), 'in')('what is the stroke of the piston'), 'The piston moves 1.575 in back and forth when the crank turns.');
  assert.equal(said('how far is the piston out'), `${STROKE} It is at 0 mm now.`);
  assert.equal(said('how far does the crank turn'), 'The crank goes all the way round. It is at 0 degrees now.');
  for (const words of ['what is the stroke of the crank', 'what is the stroke of the lid', 'what is the stroke of the piston and make it longer', 'what stroke should the piston have']) assert.equal(said(words), null, words);
});

test('a slide tied by a table gives its lowest to its highest place', () => {
  assert.equal(answers(lift([]))('how far does the lift rise'), 'The lift moves 12.5 mm back and forth when the cam turns.');
  assert.equal(answers(lift([]), 'in')('what is the stroke'), 'The lift moves 0.492 in back and forth when the cam turns.');
});

test('a rocker swings in degrees, also in inches, and a slide can drive', () => {
  const rocker = partOf([hinge('crank'), hinge('rocker')], [tie('crank', 'rocker', { follows: [[0, -20], [150, 40], [360, -20]] })]);
  for (const unit of ['mm', 'in']) assert.equal(answers(rocker, unit)('how far does the rocker swing'), 'The rocker swings 60 degrees back and forth when the crank turns.');
  const lever = partOf([slide('rod', { min: 0, max: 30 }), hinge('lever')], [tie('rod', 'lever', { ratio: 2 })]);
  assert.equal(answers(lever)('how far does the lever turn'), 'The lever swings 60 degrees back and forth when the rod slides.');
});

test('gears before or beside the crank do not change the stroke', () => {
  const beside = engine();
  for (const line of [{ feature: { id: 'fan_body', group: 'fan', type: 'cylinder', d: 5, h: 5 } }, { joint: hinge('fan') }, { tie: tie('crank', 'fan', { ratio: 0.37 }) }]) applyLine(beside, line);
  assert.equal(answers(beside)('what is the stroke'), STROKE);
  const cam = partOf([hinge('motor', { min: -3600, max: 3600 }), hinge('cam'), slide('pusher')], [tie('motor', 'cam', { ratio: -0.25 }), tie('cam', 'pusher', { follows: [[0, 0], [180, 40], [360, 0]] })]);
  assert.equal(answers(cam)('what is the stroke'), 'The pusher moves 40 mm back and forth when the motor turns.');
});

test('a table a hair before its start stands where it starts', () => {
  for (const x of [-3e-29, 0, 3e-29, 360]) assert.ok(Math.abs(followed([[0, 0], [180, 40], [360, 0]], x).value) < 1e-9, x);
});

test('a screw gives the whole way of its nut, not that of one turn', () => {
  assert.equal(answers(linkage('linear-stage'))('how far does the carriage move'), 'The carriage moves 158 mm back and forth when the screw turns.');
  assert.equal(answers(linkage('rack-gear'))('how far does the rack move'), 'The rack moves 59.3 mm back and forth when the gear turns.');
});

test('an order that was set to play does not shorten the stroke', () => {
  assert.equal(answers({ ...engine(), motion: { moves: [{ joint: 'crank_joint', to: 30, s: 1 }] } })('what is the stroke'), STROKE);
});

test('without a way of its own the answer stays as it was', () => {
  const along = (name, unit) => `The ${name} moves along with another piece. It is at 0 ${unit} now.`;
  for (const ratio of [0.5, 0.2, -1]) assert.equal(answers(partOf([hinge('crank'), hinge('gear')], [tie('crank', 'gear', { ratio })]))('how far does the gear turn'), along('gear', 'degrees'), ratio);
  assert.equal(answers(partOf([hinge('wheel'), slide('rack')], [tie('wheel', 'rack', { ratio: 0.1 })]))('how far does the rack move'), along('rack', 'mm'), 'a wheel without an end');
  const two = partOf([slide('left', { min: 0, max: 10 }), slide('right', { min: 0, max: 10 }), slide('bar')], [{ id: 'sum', joints: ['left_joint', 'right_joint', 'bar_joint'], ratios: [0.5, 0.5] }]);
  assert.equal(answers(two)('how far does the bar move'), along('bar', 'mm'), 'two things move it');
});

test('a piece that nothing else moves keeps its own ends, and "the stroke" alone needs one tied slide', () => {
  const said = answers(partOf([slide('drawer', { min: 0, max: 80 }), hinge('lid', { min: 0, max: 90 })], []));
  assert.equal(said('what is the stroke of the drawer'), 'The drawer goes to 80 mm. It is at 0 mm now.');
  assert.equal(said('what is the stroke'), null);
  assert.equal(said('what is the stroke of the lid'), null);
  assert.equal(answers(linkage('xy-table'))('what is the stroke'), null);
});
