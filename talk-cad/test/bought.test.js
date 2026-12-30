import { test } from './part.js';
import assert from 'node:assert/strict';
import { getOC, measureVolume } from 'replicad';
import { BOUGHT, boughtPart, boxAround, buySaid, hasLength, middleOf, openingFor, toBuy } from '../src/bought.js';
import { finish, withoutBought } from '../src/kernel.js';
import { buyAsked, emptyPart, onlyBought, paramsUsed, partsSaid, scaleWhole } from '../src/model.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const build = (...features) => kernel.build({ name: 't', params: {}, features, notes: [] });
const near = (got, want, slack = 0.01, what = '') => assert.ok(Math.abs(got - want) < slack, `${what} got ${got}, wanted ${want}`);
const servo = (part, more) => ({ id: 'servo', type: 'bought', part, axis: '+Z', at: [0, 0, 0], ...more });

const isSound = (solid) => {
  const check = new (getOC().BRepCheck_Analyzer)(solid.wrapped, true, false);
  try {
    return check.IsValid();
  } finally {
    check.delete();
  }
};

function made(...features) {
  assert.deepEqual(build(...features).problems, []);
  assert.equal(kernel.body().solids.length, 1);
  assert.ok(isSound(kernel.body().solids[0]));
  return kernel.body().clone();
}

const sized = (part) => boxAround(boughtPart(part));
const hex = (af, h) => [(2 * af) / Math.sqrt(3), af, h];
const outside = { // from the data sheets and the standards; the screws, rods, profiles and rails are 12 long
  'servo micro': [32.2, 11.8, 29],
  'servo standard': [53.6, 20, 42.9],
  'servo strong': [54.5, 20, 46.7],
  'stepper nema14': [35.2, 35.2, 57],
  'stepper nema17': [42.3, 42.3, 62],
  'stepper nema23': [56.4, 56.4, 61.6],
  'stepper nema34': [85.8, 85.8, 115],
  'stepper 28BYJ-48': [31, 42, 29],
  'flange motor 60mm': [73.3, 60, 136],
  'flange motor 80mm': [93.5, 80, 155.8],
  'gearmotor N20': [12, 10, 35.2],
  'gearmotor TT': [69.2, 22.5, 37.6],
  'harmonic reducer CSG-17': [79, 79, 45],
  'harmonic reducer CSG-25': [107, 107, 52],
  'cycloidal reducer Neco-25': [133, 133, 135.6],
  'bearing 623': [10, 10, 4],
  'bearing 625': [16, 16, 5],
  'bearing 626': [19, 19, 6],
  'bearing 608': [22, 22, 7],
  'bearing 6000': [26, 26, 8],
  'bearing 6001': [28, 28, 8],
  'bearing 6002': [32, 32, 9],
  'bearing 6004': [42, 42, 12],
  'bearing 6005': [47, 47, 12],
  'bearing 6006': [55, 55, 13],
  'bearing 6007': [62, 62, 14],
  'bearing 6008': [68, 68, 15],
  'bearing 6010': [80, 80, 16],
  'bearing 6800': [19, 19, 5],
  'bearing 6805': [37, 37, 7],
  'bearing 6806': [42, 42, 7],
  'bearing 6808': [52, 52, 7],
  'bearing 6810': [65, 65, 7],
  'bearing 30204': [47, 47, 15.25],
  'bearing 30205': [52, 52, 16.25],
  'bearing 30206': [62, 62, 17.25],
  'bearing 30208': [80, 80, 19.75],
  'bearing LM6UU': [12, 12, 19],
  'bearing LM8UU': [15, 15, 24],
  'bearing LM10UU': [19, 19, 29],
  'crossed-roller bearing RU42': [70, 70, 12],
  'crossed-roller bearing RU66': [95, 95, 15],
  'slewing bearing PRT-01-30': [100, 100, 29],
  'rod 3mm': [3, 3, 12],
  'rod 4mm': [4, 4, 12],
  'rod 5mm': [5, 5, 12],
  'rod 6mm': [6, 6, 12],
  'rod 8mm': [8, 8, 12],
  'rod 10mm': [10, 10, 12],
  'rod 12mm': [12, 12, 12],
  'rod end M5': [42, 18, 8],
  'rod end M6': [46, 20, 9],
  'rod end M8': [54, 24, 12],
  'coupling 5x5': [20, 20, 25],
  'coupling 5x8': [20, 20, 25],
  'coupling 6.35x8': [25, 25, 32],
  'coupling 8x8': [25, 25, 32],
  'screw M2': [3.8, 3.8, 14],
  'screw M2.5': [4.5, 4.5, 14.5],
  'screw M3': [5.5, 5.5, 15],
  'screw M4': [7, 7, 16],
  'screw M5': [8.5, 8.5, 17],
  'screw M6': [10, 10, 18],
  'screw M8': [13, 13, 20],
  'nut M2': hex(4, 1.6),
  'nut M2.5': hex(5, 2),
  'nut M3': hex(5.5, 2.4),
  'nut M4': hex(7, 3.2),
  'nut M5': hex(8, 4.7),
  'nut M6': hex(10, 5.2),
  'nut M8': hex(13, 6.8),
  'lock nut M3': hex(5.5, 4),
  'lock nut M4': hex(7, 5),
  'lock nut M5': hex(8, 5),
  'lock nut M6': hex(10, 6),
  'lock nut M8': hex(13, 8),
  'washer M2': [5, 5, 0.3],
  'washer M2.5': [6, 6, 0.5],
  'washer M3': [7, 7, 0.5],
  'washer M4': [9, 9, 0.8],
  'washer M5': [10, 10, 1],
  'washer M6': [12, 12, 1.6],
  'washer M8': [16, 16, 1.6],
  'heat-set insert M2': [3.6, 3.6, 4],
  'heat-set insert M2.5': [4.6, 4.6, 5.7],
  'heat-set insert M3': [4.6, 4.6, 5.7],
  'heat-set insert M4': [6.3, 6.3, 8.1],
  'heat-set insert M5': [7.1, 7.1, 9.5],
  'magnet 5x2': [5, 5, 2],
  'magnet 6x2': [6, 6, 2],
  'magnet 6x3': [6, 6, 3],
  'magnet 8x3': [8, 8, 3],
  'magnet 10x2': [10, 10, 2],
  'magnet 10x3': [10, 10, 3],
  'magnet 12x3': [12, 12, 3],
  'magnet 20x3': [20, 20, 3],
  'ball stud 8mm': [hex(7, 0)[0], 8, 23.2], // the corners of the collar stand out past the ball
  'ball stud 10mm': [10, 10, 28.5],
  'ball stud 13mm': [13, 13, 36],
  'lead screw T8': [8, 8, 12],
  'lead screw nut T8': [22, 22, 15],
  'profile 2020': [20, 20, 12],
  'profile 2040': [40, 20, 12],
  'linear rail MGN9': [12, 9, 6.5],
  'linear rail MGN12': [12, 12, 8],
  'carriage MGN9H': [39.9, 20, 8], // 10 and 13 high with the room below them
  'carriage MGN12H': [45.4, 27, 10],
  'pulley GT2-16 5mm': [13, 13, 14],
  'pulley GT2-20 5mm': [16, 16, 16],
  'pulley GT2-20 8mm': [16, 16, 16],
  'horn standard': [21, 21, 6.8], // with the head of the middle screw
  'horn micro': [32, 6.9, 4.5],
};
// What the parts from before the gear motor hold, in mm³, as they were built then: new shapes in the table must not change them.
const volumes = {
  'servo micro': 6641.36, 'servo standard': 30818.37, 'stepper nema14': 45639.81, 'stepper nema17': 69058.02, 'stepper nema23': 118052.52,
  'bearing 623': 263.01, 'bearing 608': 2124.34, 'bearing 6000': 3329.59, 'bearing 6001': 3699.54,
  'screw M2': 58.43, 'screw M2.5': 94.86, 'screw M3': 149.06, 'screw M4': 289.15, 'screw M5': 484.7, 'screw M6': 745.58, 'screw M8': 1540.34,
  'nut M2': 17.14, 'nut M2.5': 33.48, 'nut M3': 45.91, 'nut M4': 95.58, 'nut M5': 168.22, 'nut M6': 303.31, 'nut M8': 653.43,
};
const meltHoles = { // the holes the maker gives
  'heat-set insert M2': 3.2, 'heat-set insert M2.5': 4, 'heat-set insert M3': 4, 'heat-set insert M4': 5.6, 'heat-set insert M5': 6.4,
};
const lengthOf = (part) => (hasLength(part) ? { len: 12 } : {});
const block = { id: 'block', type: 'extrude', at: [0, 0, -60], depth: 100, shape: { kind: 'rect', w: 120, h: 80 } };

test('every bought part is one sound solid of its real size and fits in its own opening', () => {
  assert.deepEqual(BOUGHT, Object.keys(outside));
  const roomy = { ...block, at: [0, 0, -150], depth: 300, shape: { kind: 'rect', w: 300, h: 200 } }; // the largest motor leaves it in one piece
  for (const part of BOUGHT) {
    const solid = made(servo(part, lengthOf(part)));
    const [low, high] = solid.boundingBox.bounds;
    high.forEach((v, k) => near(v - low[k], outside[part][k]));
    if (part in volumes) near(measureVolume(solid), volumes[part]);
    for (const [place, gap] of [[{}, 0], [{ axis: '+X' }, 0.2]]) {
      const own = made(servo(part, { ...lengthOf(part), ...place }));
      const holed = made(roomy, servo(part, { ...lengthOf(part), ...place, op: 'cut', gap }));
      const grip = part in meltHoles ? (disc(outside[part][0]) - disc(meltHoles[part])) * outside[part][2] : 0;
      near(measureVolume(holed.intersect(own)), grip, 1e-6, `${part} ${JSON.stringify(place)} with a gap of ${gap}`);
    }
  }
});

test('an M3 screw 12 long is 12 mm below its head', () => {
  const [low, high] = made(servo('screw M3', { len: 12 })).boundingBox.bounds;
  near(low[2], -12);
  near(high[2], 3);
});

const cutOut = (part, more) => 120 * 80 * 100 - measureVolume(made(block, servo(part, { ...more, op: 'cut' })));
const disc = (d) => Math.PI * (d / 2) ** 2;

test('each kind cuts the room it needs', () => {
  near(cutOut('screw M3', { len: 12 }), disc(5.5) * 3 + disc(3.4) * 12);
  near(cutOut('screw M3', { len: 12, gap: 0.5 }), disc(6.5) * 3 + disc(4) * 12.5);
  near(cutOut('nut M3', { gap: 0.1 }), 5.7 ** 2 * (Math.sqrt(3) / 2) * 2.6);
  near(cutOut('bearing 608', { gap: 0.1 }), disc(22.2) * 7);
  const plate = { ...block, at: [0, 0, 0], depth: 2 };
  near(measureVolume(made(plate, servo('stepper nema17', { op: 'cut', gap: 0.1 }))), 2 * (120 * 80 - disc(22.2) - 4 * disc(3.4)));
});

test('washers and lock nuts have the hole of their size, and their opening leaves the gap all round', () => {
  const hexagon = (af) => af ** 2 * (Math.sqrt(3) / 2);
  const washers = { M2: 2.2, 'M2.5': 2.7, M3: 3.2, M4: 4.3, M5: 5.3, M6: 6.4, M8: 8.4 };
  for (const [size, bore] of Object.entries(washers)) {
    const [d, , t] = outside[`washer ${size}`];
    near(measureVolume(made(servo(`washer ${size}`))), (disc(d) - disc(bore)) * t, 0.01, size);
    near(cutOut(`washer ${size}`, { gap: 0.2 }), disc(d + 0.4) * (t + 0.4), 0.01, size);
  }
  for (const bore of [3, 4, 5, 6, 8]) {
    const part = `lock nut M${bore}`;
    const [, af, h] = outside[part];
    near(measureVolume(made(servo(part))), (hexagon(af) - disc(bore)) * h, 0.01, part);
    near(cutOut(part, { gap: 0.2 }), hexagon(af + 0.4) * (h + 0.4), 0.01, part);
  }
});

test('the hole for an insert is as wide as its maker says, whatever the gap', () => {
  for (const [part, hole] of Object.entries(meltHoles)) {
    const long = outside[part][2];
    for (const gap of [0, 0.2, 0.5]) near(cutOut(part, { gap }), disc(hole) * (long + 2 * gap));
  }
  const [low, high] = made(servo('heat-set insert M3')).boundingBox.bounds;
  near(low[2], -5.7);
  near(high[2], 0);
});

