import { test } from './part.js';
import assert from 'node:assert/strict';
import { getOC, measureVolume } from 'replicad';
import { applyLine, clone, emptyPart, lineForPiece, paramsUsed, removalNamed, sortLate, withoutChange } from '../src/model.js';
import { finish } from '../src/kernel.js';
import { GUIDE } from '../src/prompt.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const part = (features, params = {}) => ({ name: 't', params, features, notes: [] });
const oval = (w, h) => ({ kind: 'ellipse', w, h });
const handle = (path, more = {}) => ({ id: 'h', type: 'sweep', path, sections: [{ t: 0, shape: oval(16, 8) }], ...more });
const spout = (more = {}) => ({ id: 'h', type: 'cylinder', axis: '+X', at: [26, 0, 0], d: 12, h: 25, ...more });

const mug = { id: 'b', type: 'cylinder', d: 80, h: 90, hollow: { t: 3, open: ['+Z'] } };
const mugHandle = handle([[37, 0, 75], [65, 0, 70], [65, 0, 30], [37, 0, 20]]);
const pan = { id: 'b', type: 'cylinder', d: 160, d2: 200, h: 60, hollow: { t: 3, open: ['+Z'] } };
const panHandle = handle([[90, 0, 40], [130, 0, 50], [170, 0, 48], [210, 0, 40]]);
const egg = { id: 'b', type: 'sphere', size: [60, 45, 40], hollow: { t: 3, open: [] } };

const ball = { ...egg, size: undefined, d: 50 };
const bowl = { ...egg, hollow: { t: 3, open: ['+Z'] } };

const build = (...steps) => kernel.build(part(steps));
const volume = (...steps) => build(...steps).volume;
const texts = (out) => out.problems.map((p) => p.text);
const STICKS = '"h" sticks out through the wall of "b"';

// The space inside a body with a wall `t` thick, made by itself. It is a hair smaller, so that no face of it lies in the wall.
function spaceOf(b) {
  const t = b.hollow.t + 0.01;
  const plain = { ...b, hollow: undefined };
  if (b.type === 'sphere') return b.d ? { ...plain, d: b.d - 2 * t } : { ...plain, size: b.size.map((v) => v - 2 * t) };
  const grows = ((b.d2 ?? b.d) - b.d) / b.h;
  const across = 2 * t * Math.hypot(1, grows / 2);
  return { ...plain, at: [0, 0, t], h: b.h - t, d: b.d + grows * t - across, d2: (b.d2 ?? b.d) - across };
}

// How much of the finished part lies there.
function inSpace(b, ...steps) {
  build(b, ...steps);
  const made = kernel.body().clone();
  build(spaceOf(b));
  return made.intersect(kernel.body()).solids.reduce((sum, s) => sum + measureVolume(s), 0);
}

const isSound = (solid) => {
  const check = new (getOC().BRepCheck_Analyzer)(solid.wrapped, true);
  const valid = check.IsValid();
  check.delete();
  return valid;
};

for (const [name, b, h] of [['the handle of a mug', mug, mugHandle], ['the handle of a pan with a conical wall', pan, panHandle], ['the solid spout of a hollow egg', egg, spout()], ['the spout of a hollow ball', ball, spout({ at: [21, 0, 0] })], ['the handle of half an egg', bowl, spout({ at: [24, 0, -8], d: 8 })]]) {
  test(`${name} ends at the wall with "outside"`, () => {
    assert.deepEqual(texts(build(b, h)), [STICKS], 'without it nothing changes');
    const lump = inSpace(b, h);
    assert.ok(lump > 1, `${lump} mm3 in the space`);
    const plain = volume(b, h);
    for (const more of [{}, { blend: 2 }]) {
      const out = build(b, { ...h, outside: 'b', ...more });
      assert.deepEqual(texts(out), []);
      assert.equal(out.pieces, 1);
      assert.ok(isSound(kernel.body()));
      if (more.blend) assert.ok(out.volume > plain - lump + 1, 'the joint is still blended');
      else assert.ok(Math.abs(out.volume - (plain - lump)) < Math.max(lump * 0.05, 0.5), `${plain} - ${lump} is not ${out.volume}`);
      const left = inSpace(b, { ...h, outside: 'b', ...more });
      assert.ok(left < 1e-3, `${left} mm3 in the space`);
    }
  });
}

