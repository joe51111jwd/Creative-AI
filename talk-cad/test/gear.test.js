import { test } from './part.js';
import assert from 'node:assert/strict';
import { getOC, measureVolume } from 'replicad';
import { gearOutline } from '../src/gear.js';
import { emptyPart, scaleWhole } from '../src/model.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const build = (params, ...features) => kernel.build({ name: 't', params, features, notes: [] });
const near = (got, want, slack) => assert.ok(Math.abs(got - want) < slack, `got ${got}, wanted ${want}`);
const gear = { id: 'gear', type: 'gear', at: [0, 0, 0], teeth: 24, module: 2, h: 8, bore: 6 };

const isSound = (solid) => {
  const check = new (getOC().BRepCheck_Analyzer)(solid.wrapped, true, false);
  try {
    return check.IsValid();
  } finally {
    check.delete();
  }
};

function made(...features) {
  const out = build({}, ...features);
  assert.deepEqual(out.problems, []);
  return kernel.body();
}

function oneSoundSolid(body) {
  assert.equal(body.solids.length, 1);
  assert.ok(isSound(body.solids[0]));
  return body.solids[0];
}

const across = (solid) => [0, 1, 2].map((k) => solid.boundingBox.bounds[1][k] - solid.boundingBox.bounds[0][k]);

for (const teeth of [12, 24, 60]) {
  test(`a gear of ${teeth} teeth is one sound solid with the right outside diameter and bore`, () => {
    const solid = oneSoundSolid(made({ ...gear, teeth }));
    const [x, y, z] = across(solid);
    near(x, 2 * (teeth + 2), 0.01);
    near(y, 2 * (teeth + 2), 0.01);
    near(z, 8, 0.01);
    const outline = gearOutline({ teeth, module: 2 }).flatMap((p) => (p.line ?? p.arc ?? p.curve).slice(1));
    const area = outline.reduce((sum, [x1, y1], i) => sum + (outline.at(i - 1)[0] * y1 - x1 * outline.at(i - 1)[1]) / 2, 0);
    near(measureVolume(solid) / ((area - Math.PI * 9) * 8), 1, 0.01);
    const round = solid.faces.filter((face) => face.geomType === 'CYLINDRE').map((face) => across(face)[0]);
    assert.ok(round.some((d) => Math.abs(d - 6) < 0.01), 'the bore');
    const plug = made({ id: 'rod', type: 'cylinder', at: [0, 0, 0], d: 5.99, h: 8 });
    assert.ok(measureVolume(solid.intersect(plug)) < 1e-6, 'the bore is open');
  });
}

test('the outline is one closed line with the radii of a gear, from few teeth to many', () => {
  for (const teeth of [6, 7, 12, 17, 24, 41, 42, 60, 120]) {
    const pieces = gearOutline({ teeth, module: 2 }).map((p) => p.line ?? p.arc ?? p.curve);
    pieces.forEach((points, i) => points.at(-1).forEach((v, k) => near(v, pieces[(i + 1) % pieces.length][0][k], 1e-9)));
    const radii = pieces.flat().map((p) => Math.hypot(...p));
    near(Math.max(...radii), teeth + 2, 1e-9);
    near(Math.min(...radii), teeth - 2.5, 1e-9);
  }
});

test('with turn 0 a tooth is centred on X, and on Y for a gear on an X axis', () => {
  const tips = ({ turn = 0 }) => gearOutline({ teeth: 7, module: 2, turn }).filter((p) => p.arc && Math.hypot(...p.arc[1]) > 8).map(({ arc }) => arc[1]);
  assert.deepEqual(tips({})[0], [9, 0]);
  near(Math.atan2(...tips({ turn: 10 })[0].toReversed()) * (180 / Math.PI), 10, 1e-9);
  // Seven teeth reach the whole way out on one side only.
  for (const [axis, k] of [['+Z', 0], ['-Z', 0], ['+Y', 0], ['-Y', 0], ['+X', 1], ['-X', 1]]) {
    near(made({ ...gear, axis, teeth: 7 }).boundingBox.bounds[1][k], 9, 0.01);
  }
});

// Where the circle of the bore begins does not turn along.
const isOnBore = (p, axis) => Math.hypot(...p.filter((_, k) => k !== 'XYZ'.indexOf(axis[1]))) < 3.01;

test('turn goes round the axis the way "rot" does', () => {
  for (const axis of ['+Z', '-Z', '+Y', '-X']) {
    const [turned, rotated] = [{ turn: 10 }, { rot: { axis, deg: 10 } }]
      .map((more) => made({ ...gear, axis, teeth: 7, ...more }).edges.map((edge) => edge.startPoint.toTuple()).filter((p) => !isOnBore(p, axis)));
    assert.equal(turned.length, rotated.length);
    for (const p of turned) assert.ok(rotated.some((q) => Math.hypot(...p.map((v, k) => v - q[k])) < 1e-6), `${axis}: no corner at ${p}`);
  }
});

// Two gears of module 2, turned together over one tooth of the first, with the second in a gap of it.
function meshing(small, large, looks) {
  const away = small + large;
  const first = made({ ...gear, teeth: small }).clone();
  // Its tooth 0 points away from the first one, so it is turned until the middle of a gap looks back.
  const second = made({ ...gear, teeth: large, at: [away, 0, 0], turn: 180 + 180 / large }).clone();
  return Array.from({ length: looks }, (_, i) => {
    const turn = (360 / small / looks) * i;
    const shared = first.clone().rotate(turn, [0, 0, 0], [0, 0, 1]).intersect(second.clone().rotate((-turn * small) / large, [away, 0, 0], [0, 0, 1]));
    return measureVolume(shared);
  });
}

