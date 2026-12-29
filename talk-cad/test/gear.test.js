import { test } from './part.js';
import assert from 'node:assert/strict';
import { getOC, measureVolume } from 'replicad';
import { gearAcross, gearOutline } from '../src/gear.js';
import { emptyPart, evaluate, scaleWhole } from '../src/model.js';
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

// The points of an outline of module 2, moved along X, and whether such an outline has a point in it.
const points = (sizes, x) => gearOutline({ module: 2, ...sizes }).flatMap((p) => (p.line ?? p.arc ?? p.curve).slice(1)).map(([a, b]) => [a + x, b]);
const holds = (outline, [x, y]) => outline.reduce((inside, [x1, y1], i) => {
  const [x0, y0] = outline.at(i - 1);
  return (y0 > y) !== (y1 > y) && x < x0 + ((y - y0) / (y1 - y0)) * (x1 - x0) ? !inside : inside;
}, false);

test('gears with any number of teeth clear each other', () => {
  for (const [small, large] of [[6, 6], [6, 7], [6, 60], [6, 300], [12, 24], [17, 100], [41, 43]]) {
    for (let i = 0; i < 20; i++) {
      const turn = (360 / small / 20) * i;
      const [a, b] = [points({ teeth: small, turn }, 0), points({ teeth: large, turn: 180 + 180 / large - (turn * small) / large }, small + large)];
      const near = ([x]) => Math.abs(x - small) < 3; // where the two can meet
      assert.ok(!a.some((p) => near(p) && holds(b, p)) && !b.some((p) => near(p) && holds(a, p)), `${small} and ${large} run into each other at place ${i}`);
    }
  }
});

const ring = { id: 'ring', type: 'gear', at: [0, 0, 0], inside: true, teeth: 48, module: 1.5, od: 85, h: 8 };

test('a ring with teeth inside is one sound solid with the right sizes, along any axis', () => {
  const pieces = gearOutline(ring).map((p) => p.line ?? p.arc ?? p.curve);
  pieces.forEach((list, i) => list.at(-1).forEach((v, k) => near(v, pieces[(i + 1) % pieces.length][0][k], 1e-9)));
  const radii = pieces.flat().map((p) => Math.hypot(...p));
  near(Math.min(...radii), (1.5 * 46) / 2, 1e-9);
  near(Math.max(...radii), (1.5 * 50.5) / 2, 1e-9);
  const line = pieces.flatMap((list) => list.slice(1));
  const opening = line.reduce((sum, [x, y], i) => sum + (line.at(i - 1)[0] * y - x * line.at(i - 1)[1]) / 2, 0);
  for (const axis of ['+Z', '-Z', '-X', '+Y']) {
    const solid = oneSoundSolid(made({ ...ring, axis }));
    const long = 'XYZ'.indexOf(axis[1]);
    across(solid).forEach((size, k) => near(size, k === long ? 8 : 85, 0.01));
    near(solid.boundingBox.bounds[axis[0] === '+' ? 1 : 0][long], axis[0] === '+' ? 8 : -8, 0.01);
    near(measureVolume(solid) / ((Math.PI * 42.5 ** 2 - opening) * 8), 1, 0.01);
  }
});

test('with turn 0 a tooth inside a ring is centred on X, and "turn" goes round the axis the way "rot" does', () => {
  const { arc } = gearOutline(ring).filter((p) => p.arc)[1];
  assert.ok(Math.hypot(...arc[1]) < 36, 'the second arc is the tip of a tooth');
  near(Math.atan2(arc[1][1], arc[1][0]) * (180 / Math.PI), 7.5, 1e-9); // the next one after the one on X
  const corners = (more) => made({ ...ring, teeth: 14, od: 34, ...more }).edges.map((edge) => edge.startPoint.toTuple()).filter((p) => Math.hypot(...p) < 16);
  for (const axis of ['+Z', '-Z', '+Y', '-X']) {
    const [turned, rotated] = [{ turn: 5 }, { rot: { axis, deg: 5 } }].map((more) => corners({ axis, ...more }));
    assert.ok(turned.length > 14 && turned.length === rotated.length);
    for (const p of turned) assert.ok(rotated.some((q) => Math.hypot(...p.map((v, k) => v - q[k])) < 1e-6), `${axis}: no corner at ${p}`);
  }
});

test('a gear of 16 teeth turns inside a ring of 48 without touching', () => {
  // Only the side of the ring that the gear reaches: a gear 27 across at 24 from the middle meets it within 17 degrees of X.
  const around = made(ring).clone().intersect(made({ id: 'side', type: 'extrude', at: [36.5, 0, 0], depth: 8, shape: { kind: 'rect', w: 13, h: 36 } }).clone());
  const planet = made({ ...gear, teeth: 16, module: 1.5, at: [24, 0, 0], turn: 180 / 16 }).clone();
  for (let i = 0; i < 10; i++) {
    const turn = (360 / 16 / 10) * i;
    const shared = measureVolume(planet.clone().rotate(turn, [24, 0, 0], [0, 0, 1]).intersect(around.clone().rotate(turn / 3, [0, 0, 0], [0, 0, 1])));
    assert.ok(shared < 1e-6, `they share ${shared} mm3 at place ${i}`);
  }
});