test('a magnet lies behind the face that shows, in a pocket as deep as it is plus the gap', () => {
  const [low, high] = made(servo('magnet 6x3')).boundingBox.bounds;
  near(low[2], -3);
  near(high[2], 0);
  const plate = { ...block, at: [0, 0, -10], depth: 10 };
  const pocket = servo('magnet 6x3', { id: 'pocket', op: 'cut', gap: 0.2 });
  near(measureVolume(made(plate, pocket)), 120 * 80 * 10 - disc(6.4) * 3.2);
  assert.deepEqual(build(plate, pocket, servo('magnet 6x3', { group: 'magnets' })).problems, []);
});

const ballOf = (d) => (Math.PI * d ** 3) / 6;
const studs = { // ball, thread, its length, from the collar to the centre of the ball, across the flats: the table of the maker
  'ball stud 8mm': [8, 5, 10.2, 9, 7], 'ball stud 10mm': [10, 6, 12.5, 11, 8], 'ball stud 13mm': [13, 8, 16.5, 13, 11],
};

test('a ball stud has its ball around "at", and its neck, collar and shank behind it', () => {
  for (const [part, [ball, thread, long, up, af]] of Object.entries(studs)) {
    const solid = made(servo(part));
    const [low, high] = solid.boundingBox.bounds;
    near(high[2], ball / 2, 0.01, part);
    near(low[2], -up - long, 0.01, part);
    // The neck, half as wide as the ball, meets it where the ball is that wide.
    const [r, meets] = [ball / 2, (ball / 4) * Math.sqrt(3)];
    const cap = (Math.PI * (r - meets) ** 2 * (2 * r + meets)) / 3;
    const collar = ball / 6;
    const want = ballOf(ball) - cap + disc(ball / 2) * (up - collar - meets) + af ** 2 * (Math.sqrt(3) / 2) * collar + disc(thread) * long;
    near(measureVolume(solid), want, 0.01, part);
  }
});

test('the opening for a ball stud leaves the gap all round its ball, whichever way it points', () => {
  const at = [3, 4, 5];
  for (const [part, [ball]] of Object.entries(studs)) {
    for (const axis of ['+Z', '-Z', '+X']) {
      const holed = made(block, servo(part, { at, axis, op: 'cut', gap: 0.2 }));
      const probe = (d) => made({ id: 'probe', type: 'sphere', at, d });
      assert.ok(measureVolume(holed.intersect(probe(ball + 0.39))) < 1e-6, `${part} ${axis} is free for 0.2 mm`);
      // On the side away from the neck, a ball that is larger than the opening meets the rest all round.
      const half = made({ id: 'half', type: 'cylinder', axis, at, d: 40, h: 20 });
      near(measureVolume(holed.intersect(probe(ball + 0.6)).intersect(half)), (ballOf(ball + 0.6) - ballOf(ball + 0.4)) / 2, 0.01, `${part} ${axis}`);
    }
  }
});

test('a ball can also be a hollow, and counts for the box and the middle of a part', () => {
  const stud = boughtPart('ball stud 10mm');
  const whole = measureVolume(made(servo('ball stud 10mm', { at: [1, 2, 3] })));
  stud.hollows = [{ ball: 4, at: [0, 0], mid: 2 }];
  try {
    near(measureVolume(made(servo('ball stud 10mm', { at: [1, 2, 4] }))), whole - ballOf(4));
  } finally {
    delete stud.hollows;
  }
  const solids = [{ ball: 4, at: [1, 2], mid: 3 }, { ball: 4, at: [1, 2], mid: 7 }];
  assert.deepEqual(boxAround({ solids }), [[-1, 0, 1], [3, 4, 9]]);
  middleOf({ solids }).forEach((v, k) => near(v, [1, 2, 5][k]));
});

test('the opening of every other part still grows by the gap', () => {
  const gap = 0.3;
  for (const part of BOUGHT.filter((name) => !(name in meltHoles))) {
    const { solids } = boughtPart(part, 12);
    openingFor({ solids }, gap).forEach((open, i) => {
      const { box, ball, wide, d, af, clear = 0, seat, open: end, from, to } = solids[i];
      const deeper = seat ? 0 : gap;
      if (ball) {
        assert.deepEqual(open, { ...solids[i], ball: ball + 2 * gap, ...(wide && { wide: wide + 2 * gap }) }, part);
        return;
      }
      if (box) {
        const [low, high] = box;
        assert.deepEqual(open.box, [[low[0] - gap, low[1] - gap, low[2] - deeper], [high[0] + gap, high[1] + gap, high[2] + deeper]], part);
        return;
      }
      assert.deepEqual([open.d, open.af, open.from, open.to], [d && Math.max(d + 2 * gap, clear), af && af + 2 * gap, from - deeper, end ?? to + deeper], part);
    });
  }
});

test('an insert in its hole does not run through the plastic, and one without a hole does', () => {
  const plate = { id: 'plate', type: 'extrude', at: [0, 0, -10], depth: 10, shape: { kind: 'rect', w: 60, h: 40 } };
  const at = [[-10, 0, 0], [10, 0, 0]];
  const of = (part, more) => ({ type: 'bought', part, axis: '+Z', at, ...more });
  const overlaps = (...features) => build(...features).problems.filter((p) => p.kind === 'overlap').map((p) => p.groups);
  for (const part of Object.keys(meltHoles)) {
    const hole = of(part, { id: 'hole', op: 'cut', gap: 0.2 });
    const inserts = of(part, { id: 'inserts', group: 'inserts' });
    assert.deepEqual(build(plate, hole, inserts).problems, [], part);
    assert.deepEqual(overlaps(plate, inserts), [['inserts', '']], part);
  }
  const hole = of('heat-set insert M3', { id: 'hole', op: 'cut', gap: 0.2 });
  const inserts = of('heat-set insert M3', { id: 'inserts', group: 'inserts' });
  const twin = (move) => ({ id: 'twin', type: 'copy', group: 'twin', of: 'inserts', move });
  const moved = { ...hole, id: 'more', at: at.map(([x, y, z]) => [x, y + 12, z]) };
  assert.deepEqual(overlaps(plate, hole, moved, inserts, twin([0, 12, 0])), []);
  assert.deepEqual(overlaps(plate, hole, inserts, twin([0, 12, 0])), [['twin', '']]);
});

test('a screw whose thread bites into a narrower hole does not run through the piece, and one without room for its core does', () => {
  const body = { id: 'body', type: 'extrude', at: [0, 0, -20], depth: 20, shape: { kind: 'rect', w: 60, h: 40 } };
  const hole = (d, depth = 'through', at = [0, 0, 0]) => ({ id: 'bore', type: 'hole', axis: '-Z', at, d, depth });
  const overlaps = (...features) => build(...features).problems.filter((p) => p.kind === 'overlap').map((p) => p.groups);
  const drills = { M2: 1.7, 'M2.5': 2.1, M3: 2.6, M4: 3.4, M5: 4.3, M6: 5.2, M8: 6.9 };
  assert.deepEqual(Object.keys(drills).map((size) => `screw ${size}`), BOUGHT.filter((part) => part.startsWith('screw ')));
  const told = [['screws', '']];
  for (const [size, d] of Object.entries(drills)) {
    const screw = (more) => ({ id: 'screw', type: 'bought', part: `screw ${size}`, len: 12, axis: '+Z', at: [0, 0, 0], group: 'screws', ...more });
    assert.deepEqual(build(body, hole(d), screw()).problems, [], size);
    if (!['M3', 'M8'].includes(size)) continue; // the faults go the same way for every size
    assert.deepEqual(overlaps(body, screw()), told, `${size} without a hole`);
    assert.deepEqual(overlaps(body, hole(d, 'through', [d / 2, 0, 0]), screw()), told, `${size} beside its hole`);
    assert.deepEqual(overlaps(body, hole(0.7 * d), screw()), told, `${size} in a hole narrower than its core`);
    assert.deepEqual(overlaps(body, hole(d, 8), screw()), told, `${size} too long for its hole`);
    assert.deepEqual(overlaps(body, hole(d), screw({ at: [0, 0, -1] })), told, `${size} with its head in the piece`);
  }
  const screw = { id: 'screw', type: 'bought', part: 'screw M3', len: 12, axis: '+Z', at: [0, 0, 0], group: 'screws' };
  const twin = { id: 'twin', type: 'copy', group: 'twin', of: 'screws', move: [15, 0, 0] };
  assert.deepEqual(overlaps(body, hole(2.6), { ...hole(2.6, 'through', [15, 0, 0]), id: 'more' }, screw, twin), []);
  assert.deepEqual(overlaps(body, hole(2.6), screw, twin), [['twin', '']]);
  assert.match(build(body, screw).problems[0].text, /by about 3 mm along/);
});

test('a screw on a moving piece does not run into the hole its thread bites into, and one with no hole on its way does', () => {
  const body = { id: 'body', type: 'extrude', at: [0, 0, -20], depth: 20, shape: { kind: 'rect', w: 60, h: 40 } };
  const hole = (d) => ({ id: 'bore', type: 'hole', axis: '-Z', at: [0, 0, 0], d, depth: 'through' });
  const meets = (part, up, ...features) => {
    const screw = { id: 'screw', type: 'bought', part, len: 12, axis: '+Z', at: [0, 0, up], group: 'screws' };
    const joint = { id: 'drive', group: 'screws', type: 'slide', axis: '+Z', at: [0, 0, 0], min: -up, max: 14 - up, now: 0 };
    const { problems } = kernel.build({ name: 't', params: {}, features: [...features, screw], joints: [joint], notes: [] });
    assert.deepEqual(problems, []);
    return finish(kernel.touch()).map((p) => p.id);
  };
  for (const [part, d] of [['screw M3', 2.6], ['screw M8', 6.55]]) {
    for (const up of [0, 12]) assert.deepEqual(meets(part, up, body, hole(d)), [], `${part} from ${up}`);
    assert.deepEqual(meets(part, 12, body), ['drive'], part);
  }
  assert.deepEqual(meets('screw M8', 12, body, hole(4)), ['drive']);
});

test('a bearing is open in the middle and has a groove between its rings on both faces', () => {
  const wide = 7;
  near(measureVolume(made(servo('bearing 608'))), wide * (disc(22) - disc(8)) - 0.2 * wide * (disc(17.8) - disc(12.2)));
});

test('a tapered bearing is a plain ring', () => {
  near(measureVolume(made(servo('bearing 30206'))), 17.25 * (disc(62) - disc(30)));
});

const bores = {
  623: 3, 625: 5, 626: 6, 608: 8, 6000: 10, 6001: 12, 6002: 15, 6004: 20, 6005: 25, 6006: 30, 6007: 35, 6008: 40, 6010: 50,
  6800: 10, 6805: 25, 6806: 30, 6808: 40, 6810: 50, 30204: 20, 30205: 25, 30206: 30, 30208: 40, LM6UU: 6, LM8UU: 8, LM10UU: 10,
};

test('every bearing goes on its shaft and sits in a seat as wide and deep as it is', () => {
  const bearings = BOUGHT.filter((name) => name.startsWith('bearing'));
  assert.deepEqual(bearings.map((name) => name.split(' ')[1]).sort(), Object.keys(bores).sort());
  for (const part of bearings) {
    const bore = bores[part.split(' ')[1]];
    const [d, , wide] = outside[part];
    const solid = made(servo(part));
    const rod = (across) => made({ id: 'rod', type: 'cylinder', at: [0, 0, 0], d: across, h: wide });
    assert.ok(measureVolume(solid.intersect(rod(bore))) < 1e-6, `${part} is open for its shaft`);
    assert.ok(measureVolume(solid.intersect(rod(bore + 0.1))) > 0.1, `${part} is no wider than its shaft`);
    const room = { ...block, shape: { kind: 'rect', w: 120, h: 120 } };
    near(120 * 120 * 100 - measureVolume(made(room, servo(part, { op: 'cut', gap: 0.1 }))), disc(d + 0.2) * wide);
  }
});