// A teapot whose side is one smooth curve, and a jug with a belly and a neck.
const teapot = { id: 'b', type: 'revolve', axis: 'Z', profile: [[0, 0], [60, 0], { curve: [[70, 40], [50, 100], [30, 130]] }, [0, 130]], hollow: { t: 2, open: ['+Z'] } };
const jug = { ...teapot, profile: [[0, 0], [45, 0], { curve: [[62, 30], [55, 70], [40, 95], [48, 120]] }, [0, 120]] };
const pouring = (x, more = {}) => ({
  id: 'h', type: 'sweep', at: [x, 0, 50], path: [[0, 0, 0], [30, 0, 30], [45, 0, 70]],
  sections: [{ t: 0, shape: { kind: 'circle', d: 28 } }, { t: 1, shape: { kind: 'circle', d: 16 } }], ...more,
});
const pipe = { hollow: { t: 2, open: ['+Z', '-X'] } };
// Keeps only what lies up to `x` from the axis, which is well inside the walls at the height of a spout.
const middleOf = (x) => ({ id: 'm', type: 'cylinder', op: 'intersect', at: [0, 0, 10], d: 2 * x, h: 100 });

for (const [name, b, x, clear] of [['a teapot', teapot, 60, 54], ['a rounded teapot', { ...teapot, round: 3 }, 60, 54], ['a jug', jug, 55, 48]]) {
  test.slow(`a spout joins ${name} with a curved side, and ends at its wall with "outside"`, () => {
    const reach = x + 52;
    const alone = volume(b);
    for (const more of [pipe, { ...pipe, outside: 'b' }, { outside: 'b' }]) {
      const out = build(b, pouring(x, more));
      assert.deepEqual(texts(out), more.outside ? [] : [STICKS]);
      assert.equal(out.pieces, 1);
      assert.ok(isSound(kernel.body()));
      assert.ok(out.box[1][0] >= reach, JSON.stringify(out.box));
      assert.ok(out.volume > alone + 5000, `${out.volume} is not more than ${alone}`);
    }
    const [ended, plain] = [{ outside: 'b' }, {}].map((more) => volume(b, pouring(x, more), middleOf(clear)));
    const walls = volume(b, middleOf(clear));
    assert.ok(plain > walls + 1, 'without it the spout sticks into the inside');
    assert.ok(Math.abs(ended - walls) < 1, `${ended - walls} mm3 in the space`);
  });
}

test.slow('a spout joins a curved body that a shell step made hollow', () => {
  const { hollow, ...solid } = teapot;
  const out = build(solid, { id: 's', type: 'shell', ...hollow }, pouring(60, pipe));
  assert.ok(!out.problems.some((p) => p.level === 'error'), JSON.stringify(texts(out)));
  assert.ok(out.box[1][0] >= 112, JSON.stringify(out.box));
  assert.ok(isSound(kernel.body()));
});

test('"outside" goes with "repeat", and what comes out past the space is taken away', () => {
  const ring = { repeat: { circle: { count: 3, axis: 'Z' } } };
  const one = volume(mug, { ...mugHandle, outside: 'b' }) - volume(mug);
  const three = build(mug, { ...mugHandle, ...ring, outside: 'b' });
  assert.deepEqual(texts(three), []);
  assert.ok(Math.abs(three.volume - volume(mug) - 3 * one) < one * 1e-3);

  const bar = (more) => ({ id: 'h', type: 'cylinder', axis: '-X', at: [60, 0, 45], d: 10, h: 110, outside: 'b', ...more });
  const out = build(mug, bar());
  assert.deepEqual(texts(out), []);
  assert.ok(Math.abs(out.box[0][0] + 40) < 1e-3 && Math.abs(out.box[1][0] - 60) < 1e-3, JSON.stringify(out.box));
  const even = build(mug, bar({ h: 120 }));
  assert.ok(Math.abs(even.box[0][0] + 60) < 1e-3 && Math.abs(even.box[1][0] - 60) < 1e-3, 'one that is even keeps both ends');
});

const deep = { id: 'b', type: 'sphere', size: [100, 100, 60], hollow: { t: 3, open: ['+Z'] } };
const leg = { id: 'h', type: 'cylinder', axis: '-Z', at: [25, 0, -20], d: 8, h: 15, outside: 'b' };
// How far the finished part reaches into the space of a bowl that is open at the top: every corner of its mesh is looked
// at, as cutting it with the whole space takes many seconds.
function reachesIn({ size, hollow }) {
  const half = size.map((v) => v / 2 - hollow.t);
  const { vertices } = kernel.body().mesh({ tolerance: 0.05, angularTolerance: 0.3 });
  let most = 0;
  for (let i = 0; i < vertices.length; i += 3) {
    if (vertices[i + 2] > -1e-3) continue;
    most = Math.max(most, (1 - Math.hypot(...half.map((v, k) => vertices[i + k] / v))) * Math.min(...half));
  }
  return most;
}
const ringOf = (count) => ({ repeat: { circle: { count, axis: 'Z' } } });

