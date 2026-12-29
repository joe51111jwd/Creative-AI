// What the build report says of a servo or a stepper motor that cannot hold up what its hinge carries.
import assert from 'node:assert/strict';
import { finish } from '../src/kernel.js';
import { liftAsked, liftOf, liftSaid, loadProblems } from '../src/load.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

// A link along X of 20 x 20 mm, whose hinge along Y is at its end, in the middle of its height.
const bar = (group, from, long, more) => ({ id: `${group}_bar`, type: 'extrude', group, at: [from + long / 2, 0, -10], depth: 20, shape: { kind: 'rect', w: long, h: 20 }, ...more });
const mass = (from, long) => ({ volume: long * 400, centre: [from + long / 2, 0, 0] });
const servo = (at, more) => ({ id: 'motor', type: 'bought', group: 'motor', part: 'servo micro', axis: '-Y', at, ...more });
const hinge = (group, at, more) => ({ id: `${group}_turn`, group, axis: '-Y', at, min: -90, max: 90, now: 0, ...more });
const base = { id: 'base', type: 'extrude', at: [0, 60, -60], depth: 60, shape: { kind: 'rect', w: 60, h: 60 } };

// One link on one hinge. 200 mm of it weigh 99.2 g, and 9.92 kgf mm is 0.992 kgf cm.
function arm({ long = 200, motor, turn, extra = [], joints = [], masses = {} } = {}) {
  const part = { name: 'x', params: {}, features: [base, bar('arm', 0, long), ...(motor === null ? [] : [servo([0, 14, 0], motor)]), ...extra], joints: [hinge('arm', [0, 0, 0], turn), ...joints] };
  return [part, { arm: mass(0, long), ...masses }];
}
const said = ([part, masses]) => loadProblems(part, () => masses);
const quiet = (made, why) => assert.deepEqual(said(made), [], why);
function needs(made, torque, text = /./) {
  const found = said(made);
  assert.equal(found.length, 1, JSON.stringify(found));
  assert.deepEqual([found[0].id, found[0].level], ['arm_turn', 'warning']);
  const got = Number(/needs up to ([\d.]+) kg cm/.exec(found[0].text)[1]);
  assert.ok(Math.abs(got - torque) <= 0.05 * torque, `${got}, wanted ${torque}`);
  assert.match(found[0].text, text);
}

test('a long heavy link on a micro servo gives the torque, what the servo has and what helps', () => {
  needs(arm(), 0.992, /^joint "arm_turn" .* the 99 g it carries, but its "servo micro" stalls at 1\.8 kg cm .* such as "servo standard", make .* shorter or lighter, or add a counterweight/);
  needs(arm({ long: 400 }), 3.97);
  needs(arm({ long: 800, motor: { part: 'servo standard' } }), 15.9, /stronger servo than any in the list/);
});

test('an arm too heavy for a standard servo is told of the strong one, which holds it', () => {
  needs(arm({ long: 500, motor: { part: 'servo standard' } }), 6.2, /"servo standard" stalls at 9\.4 kg cm .* such as "servo strong"/);
  quiet(arm({ long: 500, motor: { part: 'servo strong' } }));
});

test('an upright hinge, a short light link, a strong servo and a hinge without a servo give nothing', () => {
  quiet(arm({ turn: { axis: '+Z' }, motor: { axis: '+Z', at: [0, 0, -20] } }));
  quiet(arm({ long: 60 }));
  quiet(arm({ motor: { part: 'servo standard' } }));
  quiet(arm({ motor: null }));
  quiet(arm({ motor: { at: [0, 14, 30] } }), 'its shaft is not on the pivot line');
  quiet(arm({ motor: { axis: '+X' } }), 'its shaft points another way');
  quiet(arm({ motor: { part: 'stepper nema17' } }), 'not a servo');
  quiet(arm({ motor: { off: true } }));
  assert.deepEqual(loadProblems(arm({ motor: null })[0], () => assert.fail('nothing to weigh')), []);
});

test('a stepper motor is held to its holding torque, and told as a motor', () => {
  const stepper = (size, more) => ({ part: `stepper ${size}`, at: [0, 10, 0], ...more });
  needs(arm({ motor: stepper('nema14') }), 0.992, /its "stepper nema14" holds at most 1\.4 kg cm .*: take a stronger motor, such as "stepper nema17", put a gear or belt between the motor and the hinge, make /);
  needs(arm({ long: 400, motor: stepper('nema23') }), 3.97, /holds at most 4 kg cm .* such as "stepper nema34", put a gear/);
  needs(arm({ long: 1200, motor: stepper('nema34') }), 35.7, /holds at most 46 kg cm .* stronger motor than any in the list, put a gear/);
  assert.doesNotMatch(said(arm({ motor: stepper('nema14') }))[0].text, /servo|stall/);
  quiet(arm({ long: 100, motor: stepper('nema14') }));
  quiet(arm({ turn: { axis: '+Z' }, motor: stepper('nema14', { axis: '+Z', at: [0, 0, -20] }) }));
  quiet(arm({ long: 400, motor: stepper('nema14', { at: [60, 10, -80] }) }), 'it drives the hinge through a gear or a belt');
});