for (const [part, bore, bottom, wide, apart] of [
  ['bearing LM6UU', 6, 11.5, 1.1, 13.5], ['bearing LM8UU', 8, 14.3, 1.1, 17.5], ['bearing LM10UU', 10, 18, 1.3, 22],
]) {
  test(`a ${part} has its bore and two ring grooves, and cuts a plain bore`, () => {
    const [d, , long] = outside[part];
    const solid = made(servo(part));
    near(measureVolume(solid), long * (disc(d) - disc(bore)) - 2 * wide * (disc(d) - disc(bottom)));
    const middle = made({ id: 'middle', type: 'cylinder', at: [0, 0, (long - apart) / 2], d: 30, h: apart });
    near(measureVolume(solid.intersect(middle)), apart * (disc(d) - disc(bore)) - 2 * wide * (disc(d) - disc(bottom)));
    near(cutOut(part, { gap: 0.1 }), disc(d + 0.2) * long);
  });
}

// From the data sheets: each circle as [holes, circle, diameter in the bearing, diameter in the pieces].
const turning = {
  'crossed-roller bearing RU42': { bore: 20, inner: [6, 28, 3, 3.4], outer: [6, 57, 3.4, 3.4] },
  'crossed-roller bearing RU66': { bore: 35, inner: [8, 45, 4, 4.5], outer: [8, 83, 4.5, 4.5] },
  'slewing bearing PRT-01-30': { bore: 30, inner: [8, 42.5, 4, 4.5], outer: [8, 91, 4.5, 4.5] },
};
// How much of a solid lies within a rod that stands on each hole of a circle, one number for each hole.
const atHoles = (solid, [count, circle], d, from, h) => Array.from({ length: count }, (_, i) => {
  const at = [Math.cos, Math.sin].map((f) => (f((2 * Math.PI * i) / count) * circle) / 2);
  return measureVolume(solid.intersect(made({ id: 'pin', type: 'cylinder', at: [...at, from + h / 2], d, h })));
});

for (const [part, { bore, ...rings }] of Object.entries(turning)) {
  test(`a ${part} has open holes in both rings, and the pieces on either side get the same circles`, () => {
    const [across, , high] = outside[part];
    const solid = made(servo(part));
    near(measureVolume(solid.intersect(made({ id: 'rod', type: 'cylinder', at: [0, 0, high / 2], d: bore, h: high }))), 0);
    for (const [name, ring] of Object.entries(rings)) {
      for (const lost of atHoles(solid, ring, ring[2], 0, high)) near(lost, 0, 0.01, name);
      for (const left of atHoles(solid, ring, ring[2] + 0.2, 0, high)) assert.ok(left > 0.1, `${name} is no wider`);
    }
    const [inner, outer] = [rings.inner, rings.outer];
    for (const from of [-5, high + 2]) {
      const plate = { id: 'plate', type: 'extrude', at: [0, 0, from], depth: 3, shape: { kind: 'rect', w: 120, h: 120 } };
      const holed = made(plate, servo(part, { op: 'cut', gap: 0.2 }));
      near(measureVolume(holed), 3 * (120 * 120 - inner[0] * disc(inner[3]) - outer[0] * disc(outer[3])));
      for (const ring of [inner, outer]) for (const left of atHoles(holed, ring, ring[3], from, 3)) near(left, 0);
    }
    assert.equal(boughtPart(part).solids[0].d, across);
    assert.equal(buySaid([{ part, count: 1 }], buyAsked('what bearings do i need')), `To buy: 1 ${part.split(' ').at(-1)} ${part.split(' ').slice(0, -1).join(' ')}.`);
  });
}

test('a crossed-roller bearing has a groove between its rings and sunk heads in the outer one', () => {
  const heads = 6 * (disc(6.5) - disc(3.4)) * 3.3;
  near(measureVolume(made(servo('crossed-roller bearing RU42'))), 12 * (disc(70) - disc(20) - 6 * disc(3) - 6 * disc(3.4)) - 2.4 * (disc(47) - disc(37)) - heads);
});

test('a piece on the outer ring of a slewing bearing lies flat on it and clears the inner ring', () => {
  const part = 'slewing bearing PRT-01-30';
  const table = made({ id: 'table', type: 'extrude', at: [0, 0, 19.5], depth: 20, shape: { kind: 'circle', d: 110 } }, servo(part, { op: 'cut', gap: 0.2 }));
  near(measureVolume(table.intersect(made(servo(part)))), 0);
  near(measureVolume(table), 20 * disc(110) - 10.5 * disc(82.4) - 8 * 9 * disc(4.5) - 8 * 19.5 * disc(4.5));
});

for (const [part, first, second] of [['coupling 5x5', 5, 5], ['coupling 5x8', 5, 8], ['coupling 6.35x8', 6.35, 8], ['coupling 8x8', 8, 8]]) {
  test(`a ${part} has its first bore at "at" and its second at the other end, and its opening is wider by the gap`, () => {
    const [d, , long] = outside[part];
    const half = long / 2;
    for (const [axis, way] of [['+Z', 1], ['-Z', -1]]) {
      const solid = made(servo(part, { axis }));
      const [low, high] = solid.boundingBox.bounds;
      near(way > 0 ? low[2] : high[2], 0);
      for (const [bore, from] of [[first, 0], [second, half]]) {
        const end = made({ id: 'end', type: 'cylinder', axis, at: [0, 0, way * from], d: d + 1, h: half });
        near(measureVolume(solid.intersect(end)), half * (disc(d) - disc(bore)));
        const shaft = made({ id: 'shaft', type: 'cylinder', axis, at: [0, 0, way * from], d: bore, h: half });
        assert.ok(measureVolume(solid.intersect(shaft)) < 1e-6, `open for a shaft of ${bore}`);
      }
    }
    near(cutOut(part), disc(d) * long);
    near(cutOut(part, { gap: 0.2 }), disc(d + 0.4) * (long + 0.4));
  });
}

test('a lead screw nut has its bore and four screw holes in the flange, which lies on the carriage', () => {
  const part = 'lead screw nut T8';
  const solid = made(servo(part));
  const [low, high] = solid.boundingBox.bounds;
  near(low[2], -5);
  near(high[2], 10);
  near(measureVolume(solid), 11.5 * disc(10.2) + 3.5 * (disc(22) - 4 * disc(3.5)) - 15 * disc(8));
  for (const at of [[8, 0, -5], [0, 8, -5], [-8, 0, -5], [0, -8, -5], [0, 0, -5]]) {
    const pin = made({ id: 'pin', type: 'cylinder', at, d: at[0] || at[1] ? 3.48 : 7.98, h: 15 });
    assert.ok(measureVolume(solid.intersect(pin)) < 1e-6, `open at ${at}`);
  }
  const carriage = { ...block, at: [0, 0, 0], depth: 8 };
  near(measureVolume(made(carriage, servo(part, { op: 'cut', gap: 0.1 }))), 8 * (120 * 80 - disc(10.4) - 4 * disc(3.5)));
});

for (const [part, wide, bores, slots, rooms] of [
  ['profile 2020', 20, [0], [[0, 10], [0, -10], [10, 0], [-10, 0]], 0],
  ['profile 2040', 40, [-10, 10], [[-10, 10], [10, 10], [-10, -10], [10, -10], [20, 0], [-20, 0]], 12 * 6 + 4 * 10],
]) {
  test(`a ${part} has a bore and slots that are wider inside, and cuts a plain block`, () => {
    const len = 300;
    const solid = made(servo(part, { len }));
    solid.boundingBox.bounds.forEach((corner, i) => corner.forEach((v, k) => near(v, [[-wide / 2, -10, 0], [wide / 2, 10, len]][i][k])));
    near(measureVolume(solid), len * (wide * 20 - slots.length * (6 * 6 + 6 * 1) - bores.length * disc(4.2) - rooms), 0.1);
    const box = (x, y, w, h) => made({ id: 'bar', type: 'extrude', at: [x, y, 0], depth: len, shape: { kind: 'rect', w, h } });
    const filled = (bar) => measureVolume(solid.intersect(bar));
    for (const x of bores) assert.ok(filled(made({ id: 'pin', type: 'cylinder', at: [x, 0, 0], d: 4.18, h: len })) < 1e-6, `a bore at ${x}`);
    for (const [x, y] of slots) {
      const onEnd = y === 0;
      const across = (deep, w, h) => (onEnd ? box(x - Math.sign(x) * deep, 0, h, w) : box(x, y - Math.sign(y) * deep, w, h));
      assert.ok(filled(across(3, 5.98, 5.98)) < 1e-6, `a slot at ${x}, ${y}`);
      assert.ok(filled(across(2.5, 11.98, 0.98)) < 1e-6, `wider inside at ${x}, ${y}`);
      near(filled(across(1, 8, 2)), 2 * 2 * len, 0.1); // the lips on both sides of the mouth
    }
    near(cutOut(part, { len: 12, gap: 0.2 }), (wide + 0.4) * 20.4 * 12.4);
  });
}

test('profiles are counted by length and left out of the files for printing', () => {
  const profile = (id, size, len, at) => ({ id, type: 'bought', group: 'frame', part: `profile ${size}`, len, at });
  const part = partOf(
    bracket,
    profile('posts', 2020, 300, [[0, 0, 0], [60, 0, 0], [0, 60, 0], [60, 60, 0]]),
    profile('short', 2020, 200, [120, 0, 0]),
    profile('rail', 2040, 300, [120, 60, 0]),
    servo('screw M3', { len: 12, group: 'screws', at: [0, 0, 400] }),
  );
  const bought = kernel.buildToPrint(part);
  assert.equal(kernel.bodies().length, 1);
  near(measureVolume(kernel.body()), 120 * 60 * 26);
  const profiles = '4 2020 profiles 300 long, 1 2020 profile 200 long, 1 2040 profile 300 long';
  assert.equal(toBuy(bought), `${profiles}, 1 M3 screw 12 long`);
  for (const words of ['what profiles do i need', 'how many extrusions do i need to buy', 'which extrusion do i need']) {
    assert.equal(buySaid(bought, buyAsked(words)), `To buy: ${profiles}.`, words);
  }
  assert.equal(buySaid([], buyAsked('what extrusions do i need')), 'The model has no extrusions to buy.');
});

for (const [part, d] of [['rod 8mm', 8], ['rod 3mm', 3], ['lead screw T8', 8]]) {
  test(`a ${part} runs from "at" along its axis, as long as asked`, () => {
    const solid = made(servo(part, { len: 300, axis: '+X', at: [5, 6, 7] }));
    [[5, 6 - d / 2, 7 - d / 2], [305, 6 + d / 2, 7 + d / 2]].forEach((corner, i) => corner.forEach((v, k) => near(solid.boundingBox.bounds[i][k], v)));
    near(measureVolume(solid), disc(d) * 300);
    const needs = `"${part}" needs a "len" of more than 0: its whole length, in mm`;
    assert.ok(build(servo(part)).problems.some((p) => p.level === 'error' && p.text === needs));
  });
}

