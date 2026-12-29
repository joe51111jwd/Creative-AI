import { test } from './part.js';
import assert from 'node:assert/strict';
import { ringSpace } from '../src/gear-tooth.js';
import { stepsMoved } from '../src/model.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const part = (features, params = {}) => ({ name: 't', params, features, notes: [] });
const near = (got, want, tol = 1e-3) => assert.ok(Math.abs(got - want) <= tol, `got ${got}, wanted ${want}`);
const gear = (teeth, more = {}, step = {}) => ({ id: `g${teeth}`, type: 'extrude', depth: 5, shape: { kind: 'gear', teeth, module: 2, ...more }, ...step });
const built = (features, params) => {
  const out = kernel.build(part([features].flat(), params));
  assert.deepEqual(out.problems, []);
  return out;
};
const small = built(gear(12)).volume;

// What two gears share, 42 mm apart: 12 teeth turned by `turn`, and 30 teeth turned along with them and `off` degrees more.
const common = (turn, off = 0) => kernel.build(part([
  gear(30, { c: [42, 0], angle: 180 + 180 / 30 - (turn * 12) / 30 + off }),
  gear(12, { angle: turn }, { op: 'intersect' }),
]));
const apart = (turn) => assert.deepEqual(common(turn).problems.map((p) => p.text), ['it leaves nothing: it does not overlap the part']);

test('gears of 12 and 30 teeth mesh, with only a little play', () => {
  apart(0);
  const { volume, problems } = common(0, 1);
  assert.ok(volume > 0.5 && volume < 50, `a degree further they should just meet, and share ${volume}`);
  assert.ok(!problems.some((p) => p.level === 'error'));
});

test.slow('gears of 12 and 30 teeth share nothing on their way from one tooth to the next', () => {
  for (const k of [0.2, 0.4, 0.5, 0.6, 0.8]) apart((k * 360) / 12);
});

test('a gear has its size over the tips and a tooth on +X', () => {
  const { box: [[, , low], [right, top, high]] } = built(gear(13));
  near(right, 15);
  assert.ok(top < 15 - 1e-3, 'no tooth of 13 points along Y');
  assert.deepEqual([low, high], [0, 5]);
  near(built(gear(13, { angle: 90, c: [4, 5] })).box[1][1], 20);
});

test('a gear of 60 teeth takes less than two seconds of processor time', () => {
  const start = process.cpuUsage();
  built(gear(60));
  const { user, system } = process.cpuUsage(start);
  assert.ok(user + system < 2e6, `took ${(user + system) / 1e6} s`);
});

test('the teeth and module of a gear may be named sizes or sums', () => {
  const params = { z: { value: 6, unit: '' }, m: { value: 0.1, unit: 'cm' } };
  near(built(gear('z*2', { module: 'm+1' }), params).volume, small);
});

test('a gear can be bored, cut out of a plate and be its hole', () => {
  near(built([gear(12), { id: 'bore', type: 'hole', at: [0, 0, 5], d: 5 }]).volume, small - Math.PI * 2.5 ** 2 * 5);
  const plate = { id: 'plate', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 40, h: 40 } };
  near(built({ ...plate, shape: { ...plate.shape, holes: [gear(12).shape] } }).volume, 8000 - small);
  near(built([plate, gear(12, {}, { op: 'cut' })]).volume, 8000 - small);
});

test('a gear that cannot be made is refused in plain words', () => {
  const told = (more) => kernel.build(part([gear(12, more)])).problems.map((p) => p.text).join();
  assert.equal(told({ teeth: 5 }), 'a gear needs at least 6 teeth');
  for (const module of [0, -1]) assert.equal(told({ module }), 'the module of a gear must be more than 0');
  assert.equal(told({ teeth: undefined }), '"teeth" in "shape" is missing');
  assert.match(told({ pressure: 50 }), /^the pressure angle of a gear must be from 10 to 30 degrees$/);
  assert.match(told({ play: -1 }), /^the play of a gear must not be less than 0$/);
  assert.match(told({ play: 3 }), /^its teeth come to a point/);
});