for (const [name, foot, sizes] of [
  ['round legs', leg, [32620, 33533]],
  ['tapered legs', { ...leg, d2: 5 }, [32415, 32917]],
  ['square legs', { id: 'h', type: 'extrude', axis: '-Z', at: [25, 0, -20], depth: 15, shape: { kind: 'rect', w: 8, h: 6 }, outside: 'b' }, [32600, 33473]],
]) {
  test.slow(`${name} under a hollow bowl end at its wall, one or a circle of them`, () => {
    for (const [i, more] of [{}, ringOf(3)].entries()) {
      for (const blend of [undefined, 2]) {
        const h = { ...foot, ...more, blend };
        const out = build(deep, h);
        assert.deepEqual(texts(out), []);
        assert.equal(out.pieces, 1);
        assert.ok(isSound(kernel.body()));
        if (blend) assert.ok(out.volume > sizes[i] + 5 && out.volume < sizes[i] * 1.01, `${out.volume} with a blend`);
        else assert.ok(Math.abs(out.volume - sizes[i]) < sizes[i] * 1e-3, `${out.volume} is not ${sizes[i]}`);
        assert.ok(reachesIn(deep) < 0.01, `${reachesIn(deep)} mm into the space`);
      }
    }
    build(deep, { ...foot, outside: undefined });
    assert.ok(reachesIn(deep) > 1, 'without it a leg does stick in');
  });
}

test.slow('a circle of legs is cut off once where the bowl is round about its axis, and each by itself where it is not', async () => {
  let cuts = 0;
  const counting = await loadKernel((r) => ({
    getOC: () => new Proxy(r.getOC(), { get: (oc, key) => {
      if (key === 'BRepAlgoAPI_Cut') cuts++;
      return oc[key];
    } }),
  }));
  const cutsFor = (...steps) => {
    cuts = 0;
    const out = counting.build(part(steps));
    assert.deepEqual(texts(out), []);
    return { cuts, volume: out.volume };
  };
  const one = cutsFor(deep, leg);
  assert.ok(one.cuts > 0);
  assert.equal(cutsFor(deep, { ...leg, ...ringOf(3) }).cuts, one.cuts);

  const ellipse = { ...deep, size: [100, 80, 60] };
  const alone = volume(ellipse);
  const turned = [0, 1, 2].map((i) => [25 * Math.cos((i * 2 * Math.PI) / 3), 25 * Math.sin((i * 2 * Math.PI) / 3), -20]);
  const apart = turned.reduce((sum, at) => sum + volume(ellipse, { ...leg, at }) - alone, alone);
  const three = cutsFor(ellipse, { ...leg, ...ringOf(3) });
  assert.ok(three.cuts >= one.cuts + 2);
  assert.ok(Math.abs(three.volume - apart) < 1, `${three.volume} is not ${apart}`);
  const beside = { ...leg, repeat: { circle: { count: 3, axis: 'Z', center: [5, 0, 0] } } };
  assert.ok(cutsFor(deep, beside).cuts >= one.cuts + 2, 'turned around another axis they are not alike');
  build(deep, beside);
  assert.ok(reachesIn(deep) < 0.01);
});

test('a step whose "outside" cannot be followed is built as usual and reported', () => {
  const plain = volume(mug, mugHandle);
  const solid = { ...mug, hollow: undefined };
  const h = { ...mugHandle, outside: 'b' };
  const why = (steps, id = 'h') => build(...steps).problems.filter((p) => p.id === id && p.text.includes('"outside"')).map((p) => [p.level, p.text]);
  const missing = [['warning', '"outside" was left out: there is no earlier step "cup" in its group']];
  assert.deepEqual(why([mug, { ...h, outside: 'cup' }]), missing);
  assert.ok(Math.abs(volume(mug, { ...h, outside: 'cup' }) - plain) < 1e-3);
  assert.deepEqual(why([{ ...mug, id: 'cup', group: 'other' }, mug, { ...h, outside: 'cup' }]), missing);
  assert.deepEqual(why([solid, h]), [['warning', '"outside" was left out: "b" is not a step with "hollow"']]);
  assert.ok(Math.abs(volume(solid, h) - volume(solid, mugHandle)) < 1e-3);
  assert.match(why([mug, { id: 'h', type: 'hole', at: [0, 0, 3], d: 5, outside: 'b' }])[0][1], /it only works when adding/);
  assert.deepEqual(why([mug, { id: 'h', type: 'sphere', d: 10, at: [0, 0, 40], outside: 'b' }]), [['error', 'all of it lies in the space inside "b": leave out "outside", or move it to the wall']]);
});