for (const [rail, carriage, { wide, high, pitch, end, deep, top, long, under, along, across, thread }] of [
  ['linear rail MGN9', 'carriage MGN9H', { wide: 9, high: 6.5, pitch: 20, end: 7.5, deep: 3.5, top: 10, long: 39.9, under: 2, along: 16, across: 15, thread: 3 }],
  ['linear rail MGN12', 'carriage MGN12H', { wide: 12, high: 8, pitch: 25, end: 10, deep: 4.5, top: 13, long: 45.4, under: 3, along: 20, across: 20, thread: 3.5 }],
]) {
  const len = 5 * pitch + 2 * end; // a standard length, with 6 holes
  const plate = (z) => ({ ...block, at: [0, 0, z], depth: 5, shape: { kind: 'rect', w: 400, h: 80 } });
  const pin = ([x, y], d, from, h) => made({ id: 'pin', type: 'cylinder', at: [x, y, from], d, h });

  test(`a ${rail} has the maker's row of screw holes, and so does the piece under it`, () => {
    const solid = made(servo(rail, { len }));
    near(measureVolume(solid), len * wide * high - 6 * (disc(6) * deep + disc(3.5) * (high - deep)));
    const under = made(plate(-5), servo(rail, { len, op: 'cut', gap: 0.2 }));
    near(measureVolume(under), 5 * (400 * 80 - 6 * disc(3.4)));
    for (let i = 0; i < 6; i++) {
      const at = [end + i * pitch, 0];
      assert.ok(measureVolume(solid.intersect(pin(at, 3.48, 0, high))) < 1e-6);
      assert.ok(measureVolume(under.intersect(pin(at, 3.38, -5, 5))) < 1e-6);
    }
  });

  test(`a ${rail} of any length has the same distance at both ends, and a short one no hole that breaks out`, () => {
    for (const any of [1, 2 * end - 1, 2 * end, 100, 123.4, 300]) {
      const xs = boughtPart(rail, any).screws.at.map(([x]) => x);
      assert.equal(xs.length > 0, any >= 2 * end, `${any} long`);
      if (!xs.length) continue;
      near(xs[0], any - xs.at(-1));
      assert.ok(xs[0] > end - 1e-6 && xs[0] < end + pitch / 2, `${any} long starts at ${xs[0]}`);
      xs.slice(1).forEach((x, i) => near(x - xs[i], pitch));
    }
  });

  test(`a ${carriage} goes along the whole ${rail} without touching it, whichever way it points`, () => {
    for (const [place, way] of [[{}, [1, 0, 0]], [{ axis: '-Y' }, [1, 0, 0]], [{ axis: '+X' }, [0, 1, 0]], [{ rot: { axis: '+Z', deg: 90 } }, [0, 1, 0]]]) {
      const [on, slider] = [made(servo(rail, { ...place, len })), made(servo(carriage, place))];
      const swept = (by) => slider.clone().translate(way.map((v) => v * by));
      for (const part of [0, 0.25, 0.5, 0.75, 1]) assert.ok(measureVolume(on.intersect(swept(part * (len - long)))) < 1e-6, `${JSON.stringify(place)} at ${part}`);
      const k = way.indexOf(1);
      near(swept(len - long).boundingBox.bounds[1][k], on.boundingBox.bounds[1][k]);
    }
    const [low, up] = made(servo(carriage)).boundingBox.bounds;
    near(low[2], under);
    near(up[2], top);
  });

  test(`a ${carriage} has four screw holes in its top, and the plate on it gets the same`, () => {
    const solid = made(servo(carriage));
    const over = made(plate(top), servo(carriage, { op: 'cut', gap: 0.2 }));
    near(measureVolume(over), 5 * (400 * 80 - 4 * disc(3.4)));
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      const at = [(long + x * along) / 2, (y * across) / 2];
      assert.ok(measureVolume(solid.intersect(pin(at, 2.98, top - thread, thread))) < 1e-6);
      near(measureVolume(solid.intersect(pin(at, 4, top - thread, thread))), (disc(4) - disc(3)) * thread);
      assert.ok(measureVolume(over.intersect(pin(at, 3.38, top, 5))) < 1e-6);
    }
  });
}

for (const [part, bore, over, seat, hub] of [
  ['pulley GT2-16 5mm', 5, 9.678, 7, 5], ['pulley GT2-20 5mm', 5, 12.224, 7.5, 6.5], ['pulley GT2-20 8mm', 8, 12.224, 7.5, 6.5],
]) {
  const [d, , long] = outside[part];

  test(`a ${part} has its bore, and a seat between two rims with its middle at "at"`, () => {
    const solid = made(servo(part));
    const [low, high] = solid.boundingBox.bounds;
    near(low[2], -seat / 2 - 1);
    near(high[2], seat / 2 + 1 + hub);
    near(measureVolume(solid), long * (disc(d) - disc(bore)) - seat * (disc(d) - disc(over)), 0.1);
    const rod = (across) => made({ id: 'rod', type: 'cylinder', at: [0, 0, low[2]], d: across, h: long });
    assert.ok(measureVolume(solid.intersect(rod(bore))) < 1e-6, 'open for its shaft');
    assert.ok(measureVolume(solid.intersect(rod(bore + 0.1))) > 0.1, 'no wider than its shaft');
  });

  test(`the opening for a ${part} is larger all round, with room for the belt`, () => {
    const gap = 0.3;
    near(cutOut(part, { gap }), disc(d + 2 * gap) * (long + 2 * gap) - (seat - 2 * gap) * (disc(d + 2 * gap) - disc(d)));
    const solid = made(servo(part));
    const holed = made(block, servo(part, { op: 'cut', gap }));
    for (const way of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const moved = (by) => measureVolume(holed.intersect(solid.clone().translate(way.map((v) => v * by))));
      assert.ok(moved(gap - 0.01) < 1e-6, `room towards ${way}`);
      assert.ok(moved(gap + 0.05) > 0.1, `no more than the gap towards ${way}`);
    }
  });
}

const rodEnds = { // bore and thread, ring, its thickness, ball along the bore, its flat ends, to the end of the shank, thread, tilt: the table of the maker
  'rod end M5': [5, 18, 6, 8, 7.7, 33, 19, 13], 'rod end M6': [6, 20, 6.75, 9, 8.9, 36, 21, 13], 'rod end M8': [8, 24, 9, 12, 10.4, 42, 25, 14],
};

test('a rod end has its ball around "at" with the bore open along "axis", and its shank along the first sketch direction', () => {
  for (const [part, [bore, ring, , ball, flat, end, long, tilts]] of Object.entries(rodEnds)) {
    assert.equal(boughtPart(part).tilts, tilts);
    const solid = made(servo(part, { at: [1, 2, 3] }));
    solid.boundingBox.bounds.forEach((corner, i) => corner.forEach((v, k) => near(v, [[1 - ring / 2, 2 - ring / 2, 3 - ball / 2], [1 + end, 2 + ring / 2, 3 + ball / 2]][i][k], 0.01, part)));
    const filled = (d, h, from, more) => measureVolume(solid.intersect(made({ id: 'pin', type: 'cylinder', at: [1, 2, 3 + from], d, h, ...more })));
    assert.ok(filled(bore, ball, -ball / 2) < 1e-6, `${part} is open for its bolt`);
    assert.ok(filled(bore + 0.1, ball, -ball / 2) > 0.1, `${part} is no wider than its bolt`);
    near(filled(ring, 0.001, ball / 2 - 0.001) / 0.001, disc(flat) - disc(bore), 0.05, `${part} has flat ends`);
    near(filled(ring, long, 0, { axis: '+X', at: [1 + end - long, 2, 3] }), disc(bore) * long, 0.01, `${part} has its thread`);
  }
});

test('the opening for a rod end leaves the gap around ring, ball and shank, whichever way it points', () => {
  const gap = 0.3;
  for (const [part, [bore, ring, t, ball, , end, long]] of Object.entries(rodEnds)) {
    const holed = made(block, servo(part, { op: 'cut', gap }));
    const filled = (pin) => measureVolume(holed.intersect(made({ id: 'pin', type: 'cylinder', at: [0, 0, 0], ...pin })));
    const around = { d: ring + 2 * gap, h: t + 2 * gap, at: [0, 0, -t / 2 - gap] };
    assert.ok(filled(around) < 1e-6, `${part} has room around its ring`);
    assert.ok(filled({ ...around, d: around.d + 0.1 }) > 0.1, `${part} has no more than that`);
    const clear = { 5: 5.5, 6: 6.6, 8: 9 }[bore];
    const shank = { axis: '+X', at: [end - long, 0, 0], h: long + gap, d: Math.max(clear, bore + 2 * gap) };
    assert.ok(filled(shank) < 1e-6, `${part} has room around its shank`);
    assert.ok(filled({ ...shank, d: shank.d + 0.1 }) > 0.1, `${part} has no more than that`);
    assert.ok(filled({ d: bore, h: ball + 2 * gap, at: [0, 0, -ball / 2 - gap] }) < 1e-6, `${part} has room for its ball`);
    for (const place of [{ axis: '-Y' }, { axis: '+X' }, { rot: { axis: '+Z', deg: 180 } }]) {
      const own = made(servo(part, place));
      near(measureVolume(own), measureVolume(made(servo(part))), 0.01, `${part} ${JSON.stringify(place)}`);
      assert.ok(measureVolume(made(block, servo(part, { ...place, op: 'cut', gap })).intersect(own)) < 1e-6, `${part} ${JSON.stringify(place)}`);
    }
  }
});

test('two rod ends screwed into one rod have their balls as far apart as asked', () => {
  const apart = 120;
  for (const [part, [bore, ring, , , , end, long]] of Object.entries(rodEnds)) {
    const start = end - long;
    const depth = long + 1;
    const hole = (id, axis, x) => ({ id, type: 'hole', group: 'rod', axis, at: [x, 0, 0], d: 0.85 * bore, depth });
    const steps = [
      { id: 'rod', type: 'cylinder', group: 'rod', axis: '+X', at: [start, 0, 0], d: 2 * bore, h: apart - 2 * start },
      hole('left_hole', '+X', start),
      hole('right_hole', '-X', apart - start),
      servo(part, { id: 'left', group: 'left' }),
      servo(part, { id: 'right', group: 'right', at: [apart, 0, 0], rot: { axis: '+Z', deg: 180 } }),
    ];
    assert.deepEqual(build(...steps).problems, [], part);
    const boxes = kernel.bodies().filter(({ group }) => group !== 'rod').map(({ body }) => body.boundingBox.bounds);
    const [left, right] = boxes.sort((a, b) => a[0][0] - b[0][0]);
    near(right[1][0] - left[0][0], apart + ring, 0.01, part);
    near(right[0][0], apart - end, 0.01, part);
  }
});

test('a cylinder along X and a ball count for the box and the middle of a part', () => {
  const solids = [{ ball: 4, at: [1, 2], mid: 3 }, { d: 2, along: 'X', at: [2, 3], from: 5, to: 9 }];
  assert.deepEqual(boxAround({ solids }), [[-1, 0, 1], [9, 4, 5]]);
  middleOf({ solids: solids.slice(1) }).forEach((v, k) => near(v, [7, 2, 3][k]));
  const flat = { ...solids[0], wide: 2 };
  assert.deepEqual(boxAround({ solids: [flat] }), [[-1, 0, 2], [3, 4, 4]]);
  near(middleOf({ solids: [flat, { d: 4, at: [0, 0], from: 0, to: 1 }] })[0], (22 * Math.PI) / 3 / ((22 * Math.PI) / 3 + 4 * Math.PI));
});

test('a length that is missing or does nothing is reported', () => {
  const texts = (step) => build(step).problems.map((p) => p.text);
  const needs = '"screw M3" needs a "len" of more than 0: its length below the head, in mm';
  assert.ok(texts(servo('screw M3')).includes(needs));
  assert.ok(texts(servo('screw M3', { len: -5 })).includes(needs));
  assert.ok(texts(servo('profile 2020')).includes('"profile 2020" needs a "len" of more than 0: its whole length, in mm'));
  assert.ok(texts(servo('linear rail MGN12')).includes('"linear rail MGN12" needs a "len" of more than 0: its whole length, in mm'));
  assert.deepEqual(texts(servo('nut M3', { len: 5 })), ['"len" was left out: it only works on a bought screw, rod, profile or linear rail']);
});

for (const part of BOUGHT.filter((name) => name.startsWith('servo'))) {
  test(`a ${part} is one sound solid of its real size, whichever way it points`, () => {
    const [low, high] = sized(part);
    high.forEach((v, k) => near(v - low[k], outside[part][k]));

    const up = made(servo(part, { at: [5, 6, 7] }));
    up.boundingBox.bounds.forEach((corner, i) => corner.forEach((v, k) => near(v, [low, high][i][k] + [5, 6, 7][k])));

    const [from, to] = made(servo(part, { axis: '-Y' })).boundingBox.bounds;
    near(from[1], -high[2]);
    near(to[1], -low[2]);
    near(from[0], low[0]);
    near(to[0], high[0]);
    near(to[2] - from[2], high[1] - low[1]);

    const slanted = made(servo(part, { at: [5, 6, 7], rot: { axis: '+Y', deg: 30 } }));
    near(measureVolume(slanted), measureVolume(up));
    const back = slanted.rotate(-30, [5, 6, 7], [0, 1, 0]);
    near(measureVolume(back.intersect(up)), measureVolume(up));
  });

  test(`the ears of a ${part} have open screw holes`, () => {
    const { screws } = boughtPart(part);
    const solid = made(servo(part));
    for (const [x, y] of screws.at) {
      const pin = made({ id: 'pin', type: 'cylinder', at: [x, y, screws.from], d: screws.d - 0.02, h: screws.to - screws.from });
      assert.ok(measureVolume(solid.intersect(pin)) < 1e-6);
      const washer = made({ id: 'pin', type: 'cylinder', at: [x, y, screws.from], d: screws.d + 0.5, h: screws.to - screws.from });
      assert.ok(measureVolume(solid.intersect(washer)) > 0.1, 'with the ear around it');
    }
  });

  test(`the opening for a ${part} leaves the gap around it`, () => {
    const gap = 0.3;
    const block = { id: 'block', type: 'extrude', at: [0, 0, -60], depth: 100, shape: { kind: 'rect', w: 120, h: 60 } };
    for (const place of [{}, { axis: '-Y' }, { rot: { axis: '+Y', deg: 30 } }]) {
      const bracket = made(block, servo(part, { ...place, op: 'cut', gap }));
      const solid = made(servo(part, place));
      assert.ok(measureVolume(bracket.intersect(solid)) < 1e-6, JSON.stringify(place));
    }
    const bracket = made(block, servo(part, { op: 'cut', gap }));
    const solid = made(servo(part));
    const moved = (by) => measureVolume(bracket.intersect(solid.clone().translate(by)));
    for (const way of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]]) {
      assert.ok(moved(way.map((v) => v * (gap - 0.01))) < 1e-6, `room towards ${way}`);
      assert.ok(moved(way.map((v) => v * (gap + 0.05))) > 0.1, `no more than the gap towards ${way}`);
    }
  });

  test(`a plate under the ears of a ${part} gets a window and screw holes, and the ears lie on it`, () => {
    const { solids: [{ box: [low, high] }, { box: [seat] }], screws } = boughtPart(part);
    const plate = { id: 'plate', type: 'extrude', at: [0, 0, seat[2] - 4], depth: 4, shape: { kind: 'rect', w: 120, h: 60 } };
    const out = made(plate, servo(part, { op: 'cut', gap: 0.2 }));
    const window = (high[0] - low[0] + 0.4) * (high[1] - low[1] + 0.4);
    near(measureVolume(out), 4 * (120 * 60 - window - screws.at.length * Math.PI * (screws.d / 2) ** 2));
    near(out.boundingBox.bounds[1][2], seat[2]);
  });
}