test('any gear with at least 8 teeth fewer than the ring turns inside it', () => {
  const collide = (small, large, turn, off = 0) => {
    const planet = points({ teeth: small, turn: 180 / small + turn }, large - small + off);
    const opening = points({ teeth: large, turn: (turn * small) / large, inside: true, od: 2 * large + 10 }, 0);
    return planet.some((p) => Math.hypot(...p) > large - 2.01 && !holds(opening, p))
      || opening.some((p) => Math.hypot(p[0] - large + small - off, p[1]) < small + 2.01 && holds(planet, p));
  };
  for (const [small, large] of [[6, 14], [6, 60], [7, 15], [12, 20], [12, 36], [40, 48]]) {
    for (let i = 0; i < 10; i++) assert.ok(!collide(small, large, (360 / small / 10) * i), `${small} in ${large} run into each other at place ${i}`);
    assert.ok(collide(small, large, 0, 0.5), 'too far out they do');
  }
});

test('a ring with teeth inside that cannot be made says why', () => {
  const cases = [
    [{ od: 78 }, 'an outer diameter of 78 mm leaves too thin a wall around the teeth, whose roots are 75.75 mm across: make "od" at least 78.75 mm, or use fewer teeth or a smaller module'],
    [{ bore: 6 }, 'a ring with teeth inside takes no "bore": its teeth leave the opening'],
    [{ teeth: 13 }, 'a ring with teeth inside needs at least 14 teeth, not 13'],
    [{ play: 8 }, 'a play of 8 mm leaves too little of the teeth: use less play or a larger module'],
    [{ od: undefined }, '"od" is missing'],
  ];
  for (const [bad, text] of cases) assert.deepEqual(build({}, { ...ring, ...bad }).problems.filter((p) => p.level === 'error'), [{ id: 'ring', level: 'error', text }]);
  made({ ...ring, od: 78.75 });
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

const slanted = { ...gear, teeth: 20, h: 10, helix: 20 };
const degrees = (rad) => (rad * 180) / Math.PI;
const TURNED = degrees((10 * Math.tan(Math.PI / 9)) / 20);

// The corners of the outline at one height of a gear along Z, and those of the bore left out.
const cornersAt = (solid, height) => {
  const spots = solid.edges.flatMap((edge) => [edge.startPoint, edge.endPoint].map((p) => p.toTuple())).filter((p) => Math.abs(p[2] - height) < 1e-4 && !isOnBore(p, '+Z'));
  return [...new Map(spots.map((p) => [p.map((v) => Math.round(v * 1e3)).join(), p])).values()];
};

function sameCorners(got, want, deg) {
  const [cos, sin] = [Math.cos, Math.sin].map((of) => of((deg * Math.PI) / 180));
  assert.ok(got.length >= 40 && got.length === want.length, `${got.length} and ${want.length} corners`);
  for (const [x, y] of want) assert.ok(got.some((q) => Math.hypot(q[0] - x * cos + y * sin, q[1] - x * sin - y * cos) < 1e-4), `no corner for ${x}, ${y}`);
}

// How far the edges between the teeth and the gaps go round the axis on their way up, in degrees for each mm, piece by piece.
function slantsOf(solid, axis = '+Z') {
  const k = 'XYZ'.indexOf(axis[1]);
  const end = axis[0] === '-' ? -1 : 1;
  const [i, j] = [(k + 1) % 3, (k + 2) % 3];
  const rising = solid.edges.filter((edge) => Math.abs(edge.startPoint.toTuple()[k] - edge.endPoint.toTuple()[k]) > 1 && !isOnBore(edge.startPoint.toTuple(), axis));
  assert.ok(rising.length >= 28, `${rising.length} edges`);
  return rising.flatMap((edge) => {
    const spots = [0, 0.25, 0.5, 0.75, 1].map((at) => edge.pointAt(at).toTuple());
    const radius = Math.hypot(spots[0][i], spots[0][j]);
    for (const p of spots) near(Math.hypot(p[i], p[j]), radius, 0.002);
    return spots.slice(1).map((p, n) => {
      const q = spots[n];
      return degrees(end * Math.atan2(q[i] * p[j] - q[j] * p[i], q[i] * p[i] + q[j] * p[j])) / (end * (p[k] - q[k]));
    });
  });
}

test('with "helix" the outline turns evenly on its way up, right-handed when it is positive', () => {
  const straight = measureVolume(made({ ...slanted, helix: undefined }));
  for (const helix of [20, -20]) {
    const solid = oneSoundSolid(made({ ...slanted, helix }));
    near(measureVolume(solid) / straight, 1, 0.01);
    near(across(solid)[2], 10, 0.01);
    sameCorners(cornersAt(solid, 10), cornersAt(solid, 0), Math.sign(helix) * TURNED);
    for (const slant of slantsOf(solid)) near(slant, (Math.sign(helix) * TURNED) / 10, 0.01);
  }
});

test('slanted teeth reach the top face at heights that do not divide evenly', () => {
  // A third of 6.4 or 14.8, taken three times, is a little more than the whole.
  for (const sizes of [{ teeth: 8, module: 1, helix: 20, h: 6.4, bore: 2 }, { teeth: 12, module: 2, helix: 30, h: 14.8, bore: 4 }]) {
    const { teeth, module, helix, h, bore } = sizes;
    const solid = oneSoundSolid(made({ ...gear, ...sizes }));
    const outlineAt = (height) => cornersAt(solid, height).filter(([x, y]) => Math.hypot(x, y) > bore / 2 + 0.01);
    sameCorners(outlineAt(h), outlineAt(0), degrees((h * Math.tan((helix * Math.PI) / 180)) / ((module * teeth) / 2)));
    oneSoundSolid(made({ ...gear, ...sizes, herringbone: true }));
  }
});

test('a herringbone gear has the same outline at both ends, and is turned the furthest halfway', () => {
  const solid = oneSoundSolid(made({ ...slanted, herringbone: true }));
  near(measureVolume(solid) / measureVolume(made({ ...slanted, helix: 0 })), 1, 0.01);
  sameCorners(cornersAt(solid, 10), cornersAt(solid, 0), 0);
  sameCorners(cornersAt(solid, 5), cornersAt(solid, 0), TURNED / 2);
});

test('the slant has the same hand along any axis, also on a long gear that turns far, and a ring takes it too', () => {
  const small = { ...slanted, teeth: 7, h: 30, helix: 45 };
  for (const axis of ['-Z', '+Y', '-X']) {
    for (const slant of slantsOf(oneSoundSolid(made({ ...small, axis })), axis)) near(slant, degrees(1 / 7), 0.1);
  }
  const smallRing = { ...ring, teeth: 20, od: 45 };
  const solid = oneSoundSolid(made({ ...smallRing, helix: 20 }));
  near(measureVolume(solid) / measureVolume(made(smallRing)), 1, 0.01);
});

test('the slant may be an expression, stays when the part is made larger, and says why it cannot be', () => {
  const size = (value, unit) => ({ label: 'x', value, unit, source: 'guess' });
  assert.deepEqual(build({ slant: size(10, 'deg') }, { ...slanted, teeth: 8, helix: '-slant*2' }).problems, []);
  const part = { ...emptyPart(), features: [{ ...slanted, herringbone: true }] };
  scaleWhole(part, 2);
  assert.deepEqual([part.features[0].helix, part.features[0].herringbone], [20, true]);
  for (const [bad, text] of [[{ helix: 46 }, 'helix must be from -45 to 45 degrees, not 46'], [{ helix: undefined, herringbone: true }, 'a herringbone gear needs a "helix", the slant of its teeth in degrees']]) {
    assert.deepEqual(build({}, { ...slanted, ...bad }).problems.filter((p) => p.level === 'error'), [{ id: 'gear', level: 'error', text }]);
  }
});

// Two cones that share the point at [0, 0, 0]: the first points up to it along Z, and the second lies on its +X side,
// with a gap where a tooth of the first is.
function bevels(one, two, shafts = 90, h = 6) {
  const module = 2;
  const between = (shafts * Math.PI) / 180;
  const deep = (own, other) => (module * (other + own * Math.cos(between))) / 2 / Math.sin(between); // from the wide end to the point
  const cone = (teeth, partner, turn) => ({ ...gear, module, teeth, partner, shafts, h, turn, at: [0, 0, -deep(teeth, partner)] });
  const first = made(cone(one, two, 0)).clone();
  // Drawn upright too, with a gap towards -X, and then leaned over about Y as far as the shafts are apart.
  const second = made(cone(two, one, 180 + 180 / two)).clone();
  return { first, second, shafts };
}

function sharedBy({ first, second, shafts }, one, two, turn) {
  const a = first.clone().rotate(turn, [0, 0, 0], [0, 0, 1]);
  const b = second.clone().rotate((-turn * one) / two, [0, 0, 0], [0, 0, 1]).rotate(-shafts, [0, 0, 0], [0, 1, 0]);
  // Only the side where they meet, which is within 5 mm of the plane of both axes: all the teeth of both take minutes.
  const side = made({ id: 'side', type: 'extrude', at: [30, 0, -60], depth: 60, shape: { kind: 'rect', w: 60, h: 14 } }).clone();
  return measureVolume(a.intersect(side).intersect(b.intersect(side)));
}

for (const [one, two, shafts] of [[20, 40, 90], [20, 20, 90], [15, 30, 60]]) {
  test(`gears of ${one} and ${two} teeth on shafts at ${shafts} degrees are cones that turn together`, () => {
    const pair = bevels(one, two, shafts);
    for (const body of [pair.first, pair.second]) oneSoundSolid(body);
    for (let i = 0; i < 5; i++) {
      const shared = sharedBy(pair, one, two, (360 / one / 5) * i);
      assert.ok(shared < 0.01, `they share ${shared} mm3 at place ${i}`);
    }
    const off = pair.first.clone().rotate(180 / one, [0, 0, 0], [0, 0, 1]);
    assert.ok(sharedBy({ ...pair, first: off }, one, two, 0) > 1, 'a tooth on a tooth runs into it');
  });
}

test('a cone gear is widest at its "at", has its bore, and lies along any axis', () => {
  const sizes = { ...gear, teeth: 20, partner: 40, h: 6 };
  for (const axis of ['+Z', '-Z', '+Y', '-X']) {
    const solid = oneSoundSolid(made({ ...sizes, axis }));
    const long = 'XYZ'.indexOf(axis[1]);
    across(solid).forEach((size, k) => near(size, k === long ? 6 : evaluate(gearAcross(sizes)), 0.05));
    near(solid.boundingBox.bounds[axis[0] === '+' ? 1 : 0][long], axis[0] === '+' ? 6 : -6, 0.01);
    const farthest = (along) => Math.max(...solid.edges.map((edge) => edge.startPoint.toTuple())
      .filter((p) => Math.abs(Math.abs(p[long]) - along) < 1e-6).map((p) => Math.hypot(...p.filter((_, k) => k !== long))));
    near(farthest(6) / farthest(0), 1 - 6 / 40, 1e-6); // the point is 40 from the wide end
    const round = solid.faces.filter((face) => face.geomType === 'CYLINDRE').map((face) => across(face).toSorted((a, b) => a - b));
    assert.ok(round.some(([, d, e]) => Math.abs(d - 6) < 0.01 && Math.abs(e - 6) < 0.01), 'the bore goes through');
  }
});

test('the angle of the cone does the same as the partner', () => {
  const sizes = { ...gear, teeth: 20, h: 6 };
  const [byPartner, byAngle] = [{ partner: 20 }, { cone: 45 }].map((more) => measureVolume(made({ ...sizes, ...more })));
  near(byPartner, byAngle, 1e-3);
  near(evaluate(gearAcross({ ...sizes, partner: 20 })), evaluate(gearAcross({ ...sizes, cone: 45 })), 1e-9);
});

test('a cone gear that cannot be made says why', () => {
  const cases = [
    [{ h: 20 }, 'a height of 20 mm is too much for this gear: its teeth shrink to nothing at the point of its cone, 20 mm from the wide end. Make "h" at most 18 mm, or use a larger module or more teeth'],
    [{ h: 10, bore: 20 }, 'a bore of 20 mm reaches the roots of the teeth, which are 16.75 mm across at the narrow end: make it smaller, or use more teeth or a larger module'],
    [{ partner: 5 }, 'the partner of a gear needs at least 6 teeth, not 5'],
    [{ shafts: 180 }, 'the angle between the shafts of two gears must be between 0 and 180 degrees, not 180'],
    [{ partner: 8, shafts: 150 }, 'a gear of 20 teeth would be too flat a cone here: use fewer teeth on it, more on its partner, or a smaller angle between the shafts'],
    [{ partner: undefined, cone: 90 }, 'the angle of the cone of a gear must be between 0 and 90 degrees, not 90'],
    [{ partner: undefined, shafts: 90 }, 'a gear with "shafts" also needs "partner", the number of teeth of the gear it meshes with'],
  ];
  for (const [bad, text] of cases) {
    const { problems } = build({}, { ...gear, teeth: 20, partner: 20, h: 6, ...bad });
    assert.deepEqual(problems.filter((p) => p.level === 'error'), [{ id: 'gear', level: 'error', text }]);
  }
});

test('making the whole part larger keeps the cone of a gear', () => {
  const part = { ...emptyPart(), features: [{ ...gear, partner: 40, shafts: 80 }, { ...gear, id: 'other', cone: 30 }] };
  scaleWhole(part, 2);
  const [{ partner, shafts }, { cone }] = part.features;
  assert.deepEqual({ partner, shafts, cone }, { partner: 40, shafts: 80, cone: 30 });
});
