import { test } from './part.js';
import assert from 'node:assert/strict';
import { measureDistanceBetween, measureVolume, makeCylinder } from 'replicad';
import { camOutline } from '../src/cam.js';
import { followed } from '../src/linkage.js';
import { applyLine, emptyPart, paramsUsed, scaleWhole } from '../src/model.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const near = (got, want, slack) => assert.ok(Math.abs(got - want) <= slack, `got ${got}, wanted ${want}`);
const LIFT = [[0, 0], [90, 12], [180, 12], [300, 0], [360, 0]];
const WAYS = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
const wayOf = (axis) => WAYS[axis[1]].map((v) => (axis[0] === '-' ? -v : v));

function camPart({ follows = LIFT, turns = '+Z', slides = '+X', at = [0, 0, 0], params = {}, joint = {}, ...cam } = {}) {
  const part = emptyPart();
  Object.assign(part.params, params);
  part.features = [{ id: 'disc', type: 'cam', group: 'cam', tie: 'lift', axis: turns, at, d: 30, h: 6, roller: 10, ...cam }];
  part.joints = [
    { id: 'cam_turn', group: 'cam', axis: turns, at, min: 0, max: 360, now: 0 },
    { id: 'follower_slide', type: 'slide', group: 'follower', axis: slides, min: -50, max: 50, now: 0, ...joint },
  ];
  part.ties = [{ id: 'lift', joints: ['cam_turn', 'follower_slide'], follows }];
  return part;
}
const said = (part) => kernel.build(part).problems.map(({ level, text }) => `${level}: ${text}`);

function bodyOf(part) {
  assert.deepEqual(said(part), []);
  const body = kernel.body();
  assert.equal(body.solids.length, 1);
  return body;
}

// Turns the cam to 36 places, with a roller where the table puts the follower there.
function rollsOn(body, { follows = LIFT, turns = '+Z', slides = '+X', at = [0, 0, 0], d = 30, roller = 10 } = {}) {
  const [dir, out] = [turns, slides].map(wayOf);
  const low = Math.min(...follows.map(([, y]) => y));
  for (let k = 0; k < 36; k++) {
    const far = d / 2 + roller / 2 + followed(follows, k * 10).value - low;
    const spot = at.map((v, i) => v + out[i] * far - dir[i] * 2);
    const turned = body.clone().rotate(k * 10, at, dir);
    // A hair smaller, so that the two never overlap and the distance between them says how deep it would be.
    const pin = makeCylinder(roller / 2 - 0.05, 10, spot, dir);
    near(measureDistanceBetween(turned, pin), 0.05, 0.02);
    assert.ok(measureVolume(turned) > 0);
  }
}

test('the roller touches the cam all round the turn and never cuts into it', () => rollsOn(bodyOf(camPart())));

test('the sides that the cam turns to and the follower slides to decide how it lies', () => {
  for (const how of [{ turns: '-Z', slides: '+Y' }, { turns: '+Y', slides: '-Z', at: [5, 3, -8] }, { turns: '-X', slides: '+Z' }]) rollsOn(bodyOf(camPart(how)), how);
});

test('a table that goes twice in a turn, starts elsewhere or goes below 0 is made too', () => {
  for (const follows of [[[0, 0], [90, 5], [180, 0]], [[-90, 4], [0, 0], [100, -6], [270, 4]]]) rollsOn(bodyOf(camPart({ follows })), { follows });
});

test('the cam goes in its own direction from "at", and takes a shaft hole', () => {
  for (const [turns, low, high] of [['+Z', 0, 6], ['-Z', -6, 0]]) {
    const part = camPart({ turns });
    const whole = measureVolume(bodyOf(part));
    part.features.push({ id: 'bore', type: 'hole', group: 'cam', axis: '-Z', at: [0, 0, high], d: 8, depth: 'through' });
    const body = bodyOf(part);
    near(whole - measureVolume(body), Math.PI * 16 * 6, 1);
    near(body.boundingBox.bounds[0][2], low, 0.01);
    near(body.boundingBox.bounds[1][2], high, 0.01);
  }
});

test('the cam is made again when its table, or a size in it, changes, and not when a joint moves', () => {
  const part = camPart({ follows: [[0, 0], [90, 'lift'], [180, 'lift'], [360, 0]], params: { lift: { value: 12, unit: 'mm' } } });
  const reach = () => kernel.build(part).box[0][1];
  near(reach(), -27, 0.05);
  part.params.lift.value = 8;
  near(reach(), -23, 0.05);
  part.ties[0].follows[1][1] = part.ties[0].follows[2][1] = 5;
  near(reach(), -20, 0.05);
  const steps = [];
  part.joints[1].now = 3;
  kernel.build(part, { onStep: (id) => steps.push(id) });
  assert.deepEqual(steps, []);
});

test('a table that is too steep gives a larger cam that works, and a warning with its size', () => {
  const follows = [[0, 0], [30, 12], [60, 0], [360, 0]];
  const [text, ...more] = said(camPart({ follows, d: 10 }));
  assert.deepEqual(more, []);
  const d = Number(/^warning: its table is too steep for a smallest diameter of 10 mm, .* made with ([\d.]+) mm: /.exec(text)?.[1]);
  assert.ok(d > 10, text);
  rollsOn(kernel.body(), { follows, d });
  assert.equal(camOutline({ table: follows, d, roller: 10 }).d, d, 'it works as told');
  assert.ok(camOutline({ table: follows, d: d - 0.2, roller: 10 }).d > d - 0.2, 'and no smaller one does');
  assert.throws(() => camOutline({ table: [[0, 0], [0.001, 12], [360, 0]], d: 10, roller: 10 }), /too steep for a cam of any size/);
});

test('a cam that cannot be made says why', () => {
  const wrong = (more, text) => assert.match(said(camPart(more)).join(), text);
  wrong({ tie: 'gone' }, /^error: there is no tie "gone"/);
  wrong({ tie: undefined }, /^error: it needs "tie"/);
  wrong({ roller: undefined }, /^error: "roller" is missing/);
  wrong({ roller: 0 }, /^error: the roller of a cam must be more than 0/);
  wrong({ group: 'other' }, /^error: it must be in group "cam"/);
  wrong({ joint: { type: 'hinge', at: [0, 0, 0] } }, /^error: the follower of a cam must slide/);
  wrong({ slides: '+Z' }, /must slide square to the axis/);
  wrong({ follows: [[0, 0], [90, 12]] }, /must go on for a full turn of 360 degrees/);
  wrong({ follows: [[0, 0], [360, 12]] }, /end at the height it starts from/);
  wrong({ rot: { axis: 'Z', deg: 20 } }, /a cam cannot have "rot"/);
  const part = camPart();
  part.features[0].at = [1, 0, 0];
  assert.match(said(part).join(), /its "at" must lie on the axis/);
  part.features[0].at = [0, 0, 5];
  part.features[0].axis = '+X';
  assert.match(said(part).join(), /its "axis" must run along/);
});

test('the tie of a cam is a name and never a size, and its sizes scale', () => {
  const part = camPart({ params: { lift: { value: 12, unit: 'mm', source: 'guess' } } });
  assert.equal(paramsUsed(part.features[0], part).size, 0);
  assert.equal(applyLine(part, { feature: { ...part.features[0], h: 8 } }).kind, 'feature');
  scaleWhole(part, 2);
  assert.deepEqual([part.features[0].d, part.features[0].roller, part.features[0].tie], [60, 20, 'lift']);
});