test('a strong servo has the size, screw holes, weight and torque of its data sheet', () => {
  const { solids: [{ box: [low, high] }, { box: [seat] }], screws, weight, stall } = boughtPart('servo strong');
  [40, 20, 40.4].forEach((v, k) => near(high[k] - low[k], v));
  near(seat[2] - low[2], 27.7);
  const across = (k) => Math.max(...screws.at.map((p) => p[k])) - Math.min(...screws.at.map((p) => p[k]));
  assert.equal(screws.at.length, 4);
  near(across(0), 49.5);
  near(across(1), 10);
  assert.deepEqual([weight, stall], [60, 18]);
});

for (const [part, { apart, d, clear, shaft, boss, weight, ...torque }] of Object.entries({
  'stepper nema34': { apart: 69.6, d: 6.5, clear: 6.6, shaft: 14, boss: 73, weight: 2300, holds: 45.9 },
  'flange motor 60mm': { apart: 49.5, d: 5.5, clear: 5.5, shaft: 14, boss: 50, weight: 1400, rated: 12.9 },
  'flange motor 80mm': { apart: 63.6, d: 6.6, clear: 6.6, shaft: 19, boss: 70, weight: 2800, rated: 24.3 },
})) {
  test(`a ${part} has the screw square, shaft, weight and torque of its data sheet`, () => {
    const { screws, solids, ...own } = boughtPart(part);
    assert.deepEqual(screws.at, [-1, 1].flatMap((x) => [-1, 1].map((y) => [(x * apart) / 2, (y * apart) / 2])));
    assert.deepEqual([screws.d, screws.clear, own.shaft, own.weight, own.holds, own.rated], [d, clear, shaft, weight, torque.holds, torque.rated]);
    assert.ok(!own.stall && !own.travel);
    const plate = { ...block, at: [0, 0, 0], depth: 1 };
    near(measureVolume(made(plate, servo(part, { op: 'cut', gap: 0.1 }))), 120 * 80 - disc(boss + 0.2) - 4 * disc(clear));
  });
}

for (const [part, holes] of [['horn standard', 4], ['horn micro', 6]]) {
  const { sits, screws } = boughtPart(part);

  for (const on of sits.on) {
    test(`a ${part} sits on the shaft of a ${on} and clears the body`, () => {
      const body = made(servo(on));
      const onShaft = made(servo(part, { at: [0, 0, sits.up] }));
      assert.ok(measureVolume(body.intersect(onShaft)) < 1e-6);
      const { d, to } = boughtPart(on).solids.at(-1);
      const shaft = made({ id: 'shaft', type: 'cylinder', at: [0, 0, 0], d: d + 0.2, h: to });
      assert.ok(measureVolume(shaft.intersect(onShaft)) > 0.1, 'the hub is around the shaft');
      near(measureVolume(body.clone().fuse(onShaft)), measureVolume(body) + measureVolume(onShaft));
      const boss = boughtPart(on).solids.at(-2);
      assert.ok(onShaft.boundingBox.bounds[0][2] > boss.to + 0.2, 'it turns free of the body');
    });
  }

  test(`the opening for a ${part} has its recess, all its screw holes and a way to its middle screw`, () => {
    assert.equal(screws.at.length, holes);
    const { solids } = boughtPart(part);
    const head = solids.at(-1);
    const t = -solids[0].from;
    const plate = { ...block, at: [0, 0, 0], depth: 5 };
    near(measureVolume(made(plate, servo(part, { op: 'cut', gap: 0.2 }))), 5 * (120 * 80 - disc(head.d + 0.4) - holes * disc(screws.clear)));
    const sunk = made({ ...plate, at: [0, 0, -t], depth: t + 5 }, servo(part, { op: 'cut', gap: 0.2 }));
    assert.ok(measureVolume(sunk.intersect(made(servo(part)))) < 1e-6);
    for (const [x, y] of screws.at) {
      const pin = made({ id: 'pin', type: 'cylinder', at: [x, y, -t], d: screws.clear - 0.02, h: t + 5 });
      assert.ok(measureVolume(sunk.intersect(pin)) < 1e-6, `a hole at ${x}, ${y}`);
    }
  });
}

const gearmotors = { // the screw holes from the data sheets, and the flats on the shaft: how thick it is there, and along which direction
  'stepper 28BYJ-48': { d: 4.2, clear: 4.5, at: [[-8, -17.5], [-8, 17.5]], shaft: 5, thick: 3, along: 0 },
  'gearmotor N20': { d: 1.6, clear: 1.8, at: [[-4.5, 0], [4.5, 0]], shaft: 3, thick: 2.5, along: 1 },
  'gearmotor TT': { d: 3, clear: 3.4, at: [[-20.6, -8.75], [-20.6, 8.75]], shaft: 5.4, thick: 3.6, along: 0 },
};
for (const [part, { d, clear, at, shaft, thick, along }] of Object.entries(gearmotors)) {
  test(`a ${part} has its screw holes and a flat shaft, and its bracket gets the same holes`, () => {
    const pins = (across, from, h) => at.map(([x, y]) => made({ id: 'pin', type: 'cylinder', at: [x, y, from], d: across, h }));
    const solid = made(servo(part));
    for (const pin of pins(d - 0.02, -0.7, 5)) assert.ok(measureVolume(solid.intersect(pin)) < 1e-6);
    for (const pin of pins(d + 0.2, -0.7, 0.7)) near(measureVolume(solid.intersect(pin)), (disc(d + 0.2) - disc(d)) * 0.7);

    const bracket = made({ ...block, at: [0, 0, 0], depth: 4 }, servo(part, { op: 'cut', gap: 0.2 }));
    for (const pin of pins(clear - 0.02, 0, 4)) assert.ok(measureVolume(bracket.intersect(pin)) < 1e-6);
    for (const pin of pins(clear + 0.2, 0, 4)) near(measureVolume(bracket.intersect(pin)), (disc(clear + 0.2) - disc(clear)) * 4);

    const tip = made({ id: 'tip', type: 'cylinder', at: [0, 0, 5], d: 10, h: 2 }).intersect(solid);
    const [low, high] = tip.boundingBox.bounds;
    near(high[along] - low[along], thick);
    near(high[1 - along] - low[1 - along], shaft);
  });
}

const reducers = { // from the data sheets: the bolt circles as [holes, circle, d, clear, from, to], with from and to as far as the part goes
  'harmonic reducer CSG-17': {
    ends: [-8, 37], bore: [8, -8, 18.7], fixed: [8, 71, 4.5, 4.5, 0, 8], output: [6, 27, 5, 5.5, 27, 37],
    fields: { ratio: 100, bears: 316, efficiency: 0.72, weight: 680 },
  },
  'harmonic reducer CSG-25': {
    ends: [-6, 46], bore: [14, -6, 18.6], fixed: [10, 96, 5.5, 5.5, 0, 10], output: [8, 42, 8, 9, 34, 46],
    fields: { ratio: 100, bears: 887, efficiency: 0.72, weight: 1500 },
  },
  'cycloidal reducer Neco-25': {
    ends: [-105.1, 30.5], bore: [19, -105.1, -69.5], fixed: [16, 123.5, 5.8, 5.5, -30.5, 0], output: [6, 65, 10, 11, 16, 30.5],
    fields: { ratio: 81, bears: 2498, efficiency: 0.8, weight: 6700 },
  },
};
for (const [part, { ends, bore, fixed, output, fields }] of Object.entries(reducers)) {
  const rod = (at, d, from, to) => made({ id: 'rod', type: 'cylinder', at: [...at, from], d, h: to - from });

  test(`a ${part} has the ends, the bore, both bolt circles and the strength of its data sheet`, () => {
    const { ratio, bears, efficiency, weight, screws } = boughtPart(part);
    assert.deepEqual({ ratio, bears, efficiency, weight }, fields);
    const solid = made(servo(part));
    solid.boundingBox.bounds.forEach((corner, i) => near(corner[2], ends[i]));
    const [across, start, end] = bore;
    near(measureVolume(solid.intersect(rod([0, 0], across + 0.2, start, end))), (disc(across + 0.2) - disc(across)) * (end - start));
    for (const [nth, [count, circle, d, , from, to]] of [fixed, output].entries()) {
      const { at } = screws[nth];
      assert.equal(new Set(at.map((spot) => spot.map((v) => v.toFixed(3)).join())).size, count);
      for (const spot of at) {
        near(Math.hypot(...spot), circle / 2);
        near(measureVolume(solid.intersect(rod(spot, d + 0.2, from, to))), (disc(d + 0.2) - disc(d)) * (to - from));
      }
    }
  });

  test(`the piece behind and the piece in front of a ${part} get its seat and its screw holes`, () => {
    const { screws } = boughtPart(part);
    const cut = servo(part, { op: 'cut', gap: 0.2 });
    const isBehind = part.startsWith('cycloidal'); // its output goes through the fixed piece, and the others lie in front of that
    const pieces = [[isBehind ? 0 : -5, fixed, 0], [ends[1], output, 1]];
    for (const [from, [, , , clear], nth] of pieces) {
      const plate = made({ ...block, at: [0, 0, from], depth: 5, shape: { kind: 'rect', w: 160, h: 160 } }, cut);
      assert.ok(measureVolume(plate.intersect(made(servo(part)))) < 1e-6);
      for (const spot of screws[nth].at) {
        near(measureVolume(plate.intersect(rod(spot, clear + 0.2, from, from + 5))), (disc(clear + 0.2) - disc(clear)) * 5);
      }
    }
    const seat = made({ ...block, at: [0, 0, -5], depth: 10, shape: { kind: 'rect', w: 160, h: 160 } }, cut);
    const solid = made(servo(part));
    assert.ok(measureVolume(seat.intersect(solid.clone().translate([0.19, 0, 0]))) < 1e-6, 'room at the side');
    assert.ok(measureVolume(seat.intersect(solid.clone().translate([0.3, 0, 0]))) > 0.1, 'and no more than the gap');
  });
}

