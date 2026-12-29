import { test } from './part.js';
import assert from 'node:assert/strict';
import { evaluate, standsAt, stepsMoved } from '../src/model.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const part = (features, params = {}) => ({ name: 't', params, features, notes: [] });
const near = (got, want, tol = 1e-3) => assert.ok(Math.abs(got - want) <= tol, `got ${got}, wanted ${want}`);
const rack = (more = {}, step = {}) => ({ id: 'rack', type: 'extrude', depth: 5, shape: { kind: 'rack', teeth: 6, module: 2, h: 8, ...more }, ...step });
const built = (features, params) => {
  const out = kernel.build(part([features].flat(), params));
  assert.deepEqual(out.problems, []);
  return out;
};

// What a rack shares with a gear placed as the prompt says, once the gear has turned by `turn` degrees and the rack has slid
// along by the ratio of their tie, and `off` mm more.
function common(teeth, turn, { off = 0, sizes = {}, angle = 0 } = {}) {
  const slide = turn * evaluate('pi*module*teeth/360', { module: 2, teeth }) + off;
  const [cos, sin] = [Math.cos, Math.sin].map((f) => f((angle * Math.PI) / 180));
  const gear = { kind: 'gear', teeth, module: 2, ...sizes, c: [-teeth * sin, teeth * cos], angle: 270 + 180 / teeth + angle + turn };
  return kernel.build(part([rack({ ...sizes, angle, c: [slide * cos, slide * sin] }), { id: 'gear', type: 'extrude', depth: 5, op: 'intersect', shape: gear }]));
}
const apart = (...args) => assert.deepEqual(common(...args).problems.map((p) => p.text), ['it leaves nothing: it does not overlap the part']);

test('a gear of 16 teeth rolls along a rack for one tooth and they share nothing', () => {
  for (const k of [0.2, 0.4, 0.6, 0.8, 1]) apart(16, (k * 360) / 16);
});

test('a gear and a rack have only a little play', () => {
  for (const off of [-0.3, 0.3]) {
    const { volume, problems } = common(16, 0, { off });
    assert.ok(volume > 0.1 && volume < 50, `they should just meet, and share ${volume}`);
    assert.ok(!problems.some((p) => p.level === 'error'));
  }
});

test.slow('gears of few and many teeth, other pressure angles and a turned rack fit too', () => {
  for (const k of [0, 0.3, 0.7]) {
    apart(7, (k * 360) / 7);
    apart(40, (-k * 360) / 40);
    apart(16, (k * 360) / 16, { sizes: { pressure: 14.5 } });
    apart(16, (k * 360) / 16, { sizes: { pressure: 25 }, angle: 90 });
  }
});

test('a rack has its size, with a tooth in the middle of its pitch line', () => {
  const [low, high] = built(rack({ teeth: 5 })).box;
  [-5 * Math.PI, -8, 0].forEach((v, k) => near(low[k], v));
  [5 * Math.PI, 2, 5].forEach((v, k) => near(high[k], v));
  const even = built(rack({ c: [4, 3] })).box;
  near(even[0][0], 4 - 5 * Math.PI);
  near(even[1][0], 4 + 7 * Math.PI);
  near(even[1][1], 5);
  // Without play a tooth fills half of each step on the pitch line. The bar is solid from its back to the roots, 2.5 mm below that line.
  near(built(rack({ play: 0 })).volume, 5 * 12 * Math.PI * 5.5 + 5 * 6 * (Math.PI * 4.5 + (2.5 ** 2 - 2 ** 2) * Math.tan(Math.PI / 9)));
});

test('the sizes of a rack may be named sizes or sums, and it can be cut out and drilled', () => {
  const params = { z: { value: 3, unit: '' }, m: { value: 0.1, unit: 'cm' } };
  const { volume } = built(rack());
  near(built(rack({ teeth: 'z*2', module: 'm+1', h: 'm*8' }), params).volume, volume);
  near(built([rack(), { id: 'bore', type: 'hole', at: [0, -5, 5], d: 3 }]).volume, volume - Math.PI * 1.5 ** 2 * 5);
  const plate = { id: 'plate', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 80, h: 40, holes: [rack().shape] } };
  near(built(plate).volume, 16000 - volume);
});

test('a rack that cannot be made is refused in plain words', () => {
  const told = (more) => kernel.build(part([rack(more)])).problems.map((p) => p.text).join();
  assert.equal(told({ teeth: 0 }), 'a rack needs at least 1 tooth');
  assert.equal(told({ module: 0 }), 'the module of a rack must be more than 0');
  assert.equal(told({ h: undefined }), '"h" in "shape" is missing');
  assert.equal(told({ h: 2.5 }), 'the roots of the teeth are 2.5 mm below the pitch line, so the "h" of a rack must be more than that');
  assert.equal(told({ pressure: 50 }), 'the pressure angle of a rack must be from 10 to 30 degrees');
  assert.equal(told({ play: -1 }), 'the play of a rack must not be less than 0');
  assert.match(told({ play: 4 }), /^its teeth come to a point/);
});

test('the middle of a rack is known, though it is drawn around a tooth', () => {
  const rib = { id: 'rib', type: 'extrude', at: [3, -4, 5], depth: 2, shape: { kind: 'rect', w: 4, h: 4 } };
  for (const [teeth, x] of [[5, 0], [6, Math.PI]]) {
    const moved = stepsMoved('center the rib', part([rack({ teeth }), rib]));
    const { mid } = standsAt(rack({ teeth }), {})[0];
    for (const spot of [moved.steps[0].at.map((v) => evaluate(v)), [mid[0], mid[1], 5]]) [x, -3, 5].forEach((v, k) => near(spot[k], v));
  }
});
