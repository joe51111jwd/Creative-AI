// What the build report says of a motor without screw holes in the piece it is mounted on.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { movementProblems } from '../src/engine.js';
import { mountProblems } from '../src/mount-check.js';

const plate = (more) => ({ id: 'plate', type: 'extrude', at: [0, 0, 0], depth: 5, shape: { kind: 'rect', w: 60, h: 60 }, ...more });
const bore = { id: 'bore', type: 'hole', at: [0, 0, 5], d: 23 };
const motor = (part = 'stepper nema17', more) => ({ id: 'motor', type: 'bought', group: 'motor', part, axis: '+Z', at: [0, 0, 0], ...more });
const seat = (more) => ({ ...motor(), id: 'seat', op: 'cut', group: undefined, gap: 0.2, ...more });
const corner = (more) => ({ id: 'screws', type: 'hole', at: [15.5, 15.5, 5], d: 3.4, repeat: [{ mirror: 'X' }, { mirror: 'Y' }], ...more });
const partOf = (...features) => ({ params: {}, features });

const quiet = (part, why) => assert.deepEqual(mountProblems(part), [], why);
function told(part, why) {
  const problems = mountProblems(part);
  assert.equal(problems.length, 1, why ?? JSON.stringify(problems));
  assert.deepEqual([problems[0].id, problems[0].level], ['motor', 'warning']);
  const { text } = problems[0];
  return { text, step: JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).feature };
}

test('a plate with only a hole for the shaft tells the cut to send, and that cut settles it', () => {
  const part = partOf(plate(), bore, motor());
  const { text, step } = told(part);
  assert.match(text, /^motor "motor" has no screw holes in the piece it is mounted on.*\}$/);
  assert.deepEqual(step, { id: 'motor_seat', type: 'bought', op: 'cut', part: 'stepper nema17', axis: '+Z', at: [0, 0, 0], gap: 0.2 });
  quiet(partOf(...part.features, step));
  assert.equal(movementProblems(part).filter(({ id }) => id === 'motor').length, 1);
});

test('a servo and a gear motor are told of in the same way', () => {
  for (const name of ['servo micro', 'servo standard', 'gearmotor TT', 'gearmotor N20', 'stepper 28BYJ-48', 'stepper nema23', 'stepper nema34', 'flange motor 60mm']) {
    for (const axis of ['+X', '-X', '-Y', '-Z']) {
      const features = [plate({ shape: { kind: 'rect', w: 120, h: 120 } }), bore, motor(name, { axis, at: [3, 4, 5], rot: { axis: 'Z', deg: 30 } })];
      const { step } = told(partOf(...features), `${name} ${axis}`);
      quiet(partOf(...features, step), `${name} ${axis}`);
    }
  }
  const drilled = (at) => partOf(plate(), motor('gearmotor TT'), { id: 'screws', type: 'hole', at, d: 3.4 });
  quiet(drilled([[-20.6, -8.75, 5], [-20.6, 8.75, 5]]));
  told(drilled([[20.6, -8.75, 5], [20.6, 8.75, 5]]), 'the wrong way round');
});

test('screw holes drawn by hand count, however they are drawn', () => {
  quiet(partOf(plate(), bore, motor(), corner()));
  quiet(partOf(plate(), motor(), corner({ type: 'cylinder', op: 'cut', axis: '+Z', at: [15.5, 15.5, 0], h: 5 })));
  const spots = [[15.5, 15.5], [-15.5, 15.5], [15.5, -15.5], [-15.5, -15.5]];
  quiet(partOf(plate({ shape: { kind: 'rect', w: 60, h: 60, holes: spots.map((c) => ({ kind: 'circle', d: 3.4, c })) } }), motor()), 'in the outline');
  const [first, ...also] = spots.map((c) => ({ kind: 'slot', len: 9, w: 3.4, c: [c[0] + 2, c[1]] }));
  quiet(partOf(plate(), motor(), { id: 'slots', type: 'extrude', op: 'cut', at: [0, 0, 0], depth: 5, shape: { ...first, also } }), 'slots to tighten a belt');
  quiet(partOf(plate(), motor(), { id: 'm3', type: 'bought', op: 'cut', part: 'screw M3', len: 8, at: spots.map((c) => [...c, 5]) }), 'cut with the screws');
  told(partOf(plate(), motor(), corner({ repeat: undefined })), 'only one');
  told(partOf(plate(), motor(), corner({ at: [13, 13, 5] })), 'nema14 holes');
  told(partOf(plate(), motor(), corner({ at: [15.5, 15.5, 90], depth: 5 })), 'far along the axis');
});