test('a 28BYJ-48 has its shaft 8 beside the middle of its body, and sits in an opening from either side of its ears', () => {
  const part = 'stepper 28BYJ-48';
  const { screws: { at: [one, other] } } = boughtPart(part);
  near(Math.hypot(one[0] - other[0], one[1] - other[1]), 35);
  const solid = made(servo(part));
  const slice = (z) => solid.intersect(made({ ...block, at: [0, 0, z], depth: 1 })).boundingBox.bounds;
  const [low, high] = slice(-18); // behind the cable box there is only the round body
  [-22, -14].forEach((v, k) => near(low[k], v));
  [6, 14].forEach((v, k) => near(high[k], v));
  const [from, to] = slice(8);
  [0, 1].forEach((k) => near(from[k] + to[k], 0, 0.01, 'the shaft is at "at"'));

  const gap = 0.3;
  const pocket = made({ ...block, at: [0, 0, -30], depth: 30 }, servo(part, { op: 'cut', gap }));
  const moved = (by) => measureVolume(pocket.intersect(solid.clone().translate(by)));
  for (const way of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]]) {
    assert.ok(moved(way.map((v) => v * (gap - 0.01))) < 1e-6, `room towards ${way}`);
    assert.ok(moved(way.map((v) => v * (gap + 0.05))) > 0.1, `no more than the gap towards ${way}`);
  }
  assert.ok(moved([0, 0, -0.05]) > 0.1, 'it lies on the bottom of its pocket');

  const behind = made({ ...block, at: [0, 0, -4.85], depth: 4 }, servo(part, { op: 'cut', gap }));
  assert.ok(measureVolume(behind.intersect(solid)) < 1e-6);
  for (const [x, y] of [one, other]) {
    const pin = made({ id: 'pin', type: 'cylinder', at: [x, y, -4.85], d: 4, h: 4 });
    assert.ok(measureVolume(behind.intersect(pin)) < 1e-6, 'a screw goes through the plate under the ears');
  }
});

const TT = 'gearmotor TT';
const pinAt = (x, y, d) => made({ id: 'pin', type: 'cylinder', at: [x, y, -27], d, h: 36 });

test('the TT gear motor lies behind "at" and towards -X, with its shaft out on both sides', () => {
  const [low, high] = made(servo(TT)).boundingBox.bounds;
  [-53, -11.25, -27.8].forEach((v, k) => near(low[k], v));
  [16.2, 11.25, 9.8].forEach((v, k) => near(high[k], v));
  const along = made(servo(TT, { axis: '-Y', at: [5, 6, 7] })).boundingBox.bounds;
  near(along[0][1], 6 - 9.8);
  near(along[1][1], 6 + 27.8);
  near(along[0][0], 5 - 53);
});

test('the TT gear motor has the gap around it in its opening, where its shaft can turn', () => {
  const gap = 0.3;
  for (const place of [{}, { axis: '-Y' }, { rot: { axis: '+Y', deg: 30 } }]) {
    const holed = made(block, servo(TT, { ...place, op: 'cut', gap }));
    assert.ok(measureVolume(holed.intersect(made(servo(TT, place)))) < 1e-6, JSON.stringify(place));
  }
  const holed = made(block, servo(TT, { op: 'cut', gap }));
  const solid = made(servo(TT));
  const moved = (by) => measureVolume(holed.intersect(solid.clone().translate(by)));
  for (const way of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]]) {
    assert.ok(moved(way.map((v) => v * (gap - 0.01))) < 1e-6, `room towards ${way}`);
    assert.ok(moved(way.map((v) => v * (gap + 0.05))) > 0.1, `no more than the gap towards ${way}`);
  }
  assert.ok(measureVolume(holed.intersect(pinAt(0, 0, 5.98))) < 1e-6, 'round for the shaft');
  for (const y of [-8.75, 8.75]) assert.ok(measureVolume(holed.intersect(pinAt(-20.6, y, 3.38))) < 1e-6, 'room for an M3 screw');
});

test('a name that is not known is reported with those that are', () => {
  const errors = (part) => build(servo(part)).problems.filter((p) => p.level === 'error');
  const known = `the known ones are ${BOUGHT.map((name) => `"${name}"`).join(', ')}`;
  assert.deepEqual(errors('servo giant'), [{ id: 'servo', level: 'error', text: `unknown part "servo giant": ${known}` }]);
  assert.deepEqual(errors(undefined), [{ id: 'servo', level: 'error', text: `"part" is missing: ${known}` }]);
});

test('a gap that does nothing or makes no sense is reported', () => {
  const block = { id: 'block', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 90, h: 60 } };
  assert.deepEqual(build(servo('servo micro', { gap: 1 })).problems.map((p) => p.text), ['"gap" was left out: it only works on a bought part with "op":"cut"']);
  assert.deepEqual(build(block, servo('servo micro', { op: 'cut', gap: -1 })).problems.map((p) => p.text), ['"gap" must not be less than 0']);
});

test('making the whole part twice as big moves a servo and leaves it as it was', () => {
  const size = { label: 'reach', value: 50, unit: 'mm', source: 'guess' };
  const features = [servo('servo standard', { at: ['reach', 0, 10] }), servo('servo micro', { id: 'window', op: 'cut', gap: 0.3 }), servo('screw M3', { id: 'screw', len: 12 })];
  const part = { ...emptyPart(), params: { reach: size, servo: { ...size } }, features };
  assert.deepEqual([...paramsUsed(features[0], part)], ['reach'], 'the name of a part is no size');
  const alone = () => {
    assert.deepEqual(kernel.build({ ...part, features: [part.features[0]] }).problems, []);
    return kernel.body().boundingBox.bounds;
  };
  const before = alone();
  scaleWhole(part, 2);
  assert.deepEqual(part.features, [{ ...features[0], at: ['reach', 0, 20] }, features[1], features[2]]);
  alone().forEach((corner, i) => corner.forEach((v, k) => near(v, before[i][k] + [50, 0, 10][k])));
});

// ---------- files for printing ----------

