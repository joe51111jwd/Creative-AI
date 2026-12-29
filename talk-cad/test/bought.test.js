import { test } from './part.js';
import assert from 'node:assert/strict';
import { getOC, measureVolume } from 'replicad';
import { BOUGHT, boughtPart, boxAround, hasLength } from '../src/bought.js';
import { emptyPart, paramsUsed, scaleWhole } from '../src/model.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const build = (...features) => kernel.build({ name: 't', params: {}, features, notes: [] });
const near = (got, want, slack = 0.01) => assert.ok(Math.abs(got - want) < slack, `got ${got}, wanted ${want}`);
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
const outside = { // from the data sheets and the standards; the screws are 12 long
  'servo micro': [32.2, 11.8, 29],
  'servo standard': [53.6, 20, 42.9],
  'stepper nema14': [35.2, 35.2, 57],
  'stepper nema17': [42.3, 42.3, 62],
  'stepper nema23': [56.4, 56.4, 61.6],
  'bearing 623': [10, 10, 4],
  'bearing 608': [22, 22, 7],
  'bearing 6000': [26, 26, 8],
  'bearing 6001': [28, 28, 8],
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
};
const lengthOf = (part) => (hasLength(part) ? { len: 12 } : {});
const block = { id: 'block', type: 'extrude', at: [0, 0, -60], depth: 100, shape: { kind: 'rect', w: 120, h: 80 } };

test('every bought part is one sound solid of its real size and fits in its own opening', () => {
  assert.deepEqual(BOUGHT, Object.keys(outside));
  for (const part of BOUGHT) {
    const solid = made(servo(part, lengthOf(part)));
    const [low, high] = solid.boundingBox.bounds;
    high.forEach((v, k) => near(v - low[k], outside[part][k]));
    for (const [place, gap] of [[{}, 0], [{ axis: '+X' }, 0.2]]) {
      const own = made(servo(part, { ...lengthOf(part), ...place }));
      const holed = made(block, servo(part, { ...lengthOf(part), ...place, op: 'cut', gap }));
      assert.ok(measureVolume(holed.intersect(own)) < 1e-6, `${part} ${JSON.stringify(place)} with a gap of ${gap}`);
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

test('a bearing is open in the middle and has a groove between its rings on both faces', () => {
  const wide = 7;
  near(measureVolume(made(servo('bearing 608'))), wide * (disc(22) - disc(8)) - 0.2 * wide * (disc(17.8) - disc(12.2)));
});

test('a length that is missing or does nothing is reported', () => {
  const texts = (step) => build(step).problems.map((p) => p.text);
  const needs = '"screw M3" needs a "len" of more than 0: its length below the head, in mm';
  assert.ok(texts(servo('screw M3')).includes(needs));
  assert.ok(texts(servo('screw M3', { len: -5 })).includes(needs));
  assert.deepEqual(texts(servo('nut M3', { len: 5 })), ['"len" was left out: it only works on a bought screw']);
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