test('the cut goes into the piece that the motor is fastened to', () => {
  const grouped = (...more) => ({ ...partOf(plate({ group: 'arm' }), motor(), ...more), joints: [{ id: 'mount', type: 'fixed', group: 'motor', on: 'arm' }] });
  assert.equal(told(grouped()).step.group, 'arm');
  quiet(grouped(seat({ group: 'arm' })));
  told(grouped(seat({ group: 'motor' })), 'cut into the motor itself');
  assert.match(told({ ...grouped(), joints: [] }).text, /with the "group" of the piece that holds it$/);
  assert.match(told(partOf(plate(), motor(undefined, { group: undefined }))).text, /give the motor a "group" of its own$/);
  assert.equal(told(partOf(plate(), motor(), { ...bore, id: 'motor_seat' })).step.id, 'motor_seat_2');
});

test('each motor needs its own holes, also one of two on the same line', () => {
  const two = motor(undefined, { at: [[0, 0, 0], [100, 0, 0]] });
  told(partOf(plate(), two, seat()));
  quiet(partOf(plate(), two, seat({ at: two.at })));
  told(partOf(plate(), motor(), seat({ at: [0, 0, 100] })), 'the seat of another one behind it');
  quiet(partOf(plate({ group: 'left' }), seat({ group: 'left', at: [-50, 0, 0] }), { id: 'right', type: 'copy', group: 'right', of: 'left', mirror: 'X' }, motor(undefined, { at: [50, 0, 0] })), 'in a mirrored piece');
});

test('only bought pieces, a hidden piece and unknown sizes give nothing', () => {
  quiet(partOf(motor(), { id: 'p', type: 'bought', group: 'p', part: 'pulley GT2-20 5mm', at: [0, 0, 12] }));
  quiet(partOf(plate(), motor(undefined, { off: true })));
  quiet(partOf(plate({ off: true }), seat({ off: true }), motor(), plate({ id: 'other', group: 'other' })));
  told(partOf(plate(), seat({ off: true }), motor()), 'only the cut is off');
  quiet(partOf(plate(), motor(undefined, { at: ['nothing', 0, 0] })));
  quiet(partOf(plate(), motor(), corner({ d: 3, at: ['nothing', 0, 0] })));
  quiet(partOf(plate(), motor('stepper nema99')));
});

test('the example in the prompt gives nothing, and is told without its cut', () => {
  const prompt = readFileSync(new URL('../src/prompt.js', import.meta.url), 'utf8');
  const lines = prompt.split('\n');
  const start = lines.findIndex((line) => line.startsWith('{"feature":{"id":"plate"') && line.includes('"axis":"-Y"'));
  const end = lines.findIndex((line, i) => i > start && !line.startsWith('{'));
  const sent = lines.slice(start, end).map((line) => JSON.parse(line));
  const part = { ...partOf(...sent.flatMap(({ feature }) => feature ?? [])), joints: sent.flatMap(({ joint }) => joint ?? []) };
  assert.ok(part.features.some((f) => f.id === 'motor_seat'));
  quiet(part);
  told({ ...part, features: part.features.filter((f) => f.id !== 'motor_seat') });
});

test('the opening for a reducer has several bolt circles, and none of them holds a motor that is not on it', () => {
  const opening = { id: 'opening', type: 'bought', op: 'cut', part: 'harmonic reducer CSG-17', axis: '+Z', at: [0, 0, 0], gap: 0.2 };
  const wide = plate({ shape: { kind: 'rect', w: 120, h: 120 } });
  told(partOf(wide, opening, motor()));
  quiet(partOf(wide, opening, motor(), seat()));
});