const bracket = { id: 'bracket', type: 'extrude', at: [0, 0, -30], depth: 26, shape: { kind: 'rect', w: 120, h: 60 } };
const window = servo('servo standard', { id: 'window', op: 'cut', gap: 0.3 });
const partOf = (...features) => ({ name: 't', params: {}, features, notes: [] });
const bytes = async (blob) => Buffer.from(await blob.arrayBuffer());
const stepSolids = async () => (await kernel.step('t').text()).match(/MANIFOLD_SOLID_BREP\(/g).length;

for (const group of [undefined, 'motor']) {
  test(`files for printing hold a bracket with its opening and not the servo ${group ? 'beside' : 'in'} it`, async () => {
    const whole = partOf(bracket, window, servo('servo standard', { group }));
    const servoVolume = measureVolume(made(servo('servo standard')));
    kernel.build(partOf(bracket, window), { forFile: true });
    const [stl, apart] = [await bytes(kernel.stl().data), await bytes(kernel.stlApart().data)];
    const volume = measureVolume(kernel.body());

    assert.deepEqual(kernel.buildToPrint(whole), [{ part: 'servo standard', count: 1 }]);
    near(measureVolume(kernel.body()), volume);
    assert.ok(stl.equals(await bytes(kernel.stl().data)));
    assert.ok(apart.equals(await bytes(kernel.stlApart().data)));
    assert.equal(kernel.bodies().length, 1);

    kernel.build(whole, { forFile: true });
    near(measureVolume(kernel.body()), volume + servoVolume, 0.1);
    assert.equal(await stepSolids(), group ? 2 : 1, 'in one group they touch, so they are one solid');
  });
}

test('what to buy counts every place, repeat and copy, and no hidden one or twin', () => {
  const part = partOf(
    bracket,
    servo('servo standard', { group: 'motor', at: [[0, 0, 0], [0, 40, 0]], repeat: { linear: { count: 2, step: [80, 0, 0] } } }),
    { id: 'others', type: 'copy', group: 'others', of: 'motor', move: [0, 0, 100] },
    servo('servo micro', { id: 'small', repeat: { mirror: 'Y' } }),
    servo('servo micro', { id: 'spare', off: true }),
  );
  const bought = kernel.buildToPrint(part);
  assert.deepEqual(bought, [{ part: 'servo standard', count: 8 }, { part: 'servo micro', count: 1 }]);
  assert.equal(toBuy(bought), '8 standard servos, 1 micro servo');
  assert.equal(kernel.bodies().length, 1);
});

test('the parts list gives the counts of a file for printing, and leaves the model that shows as it is', () => {
  const part = partOf(
    bracket,
    servo('servo standard', { group: 'motor', at: [[0, 0, 0], [0, 40, 0]] }),
    { id: 'screws', type: 'bought', group: 'motor', part: 'screw M3', len: 12, at: [0, 0, 60], repeat: { linear: { count: 4, step: [20, 0, 0] } } },
    { id: 'nut', type: 'bought', part: 'nut M3', at: [0, 0, 80], off: true },
    { id: 'arm', type: 'cylinder', group: 'left_arm', d: 5, h: 5, at: [0, 0, 100] },
  );
  build(bracket);
  const shown = kernel.body();
  const bought = kernel.toBuy(part);
  assert.equal(kernel.body(), shown);
  assert.deepEqual(bought, kernel.buildToPrint(part));
  assert.equal(partsSaid(part, bought), `To buy: 2 standard servos, 4 M3 screws 12 long. To print: the ${bracket.id} and the left arm.`);
  assert.equal(partsSaid(partOf(bracket), []), `There is nothing to buy for it. To print: the ${bracket.id}.`);
  assert.equal(partsSaid(partOf(part.features[1]), [{ part: 'servo standard', count: 2 }]), 'To buy: 2 standard servos. There is nothing to print.');
});

test('what to buy names every kind of part, and screws by their length', () => {
  const screws = (id, len, at) => ({ id, type: 'bought', part: 'screw M3', len, at });
  const bought = kernel.buildToPrint(partOf(bracket, screws('short', 12, [[0, 0, 0], [20, 0, 0]]), screws('long', 20, [40, 0, 0])));
  assert.equal(toBuy(bought), '2 M3 screws 12 long, 1 M3 screw 20 long');
  assert.equal(toBuy([{ part: 'stepper nema17', count: 1 }, { part: 'bearing 608', count: 2 }]), '1 NEMA 17 stepper, 2 608 bearings');
  assert.equal(toBuy([{ part: 'horn standard', count: 4 }, { part: 'horn micro', count: 1 }]), '4 round horns for a standard or strong servo, 1 two-armed horn for a micro servo');
  assert.equal(buySaid([{ part: 'servo micro', count: 1 }, { part: 'horn micro', count: 1 }], buyAsked('what horns do i need')), 'To buy: 1 two-armed horn for a micro servo.');
  assert.equal(toBuy([{ part: 'gearmotor N20', count: 1 }, { part: 'gearmotor TT', count: 1 }]), '1 N20 gearmotor, 1 TT gearmotor');
  assert.equal(toBuy([{ part: 'gearmotor N20', count: 2 }, { part: 'gearmotor TT', count: 2 }]), '2 N20 gearmotors, 2 TT gearmotors');
  assert.equal(toBuy([{ part: 'flange motor 60mm', count: 1 }, { part: 'flange motor 80mm', count: 2 }]), '1 400 W servo motor with a 60 mm flange, 2 750 W servo motors with an 80 mm flange');
  const motors = [{ part: 'flange motor 60mm', count: 1 }, { part: 'stepper nema34', count: 1 }];
  for (const words of ['what servo motors do i need', 'what flange motors do i need']) assert.equal(buySaid(motors, buyAsked(words)), 'To buy: 1 400 W servo motor with a 60 mm flange.');
  assert.equal(buySaid(motors, buyAsked('which motors do i need')), 'To buy: 1 400 W servo motor with a 60 mm flange, 1 NEMA 34 stepper.');
  assert.equal(toBuy([{ part: 'lead screw nut T8', count: 1 }]), '1 T8 lead screw nut');
  const linkage = [{ part: 'rod end M6', count: 2 }, { part: 'rod 8mm', len: 100, count: 1 }];
  assert.equal(buySaid(linkage, buyAsked('what do i need to buy')), 'To buy: 2 M6 rod ends, 1 8 mm rod 100 long.');
  assert.equal(buySaid(linkage, buyAsked('what rod ends do i need')), 'To buy: 2 M6 rod ends.');
  assert.equal(buySaid(linkage, buyAsked('what rods do i need')), 'To buy: 1 8 mm rod 100 long.');
  const reducers = [{ part: 'harmonic reducer CSG-17', count: 1 }, { part: 'cycloidal reducer Neco-25', count: 2 }];
  assert.equal(toBuy(reducers), '1 CSG-17 harmonic reducer with a ratio of 100, 2 Neco-25 cycloidal reducers with a ratio of 81');
  assert.equal(buySaid([...reducers, { part: 'stepper nema17', count: 1 }], buyAsked('what reducers do i need')), `To buy: ${toBuy(reducers)}.`);
  const ballStuds = [{ part: 'ball stud 8mm', count: 1 }, { part: 'ball stud 10mm', count: 2 }, { part: 'ball stud 13mm', count: 1 }];
  assert.equal(toBuy(ballStuds), '1 8 mm ball stud with an M5 thread, 2 10 mm ball studs with an M6 thread, 1 13 mm ball stud with an M8 thread');
  for (const words of ['what do i need to buy', 'what ball studs do i need']) assert.equal(buySaid(ballStuds, buyAsked(words)), `To buy: ${toBuy(ballStuds)}.`, words);
  assert.equal(toBuy([{ part: 'linear rail MGN12', len: 300, count: 2 }, { part: 'carriage MGN12H', count: 1 }]), '2 MGN12 linear rails 300 long, 1 MGN12H carriage');
  assert.equal(toBuy([{ part: 'heat-set insert M3', count: 4 }, { part: 'heat-set insert M2.5', count: 1 }]), '4 M3 heat-set inserts, 1 M2.5 heat-set insert');
  assert.equal(
    toBuy(BOUGHT.filter((name) => name.startsWith('coupling')).map((part, i) => ({ part, count: i + 1 }))),
    '1 5 to 5 mm coupling, 2 5 to 8 mm couplings, 3 6.35 to 8 mm couplings, 4 8 to 8 mm couplings',
  );
  assert.equal(toBuy([{ part: 'bearing LM8UU', count: 4 }, { part: 'bearing 625', count: 1 }, { part: 'bearing 6805', count: 2 }]), '4 LM8UU bearings, 1 625 bearing, 2 6805 bearings');
  assert.equal(toBuy([{ part: 'pulley GT2-20 5mm', count: 2 }, { part: 'pulley GT2-20 8mm', count: 1 }]), '2 GT2 pulleys with 20 teeth and a 5 mm bore, 1 GT2 pulley with 20 teeth and an 8 mm bore');
});

test('rods and lead screws are bought and not printed, and are asked for by name', () => {
  const at = [[0, 0, 0], [0, 20, 0]];
  const part = partOf(
    bracket,
    servo('rod 8mm', { id: 'rods', group: 'rods', len: 300, at }),
    servo('lead screw T8', { id: 'drive', group: 'drive', len: 250, at: [0, 40, 0] }),
    servo('screw M3', { id: 'screws', group: 'screws', len: 12, at: [0, 60, 0] }),
  );
  const bought = kernel.buildToPrint(part);
  assert.equal(toBuy(bought), '2 8 mm rods 300 long, 1 T8 lead screw 250 long, 1 M3 screw 12 long');
  assert.equal(kernel.bodies().length, 1);
  near(measureVolume(kernel.body()), 120 * 60 * 26);
  const answer = (words) => buySaid(bought, buyAsked(words));
  assert.equal(answer('what rods do i need'), 'To buy: 2 8 mm rods 300 long.');
  assert.equal(answer('how many lead screws do i need'), 'To buy: 1 T8 lead screw 250 long.');
  assert.equal(answer('which rods and lead screws do i need to buy'), 'To buy: 2 8 mm rods 300 long, 1 T8 lead screw 250 long.');
  assert.equal(answer('what screws do i need'), 'To buy: 1 M3 screw 12 long.');
});

test('"what do I need to buy" is answered with the counts and lengths in the model, without building anything', () => {
  const screws = { id: 'screws', type: 'bought', group: 'arm', part: 'screw M3', len: 'long', at: [[0, 0, 0], [20, 0, 0]] };
  const part = {
    ...partOf(
      bracket,
      window,
      servo('servo standard', { group: 'motor', at: [[0, 0, 0], [80, 0, 0]] }),
      { ...bracket, id: 'arm', group: 'arm' },
      screws,
      { id: 'other_arm', type: 'copy', group: 'other_arm', of: 'arm', move: [0, 0, 100] },
      servo('bearing 608', { id: 'spare', off: true }),
    ),
    params: { long: { value: 12, unit: 'mm' } },
  };
  build(bracket);
  const before = measureVolume(kernel.body());
  const answer = (words, of = part) => buySaid(kernel.toBuy(of), buyAsked(words));
  assert.equal(answer('what do i need to buy'), 'To buy: 2 standard servos, 4 M3 screws 12 long.');
  assert.equal(answer('what screws do i need'), 'To buy: 4 M3 screws 12 long.');
  assert.equal(answer('which motors do i need'), 'To buy: 2 standard servos.');
  assert.equal(answer('which motors do i need', partOf(servo('gearmotor TT', { at: [[0, 0, 0], [80, 0, 0]] }))), 'To buy: 2 TT gearmotors.');
  const small = partOf(servo('stepper 28BYJ-48', { at: [[0, 0, 0], [80, 0, 0]] }));
  for (const words of ['what do i need to buy', 'which motors do i need', 'what stepper motors do i need']) assert.equal(answer(words, small), 'To buy: 2 28BYJ-48 steppers.');
  const driven = partOf(servo(TT, { at: [[0, 0, 0], [0, 80, 0]] }), servo('servo micro', { id: 'steering', at: [0, 0, 90] }));
  assert.equal(answer('what motors do i need', driven), 'To buy: 2 TT gearmotors, 1 micro servo.');
  assert.equal(answer('what gear motors do i need', driven), 'To buy: 2 TT gearmotors.');
  const withHorn = partOf(servo('servo standard'), servo('horn standard', { id: 'horn' }));
  assert.equal(answer('what servo horns do i need', withHorn), 'To buy: 1 round horn for a standard or strong servo.');
  assert.equal(answer('what servos do i need', withHorn), 'To buy: 1 standard servo.');
  assert.equal(answer('how many bearings do i need'), 'The model has no bearings to buy.');
  const slide = partOf(servo('linear rail MGN9', { len: 195 }), servo('carriage MGN9H', { id: 'carriage', group: 'carriage' }));
  assert.equal(answer('what do i need to buy', slide), 'To buy: 1 MGN9 linear rail 195 long, 1 MGN9H carriage.');
  assert.equal(answer('which linear rails do i need', slide), 'To buy: 1 MGN9 linear rail 195 long.');
  assert.equal(answer('how many rails and carriages do i need', slide), 'To buy: 1 MGN9 linear rail 195 long, 1 MGN9H carriage.');
  assert.equal(answer('what carriages do i need'), 'The model has no carriages to buy.');
  assert.equal(answer('what do i need to buy', partOf(bracket, window)), 'The model has no motors, reducers, bearings, rods, rod ends, pulleys, couplings, profiles, rails, screws, nuts, lock nuts, washers, inserts, magnets or ball studs to buy.');
  const coupled = partOf(servo('coupling 5x8'), servo('screw M3', { id: 'screw', len: 12, at: [40, 0, 0] }));
  for (const words of ['what couplings do i need', 'which shaft couplers do i need to buy']) assert.equal(answer(words, coupled), 'To buy: 1 5 to 8 mm coupling.');
  assert.equal(answer('what couplings do i need'), 'The model has no couplings to buy.');
  const drive = partOf(servo('stepper nema17'), servo('pulley GT2-16 5mm', { id: 'pulleys', at: [[0, 0, 10], [80, 0, 10]] }));
  for (const words of ['which pulleys do i need to buy', 'what pulleys do i need', 'how many timing pulleys should i get']) {
    assert.equal(answer(words, drive), 'To buy: 2 GT2 pulleys with 16 teeth and a 5 mm bore.', words);
  }
  assert.equal(answer('what pulleys do i need'), 'The model has no pulleys to buy.');
  assert.equal(buySaid([{ part: 'lead screw nut T8', count: 1 }], { kinds: ['nut'], named: 'nuts' }), 'To buy: 1 T8 lead screw nut.');
  const melted = partOf(bracket, servo('heat-set insert M3', { group: 'inserts', at: [[0, 0, -4], [20, 0, -4]] }));
  for (const words of ['what do i need to buy', 'what inserts do i need', 'how many heat-set inserts do i need', 'which threaded inserts do i need to buy']) assert.equal(answer(words, melted), 'To buy: 2 M3 heat-set inserts.', words);
  assert.equal(answer('what inserts do i need'), 'The model has no inserts to buy.');
  const two = { at: [[0, 0, 0], [20, 0, 0]] };
  const pivots = partOf(servo('washer M3', two), servo('lock nut M3', { id: 'lock_nuts', ...two }), servo('nut M4', { id: 'nut', at: [40, 0, 0] }));
  assert.equal(answer('what do i need to buy', pivots), 'To buy: 2 M3 washers, 2 M3 lock nuts, 1 M4 nut.');
  assert.equal(answer('what washers do i need', pivots), 'To buy: 2 M3 washers.');
  for (const words of ['how many lock nuts do i need', 'which locknuts do i need to buy']) assert.equal(answer(words, pivots), 'To buy: 2 M3 lock nuts.', words);
  assert.equal(answer('what nuts do i need', pivots), 'To buy: 2 M3 lock nuts, 1 M4 nut.');
  assert.equal(answer('what nuts and washers do i need', pivots), 'To buy: 2 M3 washers, 2 M3 lock nuts, 1 M4 nut.');
  assert.equal(answer('what lock nuts do i need'), 'The model has no lock nuts to buy.');
  const held = partOf(bracket, servo('magnet 6x3', { group: 'magnets', at: [[0, 0, 0], [20, 0, 0], [40, 0, 0], [60, 0, 0]] }));
  for (const words of ['what do i need to buy', 'what magnets do i need', 'how many disc magnets do i need to buy']) assert.equal(answer(words, held), 'To buy: 4 magnets 6 mm wide, 3 mm thick.', words);
  assert.equal(answer('what magnets do i need'), 'The model has no magnets to buy.');
  assert.equal(toBuy([{ part: 'magnet 10x2', count: 1 }]), '1 magnet 10 mm wide, 2 mm thick');
  near(measureVolume(kernel.body()), before);
  assert.deepEqual(kernel.toBuy(part), kernel.buildToPrint(part));
});

test('a question about what is in the model is answered as what to buy, unless only something else has that name', () => {
  const screws = servo('screw M3', { id: 'screws', len: 12, at: [[0, 0, 0], [20, 0, 0]] });
  const machine = partOf(bracket, screws, servo('stepper nema17', { id: 'drive', at: [0, 0, 40] }));
  const asked = {
    screws: ['how many screws are there', 'how many screws are there in it', 'how many screws does it have', 'how many screws does it use', 'how many screws does the machine need', 'what screws are in the model'],
    motors: ['what motors does it use', 'which motors does it have', 'what motors does it need', 'what kind of motor is in it', 'what motors has it got'],
    bearings: ['which bearings are in it', 'what bearings are in it'],
    'screws and motors': ['what screws and motors are in it'],
  };
  for (const [named, ways] of Object.entries(asked)) {
    const want = buyAsked(`what ${named} do i need`);
    assert.ok(want.kinds.length);
    for (const words of ways) assert.deepEqual(buyAsked(words, machine), want, words);
  }
  assert.equal(buySaid(kernel.toBuy(machine), buyAsked('how many screws are there', machine)), 'To buy: 2 M3 screws 12 long.');
  for (const words of ['how many screws are there in the lid', 'what motors does it use to move', 'how many screws should it have', 'what is in it']) assert.equal(buyAsked(words, machine), null, words);

  const hole = { id: 'cuts', type: 'hole', d: 3, depth: 'through', at: [0, 0, 5] };
  const isNull = (words, part) => assert.equal(buyAsked(words, part), null, words);
  const holes = partOf(bracket, { ...hole, id: 'screws' });
  for (const words of [...asked.screws, 'how many bolts are there', 'what motors and screws are in it']) isNull(words, holes);
  assert.deepEqual(buyAsked('what screws do i need', holes), { kinds: ['screw'], named: 'screws' });
  assert.deepEqual(buyAsked('what motors does it use', holes), buyAsked('what motors do i need'));
  isNull('how many screws are there', partOf(bracket, { ...hole, label: 'Lid screws' }));
  isNull('how many screws are there', { ...partOf(bracket, hole), params: { n: { label: 'Screw count', value: 4, unit: '' } } });
  isNull('what motors does it use', partOf({ ...bracket, id: 'knob', group: 'motor' }));
  isNull('how many screws are there', partOf(bracket, { ...screws, off: true }));
  assert.ok(buyAsked('how many screws are there', partOf(bracket, { ...hole, id: 'screw_holes' }, screws)));

  const belt = { id: 'belt', type: 'extrude', depth: 6, shape: { kind: 'belt', around: [{ c: [0, 0], d: 20 }, { c: [60, 0], d: 20 }], t: 2 } };
  assert.deepEqual(buyAsked('what belt does it use', partOf(belt)), { kinds: ['belt'], named: 'belts' });
  isNull('what belt does it use', partOf({ ...bracket, id: 'belt' }));
});

test('every bought part is found by the word the shopping list has for it', () => {
  for (const part of BOUGHT) {
    const list = [{ part, count: 2 }];
    const word = toBuy(list).split(/ (?:for|with|\S+ mm wide)\b/)[0].match(/(?:lead |rod )?\S+$/)[0]; // "horns" in "2 round horns for a standard servo", "pulleys" in "2 GT2 pulleys with 16 teeth", "magnets" in "2 magnets 6 mm wide, 3 mm thick", and "lead screws", which are not among the screws
    assert.equal(buySaid(list, buyAsked(`what ${word} do i need`)), `To buy: ${toBuy(list)}.`);
  }
});

test('a belt is bought by its length and width, and is not told as left out of a file for printing', () => {
  const pulley = (id, x) => ({ id, type: 'cylinder', group: id, d: 20, h: 6, at: [x, 0, 0] });
  const around = [{ c: [0, 0], d: 20 }, { c: ['far', 0], d: 20 }];
  const belt = { id: 'belt', type: 'extrude', group: 'belt', depth: 6, shape: { kind: 'belt', around, t: 2 } };
  const drive = (...features) => ({ ...partOf(pulley('small', 0), pulley('large', 60), ...features, servo('stepper nema17', { group: 'motor', at: [0, 0, -20] })), params: { far: { value: 60, unit: 'mm' } } });
  const answer = (words, part) => buySaid(kernel.toBuy(part), buyAsked(words));
  const long = 189.1; // twice 60, and once round a circle of 22
  const one = drive(belt);
  const said = `1 belt ${long} mm long and 6 mm wide`;

  assert.equal(partsSaid(one, kernel.toBuy(one)), `To buy: ${said}, 1 NEMA 17 stepper. To print: the small and the large.`);
  for (const words of ['which belt do i need', 'what belt do i need', 'which belt do i need to buy']) assert.equal(answer(words, one), `To buy: ${said}.`, words);
  assert.equal(answer('which motors do i need', one), 'To buy: 1 NEMA 17 stepper.');
  assert.equal(answer('which belt do i need', partOf(bracket)), 'The model has no belts to buy.');

  assert.equal(toBuy(kernel.buildToPrint(one)), '1 NEMA 17 stepper');
  assert.ok(kernel.bodies().some(({ group }) => group === 'belt'), 'the belt is in the file');

  const two = `To buy: 2 belts ${long} mm long and 6 mm wide.`;
  const copy = { id: 'twin', type: 'copy', group: 'twin', of: 'belt', move: [0, 0, 10] };
  for (const more of [[belt, { ...belt, id: 'second', at: [0, 0, 10], depth: -6 }], [{ ...belt, at: [[0, 0, 0], [0, 0, 10]] }], [belt, copy]]) assert.equal(answer('which belt do i need', drive(...more)), two);
  assert.equal(partsSaid(drive(belt, copy), []), 'There is nothing to buy for it. To print: the small and the large.');
  assert.equal(answer('which belt do i need', drive(belt, { ...belt, id: 'wide', at: [0, 0, 10], depth: 9 })), `To buy: ${said}, 1 belt ${long} mm long and 9 mm wide.`);

  const none = 'The model has no belts to buy.';
  const tooNear = { ...belt, shape: { ...belt.shape, around: [around[0], { c: [5, 0], d: 20 }] } };
  for (const wrong of [tooNear, { ...belt, depth: 0 }, { ...belt, off: true }, { ...belt, op: 'cut' }]) assert.equal(answer('which belt do i need', drive(wrong)), none);
  assert.equal(answer('which belt do i need', { ...one, aside: ['belt'] }), none);
});

test('a spring is bought by its sizes and not printed, and stays in a file for printing', () => {
  const spring = { id: 'coil', type: 'spring', group: 'spring', d: 10, wire: 1, h: 'long', turns: 8, at: [[0, 0, 40], [30, 0, 40]] };
  const clamp = (...features) => ({ ...partOf(bracket, ...features), params: { long: { value: 30, unit: 'mm' } } });
  const answer = (words, part) => buySaid(kernel.toBuy(part), buyAsked(words));
  const sizes = '10 mm wide, 1 mm wire, 30 mm long, 8 turns';
  const screw = servo('screw M3', { id: 'screw', group: 'screw', len: 12, at: [0, 40, 0] });
  const two = clamp(spring, screw);

  assert.equal(partsSaid(two, kernel.toBuy(two)), `To buy: 2 springs ${sizes}, 1 M3 screw 12 long. To print: the ${bracket.id}.`);
  for (const words of ['what springs do i need', 'which springs do i need to buy', 'how many coil springs do i need']) assert.equal(answer(words, two), `To buy: 2 springs ${sizes}.`, words);
  assert.equal(answer('what screws do i need', two), 'To buy: 1 M3 screw 12 long.');
  assert.equal(answer('what springs do i need', partOf(bracket)), 'The model has no springs to buy.');

  assert.equal(toBuy(kernel.buildToPrint(two)), '1 M3 screw 12 long');
  assert.equal(kernel.bodies().find(({ group }) => group === 'spring')?.springs, 2, 'the springs are in the file');

  const one = { ...spring, at: [0, 0, 40] };
  const twin = { id: 'twin', type: 'copy', group: 'twin', of: 'spring', move: [0, 0, 50] };
  const row = { ...one, repeat: { linear: { count: 2, step: [30, 0, 0] } } };
  const equal = { ...one, id: 'other', group: 'other', h: 30, at: [30, 0, 40] };
  for (const more of [[one, twin], [row], [one, equal], [one, { ...equal, off: true }, twin]]) {
    const part = clamp(...more);
    assert.equal(partsSaid(part, kernel.toBuy(part)), `To buy: 2 springs ${sizes}. To print: the ${bracket.id}.`);
  }
  const onPlane = { ...one, repeat: { mirror: 'X' } }; // its twin stands in the same place
  assert.equal(answer('what springs do i need', clamp(onPlane, { ...equal, d: 12, turns: 1 })), `To buy: 1 spring ${sizes}, 1 spring 12 mm wide, 1 mm wire, 30 mm long, 1 turn.`);

  const legs = { ...one, legs: [20, 15], turns: 4, angle: 90 };
  assert.equal(answer('what springs do i need', clamp(legs)), 'To buy: 1 spring 10 mm wide, 1 mm wire, 30 mm long, 3.75 turns, legs of 15 and 20 mm.');

  const pen = clamp({ ...one, group: 'pen' }, { id: 'tube', type: 'cylinder', group: 'pen', d: 5, h: 5, at: [0, 0, 100] });
  assert.equal(partsSaid(pen, kernel.toBuy(pen)), `To buy: 1 spring ${sizes}. To print: the ${bracket.id} and the pen.`);
  for (const wrong of [{ ...one, off: true }, { ...one, wire: 6 }, { ...one, op: 'cut' }]) assert.equal(answer('what springs do i need', clamp(wrong)), 'The model has no springs to buy.');
});

test('the volume and centre of each group leave out what is bought, and stand as before their joints move them', () => {
  const plate = { id: 'plate', type: 'extrude', at: [10, 0, 0], depth: 10, shape: { kind: 'rect', w: 100, h: 100 } };
  const lid = { ...bracket, id: 'lid', group: 'lid', at: [0, 0, 40], depth: 10 };
  const hinge = { id: 'hinge', group: 'lid', axis: '-X', at: [0, 30, 40], min: 0, max: 110, now: 45 };
  const plain = { ...partOf(plate, lid), joints: [hinge] };
  const isRight = ({ '': body, lid: top, ...others }) => {
    near(body.volume, 100000);
    [10, 0, 5].forEach((v, k) => near(body.centre[k], v));
    near(top.volume, 72000);
    [0, 0, 45].forEach((v, k) => near(top.centre[k], v));
    assert.deepEqual(others, {});
  };
  kernel.build(plain);
  isRight(kernel.masses());

  const more = [servo('servo standard', { at: [10, 0, 10] }), servo('stepper nema17', { id: 'stepper', group: 'motor', at: [200, 0, 0] })];
  kernel.build({ ...plain, features: [...plain.features, ...more] });
  const before = measureVolume(kernel.body());
  const box = kernel.sizeOf('motor');
  isRight(kernel.masses());
  assert.equal(kernel.masses(), kernel.masses(), 'worked out once');
  near(measureVolume(kernel.body()), before);
  assert.deepEqual(kernel.sizeOf('motor'), box, 'the part that shows is still the one with the motors');
  assert.equal(kernel.pick('motor', [200 + 42.3 / 2, 0, -5]), 'stepper');

  build(servo('servo standard'));
  assert.deepEqual(kernel.masses(), {});
  build();
  assert.deepEqual(kernel.masses(), {});
});

test.slow('a pocket for a piece with a servo in it keeps the shape of the servo', () => {
  const block = { ...bracket, at: [0, 0, -60], depth: 100 };
  const horn = { id: 'horn', type: 'cylinder', group: 'motor', at: [0, 0, 6], d: 20, h: 3 };
  const pocket = { id: 'room', type: 'pocket', for: 'motor', gap: 0.3 };
  const part = partOf(servo('servo standard', { group: 'motor' }), horn, block, pocket);
  const out = kernel.build(part);
  assert.deepEqual(out.problems.filter((p) => p.level === 'error'), []);
  const volumeOf = (name) => measureVolume(kernel.bodies().find(({ group }) => group === name).body);
  const wanted = volumeOf('');
  assert.equal(kernel.buildToPrint(part)[0].count, 1);
  near(volumeOf(''), wanted);
  near(volumeOf('motor'), Math.PI * 100 * 3);
  assert.equal(kernel.bodies().length, 2);
});

test('a part without bought solids is printed as it is', () => {
  const part = partOf(bracket, window);
  assert.equal(withoutBought(part), part);
  assert.deepEqual(kernel.buildToPrint(part), []);
});

test('a piece is bought when all it adds is, also as a copy', () => {
  const copy = { id: 'twin', type: 'copy', group: 'twin', of: 'motor', mirror: 'X' };
  const part = partOf(servo('servo micro', { group: 'motor' }), copy, bracket, window);
  const only = (...ids) => onlyBought(part.features.filter((f) => ids.includes(f.id)), part);
  assert.ok(only('servo'));
  assert.ok(only('twin'));
  assert.ok(!only('window'));
  assert.ok(!only('servo', 'bracket'));
  const round = [{ ...copy, of: 'b', group: 'a' }, { ...copy, of: 'a', group: 'b' }];
  assert.ok(!onlyBought(round, partOf(...round)));
});

test('bought parts that share a group are not said to be loose, and drawn pieces beside them are', () => {
  const plate = { id: 'plate', type: 'extrude', at: [0, 0, -10], depth: 10, shape: { kind: 'rect', w: 80, h: 80 } };
  const screw = { type: 'bought', part: 'screw M3', len: 8, axis: '+Z' };
  const at = [[-30, -30, 0], [30, -30, 0], [-30, 30, 0], [30, 30, 0]];
  const screws = { ...screw, id: 'screws', group: 'screws', at };
  const holes = { ...screw, id: 'holes', op: 'cut', gap: 0.2, at };
  const cube = (id, x, group) => ({ id, type: 'extrude', group, at: [x, 0, 0], depth: 10, shape: { kind: 'rect', w: 10, h: 10 } });
  const loose = (...features) => build(...features).problems.filter((p) => p.kind === 'loose').map((p) => p.loose);

  assert.deepEqual(loose(plate, holes, screws), []);
  assert.equal(kernel.bodies().find(({ group }) => group === 'screws').body.solids.length, 4);
  assert.deepEqual(loose(plate, holes, ...at.map((one, i) => ({ ...screws, id: `screw${i}`, at: one }))), []);
  assert.deepEqual(loose(plate, holes, screws, { id: 'more', type: 'copy', group: 'more', of: 'screws', move: [0, 0, 40] }), []);
  assert.deepEqual(loose({ ...screws, group: undefined }), []);

  const [left, right] = [cube('left', -20, 'blocks'), cube('right', 20, 'blocks')];
  assert.deepEqual(loose(plate, left, right), [{ group: 'blocks', pieces: 2 }]);
  assert.deepEqual(loose(plate, left, right, { ...screws, group: 'blocks', at: at[0] }), [{ group: 'blocks', pieces: 3 }]);
  assert.deepEqual(loose(plate, left, right, { id: 'more', type: 'copy', group: 'more', of: 'blocks', move: [0, 0, 40] }).map((l) => l.group), ['blocks', 'more']);
});
