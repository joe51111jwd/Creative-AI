import { test } from './part.js';
import assert from 'node:assert/strict';
import { getOC, measureVolume } from 'replicad';
import { rackOutline } from '../src/gear.js';
import { emptyPart, scaleWhole } from '../src/model.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const build = (params, ...features) => kernel.build({ name: 't', params, features, notes: [] });
const near = (got, want, slack) => assert.ok(Math.abs(got - want) < slack, `got ${got}, wanted ${want}`);
const rack = { id: 'rack', type: 'rack', axis: '+X', face: '+Y', at: [0, 0, 0], teeth: 18, module: 2, w: 8, back: 6 };
const LONG = 18 * Math.PI * 2;

function made(...features) {
  const out = build({}, ...features);
  assert.deepEqual(out.problems, []);
  return kernel.body();
}

function isSound(solid) {
  const check = new (getOC().BRepCheck_Analyzer)(solid.wrapped, true, false);
  try {
    return check.IsValid();
  } finally {
    check.delete();
  }
}

test('a rack is one sound solid, teeth*pi*module long, whichever way it lies', () => {
  const corners = rackOutline({ teeth: 18, module: 2, back: 6 });
  const area = corners.reduce((sum, [x, y], i) => sum + (corners.at(i - 1)[0] * y - x * corners.at(i - 1)[1]) / 2, 0);
  for (const [axis, face] of [['+X', '+Y'], ['-X', '+Y'], ['+X', '-Z'], ['+Y', '-X'], ['-Z', '+X'], ['+Z', '-Y']]) {
    const body = made({ ...rack, axis, face, at: [1, 2, 3] });
    assert.equal(body.solids.length, 1);
    assert.ok(isSound(body.solids[0]), `${axis} ${face}`);
    near(measureVolume(body), area * 8, 0.01);
    const [low, high] = body.boundingBox.bounds.map((p) => p.map((v, k) => v - [1, 2, 3][k]));
    const [along, up] = [axis, face].map((name) => 'XYZ'.indexOf(name[1]));
    const wide = 3 - along - up;
    near(high[along], LONG / 2, 0.01);
    near(low[along], -LONG / 2, 0.01);
    near(high[wide], 4, 0.01);
    near(low[wide], -4, 0.01);
    const [tip, back] = face[0] === '+' ? [high[up], -low[up]] : [-low[up], high[up]];
    near(tip, 2, 0.01);
    near(back, 2.5 + 6, 0.01);
  }
});

// A gear about +Z above a bar along +X, as the guide tells it: both numbers of teeth are even, so a tooth meets a gap.
function meshing(teeth, looks) {
  const wheel = made({ id: 'gear', type: 'gear', at: [0, teeth, 0], teeth, module: 2, h: 8, bore: 6, turn: -90 }).clone();
  const bar = made({ ...rack, at: [0, 0, 4] }).clone();
  const ratio = (2 * teeth * Math.PI) / 360;
  return (sign) => Array.from({ length: looks }, (_, i) => {
    const turn = (((2 * 360) / teeth) * i) / looks;
    return measureVolume(wheel.clone().rotate(turn, [0, teeth, 0], [0, 0, 1]).intersect(bar.clone().translate([sign * turn * ratio, 0, 0])));
  });
}

test('a gear of 20 teeth pushes the bar over two teeth without touching it', () => {
  const shared = meshing(20, 10);
  shared(1).forEach((v, i) => assert.ok(v < 1e-6, `they share ${v} mm3 at place ${i}`));
  assert.ok(shared(-1).some((v) => v > 1), 'the other way they run into each other');
});

test('a gear with few teeth clears the bar too', () => {
  meshing(8, 6)(1).forEach((v, i) => assert.ok(v < 1e-6, `they share ${v} mm3 at place ${i}`));
});

test('the teeth have straight sides at 20 degrees and fill half of the pitch but for the play', () => {
  const tooth = (play) => rackOutline({ teeth: 1, module: 2, back: 6, play }).slice(3, 7);
  const [foot, top] = tooth(0);
  near((Math.atan2(foot[0] - top[0], top[1] - foot[1]) * 180) / Math.PI, 20, 1e-9);
  const width = (play) => {
    const [[x0, y0], [x1, y1]] = tooth(play);
    return 2 * (x0 + ((x1 - x0) * -y0) / (y1 - y0));
  };
  near(width(0), Math.PI, 1e-9);
  near(width(0) - width(0.4), 0.2, 1e-9);
});

test('sizes may be expressions, and the rack takes group, op, rot and repeat', () => {
  const size = (value, unit = 'mm') => ({ label: 'x', value, unit, source: 'guess' });
  assert.deepEqual(build({ n: size(9, ''), m: size(2), t: size(8), b: size(5), gap: size(0.2) },
    { ...rack, group: 'bar', teeth: 'n*2', module: 'm', w: 't', back: 'b+1', play: 'gap' }).problems, []);
  const row = build({}, { ...rack, rot: { axis: '+X', deg: 90 }, repeat: { linear: { count: 3, step: [0, 0, 30] } } });
  assert.deepEqual(row.problems.filter((p) => p.kind !== 'loose'), []);
  assert.equal(kernel.body().solids.length, 3);
  const block = { id: 'block', type: 'extrude', at: [0, 0, -10], depth: 20, shape: { kind: 'rect', w: 130, h: 40 } };
  const bar = measureVolume(made(rack));
  near(measureVolume(made(block, { ...rack, op: 'cut' })), 130 * 40 * 20 - bar, 0.1);
});

test('a rack that cannot be made says why', () => {
  const cases = [
    [{ face: '-X' }, 'the teeth of a rack cannot point along the bar: its "face" -X has to be square to its "axis" +X'],
    [{ face: undefined }, '"face" is missing'],
    [{ teeth: 0 }, 'a rack needs at least 1 tooth, not 0'],
    [{ teeth: 12.5 }, 'a rack needs a whole number of teeth, not 12.5'],
    [{ teeth: 301 }, 'a rack can have at most 300 teeth, not 301'],
    [{ module: 0 }, 'module must be more than 0'],
    [{ w: 0 }, 'rack width must be more than 0'],
    [{ back: 0 }, 'back must be more than 0'],
    [{ play: -1 }, 'play must not be less than 0'],
    [{ play: 8 }, 'a play of 8 mm leaves too little of the teeth: use less play or a larger module'],
  ];
  for (const [bad, text] of cases) assert.deepEqual(build({}, { ...rack, ...bad }).problems.filter((p) => p.level === 'error'), [{ id: 'rack', level: 'error', text }]);
});

test('making the whole part larger keeps the number of teeth', () => {
  const part = { ...emptyPart(), features: [structuredClone(rack)] };
  scaleWhole(part, 2);
  const { teeth, module, w, back, axis, face } = part.features[0];
  assert.deepEqual({ teeth, module, w, back, axis, face }, { teeth: 18, module: 4, w: 16, back: 12, axis: '+X', face: '+Y' });
});