test('a gear of 12 teeth and one of 24 turn together without touching', () => {
  meshing(12, 24, 10).forEach((shared, i) => assert.ok(shared < 1e-6, `they share ${shared} mm3 at place ${i}`));
});

test('gears with any number of teeth clear each other', () => {
  const line = (teeth, turn, x) => gearOutline({ teeth, module: 2, turn }).flatMap((p) => (p.line ?? p.arc ?? p.curve).slice(1)).map(([a, b]) => [a + x, b]);
  const holds = (outline, [x, y]) => outline.reduce((inside, [x1, y1], i) => {
    const [x0, y0] = outline.at(i - 1);
    return (y0 > y) !== (y1 > y) && x < x0 + ((y - y0) / (y1 - y0)) * (x1 - x0) ? !inside : inside;
  }, false);
  for (const [small, large] of [[6, 6], [6, 7], [6, 60], [6, 300], [12, 24], [17, 100], [41, 43]]) {
    for (let i = 0; i < 20; i++) {
      const turn = (360 / small / 20) * i;
      const [a, b] = [line(small, turn, 0), line(large, 180 + 180 / large - (turn * small) / large, small + large)];
      const near = ([x]) => Math.abs(x - small) < 3; // where the two can meet
      assert.ok(!a.some((p) => near(p) && holds(b, p)) && !b.some((p) => near(p) && holds(a, p)), `${small} and ${large} run into each other at place ${i}`);
    }
  }
});

test('the teeth fill the gaps but for the play', () => {
  // On the pitch circle a tooth is half a step wide, less half of the play.
  const width = (play) => {
    const { curve } = gearOutline({ teeth: 60, module: 2, play }).find((p) => p.curve);
    const i = curve.findIndex((p) => Math.hypot(...p) > 60);
    const [a, b] = [curve[i - 1], curve[i]];
    const [ra, rb] = [a, b].map((p) => Math.hypot(...p));
    const share = (60 - ra) / (rb - ra);
    return -2 * 60 * (Math.atan2(a[1], a[0]) * (1 - share) + Math.atan2(b[1], b[0]) * share);
  };
  near(width(0), Math.PI, 0.02);
  near(width(0) - width(0.4), 0.2, 0.001);
});

test('sizes may be expressions, and the gear takes group, op, rot and repeat', () => {
  const size = (value, unit = 'mm') => ({ label: 'x', value, unit, source: 'guess' });
  const out = build({ n: size(12, ''), m: size(2), t: size(8), hole: size(5), gap: size(0.2), a: size(15, 'deg') },
    { ...gear, group: 'wheel', teeth: 'n*2', module: 'm', h: 't', bore: 'hole+1', play: 'gap', turn: 'a/2' });
  assert.deepEqual(out.problems, []);
  const row = build({}, { ...gear, rot: { axis: '+X', deg: 90 }, repeat: { linear: { count: 3, step: [60, 0, 0] } } });
  assert.deepEqual(row.problems.filter((p) => p.kind !== 'loose'), []);
  assert.equal(kernel.body().solids.length, 3);
  const plate = { id: 'plate', type: 'cylinder', at: [0, 0, 0], d: 70, h: 8 };
  const wheel = measureVolume(made({ ...gear, bore: 0 }));
  near(measureVolume(made(plate, { ...gear, bore: 0, op: 'cut' })), Math.PI * 35 ** 2 * 8 - wheel, 0.1);
});

test('a gear that cannot be made says why', () => {
  const cases = [
    [{ teeth: 5 }, 'a gear needs at least 6 teeth, not 5'],
    [{ teeth: 12.5 }, 'a gear needs a whole number of teeth, not 12.5'],
    [{ teeth: 301 }, 'a gear can have at most 300 teeth, not 301'],
    [{ teeth: 12, bore: 19 }, 'a bore of 19 mm reaches the roots of the teeth, which are 19 mm across: make it smaller, or use more teeth or a larger module'],
    [{ bore: -1 }, 'bore must not be less than 0'],
    [{ module: 0 }, 'module must be more than 0'],
    [{ h: 0 }, 'gear height must be more than 0'],
    [{ play: -1 }, 'play must not be less than 0'],
    [{ play: 8 }, 'a play of 8 mm leaves too little of the teeth: use less play or a larger module'],
    [{ teeth: undefined }, '"teeth" is missing'],
  ];
  for (const [bad, text] of cases) assert.deepEqual(build({}, { ...gear, ...bad }).problems.filter((p) => p.level === 'error'), [{ id: 'gear', level: 'error', text }]);
});

test('making the whole part larger keeps the number of teeth and the turn', () => {
  const part = { ...emptyPart(), features: [{ ...gear, turn: 7.5 }] };
  scaleWhole(part, 2);
  const { teeth, turn, module, h, bore } = part.features[0];
  assert.deepEqual({ teeth, turn, module, h, bore }, { teeth: 24, turn: 7.5, module: 4, h: 16, bore: 12 });
});