// Smooth bodies, on which an exact comparison takes seconds. The volumes are those from when each was still compared.
const vase = {
  id: 'b', type: 'loft', ruled: false, hollow: { t: 2.5, open: ['+Z'] },
  sections: [[0, 60, 40], [40, 80, 56], [80, 50, 34]].map(([h, ...size]) => ({ h, shape: oval(...size) })),
};
const eggBowl = { id: 'b', type: 'sphere', size: [90, 70, 60], hollow: { t: 3, open: ['+Z'] } };
const arm = { id: 'c', type: 'cylinder', axis: '+X', at: [36, 0, 40], d: 14, h: 40 };
const foot = { id: 'c', type: 'cylinder', at: [0, 0, -35], d: 30, h: 9 };
const POKES = '"c" sticks out through the wall of "b"';

for (const [name, b, c, whole] of [['a smooth loft with a handle', vase, arm, 47852.071], ['an egg-shaped bowl with a foot', eggBowl, foot, 27295.478]]) {
  test(`${name} that ends at the wall is checked in under a second`, () => {
    const out = kernel.build(part([b, { ...c, outside: 'b' }]), { later: true });
    const from = process.cpuUsage();
    const found = finish(kernel.check());
    const { user, system } = process.cpuUsage(from);
    assert.deepEqual([...out.problems, ...found], []);
    assert.ok(Math.abs(out.volume - whole) < 0.1, `${out.volume} mm3`);
    assert.ok((user + system) / 1e6 < 1, `${(user + system) / 1e6} s`);
    assert.deepEqual(texts(build(b, c)), [POKES], 'without "outside" it is still compared');
  });
}

test('a step that ends at one wall is still compared with the others', () => {
  const other = { ...mug, id: 'b2', at: [100, 0, 0] };
  const bar = { id: 'c', type: 'cylinder', axis: '+X', at: [30, 0, 45], d: 10, h: 50 };
  assert.deepEqual(texts(build(mug, other, { ...bar, outside: 'b' })), ['"c" sticks out through the wall of "b2"']);
  assert.deepEqual(texts(build(mug, other, { ...bar, outside: 'b2' })), [POKES]);
  assert.ok(texts(build(mug, { ...bar, outside: 'cup' })).includes(POKES), 'also when "outside" was left out');
});

test('the end follows the wall when only the hollow step changes', () => {
  const h = { ...mugHandle, outside: 'b' };
  build(mug, h);
  for (const t of [2, 5]) {
    const b = { ...mug, hollow: { ...mug.hollow, t } };
    assert.deepEqual(texts(build(b, h)), []);
    assert.ok(inSpace(b, h) < 1e-3);
  }
});

test('the name in "outside" is that of a step, never of a size', () => {
  const f = { ...mugHandle, outside: 'b' };
  assert.equal(paramsUsed(f, { params: { b: {} } }).size, 0);
  const now = { ...emptyPart(), features: [{ ...mug, group: 'other' }] };
  const [names, piece] = [{}, { steps: [], shared: [], group: 'cup' }];
  for (const feature of [mug, f]) applyLine(now, lineForPiece({ feature: { ...feature, group: 'cup' } }, piece, now, names).line);
  assert.deepEqual(now.features.map((x) => [x.id, x.outside]), [['b', undefined], ['b_2', undefined], ['h', 'b_2']], 'it follows a step that got another name');
});

test('a hollow step is not taken out from under one that names it in "outside"', () => {
  const block = { id: 'base', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 200, h: 200 } };
  const h = { ...mugHandle, outside: 'b' };
  const [before, after, now] = [[block], [block, mug], [block, mug, h]].map((features) => ({ ...emptyPart(), features }));
  assert.equal(removalNamed(['b'], now), null);
  assert.deepEqual(removalNamed(['b'], { ...now, features: [block, mug, mugHandle] })?.steps, ['b']);
  assert.equal(withoutChange(clone(now), before, after), null);
  assert.deepEqual(sortLate([{ feature: h }], after, before).wanted, [], 'a late handle does not come without it');
  assert.equal(sortLate([{ feature: h }], after, after).wanted.length, 1);
});

test('the guide tells when to use "outside"', () => {
  assert.match(GUIDE, /\noutside .*every handle, spout, foot or bracket that joins a hollow body, and start it a little inside the wall/);
});