test('a step on a gear is put in its middle', () => {
  const rib = { id: 'rib', type: 'extrude', at: [3, 4, 5], depth: 2, shape: { kind: 'rect', w: 4, h: 4 } };
  const moved = stepsMoved('center the rib', part([{ ...gear(24), id: 'wheel' }, rib]));
  assert.deepEqual(moved?.steps.map((f) => f.at), [[0, 0, 5]]);
});

// A sun, planets around it and the ring around those, with the sun turned by `turn` and the planets staying in their places.
const planetary = (sun, planet, turn = 0) => {
  const teeth = sun + 2 * planet;
  const place = (deg) => {
    const [x, y] = [Math.cos, Math.sin].map((f) => (sun + planet) * f((deg * Math.PI) / 180));
    return { c: [x, y], angle: deg + 180 + 180 / planet - ((turn - deg) * sun) / planet };
  };
  return {
    sun: [gear(sun, { angle: turn })],
    planet: (deg) => [gear(planet, place(deg), { id: 'planet' })],
    ring: [
      { id: 'disc', type: 'cylinder', d: 2 * teeth + 20, h: 5 },
      gear(teeth, { inner: true, angle: (planet % 2 ? 0 : 180 / teeth) - (turn * sun) / teeth }, { op: 'cut' }),
    ],
  };
};
const clear = (one, [other]) => {
  const { problems } = kernel.build(part([...one, { ...other, id: 'other', op: 'intersect' }]));
  assert.deepEqual(problems.map((p) => p.text), ['it leaves nothing: it does not overlap the part']);
};

test('a sun of 12, a planet of 12 and a ring of 36 teeth share nothing', () => {
  const { sun, planet, ring } = planetary(12, 12);
  clear(sun, planet(0));
  clear(ring, planet(0));
  clear(ring, sun);
  const turned = structuredClone(planet(0));
  turned[0].shape.angle += 2;
  const { volume, problems } = kernel.build(part([...ring, { ...turned[0], op: 'intersect' }]));
  assert.ok(!problems.some((p) => p.level === 'error'));
  assert.ok(volume > 0.05 && volume < 50, `two degrees further the planet should just meet the ring, and shares ${volume}`);
});

// Every one of the planets with the sun at rest, and one of them on its way from one tooth of the sun to the next.
for (const [sun, planet, count] of [[12, 12, 3], [6, 6, 4], [8, 7, 2], [30, 6, 6]]) {
  test.slow(`${count} planets of ${planet} teeth around a sun of ${sun} clear the ring as they roll`, () => {
    const still = planetary(sun, planet);
    for (let i = 0; i < count; i++) clear(still.ring, still.planet((360 / count) * i));
    for (const k of [0.2, 0.4, 0.6, 0.8]) {
      const { ring, planet: at } = planetary(sun, planet, (k * 360) / sun);
      clear(ring, at(0));
    }
  });
}

test('the teeth of a ring reach one module in and the spaces 1.25 modules out', () => {
  for (const teeth of [18, 36, 100]) {
    const { foot, flank } = ringSpace({ teeth, module: 2 }, Number);
    near(Math.hypot(...foot[0]), teeth - 2, 1e-9);
    near(Math.hypot(...flank.at(-1)), teeth + 2.5, 1e-9);
    assert.deepEqual(foot.at(-1), flank[0]);
  }
  const { box } = built(gear(36, { inner: true }));
  near(box[1][0], 38.5, 0.01);
});

test('more play makes the spaces of a ring wider, and a ring that cannot be made is refused', () => {
  const volume = (play) => built(gear(36, { inner: true, play })).volume;
  assert.ok(volume(0.4) > volume(0.1));
  const told = (more) => kernel.build(part([gear(36, { inner: true, ...more })])).problems.map((p) => p.text).join();
  assert.equal(told({ teeth: 5 }), 'a gear needs at least 6 teeth');
  assert.match(told({ play: 9 }), /^too little is left of the teeth of this ring/);
});