test('the rated torque of a servo motor with a flange counts in full', () => {
  const flange = (size, more) => ({ part: `flange motor ${size}mm`, at: [0, 10, 0], ...more });
  const [ten, fourteen] = [10, 14].map((torque) => 200 * Math.sqrt(torque / 0.992)); // the torque goes with the square of the length
  quiet(arm({ long: ten, motor: flange(60) }));
  needs(arm({ long: fourteen, motor: flange(60) }), 14, /its "flange motor 60mm" can hold only 13 kg cm for long: take a stronger motor, such as "flange motor 80mm", put a gear/);
  quiet(arm({ long: fourteen, motor: flange(80) }));
  needs(arm({ long: 1200, motor: flange(80) }), 35.7, /can hold only 24 kg cm for long: take a stronger motor than any in the list, put a gear/);
  needs(arm({ long: 800, motor: { part: 'servo strong' } }), 15.9, /stronger servo than any in the list, or a motor such as "stepper nema34" instead, make/);
  const more = { extra: [servo([0, -14, 0], { id: 'second', axis: '+Y', part: 'stepper nema23' })] };
  quiet(arm({ long: fourteen, motor: flange(60), ...more }), '12.9 and half of 4');
  needs(arm({ long: 800, motor: flange(60), ...more }), 15.9, /its 2 motors, "flange motor 60mm" and "stepper nema23", can hold only 15 kg cm for long/);
});

test('several motors on one hinge count together, also of two kinds', () => {
  const second = (part) => ({ extra: [servo([0, -14, 0], { id: 'second', axis: '+Y', part })] });
  const motor = { part: 'stepper nema14' };
  quiet(arm({ motor, ...second('stepper nema14') }));
  needs(arm({ long: 300, motor, ...second('stepper nema14') }), 2.232, /its 2 motors, "stepper nema14", hold at most 2\.8 kg cm .* such as "stepper nema17"/);
  needs(arm({ long: 300, motor, ...second('servo micro') }), 2.232, /its 2 motors, "stepper nema14" and "servo micro", hold at most 3\.2 kg cm/);
});

test('the pose counts that is hardest to hold, however it is modelled', () => {
  const up = ([part, masses]) => [part, { ...masses, arm: { ...masses.arm, centre: [0, 0, 100] } }];
  needs(up(arm()), 0.992);
  quiet(up(arm({ turn: { min: -30, max: 30 } })), 'it never leans far enough');
  needs(up(arm({ turn: { min: 0, max: 80 }, long: 200 })), 0.977);
  needs(arm({ turn: { axis: [0, -1, 1] }, motor: { rot: { axis: 'X', deg: -45 }, at: [0, 0, 0] }, long: 300 }), 2.232 * Math.SQRT1_2);
});

test('all that hangs on the joint counts, printed or bought, and stretched out', () => {
  const fore = (more) => ({ extra: [bar('fore', 100, 100)], joints: [hinge('fore', [100, 0, 0], { on: 'arm', ...more })], masses: { fore: mass(100, 100) } });
  needs(arm({ long: 100, ...fore() }), 0.992);
  const folded = fore();
  folded.masses.fore = mass(0, 100);
  needs(arm({ long: 100, ...folded, joints: [hinge('fore', [100, 0, 0], { on: 'arm', min: -180, max: 0 })] }), 0.992);
  const wrist = servo([200, 14, 0], { id: 'wrist', group: 'wrist', part: 'servo standard' });
  // Its body hangs 10 mm back from the shaft.
  needs(arm({ extra: [wrist], joints: [{ id: 'wrist_fixed', type: 'fixed', group: 'wrist', on: 'arm' }] }), 0.992 + 0.055 * 19);
});

test('a counterweight and a second servo help, and a mirrored copy of a servo counts as one', () => {
  quiet(arm({ extra: [bar('block', -100, 100)], joints: [{ id: 'block_fixed', type: 'fixed', group: 'block', on: 'arm' }], masses: { block: mass(-100, 100) } }));
  const twin = { id: 'twin', type: 'copy', group: 'twin', of: 'motor', mirror: 'Y' };
  quiet(arm({ extra: [twin] }));
  needs(arm({ long: 300, extra: [twin] }), 2.232, /its 2 servos, "servo micro", stall at 3\.6 kg cm/);
});

test('of two hinges on one line a servo drives the one beside it', () => {
  const other = { ...bar('other', 0, 400), at: [200, 200, -10] };
  const made = arm({ long: 200, extra: [other], joints: [hinge('other', [0, 200, 0])], masses: { other: { volume: 160000, centre: [200, 200, 0] } } });
  needs(made, 0.992);
});

test('an upright hinge that another one tips over has to hold its load', () => {
  const tipped = (more) => arm({ turn: { axis: '+Z', on: 'tilt' }, motor: { axis: '+Z', at: [0, 0, -20] }, joints: [hinge('tilt', [0, 0, 0], more), { id: 'motor_fixed', type: 'fixed', group: 'motor', on: 'tilt' }] });
  needs(tipped({ axis: '+X' }), 0.992);
  quiet(tipped({ axis: '+Z' }));
});

// A link of 60 mm weighs 29.76 g, which puts 892.8 of the 9000 gf mm on the hinge that a micro servo can hold for long.
const near = (got, want) => assert.ok(Math.abs(got - want) <= 0.011 * want, `${got}, wanted ${want}`);
const second = (part) => ({
  extra: [bar('fore', 60, 60), servo([60, 14, 0], { id: 'elbow_motor', group: 'elbow_motor', part })],
  joints: [hinge('fore', [60, 0, 0], { on: 'arm', id: 'elbow' }), { id: 'elbow_motor_fixed', type: 'fixed', group: 'elbow_motor', on: 'arm' }],
  masses: { fore: mass(60, 60) },
});

test('what a servo can lift at the middle of its link is the weight worked out by hand', () => {
  const made = arm({ long: 60 });
  const { grams, group, hinge: limit } = liftOf(...made);
  near(grams, (9000 - 892.8) / 30);
  assert.deepEqual([group, limit.id], ['arm', 'arm_turn']);
  assert.equal(liftSaid(...made, 'mm'), 'About 270 g at the arm, stretched out. The arm servo is the limit.');
  assert.equal(liftSaid(...made, 'in'), 'About 9.5 oz at the arm, stretched out. The arm servo is the limit.');
});

test('what a servo motor with a flange can lift is all of its rated torque', () => {
  const made = arm({ motor: { part: 'flange motor 60mm', at: [0, 10, 0] } });
  assert.ok(liftAsked('how much can it lift', made[0]));
  near(liftOf(...made).grams, (129000 - 9920) / 100);
  assert.equal(liftSaid(...made, 'mm'), 'About 1200 g at the arm, stretched out. The arm motor is the limit.');
});

test('of two hinges the one that gives out first is the limit', () => {
  const strong = { long: 60, motor: { part: 'servo standard' } };
  const weakElbow = arm({ ...strong, ...second('servo micro') });
  const lift = liftOf(...weakElbow);
  near(lift.grams, (9000 - 892.8) / 30);
  assert.deepEqual([lift.group, lift.hinge.id], ['fore', 'elbow']);
  assert.equal(liftOf(...arm({ long: 60, ...second('servo standard') })).hinge.id, 'arm_turn');
});

test('a counterweight lets it lift more, and the pose that is hardest with the load counts', () => {
  const block = { extra: [bar('block', -60, 60)], joints: [{ id: 'block_fixed', type: 'fixed', group: 'block', on: 'arm' }], masses: { block: mass(-60, 60) } };
  const [part, masses] = arm({ long: 60, ...block });
  // Both ends move as one, so the load hangs in the middle of the two, right on the hinge.
  assert.equal(liftOf(part, masses).hinge, null);
  const [jointed, all] = arm({ long: 60, ...block, extra: [...block.extra, bar('fore', 60, 60)], joints: [...block.joints, hinge('fore', [60, 0, 0], { on: 'arm' })], masses: { ...block.masses, fore: mass(60, 60) } });
  near(liftOf(jointed, all).grams, (9000 - 29.76 * 90) / 90);
});

test('a servo that cannot hold the arm itself, one that holds up nothing and none at all', () => {
  assert.equal(liftSaid(...arm({ long: 200 }), 'mm'), 'Nothing more. The arm servo cannot even hold up what it carries now, stretched out.');
  assert.equal(liftSaid(...arm({ turn: { axis: '+Z' }, motor: { axis: '+Z', at: [0, 0, -20] } }), 'mm'), 'No servo has to hold up the arm, so none of them sets a limit.');
  const asks = (words, made = arm()) => liftAsked(words, made[0]);
  assert.ok(asks('how much can it lift'));
  for (const motor of [null, { part: 'stepper nema17' }, { off: true }]) {
    assert.equal(asks('how much can it lift', arm({ motor })), false);
    assert.equal(liftOf(...arm({ motor })), null);
  }
  const two = arm({ long: 60, ...second('servo micro') });
  assert.ok(asks('how much can the fore lift', two));
  assert.equal(asks('how much can the elbow motor lift', two), false);
});

test('the engine weighs the pieces itself and tells it with its later checks', async () => {
  const kernel = await loadKernel();
  const [part] = arm({ extra: [bar('arm', 0, 60, { id: 'window', op: 'cut', at: [30, 0, 5] })] });
  const weak = (problems) => problems.filter((p) => /kg cm/.test(p.text));
  const [now] = weak(kernel.build(part).problems);
  assert.equal(now.id, 'arm_turn');
  assert.deepEqual(weak(kernel.build(part, { later: true }).problems), []);
  assert.deepEqual(weak(finish(kernel.check())), [now]);
  assert.deepEqual(weak(kernel.build(arm({ long: 60 })[0]).problems), []);
});
