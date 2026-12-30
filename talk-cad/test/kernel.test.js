import { test } from './part.js';
import assert from 'node:assert/strict';
import * as r from 'replicad';
import { _3DShape, importSTEP, makeBox, makeCompound, makeVertex, measureArea, measureDistanceBetween, measureVolume, Shape, Solid } from 'replicad';
import { loadKernel } from './load-kernel.js';
import { finish, groupOrder } from '../src/kernel.js';
import { inRows, roomInRows } from '../src/rows.js';
import { layOut } from '../src/letters.js';
import { hungCoil } from '../src/coil.js';
import { jointsOf, mechanismOf, wayBetween } from '../src/linkage.js';
import { clone, longestSide, pieceAlone, scaleGuesses, scaleWhole } from '../src/model.js';
import { shadesOf } from '../src/shades.js';
import { findTouch } from '../src/touch.js';
import { minus, now } from '../scripts/stopwatch.mjs';

const kernel = await loadKernel();
const PI = Math.PI;
const part = (features, params = {}) => ({ name: 't', params, features, notes: [] });
const near = (got, want, tol = 1e-4) => assert.ok(Math.abs(got - want) <= Math.abs(want) * tol + 1e-6, `got ${got}, wanted ${want}`);
// Many parts here have a piece in the air to try something else. What is said about that has tests of its own.
const grounded = (problems) => problems.filter((p) => p.kind !== 'floating');
// With this among the steps the look for pieces in the air is left out, where a test counts what is measured.
const HIDDEN_STEP = { id: 'spare', type: 'sphere', d: 1, off: true };
const clean = (out) => assert.deepEqual(grounded(out.problems), []);
const block = (w, d, h, more = {}) => ({ id: 'base', type: 'extrude', op: 'add', axis: '+Z', depth: h, shape: { kind: 'rect', w, h: d }, ...more });
const boxIs = (out, want) => out.box.flat().forEach((v, i) => assert.ok(Math.abs(v - want.flat()[i]) < 1e-3, `box ${JSON.stringify(out.box)}`));

// Runs a check to its end.
const look = (k) => finish(k.check());

test('plate driven by named sizes', () => {
  const p = part([block('w', 'w/2', 't')], { w: { value: 2, unit: 'in' }, t: { value: 5, unit: 'mm' } });
  const out = kernel.build(p);
  clean(out);
  near(out.volume, 50.8 * 25.4 * 5);
  boxIs(out, [[-25.4, -12.7, 0], [25.4, 12.7, 5]]);
});

test('extrudes point the way their axis says, on every axis', () => {
  const s = { kind: 'rect', w: 10, h: 4, c: [5, 2] };
  const want = {
    '+Z': [[0, 0, 0], [10, 4, 3]], '-Z': [[0, 0, -3], [10, 4, 0]],
    '+Y': [[0, 0, 0], [10, 3, 4]], '-Y': [[0, -3, 0], [10, 0, 4]],
    '+X': [[0, 0, 0], [3, 10, 4]], '-X': [[-3, 0, 0], [0, 10, 4]],
  };
  for (const [axis, box] of Object.entries(want)) {
    const out = kernel.build(part([{ id: 'a', type: 'extrude', axis, depth: 3, shape: s }]));
    clean(out);
    boxIs(out, box);
  }
  boxIs(kernel.build(part([{ id: 'a', type: 'extrude', axis: '+Y', both: true, depth: 6, shape: s }])), [[0, -3, 0], [10, 3, 4]]);
});

test('a tray with a curved outline is rounded and hollowed to its full size', () => {
  const tray = (start, there, back, more) => kernel.build(part([{
    id: 'e', type: 'extrude', shape: { kind: 'path', start, to: [{ curve: there }, { curve: back, smooth: true }] }, ...more,
  }]));
  const soft = (t) => tray([-40, 0], [[-20, 28], [15, 20], [40, 0]], [[15, -20], [-20, -28], [-40, 0]], { depth: 20, hollow: { t, open: ['+Z'] }, round: 3 });
  const wavy = (t) => tray([-30, 0], [[-25, 20], [0, 16], [30, 25], [45, 0]], [[20, -24], [-10, -18], [-30, 0]], { depth: 15, hollow: { t, open: ['+Z'] }, round: 2.5 });
  const softBox = [[-39.7078, -29.1833, 0], [41.8376, 29.2088, 20]];
  const wavyBox = [[-29.9685, -24.9779, 0], [45.5203, 25.1447, 15]];
  for (const [make, t, volume, box] of [[soft, 2, 13409, softBox], [soft, 3, 19477, softBox], [wavy, 1.6, 8454.5, wavyBox], [wavy, 3, 15030, wavyBox]]) {
    const out = make(t);
    clean(out);
    near(out.volume, volume, 1e-3);
    boxIs(out, box);
  }
});

test('holes: through, blind, counterbore, countersink', () => {
  const solid = 40 * 40 * 10;
  const drill = (h) => kernel.build(part([block(40, 40, 10), { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], ...h }]));
  let out = drill({ d: 6, depth: 'through' });
  clean(out);
  near(solid - out.volume, PI * 9 * 10);
  out = drill({ d: 6, depth: 4 });
  near(solid - out.volume, PI * 9 * 4);
  out = drill({ d: 6, depth: 'through', cbore: { d: 12, depth: 3 } });
  near(solid - out.volume, PI * 36 * 3 + PI * 9 * 7);
  out = drill({ d: 6, depth: 'through', csink: { d: 12, angle: 90 } });
  near(solid - out.volume, (PI * 3 / 3) * (36 + 18 + 9) + PI * 9 * 7);
});

test('a hole started off the part is moved onto it and reported', () => {
  const out = kernel.build(part([block(40, 40, 10), { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, -20], d: 6, depth: 4 }]));
  near(16000 - out.volume, PI * 9 * 4);
  assert.equal(out.problems[0].level, 'warning');
});

test('a hole that points away from the part is turned round and reported', () => {
  const box = block(60, 40, 20);
  const drill = (h, ...more) => kernel.build(part([box, ...more, { id: 'h', type: 'hole', at: [0, 0, 20], d: 6, ...h }]), { ghosts: ['h'] });
  const warning = [{ id: 'h', level: 'warning', text: 'it pointed away from the part, so it was turned round' }];
  const cbore = { d: 12, depth: 3 };
  const csink = { d: 12, angle: 90 };
  const holes = [
    [{ depth: 5 }, PI * 9 * 5],
    [{ depth: 0.2 }, PI * 9 * 0.2],
    [{ depth: 'through', cbore }, PI * 36 * 3 + PI * 9 * 17],
    [{ depth: 'through', csink }, PI * 63 + PI * 9 * 17],
    [{ depth: 5, at: [[-10, 0, 20], [10, 0, 20]] }, PI * 9 * 10],
    [{ depth: 5, repeat: { mirror: 'Z', at: 10 } }, PI * 9 * 10],
  ];
  for (const [h, want] of holes) {
    const right = drill({ ...h, axis: '-Z' });
    clean(right);
    near(48000 - right.volume, want, 1e-3);
    const wrong = drill({ ...h, axis: '+Z' });
    assert.deepEqual(wrong.problems, warning);
    near(48000 - wrong.volume, want, 1e-3);
    assert.deepEqual(wrong.ghosts.h.map((g) => g.vertices.length), right.ghosts.h.map((g) => g.vertices.length));
  }
  const lowest = (out) => Math.min(...out.ghosts.h[0].vertices.filter((v, i) => i % 3 === 2));
  near(lowest(drill({ axis: '+Z', depth: 5 })), 15);
  // Turned onto a side face by `rot`, and pointing out of it.
  const side = drill({ at: [30, 0, 10], axis: '+Z', depth: 5, rot: { axis: 'Y', deg: 90 } });
  assert.deepEqual(side.problems, warning);
  near(48000 - side.volume, PI * 9 * 5);
});

test('a hole that cuts very little is not turned round', () => {
  const drill = (h) => kernel.build(part([block(60, 40, 20), { id: 'h', type: 'hole', d: 6, at: [0, 0, 20], ...h }]));
  const cuts = (h, want) => {
    const out = drill(h);
    clean(out);
    near(48000 - out.volume, want, 1e-2);
  };
  cuts({ axis: '+Z', depth: 'through' }, PI * 9 * 20); // runs both ways
  cuts({ axis: '-Z', depth: 0.01 }, PI * 9 * 0.01);
  cuts({ axis: '-Z', at: [0, 0, 20.045], depth: 0.05 }, PI * 9 * 0.005);
  cuts({ axis: '-Z', at: [0, 0, 20.5], depth: 5 }, PI * 9 * 4.5);
  // Its rim reaches 0.02 mm over the side of the part.
  const sliver = 9 * Math.acos(2.98 / 3) - 2.98 * Math.sqrt(9 - 2.98 ** 2);
  cuts({ axis: '-Z', at: [32.98, 0, 20], depth: 5 }, sliver * 5);
});

test.slow('hole patterns: mirror, circle, grid, list of points', () => {
  const hole = (h) => kernel.build(part([block(100, 100, 5), { id: 'h', type: 'hole', axis: '-Z', d: 4, depth: 'through', ...h }]));
  const one = PI * 4 * 5;
  const count = (out) => Math.round(((50000 - out.volume) / one) * 1000) / 1000;
  assert.equal(count(hole({ at: [30, 30, 5], repeat: [{ mirror: 'X' }, { mirror: 'Y' }] })), 4);
  assert.equal(count(hole({ at: [0, 30, 5], repeat: { mirror: 'X' } })), 1);
  assert.equal(count(hole({ at: [30, 0, 5], repeat: { circle: { count: 6, axis: 'Z' } } })), 6);
  assert.equal(count(hole({ at: [0, 0, 5], repeat: [{ linear: { count: 3, step: [20, 0, 0], centered: true } }, { linear: { count: 2, step: [0, 20, 0] } }] })), 6);
  assert.equal(count(hole({ at: [[-10, 0, 5], [10, 0, 5]] })), 2);
});

test('copies that lie apart are joined or cut in one go, with the same result as one by one', (t) => {
  const calls = (how, build) => {
    const spy = t.mock.method(_3DShape.prototype, how);
    const out = build();
    spy.mock.restore();
    return [out, spy.mock.callCount()];
  };
  const base = block(100, 40, 5);
  const rib = { type: 'extrude', at: [-40, 0, 4], depth: 11, shape: { kind: 'rect', w: 2, h: 30 } };
  const row = (count, step) => ({ repeat: { linear: { count, step: [step, 0, 0] } } });
  const same = (f, how, count, step) => {
    const [once, n] = calls(how, () => kernel.build(part([base, { ...f, id: 'row', ...row(count, step) }])));
    const alone = Array.from({ length: count }, (_, i) => ({ ...f, id: `r${i}`, at: [f.at[0] + i * step, ...f.at.slice(1)] }));
    const [each, m] = calls(how, () => alone.map((_, i) => kernel.build(part([base, ...alone.slice(0, i + 1)]))).at(-1)); // as a row they would go in at once
    near(once.volume, each.volume);
    boxIs(once, each.box);
    assert.equal(once.pieces, each.pieces);
    assert.deepEqual(once.problems, each.problems);
    assert.equal(m, count);
    return [once, n];
  };
  let [out, n] = same(rib, 'fuse', 6, 16);
  clean(out);
  near(out.volume, 20000 + 6 * 2 * 30 * 10);
  assert.deepEqual([out.pieces, n], [1, 1]);
  [out, n] = same({ ...rib, op: 'cut' }, 'cut', 2, 16);
  near(out.volume, 20000 - 2 * 2 * 30);
  assert.equal(n, 1);
  // Copies that overlap or touch go in at once too, without replicad's own fuse.
  [out, n] = same(rib, 'fuse', 3, 1);
  near(out.volume, 20000 + 4 * 30 * 10);
  assert.deepEqual([out.pieces, n], [1, 0]);
  [out, n] = same({ ...rib, at: [-38, 0, 4] }, 'fuse', 3, 2); // elsewhere, as the first copy above is still known
  near(out.volume, 20000 + 6 * 30 * 10);
  assert.deepEqual([out.pieces, n], [1, 0]);
  // The first of these touches the body, the other two stand clear of it.
  [out, n] = same({ ...rib, at: [40, 0, 4] }, 'fuse', 3, 16);
  near(out.volume, 20000 + 2 * 30 * 10 + 2 * 2 * 30 * 11);
  assert.deepEqual([out.pieces, n], [3, 1]);
});

test.slow('added copies whose boxes overlap go in at once, with the same result as one by one', async (t) => {
  const around = (count, more) => ({ id: 'row', type: 'extrude', ...more, repeat: { circle: { count, axis: 'Z' } } });
  const tooth = { kind: 'path', points: [[28, -3], [36, -1.5], [36, 1.5], [28, 3]] };
  const cases = {
    teeth: [{ id: 'disc', type: 'cylinder', d: 60, h: 8 }, around(24, { depth: 8, shape: tooth })],
    fins: [{ id: 'core', type: 'cylinder', d: 40, h: 40 }, around(12, { depth: 40, shape: { kind: 'rect', w: 14, h: 1.6, c: [24, 0] } })],
    'copies that overlap each other': [{ id: 'core', type: 'cylinder', d: 20, h: 10 }, around(8, { depth: 14, shape: { kind: 'rect', w: 16, h: 12, c: [12, 0] } })],
  };
  // A kernel whose joint operation is changed. Replicad's own fuse, for one copy at a time, stays as it is.
  const withFuse = (change) => loadKernel((all) => ({ getOC: () => new Proxy(all.getOC(), {
    get: (oc, name) => (name === 'BRepAlgoAPI_Fuse' ? change(oc[name]) : oc[name]),
  }) }));
  const gives = (size) => (Fuse) => class extends Fuse { Shape() { return makeBox([0, 0, 0], [size, size, size]).wrapped; } };
  const failing = {
    'it throws': () => class { constructor() { throw new Error('no'); } },
    'it loses some of the body': gives(1),
    'it adds more than the copies hold': gives(900),
  };
  const fuse = t.mock.method(_3DShape.prototype, 'fuse');
  const build = (own, features) => {
    fuse.mock.resetCalls();
    const out = own.build(part(features));
    clean(out);
    return [out, fuse.mock.callCount()];
  };
  for (const [name, features] of Object.entries(cases)) {
    const { count } = features[1].repeat.circle;
    const [once, n] = build(await loadKernel(), features);
    assert.equal(n, 0, name);
    for (const [why, change] of Object.entries(failing)) {
      const [each, m] = build(await withFuse(change), features);
      assert.equal(m, count, `${name}, when ${why}`);
      near(once.volume, each.volume);
      boxIs(once, each.box);
      assert.equal(once.pieces, each.pieces);
      if (name !== 'copies that overlap each other') break; // the quickest case tries every way it can fail
    }
  }
});

test('the rim of a knob, a gear or a cap is rounded in one part of it and repeated', async () => {
  let most = 0; // edges that OpenCascade got at once
  const own = await loadKernel((all) => ({ getOC: () => new Proxy(all.getOC(), {
    get: (oc, name) => (name !== 'BRepFilletAPI_MakeFillet' ? oc[name] : function counted(...args) {
      const maker = new oc[name](...args);
      let given = 0;
      maker.Add = (...edge) => {
        most = Math.max(most, ++given);
        return Object.getPrototypeOf(maker).Add.apply(maker, edge);
      };
      return maker;
    }),
  }) }));
  const round = (count, center = [0, 0, 0], axis = 'Z') => ({ repeat: { circle: { count, axis, center } } });
  const knob = [{ id: 'c', type: 'cylinder', d: 40, h: 20 }, { id: 'g', type: 'cylinder', op: 'cut', d: 4, h: 20, at: [21, 0, 0], ...round(24) }];
  const teeth = (points, more) => ({ id: 't', type: 'extrude', depth: 20, shape: { kind: 'path', points }, ...more });
  const soft = (r, face = '+Z') => ({ id: 'f', type: 'fillet', r, edges: { face } });
  // The volumes are those of the rounding all at once, where that goes.
  const cases = {
    'a knob': [[...knob, soft(1)], 23963.87],
    'with a square hole': [[...knob, teeth([[-3, -3], [3, -3], [3, 2], [-3, 2]], { op: 'cut' }), soft(1)], 23358.76],
    'with a mark on top': [[...knob, { id: 'm', type: 'extrude', op: 'cut', at: [0, 0, 18], depth: 2, shape: { kind: 'rect', w: 2, h: 14, c: [0, 9] } }, soft(1)], 23900.62],
    'lying down, away from the middle': [[
      { ...knob[0], axis: '+X', at: [5, 30, 7] }, { ...knob[1], axis: '+X', at: [5, 51, 7], ...round(24, [0, 30, 7], 'X') }, soft(1, '+X'),
    ], 23963.87],
    'a gear': [[{ ...knob[0], h: 10 }, teeth([[19, -2.4], [24, -1.2], [24, 1.2], [19, 2.4]], { depth: 10, ...round(20) }), soft(0.5)], 15275.05],
    'leaning teeth': [[knob[0], teeth([[17, 0], [21, 0], [21, 4]], { op: 'cut', ...round(16) }), soft(0.5)], 23747.4],
    // All at once, only half of its edges could be rounded.
    'round teeth': [[knob[0], { ...knob[1], op: 'add', at: [20, 0, 0] }, soft(0.5)], null],
  };
  for (const [name, [features, volume]] of Object.entries(cases)) {
    most = 0;
    const out = own.build(part(features));
    assert.deepEqual(out.problems, [], name);
    assert.equal(out.pieces, 1, name);
    assert.ok(most > 0 && most < 40, `${name}: ${most} edges at once`);
    if (volume) near(out.volume, volume, 5e-6);
    else {
      const sharp = own.build(part(features.slice(0, -1))).volume;
      // Along its rim of 197 mm it takes off about (1 - PI / 4) r2, and a bit less in the corners between the teeth.
      assert.ok(sharp - out.volume > 8 && sharp - out.volume < 12, `${name}: ${sharp - out.volume}`);
    }
  }
});

// A ring of fins on a round body. Each stands in its wall without coming through.
const drum = { id: 'drum', type: 'cylinder', d: 50, h: 40 };
const cup = { ...drum, hollow: { t: 3, open: '+Z' } };
const finRing = (count, more = {}, circle = {}) => ({ id: 'fins', type: 'extrude', at: [29, 0, 0], depth: 40, shape: { kind: 'rect', w: 12, h: 2 }, repeat: { circle: { count, ...circle } }, ...more });

test('a ring of fins around a round body takes about as long as joining plain fins to it one by one', async (t) => {
  const own = await loadKernel();
  const time = (make) => {
    const from = process.cpuUsage();
    const made = make();
    const { user, system } = process.cpuUsage(from);
    return { made, took: (user + system) / 1e6 };
  };
  own.build(part([cup, finRing(5, { round: 0.4 })])); // the engine warms up
  const rings = [
    ['on a hollow one', [cup, finRing(24)], 41493, 1.5], // 2.1 when each was compared with the wall
    ['rounded, on a solid one', [drum, finRing(24, { round: 0.5 })], 97595, 3],
    ['48 on a solid one', [drum, finRing(48)], 116965, 1.5],
  ].map(([name, features, volume, most]) => ({ name, volume, most, ...time(() => own.build(part(features))) }));
  // Against work of the engine itself, as the computers of GitHub are slower on one day than on another.
  const oneByOne = time(() => {
    let body = r.makeCylinder(25, 40);
    for (let i = 0; i < 24; i++) body = body.fuse(makeBox([23, -1, 0], [35, 1, 40]).rotate(i * 15, [0, 0, 0], [0, 0, 1]));
  }).took;
  for (const { name, volume, most, made, took } of rings) {
    const said = `${name}: ${took.toFixed(2)} s, ${(took / oneByOne).toFixed(2)} of the time`;
    t.diagnostic(said);
    clean(made);
    assert.equal(made.pieces, 1);
    near(made.volume, volume, 1e-3);
    assert.ok(took < oneByOne * most, said);
  }
});

test.slow('a rib changed inside a hollow body with a logo is not crossed with faces that it never meets', async (t) => {
  // Its rounded top bends along the whole arm, so an upright box around any of those faces holds most of the logo and ribs.
  const outline = { kind: 'path', start: [-78, 42], to: [[19, 24], [74, 20, 3], [80, 27, 4], [75, 37], { curve: [[54, 44], [20, 51], [-15, 56], [-50, 58], [-75, 59, 4]] }] };
  const rib = (id, x, z, w = 1.2) => ({ id, type: 'extrude', axis: '+Y', at: [0, 9, 0], depth: 6, shape: { kind: 'rect', w, h: 20, c: [x, z] }, repeat: { mirror: 'Y' } });
  const arm = (w) => part([
    { id: 'arm', type: 'extrude', axis: '+Y', both: true, depth: 34, round: 2.5, hollow: { t: 2, open: ['-Z'] }, shape: outline },
    { id: 'logo', type: 'extrude', axis: '-Y', at: [-48, -17, 47], depth: 0.4, shape: { kind: 'text', text: 'AMAZONBASICS', h: 3.2 } },
    rib('ribs', -40, 45, w), rib('more_ribs', -10, 42), rib('last_ribs', 20, 36),
    { id: 'window', type: 'extrude', op: 'cut', axis: '-X', at: [92, 0, 28], depth: 24, shape: { kind: 'rect', w: 24, h: 5 } },
  ]);
  const upright = await loadKernel((all) => ({ getOC: () => new Proxy(all.getOC(), {
    get: (oc, name) => (['BRepAlgoAPI_Fuse', 'BRepAlgoAPI_Cut'].includes(name) ? function upright() { return Object.assign(new oc[name](), { SetUseOBB() {} }); } : oc[name]),
  }) }));
  const change = (own) => {
    own.build(arm(1.2), { later: true });
    const from = now();
    const out = own.build(arm(1.4), { later: true });
    return { out, took: minus(now(), from).processor };
  };
  const [slow, quick] = [upright, await loadKernel()].map(change);
  const said = `${Math.round(quick.took)} ms of processor time, ${Math.round(slow.took)} ms with upright boxes`;
  t.diagnostic(said);
  const fresh = (await loadKernel()).build(arm(1.4), { later: true });
  clean(fresh);
  for (const { out } of [slow, quick]) {
    clean(out);
    near(out.volume, fresh.volume);
    boxIs(out, fresh.box);
  }
  assert.ok(quick.took < slow.took * 0.8, said);
});

test('copies around a hollow body are not each compared with its wall by exact shapes', (t) => {
  const intersect = t.mock.method(_3DShape.prototype, 'intersect');
  const compared = (features) => {
    intersect.mock.resetCalls();
    clean(kernel.build(part(features)));
    return intersect.mock.callCount();
  };
  const ball = { id: 'ball', type: 'sphere', d: 60, hollow: { t: 3, open: [] } };
  assert.ok(compared([cup, finRing(12, { at: [28, 0, 0] })]) <= 2, 'up to the inside of the wall');
  assert.ok(compared([ball, finRing(12, { at: [33, 0, -5], depth: 10 })]) <= 2, 'on a ball');
  assert.ok(compared([cup, finRing(5, {}, { angle: 200 })]) <= 2, 'part of the way round');
  const drain = { id: 'drain', type: 'hole', axis: '+Y', at: [0, -25, 20], d: 6, depth: 10 };
  assert.equal(compared([cup, finRing(12), drain]), 0, 'with a hole in one side');
});

test('copies around another axis than that of the hollow body are each looked at', () => {
  // The first fin only just reaches the wall, and the one across from it comes through.
  const out = kernel.build(part([cup, finRing(8, {}, { center: [2, 0, 0] })]));
  assert.deepEqual(out.problems.map((p) => p.text), ['"fins" sticks out through the wall of "drum"']);
  const box = { id: 'box', type: 'extrude', depth: 40, shape: { kind: 'rect', w: 50, h: 50 }, hollow: { t: 3, open: ['+Z'] } };
  assert.deepEqual(kernel.build(part([box, finRing(4)])).problems.map((p) => p.text), []);
  assert.deepEqual(kernel.build(part([box, finRing(4, { at: [24, 0, 0] })])).problems.map((p) => p.text), ['"fins" sticks out through the wall of "box"']);
});

test.slow('repeat keeps copies that only share their outer box, and drops real twins', () => {
  const vol = (f, repeat) => {
    const out = kernel.build(part([{ id: 'a', type: 'extrude', depth: 5, ...f, repeat }]));
    clean(out);
    return out.volume;
  };
  const bar = { shape: { kind: 'rect', w: 100, h: 6, angle: 45 } };
  near(vol(bar, { mirror: 'X' }), 5820);
  near(vol(bar, { circle: { count: 2, axis: 'Z', angle: 90 } }), 5820);
  near(vol(bar, { circle: { count: 4, axis: 'Z' } }), 5820);
  const l = { shape: { kind: 'path', points: [[-20, 0], [20, 0], [20, 5], [-15, 5], [-15, 30], [-20, 30]] } };
  near(vol(l, { mirror: 'X' }), (40 * 5 + 2 * 5 * 25) * 5);

  // Twins overlap exactly, so the volume can't tell them apart: count the solids.
  const made = (f, repeat) => {
    const out = kernel.build(part([block(100, 100, 5), { ...f, id: 'a', repeat }]), { ghosts: ['a'] });
    clean(out);
    return out.ghosts.a.length;
  };
  const both = [{ mirror: 'X' }, { mirror: 'Y' }];
  assert.equal(made({ type: 'hole', axis: '-Z', d: 4, depth: 'through', at: [0, 0, 5] }, both), 1);
  assert.equal(made({ type: 'extrude', depth: 9, shape: { kind: 'rect', w: 20, h: 10 } }, both), 1);
  assert.equal(made({ type: 'extrude', depth: 9, ...bar }, both), 2);
  assert.equal(made({ ...coil, at: [0, 0, 4.5] }, both), 1);
});

test.slow('a rounded loft mirrored onto itself counts once and keeps the part', () => {
  const rect = (w, h, r) => ({ kind: 'rect', w, h, r });
  const peg = (more) => {
    const sections = [{ h: 0, shape: rect(14, 12, 3) }, { h: 10, shape: rect(10, 10, 3) }, { h: 20, shape: rect(8, 6, 2) }];
    const out = kernel.build(part([block(100, 60, 20), { id: 'peg', type: 'loft', ruled: false, at: [15, 0, 20], sections, round: 1, ...more }]), { ghosts: ['peg'] });
    clean(out);
    return out;
  };
  const one = peg();
  const twin = peg({ repeat: { mirror: 'Y' } });
  assert.equal(twin.ghosts.peg.length, 1);
  assert.ok(twin.volume > 120000);
  near(twin.volume, one.volume);
  boxIs(twin, one.box);
  assert.equal(peg({ repeat: { mirror: 'X' } }).ghosts.peg.length, 2);
});

test('a step that would leave a body without a volume or a box is refused with a word', async () => {
  const base = block(20, 20, 10);
  const plain = kernel.build(part([base])).volume;
  const knob = { id: 'knob', type: 'cylinder', at: [0, 0, 5], d: 8, h: 10 };
  const kept = (out, id = 'knob') => {
    near(out.volume, plain);
    boxIs(out, [[-10, -10, 0], [10, 10, 10]]);
    assert.deepEqual(out.problems.map((p) => [p.id, p.level]), [[id, 'error']]);
    assert.match(out.problems[0].text, /left out/);
  };
  const made = new WeakSet();
  let Shape = r.Solid.prototype;
  while (!Object.hasOwn(Shape, 'fuse')) Shape = Object.getPrototypeOf(Shape);
  const { fuse, cut, intersect } = Shape;
  let castTo = null; // what the other ways to join give, which are tried when the first one goes wrong
  const fresh = () => loadKernel((all) => ({
    measureVolume: (s) => (made.has(s) ? NaN : all.measureVolume(s)),
    cast: (s) => castTo?.(all.cast(s)) ?? all.cast(s),
  }));
  try {
    castTo = (out) => {
      made.add(out);
      return out;
    };
    for (const [name, how] of Object.entries({ fuse, cut, intersect })) {
      Shape[name] = function (...a) {
        const out = how.apply(this, a);
        made.add(out);
        return out;
      };
    }
    for (const op of ['add', 'cut', 'intersect']) kept((await fresh()).build(part([base, { ...knob, op }])));
    // The steps after it go on from the body that stayed.
    const goesOn = async () => {
      const on = (await fresh()).build(part([base, knob, { id: 'hole', type: 'hole', axis: '-Z', d: 4, depth: 'through', at: [0, 0, 10] }]));
      near(on.volume, plain - PI * 4 * 10);
      assert.deepEqual(on.problems.map((p) => p.id), ['knob']);
    };
    Object.assign(Shape, { cut, intersect });
    await goesOn();
    Shape.fuse = () => makeCompound([]);
    castTo = () => makeCompound([]);
    kept((await fresh()).build(part([base, knob])));
    await goesOn();
  } finally {
    Object.assign(Shape, { fuse, cut, intersect });
  }
});

test('twins and mirror images are told apart without cutting them with each other', (t) => {
  const spy = t.mock.method(_3DShape.prototype, 'intersect');
  const made = (f, repeat = { mirror: 'Y' }) => {
    const out = kernel.build(part([block(100, 60, 20), { id: 'a', at: [0, 0, 20], ...f, repeat }]), { ghosts: ['a'] });
    clean(out);
    return [out.ghosts.a.length, out.volume];
  };
  const square = (w, more) => ({ kind: 'rect', w, h: w, ...more });
  const stud = { type: 'loft', sections: [{ h: 0, shape: square(12) }, { h: 20, shape: square(6) }], round: 1 };
  const row = { linear: { count: 4, step: [22, 0, 0], centered: true } };
  const start = process.cpuUsage();
  let [count, volume] = made({ ...stud, at: [15, 0, 20] });
  assert.equal(count, 1);
  near(volume, 121646.57);
  [count, volume] = made(stud, [row, { mirror: 'Y' }]);
  assert.equal(count, 4);
  near(volume, 126586.27);
  const { user, system } = process.cpuUsage(start);
  assert.ok((user + system) / 1e6 < 15, `took ${(user + system) / 1e6} s`); // over 100 s when they were cut
  assert.equal(made({ ...stud, round: undefined, hollow: { t: 1, open: ['+Z'] } })[0], 1);

  // The same box, but another shape: a wedge leans to one side, and a twisted bar only turns the other way.
  [count, volume] = made({ type: 'extrude', depth: 20, shape: { kind: 'path', points: [[-10, -8], [10, -8], [10, 8]] } });
  assert.equal(count, 2);
  near(volume, 120000 + (20 * 16 - (20 * 8) / 2) * 20); // each is half of the box, and a quarter of it is in both
  const twisted = { type: 'loft', sections: [0, 1, 2, 3].map((i) => ({ h: i * 8, shape: square(14, { angle: i * 15 }) })) };
  assert.equal(made(twisted)[0], 2);
  assert.equal(spy.mock.callCount(), 0);
});

test('profiles: slot, hexagon, ring, path with arc and corner radius', () => {
  const vol = (shape) => {
    const out = kernel.build(part([{ id: 'a', type: 'extrude', depth: 1, shape }]));
    clean(out);
    return out.volume;
  };
  near(vol({ kind: 'slot', len: 20, w: 6 }), 14 * 6 + PI * 9);
  near(vol({ kind: 'polygon', sides: 6, af: 10 }), (Math.sqrt(3) / 2) * 100);
  near(vol({ kind: 'circle', d: 20, holes: [{ kind: 'circle', d: 10 }] }), PI * 75);
  near(vol({ kind: 'path', start: [0, 0], to: [[30, 0], [30, 3], [3, 3], [3, 20], [0, 20], [0, 0]] }), 30 * 3 + 17 * 3);
  near(vol({ kind: 'path', start: [-5, 0], to: [[5, 0], { arc: [-5, 0], via: [0, 5] }] }), (PI * 25) / 2);
  near(vol({ kind: 'path', points: [[0, 0], [10, 0], [10, 10, 2], [0, 10]] }), 100 - (4 - PI));
  // Also on the last corner, and on the one it starts and ends at.
  near(vol({ kind: 'path', start: [0, 0], to: [[10, 0], [10, 10, 2], [0, 10, 2]] }), 100 - 2 * (4 - PI));
  near(vol({ kind: 'path', start: [0, 0], to: [[10, 0, 2], [10, 10, 2], [0, 10, 2], [0, 0, 2]] }), 100 - 4 * (4 - PI));
  near(vol({ kind: 'path', start: [0, 0, 2], to: [[10, 0], [10, 10], [0, 10]] }), 100 - (4 - PI));
  near(vol({ kind: 'rect', w: 10, h: 10, r: 50 }), PI * 25, 1e-2);
});

test('one arc and the straight line that closes it are an outline', () => {
  const start = [-2, 1.5];
  const arc = { arc: [2, 1.5], via: [0, -2.5] }; // a circle of 5 with a flat 1.5 from its middle
  const area = 6.25 * (PI - Math.acos(0.6)) + 3;
  const base = block(20, 20, 10);
  for (const shape of [{ start, to: [arc] }, { start, to: [arc, start] }, { points: [start, arc] }, { start: [2, 1.5], to: [{ arc: start, via: [0, -2.5] }] }]) {
    const d = { id: 'd', type: 'extrude', depth: 10, shape: { kind: 'path', ...shape } };
    let out = kernel.build(part([base, { ...d, op: 'cut' }]));
    clean(out);
    near(out.volume, 4000 - area * 10);
    out = kernel.build(part([d]));
    clean(out);
    near(out.volume, area * 10);
  }
  // Less than half a circle, slanted, from named sizes, and with round corners.
  const built = (shape, params) => {
    const out = kernel.build(part([{ id: 'd', type: 'extrude', depth: 1, shape: { kind: 'path', ...shape } }], params));
    clean(out);
    return out.volume;
  };
  near(built({ start: [0, 0], to: [{ arc: ['w', 'w'], via: ['w', 0] }] }, { w: { value: 10, unit: 'mm' } }), PI * 25);
  near(built({ start: [-4, 3], to: [{ arc: [4, 3], via: [0, 5] }] }), 25 * Math.acos(0.6) - 12);
  const soft = built({ start, to: [arc], r: 0.3 });
  assert.ok(soft < area && soft > area * 0.98, `got ${soft}`);

  const says = 'a path needs a start and at least 2 more points, or one arc that bends away from the straight line between its ends';
  for (const [shape, text = says] of [
    [{ start: [0, 0], to: [] }],
    [{ start: [0, 0], to: [[10, 0]] }],
    [{ start: [0, 0], to: [[10, 0], [0, 0]] }],
    [{ points: [[0, 0], [10, 0]] }],
    [{ start: [0, 0], to: [{ curve: [[10, 0]] }] }],
    [{ start: [0, 0], to: [{ arc: [10, 0], via: [5, 0] }] }],
    [{ start: [0, 0], to: [{ arc: [10, 3.3], via: [3, 0.99] }] }],
    [{ start: [0, 0], to: [{ arc: [10, 0], via: [15, 0] }] }],
    [{ start: [0, 0], to: [{ arc: [10, 0], via: [10, 0] }] }],
    [{ start: [0, 0], to: [{ arc: [0, 0], via: [5, 0] }] }],
    [{ points: [[0, 0], { arc: [10, 0], via: [5, 0] }] }],
    [{ start: [0, 0], to: [{ arc: [10, 0] }] }, 'side 1 is an arc and needs a "via" point'],
  ]) {
    const out = kernel.build(part([base, { id: 'd', type: 'extrude', op: 'cut', depth: 10, shape: { kind: 'path', ...shape } }]));
    assert.deepEqual(out.problems.map((p) => [p.id, p.text]), [['d', text]]);
    near(out.volume, 4000);
  }
});

// Holes on a grid of 7.5 mm, centred on the origin.
const grid = (nx, ny, hole) => Array.from({ length: nx * ny }, (_, i) => ({ ...hole, c: [((i % nx) - (nx - 1) / 2) * 7.5, (Math.floor(i / nx) - (ny - 1) / 2) * 7.5] }));

test('the time to build a plate grows evenly with its holes', () => {
  // Against each other, as a busy Mac takes more processor time for the same work.
  const time = (nx, ny) => {
    const start = process.cpuUsage();
    const out = kernel.build(part([block(160, 100, 3, { shape: { kind: 'rect', w: 160, h: 100, holes: grid(nx, ny, { kind: 'circle', d: 4 }) } })]));
    const { user, system } = process.cpuUsage(start);
    clean(out);
    near(out.volume, (160 * 100 - nx * ny * PI * 4) * 3);
    return user + system;
  };
  time(4, 3); // warms up
  const few = time(10, 6);
  const many = time(20, 12);
  assert.ok(many < few * 12, `240 holes took ${(many / few).toFixed(1)} times as long as 60`); // cut one by one: over 20 times
});

test('holes of any kind are cut out of any outline', () => {
  const vol = (shape, says = []) => {
    const out = kernel.build(part([{ id: 'a', type: 'extrude', depth: 1, shape }]));
    assert.deepEqual(out.problems.map((p) => p.text), says);
    return out.volume;
  };
  const plate = { kind: 'rect', w: 40, h: 30 };
  const round = (d, ...c) => ({ kind: 'circle', d, c });
  for (const [hole, area] of [
    [round(4), PI * 4],
    [{ kind: 'slot', len: 6, w: 3, angle: 30 }, 9 + PI * 2.25],
    [{ kind: 'polygon', sides: 6, af: 5 }, (Math.sqrt(3) / 2) * 25],
  ]) {
    near(vol({ ...plate, holes: grid(4, 3, hole) }), 1200 - 12 * area);
    near(vol({ kind: 'circle', d: 50, holes: grid(4, 3, hole) }), PI * 625 - 12 * area);
  }
  const lens = 2 * 9 * Math.acos(2 / 3) - 2 * Math.sqrt(36 - 16); // what two circles of 6, 4 apart, share
  near(vol({ ...plate, holes: [round(6, -2, 0), round(6, 2, 0), round(4, 12, 0)] }), 1200 - 2 * PI * 9 + lens - PI * 4);
  near(vol({ ...plate, holes: [round(6, 20, 0), round(4, 0, 0)] }), 1200 - PI * 4.5 - PI * 4);
  // A hole that has a hole of its own leaves an island.
  near(vol({ ...plate, holes: [{ ...round(10, 0, 0), holes: [round(4, 0, 0)] }, round(4, 12, 0)] }, ['the part is in 2 separate pieces that do not touch']), 1200 - PI * 25);
  // Inside the box of the outline, but in its notch, or across its slanted side.
  const path = (...to) => ({ kind: 'path', start: [0, 0], to });
  near(vol({ ...path([30, 0], [30, 10], [10, 10], [10, 30], [0, 30]), holes: [round(4, 20, 20), round(4, 5, 5)] }), 500 - PI * 4);
  near(vol({ ...path([30, 0], [0, 30]), holes: [round(4, 15, 15), round(4, 5, 5)] }), 450 - PI * 6);
  // In a band, where the space inside is a hole already.
  near(vol({ ...plate, band: { w: 6 }, holes: [round(4, 17, 0), round(4, -17, 0)] }), 1200 - 28 * 18 - 2 * PI * 4);
});

test('a plate with many holes can be hollowed and gets a band', () => {
  const shape = { kind: 'rect', w: 40, h: 30, holes: grid(4, 3, { kind: 'circle', d: 3 }) };
  let out = kernel.build(part([block(40, 30, 10, { shape }), { id: 'h', type: 'shell', t: 1, open: ['+Z'] }]));
  clean(out);
  near(out.volume, (1200 - 12 * PI * 2.25) * 10 - (38 * 28 - 12 * PI * 6.25) * 9);
  out = kernel.build(part([block(40, 30, 10, { shape }), groove({ kind: 'rect', w: 40, h: 30 }, { w: 1, inset: 0.5 })]));
  clean(out);
  near(out.volume, (1200 - 12 * PI * 2.25) * 10 - (39 * 29 - 37 * 27) * 0.5);
});

test('an outline that crosses itself is refused, and the rest is still built', () => {
  const refused = (shape, says, more = {}) => {
    const out = kernel.build(part([block(20, 20, 5), { id: 'a', type: 'extrude', depth: 4, shape, ...more }]));
    assert.deepEqual(out.problems.map((p) => p.id), ['a']);
    assert.ok(out.problems[0].text.includes(says), out.problems[0].text);
    near(out.volume, 2000);
  };
  const path = (start, ...to) => ({ kind: 'path', start, to });
  const bow = path([0, 0], [10, 10], [10, 0], [0, 10]);
  const says = 'its outline crosses itself near [5, 5], between side 1 and side 3';
  refused(bow, says);
  refused(path([0, 0], [10, 10], [10, 0], [0, 10], [0, 0]), says);
  refused({ kind: 'path', points: [[0, 0], [10, 10], [10, 0], [0, 10]] }, says);
  refused(path([0, 0], [10, 10, 1], [10, 0, 1], [0, 10]), says);
  // The side that closes it, with and without the first point repeated.
  refused(path([0, 0], [10, 0], [0, 10], [10, 10]), 'near [5, 5], between side 2 and side 4');
  refused(path([0, 0], [10, 0], [0, 10], [10, 10], [0, 0]), 'near [5, 5], between side 2 and side 4');
  // A corner that only touches another side, and two sides on top of each other.
  refused(path([0, 0], [10, 0], [10, 10], [5, 0], [0, 10]), 'near [5, 0], between side 1 and side 3');
  refused(path([0, 0], [10, 0], [10, 5], [8, 5], [8, 0], [4, 0], [4, 5], [0, 5]), 'near [8, 0], between side 1 and side 4');
  // An arc that dips through the side across from it.
  refused(path([-10, 0], [10, 0], [10, 5], { arc: [-10, 5], via: [0, -5] }), 'between side 1 and side 3');
  refused({ kind: 'rect', w: 10, h: 10, also: [bow] }, says);
  refused({ kind: 'rect', w: 40, h: 40, holes: [bow] }, says);
  refused(undefined, says, { type: 'revolve', profile: bow });
  refused(undefined, says, { type: 'loft', sections: [{ h: 0, shape: bow }, { h: 5, shape: bow }] });
});

test('outlines that only come close to themselves are built', () => {
  const vol = (start, ...to) => {
    const out = kernel.build(part([{ id: 'a', type: 'extrude', depth: 1, shape: { kind: 'path', start, to } }]));
    clean(out);
    return out.volume;
  };
  near(vol([0, 0], [4, 0], [4, 10], [10, 10], [10, 14], [-6, 14], [-6, 10], [0, 10]), 40 + 64); // T
  near(vol([0, 0], [20, 0], [20, 10], [18, 10], [18, 2], [2, 2], [2, 10], [0, 10], [0, 0]), 40 + 32); // U
  near(vol([0, 0], [10, 0], [10, 8], [18, 8], [18, 10], [8, 10], [8, 2], [0, 2]), 20 + 16 + 16); // Z
  // A thin curved wall between two arcs, and an arc of more than half a circle.
  near(vol([-50, 0], { arc: [50, 0], via: [0, 50] }, [49.8, 0], { arc: [-49.8, 0], via: [0, 49.8] }), (PI * (50 ** 2 - 49.8 ** 2)) / 2);
  near(vol([-3, -10], [3, -10], [3, -4], { arc: [-3, -4], via: [0, 5] }), 6 * 6 + 12 + 25 * (PI - Math.asin(0.6)));
});

const groove = (shape, band, more = {}) => ({ id: 'groove', type: 'extrude', op: 'cut', axis: '-Z', at: [0, 0, 10], depth: 0.5, shape: { ...shape, band }, ...more });
const rounded = (w, h, r) => w * h - (4 - PI) * r * r;

test('a band cuts a groove that follows a rounded outline', () => {
  const shape = { kind: 'rect', w: 40, h: 30, r: 5 };
  const body = block(40, 30, 10, { shape });
  const ring = rounded(34, 24, 2) - rounded(32, 22, 1);
  let out = kernel.build(part([body, groove(shape, { w: 1, inset: 3 })]));
  clean(out);
  near(rounded(40, 30, 5) * 10 - out.volume, ring * 0.5);
  // Without an inset it starts at the edge, and "add" raises it.
  out = kernel.build(part([body, groove(shape, { w: 1 }, { op: 'add', axis: '+Z' })]));
  clean(out);
  near(out.volume - rounded(40, 30, 5) * 10, (rounded(40, 30, 5) - rounded(38, 28, 4)) * 0.5);
  boxIs(out, [[-20, -15, 0], [20, 15, 10.5]]);
});

test('a band follows a path with an arc', () => {
  const shape = { kind: 'path', start: [-20, 0], to: [[20, 0], [20, 10], { arc: [-20, 10], via: [0, 30] }] };
  const out = kernel.build(part([block(0, 0, 10, { shape }), groove(shape, { w: 1, inset: 3 })]));
  clean(out);
  const inside = (t) => (40 - 2 * t) * (10 - t) + (PI * (20 - t) ** 2) / 2;
  near(inside(0) * 10 - out.volume, (inside(3) - inside(4)) * 0.5);
});

test('a band is made before angle, c, also and holes', () => {
  const shape = { kind: 'rect', w: 40, h: 20, angle: 90, c: [50, 0], band: { w: 2 }, also: [{ kind: 'rect', w: 18, h: 4, c: [50, 0] }], holes: [{ kind: 'circle', d: 2, c: [50, 0] }] };
  const out = kernel.build(part([{ id: 'a', type: 'extrude', depth: 1, shape }]));
  clean(out);
  near(out.volume, 800 - 36 * 16 + 16 * 4 - PI);
  boxIs(out, [[40, -20, 0], [60, 20, 1]]);
});

test.slow('a band that does not fit is reported and leaves the part whole', () => {
  const shapes = [{ kind: 'rect', w: 40, h: 6 }, { kind: 'slot', len: 40, w: 6 }, { kind: 'circle', d: 6 }, { kind: 'ellipse', w: 40, h: 6 }];
  for (const shape of shapes) {
    for (const [band, text] of [
      [{ w: 4 }, 'a band of 4 mm does not fit inside this outline'],
      [{ w: 1, inset: 2.5 }, 'a band of 1 mm, 2.5 mm in, does not fit inside this outline'],
      [{ w: 1, inset: 4 }, 'a band of 1 mm, 4 mm in, does not fit inside this outline'],
      [{ w: 0 }, 'band width must be more than 0'],
      [{ w: 1, inset: -1 }, 'band inset must not be less than 0'],
    ]) {
      const out = kernel.build(part([block(60, 30, 10), groove(shape, band)]));
      assert.deepEqual(out.problems, [{ id: 'groove', level: 'error', text }], shape.kind);
      near(out.volume, 18000);
    }
  }
});

test('changing a size a band uses rebuilds the groove', () => {
  const shape = { kind: 'rect', w: 40, h: 30 };
  const p = part([block(40, 30, 10), groove(shape, { w: 'line_w', inset: 'line_in/2' })], { line_w: { value: 1, unit: 'mm' }, line_in: { value: 6, unit: 'mm' } });
  const cut = () => {
    const out = kernel.build(p);
    clean(out);
    return 12000 - out.volume;
  };
  near(cut(), (34 * 24 - 32 * 22) * 0.5);
  p.params.line_w.value = 2;
  near(cut(), (34 * 24 - 30 * 20) * 0.5);
  p.params.line_in.value = 2;
  near(cut(), (38 * 28 - 34 * 24) * 0.5);
});

test('revolve, cylinder, cone and sphere on every axis', () => {
  for (const axis of ['X', 'Y', 'Z', '-X', '-Y', '-Z']) {
    let out = kernel.build(part([{ id: 'a', type: 'revolve', axis, at: [1, 2, 3], profile: [[5, 0], [10, 0], [10, 4], [5, 4]] }]));
    clean(out);
    near(out.volume, PI * 75 * 4);
    const k = 'XYZ'.indexOf(axis.at(-1));
    const base = [1, 2, 3][k];
    near(out.box[axis[0] === '-' ? 0 : 1][k], axis[0] === '-' ? base - 4 : base + 4);
    out = kernel.build(part([{ id: 'a', type: 'cylinder', axis, d: 10, d2: 4, h: 6 }]));
    clean(out);
    near(out.volume, ((PI * 6) / 3) * (25 + 10 + 4));
  }
  near(kernel.build(part([{ id: 'a', type: 'sphere', d: 10 }])).volume, (4 / 3) * PI * 125);
  near(kernel.build(part([{ id: 'a', type: 'revolve', angle: 90, profile: [[0, 0], [10, 0], [10, 4], [0, 4]] }])).volume, PI * 100);
});

test('a sphere with a width for each direction is an egg shape', () => {
  const egg = (more) => ({ id: 'egg', type: 'sphere', size: [20, 14, 24], ...more });
  const volume = (PI / 6) * 20 * 14 * 24;
  let out = kernel.build(part([egg({ at: [1, 2, 3] })]));
  clean(out);
  near(out.volume, volume, 1e-3);
  boxIs(out, [[-9, -5, -9], [11, 9, 15]]);
  out = kernel.build(part([egg({ size: ['w', 'w*0.7', 24], rot: { axis: 'Z', deg: 90 } })], { w: { value: 2, unit: 'cm' } }));
  clean(out);
  near(out.volume, volume, 1e-3);
  boxIs(out, [[-7, -10, -12], [7, 10, 12]]);
  out = kernel.build(part([block(80, 40, 20), egg({ op: 'cut', at: [20, 0, 20], repeat: { mirror: 'X' } })]));
  clean(out);
  near(out.volume, 64000 - volume, 1e-3);
  out = kernel.build(part([block(80, 40, 20), egg({ op: 'intersect', at: [0, 0, 20] })]));
  clean(out);
  near(out.volume, volume / 2, 1e-3);
  out = kernel.build(part([block(80, 40, 20), egg({ group: 'bud', at: [0, 0, 50], repeat: { linear: { count: 2, step: [15, 0, 0] } } })]));
  clean(out);
  boxIs(out, [[-40, -20, 0], [40, 20, 62]]);
  for (const size of [[20, 14], [20, null, 24], 20]) assert.match(kernel.build(part([egg({ size })])).problems[0].text, /"size" must be \[x, y, z\]/);
  for (const size of [[20, 0, 24], [20, 14, -24]]) assert.match(kernel.build(part([egg({ size })])).problems[0].text, /every entry of "size" must be more than 0/);
});

test('fillet and chamfer choose the edges asked for', () => {
  let out = kernel.build(part([block(40, 30, 10), { id: 'f', type: 'fillet', r: 4, edges: { dir: 'Z' } }]));
  clean(out);
  near(out.volume, 12000 - 4 * (16 - PI * 4) * 10);
  out = kernel.build(part([block(40, 30, 10), { id: 'c', type: 'chamfer', r: 1, edges: { face: '+Z' } }]));
  clean(out);
  assert.ok(out.volume < 12000 && out.volume > 12000 - 71);
  out = kernel.build(part([block(40, 30, 10), { id: 'c', type: 'chamfer', r: 1, edges: { near: [20, 0, 10] } }]));
  clean(out);
  near(out.volume, 12000 - 15);
});

// A stapler's arm, seen from the side: flat below, with one smooth curve as its top.
const archedTop = { id: 'arm', type: 'extrude', axis: '+Y', both: true, depth: 40, shape: { kind: 'path', start: [-80, 0], to: [[80, 0], [80, 12], { curve: [[40, 24], [-20, 30], [-80, 26]] }] } };

test('the edges of a side are those around its curved face when none lies at the outermost level', () => {
  const sharp = kernel.build(part([archedTop])).volume;
  // Each long edge is a bit over 160 mm, and its corner is close to square.
  const long = 2 * 160 * (4 - PI);
  const step = (type, more) => kernel.build(part([archedTop, { id: 'e', type, r: 2, ...more }]));
  const filleted = step('fillet', { edges: { face: '+Z' } });
  clean(filleted);
  assert.ok(sharp - filleted.volume > long && sharp - filleted.volume < long * 1.5, `took off ${sharp - filleted.volume}`);
  const chamfered = step('chamfer', { edges: { face: '+Z' } });
  clean(chamfered);
  assert.ok(chamfered.volume < filleted.volume - long);
  const rounded = kernel.build(part([{ ...archedTop, round: { r: 2, edges: { face: '+Z' } } }]));
  clean(rounded);
  near(rounded.volume, filleted.volume);
  // The other sides are flat, and the top's edges leave them as they are.
  const below = step('fillet', { edges: { face: '-Z' } });
  clean(below);
  near(sharp - below.volume, (4 - PI) * (2 * 160 + 2 * 40), 0.03);
});

test('a half round top counts as a curved side, a whole cylinder on its side does not', () => {
  const half = { id: 'a', type: 'extrude', axis: '+Y', depth: 40, shape: { kind: 'path', start: [-10, 0], to: [[10, 0], { arc: [-10, 0], via: [0, 10] }] } };
  const step = { id: 'e', type: 'fillet', r: 1, edges: { face: '+Z' } };
  const sharp = kernel.build(part([half])).volume;
  const out = kernel.build(part([half, step]));
  clean(out);
  assert.ok(out.volume < sharp - 1);
  const lying = kernel.build(part([{ id: 'a', type: 'cylinder', axis: '+Y', d: 20, h: 40 }, step]));
  assert.deepEqual(lying.problems.map((p) => p.text), ['no edge matches its "edges" selection']);
});

test('filleting everything skips seams and already smooth edges', () => {
  const out = kernel.build(part([
    block(40, 30, 10), { id: 'h', type: 'hole', at: [0, 0, 10], d: 8 },
    { id: 'v', type: 'fillet', r: 5, edges: { dir: 'Z' } }, { id: 'a', type: 'fillet', r: 1, edges: 'all' },
  ]));
  clean(out);
});

test('an impossible fillet is reported and the rest of the part survives', () => {
  const out = kernel.build(part([block(40, 30, 10), { id: 'f', type: 'fillet', r: 80, edges: { dir: 'Z' } }, { id: 'h', type: 'hole', at: [0, 0, 10], d: 8 }]));
  assert.equal(out.problems.length, 1);
  assert.equal(out.problems[0].id, 'f');
  near(out.volume, 12000 - PI * 16 * 10);
});

// The stapler of recording 20261228-173736 at 193.4 s, cut down to the steps
// that made its rounding grow a lump 3.7 mm past the end.
const stapler = {
  params: { length: { value: 170 }, width: { value: 40 }, base_h: { value: 13 }, height: { value: 58 }, top_w: { value: 34 }, corner_r: { value: 2 } },
  solids: [
    { id: 'base', type: 'extrude', axis: '+Y', at: [0, 0, 0], depth: 'width', both: true, shape: { kind: 'path', start: ['-length/2', 0], to: [['length/2', 0], ['length/2', 'base_h', 3], ['-length/2+4', 'base_h'], ['-length/2', 'base_h-4']] } },
    { id: 'hinge', type: 'extrude', axis: '+Y', at: [0, 0, 0], depth: 'top_w', both: true, shape: { kind: 'path', start: ['length*0.09', 'base_h'], to: [['length/2-3', 'base_h'], ['length/2-3', 'height*0.44'], ['length*0.14', 'height*0.44']] } },
    { id: 'top_arm', type: 'extrude', axis: '+Y', at: [0, 0, 0], depth: 'top_w', both: true, shape: { kind: 'path', start: ['-length/2+9', 'height*0.67'], to: [['length*0.12', 'height*0.41'], ['length*0.47', 'height*0.37'], ['length*0.49', 'height*0.48', 4], ['length*0.44', 'height*0.58', 8], { arc: ['-length/2+11', 'height'], via: ['length*0.08', 'height*0.86'] }, ['-length/2+9', 'height-3']] } },
  ],
  fillets: [
    { id: 'base_round', type: 'fillet', r: 'corner_r', edges: [{ y: 'width/2' }, { y: '-width/2' }] },
    { id: 'arm_round', type: 'fillet', r: 'corner_r', edges: [{ y: 'top_w/2' }, { y: '-top_w/2' }] },
  ],
};

test.slow('rounding never adds a lump outside the part, and says how to round it whole', () => {
  const { params, solids, fillets } = stapler;
  const before = kernel.build(part(solids, params));
  clean(before);
  const after = kernel.build(part([...solids, ...fillets], params));
  after.box.flat().forEach((v, i) => assert.ok(Math.abs(v - before.box.flat()[i]) < 0.01, `box ${JSON.stringify(after.box)}`));
  assert.equal(after.problems.length, 1);
  assert.equal(after.problems[0].id, 'arm_round');
  assert.match(after.problems[0].text, /^only \d+ of 24 edges could take the fillet; to round a whole body, put "round" on the step that makes it/);
});

test('a result with even a small lump outside the part is not taken', (t) => {
  const lump = (x) => makeBox([x - 1, -1, 4], [x, 1, 6]);
  const { fillet } = _3DShape.prototype;
  for (const [i, [out, taken]] of [[-0.5, true], [0.05, false], [3, false]].entries()) {
    const spy = t.mock.method(_3DShape.prototype, 'fillet', function (...args) { return fillet.apply(this, args).fuse(lump(20 + out)); });
    const made = kernel.build(part([block(40, 30, 10 + i, { round: 1 })])); // a new size, as an unchanged step is not built again
    spy.mock.restore();
    assert.equal(made.problems.length, taken ? 0 : 1, `${out} mm out: ${JSON.stringify(made.problems)}`);
    if (!taken) near(made.volume, 40 * 30 * (10 + i));
  }
});

test.slow('a body with a smooth curve is rounded without measuring the whole result', (t) => {
  const { get } = Object.getOwnPropertyDescriptor(shapeOf(_3DShape.prototype), 'boundingBox');
  const proto = _3DShape.prototype;
  let whole = 0;
  Object.defineProperty(proto, 'boundingBox', { configurable: true, get() { whole++; return get.call(this); } });
  t.after(() => { delete proto.boundingBox; });
  const curve = { curve: [[-60, 58], [0, 60], [50, 54], [83, 40]] };
  const out = kernel.build(part([armOf(outline([-85, 28], [-83, 52], curve, [86, 28]), { round: 1.5 })]));
  clean(out);
  near(out.volume, 169809.848);
  assert.ok(whole <= 2, `${whole} whole bodies measured`); // the sharp one, and the finished one for its size
});

test('a chamfer that takes only some edges does not suggest "round"', () => {
  const post = { id: 'post', type: 'extrude', at: [0, 0, 10], depth: 2, shape: { kind: 'rect', w: 10, h: 10 } };
  const out = kernel.build(part([block(40, 30, 10), post, { id: 'c', type: 'chamfer', r: 6, edges: { dir: 'Z' } }]));
  assert.deepEqual(out.problems.map((p) => p.text), ['only 6 of 8 edges could take the chamfer']);
});

const sound = (body) => {
  const check = new (r.getOC().BRepCheck_Analyzer)(body.wrapped, true);
  const is = check.IsValid();
  check.delete();
  return is;
};

// A plate with a grid of through holes, `gap` mm from middle to middle, and a step on the edges of its top.
const vent = (nx, ny, gap, shape, type) => part([
  { id: 'plate', type: 'extrude', depth: 4, shape: { kind: 'rect', w: 100, h: 60, r: 8 } },
  { id: 'holes', type: 'extrude', op: 'cut', depth: 4, shape, at: Array.from({ length: nx * ny }, (_, i) => [((i % nx) - (nx - 1) / 2) * gap, (Math.floor(i / nx) - (ny - 1) / 2) * gap, 0]) },
  ...(type ? [{ id: 'soft', type, r: 0.5, edges: { face: '+Z' } }] : []),
]);
const hexagon = { kind: 'polygon', sides: 6, af: 6 };
for (const [what, nx, ny, gap, shape, type, less] of [
  ['4 x 3 close hexagons', 4, 3, 8, hexagon, 'chamfer', 'chamfered by 0.25 mm, because 0.5 mm does not fit'],
  ['6 x 5 close hexagons', 6, 5, 8, hexagon, 'fillet', 'rounded by 0.25 mm, because 0.5 mm does not fit'],
  ['round holes', 4, 3, 6.8, { kind: 'circle', d: 6 }, 'fillet', 'rounded by 0.25 mm, because 0.5 mm does not fit'],
  ['square holes that only just touch', 4, 3, 7, { kind: 'rect', w: 6, h: 6 }, 'chamfer', 'chamfered by 0.25 mm, because 0.5 mm does not fit'],
  ['hexagons with room', 4, 3, 12, hexagon, 'fillet', null],
  ['hexagons with room', 4, 3, 12, hexagon, 'chamfer', null],
]) {
  test(`a ${type} on a plate with ${what} takes one size on every edge`, (t) => {
    clean(kernel.build(vent(nx, ny, gap, shape)));
    const sharp = kernel.body().edges.map((e) => e.pointAt(0.5).toTuple()).filter((p) => Math.abs(p[2] - 4) < 1e-6);
    const from = now();
    const out = kernel.build(vent(nx, ny, gap, shape, type));
    const took = minus(now(), from).processor / 1000;
    t.diagnostic(`${took.toFixed(2)} s of processor time`);
    assert.deepEqual(out.problems.map((p) => p.text), less ? [less] : []);
    assert.ok(took < 4, `took ${took} s`);
    assert.ok(sound(kernel.body()), 'the body is sound');
    const { edges } = kernel.body();
    assert.ok(sharp.every((p) => edges.every((e) => measureDistanceBetween(makeVertex(p), e) > 0.05)), 'no edge is still sharp');
  });
}

test('where only a few of the rims are too close, the others keep the full size', () => {
  const p = vent(1, 1, 0, { kind: 'rect', w: 6, h: 6 }, 'chamfer');
  p.features[1].at = [[-30, -15, 0], [-30, 15, 0], [0, 15, 0], [30, -15, 0], [30, 15, 0], [0, -15, 0], [6.8, -15, 0]];
  const out = kernel.build(p);
  assert.equal(out.problems.length, 1);
  assert.match(out.problems[0].text, /^only \d+ of 36 edges could take the chamfer$/);
});

test('a fillet larger than the corner radius of its outline keeps its full size when that goes', () => {
  const soft = (c, rad, edges) => kernel.build(part([block(60, 40, 10, { shape: { kind: 'rect', w: 60, h: 40, r: c } }), { id: 'f', type: 'fillet', r: rad, edges }]));
  for (const [c, rad, edges, volume] of [[1, 2, { face: '+Z' }, 23823.1], [0.3, 1, { face: '+Z' }, 23956.7], [3, 4, { face: '+Z' }, 23269], [1, 2, 'all', 23654.9]]) {
    const out = soft(c, rad, edges);
    clean(out);
    near(out.volume, volume, 1e-5);
  }
});

test('a chamfer that would come out damaged at the corners of its outline goes on smaller', () => {
  const out = kernel.build(part([block(60, 40, 10, { shape: { kind: 'rect', w: 60, h: 40, r: 1 } }), { id: 'c', type: 'chamfer', r: 2, edges: { face: '+Z' } }]));
  assert.deepEqual(out.problems.map((p) => p.text), ['chamfered by 1 mm, because 2 mm does not fit']);
  assert.ok(sound(kernel.body()), 'the body is sound');
});

test('one narrow notch does not make the blend on the rest of the body smaller', () => {
  const notch = { id: 'notch', type: 'extrude', op: 'cut', at: [0, 18, 0], depth: 10, shape: { kind: 'rect', w: 1.5, h: 10 } };
  for (const [type, done, volume] of [['fillet', 23, 23793.9], ['chamfer', 22, 23658.7]]) {
    const out = kernel.build(part([block(60, 40, 10), notch, { id: 'f', type, r: 1, edges: 'all' }]));
    assert.equal(out.problems.length, 1);
    assert.match(out.problems[0].text, new RegExp(`^only ${done} of 24 edges could take the ${type}`));
    near(out.volume, volume, 1e-5);
  }
});

// Two ribs with room for a radius of 2 mm, and a post of 3 mm thick that has it on only one side of each end.
const ribbed = (h) => part([
  block(80, 60, 'h'),
  { id: 'ribs', type: 'extrude', at: [0, 0, 'h'], depth: 6, shape: { kind: 'rect', w: 20, h: 8 }, repeat: { linear: { count: 2, step: [0, 11, 0] } } },
  { id: 'post', type: 'extrude', at: [-28, 0, 'h'], depth: 9, shape: { kind: 'rect', w: 3, h: 30 } },
  { id: 'f', type: 'fillet', r: 2, edges: { dir: 'Z' } },
], { h: { value: h } });

test('a fillet that fits on some edges takes all of those in a few tries, also after a size change', async () => {
  let tries = 0;
  const watched = await loadKernel((r) => ({
    getOC: () => new Proxy(r.getOC(), { get: (oc, name) => (tries += name === 'BRepFilletAPI_MakeFillet', oc[name]) }),
  }));
  for (const h of [10, 10.5, 14]) {
    tries = 0;
    const out = watched.build(ribbed(h));
    assert.deepEqual(out.problems.map((p) => p.text), ['only 14 of 16 edges could take the fillet; to round a whole body, put "round" on the step that makes it instead of a later fillet']);
    const corner = (4 - PI) * 4 / 4; // what a radius of 2 takes off an upright edge, by its height
    near(out.volume, 80 * 60 * h + 2 * 20 * 8 * 6 + 3 * 30 * 9 - corner * (4 * h + 8 * 6 + 2 * 9));
    boxIs(out, [[-40, -30, 0], [40, 30, h + 9]]);
    const check = new (r.getOC().BRepCheck_Analyzer)(watched.body().wrapped, true);
    assert.ok(check.IsValid(), 'the body is sound');
    check.delete();
    assert.ok(tries <= 12, `${tries} tries`); // 17 when each edge goes by itself
  }
});

// Points in rows around the middle, `step` apart.
const rows = (nx, ny, step, z) => Array.from({ length: nx * ny }, (_, i) => [(i % nx - (nx - 1) / 2) * step, (Math.floor(i / nx) - (ny - 1) / 2) * step, z]);
const grille = [
  block(120, 80, 20, { shape: { kind: 'rect', w: 120, h: 80, r: 8 }, hollow: { t: 2, open: ['-Z'] } }),
  { id: 'holes', type: 'hole', at: rows(8, 5, 10, 20), d: 3, depth: 5 },
];
const slits = (shape) => ({ id: 'vents', type: 'extrude', op: 'cut', axis: '-Z', depth: 3, shape, at: rows(3, 4, 12, 2) });
const lens = { kind: 'path', start: [-4, 0], to: [{ arc: [4, 0], via: [0, -2.5] }, { arc: [-4, 0], via: [0, 2.5] }] };

// The walls have room for the radius on one side only. The counts and volumes are those of taking the edges one after another, or better.
for (const [name, features, type, done, all, volume, most] of [
  ['40 holes in a hollow box', grille, 'fillet', 64, 112, 32026.8, 3],
  ['40 holes in a hollow box', grille, 'chamfer', 64, 112, 31775.2, 3],
  ['12 vents with curved walls', [block(80, 60, 2), slits(lens)], 'fillet', 42, 84, 8815.7, 12],
  ['a ring of 16 holes in a disc', [
    { id: 'disc', type: 'cylinder', d: 80, h: 2 },
    { id: 'holes', type: 'hole', at: [30, 0, 2], d: 5, repeat: { circle: { count: 16, axis: 'Z' } } },
  ], 'fillet', 17, 34, 9312.4, 0.8],
]) {
  test(`a ${type} of all edges of ${name} tries edges that are alike only once`, async (t) => {
    const own = await loadKernel();
    clean(own.build(part(features), { later: true }));
    const start = now();
    const out = own.build(part([...features, { id: 'f', type, r: 1, edges: 'all' }]), { later: true });
    const took = minus(now(), start).processor / 1000;
    t.diagnostic(`${took.toFixed(2)} s`);
    const [, some, of] = out.problems[0].text.match(new RegExp(`^only (\\d+) of (\\d+) edges could take the ${type}`));
    assert.equal(+of, all);
    assert.ok(+some >= done, `${some} edges`);
    near(out.volume, volume, 1.5e-3);
    const check = new (r.getOC().BRepCheck_Analyzer)(own.body().wrapped, true);
    assert.ok(check.IsValid(), 'the body is sound');
    check.delete();
    assert.ok(took < most, `${took.toFixed(2)} s`);
  });
}

test('a fillet of all edges of a cover with 160 holes rounds the outer edges first and stops after so many tries', async (t) => {
  const own = await loadKernel();
  const cover = [grille[0], { id: 'holes', type: 'hole', at: rows(16, 10, 6, 20), d: 3, depth: 5 }];
  const pin = { id: 'pin', type: 'cylinder', d: 2, h: 3, at: [0, 0, 19] }; // tells when the fillet is done
  const soft = part([...cover, { id: 'f', type: 'fillet', r: 1, edges: 'all' }, pin]);
  const at = {};
  const out = own.build(soft, { later: true, onStep: (id) => (at[id] = now()) });
  const took = minus(at.pin, at.f).processor / 1000;
  t.diagnostic(`${took.toFixed(2)} s, ${out.problems[0].text}`);
  const [, some, of] = out.problems[0].text.match(/^only (\d+) of (\d+) edges could take the fillet/);
  assert.equal(+of, 352);
  assert.ok(+some >= 170, `${some} edges`);
  assert.ok(sound(own.body()), 'the body is sound');
  const { edges } = own.body();
  for (const p of [[0, 40, 20], [0, -40, 20], [60, 0, 20], [-60, 0, 20]]) {
    assert.ok(edges.every((e) => measureDistanceBetween(makeVertex(p), e) > 0.5), `round at ${p}`);
  }
  assert.ok(took < 10, `${took.toFixed(2)} s`);
  const again = (await loadKernel()).build(soft, { later: true });
  assert.deepEqual([again.volume, again.problems], [out.volume, out.problems]);
});

const toothed = [
  { id: 'b', type: 'cylinder', axis: '+Z', d: 60, h: 10 },
  { id: 't', type: 'extrude', axis: '+Z', at: [31, 0, 0], depth: 10, shape: { kind: 'rect', w: 5, h: 2.4 }, repeat: { circle: { count: 40, axis: 'Z' } } },
];
const finned = [
  { id: 'b', type: 'extrude', axis: '+Z', depth: 5, shape: { kind: 'rect', w: 80, h: 50, r: 8 } },
  { id: 't', type: 'extrude', axis: '+Z', at: [-36, 0, 5], depth: 15, shape: { kind: 'rect', w: 1.5, h: 40 }, repeat: { linear: { count: 19, step: [4, 0, 0] } } },
];
// Teeth that are not alike, on an axis along X that is not in the middle.
const wheelTeeth = (id, count, angle, w, deg) => ({
  id, type: 'extrude', axis: '+X', at: [0, 65, 7], depth: w, shape: { kind: 'rect', w: 5, h: 2.4 },
  repeat: { circle: { count, axis: 'X', center: [0, 40, 7], angle } }, rot: { axis: 'X', deg, about: [0, 40, 7] },
});
const uneven = [{ id: 'b', type: 'cylinder', axis: '+X', at: [0, 40, 7], d: 50, h: 8 }, wheelTeeth('t', 14, 170, 8, 0), wheelTeeth('u', 12, 160, 6, 185)];
// The volumes are those of taking all edges in one go, but for the wheel: that way only 38 of its 312 edges go.
for (const [what, features, type, rad, top, volume] of [
  ['a gear with 40 teeth', toothed, 'chamfer', 0.5, 10, 31543.578],
  ['a gear with 40 teeth', toothed, 'fillet', 0.5, 10, 31590.299],
  ['a heat sink with 19 fins', finned, 'chamfer', 0.4, 20, 36696.463],
  ['a wheel with uneven teeth', uneven, 'fillet', 0.5, null, 16784.861],
]) {
  test(`a ${type} on ${what} softens every edge in a few seconds`, async (t) => {
    const plain = kernel.build(part(features), { later: true });
    const sharp = kernel.body().edges.map((e) => e.pointAt(0.5).toTuple()).filter((p) => top === null || Math.abs(p[2] - top) < 1e-6);
    const own = await loadKernel();
    const start = now();
    const out = own.build(part([...features, { id: 'f', type, r: rad, edges: 'top' }]), { later: true });
    const took = minus(now(), start).processor / 1000;
    t.diagnostic(`${took.toFixed(2)} s`);
    clean(out);
    assert.ok(out.volume < plain.volume, 'some is taken off');
    near(out.volume, volume, 1e-5);
    const body = own.body();
    assert.equal(body.solids.length, 1);
    assert.ok(sound(body), 'the body is sound');
    const skin = makeCompound(body.edges.map((e) => e.clone()));
    assert.ok(sharp.length > 70 && sharp.every((p) => measureDistanceBetween(makeVertex(p), skin) > 0.05), 'no edge is still sharp');
    assert.ok(took < 8, `${took.toFixed(2)} s`);
  });
}

test('one fin too thin for a chamfer is reported, and the others still take it', () => {
  const thin = { id: 'thin', type: 'extrude', at: [-36, 0, 5], depth: 15, shape: { kind: 'rect', w: 0.6, h: 40 } };
  const others = { ...finned[1], at: [-32, 0, 5], repeat: { linear: { count: 11, step: [4, 0, 0] } } };
  const out = kernel.build(part([finned[0], thin, others, { id: 'f', type: 'chamfer', r: 0.4, edges: { z: 20 } }]), { later: true });
  assert.deepEqual(out.problems.map((p) => p.text), ['only 47 of 48 edges could take the chamfer']);
});

test('12 square vents in a thin plate are rounded on every edge, by a size that fits', (t) => {
  const features = [block(80, 60, 2), slits({ kind: 'rect', w: 8, h: 3 })];
  clean(kernel.build(part(features)));
  const sharp = kernel.body().edges.map((e) => e.pointAt(0.5).toTuple());
  const start = now();
  const out = kernel.build(part([...features, { id: 'f', type: 'fillet', r: 1, edges: 'all' }]), { later: true });
  const took = minus(now(), start).processor / 1000;
  t.diagnostic(`${took.toFixed(2)} s`);
  assert.deepEqual(out.problems.map((p) => p.text), ['rounded by 0.5 mm, because 1 mm does not fit']);
  assert.ok(sound(kernel.body()), 'the body is sound');
  const { edges } = kernel.body();
  assert.ok(sharp.every((p) => edges.every((e) => measureDistanceBetween(makeVertex(p), e) > 0.05)), 'no edge is still sharp');
  assert.ok(took < 7, `${took.toFixed(2)} s`);
});

// Between the first two there is 1 mm, so only one of them has room for the radius.
test('two holes that crowd each other do not keep a fillet from the ones like them further off', () => {
  const holes = { id: 'holes', type: 'hole', at: [[-34, -3.5, 10], [-34, 3.5, 10], ...rows(5, 3, 12, 10)], d: 6 };
  const out = kernel.build(part([block(80, 60, 10), holes, { id: 'f', type: 'fillet', r: 2, edges: { kind: 'circle', z: 10 } }]));
  assert.match(out.problems[0].text, /^only 16 of 17 edges could take the fillet;/);
});

test('edges that run on smoothly into each other are rounded and counted together', () => {
  const slot = { id: 'slot', type: 'extrude', at: [0, 0, 10], depth: 6, shape: { kind: 'slot', len: 20, w: 10 } }; // its 4 edges on top make one line
  const thin = { id: 'thin', type: 'extrude', at: [25, 0, 10], depth: 6, shape: { kind: 'rect', w: 1, h: 10 } };
  const out = kernel.build(part([block(80, 60, 10), slot, thin, { id: 'f', type: 'fillet', r: 1.5, edges: { z: 16 } }]));
  assert.match(out.problems[0].text, /^only 6 of 8 edges could take the fillet;/);
});

// The volumes are those of taking the edges one after another. A corner with two of its three edges round has no room for the third.
for (const [name, more, rad, volume, sharp] of [
  ['a post', { id: 'post', type: 'extrude', at: [0, 0, 10], depth: 2, shape: { kind: 'rect', w: 10, h: 10 } }, 1, 28105.9, 4],
  ['a round post', { id: 'post', type: 'cylinder', at: [20, 0, 10], d: 8, h: 6 }, 4.5, 26420.1, 0],
]) {
  test(`a fillet that does not fit all round ${name} still rounds every edge of the block below`, () => {
    const solids = [block(70, 40, 10), more];
    clean(kernel.build(part(solids)));
    const middles = kernel.body().edges.map((e) => e.pointAt(0.5).toTuple());
    const out = kernel.build(part([...solids, { id: 'f', type: 'fillet', r: rad, edges: 'all' }]));
    near(out.volume, volume, 1e-3);
    const { edges } = kernel.body();
    const left = middles.filter((p) => edges.some((e) => measureDistanceBetween(makeVertex(p), e) < 1e-3));
    assert.ok(left.every((p) => p[2] === 12), `still sharp: ${left.join(' and ')}`); // only on top of the post
    assert.equal(left.length, sharp);
    if (sharp) assert.match(out.problems[0].text, new RegExp(`^only ${24 - sharp} of 24 edges could take the fillet;`));
    else clean(out);
  });
}

test('edges are listed again only after one could be taken', async () => {
  const reads = new Map();
  const watched = await loadKernel((r) => ({
    measureVolume: (s) => {
      if (!reads.has(s)) {
        reads.set(s, 0);
        Object.defineProperty(s, 'faces', { get: () => (reads.set(s, reads.get(s) + 1), Reflect.get(Object.getPrototypeOf(s), 'faces', s)) });
      }
      return r.measureVolume(s);
    },
  }));
  const post = { id: 'post', type: 'extrude', at: [0, 0, 10], depth: 2, shape: { kind: 'rect', w: 10, h: 10 } };
  const p = part([block(40, 30, 10), post, { id: 'c', type: 'chamfer', r: 6, edges: { dir: 'Z' } }]);
  const out = watched.build(p);
  assert.deepEqual(out.problems.map((x) => x.text), ['only 6 of 8 edges could take the chamfer']);
  near(out.volume, 11408);
  // The part as it was is listed before it is first measured. Each of the 6 that
  // follow is read once to check it and at most once to list its edges.
  // The last one is the finished body, read once more to find its size.
  const [before, ...after] = reads.values();
  assert.equal(before, 0);
  assert.equal(after.length, 6);
  assert.ok(after.every((n, i) => n <= (i === 5 ? 3 : 2)), `faces read ${after} times`);
});

test('a cut measures only the body it leaves, not again the one it started from', async () => {
  let looks = 0;
  const watched = await loadKernel((r) => ({ measureVolume: (s) => (looks++, r.measureVolume(s)) }));
  const steps = [block(40, 40, 10)];
  const measured = (step) => {
    if (step) steps.push(step);
    looks = 0;
    const out = watched.build(part(steps));
    clean(out);
    return [out.volume, looks];
  };
  const [whole, first] = measured();
  near(whole, 16000);
  assert.equal(first, 1);
  const [slotted, second] = measured({ id: 'slot', type: 'extrude', op: 'cut', at: [0, 0, 5], depth: 5, shape: { kind: 'rect', w: 20, h: 4 } });
  near(slotted, 15600);
  assert.equal(second, 1);
  const [drilled, third] = measured({ id: 'h', type: 'hole', axis: '-Z', at: [15, 15, 10], d: 6, depth: 'through' });
  near(drilled, 15600 - PI * 9 * 10);
  assert.equal(third, 1);
});

// A w x d x h block with every edge rounded: a smaller box grown by the radius.
const softBlock = (w, d, h, r) => {
  const [a, b, c] = [w, d, h].map((v) => v - 2 * r);
  return a * b * c + 2 * r * (a * b + b * c + a * c) + PI * r * r * (a + b + c) + (4 / 3) * PI * r ** 3;
};

test('a step rounds its own edges before it is joined', () => {
  const post = { id: 'post', type: 'extrude', at: [0, 0, 5], depth: 25, shape: { kind: 'rect', w: 10, h: 10 } };
  const out = kernel.build(part([block(40, 30, 10, { round: 2 }), post]));
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, softBlock(40, 30, 10, 2) + 10 * 10 * 20);
});

test('round takes an edge selection, and goes before rot, repeat and every position', () => {
  const corners = 4 * (16 - PI * 4) * 10;
  const round = { r: 4, edges: { dir: 'Z' } };
  let out = kernel.build(part([block(40, 30, 10, { round })]));
  clean(out);
  near(out.volume, 12000 - corners);
  out = kernel.build(part([block(40, 30, 10, { round, rot: { axis: 'X', deg: 90 }, repeat: { linear: { count: 2, step: [40, 0, 0] } } })]));
  clean(out);
  near(out.volume, 2 * (12000 - corners));
  out = kernel.build(part([block(40, 30, 10, { round, at: [[0, 0, 0], [40, 0, 0]] })]));
  clean(out);
  near(out.volume, 2 * (12000 - corners));
});

test('cylinder, revolve and loft can be rounded too', () => {
  const rect = (w, h) => ({ kind: 'rect', w, h });
  for (const f of [
    { type: 'cylinder', d: 20, h: 10 },
    { type: 'revolve', profile: [[5, 0], [10, 0], [10, 10], [5, 10]] },
    { type: 'loft', sections: [{ h: 0, shape: rect(20, 20) }, { h: 10, shape: rect(14, 14) }] },
  ]) {
    const sharp = kernel.build(part([{ id: 'a', ...f }]));
    const soft = kernel.build(part([{ id: 'a', ...f, round: 1 }]));
    clean(soft);
    assert.ok(soft.volume < sharp.volume && soft.volume > sharp.volume * 0.9, `${f.type}: ${soft.volume} of ${sharp.volume}`);
  }
});

test.slow('a round that does not fit is made smaller, with one warning', () => {
  const thinPlate = kernel.build(part([{ ...block(40, 20, 1.5), round: 1 }]));
  assert.deepEqual(thinPlate.problems, [{ id: 'base', level: 'warning', text: 'rounded by 0.5 mm, because 1 mm does not fit' }]);
  near(thinPlate.volume, softBlock(40, 20, 1.5, 0.5));
  clean(kernel.build(part([block(40, 20, 1.5, { round: 0.5 })])));
  for (const [r, used] of [[5, 2.5], [6, 3], [8, 4], [14, 3.5], [32, 4]]) {
    const p = part([block(40, 30, 10, { round: 'soft', at: [[0, 0, 0], [50, 0, 0]] })], { soft: { value: r, unit: 'mm' } });
    const out = kernel.build(p);
    const text = `rounded by ${used} mm, because ${r} mm does not fit`;
    assert.deepEqual(out.problems.filter((x) => x.id), [{ id: 'base', level: 'warning', text }]);
    near(out.volume, 2 * softBlock(40, 30, 10, used));
    assert.equal(p.params.soft.value, r);
  }
});

test('a round that only some edges can take leaves the others sharp, and says so', () => {
  // The step in its side is too low for any rounding.
  const shape = { kind: 'path', start: [0, 0], to: [[40, 0], [40, 20], [20, 20], [20, 20.1], [0, 20.1]] };
  const body = (more) => kernel.build(part([{ id: 'a', type: 'extrude', axis: '+Z', depth: 10, shape, ...more }]));
  const out = body({ round: 2 });
  assert.equal(out.problems.length, 1);
  assert.match(out.problems[0].text, /^only \d+ of 18 edges could be rounded, by [\d.]+ mm$/);
  assert.ok(out.volume < body().volume - 1, `${out.volume}`);
});

test('a round that fits at no size leaves the solid sharp, with one warning', () => {
  for (const r of [80, -1, 'nope']) {
    const out = kernel.build(part([block(40, 30, 10, { round: r, at: [[0, 0, 0], [40, 0, 0]] })]));
    assert.deepEqual(out.problems.map((p) => [p.id, p.level]), [['base', 'warning']], `round ${r}`);
    assert.match(out.problems[0].text, /left sharp/);
    near(out.volume, 24000);
  }
  const sharp = kernel.build(part([block(40, 30, 10, { round: 0 })]));
  clean(sharp);
  near(sharp.volume, 12000);
});

// How much a thin slab at height z, as wide and deep as given, still finds of the part.
const slice = (steps, w, d, z) => kernel.build(part([...steps, { ...block(w, d, 0.02), id: 'probe', op: 'intersect', at: [0, 0, z] }])).volume;

test('a round on a cut softens the pocket and leaves its opening as large', () => {
  const pocket = { id: 'c', type: 'extrude', op: 'cut', axis: '-Z', at: [0, 0, 10], depth: 4, shape: { kind: 'rect', w: 20, h: 10 }, round: 1 };
  const steps = [block(40, 30, 10), pocket];
  const out = kernel.build(part(steps));
  clean(out);
  const removed = 12000 - out.volume;
  assert.ok(removed < 799 && removed > 770, `removed ${removed}`);
  near(12000 - kernel.build(part([steps[0], { ...pocket, axis: '+Z', depth: -4 }])).volume, removed);
  // Strips across the middle of the opening: 20 of 30 mm and 10 of 20 mm are cut away.
  near(slice(steps, 30, 1, 9.98), 10 * 0.02);
  near(slice(steps, 1, 20, 9.98), 10 * 0.02);
  assert.ok(slice(steps, 30, 1, 6) > 11 * 0.02, 'the bottom is rounded');
});

test('a round on a cut with "both" leaves both ends sharp', () => {
  const slot = { id: 'c', type: 'extrude', op: 'cut', axis: '+Z', at: [0, 0, 5], both: true, depth: 10, shape: { kind: 'rect', w: 20, h: 10 }, round: 1 };
  const out = kernel.build(part([block(40, 30, 10), slot]));
  clean(out);
  near(12000 - out.volume, (200 - (4 - PI)) * 10);
});

test('cylinder, revolve and loft cuts are rounded at the bottom only, in every copy', () => {
  const circle = (d) => ({ kind: 'circle', d });
  const at = [[-10, 0, 10], [10, 0, 10]];
  for (const f of [
    { type: 'cylinder', d: 10, h: 4 },
    { type: 'revolve', profile: [[0, 0], [5, 0], [5, 4], [0, 4]] },
    { type: 'loft', sections: [{ h: 0, shape: circle(10) }, { h: 4, shape: circle(8) }] },
  ]) {
    const cut = { id: 'c', op: 'cut', axis: '-Z', at, ...f };
    const sharp = 12000 - kernel.build(part([block(40, 30, 10), cut])).volume;
    const out = kernel.build(part([block(40, 30, 10), { ...cut, round: 1 }]));
    clean(out);
    const removed = 12000 - out.volume;
    assert.ok(removed < sharp - 1 && removed > sharp * 0.95, `${f.type}: ${removed} of ${sharp}`);
  }
});

test('a cut whose round names its own edges rounds just those', () => {
  const pocket = { id: 'c', type: 'extrude', op: 'cut', axis: '-Z', at: [0, 0, 10], depth: 4, shape: { kind: 'rect', w: 20, h: 10 }, round: { r: 1, edges: { dir: 'Z' } } };
  const out = kernel.build(part([block(40, 30, 10), pocket]));
  clean(out);
  near(12000 - out.volume, (200 - (4 - PI)) * 4);
});

test('hollow on a cut, and round on an intersect, are reported and left out', () => {
  const tool = { id: 'c', type: 'cylinder', op: 'cut', d: 10, h: 10 };
  for (const [more, volume] of [[{ hollow: { t: 1 } }, 12000 - PI * 250], [{ op: 'intersect', round: 1 }, PI * 250]]) {
    const out = kernel.build(part([block(40, 30, 10), { ...tool, ...more }]));
    assert.deepEqual(out.problems.map((p) => [p.id, p.level]), [['c', 'warning']]);
    assert.match(out.problems[0].text, /was left out/);
    near(out.volume, volume);
  }
});

const plainBall = { id: 'ball', type: 'sphere', d: 16 };
const stem = (more) => ({ id: 'stem', type: 'cylinder', axis: '+Z', at: [2, 0, 0], d: 6, h: 25, ...more });
const stepProblems = (out) => out.problems.filter((p) => p.id).map((p) => [p.id, p.level, p.text]);

test('a step blends softly into the body it joins', () => {
  const sharp = kernel.build(part([plainBall, stem()]));
  const soft = kernel.build(part([plainBall, stem({ blend: 'soft' })], { soft: { value: 1.5, unit: 'mm' } }));
  clean(soft);
  assert.equal(soft.pieces, 1);
  assert.ok(soft.volume > sharp.volume + 1 && soft.volume < sharp.volume * 1.1, `${soft.volume} after ${sharp.volume}`);
  boxIs(soft, sharp.box);
});

test.slow('every kind of step that adds a solid can blend, also tilted', () => {
  const rect = (w, h) => ({ kind: 'rect', w, h });
  for (const f of [
    { type: 'extrude', at: [0, 0, 5], depth: 20, shape: rect(10, 8) },
    { type: 'cylinder', at: [0, 0, 5], d: 8, h: 20, rot: { axis: 'X', deg: 25 } },
    { type: 'revolve', axis: 'Z', at: [0, 0, 5], profile: [[0, 0], [5, 0], [3, 20], [0, 20]] },
    { type: 'loft', at: [0, 0, 5], sections: [{ h: 0, shape: rect(12, 10) }, { h: 20, shape: rect(6, 6) }] },
    { type: 'sphere', at: [0, 0, 13], d: 12 },
    { type: 'tube', d: 5, bend: 6, path: [[-12, 0, 5], [-12, 0, 25], [12, 0, 25], [12, 0, 5]] },
  ]) {
    const [sharp, soft] = [undefined, 1].map((blend) => kernel.build(part([block(40, 30, 10), { id: 'a', ...f, blend }])));
    clean(soft);
    assert.equal(soft.pieces, 1, f.type);
    assert.ok(soft.volume > sharp.volume + 1, `${f.type}: ${soft.volume} after ${sharp.volume}`);
  }
});

test('a sweep that starts inside a ball or a block blends softly into it', () => {
  const ellipse = (w, h) => ({ kind: 'ellipse', w, h });
  const handle = { id: 'handle', type: 'sweep', path: [[0, 0, 0], [0, 0, 20], [8, 0, 38]], sections: [{ t: 0, shape: ellipse(10, 6) }, { t: 1, shape: ellipse(6, 4) }] };
  for (const body of [{ ...plainBall, d: 24 }, block(40, 30, 10, { at: [0, 0, -5] })]) {
    const [sharp, soft, less] = [undefined, 3, 50].map((blend) => kernel.build(part([body, { ...handle, blend }])));
    clean(soft);
    assert.equal(soft.pieces, 1, body.type);
    assert.ok(soft.volume > sharp.volume + 1 && soft.volume < sharp.volume * 1.1, `${body.type}: ${soft.volume} after ${sharp.volume}`);
    assert.equal(less.pieces, 1, body.type);
    assert.ok(less.volume > soft.volume, `${body.type}: ${less.volume} after ${soft.volume}`);
    assert.equal(stepProblems(less).length, 1);
    assert.match(stepProblems(less)[0][2], /^rounded by [\d.]+ mm, because 50 mm does not fit$/);
  }
});

// The lower end of this handle stops just short: a corner of it comes out through the wall.
const flatHandle = { id: 'handle', type: 'sweep', at: [38, 0, 80], path: [[0, 0, 0], [28, 0, -5], [32, 0, -35], [0, 0, -60]], sections: [{ t: 0, shape: { kind: 'rect', w: 14, h: 8, r: 3 } }] };
const mug = { id: 'mug', type: 'cylinder', d: 80, h: 95 };
const bentMug = { id: 'mug', type: 'revolve', profile: [[0, 0], [39, 0], { arc: [39, 95], via: [40.2, 47] }, [0, 95]] };
// The exact volume of a body with such smooth surfaces can be some hundreds off, that of a fine mesh is not.
const meshVolume = (body) => {
  const { vertices, triangles } = body.mesh({ tolerance: 0.01, angularTolerance: 0.1 });
  const at = (i) => vertices.slice(3 * triangles[i], 3 * triangles[i] + 3);
  let sum = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    const [[a, b, c], [d, e, f], [g, h, j]] = [at(i), at(i + 1), at(i + 2)];
    sum += (a * (e * j - f * h) - b * (d * j - f * g) + c * (d * h - e * g)) / 6;
  }
  return sum;
};
const blendsAtBothEnds = (body, handle = flatHandle) => {
  const [sharp, soft] = [undefined, 3].map((blend) => {
    const out = kernel.build(part([body, { ...handle, blend }]));
    clean(out);
    return { ...out, volume: meshVolume(kernel.body()) };
  });
  assert.equal(soft.pieces, 1);
  boxIs(soft, sharp.box);
  const added = soft.volume - sharp.volume; // one end alone adds at most about 110
  assert.ok(added > 140 && added < 210, `the blend added ${added}`);
};

test('a flat curved handle blends at both ends, also where a corner of its end comes out through the wall', () => blendsAtBothEnds(mug));

test.slow('a flat curved handle blends into a hollow and a bent body, and with another section', () => {
  blendsAtBothEnds({ ...mug, hollow: { t: 4, open: '+Z' } });
  blendsAtBothEnds(bentMug);
  blendsAtBothEnds(mug, { ...flatHandle, sections: [{ t: 0, shape: { kind: 'rect', w: 12, h: 9, r: 2 } }] });
});

test.slow('where only some places of a joint can be blended, those are, with one warning', () => {
  // This wall is thinner than the end of the handle, which comes out on the inside too.
  const body = { ...mug, hollow: { t: 3.5, open: '+Z' } };
  const [sharp, soft] = [undefined, 3].map((blend) => kernel.build(part([body, { ...flatHandle, blend }])));
  const own = stepProblems(soft).filter((p) => /blend|sharp|rounded/.test(p[2]));
  assert.equal(own.length, 1);
  assert.match(own[0][2], /^its joint was blended in \d of \d places and left sharp in the rest: /);
  assert.equal(soft.pieces, 1);
  assert.ok(soft.volume > sharp.volume + 60, `${soft.volume} after ${sharp.volume}`);
});

// The path of this handle leaves the flat wall at a slant, so that a part of each end comes out of it.
const slantPath = [[0, 0, 0], [28, 0, 12], [28, 0, 30], [0, 0, 42]];
const squarePath = [[0, 0, 0], [15, 0, 0], [28, 0, 12], [28, 0, 30], [15, 0, 42], [0, 0, 42]];
const roundBar = { kind: 'circle', d: 9 };
const flatBar = { kind: 'rect', w: 8, h: 14, r: 3 };
const thinWalls = { t: 2.5, open: ['+Z'] };
const blendsOnFlatWall = (shape, { path = slantPath, hollow, blend = 3, least, sections = [{ t: 0, shape }] }) => {
  const base = { id: 'base', type: 'extrude', axis: '+Z', depth: 80, shape: { kind: 'rect', w: 70, h: 70 }, hollow };
  const handle = { id: 'handle', type: 'sweep', at: [34, 0, 20], path, sections };
  const [sharp, soft] = [undefined, blend].map((by) => {
    const from = now();
    const out = kernel.build(part([base, { ...handle, blend: by }]));
    const { processor } = minus(now(), from);
    return { ...out, processor, volume: meshVolume(kernel.body()) };
  });
  assert.deepEqual(soft.problems, sharp.problems);
  assert.equal(soft.pieces, 1);
  boxIs(soft, sharp.box);
  const added = soft.volume - sharp.volume;
  assert.ok(added > least && added < least * 1.5, `the blend added ${added}`);
  return soft.processor;
};

test('a handle that meets a flat wall at a slant blends softly into it', (t) => {
  t.diagnostic(`${(blendsOnFlatWall(roundBar, { least: 120 }) / 1000).toFixed(2)} s of processor time`);
});

test.slow('a slanted handle blends into a solid and a hollow body, with every section and radius', (t) => {
  for (const [shape, more] of [
    [roundBar, { hollow: thinWalls, least: 120 }],
    [flatBar, { least: 170 }],
    [flatBar, { hollow: thinWalls, least: 170 }],
    [flatBar, { path: squarePath, least: 150 }],
    [flatBar, { path: squarePath, hollow: thinWalls, least: 150 }],
  ]) {
    t.diagnostic(`${(blendsOnFlatWall(shape, more) / 1000).toFixed(2)} s of processor time`);
  }
  blendsOnFlatWall(flatBar, { blend: 1, least: 20 });
  blendsOnFlatWall(null, { blend: 2, least: 60, sections: [{ t: 0, shape: roundBar }, { t: 1, shape: { kind: 'ellipse', w: 7, h: 12 } }] });
});

const wallPlate = (depth, more = {}) => ({ id: 'plate', type: 'extrude', axis: '+Y', at: [0, 0, 0], depth, shape: { kind: 'rect', w: 30, h: 70, r: 6 }, ...more });
const slanted = (deg, more = {}) => ({ id: 'rod', type: 'cylinder', axis: '-Y', at: [0, 2, 0], d: 10, h: 40, rot: { axis: 'X', deg }, ...more });
// What a blend of 4 mm adds, and the volume and the problems of the part with it.
const blendAdds = (body, f) => {
  const [sharp, soft] = [undefined, 4].map((blend) => {
    const out = kernel.build(part([body, { ...f, blend }]));
    return { ...out, solid: kernel.body(), volume: meshVolume(kernel.body()) };
  });
  assert.equal(soft.pieces, 1);
  boxIs(soft, sharp.box);
  return { soft, sharp, added: soft.volume - sharp.volume };
};

test('a slanted rod blends into a thin plate as it does into a thick one', () => {
  for (const deg of [30, 35, -35]) {
    const [thin, thick] = [5, 15].map((depth) => blendAdds(wallPlate(depth), slanted(deg)));
    clean(thin.soft);
    near(thin.soft.box[1][1], 5);
    near(thin.added, thick.added, 0.01);
  }
  near(blendAdds(wallPlate(5), slanted(0)).added, 2 * PI * 16 * (7 - PI / 4 * (9 - 16 / (3 * PI))), 0.01);
});

test('a bent tube blends into a thin plate as it does into a thick one', () => {
  const tube = { id: 'rod', type: 'tube', smooth: true, d: 10, path: [[0, 2, 10], [0, -20, -5], [0, -40, 0], [0, -45, 20]] };
  const [thin, thick] = [5, 15].map((depth) => blendAdds(wallPlate(depth), tube));
  near(thin.added, thick.added, 0.02);
  assert.doesNotMatch(JSON.stringify(thin.soft.problems), /left sharp/);
});

test('a slanted rod blends into the wall of a hollow body, with nothing new inside', () => {
  const box = { id: 'box', type: 'extrude', axis: '+Z', depth: 60, shape: { kind: 'rect', w: 60, h: 60 }, hollow: { t: 5, open: '+Z' } };
  const { soft, sharp, added } = blendAdds(box, slanted(35, { at: [0, -28, 30] }));
  clean(soft);
  assert.ok(added > 150, `the blend added ${added}`);
  const space = makeBox([-24.9, -24.9, 5.1], [24.9, 24.9, 59]);
  near(measureVolume(soft.solid.intersect(space)), measureVolume(sharp.solid.intersect(space)));
});

test('a slanted rod whose end comes out in a narrow bore is not made longer there', () => {
  const pipe = { id: 'pipe', type: 'cylinder', d: 16, h: 60, hollow: { t: 6, open: ['+Z', '-Z'] } };
  const { soft, sharp, added } = blendAdds(pipe, { id: 'rod', type: 'cylinder', axis: '+X', at: [3, 0, 30], d: 6, h: 40, rot: { axis: 'Y', deg: 40 } });
  assert.ok(added > 20, `the blend added ${added}`);
  const farHalf = makeBox([-1.9, -1, 10], [0, 1, 50]);
  near(measureVolume(soft.solid.intersect(farHalf)), measureVolume(sharp.solid.intersect(farHalf)));
});

const ovalHandle = (at, path, [[w, h], [w2, h2]], more) => ({
  id: 'handle', type: 'sweep', at, path, sections: [{ t: 0, shape: { kind: 'ellipse', w, h } }, { t: 1, shape: { kind: 'ellipse', w: w2, h: h2 } }], ...more,
});
const spoonBowl = { id: 'bowl', type: 'sphere', size: [60, 40, 24], hollow: { t: 2, open: ['+Z'] } };
const spoonHandle = (more) => ovalHandle([28, 0, 0], [[0, 0, -1], [40, 0, 10], [100, 0, 6]], [[12, 4], [20, 5]], { outside: 'bowl', ...more });
const panBowl = { id: 'bowl', type: 'cylinder', d: 80, h: 30, hollow: { t: 2.5, open: ['+Z'] } };
const panHandle = (more) => ovalHandle([39, 0, 28], [[0, 0, 0], [40, 0, 8], [110, 0, 10]], [[16, 6], [22, 8]], { outside: 'bowl', ...more });
// The handle comes over the rim here, so that the joint goes on along the rim. `space` lies inside the bowl.
const blendsBelowRim = (steps, handle, blend, space, least) => {
  const [sharp, soft] = [undefined, blend].map((by) => {
    const from = now();
    const out = kernel.build(part([...steps, handle({ blend: by })]));
    const { processor } = minus(now(), from);
    clean(out);
    return { ...out, processor, solid: kernel.body() };
  });
  assert.equal(soft.pieces, 1);
  boxIs(soft, sharp.box);
  const added = soft.volume - sharp.volume;
  assert.ok(added > least && added < least * 2, `the blend added ${added}`);
  assert.ok(measureVolume(soft.solid.intersect(space)) < 1e-6, 'the inside is not free');
  assert.ok(soft.processor < 5000, `${soft.processor} ms of processor time`);
};

test('a thin handle blends into a hollow bowl at its rim, with the inside left free', () => {
  blendsBelowRim([spoonBowl], spoonHandle, 1, makeBox([-15, -8, -5], [15, 8, 5]), 0.25);
});

test('a handle blends into a pan at its rim, hollowed by itself or by a shell', () => {
  const space = makeBox([-26, -26, 2.6], [26, 26, 40]);
  const { hollow, ...solid } = panBowl;
  blendsBelowRim([panBowl], panHandle, 1, space, 3);
  blendsBelowRim([solid, { id: 'shell', type: 'shell', ...hollow }], (more) => panHandle({ outside: undefined, at: [39.5, 0, 28], ...more }), 1, space, 6);
});

// A pot with a belly, smooth from its foot to its open top.
const bellyPot = { id: 'pot', type: 'loft', ruled: false, sections: [[0, 80], [40, 100], [90, 60]].map(([h, d]) => ({ h, shape: { kind: 'circle', d } })), hollow: { t: 3, open: ['+Z'] } };
const roundSweep = (at, path, [d, d2], more) => ({ id: 'added', type: 'sweep', at, path, sections: [{ t: 0, shape: { kind: 'circle', d } }, { t: 1, shape: { kind: 'circle', d: d2 } }], outside: 'pot', ...more });

// What each blend adds, from `low` to `high` around its joint: the volume of the whole pot is not exact enough for that.
for (const [name, f, blend, used, adds, low, high] of [
  ['a tapered spout', roundSweep([44, 0, 30], [[0, 0, 0], [25, 0, 20], [45, 0, 55]], [22, 12]), 4, 2, 95.4, [35, -22, 15], [80, 22, 75]],
  ['a bent handle', roundSweep([46, 0, 65], [[0, 0, 0], [29, 0, -3], [29, 0, -35], [0, 0, -45]], [12, 9]), 3, 3, 61.6, [38, -12, 8], [70, 12, 80]],
  ['a slanted foot', { id: 'added', type: 'cylinder', axis: '-Z', at: [30, 0, 12], d: 14, d2: 8, h: 30, rot: { axis: 'Y', deg: -20 }, outside: 'pot' }, 2, 2, 19.5, [15, -15, -12], [50, 15, 8]],
]) {
  test(`${name} joins a curved hollow pot softly, without working through the space inside`, (t) => {
    kernel.build(part([bellyPot, f]), { later: true }); // the first time takes longer
    const [sharp, soft] = [0, blend].map((by) => {
      const from = now();
      const out = kernel.build(part([bellyPot, { ...f, blend: by }]), { later: true });
      const { processor } = minus(now(), from);
      const solid = kernel.body();
      return { out, processor, solid, volume: measureVolume(solid.intersect(makeBox(low, high))) };
    });
    assert.deepEqual(stepProblems(soft.out).map((p) => p[2]), used < blend ? [`rounded by ${used} mm, because ${blend} mm does not fit`] : []);
    assert.equal(soft.solid.solids.length, 1);
    const check = new (r.getOC().BRepCheck_Analyzer)(soft.solid.wrapped, true);
    assert.ok(check.IsValid());
    check.delete();
    near(soft.volume - sharp.volume, adds, 0.05);
    near(soft.out.volume, sharp.out.volume, 0.005);
    assert.ok(measureVolume(soft.solid.intersect(makeBox([-18, -18, 3.1], [18, 18, 88]))) < 1e-6, 'the inside is not free');
    t.diagnostic(`${((soft.processor - sharp.processor) / 1000).toFixed(2)} s of processor time for the blend`);
    assert.ok(soft.processor - sharp.processor < 2000, `${soft.processor - sharp.processor} ms of processor time`);
  });
}

// A rib that comes in through the wall of an open box, over its rim: what the blend adds in all and in the box.
const ribAdds = (w, h, y, { t = 2, blend = 1 } = {}) => {
  const box = { id: 'box', type: 'extrude', axis: '+Z', depth: 30, shape: { kind: 'rect', w: 80, h: 50 }, hollow: { t, open: ['+Z'] } };
  const rib = { id: 'rib', type: 'extrude', axis: '+Z', at: [0, y, 1], depth: 35, shape: { kind: 'rect', w, h } };
  const space = makeBox([t - 40, t - 25, t], [40 - t, 25 - t, 60]);
  const [sharp, soft] = [undefined, blend].map((by) => {
    const out = kernel.build(part([box, { ...rib, blend: by }]));
    return { all: out.volume, inside: measureVolume(kernel.body().intersect(space)), said: stepProblems(out).map((p) => p[2]).filter((text) => /blend|sharp|rounded/.test(text)) };
  });
  return { all: soft.all - sharp.all, inside: soft.inside - sharp.inside, said: soft.said };
};

test('a rib over the rim of a box keeps its soft joint inside the box, at a radius that fits', () => {
  for (const [args, all] of [[[3, 40, 20], 9.19], [[3, 60, 0], 18.02], [[4, 40, 20, { t: 3, blend: 2 }], 9.19]]) {
    const added = ribAdds(...args);
    near(added.all, all, 0.01);
    assert.ok(added.inside > all * 0.4, `${added.inside} inside`);
    assert.equal(added.said.length, 1);
    assert.match(added.said[0], /^rounded by 0.5 mm, because \d mm does not fit$/);
  }
});

test('where the inside of a joint over a rim has no room for a blend, that is said', () => {
  const { all, inside, said } = ribAdds(75.9, 40, 20);
  assert.ok(all > 5 && inside < 0.01, `${all} added, ${inside} inside`);
  assert.equal(said.length, 1);
  assert.match(said[0], /^its joint was blended in 1 of 2 places and left sharp in the rest: /);
});

// The end of this handle hangs out below the bowl, and its widest points lie within a hair of the joint.
const thickHandle = (more) => ovalHandle([28, 0, 0], [[0, 0, -1], [40, 0, 10], [100, 0, 6]], [[14, 10], [20, 5]], more);

test('a thick handle whose corners nearly meet the joint blends into a hollow and a solid bowl', () => {
  const space = makeBox([-15, -8, -5], [15, 8, 5]);
  blendsBelowRim([spoonBowl], (more) => thickHandle({ outside: 'bowl', ...more }), 1, space, 5);
  blendsBelowRim([spoonBowl], (more) => thickHandle({ outside: 'bowl', ...more }), 0.5, space, 1.2);
  const [sharp, soft] = [undefined, 1].map((blend) => kernel.build(part([{ ...spoonBowl, hollow: undefined }, thickHandle({ blend })])));
  clean(soft);
  assert.ok(soft.volume > sharp.volume + 5, `${soft.volume} after ${sharp.volume}`);
});

test('a blend that fits nowhere at a rim is given up within two seconds', (t) => {
  for (const handle of [spoonHandle, (more) => thickHandle({ outside: 'bowl', ...more })]) {
    kernel.build(part([spoonBowl, handle()])); // the first time takes longer
    // With a blend of 0 all else is made just the same, so what it takes less is the blend itself.
    const [without, took] = [0, 40].map((blend) => {
      const from = now();
      const out = kernel.build(part([spoonBowl, handle({ blend })]));
      const { processor } = minus(now(), from);
      assert.deepEqual(stepProblems(out), blend ? [['handle', 'warning', 'its joint was left sharp: fillet of 40 mm does not fit on those edges']] : []);
      return processor;
    });
    t.diagnostic(`${((took - without) / 1000).toFixed(2)} s of processor time for the blend`);
    assert.ok(took - without < 2000, `${took - without} ms of processor time`);
  }
});

test('a blend softens only the line where the two meet, at every copy', () => {
  const posts = { id: 'post', type: 'cylinder', at: [[-10, 0, 5], [10, 0, 5]], d: 6, h: 15 };
  const out = kernel.build(part([block(40, 30, 10), { ...posts, blend: 1 }]));
  clean(out);
  // The square of the radius less a quarter disc, turned about the post.
  const ring = 2 * PI * (3.5 - PI / 4 * (4 - 4 / (3 * PI)));
  near(out.volume, 12000 + 2 * (PI * 9 * 10 + ring));
});

test('a blend that does not fit is made smaller, or else left sharp, with one warning', () => {
  const post = { id: 'post', type: 'cylinder', at: [0, 0, 5], d: 6, h: 15 };
  const made = (blend) => kernel.build(part([block(20, 20, 10), { ...post, blend }]));
  const less = made(12);
  assert.deepEqual(stepProblems(less), [['post', 'warning', 'rounded by 6 mm, because 12 mm does not fit']]);
  near(less.volume, made(6).volume);
  for (const blend of [500, -1, 'nope']) {
    const out = made(blend);
    assert.equal(stepProblems(out).length, 1);
    assert.match(stepProblems(out)[0][2], /^its joint was left sharp: /);
    near(out.volume, 4000 + PI * 9 * 10);
  }
  clean(made(0));
});

// A rod or a pipe along X with one that stands on it, or goes right through it.
const rodAcross = (more = {}) => ({ id: 'b', type: 'cylinder', axis: '+X', at: [-50, 0, 0], d: 30, h: 100, ...more });
const rodUp = (more = {}) => ({ id: 'c', type: 'cylinder', at: [0, 0, 0], d: 30, h: 50, ...more });
const pipeWall = (...open) => ({ t: 2, open });
for (const [name, body, f, by] of [
  ['a T of two rods', rodAcross(), rodUp(), 5],
  ['a cross of two rods', rodAcross(), rodUp({ at: [0, 0, -50], h: 100 }), 3],
  ['a T of two pipes', rodAcross({ hollow: pipeWall('+X', '-X') }), rodUp({ hollow: pipeWall('+Z'), outside: 'b' }), 3],
]) {
  test(`${name} that are equally thick gets all of the blend`, (t) => {
    const from = now();
    const out = kernel.build(part([body, { ...f, blend: by }]));
    const { processor } = minus(now(), from);
    t.diagnostic(`${(processor / 1000).toFixed(2)} s of processor time`);
    clean(out);
    assert.equal(out.pieces, 1);
    boxIs(out, [[-50, -15, f.at[2] || -15], [50, 15, 50]]);
    assert.ok(processor < 3000, `${processor} ms`);
    const solid = kernel.body();
    const check = new (r.getOC().BRepCheck_Analyzer)(solid.wrapped, true);
    assert.ok(check.IsValid());
    check.delete();
    const [[x0, y0], [x1, y1]] = solid.intersect(makeBox([-20, -20, 35], [20, 20, 45])).boundingBox.bounds;
    const [[, v0, w0], [, v1, w1]] = solid.intersect(makeBox([35, -20, -20], [45, 20, 20])).boundingBox.bounds;
    for (const wide of [x1 - x0, y1 - y0, v1 - v0, w1 - w0]) assert.ok(Math.abs(wide - 30) < 0.02, `${wide} wide`);
    // The middle of the curve lies this far from the axis of either rod.
    const deep = 15 + by * (1 - Math.SQRT1_2);
    const off = measureDistanceBetween(makeVertex([deep, 0, deep]), solid);
    assert.ok(off < 0.01, `the curve is ${off} mm off`);
  });
}

test('rods that are not equally thick blend as they always did', () => {
  for (const [d, volume] of [[29, 95370.071], [28, 93599.537]]) {
    const out = kernel.build(part([rodAcross(), rodUp({ d, blend: 5 })]));
    clean(out);
    near(out.volume, volume, 1e-6);
  }
});

test('a blend with nothing to blend into, or on a cut, is reported', () => {
  const nothing = /^there was nothing to blend into/;
  for (const [steps, id, text] of [
    [[{ ...plainBall, blend: 1 }], 'ball', nothing],
    [[plainBall, stem({ at: [30, 0, 0], blend: 1 })], 'stem', nothing],
    [[plainBall, stem({ group: 'other', blend: 1 })], 'stem', nothing],
    [[plainBall, stem({ op: 'cut', blend: 1 })], 'stem', /^"blend" was left out/],
  ]) {
    const out = kernel.build(part(steps));
    const own = stepProblems(out).filter((p) => p[0] === id && /blend/.test(p[2]));
    assert.equal(own.length, 1, JSON.stringify(out.problems));
    assert.match(own[0][2], text);
    near(out.volume, kernel.build(part(steps.map(({ blend, ...f }) => f))).volume);
  }
});

test('changing the size a round uses rebuilds the step', () => {
  for (const round of ['soft', { r: 'soft', edges: 'all' }]) {
    const p = part([block(40, 30, 10, { round })], { soft: { value: 1, unit: 'mm' } });
    near(kernel.build(p).volume, softBlock(40, 30, 10, 1));
    p.params.soft.value = 3;
    near(kernel.build(p).volume, softBlock(40, 30, 10, 3));
  }
});

test('shell leaves walls inside the outer size', () => {
  const out = kernel.build(part([block(40, 30, 20), { id: 's', type: 'shell', t: 2, open: ['+Z'] }]));
  clean(out);
  boxIs(out, [[-20, -15, 0], [20, 15, 20]]);
  near(out.volume, 24000 - 36 * 26 * 18);
});

test('shell opens a slanted side, as hollow does', () => {
  const f = { id: 'base', type: 'extrude', axis: '+Y', depth: 30, shape: { kind: 'path', start: [0, 0], to: [[60, 10], [60, 40], [0, 40]] } };
  const wall = { t: 2, open: ['-Z'] };
  const out = kernel.build(part([f, { id: 's', type: 'shell', ...wall }]));
  clean(out);
  near(out.volume, 14952, 1e-3);
  near(out.volume, kernel.build(part([{ ...f, hollow: wall }])).volume);
});

// A cover whose underside is flat and then slopes, 36 mm deep and open below.
const slopedCover = (start, to, more) => ({ id: 'cover', type: 'extrude', axis: '+Y', depth: 36, shape: { kind: 'path', start, to }, hollow: { t: 2, open: ['-Z'] }, ...more });
const slopeOn = [[20, 0], [80, 14], [80, 34], [-80, 34]];
// How much of the part a thin rod straight up through it meets at each of these places.
const metAt = (features, places) => places.map((x) => (
  kernel.build(part([...features, { id: 'rod', type: 'cylinder', op: 'intersect', axis: '+Z', at: [x, 18, -50], d: 0.02, h: 200 }])).volume / (PI * 1e-4)));

test('a slope that goes on from the open side of a hollow body is open too', () => {
  // The outline less the space inside, which is 2 mm smaller all round but runs out below.
  const one = 5020 * 36 - (156 * 32 - (58 ** 2 * 14) / 60 / 2) * 32;
  const both = [[40, 0], [80, 14], [80, 34], [-80, 34], [-80, 14]];
  for (const [name, start, to, volume] of [
    ['one end', [-80, 0], slopeOn, one],
    ['both ends', [-40, 0], both, 4880 * 36 - (156 * 32 - (38 ** 2 * 14) / 40) * 32],
    ['over a bend', [-80, 0], [[20, 0, 8], ...slopeOn.slice(1)], one],
    ['down over a bend', [-80, 10], [[20, 10, 8], [80, 0], [80, 34], [-80, 34]], 4140 * 36 - (156 * 22 + (58 ** 2 * 10) / 60 / 2) * 32],
    ['and on to a flat part', [-80, 0], [[-20, 0], [30, 14], ...slopeOn.slice(1)], 4390 * 36 - (156 * 32 - 14 * 25 - 14 * 48) * 32],
  ]) {
    const cover = slopedCover(start, to);
    const out = kernel.build(part([cover]));
    assert.deepEqual(out.problems, [], name);
    near(out.volume, volume, 1e-3);
    for (const met of metAt([cover], [-60, 0, 50, 70])) near(met, 2, 0.02);
  }
});

test('every way of hollowing opens the slope of an open side', () => {
  const sharp = kernel.build(part([slopedCover([-80, 0], slopeOn)])).volume;
  const { shape, hollow } = slopedCover([-80, 0], slopeOn);
  const plain = slopedCover([-80, 0], slopeOn, { hollow: undefined });
  for (const [name, features] of Object.entries({
    shell: [plain, { id: 's', type: 'shell', ...hollow }],
    loft: [{ id: 'cover', type: 'loft', axis: '+Y', sections: [{ h: 0, shape }, { h: 36, shape }], hollow }],
    turned: [slopedCover([-80, 0], slopeOn, { rot: { axis: 'Z', deg: 180 } })],
  })) {
    const out = kernel.build(part(features));
    assert.deepEqual(out.problems, [], name);
    near(out.volume, sharp);
  }
  // Rounded by less and by more than the wall, also where rounded corners run into the open side.
  const soft = [[20, 0, 10], [80, 14, 4], [80, 34, 4], [-80, 34, 4]];
  for (const cover of [slopedCover([-80, 0], slopeOn, { round: 1 }), slopedCover([-80, 0], slopeOn, { round: 3 }), slopedCover([-80, 0, 4], soft, { round: 3 })]) {
    const out = kernel.build(part([cover]));
    clean(out);
    assert.ok(out.volume < sharp && out.volume > sharp * 0.95, `${out.volume} of ${sharp}`);
    for (const met of metAt([cover], [0, 50])) near(met, 2, 0.02);
  }
});

// A slope counts when it runs across more than 15 % of the body, measured the way it leans. A chamfer
// takes a few percent, and seldom a tenth. Several short stretches in a row, as an arc is often drawn, count as one.
test('a chamfer or a rounding along the rim of the open side stays closed', () => {
  const chamfered = kernel.build(part([block(60, 40, 20), { id: 'ch', type: 'chamfer', d: 3, edges: { face: '+Z' } }, { id: 's', type: 'shell', t: 2, open: ['+Z'] }]));
  clean(chamfered);
  near(chamfered.volume, 12121.6137, 1e-6); // as it was before slopes were opened
  const lowest = (cut) => metAt([slopedCover([-80, 0], [[80 - cut, 0], [80, cut / 2], [80, 34], [-80, 34]])], [78.5 - cut / 2])[0];
  assert.ok(lowest(23) > 4, 'a chamfer of 14 %');
  near(lowest(26), 2, 0.02);
  const arc = (rad) => [0, 30, 60, 90].map((deg) => [80 - rad + rad * Math.sin((deg * PI) / 180), rad - rad * Math.cos((deg * PI) / 180)]);
  assert.ok(metAt([slopedCover([-80, 0], [...arc(10), [80, 34], [-80, 34]])], [73])[0] > 4, 'a rounding in short stretches');
});

test('the slanted walls of a loft that is open at its ends stay', () => {
  const rect = (w, h, c) => ({ kind: 'rect', w, h, c });
  const hopper = { id: 'hopper', type: 'loft', sections: [{ h: 0, shape: rect(20, 20, [0, 0]) }, { h: 20, shape: rect(60, 20, [20, 0]) }] };
  const hollow = { t: 2, open: ['+Z', '-Z'] };
  for (const features of [[{ ...hopper, hollow }], [hopper, { id: 's', type: 'shell', ...hollow }]]) {
    const out = kernel.build(part(features));
    clean(out);
    near(out.volume, 5271.0835, 1e-4);
  }
});

test('a slope that cannot be opened stays closed, with a warning', () => {
  const plain = slopedCover([-80, 0], slopeOn, { hollow: undefined });
  const out = kernel.build(part([plain, { id: 'bore', type: 'hole', axis: '+Z', at: [50, 18, 0], d: 8, depth: 20 }, { id: 'thin', type: 'shell', t: 2, open: ['-Z'] }]));
  assert.deepEqual(out.problems.map(({ id, level }) => [id, level]), [['thin', 'warning']]);
  assert.match(out.problems[0].text, /^the slanted part of its open side stayed closed: /);
  near(out.volume, 38416.6, 1e-3);
});

test('a shell whose wall does not fit is reported and leaves the body as it was', () => {
  const shell = (t, more) => kernel.build(part([block(60, 40, 20, more), { id: 's', type: 'shell', t, open: ['+Z'] }]));
  // 15 mm still fits: it leaves a space of 30 x 10 x 5 mm.
  const thick = shell(15);
  clean(thick);
  near(thick.volume, 48000 - 30 * 10 * 5);
  // The kernel gives back a solid without complaining.
  for (const [t, more] of [[21, {}], [21, { round: 1 }]]) {
    const out = shell(t, more);
    assert.deepEqual(out.problems, [{ id: 's', level: 'error', text: `a wall of ${t} mm does not fit` }]);
    near(out.volume, kernel.build(part([block(60, 40, 20, more)])).volume);
  }
});

const softBox = (more) => block(80, 50, 30, { shape: { kind: 'rect', w: 80, h: 50, r: 10 }, ...more });
const lid = { id: 's', type: 'shell', t: 2, open: ['+Z'] };

test('a shell after one rounded step makes it hollow and spares the rim', () => {
  for (const round of [1, 2, 6]) {
    const out = kernel.build(part([softBox({ round }), lid]));
    clean(out);
    boxIs(out, [[-40, -25, 0], [40, 25, 30]]);
    assert.ok(out.volume > 15000 && out.volume < 25000, `round ${round}: ${out.volume}`);
    near(out.volume, kernel.build(part([softBox({ round, hollow: { t: 2, open: ['+Z'] } })])).volume);
  }
});

// A shell on a rounded body with something joined to it: one hollow solid as large as before, soon enough.
const hollowsJoined = (features, wall, volume, box) => {
  kernel.build(part(features));
  const from = now();
  const out = kernel.build(part([...features, { id: 's', type: 'shell', t: 2, ...wall }]));
  const took = minus(now(), from).processor / 1000;
  clean(out);
  boxIs(out, box);
  near(out.volume, volume, 0.01);
  const { solids } = kernel.body();
  assert.equal(solids.length, 1);
  assert.ok(took < 3, `it took ${took} s`);
  return (at) => measureDistanceBetween(makeVertex(at), solids[0]) < 1e-6; // to a compound, a point enclosed in it seems to be away
};

test.slow('a rounded box with a boss on it is hollowed by a shell, boss and all', () => {
  const box = block(80, 50, 30, { shape: { kind: 'rect', w: 80, h: 50, r: 6 }, round: 5 });
  const boss = (more) => ({ id: 'boss', type: 'cylinder', d: 20, h: 20, at: [0, 0, 28], ...more });
  const size = [[-40, -25, 0], [40, 25, 48]];
  for (const [more, volume] of [[{}, 22753], [{ blend: 4 }, 22988]]) {
    const isSolid = hollowsJoined([box, boss(more)], { open: ['-Z'] }, volume, size);
    for (const at of [[0, 0, 1], [0, 0, 29], [0, 0, 45.9], [7.9, 0, 40], [37.9, 0, 15]]) assert.ok(!isSolid(at), `${at} is in the space`);
    for (const at of [[0, 0, 46.1], [8.1, 0, 40], [38.1, 0, 15], [25, 0, 28.1]]) assert.ok(isSolid(at), `${at} is in the wall`);
  }
  hollowsJoined([box, boss({ at: [[-20, 0, 30], [20, 0, 30]] })], { open: ['-Z'] }, 25241, [[-40, -25, 0], [40, 25, 50]]);
  const hole = { id: 'h', type: 'hole', axis: '-Z', at: [25, 0, 30], d: 6, depth: 'through' };
  const isSolid = hollowsJoined([box, boss(), hole], { open: ['-Z'] }, 24104, size);
  assert.ok(isSolid([29, 0, 15]) && !isSolid([31, 0, 15]), 'a wall around the hole');
});

test.slow('a rounded round body with a block on it or at its side is hollowed by a shell', () => {
  const round = { id: 'base', type: 'cylinder', d: 70, h: 30, round: 4 };
  const lump = (w, d, h, at) => block(w, d, h, { id: 'lump', at });
  const isSolid = hollowsJoined([round, lump(24, 16, 20, [0, 0, 28])], { open: ['-Z'] }, 21692, [[-35, -35, 0], [35, 35, 48]]);
  assert.ok(!isSolid([9.9, 0, 40]) && isSolid([10.1, 0, 40]) && !isSolid([0, 0, 29]));
  hollowsJoined([round, lump(30, 20, 15, [35, 0, 8])], { open: ['-Z'] }, 21047, [[-35, -35, 0], [50, 35, 30]]);
});

test.slow('a joined rounded body that no even wall fits in stays as it was, and that is reported', () => {
  const box = block(80, 50, 30, { shape: { kind: 'rect', w: 80, h: 50, r: 6 }, round: 5 });
  const features = [box, { id: 'boss', type: 'cylinder', d: 20, h: 20, at: [0, 0, 28] }];
  const { volume } = kernel.build(part(features));
  const out = kernel.build(part([...features, { id: 's', type: 'shell', t: 26, open: ['-Z'] }]));
  assert.deepEqual(out.problems.map(({ id, level }) => [id, level]), [['s', 'error']]);
  assert.match(out.problems[0].text, /^a shell does not work on this body with its rounded edges/);
  near(out.volume, volume);
});

const can = (more) => ({ id: 'base', type: 'cylinder', d: 50, h: 40, ...more });
const allSoft = (type, r, edges = 'all') => ({ id: 'soft', type, r, edges });

for (const [name, body, size] of [
  ['a box', (more) => block(80, 60, 30, more), [[-40, -30, 0], [40, 30, 30]]],
  ['a box with rounded corners', softBox, [[-40, -25, 0], [40, 25, 30]]],
  ['a cylinder', can, [[-25, -25, 0], [25, 25, 40]]],
]) {
  test(`a shell after a fillet on all edges makes ${name} hollow and rounds its rim`, () => {
    for (const r of [1, 2, 3]) {
      const out = kernel.build(part([body(), allSoft('fillet', r), lid]));
      const want = r < 2 ? [] : [{ id: 's', level: 'warning', text: `the rim of the open side was rounded by 1.8 mm, because ${r} mm does not fit with a wall of 2 mm` }];
      assert.deepEqual(out.problems, want);
      boxIs(out, size);
      // In one step the rim stays sharp.
      const sharp = kernel.build(part([body({ round: r, hollow: { t: 2, open: ['+Z'] } })])).volume;
      near(out.volume, sharp, 0.01);
      assert.ok(out.volume < sharp - 1, `radius ${r}: the rim is rounded`);
    }
  });
}

test('a shell after a chamfer on all edges makes a box hollow and keeps its wall', () => {
  for (const [r, used] of [[1, 1], [3, 1.8]]) {
    const out = kernel.build(part([block(80, 60, 30), allSoft('chamfer', r), lid]));
    assert.deepEqual(out.problems.map((p) => p.level), used < r ? ['warning'] : []);
    boxIs(out, [[-40, -30, 0], [40, 30, 30]]);
    near(out.volume, 80 * 60 * 30 - 76 * 56 * 28, 0.07);
  }
});

test('a shell opens a softened side of any body, also with more steps', () => {
  const hexagon = { id: 'base', type: 'extrude', depth: 30, shape: { kind: 'path', start: [30, 0], to: [[15, 26], [-15, 26], [-30, 0], [-15, -26], [15, -26]] } };
  const drill = { id: 'drill', type: 'hole', at: [20, 0, 30], d: 6 };
  const boss = { id: 'boss', type: 'cylinder', at: [0, 0, 30], d: 20, h: 10 };
  const box = block(80, 60, 30);
  for (const [name, before, soft, after = []] of [
    ['six sides', [hexagon], allSoft('chamfer', 1)],
    ['only the rim', [box], allSoft('fillet', 1, { face: '+Z' })],
    ['a hole', [box], allSoft('fillet', 1), [drill]],
    ['a boss on top', [box], allSoft('fillet', 1), [boss]],
  ]) {
    const out = kernel.build(part([...before, soft, ...after, lid]));
    assert.deepEqual(out.problems, [], name);
    near(out.volume, kernel.build(part([...before, ...after, lid])).volume, 0.02);
  }
});

test('a shell with a wall that fits nowhere leaves a rounded body solid', () => {
  const steps = [block(80, 60, 30), allSoft('fillet', 1)];
  const out = kernel.build(part([...steps, { ...lid, t: 31 }]));
  assert.deepEqual(out.problems, [{ id: 's', level: 'error', text: 'a wall of 31 mm does not fit' }]);
  near(out.volume, kernel.build(part(steps)).volume);
});

test('a shell opens the side it names on a rounded step that is turned', () => {
  const f = block(40, 30, 20, { round: 1 });
  const want = kernel.build(part([{ ...f, hollow: { t: 2, open: ['-X'] } }])).volume;
  const out = kernel.build(part([{ ...f, at: [5, 0, 0], rot: { axis: 'Y', deg: 90 } }, lid]));
  clean(out);
  near(out.volume, want);
  const rod = { id: 'rod', type: 'cylinder', op: 'intersect', at: [15, 0, -50], d: 1, h: 100 };
  const met = kernel.build(part([{ ...f, at: [5, 0, 0], rot: { axis: 'Y', deg: 90 } }, lid, rod]));
  near(met.volume, PI * 0.25 * 2, 1e-3); // only the floor is left on the way
  near(met.box[0][2], out.box[0][2], 1e-3);
});

test('a shell on a rounded body with more steps says to use "hollow"', () => {
  const boss = { id: 'boss', type: 'cylinder', at: [0, 0, 30], d: 10, h: 5 };
  const steps = [softBox({ round: 2 }), boss];
  const out = kernel.build(part([...steps, lid]));
  assert.deepEqual(out.problems.map((p) => [p.id, p.level]), [['s', 'error']]);
  assert.match(out.problems[0].text, /"hollow"/);
  assert.doesNotMatch(out.problems[0].text, /does not fit/);
  near(out.volume, kernel.build(part(steps)).volume);
});

test('a shell on a rounded step is made again when that step or a size changes', () => {
  const p = part([softBox({ round: 'soft' }), { ...lid, t: 'wall' }], { soft: { value: 1, unit: 'mm' }, wall: { value: 2, unit: 'mm' } });
  const volume = () => {
    const out = kernel.build(p);
    clean(out);
    return out.volume;
  };
  const seen = [volume()];
  p.params.soft.value = 6;
  seen.push(volume());
  p.params.wall.value = 3;
  seen.push(volume());
  p.features[0].depth = 40;
  seen.push(volume());
  assert.equal(new Set(seen.map((v) => v.toFixed(1))).size, 4, seen.join(', '));
  const fresh = part([softBox({ round: 6, depth: 40, hollow: { t: 3, open: ['+Z'] } })]);
  near(seen.at(-1), kernel.build(fresh).volume);
});

// A plate with a 20 x 20 x 15 cover standing on it.
const plate = block(40, 30, 5);
const cover = (more) => ({ id: 'cover', type: 'extrude', at: [0, 0, 5], depth: 15, shape: { kind: 'rect', w: 20, h: 20 }, ...more });
const walls = (t) => 20 * 20 * 15 - (20 - 2 * t) ** 2 * (15 - t);

test('a step can be hollow on its own, and joining does not fill it', () => {
  const hollow = { t: 2, open: ['-Z'] };
  for (const steps of [[plate, cover({ hollow })], [cover({ hollow }), plate]]) {
    const out = kernel.build(part(steps));
    clean(out);
    assert.equal(out.pieces, 1);
    boxIs(out, [[-20, -15, 0], [20, 15, 20]]);
    near(out.volume, 6000 + walls(2));
  }
  const out = kernel.build(part([block(200, 30, 5), cover({ hollow, repeat: { linear: { count: 3, step: [50, 0, 0], centered: true } } })]));
  clean(out);
  near(out.volume, 30000 + 3 * walls(2));
});

// The volume of an extruded polygon with every corner rounded by `rad`, hollow with a wall of `t` that is
// no less than `rad` and open at one end. The space has sharp corners, but rounded ones where the outline turns back.
const walled = (pts, rad, t, depth) => {
  const area = (by, atTurn, atNotch) => pts.reduce((sum, p, i) => {
    const [a, b] = [pts.at(i - 1), pts[(i + 1) % pts.length]];
    const [x, y, x2, y2] = [p[0] - a[0], p[1] - a[1], b[0] - p[0], b[1] - p[1]];
    const turn = Math.atan2(x * y2 - y * x2, x * x2 + y * y2);
    const cut = 2 * (Math.tan(turn / 2) - turn / 2);
    return sum + (p[0] * b[1] - b[0] * p[1]) / 2 - by * Math.hypot(x2, y2) + by * by * Math.tan(turn / 2) - (cut * (turn > 0 ? atTurn : atNotch) ** 2) / 2;
  }, 0);
  return area(0, rad, rad) * depth - area(t, 0, rad + t) * (depth - t);
};
const corners = (n, ...radii) => Array.from({ length: n }, (_, i) => [Math.cos, Math.sin].map((f) => radii[i % radii.length] * f((2 * PI * i) / n)));
const outlines = {
  box: [[-30, -20], [30, -20], [30, 20], [-30, 20]],
  L: [[0, 0], [60, 0], [60, 20], [20, 20], [20, 50], [0, 50]],
  hexagon: corners(6, 30),
  star: corners(10, 40, 20),
};
const roundCornered = (pts, rad, more) => ({ id: 'b', type: 'extrude', depth: 30, shape: { kind: 'path', start: [...pts[0], rad], to: pts.slice(1).map((p) => [...p, rad]) }, ...more });

test('a body whose corner radius is no larger than its wall is hollow, with sharp corners inside', () => {
  const tray = (rad, t, open) => kernel.build(part([block(60, 40, 30, { shape: { kind: 'rect', w: 60, h: 40, r: rad }, hollow: { t, open: [open] } })]));
  for (const [rad, t, open] of [[2, 2, '+Z'], [1, 2, '+Z'], [3, 3, '+Z'], [5, 5, '+Z'], [2, 2, '-Z'], [2, 19, '+Z']]) {
    const out = tray(rad, t, open);
    clean(out);
    near(out.volume, walled(outlines.box, rad, t, 30));
  }
  for (const [name, pts] of Object.entries(outlines)) {
    const out = kernel.build(part([roundCornered(pts, 2, { hollow: { t: 2, open: ['+Z'] } })]));
    assert.deepEqual(out.problems, [], name);
    near(out.volume, walled(pts, 2, 2, 30));
  }
  const thick = tray(2, 25, '+Z');
  assert.deepEqual(thick.problems.map((p) => p.text), ['it was left solid: the shape is not possible with these sizes']);
  near(thick.volume, (2400 - (4 - PI) * 4) * 30);
});

test('a body whose corner radius is no larger than its wall can have rounded edges too, or a shell', () => {
  const wall = { t: 2, open: ['+Z'] };
  const { box, star } = outlines;
  for (const pts of [box, star]) {
    const out = kernel.build(part([roundCornered(pts, 2), { id: 's', type: 'shell', ...wall }]));
    clean(out);
    near(out.volume, walled(pts, 2, 2, 30));
  }
  const make = (more) => {
    const out = kernel.build(part([roundCornered(box, 2, more)]));
    clean(out);
    return out.volume;
  };
  const soft = make({ round: 1, hollow: wall });
  near(soft, make({ round: { r: 1, edges: { z: 0 } } }) - 56 * 36 * 28); // the open rim stays sharp
  const solid = roundCornered(box, 2);
  const thick = kernel.build(part([solid, { id: 's', type: 'shell', t: 25, open: ['+Z'] }]));
  assert.deepEqual(thick.problems.map((p) => [p.level, p.text]), [['error', 'the shape is not possible with these sizes']]);
  near(thick.volume, kernel.build(part([solid])).volume);
});

// Outlines with curves whose sharp corners are rounded by `rad`.
const tipped = {
  heart: (rad) => ({ kind: 'path', start: [0, -35, rad], to: [{ curve: [[35, 0], [34, 22], [18, 30], [0, 18]] }, { curve: [[-18, 30], [-34, 22], [-35, 0], [0, -35]] }] }),
  'heart drawn clockwise': (rad) => ({ kind: 'path', start: [0, -35, rad], to: [{ curve: [[-35, 0], [-34, 22], [-18, 30], [0, 18]] }, { curve: [[18, 30], [34, 22], [35, 0], [0, -35]] }] }),
  leaf: (rad) => ({ kind: 'path', start: [-30, 0, rad], to: [{ curve: [[0, 14], [30, 0, rad]] }, { curve: [[0, -14], [-30, 0]] }] }),
  'half round': (rad) => ({ kind: 'path', start: [0, -20, rad], to: [{ curve: [[25, -12], [30, 5], [0, 20, rad]] }] }),
};
const curved = (shape, more) => kernel.build(part([{ id: 'b', type: 'extrude', depth: 25, shape, ...more }]));

test('a curved outline whose corner radius is no larger than its wall is hollow, with sharp corners inside', () => {
  const hollow = { t: 2, open: ['+Z'] };
  for (const [name, shape] of Object.entries(tipped)) {
    const spaces = [0, 1, 2].map((rad) => {
      const [solid, out] = [curved(shape(rad)), curved(shape(rad), { hollow })];
      assert.deepEqual(out.problems, [], `${name}, radius ${rad}`);
      return solid.volume - out.volume;
    });
    for (const space of spaces.slice(1)) near(space, spaces[0], 2e-4); // the space inside does not depend on the radius
  }
  for (const rad of [1, 2, 5]) near(curved(tipped.heart(rad), { hollow }).volume, 16750, 3e-3);
  const thick = curved(tipped.leaf(2), { hollow: { t: 15, open: ['+Z'] } });
  assert.deepEqual(thick.problems.map((p) => p.text), ['it was left solid: the shape is not possible with these sizes']);
});

test('a heart with a small tip is hollow with a rounded bottom too, without trying the same rounding over and over', (t) => {
  const { mock } = t.mock.method(_3DShape.prototype, 'fillet');
  const out = curved(tipped.heart(2), { hollow: { t: 2, open: ['+Z'] }, round: { r: 3, edges: { face: '-Z' } } });
  assert.ok(out.volume > 16200 && out.volume < 16800, `got ${out.volume}`);
  assert.ok(!out.problems.some((p) => p.text.includes('left solid')));
  assert.ok(mock.callCount() <= 6, `${mock.callCount()} tries`);
});

test('a rounding that takes a piece off the body is not used', () => {
  const [sharp, soft] = [undefined, { r: 2, edges: { face: '-Z' } }].map((round) => curved(tipped.heart(1), { round }).volume);
  assert.ok(sharp - soft > 0 && sharp - soft < 400, `${sharp - soft} mm3 went`); // OpenCascade takes off 2800
  const out = curved(tipped.heart(1), { hollow: { t: 2, open: ['+Z'] }, round: { r: 3, edges: { face: '-Z' } } });
  assert.ok(out.volume > 16200 && out.volume < 16800, `got ${out.volume}`);
});

test('hollow goes before rot', () => {
  const out = kernel.build(part([block(40, 30, 20, { hollow: { t: 2, open: ['+Z'] }, rot: { axis: 'X', deg: 180 } }), { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 0], d: 6 }]));
  clean(out);
  near(out.volume, 24000 - 36 * 26 * 18 - PI * 9 * 2);
});

test('a wall that does not fit leaves the solid whole, with one warning', () => {
  for (const t of [10, 12, 15, 40, 0, -1, 'nope']) {
    const out = kernel.build(part([plate, cover({ hollow: { t, open: ['-Z'] } })]));
    assert.deepEqual(out.problems.map((p) => [p.id, p.level]), [['cover', 'warning']], `wall ${t}`);
    near(out.volume, 12000);
  }
  // The kernel turns these inside out without complaining.
  for (const t of [15, 16, 19, 30]) {
    const out = kernel.build(part([{ id: 'c', type: 'cylinder', d: 30, h: 30, hollow: { t, open: ['-Z'] } }]));
    assert.match(out.problems[0]?.text ?? '', /left solid/, `wall ${t}`);
    near(out.volume, PI * 225 * 30);
  }
});

test('cylinder, revolve and loft can be hollow too', () => {
  const rect = (w, h) => ({ kind: 'rect', w, h });
  const make = (f) => kernel.build(part([{ id: 'a', hollow: { t: 1, open: ['-Z'] }, ...f }]));
  let out = make({ type: 'cylinder', d: 20, h: 10 });
  clean(out);
  near(out.volume, PI * (1000 - 81 * 9));
  out = make({ type: 'revolve', profile: [[5, 0], [10, 0], [10, 10], [5, 10]] });
  clean(out);
  near(out.volume, PI * (750 - (81 - 36) * 9));
  out = make({ type: 'loft', sections: [{ h: 0, shape: rect(20, 20) }, { h: 10, shape: rect(14, 14) }] });
  clean(out);
  assert.ok(out.volume > 500 && out.volume < 1000, `loft: ${out.volume}`);
});

// A trough along X whose walls take up `want`: open on top, with the two ends closed unless named.
const troughs = {
  cylinder: [{ type: 'cylinder', d: 30, h: 60 }, PI * (15 ** 2 * 60 - 13 ** 2 * 56), PI * 13 ** 2 * 2],
  cone: [{ type: 'cylinder', d: 30, d2: 20, h: 60 }],
  'curved revolve': [{ type: 'revolve', profile: [[0, 0], [12, 0], { curve: [[16, 20], [15, 45], [10, 60]] }, [0, 60]] }],
};
for (const [name, [f, walls, lid]] of Object.entries(troughs)) {
  const run = f.type === 'revolve' ? test.slow : test;
  run(`a lying body that is hollow and open on top is a trough: ${name}`, () => {
    const make = (open, more = {}, ...rest) => kernel.build(part([{ id: 'a', axis: '+X', ...f, ...more, ...(open && { hollow: { t: 2, open } }) }, ...rest]));
    const solid = make(null);
    const out = make(['+Z']);
    clean(out);
    assert.equal(out.pieces, 1);
    boxIs(out, [solid.box[0], [60, solid.box[1][1], 0]]);
    if (walls) near(out.volume, walls / 2);
    assert.ok(out.volume > solid.volume * 0.1 && out.volume < solid.volume * 0.2, `${out.volume} of ${solid.volume}`);
    // Thin rods find 2 mm of floor in the middle, and 2 mm of wall at each end.
    const met = (open, axis, at) => make(open, {}, { id: 'rod', type: 'cylinder', op: 'intersect', axis, at, d: 0.02, h: 200 }).volume / (PI * 1e-4);
    near(met(['+Z'], '+Z', [30, 0, -100]), 2, 0.02);
    near(met(['+Z'], '+X', [-100, 0, -4]), 4, 0.01);
    near(met(['+Z', '+X'], '+X', [-100, 0, -4]), 2, 0.01);
    const end = make(['+Z', '+X']);
    clean(end);
    if (lid) near(out.volume - end.volume, lid / 2);

    // On another axis, away from the origin, and rounded by less and by more than its wall.
    const moved = make(['-X'], { axis: '-Y', at: [5, 6, 7] });
    clean(moved);
    near(moved.volume, out.volume, 1e-3);
    near(moved.box[0][0], 5, 1e-3);
    near(make(['+Z', '-Y']).volume, out.volume / 2, 1e-3);
    for (const round of [1, 3]) {
      const soft = make(['+Z'], { round });
      clean(soft);
      assert.ok(soft.volume < out.volume && soft.volume > out.volume * 0.85, `round ${round}: ${soft.volume} of ${out.volume}`);
    }
  });
}

test('a trough that cannot be made stays solid, with one warning', () => {
  for (const [t, open, text] of [
    [15, ['+Z'], 'it was left solid: a wall of 15 mm does not fit'],
    [2, ['+Z', '-Z'], 'it was left solid: a turned body cannot be open on two opposite sides of its axis'],
  ]) {
    const out = kernel.build(part([{ id: 'c', type: 'cylinder', axis: '+X', d: 30, h: 60, hollow: { t, open } }]));
    assert.deepEqual(out.problems, [{ id: 'c', level: 'warning', text }]);
    near(out.volume, PI * 15 ** 2 * 60);
  }
});

const eggVolume = (...widths) => (PI / 6) * widths.reduce((a, b) => a * b);
const eggWalls = (widths, t) => eggVolume(...widths) - eggVolume(...widths.map((v) => v - 2 * t));
const eggOf = (size, t, open, more = {}) => ({ id: 'egg', type: 'sphere', size, hollow: { t, open }, ...more });

// The flat faces of the egg around the origin that was built last, and how far its inside stays from its outside.
async function eggFaces(widths) {
  const { faces } = await importSTEP(kernel.step('Egg'));
  const flat = faces.filter((face) => face.geomType === 'PLANE');
  // A STEP file splits a round surface into several faces.
  const { true: outside, false: inside } = Object.groupBy(faces.filter((face) => !flat.includes(face)), (face) => {
    const p = face.pointOnSurface(0.5, 0.5).toTuple();
    return Math.abs(p.reduce((sum, v, k) => sum + (2 * v / widths[k]) ** 2, 0) - 1) < 1e-3;
  });
  return { flat: flat.length, level: flat[0]?.center.z, wall: measureDistanceBetween(r.makeCompound(outside), r.makeCompound(inside)) };
}

test('a ball can be hollow, closed all round or open on a side', async () => {
  const ball = (open, more = {}) => kernel.build(part([{ id: 'b', type: 'sphere', d: 30, hollow: { t: 2, open }, ...more }]));
  const want = eggWalls([30, 30, 30], 2);
  const whole = ball([]);
  clean(whole);
  near(whole.volume, want);
  near((await eggFaces([30, 30, 30])).wall, 2, 1e-3);
  const boxes = {
    '+X': [[-15, -15, -15], [0, 15, 15]], '-X': [[0, -15, -15], [15, 15, 15]],
    '+Y': [[-15, -15, -15], [15, 0, 15]], '-Y': [[-15, 0, -15], [15, 15, 15]],
    '+Z': [[-15, -15, -15], [15, 15, 0]], '-Z': [[-15, -15, 0], [15, 15, 15]],
  };
  for (const [side, box] of Object.entries(boxes)) {
    const out = ball([side], { at: [0, 0, 0] });
    clean(out);
    near(out.volume, want / 2);
    boxIs(out, box);
  }
  near(ball(undefined).volume, want / 2);
  near(ball(['+Z', '-X']).volume, want / 4);
});

test('an egg can be hollow and closed all round, and a later cut opens it', async () => {
  const egg = eggOf([60, 45, 30], 2, []);
  const out = kernel.build(part([egg]));
  clean(out);
  boxIs(out, [[-30, -22.5, -15], [30, 22.5, 15]]);
  near(out.volume, eggWalls([60, 45, 30], 2), 0.02);
  const { flat, wall } = await eggFaces([60, 45, 30]);
  assert.equal(flat, 0);
  assert.ok(wall >= 0.85 * 2, `wall ${wall}`);
  const cut = kernel.build(part([egg, { ...block(80, 80, 40), id: 'cut', op: 'cut' }]));
  clean(cut);
  near(cut.volume, out.volume / 2, 1e-3);
});

test('an egg that is open on one side has a flat rim', async () => {
  const want = eggWalls([60, 45, 30], 2) / 2;
  const out = kernel.build(part([eggOf([60, 45, 30], 2, ['+Z'])]));
  clean(out);
  boxIs(out, [[-30, -22.5, -15], [30, 22.5, 0]]);
  near(out.volume, want, 0.02);
  const { flat, level, wall } = await eggFaces([60, 45, 30]);
  assert.equal(flat, 1);
  near(level, 0);
  assert.ok(wall >= 0.85 * 2, `wall ${wall}`);

  const two = kernel.build(part([eggOf([60, 45, 30], 2, ['+Z'], { at: [[0, 0, 10], [100, 0, 10]], rot: { axis: 'X', deg: 180 }, repeat: { linear: { count: 2, step: [0, 60, 0] } } })]));
  assert.deepEqual(two.problems.map((p) => p.text), ['the part is in 4 separate pieces that do not touch']);
  boxIs(two, [[-30, -22.5, 10], [130, 82.5, 25]]);
  near(two.volume, want * 4, 0.02);
});

test('the wall of a flat egg does not get thin on its slopes', async () => {
  for (const open of [[], ['-Z']]) {
    const out = kernel.build(part([eggOf([100, 60, 10], 2, open)]));
    clean(out);
    const { wall } = await eggFaces([100, 60, 10]);
    assert.ok(wall >= 0.85 * 2 - 1e-3 && wall < 2, `wall ${wall}`);
  }
});

test('a ball or egg that cannot be hollow stays solid, with one warning', () => {
  for (const [t, open, text] of [
    [15, [], 'it was left solid: a wall of 15 mm does not fit'],
    [20, ['+Z'], 'it was left solid: a wall of 20 mm does not fit'],
    [0, [], 'it was left solid: wall must be more than 0'],
    [2, ['+Z', '-Z'], 'it was left solid: a ball or egg cannot be open on two opposite sides'],
  ]) {
    const out = kernel.build(part([eggOf([60, 45, 30], t, open)]));
    assert.deepEqual(out.problems, [{ id: 'egg', level: 'warning', text }]);
    near(out.volume, eggVolume(60, 45, 30), 1e-3);
  }
  const round = kernel.build(part([eggOf([60, 45, 30], 2, [], { round: 1 })]));
  assert.deepEqual(round.problems.map((p) => p.text), ['"round" was left out: it only works when adding or cutting extrude, cylinder, revolve, loft, sweep']);
  near(round.volume, eggWalls([60, 45, 30], 2), 0.02);
});

test('a part inside a hollow ball is reported only when it comes out through the wall', () => {
  const rod = (h) => ({ id: 'rod', type: 'cylinder', group: 'in', at: [0, 0, -5], d: 4, h });
  for (const open of [[], ['-Z']]) {
    const egg = { id: 'egg', type: 'sphere', d: 30, hollow: { t: 2, open } };
    assert.deepEqual(kernel.build(part([egg, rod(10)])).problems.filter((p) => p.id), []);
    assert.deepEqual(kernel.build(part([egg, rod(40)])).problems.filter((p) => p.id).map((p) => p.text), ['"rod" sticks out through the wall of "egg"']);
  }
});

// The volume inside straight cones through [height, radius] points.
const cones = (pts) => pts.slice(1).reduce((sum, [h, b], i) => sum + (PI / 3) * (h - pts[i][0]) * (pts[i][1] ** 2 + pts[i][1] * b + b ** 2), 0);
const loftOf = (list, more = {}) => ({ id: 'l', type: 'loft', sections: list.map(([h, a, b]) => ({ h, shape: b ? { kind: 'rect', w: a, h: b } : { kind: 'circle', d: a } })), ...more });
const hollowLoft = (list, open, more = {}, t = 2) => kernel.build(part([loftOf(list, { hollow: { t, open: [open] }, ...more })]));

// Bodies that close in a point on their axis, 2 mm thick and open below unless told otherwise.
const hollowTurn = (profile, more = {}) => kernel.build(part([{ id: 'a', type: 'revolve', profile, hollow: { t: 2, open: ['-Z'] }, ...more }]));
const dome = { start: [0, 0], to: [[20, 0], { arc: [0, 20], via: [14.142, 14.142] }] };
const shallowCone = [[0, 0], [20, 0], [20, 20], [0, 30]];
const domeWall = ((2 * PI) / 3) * (20 ** 3 - 18 ** 3);

test('a dome can be hollow', () => {
  const out = hollowTurn(dome);
  clean(out);
  near(out.volume, domeWall, 1e-3);
  const exact = hollowTurn({ start: [0, 0], to: [[20, 0], { arc: [0, 20], via: [Math.sqrt(200), Math.sqrt(200)] }] });
  clean(exact);
  near(exact.volume, domeWall, 1e-4);
  boxIs(out, [[-20, -20, 0], [20, 20, 20]]);
});

test.slow('a dome can be hollow on every axis and anywhere', () => {
  for (const [axis, open] of [['+X', '-X'], ['-X', '+X'], ['+Y', '-Y'], ['-Y', '+Y'], ['-Z', '+Z']]) {
    const moved = hollowTurn(dome, { axis, at: [3, 4, 5], hollow: { t: 2, open: [open] } });
    clean(moved);
    near(moved.volume, domeWall, 1e-3);
  }
});

// The middle of an arc is given in rounded numbers, so it meets its neighbours not quite smoothly.
const ballWall = (r, t) => ((2 * PI) / 3) * (r ** 3 - (r - t) ** 3);
const domeOf = (r, digits) => ({ start: [0, 0], to: [[r, 0], { arc: [0, r], via: [r, r].map((v) => +(v * Math.SQRT1_2).toFixed(digits)) }] });

test('a dome in rounded numbers can have a thin wall', () => {
  for (const [r, t] of [[20, 1], [50, 2]]) {
    const out = hollowTurn(domeOf(r, 3), { hollow: { t, open: ['-Z'] } });
    clean(out);
    near(out.volume, ballWall(r, t), 1e-3);
  }
});

test('a cylinder with a round end can have a thin wall', () => {
  for (const [r, h, via] of [[20, 30, [14.142, 44.142]], [41, 12, [28.991, 40.991]]]) {
    const out = hollowTurn({ start: [0, 0], to: [[r, 0], [r, h], { arc: [0, h + r], via }] }, { hollow: { t: 1, open: ['-Z'] } });
    clean(out);
    near(out.volume, PI * (r * r - (r - 1) ** 2) * h + ballWall(r, 1), 1e-3);
  }
});

test.slow('domes of many sizes, walls and roundings can be hollow', () => {
  for (const [r, t] of [[7, 0.5], [20, 0.8], [30, 1.5], [33, 1.2]]) {
    for (const digits of [2, 3, 5]) {
      const out = hollowTurn(domeOf(r, digits), { hollow: { t, open: ['-Z'] } });
      clean(out);
      near(out.volume, ballWall(r, t), 0.01);
    }
  }
});

test('a cone and a cylinder that ends in a point can be hollow', () => {
  const slope = Math.hypot(20, 50);
  const want = cones([[0, 20], [50, 0]]) - cones([[0, 20 - (2 * slope) / 50], [50 - (2 * slope) / 20, 0]]);
  for (const out of [hollowTurn([[0, 0], [20, 0], [0, 50]]), kernel.build(part([{ id: 'a', type: 'cylinder', d: 40, d2: 0, h: 50, hollow: { t: 2, open: ['-Z'] } }]))]) {
    clean(out);
    near(out.volume, want, 1e-3);
  }
  const out = hollowTurn(shallowCone);
  clean(out);
  const top = 30 - 2 * Math.hypot(1, 0.5); // of the space inside, on the axis
  near(out.volume, cones([[0, 20], [20, 20], [30, 0]]) - cones([[0, 18], [top - 9, 18], [top, 0]]), 1e-3);
});

test('a revolve that ends in a curve can be hollow, with an even wall', () => {
  const profile = { start: [0, 0], to: [[20, 0], [20, 20], { curve: [[16, 34], [0, 42]] }] };
  const out = hollowTurn(profile);
  clean(out);
  assert.ok(out.volume > 9000 && out.volume < 10500, `${out.volume}`);
  // A thin rod across the straight part meets two walls of 2 mm.
  const met = kernel.build(part([{ id: 'a', type: 'revolve', profile, hollow: { t: 2, open: ['-Z'] } }, { id: 'rod', type: 'cylinder', op: 'intersect', axis: '+X', at: [-30, 0, 10], d: 0.02, h: 60 }]));
  near(met.volume / (PI * 0.01 ** 2), 4, 0.01);
});

test('a round end whose rim leans outwards keeps the volume it had', () => {
  const out = hollowTurn({ start: [0, 0], to: [[12, 0], { arc: [0, 36], via: [20, 16] }] });
  clean(out);
  // Balls of 20 and 18 mm round [0, 16], both cut off at the open side.
  const cutBall = (r) => PI * (r * r * (r + 16) - (r ** 3 + 16 ** 3) / 3);
  near(out.volume, cutBall(20) - cutBall(18), 1e-3);
});

test('a pointed body can be opened at its round or slanted side', () => {
  const exact = { start: [0, 0], to: [[20, 0], { arc: [0, 20], via: [Math.sqrt(200), Math.sqrt(200)] }] };
  const roundEnd = { start: [0, 0], to: [[20, 0], [20, 20], { arc: [0, 40], via: [14.142, 34.142] }] };
  for (const [profile, volume] of [[dome, 2504.9], [exact, 2504.9], [shallowCone, 6928.3], [roundEnd, 8198.5]]) {
    for (const open of [['+Z'], undefined]) {
      const out = hollowTurn(profile, { hollow: { t: 2, open } });
      clean(out);
      near(out.volume, volume, 1e-4);
    }
  }
});

test.slow('a pointed body can be rounded and hollow, with a wall thinner or thicker than the radius', () => {
  const sharp = hollowTurn(shallowCone).volume;
  for (const round of [1, 6]) {
    const out = hollowTurn(shallowCone, { round });
    clean(out);
    assert.ok(out.volume < sharp && out.volume > sharp * 0.95, `round ${round}: ${out.volume} of ${sharp}`);
  }
});

// OpenCascade's own fillet of the space inside goes wrong at the sharp corner of this.
const flare = [[0, 0], [18.2, 0], [38.3, 15.5], [0, 28.8]];

test('a pointed body with a sharp rim can be rounded and hollow', () => {
  const out = hollowTurn(flare, { hollow: { t: 1.2, open: ['-Z'] }, round: 1.6 });
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, 10174, 1e-3);
});

test.slow('the wall of a rounded body with a sharp rim is as thick as asked', () => {
  for (const [profile, t, rad] of [[flare, 1.2, 1.6], [flare, 2, 3], [flare, 1.2, 2.5], [[[0, 0], [10.3, 0], [25.2, 9.9], [0, 16.8]], 3, 1.8], [[[0, 0], [20.5, 0], [20.5, 15], [0, 9]], 0.8, 3.2]]) {
    const [across, z] = profile[2];
    const round = { r: rad, edges: { z, d: 2 * across } }; // all of them would leave out the open rim only when hollow
    const outside = hollowTurn(profile, { round, hollow: undefined });
    const closed = r.makeCompound(kernel.body().faces.filter((f) => f.geomType !== 'PLANE').map((f) => f.clone()));
    const sharp = hollowTurn(profile, { hollow: { t, open: ['-Z'] } }).volume;
    const out = hollowTurn(profile, { round, hollow: { t, open: ['-Z'] } });
    clean(out);
    assert.equal(out.pieces, 1);
    boxIs(out, outside.box);
    // The faces inside are one wall away from those outside, and no nearer.
    const gaps = kernel.body().faces.filter((f) => f.geomType !== 'PLANE').map((f) => measureDistanceBetween(f, closed)).filter((gap) => gap > 0.01);
    near(Math.min(...gaps), t, 2e-3);
    assert.ok(out.volume < sharp && out.volume > sharp * 0.75, `${out.volume} of ${sharp}`);
  }
});

// Turned bodies whose profile has a radius on the corner at the open side. `spots` lie on the outside away from the rim,
// as [radius, height, degrees], with the way in from there; `widest` is where the side ends without that radius.
const steep = (from, to) => (Math.atan2(to[0] - from[0], to[1] - from[1]) * 180) / PI;
const softBowl = (rad) => [[0, 0], [30, 0, 6], [40, 30, rad], [0, 30]];
const softRing = [[10, 0], [30, 0, 3], [30, 20, 3], [10, 20]];
const bowlSpots = [[33, 9], [35, 15], [37, 21]].map((p) => [...p, 180 - steep([30, 0], [40, 30])]);
const ringSpots = [[30, 8, 180], [30, 12, 180], [10, 10, 0]];
const softRims = {
  'a slanted bowl': { profile: softBowl(3), spots: bowlSpots, rims: [[40, 30]], less: 3 },
  'a slanted bowl with a small radius': { profile: softBowl(1), spots: bowlSpots, rims: [[40, 30]] },
  'a curved bowl': { profile: [[0, 0], [20, 0], { curve: [[32, 12], [36, 30, 2]] }, [0, 30]], spots: [], rims: [[36, 30]], less: 2 },
  'a ring': { profile: softRing, spots: ringSpots, rims: [[30, 20]], less: 3 },
  'a ring open underneath': { profile: softRing, open: ['-Z'], spots: ringSpots, rims: [[30, 0]], less: 3 },
  'a slanted tube': { profile: softBowl(1), open: ['+Z', '-Z'], spots: bowlSpots, rims: [[30, 0], [40, 30]], less: 6 },
  'a curved ring': { profile: [[15, 0], [30, 0, 3], { curve: [[36, 10], [32, 25]] }, [15, 25, 2]], spots: [[15, 8, 0], [15, 15, 0]], rims: [[15, 25]], less: 2 },
  'half a turn': { profile: [[0, 0], [30, 0, 3], [30, 20, 3], [0, 20]], more: { angle: 180 }, spots: [[30, 8, 180], [30, 14, 180]], rims: [[30, 20]], less: 3 },
  'a bell': { profile: [[0, 0], [40, 0, 3], [25, 30, 6], [0, 30]], open: ['-Z'], spots: [[37, 6], [35, 10], [32, 16]].map((p) => [...p, 180 - steep([40, 0], [25, 30])]), rims: [[40, 0]], less: 3 },
};

for (const [name, { profile, open = ['+Z'], more = {}, spots, rims, less }] of Object.entries(softRims)) {
  test(`a turned body with a rounded rim can be hollow: ${name}`, () => {
    const f = { profile, hollow: { t: 2, open }, ...more };
    const solid = hollowTurn(profile, { ...more, hollow: undefined });
    const sharpBox = hollowTurn(profile.map((p) => (p.curve ? { curve: p.curve.map((q) => q.slice(0, 2)) } : p.slice(0, 2))), { ...more, hollow: undefined }).box;
    const out = hollowTurn(profile, f);
    const body = kernel.body().clone();
    assert.equal(out.pieces, 1);
    const [note, ...others] = out.problems.map((p) => p.text);
    assert.deepEqual(others, []);
    const used = less ? Number(/^its rim was rounded by ([\d.]+) mm, because /.exec(note)?.[1]) : null;
    if (less) assert.ok(used > 0.5 && used < less && note.endsWith(` because ${less} mm does not fit with a wall of 2 mm`), note);
    else assert.equal(note, undefined);
    assert.ok(out.volume < solid.volume * 0.5, `${out.volume} of ${solid.volume}`);
    // A rim rounded less reaches a little further out, but never past the sharp one.
    out.box.flat().forEach((v, i) => {
      const [low, high] = [solid.box.flat()[i], sharpBox.flat()[i]].sort((a, b) => a - b);
      assert.ok(v > low - 2e-3 && v < high + 2e-3, `box ${JSON.stringify(out.box)}`);
    });
    // Nothing is left where the corner was, and the wall starts close behind it.
    for (const [x, z] of rims) {
      const gap = measureDistanceBetween(makeVertex([0, x, z]), body);
      assert.ok(gap > 0.1 && gap < 1.5, `${gap} from the corner at ${x}, ${z}`);
    }
    // In the plane x = 0 a thin rod straight in from the outside meets the wall and then the space.
    for (const [x, z, deg] of spots) {
      const way = [Math.cos((deg * PI) / 180), Math.sin((deg * PI) / 180)];
      const rod = r.makeCylinder(0.01, 6, [0, x - way[0], z - way[1]], [0, ...way]);
      near(measureVolume(body.clone().intersect(rod)) / (PI * 1e-4), 2, 0.01);
    }
  });
}

test('the wall of a curved bowl with a rounded rim is even', () => {
  const profile = softRims['a curved bowl'].profile;
  hollowTurn(profile, { hollow: undefined });
  const outside = kernel.body().clone();
  const closed = r.makeCompound(outside.faces.filter((f) => f.geomType !== 'PLANE' || f.center.z < 1).map((f) => f.clone()));
  hollowTurn(profile, { hollow: { t: 2, open: ['+Z'] } });
  const space = outside.cut(kernel.body());
  for (const z of [8, 24]) {
    const ring = space.clone().intersect(r.makeCylinder(60, 1e-3, [0, 0, z]));
    near(measureDistanceBetween(makeVertex([ring.boundingBox.bounds[1][0], 0, z]), closed), 2, 2e-3);
  }
});

test('a rounded rim goes with another axis, an open long side and rounded edges', () => {
  const upright = hollowTurn(softBowl(3), { hollow: { t: 2, open: ['+Z'] } });
  const lying = hollowTurn(softBowl(3), { axis: '-Y', at: [5, 6, 7], hollow: { t: 2, open: ['-Y'] } });
  near(lying.volume, upright.volume, 1e-3);
  const half = hollowTurn(softBowl(3), { hollow: { t: 2, open: ['+Z', '+X'] } });
  near(half.volume, upright.volume / 2, 1e-3);
  for (const round of [1, 3]) {
    const out = hollowTurn([[0, 0], [30, 0], [40, 30, 3], [0, 30]], { round, hollow: { t: 2, open: ['+Z'] } });
    assert.ok(out.problems.every((p) => /rounded by/.test(p.text)), JSON.stringify(out.problems));
    assert.ok(out.volume < 18500, `${out.volume}`);
  }
});

test('a rounded rim does not let through a wall that is too thick', () => {
  const out = hollowTurn(softBowl(3), { hollow: { t: 35, open: ['+Z'] } });
  assert.deepEqual(out.problems.map((p) => p.text), ['it was left solid: a wall of 35 mm does not fit']);
});

test('a pointed body with one rounded edge keeps the other corners of its inside sharp', () => {
  const profile = [[0, 0], [30, 0], [30, 10], [20, 20], [0, 30]];
  const make = (round, hollow) => hollowTurn(profile, { round, hollow }).volume;
  const hollow = { t: 1, open: ['-Z'] };
  const round = { r: 4, edges: { z: 10, d: 60 } };
  const sharpSpace = make(undefined, undefined) - make(undefined, hollow);
  const one = sharpSpace - (make(round, undefined) - make(round, hollow));
  const both = { r: 4, edges: [{ z: 10, d: 60 }, { z: 20, d: 40 }] };
  const all = sharpSpace - (make(both, undefined) - make(both, hollow));
  assert.ok(one > 1 && one < all - 1, `${one} of ${all}`);
});

test('a pointed body stays solid when the wall does not fit', () => {
  for (const [profile, t] of [[dome, 20], [dome, 25], [[[0, 0], [20, 0], [0, 50]], 19], [shallowCone, 25]]) {
    const out = hollowTurn(profile, { hollow: { t, open: ['-Z'] } });
    assert.deepEqual(out.problems.map((p) => p.text), [`it was left solid: a wall of ${t} mm does not fit`]);
    near(out.volume, hollowTurn(profile, { hollow: undefined }).volume);
  }
});

test.slow('an extrude, cylinder, revolve or loft can be hollow and closed all round', () => {
  const shut = (f, t = 2) => {
    const out = kernel.build(part([{ id: 'a', ...f, hollow: { t, open: [] } }]));
    clean(out);
    boxIs(out, kernel.build(part([{ id: 'a', ...f }])).box);
    return out.volume;
  };
  near(shut(block(80, 50, 30)), 120000 - 76 * 46 * 26);
  near(shut(block(80, 50, -30, { both: true, axis: '+X', at: [5, 6, 7] })), 120000 - 76 * 46 * 26);
  near(shut({ type: 'cylinder', d: 30, h: 40 }), PI * (15 ** 2 * 40 - 13 ** 2 * 36));
  const ring = { type: 'revolve', profile: { start: [10, 0], to: [[30, 0], [30, 20], [10, 20]] } };
  near(shut(ring), PI * ((30 ** 2 - 10 ** 2) * 20 - (28 ** 2 - 12 ** 2) * 16));
  // Turned halfway round, it has two flat ends that need a wall as well.
  const half = shut({ ...ring, angle: 180 });
  const strip = (rad) => rad ** 2 * Math.acos(2 / rad) - 2 * Math.sqrt(rad ** 2 - 4); // half a disc, less 2 mm along its straight side
  near(half, (PI / 2) * (30 ** 2 - 10 ** 2) * 20 - (strip(28) - strip(12)) * 16);
  near(shut(loftOf([[0, 40], [30, 40]])), PI * (20 ** 2 * 30 - 18 ** 2 * 26));
  near(shut(loftOf([[0, 60, 40], [30, 60, 40]])), 60 * 40 * 30 - 56 * 36 * 26);
  // Along the slanted walls of a cone and a pyramid the space inside is narrower by the slant.
  const by = 2 * Math.hypot(1, 5 / 20);
  const narrower = (h) => 20 - h / 4 - by;
  near(shut(loftOf([[0, 40], [20, 30]])), cones([[0, 20], [20, 15]]) - cones([[2, narrower(2)], [18, narrower(18)]]));
  near(shut(loftOf([[0, 40, 40], [20, 30, 30]])), (4 / PI) * (cones([[0, 20], [20, 15]]) - cones([[2, narrower(2)], [18, narrower(18)]])), 5e-3);
});

test.slow('a closed hollow body can be rounded, with walls thinner or thicker than its radius', () => {
  for (const [round, t] of [[5, 2], [2, 3]]) {
    for (const f of [block(80, 50, 30), { type: 'cylinder', d: 50, h: 30 }, loftOf([[0, 60, 40], [30, 50, 35]])]) {
      const make = (more) => kernel.build(part([{ ...f, id: 'a', ...more }]));
      const [full, sharp, out] = [{ round }, { hollow: { t, open: [] } }, { round, hollow: { t, open: [] } }].map(make);
      clean(out);
      boxIs(out, full.box);
      assert.ok(out.volume > 0 && out.volume < full.volume * 0.6, `${f.type} ${round} ${t}: ${out.volume} of ${full.volume}`);
      assert.ok(out.volume < sharp.volume * 1.02, `${f.type} ${round} ${t}: ${out.volume}, sharp ${sharp.volume}`);
    }
  }
});

test('a later cut opens a closed box, and a part in it is reported only when it comes out', () => {
  const box = block(80, 50, 30, { id: 'box', hollow: { t: 2, open: [] } });
  const cut = kernel.build(part([box, block(100, 100, 20, { id: 'cut', op: 'cut', at: [0, 0, 15] })]));
  clean(cut);
  near(cut.volume, 80 * 50 * 15 - 76 * 46 * 13);
  const rod = (h) => ({ id: 'rod', type: 'cylinder', group: 'in', at: [0, 0, 5], d: 4, h });
  assert.deepEqual(kernel.build(part([box, rod(10)])).problems.filter((p) => p.id), []);
  assert.deepEqual(kernel.build(part([box, rod(40)])).problems.filter((p) => p.id).map((p) => p.text), ['"rod" sticks out through the wall of "box"']);
});

test('a closed body whose wall does not fit stays solid, with one warning', () => {
  for (const f of [block(80, 50, 30), { type: 'cylinder', d: 30, h: 40 }, loftOf([[0, 60, 40], [30, 50, 35]])]) {
    for (const [t, text] of [[15, 'a wall of 15 mm does not fit'], [25, 'a wall of 25 mm does not fit'], [0, 'wall must be more than 0']]) {
      const out = kernel.build(part([{ ...f, id: 'a', hollow: { t, open: [] } }]));
      assert.deepEqual(out.problems, [{ id: 'a', level: 'warning', text: `it was left solid: ${text}` }]);
      near(out.volume, kernel.build(part([{ ...f, id: 'a' }])).volume);
    }
  }
});

test('a loft between circles can be hollow, open at either end', () => {
  const inset = 2 * Math.hypot(1, 5 / 20); // 2 mm square to the slope, measured level
  const inner = (h) => 20 - h / 4 - inset;
  const solid = cones([[0, 20], [20, 15]]);
  for (const [open, from, to] of [['-Z', 0, 18], ['+Z', 2, 20]]) {
    const out = hollowLoft([[0, 40], [20, 30]], open);
    clean(out);
    boxIs(out, [[-20, -20, 0], [20, 20, 20]]);
    near(out.volume, solid - cones([[from, inner(from)], [to, inner(to)]]), 1e-3);
  }
  for (const [axis, open] of [['+X', '+X'], ['-Y', '+Y'], ['-Z', '-Z']]) {
    const out = hollowLoft([[0, 40], [20, 30]], open, { axis, at: [[3, 4, 5], [103, 104, 105]] });
    assert.ok(out.problems.every((p) => p.id === null), JSON.stringify(out.problems)); // only that the two are apart
    const [from, to] = axis === open ? [2, 20] : [0, 18];
    near(out.volume, 2 * (solid - cones([[from, inner(from)], [to, inner(to)]])), 1e-3);
  }
});

// The volume of a straight taper whose sections have areas a and c, and b halfway.
const simpson = (h, a, b, c) => (h / 6) * (a + 4 * b + c);
const disc = (d, more = {}) => ({ kind: 'circle', d, ...more });
const taperOf = (from, to, more = {}) => kernel.build(part([{ id: 'l', type: 'loft', sections: [{ h: 0, shape: from }, { h: 40, shape: to }], ...more }]));

test('a loft takes sections with holes or a band, and stays open at both ends', () => {
  const ring = (d, w) => (PI / 4) * (d ** 2 - (d - 2 * w) ** 2);
  const tube = simpson(40, ring(40, 2), ring(50, 2), ring(60, 2));
  const soft = (w, h, holes) => ({ kind: 'rect', w, h, r: 6, holes });
  const softArea = (w, h) => w * h - (4 - PI) * 36;
  const [a, b] = [[60, 40], [40, 30]];
  const cases = [
    [disc(40, { holes: [disc(36)] }), disc(60, { holes: [disc(56)] }), tube],
    [disc(40, { band: { w: 2 } }), disc(60, { band: { w: 2 } }), tube],
    [disc(40, { band: { w: 2 } }), disc(60, { holes: [disc(56)] }), tube],
    [soft(...a, [disc(20)]), soft(...b, [disc(10)]), simpson(40, softArea(...a), softArea(50, 35), softArea(...b)) - simpson(40, PI * 100, PI * 56.25, PI * 25)],
  ];
  for (const ruled of [true, false]) {
    for (const [from, to, want] of cases) {
      const out = taperOf(from, to, { ruled });
      clean(out);
      assert.equal(out.pieces, 1);
      near(out.volume, want, 0.01);
      const ends = kernel.body().faces.filter((face) => face.geomType === 'PLANE' && Math.abs(face.normalAt().toTuple()[2]) > 0.999);
      assert.deepEqual(ends.map((face) => face.wires.length), [2, 2]);
    }
  }
});

test('each hole of a loft runs to the hole at the same place in the list', () => {
  const plate = (w, holes) => ({ kind: 'rect', w, h: 40, holes: holes.map(([d, x, y]) => disc(d, { c: [x, y] })) });
  const first = [[4, -20, 10], [6, 20, -10], [8, 0, 0]];
  const last = [[8, -10, 10], [6, 10, -10], [4, 0, 0]];
  for (const axis of ['+Z', '-Y']) {
    const out = taperOf(plate(60, first), plate(40, last), { axis });
    clean(out);
    const holes = first.reduce((sum, [d], i) => sum + cones([[0, d / 2], [40, last[i][0] / 2]]), 0);
    near(out.volume, 40 * 50 * 40 - holes, 0.001);
  }
});

test('the holes of a loft keep their order when their boxes overlap in one section only', () => {
  const plate = (holes) => ({ kind: 'rect', w: 60, h: 40, holes: holes.map(([d, x, y]) => disc(d, { c: [x, y] })) });
  const pair = (d) => [[d, -4, -4], [d, 4, 4]];
  const side = [4, -15, 0];
  const cases = [
    [pair(4), pair(9), 23303.61],
    [[side, ...pair(4)], [side, ...pair(9)], 23177.95],
    [[...pair(4), side], [...pair(9), side], 23177.95],
    [[pair(4)[0], side, pair(4)[1]], [pair(9)[0], side, pair(9)[1]], 23177.95],
  ];
  for (const [small, big, want] of cases) {
    for (const [from, to] of [[small, big], [big, small]]) {
      const out = kernel.build(part([{ id: 'l', type: 'loft', sections: [{ h: 0, shape: plate(from) }, { h: 10, shape: plate(to) }] }]));
      clean(out);
      near(out.volume, want, 1e-6);
    }
  }
});

test('a loft with holes goes through more sections, cuts, and closes under a dome', () => {
  const ring = (d) => disc(d, { holes: [disc(d - 4)] });
  const sections = [[0, 60], [20, 20], [50, 16]].map(([h, d]) => ({ h, shape: ring(d) }));
  const want = cones([[0, 30], [20, 10], [50, 8]]) - cones([[0, 28], [20, 8], [50, 6]]);
  let out = kernel.build(part([{ id: 'l', type: 'loft', sections }]));
  clean(out);
  near(out.volume, want, 0.001);
  out = kernel.build(part([block(80, 80, 60), { id: 'l', type: 'loft', op: 'cut', at: [0, 0, 20], sections }]));
  near(out.volume, 80 * 80 * 60 - (cones([[0, 30], [20, 10], [40, 26 / 3]]) - cones([[0, 28], [20, 8], [40, 20 / 3]])), 0.001);
  const [flat, domed] = [{}, { dome: { end: 10 } }].map((more) => taperOf(ring(60), ring(40), more));
  clean(domed);
  near(domed.volume - flat.volume, (PI * 400 * 10 * 2) / 3, 0.02);
});

test('a loft that cannot pair its holes, or has a section in pieces, says what to send instead', () => {
  const apart = disc(10, { also: [disc(10, { c: [30, 0] })] });
  const holed = disc(40, { holes: [disc(20)] });
  for (const [from, to, says] of [
    [holed, disc(60), /same number of holes, but these have 1 and 0: .*cut the second from the first/],
    [disc(60), holed, /these have 0 and 1/],
    [apart, apart, /section 1 of the loft is not one connected outline: .*a loft of its own/],
    [holed, disc(40, { band: { w: 2 }, also: [disc(4)] }), /section 2 of the loft is not one connected outline/],
  ]) {
    const out = kernel.build(part([block(5, 5, 5), { id: 'l', type: 'loft', sections: [{ h: 0, shape: from }, { h: 40, shape: to }] }]));
    assert.equal(out.problems.length, 1);
    assert.match(out.problems[0].text, says);
    assert.doesNotMatch(out.problems[0].text, /is not a function/);
    near(out.volume, 125);
  }
});

test('a cone without a flat face on the open side opens at its widest line', () => {
  const out = hollowLoft([[0, 40], [20, 30]], '+X');
  clean(out);
  boxIs(out, [[-20, -20, 0], [0, 20, 20]]);
});

test('a funnel and a bottle keep an even wall past a steep shoulder', () => {
  for (const list of [[[0, 60], [20, 14], [40, 12]], [[0, 60], [40, 60], [45, 20], [60, 20]]]) {
    const solid = cones(list.map(([h, d]) => [h, d / 2]));
    const out = hollowLoft(list, '-Z');
    clean(out);
    const area = list.slice(1).reduce((sum, [h, d], i) => sum + (PI * (d + list[i][1]) / 2) * Math.hypot(h - list[i][0], (d - list[i][1]) / 2), 0);
    assert.ok(out.volume < area * 2 + 400 && out.volume > area * 1.8, `${out.volume} of ${solid}, sides ${area}`);
  }
});

test('a loft through three sections can be hollow, open at either end', () => {
  const list = [[0, 60, 40], [10, 50, 35], [20, 30, 30]];
  for (const [open, z] of [['-Z', 5], ['+Z', 5]]) {
    const out = hollowLoft(list, open);
    clean(out);
    boxIs(out, [[-30, -20, 0], [30, 20, 20]]);
    assert.ok(out.volume > 7500 && out.volume < 11500, `${open}: ${out.volume}`);
    // What a thin rod meets on its way through is two walls.
    for (const [axis, at, slope] of [['+X', [-40, 0, z], 0.5], ['+Y', [0, -40, z], 0.25]]) {
      const met = kernel.build(part([loftOf(list, { hollow: { t: 2, open: [open] } }), { id: 'rod', type: 'cylinder', op: 'intersect', axis, at, d: 0.02, h: 80 }]));
      near(met.volume / (PI * 0.01 ** 2), 4 * Math.hypot(1, slope), 0.01);
    }
  }
  // Sides that bend both ways, which the kernel's own shell cannot do.
  for (const open of ['-Z', '+Z']) {
    const out = hollowLoft([[0, 60, 40], [10, 50, 38], [20, 30, 30]], open);
    clean(out);
    assert.ok(out.volume < 17000, `${open}: ${out.volume}`);
  }
});

const swelling = (more) => {
  const sections = [[0, 40, 20], [30, 30, 15], [60, 34, 18]].map(([h, w, d]) => ({ h, shape: { kind: 'rect', w, h: d, r: 4 } }));
  const out = kernel.build(part([{ id: 'l', type: 'loft', sections, ...more }]));
  clean(out);
  assert.equal(out.pieces, 1);
  return { ...out, faces: kernel.body().faces.length };
};

test('a loft can run smoothly through its sections', () => {
  const straight = swelling();
  const smooth = swelling({ ruled: false });
  assert.ok(smooth.faces < straight.faces, `${smooth.faces} faces, ${straight.faces} when straight`);
  boxIs(smooth, [[-20, -10, 0], [20, 10, 60]]);
});

const thinOval = (angle, more) => ({ kind: 'ellipse', w: 24, h: 3, angle, ...more });
// A loft over a height of 60 with its volume, and how wide and thick it is halfway up, where it is turned by `middle` degrees.
const turnedLoft = (shapes, middle, more = {}) => {
  const f = { id: 'l', type: 'loft', axis: '+Z', at: [0, 0, 0], ruled: false, sections: shapes.map((shape, i) => ({ h: (60 * i) / (shapes.length - 1), shape })), ...more };
  const across = (angle) => {
    const slit = { id: 'slit', type: 'extrude', op: 'intersect', at: [0, 0, 29.99], depth: 0.02, shape: { kind: 'rect', w: 100, h: 0.02, angle } };
    const { box: [low, high] } = kernel.build(part([f, slit]));
    return Math.hypot(high[0] - low[0], high[1] - low[1]);
  };
  const [wide, thick] = [across(middle), across(middle + 90)];
  const out = kernel.build(part([f]));
  clean(out);
  assert.equal(out.pieces, 1);
  return { volume: out.volume, wide, thick };
};

test.slow('a smooth loft of ovals keeps its full thickness however it twists', () => {
  for (const [angles, middle] of [[[14, 50], 32], [[14, 32, 50], 32], [[0, 30, 60, 90], 45], [[0, -90], -45], [[350, 10], 0], [[0, 180], 90]]) {
    const { volume, wide, thick } = turnedLoft(angles.map((angle) => thinOval(angle)), middle);
    near(volume, PI * 12 * 1.5 * 60, 0.05);
    near(wide, 24, 0.03);
    near(thick, 3, 0.05);
  }
  const { wide, thick } = turnedLoft([thinOval(50, { w: 28, h: 4 }), thinOval(14, { w: 20, h: 2 })], 32);
  near(wide, 24, 0.03);
  near(thick, 3, 0.05);
});

test.slow('any smooth outline keeps its thickness in a twisted loft, also when only its points are turned', () => {
  const points = [[-12, 0], [-4, -3], [8, -2], [12, 0], [6, 3], [-4, 3], [-12, 0]];
  const egg = (deg, angle) => {
    const [cos, sin] = [Math.cos((deg * PI) / 180), Math.sin((deg * PI) / 180)];
    return { kind: 'path', points: [{ curve: points.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos]) }], angle };
  };
  const { volume } = turnedLoft([egg(0), egg(0)], 0);
  for (const shapes of [[egg(0), egg(40)], [egg(0, 10), egg(0, 100)], [egg(0), egg(50), egg(100)]]) near(turnedLoft(shapes, 0).volume, volume, 0.01);
});

test('straight lofts of turned ovals and those of rounded bars pair the points that belong together', () => {
  // Between two sections every point goes straight, which leaves 1 - (1 - cos(turn)) / 3 of the volume.
  const left = 1 - (1 - Math.cos(PI / 5)) / 3;
  near(turnedLoft([thinOval(14), thinOval(50)], 32, { ruled: true }).volume, PI * 12 * 1.5 * 60 * left, 0.01);
  const bar = (angle) => ({ kind: 'rect', w: 24, h: 3, r: 1.2, angle });
  for (const ruled of [true, false]) near(turnedLoft([bar(14), bar(50)], 32, { ruled }).volume, (72 - (4 - PI) * 1.44) * 60 * left, 0.01);
});

test('a loft that comes out with next to no volume is an error on its step', () => {
  const out = kernel.build(part([block(5, 5, 5), { id: 'l', type: 'loft', ruled: false, sections: [0, 10, 0].map((h) => ({ h, shape: thinOval(0) })) }]));
  assert.match(out.problems.find(({ id }) => id === 'l')?.text ?? '', /next to no volume/);
  near(out.volume, 125);
});

const soft = (w, h, r) => ({ kind: 'rect', w, h, r });
const mouthOf = (w, h, r) => ({ kind: 'rect', w, h, ...(r && { r }) });
const mouths = [[60, 100, 20, 4], [60, 100, 20, 2], [60, 100, 20, 8], [40, 120, 15, 3]];
for (const ruled of [true, false]) {
  test(`a loft goes from a circle to a wide, flat end with rounded corners, ${ruled ? 'straight' : 'smooth'}`, () => {
    for (const [d, w, h, corner] of mouths) {
      const [x, y] = [w / 2, d / 2];
      for (const [axis, box] of [['+Z', [[-x, -y, 0], [x, y, 50]]], ['+X', [[0, -x, -y], [50, x, y]]]]) {
        for (const flip of [false, true]) {
          const make = (rad) => {
            const shapes = [{ kind: 'circle', d }, mouthOf(w, h, rad)];
            return kernel.build(part([{ id: 'l', type: 'loft', axis, ruled, sections: (flip ? shapes.reverse() : shapes).map((shape, i) => ({ h: i * 50, shape })) }]));
          };
          const out = make(corner);
          clean(out);
          boxIs(out, box);
          assert.ok(new (r.getOC().BRepCheck_Analyzer)(kernel.body().wrapped, true, false).IsValid());
          near(out.volume, make().volume, 0.05);
        }
      }
    }
  });
}

test('a loft goes between outlines of any kind, drawn either way round, through more sections and under a dome', () => {
  const path = (points) => ({ kind: 'path', points });
  const circle = { kind: 'circle', d: 60 };
  const ell = [[-30, -30], [30, -30], [30, -10], [-10, -10], [-10, 30], [-30, 30]];
  const volume = (shapes, more) => {
    const out = kernel.build(part([{ id: 'l', type: 'loft', sections: shapes.map((shape, i) => ({ h: i * 30, shape })), ...more }]));
    clean(out);
    return out.volume;
  };
  const there = volume([circle, path(ell)]);
  near(volume([path(ell), circle]), there, 0.02);
  near(volume([circle, path(ell.toReversed())]), there, 0.02);
  const one = volume([circle, mouthOf(100, 20, 4)]);
  near(volume([circle, mouthOf(100, 20, 4), circle]), 2 * one, 1e-3);
  const smooth = volume([circle, mouthOf(100, 20, 4), circle], { ruled: false });
  assert.ok(smooth > one && smooth < 3 * one, `${smooth}`);
  const domed = volume([circle, mouthOf(100, 20, 4)], { dome: { start: 10, end: 5 } });
  near(domed - one, (2 / 3) * (10 * PI * 900 + 5 * (2000 - (4 - PI) * 16)), 0.02); // as under an ellipse
});

test('a nozzle from a round to a wide, flat end is hollow, open at both ends', () => {
  const nozzle = (more) => kernel.build(part([{ id: 'l', type: 'loft', sections: [{ h: 0, shape: { kind: 'circle', d: 60 } }, { h: 50, shape: mouthOf(100, 20, 4) }], ...more }]));
  const out = nozzle({ hollow: { t: 2, open: ['+Z', '-Z'] } });
  clean(out);
  boxIs(out, [[-50, -30, 0], [50, 30, 50]]);
  assert.ok(out.volume > 15000 && out.volume < 25000, `${out.volume}`);
});

const domed = (more, sections = [[0, soft(60, 40, 8)], [30, soft(50, 32, 8)]]) => kernel.build(part([{ id: 'l', type: 'loft', sections: sections.map(([h, shape]) => ({ h, shape })), ...more }]));
// The area of the flat face furthest out along an axis.
const tipArea = (k, way) => {
  const level = (face) => face.center.toTuple()[k] * way;
  const flat = kernel.body().faces.filter((face) => face.geomType === 'PLANE' && Math.abs(face.normalAt().toTuple()[k]) > 0.999);
  return measureArea(flat.reduce((a, b) => (level(b) > level(a) ? b : a)));
};

test('a loft can end in a soft dome, at either end, on any axis, straight or smooth', () => {
  const [first, last] = [[60, 40], [50, 32]].map(([w, h]) => w * h - (4 - PI) * 64);
  for (const ruled of [true, false]) {
    const flat = domed({ ruled }).volume;
    for (const [axis, k, way] of [['+Z', 2, 1], ['+X', 0, 1], ['-Y', 1, -1]]) {
      for (const [dome, caps] of [[{ end: 12 }, last], [{ start: 12 }, first]]) {
        const out = domed({ ruled, axis, dome });
        clean(out);
        assert.equal(out.pieces, 1);
        near(out.box[1][k] - out.box[0][k], 42, 0.02);
        near(out.volume - flat, (caps * 12 * 2) / 3, 0.02); // as under an ellipse
        assert.ok(tipArea(k, dome.end ? way : -way) < caps * 0.03, `tip: ${tipArea(k, dome.end ? way : -way)}`);
      }
    }
  }
});

test('a dome keeps its height and width when it is shallow, tall, turned downwards or on an uneven outline', () => {
  const circle = { kind: 'circle', d: 20 };
  const corner = { kind: 'path', points: [[0, 0], [40, 0], [40, 10], [10, 10], [10, 30], [0, 30]] };
  for (const [shape, w, d] of [[circle, 20, 20], [corner, 40, 30], [soft(60, 40, 8), 60, 40]]) {
    for (const [h, dome] of [[10, { end: 2 }], [10, { end: 80 }], [-10, { start: 6, end: 12 }]]) {
      const out = domed({ dome }, [[0, shape], [h, shape]]);
      clean(out);
      const size = [0, 1, 2].map((k) => out.box[1][k] - out.box[0][k]);
      [w, d, Math.abs(h) + (dome.start ?? 0) + dome.end].forEach((want, k) => near(size[k], want, 0.02));
    }
  }
});

test('a dome without a height is left out and reported', () => {
  const out = domed({ dome: { start: 0, end: -3 } });
  assert.deepEqual(out.problems.map((p) => p.text), ['start', 'end'].map((end) => `its ${end} was left flat: the height of a dome must be more than 0`));
  near(out.volume, domed({}).volume);
});

test('a domed loft can be hollow from its flat end only', () => {
  const list = [[0, { kind: 'circle', d: 40 }], [30, { kind: 'circle', d: 30 }]];
  const out = domed({ dome: { end: 12 }, hollow: { t: 2, open: ['-Z'] } }, list);
  clean(out);
  boxIs(out, [[-20, -20, 0], [20, 20, 42]]);
  assert.ok(out.volume > 7500 && out.volume < 9500, `${out.volume}`);
  const shut = domed({ dome: { end: 12 }, hollow: { t: 2, open: ['+Z'] } }, list);
  assert.deepEqual(shut.problems.map((p) => p.text), ['it was left solid: no flat face to open on that side']);
});

test.slow('a smooth body with a dome can be hollow', () => {
  const dome = { end: 12 };
  const solid = domed({ ruled: false, dome }).volume;
  const out = domed({ ruled: false, dome, hollow: { t: 2, open: ['-Z'] } });
  clean(out);
  assert.ok(out.volume < solid * 0.3, `${out.volume} of ${solid}`);
});

test.slow('the space in a smooth domed loft is right within a few tries, and sewn instead of cut', () => {
  let lofts = 0;
  let cuts = 0;
  const { loftWith } = r.Sketch.prototype;
  r.Sketch.prototype.loftWith = function (...args) { lofts++; return loftWith.apply(this, args); };
  const { cut } = Solid.prototype; // inherited, so taking ours off brings it back
  Solid.prototype.cut = function (...args) { cuts++; return cut.apply(this, args); };
  try {
    const sections = [[0, soft(60, 40, 8)], [40, soft(50, 30, 8)]].map(([h, shape]) => ({ h, shape }));
    const out = kernel.build(part([{ id: 'l', type: 'loft', ruled: false, dome: { end: 10 }, sections, hollow: { t: 2, open: ['-Z'] } }]), { later: true });
    clean(out);
    near(out.volume, 18348, 0.001);
    boxIs(out, [[-30, -20, 0], [30, 20, 50]]);
    assert.ok(lofts <= 6, `${lofts} lofts`); // two for each solid
    assert.equal(cuts, 0);
  } finally {
    r.Sketch.prototype.loftWith = loftWith;
    delete Solid.prototype.cut;
  }
});

test.slow('the walls of a domed loft are as thick as asked, with other slants, domes and sections', () => {
  const cases = [
    [{ end: 25 }, [[0, soft(60, 40, 8)], [40, soft(50, 30, 8)]]],
    [{ end: 10 }, [[0, soft(80, 60, 8)], [25, soft(40, 24, 6)]]],
    [{ end: 10 }, [[0, soft(60, 40, 8)], [20, soft(64, 44, 10)], [40, soft(46, 28, 8)]]],
    [{ end: 10 }, [[0, soft(80, 60)], [25, soft(40, 24)]]], // no wall faces the way of a sharp corner
    [{ end: 10 }, [[0, soft(60, 40)], [40, soft(50, 30)]]],
  ];
  for (const [dome, sections] of cases) {
    const make = (more) => { const out = domed({ ruled: false, dome, ...more }, sections); clean(out); return kernel.body(); };
    const sides = (body) => body.faces.filter((face) => face.center.z > 1e-3);
    const outer = r.makeCompound(sides(make()));
    const inner = sides(make({ hollow: { t: 2, open: ['-Z'] } })).filter((face) => measureDistanceBetween(outer, makeVertex(face.pointOnSurface(0.5, 0.5).toTuple())) > 1);
    assert.ok(inner.length > 8, `${inner.length} faces inside`);
    const wall = measureDistanceBetween(outer, r.makeCompound(inner));
    assert.ok(wall > 1.99 && wall < 2.02, `${wall}`);
  }
});

// A rounded case that is widest in the middle, with a dome.
const roundedCase = (t) => domed({ ruled: false, dome: { end: 6 }, hollow: { t, open: ['-Z'] } }, [[0, soft(50, 40, 15)], [10, soft(60, 48, 20)], [24, soft(52, 42, 18)]]);

test.slow('a smooth case with a dome is hollow without looking at every wall in full each time', (t) => {
  const { mock } = t.mock.method(r.getOC().GeomAPI_ProjectPointOnSurf.prototype, 'Perform');
  const out = roundedCase(1.5);
  clean(out);
  near(out.volume, 11708.67);
  assert.ok(mock.callCount() > 0 && mock.callCount() < 9000, `${mock.callCount()} points`); // it was 19000
  // Faces outside look away from the middle of the case, and those inside look towards it.
  const outward = (face) => {
    const [n, c] = [face.normalAt().toTuple(), face.center.toTuple()];
    return n[0] * c[0] + n[1] * c[1] + n[2] * (c[2] - 12) > 0;
  };
  const curved = kernel.body().faces.filter((face) => face.geomType !== 'PLANE');
  const [outside, inside] = [true, false].map((way) => curved.filter((face) => outward(face) === way)).map((faces) => makeCompound(faces));
  const wall = measureDistanceBetween(outside, inside);
  assert.ok(wall > 1.498 && wall < 1.51, `${wall}`);
});

// Soft outlines without a straight side: an oval and one closed curve.
const ovalSections = [[0, 60, 110], [15, 58, 106], [28, 40, 80]].map(([h, w, d]) => [h, { kind: 'ellipse', w, h: d }]);
const pebble = (k) => ({ kind: 'path', start: [30 * k, 0], points: [{ curve: [[20, 35], [-10, 45], [-32, 10], [-22, -38], [12, -42], [30, 0]].map((p) => p.map((v) => v * k)) }] });

test.slow('an oval or free body with a dome is hollow without measuring free faces or outlines exactly', async () => {
  let exact = 0;
  const watched = await loadKernel((r) => ({ measureDistanceBetween: (a, b) => {
    if (![a, b].some((s) => s.geomType === 'PLANE' || !s.edges.length)) exact++;
    return r.measureDistanceBetween(a, b);
  } }));
  for (const [sections, volume] of [[ovalSections, 34283.466], [[[0, pebble(1)], [25, pebble(0.85)]], 24752.083]]) {
    const f = { id: 'l', type: 'loft', ruled: false, dome: { end: 8 }, hollow: { t: 2, open: ['-Z'] }, sections: sections.map(([h, shape]) => ({ h, shape })) };
    const out = watched.build(part([f]), { later: true });
    clean(out);
    near(out.volume, volume, 0.001);
    assert.equal(exact, 0);
    const curved = watched.body().faces.filter((face) => face.geomType !== 'PLANE');
    // The faces inside look towards the middle of the body.
    const outward = (face) => {
      const [n, c] = [face.normalAt().toTuple(), face.center.toTuple()];
      return n[0] * c[0] + n[1] * c[1] + n[2] * (c[2] - 12) > 0;
    };
    const [outside, inside] = [true, false].map((way) => curved.filter((face) => outward(face) === way)).map((faces) => makeCompound(faces));
    const wall = measureDistanceBetween(outside, inside);
    assert.ok(wall > 1.998 && wall < 2.02, `${wall}`);
  }
});

test('a wall too thick for an oval body with a dome is refused', () => {
  const out = domed({ ruled: false, dome: { end: 8 }, hollow: { t: 19, open: ['-Z'] } }, ovalSections);
  assert.deepEqual(out.problems.map((p) => p.text), ['it was left solid: a wall of 19 mm does not fit']);
});

test('a wall too thick for a smooth case with a dome is refused', () => {
  for (const t of [5, 12]) {
    const out = roundedCase(t);
    assert.deepEqual(out.problems.map((p) => p.text), [`it was left solid: a wall of ${t} mm does not fit`]);
    near(out.volume, 63286.683);
  }
});

test.slow('rounding a hollow body with a dome takes no more cuts, and keeps its rounding and its wall', (t) => {
  const { cut, intersect } = _3DShape.prototype;
  t.after(() => Object.assign(_3DShape.prototype, { cut, intersect }));
  let count = 0;
  for (const [name, own] of Object.entries({ cut, intersect })) {
    _3DShape.prototype[name] = function counted(...args) {
      count++;
      return own.apply(this, args);
    };
  }
  const sections = [[0, soft(70, 110, 25)], [8, soft(74, 116, 28)], [18, soft(70, 110, 26)], [26, soft(56, 92, 22)]];
  const make = (round) => {
    count = 0;
    const out = domed({ ruled: false, dome: { end: 12 }, hollow: { t: 2, open: ['-Z'] }, round }, sections);
    clean(out); // it would say so if the rounding had to be smaller
    return { ...out, cuts: count };
  };
  clean(domed({ ruled: false, dome: { end: 12 } }, sections));
  const sides = () => kernel.body().faces.filter((face) => face.center.z > 1e-3);
  const outer = makeCompound(sides());
  const sharp = make(0);
  const inner = sides().filter((face) => measureDistanceBetween(outer, makeVertex(face.pointOnSurface(0.5, 0.5).toTuple())) > 1);
  const wall = measureDistanceBetween(outer, makeCompound(inner));
  assert.ok(wall > 1.99 && wall < 2.02, `${wall}`); // at its thinnest, on the dome: the sides are thicker
  const round = make(3);
  assert.equal(round.cuts, sharp.cuts);
  near(round.volume, 56578.65);
});

test.slow('a smooth loft can have soft edges', () => {
  const smooth = swelling({ ruled: false });
  const soft = swelling({ ruled: false, round: 1 });
  assert.ok(soft.volume < smooth.volume && soft.volume > smooth.volume * 0.98, `${soft.volume} of ${smooth.volume}`);
});

test.slow('a smooth loft can be hollow', () => {
  const out = swelling({ ruled: false, hollow: { t: 2, open: ['-Z'] } });
  assert.ok(out.volume > 10000 && out.volume < 12000, `${out.volume}`);
});

// A cover that lies along an axis and changes in width and height.
const coverLoft = (more, sections = [[0, soft(50, 30, 4)], [50, soft(56, 34, 4)], [100, soft(46, 28, 4)]]) => domed({ axis: '+Y', ...more }, sections);
// How much of the body built last a rod from one point to another meets. A thinner one is
// often lost on a lofted surface, and so is one right on the crease between two sections.
const lastMetBy = (from, to) => {
  const way = to.map((v, k) => v - from[k]);
  const rod = r.makeCylinder(0.5, Math.hypot(...way), from, way);
  return measureVolume(kernel.body().intersect(rod)) / (PI * 0.5 ** 2);
};
const isWall = (got, walls) => assert.ok(got > walls * 1.998 && got < walls * 2.1, `${got} for ${walls} walls`);

for (const ruled of [true, false]) {
  test.slow(`a loft on its side can be open underneath, ${ruled ? 'straight' : 'smooth'}`, () => {
    const solid = coverLoft({ ruled });
    const out = coverLoft({ ruled, hollow: { t: 2, open: ['-Z'] } });
    clean(out);
    assert.equal(out.pieces, 1);
    boxIs(out, solid.box);
    for (const y of [10, 45, 90]) {
      isWall(lastMetBy([-40, y, 0], [40, y, 0]), 2);
      isWall(lastMetBy([0, y, -40], [0, y, 40]), 1); // only the top
    }
    isWall(lastMetBy([0, -10, 0], [0, 110, 0]), 2);
  });
}

test.slow('a loft that widens all along opens over its whole length, on another axis and with an end open too', () => {
  const sections = [[0, soft(50, 30, 0)], [50, soft(56, 34, 0)], [100, soft(64, 44, 0)]];
  const out = coverLoft({ axis: '+X', hollow: { t: 2, open: ['-Y', '+X'] } }, sections);
  clean(out);
  for (const x of [10, 45, 90]) {
    isWall(lastMetBy([x, -40, 0], [x, 40, 0]), 1);
    isWall(lastMetBy([x, 0, -40], [x, 0, 40]), 2);
  }
  isWall(lastMetBy([-10, 0, 0], [110, 0, 0]), 1);
});

// The wall goes on around a dome, also underneath, and is a little thicker where that keeps its slopes thick enough.
const isDomeWall = (got, walls) => assert.ok(got > walls * 1.998 && got < walls * 2.25, `${got} for ${walls} walls`);
const mouseLoft = (more) => coverLoft({ ruled: false, ...more }, [[0, soft(50, 30, 8)], [50, soft(62, 38, 8)], [100, soft(46, 26, 8)]]);

for (const [name, dome, open] of [['two domes', { start: 12, end: 12 }, ['-Z']], ['one dome and an open end', { start: 12 }, ['-Z', '+Y']], ['one dome and a flat end', { end: 12 }, ['-Z']]]) {
  test.slow(`a smooth loft on its side can be open underneath with ${name}`, () => {
    const solid = mouseLoft({ dome });
    const out = mouseLoft({ dome, hollow: { t: 2, open } });
    clean(out);
    assert.equal(out.pieces, 1);
    boxIs(out, solid.box);
    for (const y of [5, 45, 90]) {
      isDomeWall(lastMetBy([-40, y, 0], [40, y, 0]), 2);
      isDomeWall(lastMetBy([0, y, -40], [0, y, 40]), 1); // only the top
    }
    isDomeWall(lastMetBy([0, -20, 0], [0, 120, 0]), open.length > 1 ? 1 : 2);
    const y = dome.start ? -3 : 103;
    const roofAndFloor = lastMetBy([0, y, -40], [0, y, 40]); // more than two walls, as it meets them at a slant
    assert.ok(roofAndFloor > 4 && roofAndFloor < 6, `${roofAndFloor}`);
  });
}

// Lying handles, mice and covers. Volumes are those of the space joined and cut the long way round, which took 9 s.
const longBody = [[0, soft(20, 16, 5)], [40, soft(30, 22, 7)], [90, soft(22, 16, 5)]];
const leaning = (low, high, h) => ({ kind: 'path', start: [-low / 2, -h / 2, 3], to: [[low / 2, -h / 2, 3], [high / 2, h / 2, 3], [-high / 2, h / 2, 3]] });
for (const [name, dome, volume, sections = longBody, open = ['-Z'], ruled = false] of [
  ['two domes', { start: 8, end: 10 }, 14257],
  ['one dome', { end: 10 }, 13741],
  ['straight sides', { start: 8, end: 10 }, 13386.5, longBody, ['-Z'], true],
  ['two opposite open sides', { start: 8, end: 10 }, 12301.3, longBody, ['-Z', '+Z']],
  ['walls that lean in', { start: 8, end: 10 }, 21732.2, [[0, leaning(40, 30, 20)], [60, leaning(46, 34, 24)], [100, leaning(36, 28, 18)]]],
]) {
  test.slow(`a lying body with a dome opens on a long side in under four seconds: ${name}`, (t) => {
    const from = process.cpuUsage();
    const out = domed({ axis: '+X', ruled, dome, hollow: { t: 2, open } }, sections);
    const { user, system } = process.cpuUsage(from);
    const took = (user + system) / 1e6;
    t.diagnostic(`${took.toFixed(2)} s of processor time`);
    clean(out);
    assert.equal(out.pieces, 1);
    near(out.volume, volume, 0.002);
    assert.ok(took < 4 * 1.5, `${took} s`); // the engine warms up in here too
  });
}

test('a straight body with two uneven domes opens on a side, but not at a dome', () => {
  const sections = [[0, soft(50, 30, 0)], [100, soft(50, 30, 0)]];
  const make = (open) => coverLoft({ dome: { start: 25, end: 6 }, hollow: { t: 2, open } }, sections);
  const out = make(['-Z']);
  clean(out);
  assert.ok(lastMetBy([0, 50, -40], [0, 50, 40]) < 3);
  assert.ok(lastMetBy([0, -5, -40], [0, -5, 40]) > 4);
  assert.deepEqual(make(['-Z', '+Y']).problems.map((p) => p.text), ['it was left solid: no flat face to open on that side']);
});

const ellipse = (w, h, c) => ({ kind: 'ellipse', w, h, c });
const bowlLoft = (more, sections = [[0, ellipse(20, 14)], [30, ellipse(40, 20)], [60, ellipse(24, 14)]]) => domed({ axis: '+X', ruled: false, ...more }, sections);

test('a loft of ellipses opens at its widest line, as a bowl with an even wall', () => {
  const solid = bowlLoft();
  const out = bowlLoft({ hollow: { t: 1.5, open: ['+Z'] } });
  clean(out);
  assert.equal(out.pieces, 1);
  assert.ok(out.volume > solid.volume * 0.1 && out.volume < solid.volume * 0.2, `${out.volume} of ${solid.volume}`);
  boxIs(out, [[0, solid.box[0][1], solid.box[0][2]], [60, solid.box[1][1], 0]]);
  near(lastMetBy([30, 0, -5], [30, 0, 30]), 0); // empty inside, and open above
  const wall = (from, to, walls) => { const got = lastMetBy(from, to); assert.ok(got > 1.5 * walls * 0.99 && got < 1.5 * walls * 1.25, `${got} for ${walls} walls`); };
  // The sections all move in by what the steepest slope needs, so the wall is a little thicker where nothing slants.
  wall([30, 0, -30], [30, 0, 30], 1);
  wall([30, -40, -1], [30, 40, -1], 2);
  wall([-10, 0, -2], [70, 0, -2], 2); // both ends are closed
});

for (const ruled of [true, false]) {
  test.slow(`lofts of circles and ellipses open on all four long sides, ${ruled ? 'straight' : 'smooth'}`, () => {
    const shapes = { circle: [30, 40, 34].map((d) => ({ kind: 'circle', d })), ellipse: [[30, 20], [40, 28], [34, 22]].map(([w, h]) => ellipse(w, h)) };
    for (const list of Object.values(shapes)) {
      const sections = list.map((shape, i) => [i * 30, shape]);
      const solid = bowlLoft({ ruled }, sections);
      for (const [open, k, way] of [['+Z', 2, 1], ['-Z', 2, -1], ['+Y', 1, 1], ['-Y', 1, -1]]) {
        const out = bowlLoft({ ruled, hollow: { t: 2, open: [open] } }, sections);
        clean(out);
        assert.equal(out.pieces, 1);
        assert.ok(out.volume < solid.volume * 0.2, `${open}: ${out.volume} of ${solid.volume}`);
        const want = structuredClone(solid.box);
        want[way > 0 ? 1 : 0][k] = 0;
        boxIs(out, want);
        const spot = (v) => [28, 0, 0].map((x, i) => (i === k ? v * way : x));
        near(lastMetBy(spot(-5), spot(40)), 0);
        const wall = lastMetBy(spot(-40), spot(40));
        assert.ok(wall > 1.98 && wall < 2.3, `${open}: ${wall}`);
      }
    }
  });
}

test.slow('a round loft on its side can open with soft edges', () => {
  const hollow = { t: 1.5, open: ['+Z'] };
  const [sharp, soft] = [0, 1].map((round) => bowlLoft({ ruled: true, hollow, round }));
  clean(soft);
  assert.ok(soft.volume < sharp.volume && soft.volume > sharp.volume * 0.95, `${soft.volume} of ${sharp.volume}`);
  near(soft.box[1][2] + 1, 1);
});

test.slow('a round loft on its side opens between domes', () => {
  const out = bowlLoft({ hollow: { t: 1.5, open: ['+Z'] }, dome: { start: 6, end: 6 } });
  clean(out);
  near(out.box[1][0] - out.box[0][0], 72);
  near(out.box[1][2] + 1, 1);
});

test.slow('a round loft on its side opens with an open end, or with a rim that rises', () => {
  const hollow = { t: 1.5, open: ['+Z'] };
  const spout = bowlLoft({ hollow: { t: 1.5, open: ['+Z', '+X'] } });
  clean(spout);
  near(lastMetBy([30, 0, -2], [70, 0, -2]), 0);
  for (const ruled of [true, false]) {
    const rising = bowlLoft({ ruled, hollow }, [[0, ellipse(20, 14)], [30, ellipse(40, 20, [0, 3])], [60, ellipse(24, 14, [0, 10])]]);
    clean(rising);
    near(rising.box[1][2], 10, 1e-3);
    near(lastMetBy([30, 0, -2], [30, 0, 30]), 0);
  }
});

test('a round loft that cannot open on its long sides stays solid and says why', () => {
  const circle = { kind: 'circle', d: 30 };
  for (const [open, sections, why] of [
    [['+Z', '-Z'], [[0, circle], [50, circle]], 'a loft with round sections cannot be open on two opposite sides'],
    [['+Z', '-Z'], [[0, circle], [50, soft(30, 30, 4)]], 'a loft with round sections cannot be open on two opposite sides'],
    [['-Z'], [[0, circle], [50, { kind: 'path', points: [[-25, 15], [0, -25], [25, 15]] }]], 'section 2 of the loft has no single level side to open next to the round ones; open an end, or cut the body open with a later step'],
  ]) {
    const out = bowlLoft({ ruled: true, hollow: { t: 2, open } }, sections);
    assert.deepEqual(out.problems.map((p) => p.text), [`it was left solid: ${why}`]);
    near(out.volume, bowlLoft({ ruled: true }, sections).volume);
  }
});

const roundToSquare = [[0, { kind: 'circle', d: 40 }], [50, soft(50, 40, 8)], [100, soft(40, 30, 8)]];

test('a loft from a round to a square section is hollow and open underneath along its whole length', () => {
  const make = (more) => coverLoft({ ruled: false, ...more }, roundToSquare);
  const solid = make();
  const from = process.cpuUsage();
  const out = make({ hollow: { t: 2, open: ['-Z'] } });
  const { user, system } = process.cpuUsage(from);
  assert.ok((user + system) / 1e6 < 15, `${(user + system) / 1e6} s`); // about 4, and more on a busy computer
  clean(out);
  assert.equal(out.pieces, 1);
  assert.ok(out.volume < solid.volume * 0.17, `${out.volume} of ${solid.volume}`);
  boxIs(out, [[solid.box[0][0], 0, -20], solid.box[1]]);
  const thin = (got, walls) => assert.ok(got > walls * 1.998 && got < walls * 2.15, `${got} for ${walls} walls`);
  for (const y of [3, 25, 45, 55, 75, 97]) {
    near(lastMetBy([0, y, -40], [0, y, 5]), 0); // open underneath
    thin(lastMetBy([0, y, 0], [0, y, 40]), 1);
    thin(lastMetBy([-40, y, 2.3], [40, y, 2.3]), 2); // at 2 one rod is lost on the surface
  }
  thin(lastMetBy([0, -10, 5], [0, 110, 5]), 2); // both ends are closed
  thin(lastMetBy([0, 90, -10], [0, 110, -10]), 1);
});

for (const ruled of [true, false]) {
  test.slow(`a loft from square to round and back opens on a long side, ${ruled ? 'straight' : 'smooth'}`, () => {
    // The last one has a waist, so its sides come nearer to the opening on the way.
    for (const [sections, open, ends] of [
      [[[0, soft(50, 36, 6)], [50, ellipse(56, 40)], [100, soft(44, 30, 6)]], ['-Z'], 2],
      [[[0, soft(60, 40, 0)], [50, ellipse(40, 30)], [100, soft(60, 40, 0)]], ['-Z', '+Y'], 1],
    ]) {
      const out = coverLoft({ ruled, hollow: { t: 2, open } }, sections);
      clean(out);
      assert.equal(out.pieces, 1);
      const wall = (got, walls) => assert.ok(got > walls * 1.998 && got < walls * 2.4, `${got} for ${walls} walls`);
      for (const y of [4, 30, 45, 55, 70, 96]) {
        near(lastMetBy([0, y, -40], [0, y, 5]), 0);
        wall(lastMetBy([0, y, 0], [0, y, 40]), 1);
        wall(lastMetBy([-40, y, 2], [40, y, 2]), 2);
      }
      wall(lastMetBy([0, -10, 5], [0, 110, 5]), ends);
    }
  });
}

test.slow('a loft of round and square sections opens on two sides that meet, with soft edges and between domes', () => {
  const hollow = { t: 2, open: ['-Z'] };
  const corner = coverLoft({ ruled: false, hollow: { t: 2, open: ['-Z', '+X'] } }, roundToSquare);
  clean(corner);
  assert.equal(corner.pieces, 1);
  for (const y of [10, 45, 55, 90]) near(lastMetBy([0, y, 0], [40, y, -40]), 0); // nothing is left between the two
  const [sharp, rounded] = [0, 1].map((round) => coverLoft({ ruled: false, hollow, round }, roundToSquare));
  clean(rounded);
  assert.ok(rounded.volume < sharp.volume && rounded.volume > sharp.volume * 0.95, `${rounded.volume} of ${sharp.volume}`);
  const between = coverLoft({ ruled: false, hollow, dome: { start: 10, end: 8 } }, roundToSquare);
  clean(between);
  near(between.box[1][1] - between.box[0][1], 118);
  for (const y of [10, 90]) near(lastMetBy([0, y, -40], [0, y, 5]), 0);
});

// Lofts whose sections are turned against each other: OpenCascade's shell fails on most of them, slowly.
const twisted = (list, more = {}) => ({ id: 'vase', type: 'loft', axis: 'Z', at: [0, 0, 0], sections: list.map(([h, shape, angle]) => ({ h, shape: { ...shape, angle } })), hollow: { t: 2, open: ['+Z'] }, ...more });
const softSquare = (w, r) => ({ kind: 'rect', w, h: w, r });
const smoothVase = twisted([50, 65, 50, 65].map((w, i) => [i * 40, softSquare(w, 8), i * 20]), { ruled: false });
for (const [name, f, volume, seconds] of [
  ['a smooth vase', smoothVase, 71866, 3],
  ['two squares at 45 degrees', twisted([[0, softSquare(50, 4), 0], [80, softSquare(50, 4), 45]]), 37212, 3],
  ['one that widens', twisted([[0, softSquare(40, 5), 0], [90, softSquare(70, 8), 30]]), 40067],
  ['a slot', twisted([0, 20, 40].map((angle, i) => [i * 40, { kind: 'slot', len: 60, w: 30 }, angle])), 26334],
  ['an oval', twisted([0, 30].map((angle, i) => [i * 80, { kind: 'ellipse', w: 60, h: 40 }, angle])), 27430],
]) {
  test.slow(`a twisted loft is hollow, with its wall in all places: ${name}`, (t) => {
    const from = process.cpuUsage();
    const out = kernel.build(part([f]));
    const { user, system } = process.cpuUsage(from);
    const took = (user + system) / 1e6;
    t.diagnostic(`${took.toFixed(2)} s of processor time`);
    clean(out);
    assert.equal(out.pieces, 1);
    near(out.volume, volume, 0.01);
    if (seconds) assert.ok(took < seconds * 1.5, `${took} s`); // the engine warms up in here too
  });
}

test('a loft whose wall takes up its small corners is hollow at the first try, without the shell', () => {
  const box = (w, h, r) => ({ kind: 'rect', w, h, r });
  const trapezoid = (k) => ({ kind: 'path', points: [[-30 * k, -20 * k], [30 * k, -20 * k], [20 * k, 25 * k], [-20 * k, 25 * k]], r: 2 });
  let [shells, lofts] = [0, 0];
  const { shell } = Solid.prototype; // inherited, so taking ours off brings it back
  Solid.prototype.shell = function (...args) { shells++; return shell.apply(this, args); };
  const { loftWith } = r.Sketch.prototype;
  r.Sketch.prototype.loftWith = function (...args) { lofts++; return loftWith.apply(this, args); };
  const made = (from, to) => {
    [shells, lofts] = [0, 0];
    const out = taperOf(from, to, { sections: [{ h: 0, shape: from }, { h: 30, shape: to }], hollow: { t: 2, open: ['+Z'] } });
    clean(out);
    return out.volume;
  };
  try {
    near(made(box(60, 40, 2), box(70, 50, 2)), 16948, 0.005);
    assert.deepEqual([shells, lofts], [0, 2]); // the body and the space inside
    near(made(trapezoid(1), trapezoid(1.2)), 16092, 0.005); // the shell leaves this one nearly solid
    assert.deepEqual([shells, lofts], [0, 2]);
    // Past the floor these corners are larger than the wall, so the shell does fit.
    near(made(box(60, 40, 2), box(70, 50, 8)), 16554, 0.001);
    assert.equal(shells, 1);
  } finally {
    r.Sketch.prototype.loftWith = loftWith;
    delete Solid.prototype.shell;
  }
});

test('a loft between two rectangles keeps its walls, and one without room stays solid', () => {
  const two = hollowLoft([[0, 60, 40], [20, 40, 30]], '-Z');
  clean(two);
  near(two.volume, 8812.1356);
  for (const list of [[[0, 40], [20, 30]], [[0, 60, 40], [10, 50, 35], [20, 30, 30]]]) {
    for (const open of ['-Z', '+Z']) {
      const out = hollowLoft(list, open, {}, 16);
      assert.deepEqual(out.problems.map((p) => p.text), ['it was left solid: a wall of 16 mm does not fit']);
      near(out.volume, kernel.build(part([loftOf(list)])).volume);
    }
  }
});

test('a rounded body can be hollow, with walls thinner or thicker than its radius', () => {
  const solid = kernel.build(part([block(40, 30, 20, { round: { r: 3, edges: [{ dir: 'Z' }, { face: '+Z' }] } })])).volume;
  for (const t of [1, 2, 3, 4]) {
    const out = kernel.build(part([block(40, 30, 20, { round: 3, hollow: { t, open: ['-Z'] } })]));
    clean(out);
    boxIs(out, [[-20, -15, 0], [20, 15, 20]]);
    const space = (40 - 2 * t) * (30 - 2 * t) * (20 - t);
    if (t >= 3) near(out.volume, solid - space);
    else assert.ok(out.volume > solid - space && out.volume < solid - space * 0.95, `wall ${t}: ${out.volume}`);
  }
});

// Bodies whose edges are rounded by more than their wall, which OpenCascade cannot shell.
const softTop = { curve: [[-40, 56], [20, 54], [80, 42]] };
const softArm = (round, ...r) => ({ type: 'extrude', axis: '+Y', both: true, depth: 36, round, shape: { kind: 'path', start: [-80, 30], to: [[-80, 45, ...r], softTop, [80, 30]] }, hollow: { t: 2, open: ['-Z'] } });
const mouse = { kind: 'path', start: [-50, 0], to: [{ curve: [[-40, 20], [0, 30]] }, { curve: [[40, 20], [50, 0]] }, { curve: [[40, -20], [0, -30]] }, { curve: [[-40, -20], [-50, 0]] }] };
const softBodies = {
  'an arm rounded by 4': [softArm(4), 30000],
  'an arm rounded by 6': [softArm(6), 30000],
  'an arm with a rounded corner': [softArm(3, 6), 30000],
  'an outline of four curves': [{ type: 'extrude', axis: '+Z', depth: 25, round: 4, shape: mouse, hollow: { t: 2, open: ['-Z'] } }, 25000],
  'a box open on two sides': [{ type: 'extrude', axis: '+Z', depth: 20, round: 2, shape: { kind: 'rect', w: 60, h: 20, r: 4 }, hollow: { t: 1.5, open: ['+Z', '-X'] } }, 6000],
};
for (const [name, [f, most]] of Object.entries(softBodies)) {
  const run = name.startsWith('a box') ? test : test.slow;
  run(`a body rounded by more than its wall is hollow: ${name}`, () => {
    const out = kernel.build(part([{ id: 'body', ...f }]));
    clean(out);
    assert.equal(out.pieces, 1);
    assert.ok(out.volume > most / 2 && out.volume < most, `${out.volume}`);
  });
}

// Boxes and other outlines with rounded upright corners, open on an upright side, so that the
// rounding goes on around the opening. `rods` run through walls of 2 mm: the axis, where, and how many walls.
const softSide = (shape, depth, r, open) => ({ id: 'body', type: 'extrude', axis: '+Z', depth, shape, round: { r }, hollow: { t: 2, open: [open] } });
const roundRect = (w, h, r) => ({ kind: 'rect', w, h, r });
const oneSoftEnd = { kind: 'path', start: [-40, -20], to: [[40, -20, 8], [40, 20], [-40, 20, 8]] };
for (const [name, f, back, rods] of [
  ['60x40, open at +X', softSide(roundRect(60, 40, 6), 60, 3, '+X'), 20, [['X', [-50, 0, 30], 1], ['Y', [0, -50, 30], 2], ['Y', [22, -50, 30], 2], ['Z', [0, 0, -10], 2], ['Z', [26, 0, -10], 2]]],
  ['90x60, open at -Y', softSide(roundRect(90, 60, 10), 25, 3, '-Y'), 30, [['X', [-50, 0, 12], 2], ['Y', [0, -50, 12], 1], ['Z', [0, 0, -10], 2], ['Z', [0, -26, -10], 2]]],
  ['120x80, open at -Y', softSide(roundRect(120, 80, 12), 40, 4, '-Y'), 40, [['X', [-80, 0, 20], 2], ['Y', [0, -50, 20], 1], ['Z', [0, 0, -10], 2], ['Z', [0, -36, -10], 2]]],
  ['one rounded and one sharp corner at the opening', softSide(oneSoftEnd, 30, 3, '+X'), 20, [['X', [-50, 0, 15], 1], ['Y', [0, -50, 15], 2], ['Z', [0, 0, -10], 2]]],
]) {
  test(`a body rounded all round by more than its wall is hollow and open on an upright side: ${name}`, (t) => {
    const from = process.cpuUsage();
    const out = kernel.build(part([f]));
    const { user, system } = process.cpuUsage(from);
    t.diagnostic(`${((user + system) / 1e6).toFixed(2)} s of processor time`);
    clean(out);
    assert.equal(out.pieces, 1);
    const rod = (axis, at) => kernel.build(part([f, { id: 'rod', type: 'cylinder', op: 'intersect', axis: `+${axis}`, at, d: 0.02, h: 200 }]));
    for (const [axis, at, walls] of rods) {
      const met = rod(axis, at).volume / (PI * 1e-4);
      assert.ok(Math.abs(met - walls * 2) < 0.02 * walls, `${axis} ${at}: ${met}`);
    }
    // 1 mm below the top, the edge at the back or side is in by what its radius says.
    const { r: rad } = f.round;
    near(rod('Y', [0, -50, f.depth - 1]).box[1][1], back - rad + Math.sqrt(rad ** 2 - (rad - 1) ** 2), 1e-3);
  });
}

// The same kind of body where the space inside cannot be rounded, so that no wall fits the whole rounding.
// Rounded by 4 mm, the space inside would take the same 2 mm as the smaller rounding, so that is not among these.
const softHousing = (w, h, r, round, open) => ({ id: 'body', type: 'extrude', axis: '+Z', depth: 60, shape: { kind: 'rect', w, h, r }, round: { r: round }, hollow: { t: 2, open } });
for (const [w, h, r, round, open] of [
  [60, 40, 6, 3, ['+X']], [60, 40, 6, 2.5, ['+X']], [60, 40, 3, 3, ['+X']], [90, 60, 10, 3, ['-Y']], [60, 40, 6, 3, ['+Z', '+X']],
]) {
  test.slow(`a body is hollow with a smaller rounding where the whole one does not fit: ${w}x${h} r${r}, round ${round}, open ${open}`, async (t) => {
    const fresh = await loadKernel(() => ({})); // a new one, because a step that stays the same is not built again
    const { fillet } = _3DShape.prototype;
    t.mock.method(_3DShape.prototype, 'fillet', function (rad, ...rest) {
      if (typeof rad === 'function' && this.edges.some((e) => rad(e) === round - 2)) throw new Error('no fillet');
      return fillet.call(this, rad, ...rest);
    });
    const f = softHousing(w, h, r, round, open);
    const out = fresh.build(part([f]));
    assert.deepEqual(out.problems.map((p) => p.text), [`rounded by 2 mm, because ${round} mm does not fit with a wall of 2 mm`]);
    assert.equal(out.pieces, 1);
    boxIs(out, [[-w / 2, -h / 2, 0], [w / 2, h / 2, 60]]);
    const sharp = fresh.build(part([{ ...f, round: undefined }]));
    clean(sharp);
    assert.ok(out.volume < sharp.volume && out.volume > sharp.volume * 0.95, `${out.volume} of ${sharp.volume}`);
    // Rods through the middle, along every axis, meet each wall that is not open.
    for (const [axis, at] of [['X', [-100, 0, 30]], ['Y', [0, -100, 30]], ['Z', [0, 0, -50]]]) {
      const met = fresh.build(part([f, { id: 'rod', type: 'cylinder', op: 'intersect', axis: `+${axis}`, at, d: 0.02, h: 200 }])).volume / (PI * 1e-4);
      near(met, 2 * (2 - open.filter((side) => side[1] === axis).length), 0.01);
    }
  });
}

test('a body whose wall fits no rounding at all is hollow with sharp edges', async (t) => {
  const fresh = await loadKernel(() => ({})); // a new one, because a step that stays the same is not built again
  const f = softHousing(60, 40, 6, 3, ['+X']);
  const { fillet } = _3DShape.prototype;
  let rounded = false;
  t.mock.method(_3DShape.prototype, 'fillet', function (...args) {
    if (rounded) throw new Error('no fillet');
    const out = fillet.apply(this, args);
    rounded = true;
    return out;
  });
  const out = fresh.build(part([f]));
  assert.equal(out.problems.length, 1);
  assert.match(out.problems[0].text, /^its edges were left sharp: /);
  near(out.volume, fresh.build(part([{ ...f, round: undefined }])).volume);
});

// Smooth bodies through several sections, with the volume they had when every wall was measured exactly.
const softSections = [[0, 60, 40, 8], [15, 68, 45, 10], [30, 68, 44, 10], [45, 54, 36, 8]];
const softLoft = (list, open) => ({ id: 'body', type: 'loft', ruled: false, round: 4, hollow: { t: 1.5, open }, sections: list.map(([h, w, d, r]) => ({ h, shape: { kind: 'rect', w, h: d, r } })) });
for (const [name, list, open, volume] of [
  ['four sections', softSections, '+Z', 16568.8],
  ['four sections, open below', softSections, '-Z', 16034.1],
  ['three sections', [[0, 60, 40, 8], [20, 68, 45, 10], [40, 54, 36, 8]], '+Z', 14951.8],
]) {
  test.slow(`a smooth rounded body is hollow without measuring its whole space: ${name}`, async () => {
    let looks = 0;
    const watched = await loadKernel((r) => ({ measureDistanceBetween: (a, b) => {
      if (a.faces.length > 1) looks++;
      return r.measureDistanceBetween(a, b);
    } }));
    const f = softLoft(list, open);
    const out = watched.build(part([f]));
    clean(out);
    near(out.volume, volume, 0.005);
    assert.equal(looks, 0);
    // Rods through both side walls, also near the rounded corners, and through the floor.
    const floor = open === '+Z' ? 0 : 40;
    for (const [axis, at, walls] of [['X', [-50, 0, 20], 2], ['X', [-50, 14, 20], 2], ['Y', [22, -50, 10], 2], ['Z', [0, 0, floor], 1], ['Z', [20, 10, floor], 1]]) {
      const met = watched.build(part([f, { id: 'rod', type: 'cylinder', op: 'intersect', axis: `+${axis}`, at, d: 0.02, h: axis === 'Z' ? 10 : 100 }])).volume / (PI * 1e-4);
      assert.ok(met > walls * 1.5 * 0.85 && met < walls * 1.5 * 1.5, `${axis} ${at}: ${met}`);
    }
  });
}

// Smooth bodies whose sections change kind, such as a bottle with a square body and a round neck, rounded by
// more than their wall. The volumes are what they had before, when each took far longer. `shells` is how often
// OpenCascade's slow shell may be tried: once for the body, and a rounded one only after that worked.
const mixedLoft = (secs, t, open, round = 3) => ({ id: 'body', type: 'loft', ruled: false, round, hollow: { t, open }, sections: secs.map(([h, shape]) => ({ h, shape })) });
const roundNeck = [[0, roundRect(60, 40, 12)], [80, roundRect(56, 36, 14)], [110, { kind: 'circle', d: 24 }]];
const slotBelow = [[0, { kind: 'slot', len: 50, w: 30 }], [50, roundRect(46, 30, 10)], [80, { kind: 'circle', d: 20 }]];
for (const [name, f, volume, shells] of [
  ['a bottle with a round neck', mixedLoft(roundNeck, 2, ['+Z']), 41156.7, 2],
  ['the same, open below', mixedLoft(roundNeck, 2, ['-Z']), 45443.1, 1],
  ['the same, closed all round', mixedLoft(roundNeck, 2, []), 49000.1, 1],
  ['a slot at the bottom', mixedLoft(slotBelow, 1.5, ['+Z']), 19487.4, 1],
]) {
  test.slow(`a smooth rounded body with sections of different kinds is hollow without trying twice: ${name}`, async (t) => {
    const fresh = await loadKernel(() => ({})); // a new one, because a step that stays the same is not built again
    const { mock: shell } = t.mock.method(_3DShape.prototype, 'shell');
    const { mock: cut } = t.mock.method(_3DShape.prototype, 'cut');
    const from = now();
    const out = fresh.build(part([f]));
    t.diagnostic(`${(minus(now(), from).processor / 1000).toFixed(2)} s of processor time`);
    clean(out);
    assert.equal(out.pieces, 1);
    near(out.volume, volume, 0.01);
    assert.ok(shell.callCount() <= shells, `${shell.callCount()} shells`);
    // Only the space inside is cut to its closed ends, never the body itself.
    const tried = cut.calls.map((call) => measureVolume(call.this));
    const whole = fresh.build(part([{ ...f, hollow: undefined }])).volume;
    assert.ok(tried.every((v) => v < whole * 0.97), `cut ${tried} of ${whole}`);
    // Rods through both side walls and through a closed bottom.
    const { t: wall, open } = f.hollow;
    for (const [axis, at, walls] of [['X', [-50, 0, 40], 2], ['Y', [0, -50, 40], 2], ...(open[0] === '-Z' ? [] : [['Z', [0, 0, -5], 1]])]) {
      const met = fresh.build(part([f, { id: 'rod', type: 'cylinder', op: 'intersect', axis: `+${axis}`, at, d: 0.02, h: axis === 'Z' ? 20 : 100 }])).volume / (PI * 1e-4);
      assert.ok(met > walls * wall * 0.99 && met < walls * wall * 1.5, `${axis} ${at}: ${met}`);
    }
  });
}

// Smooth bodies on their side, open underneath, such as a grip. Their closed ends have round corners, which lead a
// rounding on over the rim of the open side. So no more than the wall fits there, and that is known before it is tried.
const gripLoft = (secs, more) => ({ id: 'l', type: 'loft', axis: '+X', ruled: false, hollow: { t: 2, open: ['-Z'] }, sections: secs.map(([h, w, d, r]) => ({ h, shape: { kind: 'rect', w, h: d, r } })), ...more });
const threeGrip = [[0, 30, 20, 6], [50, 40, 30, 8], [110, 26, 16, 5]];
const fourGrip = [[0, 34, 24, 7], [35, 44, 32, 9], [80, 36, 26, 7], [120, 42, 30, 8]];
const notWider = [{ id: 'l', level: 'warning', text: 'rounded by 2 mm, because 3 mm does not fit with a wall of 2 mm' }];
for (const [name, secs, volume, size] of [['three sections', threeGrip, 21194, [110, 40, 30]], ['four sections', fourGrip, 27288, [120, 44.08, 32.03]]]) {
  test.slow(`a smooth grip that is open along its length is rounded in one go: ${name}`, async (t) => {
    // The engine gets compiled while it is first used, which is no part of what a grip takes.
    (await loadKernel(() => ({}))).build(part([gripLoft(secs.map(([h, ...rest]) => [h * 1.1, ...rest]), { round: 2 })]));
    for (const round of [2, 3]) {
      const fresh = await loadKernel(() => ({}));
      const { mock: fillet } = t.mock.method(_3DShape.prototype, 'fillet');
      const from = now();
      const out = fresh.build(part([gripLoft(secs, { round })]));
      const took = minus(now(), from).processor / 1000;
      const tries = fillet.callCount();
      fillet.restore();
      t.diagnostic(`round ${round}: ${took.toFixed(2)} s of processor time`);
      assert.deepEqual(out.problems, round > 2 ? notWider : []);
      assert.equal(out.pieces, 1);
      near(out.volume, volume, 0.01);
      out.box[1].forEach((v, k) => assert.ok(Math.abs(v - out.box[0][k] - size[k]) < 0.01, `box ${JSON.stringify(out.box)}`));
      assert.equal(tries, 1);
      assert.ok(took < 4, `${took} s`);
      // Rods through both side walls and through the top.
      for (const [axis, at, walls] of [['Y', [20, -50, 0], 2], ['Y', [60, -50, 0], 2], ['Z', [60, 0, 0], 1], ['X', [-5, 0, 0], 1]]) {
        const met = fresh.build(part([gripLoft(secs, { round }), { id: 'rod', type: 'cylinder', op: 'intersect', axis: `+${axis}`, at, d: 0.5, h: axis === 'Y' ? 100 : 50 }])).volume / (PI * 0.25 ** 2);
        assert.ok(met > walls * 2 * 0.99 && met < walls * 2 * 1.3, `${axis} ${at}: ${met}`);
      }
    }
  });
}

test.slow('a smooth grip with a level open side, or with sharp corners, keeps a rounding larger than its wall', () => {
  for (const secs of [[[0, 40, 24, 6], [50, 46, 24, 6], [100, 36, 24, 6]], [[0, 30, 20], [50, 40, 30], [110, 26, 16]]]) {
    const out = kernel.build(part([gripLoft(secs, { round: 3 })]));
    clean(out);
    assert.equal(out.pieces, 1);
    assert.ok(out.volume < kernel.build(part([gripLoft(secs, { round: 2 })])).volume);
  }
});

test('a smooth grip whose wall does not fit stays solid, with the rounding it has without a wall', () => {
  const f = gripLoft([[0, 12, 20, 5], [50, 14, 30, 5], [110, 10, 16, 4]], { round: 6, hollow: { t: 5.5, open: ['-Z'] } });
  const [out, solid] = [f, { ...f, hollow: undefined }].map((one) => kernel.build(part([one])));
  assert.deepEqual(out.problems.map((p) => p.text), [...solid.problems.map((p) => p.text), 'it was left solid: a wall of 5.5 mm does not fit']);
  near(out.volume, solid.volume, 0.01);
});

test('a smooth rounded body with sections of different kinds that cannot be hollow stays solid', () => {
  const out = kernel.build(part([mixedLoft(roundNeck, 13, ['+Z'])]));
  assert.deepEqual(out.problems.map((p) => p.text), ['it was left solid: a wall of 13 mm does not fit']);
});

test.slow('rounding a sleeve that is open at both ends changes nothing and is no problem', () => {
  const sleeve = (more) => kernel.build(part([{ id: 's', type: 'extrude', depth: 60, shape: { kind: 'ellipse', w: 40, h: 25 }, hollow: { t: 2, open: ['+Z', '-Z'] }, ...more }]));
  const sharp = sleeve();
  clean(sharp);
  for (const round of [1, { r: 1, edges: 'all' }]) {
    const out = sleeve({ round });
    clean(out);
    near(out.volume, sharp.volume);
  }
  for (const [round, why] of [[{ r: 1, edges: { x: 999 } }, 'no edge matches its "edges" selection'], [-1, 'radius must be more than 0']]) {
    const out = sleeve({ round });
    assert.deepEqual(out.problems, [{ id: 's', level: 'warning', text: `its edges were left sharp: ${why}` }]);
    near(out.volume, sharp.volume);
  }
});

// Lofts that are open at both ends, so that only the edges along their sides are left to round.
const square = { kind: 'rect', w: 60, h: 60, r: 8 };
const duct = (from, to, more = {}) => ({ id: 'l', type: 'loft', sections: [{ h: 0, shape: from }, { h: 80, shape: to }], hollow: { t: 2, open: ['+Z', '-Z'] }, ...more });

test('a loft from a square to a circle, open at both ends, has no edge left to round and is no problem', () => {
  const sharp = kernel.build(part([duct(square, { kind: 'circle', d: 30 })]));
  clean(sharp);
  const f = duct(square, { kind: 'circle', d: 30 }, { round: 2 });
  const out = kernel.build(part([f]));
  clean(out);
  near(out.volume, sharp.volume);
  boxIs(out, [[-30, -30, 0], [30, 30, 80]]);
  // Rods through two walls each, straight and across the corners. A wall leans, so a level rod meets a little more of it.
  // A much thinner rod along the seams is measured wrong.
  for (const z of [10, 40, 70]) {
    for (const deg of [0, 45, 90]) {
      const at = [-50 * Math.cos((deg * PI) / 180), -50 * Math.sin((deg * PI) / 180), z]; // it turns about its own start
      const rod = { id: 'rod', type: 'cylinder', op: 'intersect', axis: '+X', at, d: 0.5, h: 100, rot: { axis: 'Z', deg } };
      const met = kernel.build(part([f, rod])).volume / (PI * 0.25 ** 2);
      assert.ok(met > 2 * 2 * 0.99 && met < 2 * 2 * 1.12, `${deg} degrees at ${z}: ${met}`);
    }
  }
});

test.slow('a loft from a circle to a square or from a soft rectangle to an ellipse, open at both ends, is no problem', () => {
  for (const [from, to, round] of [[{ kind: 'circle', d: 30 }, square, 0.5], [{ kind: 'rect', w: 60, h: 40, r: 8 }, { kind: 'ellipse', w: 40, h: 30 }, 2]]) {
    const out = kernel.build(part([duct(from, to, { round })]));
    clean(out);
    near(out.volume, kernel.build(part([duct(from, to)])).volume);
  }
});

test('a loft between rectangles, open at both ends, is rounded along its corners only', () => {
  const [from, to] = [{ kind: 'rect', w: 60, h: 40 }, { kind: 'rect', w: 40, h: 30 }];
  const sharp = kernel.build(part([duct(from, to)]));
  const out = kernel.build(part([duct(from, to, { round: 2 })]));
  clean(out);
  assert.ok(out.volume < sharp.volume * 0.995 && out.volume > sharp.volume * 0.97, `${out.volume} of ${sharp.volume}`);
  boxIs(out, [[-30, -20, 0], [30, 20, 80]]); // the rims are still sharp
  const soft = [{ ...from, r: 8 }, { ...to, r: 5 }];
  const smooth = kernel.build(part([duct(...soft, { round: 2 })]));
  clean(smooth);
  near(smooth.volume, kernel.build(part([duct(...soft)])).volume);
});

test.slow('faint creases do not keep the sharp corners of a loft from being rounded', () => {
  // Two corners are rounded already, the other two are sharp.
  const half = { kind: 'path', start: [-30, -30], to: [[30, -30], [30, 22], { arc: [22, 30], via: [27.657, 27.657] }, [-22, 30], { arc: [-30, 22], via: [-27.657, 27.657] }] };
  const make = (more) => kernel.build(part([duct(half, { kind: 'circle', d: 30 }, more)]));
  const sharp = make();
  clean(sharp);
  const out = make({ round: 2 });
  clean(out);
  assert.ok(out.volume < sharp.volume - 20 && out.volume > sharp.volume * 0.98, `${out.volume} of ${sharp.volume}`);
});

test.slow('a wall is measured against the radius that was really used', () => {
  // 16 mm does not fit and becomes 8 mm, 40 mm becomes 10 mm.
  for (const [round, used] of [[16, 8], [40, 10]]) {
    const solid = kernel.build(part([block(40, 30, 20, { round: { r: used, edges: [{ dir: 'Z' }, { face: '+Z' }] } })])).volume;
    for (const t of [2, 8]) {
      const make = (r) => kernel.build(part([block(40, 30, 20, { round: r, hollow: { t, open: ['-Z'] } })]));
      const out = make(round);
      assert.deepEqual(out.problems.map((p) => p.text), [`rounded by ${used} mm, because ${round} mm does not fit`]);
      near(out.volume, make(used).volume);
      assert.ok(out.volume < solid - 1, `round ${round}, wall ${t}: ${out.volume} of ${solid}`);
    }
  }
});

test('a slanted underside can be opened, as on a stapler arm', () => {
  const shape = { kind: 'path', start: [0, 10], to: [[60, 0], [60, 20], [0, 30]] };
  const out = kernel.build(part([{ id: 'arm', type: 'extrude', axis: '+Y', both: true, depth: 20, shape, hollow: { t: 2, open: ['-Z'] } }]));
  clean(out);
  const top = 2 * Math.hypot(1, 1 / 6); // 2 mm square to the slope, measured upright
  near(out.volume, 60 * 20 * 20 - 56 * 16 * (20 - top));
  // Rounded by as much as the wall is thick.
  const arm = { id: 'arm', type: 'extrude', axis: '+Y', both: true, depth: 20, shape, round: 2 };
  const soft = kernel.build(part([{ ...arm, hollow: { t: 2, open: ['-Z'] } }]));
  clean(soft);
  assert.ok(soft.volume < out.volume && soft.volume > out.volume * 0.95, `${soft.volume} of ${out.volume}`);
});

// An arm whose arched top is one smooth curve, without a flat face on that side.
const splineTopFrom = (start, ...to) => ({ id: 'arm', type: 'extrude', axis: '+Y', both: true, depth: 40, shape: { kind: 'path', start, to: [...to, { curve: [[40, 24], [-20, 30], [-80, 26]] }] } });
const splineTopArm = splineTopFrom([-80, 0], [80, 0], [80, 12]);

test('a side that is one smooth curve can be opened, with hollow and with a shell', () => {
  const wall = { t: 2, open: ['+Z'] };
  const solid = kernel.build(part([splineTopArm]));
  for (const steps of [[{ ...splineTopArm, hollow: wall }], [splineTopArm, { id: 's', type: 'shell', ...wall }]]) {
    const out = kernel.build(part(steps));
    clean(out);
    assert.equal(out.pieces, 1);
    boxIs(out, solid.box);
    // Rods through the hollow arm: both long walls, both ends, and only the floor.
    for (const [axis, at, met] of [['+Y', [0, -30, 10], 4], ['+X', [-90, 0, 8], 4], ['+Z', [0, 0, -5], 2], ['+Z', [-70, 0, -5], 2]]) {
      const rod = { id: 'rod', type: 'cylinder', op: 'intersect', axis, at, d: 0.02, h: 200 };
      near(kernel.build(part([...steps, rod])).volume, met * PI * 0.01 ** 2, 0.01);
    }
  }
});

test.slow('a curved side opens downwards, on a turned arm and between leaning ends too', () => {
  const hollow = { t: 2, open: ['+Z'] };
  const want = kernel.build(part([{ ...splineTopArm, hollow }])).volume;
  const turned = { ...splineTopArm, rot: { axis: 'Y', deg: 180 } };
  const out = kernel.build(part([turned, { id: 's', type: 'shell', t: 2, open: ['-Z'] }]));
  clean(out);
  near(out.volume, want);
  for (const x of [70, 90]) {
    const leaning = { ...splineTopFrom([-x, 0], [x, 0], [80, 12]), hollow };
    clean(kernel.build(part([leaning])));
    const rod = { id: 'rod', type: 'cylinder', op: 'intersect', axis: '+X', at: [-100, 0, 6], d: 0.02, h: 200 };
    const level = 2 * (Math.hypot(1, 10 / 12) + Math.hypot(1, 10 / 26)); // 2 mm square to each slope
    near(kernel.build(part([leaning, rod])).volume, level * PI * 0.01 ** 2, 0.01);
  }
});

test.slow('a curved side opens on an arm with a second outline, and on one with a hole through it', () => {
  const hollow = { t: 2, open: ['+Z'] };
  const within = { axis: '+Z', shape: { kind: 'path', start: [-90, -20], to: [[90, -12], [90, 12], [-90, 20]] } };
  const holes = [{ kind: 'circle', d: 6, c: [30, 10] }];
  const pierced = { ...splineTopArm, shape: { ...splineTopArm.shape, holes } };
  const slope = Math.hypot(1, 8 / 180); // 2 mm square to the sides of the second outline
  for (const [f, met] of [[{ ...splineTopArm, within }, 4 * slope], [pierced, 4]]) {
    const solid = kernel.build(part([f]));
    for (const steps of [[{ ...f, hollow }], [f, { id: 's', type: 'shell', ...hollow }]]) {
      const out = kernel.build(part(steps));
      clean(out);
      assert.equal(out.pieces, 1);
      assert.ok(out.volume < solid.volume * 0.3, `${out.volume} of ${solid.volume}`);
      const rod = { id: 'rod', type: 'cylinder', op: 'intersect', axis: '+Y', at: [0, -30, 10], d: 0.02, h: 60 };
      near(kernel.build(part([...steps, rod])).volume, met * PI * 0.01 ** 2, 0.01);
    }
  }
});

test('a wall that does not fit behind a curved side leaves the body solid', () => {
  const out = kernel.build(part([{ ...splineTopArm, hollow: { t: 21, open: ['+Z'] } }]));
  assert.deepEqual(out.problems.map((p) => p.text), ['it was left solid: a wall of 21 mm does not fit']);
  near(out.volume, kernel.build(part([splineTopArm])).volume);
});

// Arms lying along X, 36 mm deep along Y, that open downwards. `corners` are the
// centres of the rounded lower ones, with the way out from there in degrees.
const armOf = (shape, more = {}) => ({ id: 'arm', type: 'extrude', axis: '+Y', depth: 36, shape, ...more });
const outline = (start, ...to) => ({ kind: 'path', start, to });
const mainArm = outline([-85, 28], [-83, 52], [83, 40], [86, 28, 4]);
const right = { at: [85 - Math.sqrt(153) / 3, 18, 32], deg: 45 };
const left = { at: [-85 + (8 + 4 * Math.sqrt(580)) / 24, 18, 32], deg: 135 };
const roundedArms = {
  'one lower corner': { f: armOf(mainArm), r: 4, corners: [right] },
  'a curved top': { f: armOf(outline([-85, 28], [-83, 45], { arc: [83, 40], via: [0, 60] }, [86, 28, 4])), r: 4, corners: [right] },
  'both lower corners': { f: armOf(outline([-85, 28, 4], [-83, 52], [83, 40], [86, 28, 4])), r: 4, corners: [left, right] },
  'both lower corners under a smooth curved top': { f: armOf(outline([-85, 28, 4], [-83, 52], { curve: [[-40, 58], [20, 56], [83, 40]] }, [86, 28, 4])), r: 4, corners: [left, right] },
  'rounded edges as well': { f: armOf(mainArm, { round: 1 }), r: 4, corners: [right] },
  'a rounded rectangle': { f: armOf({ kind: 'rect', w: 60, h: 30, r: 5 }), r: 5, corners: [{ at: [25, 18, -10], deg: 45 }, { at: [-25, 18, -10], deg: 135 }] },
};

for (const [name, { f, r, corners }] of Object.entries(roundedArms)) {
  test(`a body with a rounded corner on its open side can be hollow: ${name}`, () => {
    const hollow = { t: 2, open: ['-Z'] };
    const solid = kernel.build(part([f]));
    const out = kernel.build(part([{ ...f, hollow }]));
    clean(out);
    assert.equal(out.pieces, 1);
    if (!f.round) boxIs(out, solid.box); // the rim of a hollow body is not rounded
    assert.ok(out.volume < solid.volume * 0.3, `${out.volume} of ${solid.volume}`);
    // What a thin rod meets on its way through is the wall, or two of them.
    const rod = (more) => {
      const met = kernel.build(part([{ ...f, hollow }, { id: 'rod', type: 'cylinder', op: 'intersect', d: 0.02, ...more }]));
      assert.ok(met.problems.every((p) => p.id === null), JSON.stringify(met.problems));
      return { ...met, solid: met.volume / (PI * 0.01 ** 2) };
    };
    const [x, , z] = corners[0].at;
    near(rod({ axis: '+Y', at: [0, -1, z + 2], h: 38 }).solid, 4, 0.01);
    near(rod({ axis: '+Y', at: [x, -1, z + 2], h: 38 }).solid, 4, 0.01);
    for (const { at, deg } of corners) {
      for (const turn of [-20, 0, 20, 40]) {
        const way = deg < 90 ? deg + turn : deg - turn;
        const met = rod({ axis: '+X', at, h: 10, rot: { axis: 'Y', deg: way } });
        near(met.solid, 2, 0.01);
        near(at[2] - met.box[0][2], r * Math.sin((way * PI) / 180), 0.01);
      }
    }
  });
}

// Curved shells that open along their length. The first is the arm of a stapler, with two flat sides underneath.
const longArm = outline([-77.52, 41.99], [19.04, 23.46], [73.95, 20.06, 3], [80.07, 26.52, 4], [74.97, 36.55], { curve: [[54.06, 43.52], [20.06, 51], [-14.96, 55.93], [-49.98, 58.14], [-74.97, 58.99, 4]] });
const handleShell = outline([-50, -6], [30, -10], [62, -4, 5], [66, 12, 6], [50, 22], { curve: [[30, 27], [5, 24], [-20, 27], [-46, 20, 5]] });
for (const [name, f, volume] of [
  ['two flat sides', { axis: '+Y', both: true, depth: 34, shape: longArm, hollow: { t: 2, open: ['-Z'] }, round: 2.5 }, 24933.7],
  ['the long side of a handle', { axis: '+Z', depth: 26, shape: handleShell, hollow: { t: 1.6, open: ['-Y'] }, round: 3 }, 16667.96],
  ['the end of a handle', { axis: '+Z', depth: 26, shape: handleShell, hollow: { t: 1.6, open: ['-X'] }, round: 3 }, 19522.52],
  ['a handle with a thick wall and sharp edges', { axis: '+X', depth: 26, shape: handleShell, hollow: { t: 4, open: ['-Z'] } }, 39377.1],
]) {
  test(`a curved shell is hollow without the shell of OpenCascade, open on ${name}`, () => {
    let shells = 0;
    const { shell } = Solid.prototype; // inherited, so taking ours off brings it back
    Solid.prototype.shell = function (...args) { shells++; return shell.apply(this, args); };
    try {
      const out = kernel.build(part([{ id: 'arm', type: 'extrude', ...f }]));
      clean(out);
      assert.equal(out.pieces, 1);
      near(out.volume, volume); // what that shell gives
      assert.equal(shells, 0);
    } finally {
      delete Solid.prototype.shell;
    }
  });
}

test('a curved shell is open across the bend between two flat sides, with its whole wall on both sides of it', async () => {
  // Cutting out all of the space is slow: only its ways out are, and the rest is sewn on.
  let most = 0;
  const watched = await loadKernel((all) => ({ getOC: () => new Proxy(all.getOC(), {
    get: (oc, name) => (name !== 'BRepAlgoAPI_Cut' ? oc[name] : function cut() {
      const cutter = new oc[name]();
      const { SetTools } = cutter;
      return Object.assign(cutter, { SetTools(list) {
        most = Math.max(most, r.cast(list.First()).faces.length);
        SetTools.call(cutter, list);
      } });
    }),
  }) }));
  const f = { id: 'arm', type: 'extrude', axis: '+Y', both: true, depth: 34, shape: longArm, hollow: { t: 2, open: ['-Z'] }, round: 2.5 };
  clean(watched.build(part([f]), { later: true }));
  assert.ok(most > 0 && most < 20, `a cut with a body of ${most} faces`);
  for (const x of [10, 18.5, 19.5, 30]) {
    const met = (axis, at) => kernel.build(part([f, { id: 'rod', type: 'cylinder', op: 'intersect', axis, at, d: 0.02, h: 100 }])).volume / (PI * 0.01 ** 2);
    near(met('+Y', [x, -50, 35]), 4, 0.01); // both sides
    const top = met('+Z', [x, 0, 0]);
    assert.ok(top > 1.99 && top < 2.2, `${top} mm on top at ${x}, and nothing below`);
  }
});

test('the wall of a curved shell is even, and gone only on its open side', () => {
  const f = { id: 'arm', type: 'extrude', axis: '+Z', depth: 26, shape: handleShell, hollow: { t: 1.6, open: ['-Y'] }, round: 3 };
  // Rods through both lids, and one that comes in at the open side.
  for (const x of [-35, 0, 45]) {
    const rod = { id: 'rod', type: 'cylinder', op: 'intersect', axis: '+Z', at: [x, 6, -5], d: 0.02, h: 100 };
    near(kernel.build(part([f, rod])).volume, 3.2 * PI * 0.01 ** 2, 0.01);
  }
  const rod = { id: 'rod', type: 'cylinder', op: 'intersect', axis: '+Y', at: [5, -30, 13], d: 0.02, h: 100 };
  const wall = kernel.build(part([f, rod])).volume / (PI * 0.01 ** 2);
  assert.ok(wall > 1.6 - 0.01 && wall < 1.75, `${wall} mm across the curved side, and nothing on the open one`);
  // The rounded rim along the second flat side is no bend between the two, so it is not opened and the lids keep their wall.
  const lids = { id: 'rod', type: 'cylinder', op: 'intersect', axis: '+Z', at: [45, -5.69, -5], d: 0.02, h: 100 };
  assert.ok(kernel.build(part([f, lids])).volume > 3.2 * PI * 0.01 ** 2);
});

test('a rounded corner on the open side does not let through a wall that is too thick', () => {
  const nearlyHalfRound = { kind: 'rect', w: 30, h: 60, r: 15 };
  for (const [shape, t] of [[mainArm, 18], [mainArm, 20], [mainArm, 40], [roundedArms['a rounded rectangle'].f.shape, 18], [nearlyHalfRound, 2]]) {
    const out = kernel.build(part([armOf(shape, { hollow: { t, open: ['-Z'] } })]));
    assert.deepEqual(out.problems.map((p) => p.text), [`it was left solid: a wall of ${t} mm does not fit`]);
    near(out.volume, kernel.build(part([armOf(shape)])).volume);
  }
});

test('a thick wall that still fits beside a rounded corner on the open side is made', () => {
  const f = armOf(mainArm, { hollow: { t: 13, open: ['-Z'] } });
  clean(kernel.build(part([f])));
  // Both long sides, and the top, which slopes by 12 mm over 166.
  for (const [axis, at, met] of [['+Y', [-50, -1, 30], 26], ['+Z', [-50, 18, 0], 13 * Math.hypot(1, 12 / 166)]]) {
    const rod = { id: 'rod', type: 'cylinder', op: 'intersect', axis, at, d: 0.02, h: 100 };
    near(kernel.build(part([f, rod])).volume, met * PI * 0.01 ** 2, 0.01);
  }
});

// Remote controls and cases for glasses: the flat side on top runs smoothly into round sides, without an edge.
const slotBody = (more = {}) => ({ id: 'case', type: 'extrude', axis: '+X', depth: 60, shape: { kind: 'slot', len: 40, w: 20 }, ...more });
const freeEnd = outline([-10, 10], [10, 10], { curve: [[17, 7], [20, 0], [17, -7], [10, -10]], smooth: true }, [-10, -10], { arc: [-10, 10], via: [-20, 0] });

for (const [name, open, more] of [
  ['along X, open on top', '+Z', {}],
  ['along Y, open underneath', '-Z', { axis: '+Y' }],
  ['with a free curve on one side', '+Z', { shape: freeEnd }],
]) {
  test(`a body whose open flat side runs smoothly into round sides can be hollow: ${name}`, () => {
    const f = slotBody(more);
    const solid = kernel.build(part([f]));
    const hollow = { t: 2, open: [open] };
    const [along, across] = f.axis === '+X' ? [0, 1] : [1, 0];
    const at = (k, from, middle) => [0, 1, 2].map((i) => (i === k ? from : i === along ? middle : 0));
    for (const steps of [[{ ...f, hollow }], [f, { id: 's', type: 'shell', ...hollow }]]) {
      const out = kernel.build(part(steps));
      clean(out);
      assert.equal(out.pieces, 1);
      boxIs(out, solid.box);
      assert.ok(out.volume < solid.volume * 0.4, `${out.volume} of ${solid.volume}`);
      // Rods through both ends, both round sides, and only the closed flat side.
      for (const [k, middle, met] of [[along, 0, 4], [across, 30, 4], [2, 30, 2]]) {
        const rod = { id: 'rod', type: 'cylinder', op: 'intersect', axis: `+${'XYZ'[k]}`, at: at(k, -50, middle), d: 0.02, h: 200 };
        near(kernel.build(part([...steps, rod])).volume, met * PI * 0.01 ** 2, 0.03);
      }
    }
  });
}

test('a slot-shaped body stays solid when its wall is too thick or would close the open side', () => {
  for (const [t, shape] of [[11, { kind: 'slot', len: 40, w: 20 }], [2, { kind: 'slot', len: 23, w: 20 }]]) {
    const out = kernel.build(part([slotBody({ shape, hollow: { t, open: ['+Z'] } })]));
    assert.deepEqual(out.problems.map((p) => p.text), [`it was left solid: a wall of ${t} mm does not fit`]);
    near(out.volume, kernel.build(part([slotBody({ shape })])).volume);
  }
});

test('the wall of a curved body is checked without measuring its faces, and one too thick is still found', async () => {
  let measured = 0;
  const watched = await loadKernel((r) => ({ measureDistanceBetween: (...a) => { measured++; return r.measureDistanceBetween(...a); } }));
  const vase = (waist, hollow) => ({
    id: 'v', type: 'revolve', hollow, profile: { start: [0, 0], to: [[20, 0], { curve: [[waist, 30], [20, 60]] }, [0, 60]] },
  });
  const make = (f) => watched.build(part([f]));
  const hollow = { t: 2, open: ['+Z'] };
  const out = make(vase(10, hollow));
  clean(out);
  assert.equal(measured, 0);
  assert.ok(out.volume < make(vase(10)).volume * 0.4, `${out.volume}`);
  const arm = watched.build(part([armOf(outline([-85, 28], [-83, 52], { curve: [[-60, 58], [0, 60], [50, 54], [83, 40]] }, [86, 28]), { hollow: { t: 2, open: ['-Z'] } })]));
  clean(arm);
  near(arm.volume, 31935.7566);
  assert.equal(measured, 0);
  // It fits at both ends, but not at the waist.
  const thick = make(vase(4, { ...hollow, t: 5 }));
  assert.deepEqual(thick.problems.map((p) => p.level), ['warning']);
  assert.match(thick.problems[0].text, /left solid/);
  near(thick.volume, make(vase(4)).volume);
});

test('the wall of a hollow body that opens on a smooth curve is checked in one go, and a thin spot is not let through', async () => {
  const f = { ...splineTopArm, hollow: { t: 2, open: ['+Z'] } };
  // `move` shifts the space inside towards a wall just before it is measured.
  const make = async (move) => {
    let looks = 0;
    const watched = await loadKernel((r) => ({ measureDistanceBetween: (a, b) => {
      if (!a.faces.length) return r.measureDistanceBetween(a, b); // a point, to find the open side
      looks++;
      return r.measureDistanceBetween(a, b.clone().translate(move));
    } }));
    return { ...watched.build(part([f])), looks };
  };
  const out = await make([0, 0, 0]);
  clean(out);
  assert.ok(out.looks > 0 && out.looks <= 2, `${out.looks}`); // once for each way to hollow it, not for each face
  for (const move of [[0, 0, -0.1], [0, 0.1, 0], [0, -0.1, 0]]) {
    const thin = await make(move);
    assert.equal(thin.problems.length, 1, `moved ${move}`);
    assert.match(thin.problems[0].text, /^it was left solid/);
  }
});

test.slow('the wall of a soft, curved body is checked without measuring it whole, and a thin one is not let through', async (t) => {
  let whole = 0;
  const watch = (r) => ({ measureDistanceBetween: (a, b) => {
    if (a.faces.length > 1) whole++;
    return r.measureDistanceBetween(a, b);
  } });
  const f = { ...splineTopArm, round: 3, hollow: { t: 2, open: ['-Z'] } };
  const { fillet } = _3DShape.prototype;
  // `move` shifts the rounded space inside towards a wall once its rounding is accepted, just before it is taken out and checked.
  const make = async (move) => {
    const watched = await loadKernel(watch); // a new one, because a step that stays the same is not built again
    let body = null;
    let space = null;
    const rounds = t.mock.method(_3DShape.prototype, 'fillet', function (...args) {
      body ??= measureVolume(this);
      const out = fillet.apply(this, args);
      if (!space && measureVolume(this) < body * 0.95) {
        space = out;
        const { faces } = out;
        let reads = 0;
        // The first look at its faces is for the rounding, the next one for the wall.
        Object.defineProperty(out, 'faces', { get: () => {
          if (++reads === 1) return faces;
          if (reads === 2) {
            const oc = r.getOC();
            const shift = new oc.gp_Trsf();
            shift.SetTranslation(new oc.gp_Vec(...move));
            out.wrapped.Move(new oc.TopLoc_Location(shift), false);
          }
          return Object.getOwnPropertyDescriptor(Shape.prototype, 'faces').get.call(out);
        } });
      }
      return out;
    });
    const out = watched.build(part([f]), { later: true });
    rounds.mock.restore();
    assert.ok(space);
    return out;
  };
  clean(await make([0, 0, 0]));
  clean(await make([0, 0.1, 0])); // its thinnest corner, 1.87 mm before, still has more than 1.7 mm
  assert.equal(whole, 0);
  for (const move of [[0, 0.4, 0], [0, 0, 0.4], [0, 3, 0]]) {
    const { problems } = await make(move);
    assert.deepEqual(problems.map((p) => p.text), ['rounded by 2 mm, because 3 mm does not fit with a wall of 2 mm'], `moved ${move}`);
  }
});

test('hollow on a cut is reported and the cut still made', () => {
  const out = kernel.build(part([block(40, 30, 10), { id: 'c', type: 'cylinder', op: 'cut', d: 10, h: 10, hollow: { t: 1, open: ['+Z'] } }]));
  assert.deepEqual(out.problems.map((p) => [p.id, p.level]), [['c', 'warning']]);
  near(out.volume, 12000 - PI * 250);
});

// An arched arm seen from the side, and its outline from above: 24 wide at the back, `tip` at the front.
const archedArm = (more = {}) => ({ id: 'arm', type: 'extrude', axis: '+Y', both: true, depth: 30, shape: { kind: 'path', start: [0, 0], to: [[100, 0], [100, 10], { arc: [0, 14], via: [50, 24] }] }, ...more });
const fromAbove = { axis: '+Z', shape: { kind: 'path', start: [0, -12], to: [[100, '-tip/2'], [100, 'tip/2'], [0, 12]] } };
const tip = (value) => ({ tip: { value, unit: 'mm' } });

test('an extrude takes its outline from two sides, and its walls follow both', () => {
  const hollow = { t: 2, open: ['-Z'] };
  const above = { ...fromAbove, id: 'above', type: 'extrude', op: 'intersect', at: [0, 0, -50], depth: 100 };
  const solid = kernel.build(part([archedArm({ within: fromAbove })], tip(14)));
  clean(solid);
  near(solid.volume, kernel.build(part([archedArm(), above], tip(14))).volume);
  const out = kernel.build(part([archedArm({ within: fromAbove, hollow })], tip(14)));
  clean(out);
  boxIs(out, solid.box);
  const after = kernel.build(part([archedArm(), above, { id: 'thin', type: 'shell', ...hollow }], tip(14)));
  clean(after);
  near(out.volume, after.volume);
  // A thin rod straight across meets both side walls, and one along the arm both end walls.
  const met = (axis, at) => kernel.build(part([archedArm({ within: fromAbove, hollow }), { id: 'rod', type: 'cylinder', op: 'intersect', axis, at, d: 0.02, h: 200 }], tip(14))).volume / (PI * 1e-4);
  near(met('+Y', [50, -100, 5]), 2 * 2 * Math.hypot(1, 0.05), 0.01);
  near(met('+X', [-50, 0, 5]), 4, 0.01);
});

// A body drawn from the side and from above, with both outlines ending at the same place.
const sameEnds = (more = {}) => ({
  id: 'body', type: 'extrude', axis: '+Y', both: true, depth: 40,
  shape: { kind: 'path', start: [-80, 0], to: [[80, 0], [80, 18], { curve: [[40, 27], [0, 30], [-40, 26], [-80, 18]] }] },
  within: { axis: '+Z', shape: { kind: 'path', start: [-80, -15], to: [{ curve: [[0, -20], [80, -12]] }, [80, 12], { curve: [[0, 20], [-80, 15]] }] } },
  ...more,
});
const boxy = { kind: 'rect', w: 160, h: 30 };
// How much of a rod right through the body is in its walls.
const metBy = (f, axis, at) => kernel.build(part([f, { id: 'rod', type: 'cylinder', op: 'intersect', axis, at, d: 0.2, h: 200 }])).volume / (PI * 0.01);

for (const [name, more, floor] of [['a curved side', {}, 0], ['a curved side with round', { round: 1 }, 0], ['a rounded rect', { shape: boxy, round: 3 }, -15]]) {
  test.slow(`a body whose two outlines end at the same place gets hollow: ${name}`, () => {
    const solid = kernel.build(part([sameEnds(more)]));
    const f = sameEnds({ ...more, hollow: { t: 2, open: ['-Z'] } });
    const out = kernel.build(part([f]));
    clean(out);
    assert.equal(out.pieces, 1);
    boxIs(out, solid.box);
    assert.ok(out.volume < solid.volume * 0.25, `${out.volume} of ${solid.volume}`);
    near(metBy(f, '+X', [-100, 0, floor + 8]), 4, 0.01);
    near(metBy(f, '+Z', [0, 0, floor - 20]), 2, 0.01);
    near(metBy(f, '+Y', [5, -100, floor + 8]), 4, 0.01);
  });
}

test.slow('a body whose two outlines end together or apart opens at that end, on any axis', () => {
  const rect = (w, h) => ({ kind: 'rect', w, h });
  // Along X the first outline is 60 long and the second `long`; the open end has no lid left.
  for (const long of [60, 59, 63]) {
    const f = { id: 'b', type: 'extrude', axis: '+Y', both: true, depth: 30, shape: rect(60, 20), within: { axis: '+Z', shape: rect(long, 24) } };
    const length = Math.min(60, long);
    for (const [open, space] of [['+X', (length - 2) * 20 * 16], ['+Y', (length - 4) * 22 * 16], ['-Z', (length - 4) * 20 * 18]]) {
      const out = kernel.build(part([{ ...f, hollow: { t: 2, open: [open] } }]));
      clean(out);
      near(out.volume, length * 24 * 20 - space);
    }
  }
  const above = { axis: '+Z', shape: { kind: 'path', start: [-20, -80], to: [[20, -80], { curve: [[17, 0], [20, 80]] }, [-20, 80], { curve: [[-17, 0], [-20, -80]] }] } };
  const alongY = sameEnds({ axis: '+X', within: above, hollow: { t: 2, open: ['+Y'] } });
  clean(kernel.build(part([alongY])));
  near(metBy(alongY, '+Y', [0, -100, 8]), 2, 0.01);
});

test.slow('a wall too thick for a body from two outlines leaves it solid', () => {
  const out = kernel.build(part([sameEnds({ hollow: { t: 21, open: ['-Z'] } })]));
  assert.equal(out.problems.length, 1);
  assert.match(out.problems[0].text, /^it was left solid/);
  near(out.volume, kernel.build(part([sameEnds()])).volume);
});

test('changing a size used only in "within" rebuilds the step', () => {
  const steps = [archedArm({ within: fromAbove })];
  const narrow = kernel.build(part(steps, tip(8)));
  const wide = kernel.build(part(steps, tip(20)));
  clean(wide);
  assert.ok(wide.volume > narrow.volume * 1.1, `${narrow.volume} and ${wide.volume}`);
});

test('"within" works along every axis, can be moved, and goes before round, rot and repeat', () => {
  const square = { kind: 'rect', w: 8, h: 8 };
  for (const [axis, at, want] of [
    ['+Z', [15, 0, 500], [[11, -4, 0], [19, 4, 6]]], ['-Z', [15, 0, 0], [[11, -4, 0], [19, 4, 6]]],
    ['+Y', [15, 0, 0], [[11, -10, 0], [19, 10, 4]]], ['-X', [0, 5, 0], [[-20, 1, 0], [20, 9, 4]]],
    ['+Z', undefined, [[-4, -4, 0], [4, 4, 6]]],
  ]) {
    const out = kernel.build(part([block(40, 20, 6, { within: { axis, at, shape: square } })]));
    clean(out);
    boxIs(out, want);
  }
  const within = { shape: { kind: 'rect', w: 30, h: 12 } };
  const round = { r: 2, edges: { dir: 'Z' } };
  const out = kernel.build(part([block(40, 20, 6, { within, round, rot: { axis: '+Z', deg: 90 }, repeat: { linear: { count: 2, step: [50, 0, 0] } } })]));
  near(out.volume, 2 * 6 * (30 * 12 - (4 - PI) * 4));
  boxIs(out, [[-6, -15, 0], [56, 15, 6]]);
});

// A body whose two outlines end in the same point, where it thins out to nothing.
const ring = (...points) => ({ kind: 'path', start: points[0], to: [{ curve: [...points.slice(1), points[0]] }] });
const spots = [[0, -29], [35, -21], [50, 0], [35, 21], [0, 29], [-35, 21], [-50, 0], [-35, -21]];
const shellOf = (shape, more = {}) => kernel.build(part([{
  id: 'base', type: 'extrude', axis: '+Y', both: true, depth: 60, within: { axis: '+Z', shape }, ...more,
  shape: { kind: 'path', start: [-50, 0], to: [[50, 0], { curve: [[40, 25], [0, 36], [-50, 12]] }] },
}]));
const fromTop = {
  'an ellipse': { kind: 'ellipse', w: 100, h: 58 },
  'a closed curve': ring(...spots),
  'a closed curve that starts at the thin end': ring(...spots.slice(2), ...spots.slice(0, 2)),
};
for (const [name, shape] of Object.entries(fromTop)) {
  test.slow(`a body with ${name} as "within" is rounded, also when it is hollow`, () => {
    const sharp = shellOf(shape);
    clean(sharp);
    for (const round of [1, 3]) {
      const out = shellOf(shape, { round });
      clean(out);
      assert.equal(out.pieces, 1);
      assert.ok(out.volume < sharp.volume - 50 && out.volume > sharp.volume * 0.98, `${out.volume} of ${sharp.volume}`);
      // Only the thin end gets shorter.
      out.box.flat().forEach((v, i) => assert.ok(Math.abs(v - sharp.box.flat()[i]) < (i === 3 ? round : 0.01), `box ${JSON.stringify(out.box)}`));
    }
    const thin = shellOf(shape, { round: 3, hollow: { t: 2, open: ['-Z'] } });
    clean(thin);
    assert.ok(thin.volume > 0 && thin.volume < sharp.volume * 0.2, `${thin.volume}`);
  });
}

// Solid bodies whose two outlines cross, where rounding every edge in one go gives a faulty solid.
const path = (start, ...to) => ({ kind: 'path', start, to });
const mouseAbove = path([-60, -24], { curve: [[0, -30], [60, -18]] }, [60, 18], { curve: [[0, 30], [-60, 24]] }, [-60, -24]);
const crossing = {
  'a computer mouse': [path([-60, 0], [60, 0], [60, 14], { curve: [[30, 34], [-20, 38], [-60, 18]] }), mouseAbove],
  'a grip with a hollow back': [
    path([-50, 0], [50, 0], [50, 22], { curve: [[10, 16], [-20, 26], [-50, 20]] }),
    path([-50, -14], { curve: [[-10, -20], [20, -13], [50, -17]] }, [50, 17], { curve: [[20, 13], [-10, 20], [-50, 14]] }, [-50, -14]),
  ],
  'a handle curved below too': [path([-60, -8], { curve: [[0, -16], [60, -6]] }, [60, 8], { curve: [[0, 18], [-60, 10]] }, [-60, -8]), mouseAbove],
};
for (const [name, [shape, above]] of Object.entries(crossing)) {
  test.slow(`a solid body from two curved outlines is rounded all round: ${name}`, () => {
    const make = (more) => kernel.build(part([{ id: 'a', type: 'extrude', axis: '+Y', both: true, depth: 60, shape, within: { axis: '+Z', shape: above }, ...more }]));
    const sharp = make();
    const taken = [2, 5].map((round) => {
      const out = make({ round });
      clean(out);
      assert.equal(out.pieces, 1);
      boxIs(out, sharp.box);
      return sharp.volume - out.volume;
    });
    assert.ok(taken[0] > 0 && taken[1] < sharp.volume * 0.05, `${taken} of ${sharp.volume}`);
    // What goes at an edge grows with the square of the radius.
    near(taken[1] / taken[0], 6.25, 0.1);
  });
}

test('one closed curve runs on smoothly where it closes, unless it has a corner there', () => {
  const area = (shape) => kernel.build(part([{ id: 'a', type: 'extrude', axis: '+Z', depth: 1, shape }])).volume;
  const around = Array.from({ length: 8 }, (_, i) => [20 * Math.cos(i * PI / 4), 20 * Math.sin(i * PI / 4)]);
  near(area(ring(...around)), PI * 400, 0.002);
  const oval = ring([0, -29], [35, -21], [50, 0], [35, 21], [0, 29], [-35, 21], [-50, 0], [-35, -21]);
  const block = { id: 'a', type: 'extrude', axis: '+Z', depth: 10, shape: oval };
  const whole = kernel.build(part([block]));
  // It can be cut anywhere across.
  for (const x of [-30, 0, 30]) {
    const half = (side) => kernel.build(part([block, { id: 'c', type: 'extrude', op: 'cut', axis: '+Z', at: [x + side * 100, 0, -1], depth: 20, shape: { kind: 'rect', w: 200, h: 200 } }]));
    const sides = [half(1), half(-1)];
    sides.forEach(clean);
    near(sides[0].volume + sides[1].volume, whole.volume);
  }
  const soft = kernel.build(part([{ ...block, round: 2 }]));
  clean(soft);
  assert.ok(soft.volume < whole.volume - 100);
});

// Outlines of one closed curve with a corner where it closes. Replicad takes the leaf to run the other way round.
const cornered = {
  drop: ring([0, 45], [-18, 5], [-20, -15], [0, -32], [20, -15], [18, 5]),
  leaf: ring([40, 0], [10, 22], [-25, 15], [-38, 0], [-25, -15], [10, -22]),
};
for (const [name, shape] of Object.entries(cornered)) {
  const make = (more) => kernel.build(part([{ id: 'a', type: 'extrude', axis: '+Z', depth: 25, shape, ...more }]));
  const measured = () => {
    const solid = make();
    const around = kernel.body().faces.find((face) => face.geomType === 'PLANE').outerWire().length;
    return { solid, floor: solid.volume / 25, around };
  };

  test(`a ${name} drawn as one closed curve can be hollow, and a band`, () => {
    const { solid, floor, around } = measured();
    for (const t of [1, 2]) {
      const out = make({ hollow: { t, open: ['+Z'] } });
      clean(out);
      boxIs(out, solid.box);
      near(out.volume, around * t * (25 - t) + floor * t, 0.05);
    }
    const band = make({ shape: { ...shape, band: { w: 1.2 } } });
    clean(band);
    boxIs(band, solid.box);
    near(band.volume, around * 1.2 * 25, 0.05);
  });

  test(`a hollow plate has a full wall around a hole shaped like a ${name}`, () => {
    const { floor, around } = measured();
    const out = make({ shape: { kind: 'rect', w: 120, h: 120, holes: [shape] }, hollow: { t: 2, open: ['+Z'] } });
    clean(out);
    // On the outside of a curve that turns once all round, the wall is longer by the arc of its middle.
    near(out.volume, (120 ** 2 - floor) * 2 + (120 ** 2 - 116 ** 2 + around * 2 + PI * 4) * 23, 1e-3);
  });

  test(`a wall or band too wide for a ${name} is refused in plain words`, () => {
    const thick = make({ hollow: { t: 40, open: ['+Z'] } });
    assert.deepEqual(thick.problems.map((p) => p.text), ['it was left solid: a wall of 40 mm does not fit']);
    const wide = make({ shape: { ...shape, band: { w: 40 } } });
    assert.deepEqual(wide.problems.map((p) => p.text), ['a band of 40 mm does not fit inside this outline']);
  });
}

test('a "within" that misses, cannot be drawn or is on another step is reported', () => {
  const shape = { kind: 'rect', w: 8, h: 8 };
  const said = (...steps) => kernel.build(part(steps)).problems.map((p) => [p.id, p.level, p.text]);
  assert.deepEqual(said(block(40, 20, 6), block(40, 20, 6, { id: 'far', within: { at: [100, 0, 0], shape } })),
    [['far', 'error', 'it leaves nothing: its "within" outline does not overlap its own outline']]);
  assert.deepEqual(said(block(40, 20, 6), block(40, 20, 6, { id: 'bare', within: {} })),
    [['bare', 'error', 'its "within" outline cannot be drawn: has no "shape"']]);
  const cut = kernel.build(part([block(40, 20, 6), block(10, 10, 6, { id: 'cut', op: 'cut', within: { shape } })]));
  near(cut.volume, 40 * 20 * 6 - 600);
  assert.deepEqual(cut.problems, [{ id: 'cut', level: 'warning', text: '"within" was left out: it only works when adding an extrude' }]);
});

test('changing the wall a hollow uses rebuilds the step', () => {
  const p = part([plate, cover({ hollow: { t: 'wall', open: ['-Z'] } })], { wall: { value: 2, unit: 'mm' } });
  near(kernel.build(p).volume, 6000 + walls(2));
  p.params.wall.value = 3;
  near(kernel.build(p).volume, 6000 + walls(3));
});

// A hollow arm, open underneath, with its inside from z = 28 to z = 50.
const openArm = { id: 'arm', type: 'extrude', axis: '+Y', both: true, depth: 36, shape: { kind: 'path', start: [-85, 28], to: [[-83, 52], [83, 52], [83, 28]] }, hollow: { t: 2, open: ['-Z'] } };
const blade = (top, more = {}, low = 30) => ({ id: 'blade', type: 'extrude', axis: '+Y', both: true, depth: 3, shape: { kind: 'path', start: [-70, low], to: [[-70, top], [70, top], [70, low]] }, ...more });
const pin = (d, more = {}) => ({ id: 'pin', type: 'cylinder', axis: '+Y', at: [0, -25, 40], d, h: 50, ...more });
const pokesOut = (steps, id = 'blade', body = 'arm') => {
  const out = kernel.build(part(steps));
  const groups = [id, body].map((name) => steps.find((f) => f.id === name).group ?? '');
  const through = groups[0] !== groups[1] && { through: groups };
  assert.deepEqual(out.problems.filter((p) => p.id), [{ id, level: 'warning', text: `"${id}" sticks out through the wall of "${body}"`, ...through }]);
};
const staysIn = (steps) => assert.deepEqual(kernel.build(part(steps)).problems.filter((p) => p.id), []);

test.slow('a part inside that comes out through the wall around it is reported', () => {
  pokesOut([openArm, blade(58)]);
  pokesOut([blade(58), openArm]);
  pokesOut([openArm, blade(58, { group: 'magazine' })]);
  pokesOut([{ ...openArm, group: 'lid' }, blade(58)]);
  pokesOut([openArm, blade(58, {}, 20)]); // also hangs out of the open side
  pokesOut([openArm, pin(4)], 'pin');
  pokesOut([openArm, { id: 'coil', type: 'spring', at: [0, 0, 30], d: 10, wire: 1, h: 30, turns: 8 }], 'coil');
  pokesOut([{ ...openArm, round: 3 }, blade(58)]);
});

test('the checks can be left for later, and then say the same', async () => {
  const p = part([openArm, blade(58)]);
  const now = (await loadKernel()).build(p);
  const k = await loadKernel();
  assert.deepEqual(look(k), []);
  const { problems, volume } = k.build(p, { later: true });
  assert.equal(volume, now.volume);
  assert.deepEqual(problems.filter((w) => w.id), []);
  assert.deepEqual(look(k), now.problems.filter((w) => w.id));
  assert.equal(look(k).length, 1);
  k.build(p, { forFile: true });
  assert.deepEqual(look(k), []);
});

test('a part that fits, or leaves where it is meant to, is not reported', () => {
  staysIn([openArm, blade(48)]);
  staysIn([openArm, blade(48, { group: 'magazine' }, 10)]); // through the open side
  staysIn([openArm, blade(50)]); // touches the top
  staysIn([openArm, blade(51, {}, 10)]); // sinks into the top
  staysIn([openArm, blade(48, { depth: 34 }, 10)]); // sinks into both sides and leaves through the open one
  staysIn([openArm, block(200, 60, 29)]); // the arm's rim is sunk into its base
  staysIn([openArm, { ...block(20, 20, 10), at: [0, 0, 50] }]); // only from the outside
});

test('a part that goes through an opening made for it is not reported', () => {
  const drill = { id: 'h', type: 'hole', axis: '+Y', at: [0, -18, 40], d: 4 };
  staysIn([openArm, drill, pin(4)]);
  staysIn([openArm, drill, pin(3.6, { group: 'pin' })]);
  staysIn([openArm, blade(58), { id: 'trim', type: 'extrude', op: 'cut', at: [0, 0, 52], depth: 20, shape: { kind: 'rect', w: 200, h: 60 } }]);
  const slot = { id: 'slot', type: 'extrude', op: 'cut', at: [0, 0, 45], depth: 20, shape: { kind: 'rect', w: 142, h: 4 } };
  staysIn([openArm, slot, blade(58)]);
  pokesOut([openArm, { ...slot, shape: { kind: 'rect', w: 100, h: 4 } }, blade(58)]);
});

test('copies and turned bodies are compared where they end up', () => {
  const box = { ...block(30, 30, 20), id: 'box', hollow: { t: 2, open: ['-Z'] } };
  const post = (at) => ({ id: 'post', type: 'cylinder', at, d: 6, h: 20 });
  const row = { ...box, repeat: { linear: { count: 3, step: [50, 0, 0] } } };
  pokesOut([row, post([100, 0, 5])], 'post', 'box');
  staysIn([row, post([75, 0, 5])]);
  const turned = { ...box, rot: { axis: 'X', deg: 180 } }; // from z = -20 to 0, open at the top
  staysIn([turned, post([0, 0, -15])]);
  pokesOut([turned, post([0, 0, -25])], 'post', 'box');
  // Of two hollow bodies only the smaller one is inside.
  pokesOut([box, { ...block(10, 10, 20), id: 'tray', at: [0, 0, 5], hollow: { t: 1, open: ['+Z'] } }], 'tray', 'box');
});

test('a step that clearly comes out through a curved wall, or clearly stays inside, is told without exact measuring', async (t) => {
  let looks = 0;
  const watched = await loadKernel((r) => ({ measureDistanceBetween: (...a) => (looks++, r.measureDistanceBetween(...a)) }));
  const [cuts, meets] = ['cut', 'intersect'].map((how) => t.mock.method(_3DShape.prototype, how).mock);
  const found = (body, at, shape, ...more) => {
    watched.build(part([body, { id: 'step', type: 'extrude', at, depth: 10, shape }, ...more]), { later: true });
    looks = 0;
    [cuts, meets].forEach((mock) => mock.resetCalls());
    const texts = look(watched).filter((p) => p.id).map((p) => p.text);
    assert.deepEqual([looks, meets.callCount()], [0, 0]);
    // Only the rim of an open side may take a cut or two.
    assert.ok(cuts.callCount() <= 1, `${cuts.callCount()} cuts`);
    return texts;
  };
  const egg = { id: 'egg', type: 'sphere', size: [60, 45, 30], at: [0, 0, 15], hollow: { t: 2, open: ['+Z'] } };
  const tube = { id: 'egg', type: 'extrude', depth: 30, shape: { kind: 'ellipse', w: 60, h: 40 }, hollow: { t: 2, open: ['+Z'] } };
  const out = ['"step" sticks out through the wall of "egg"'];
  assert.deepEqual(found(egg, [0, 0, 3], { kind: 'ellipse', w: 44, h: 30 }), out);
  assert.deepEqual(found(egg, [0, 0, 3], { kind: 'circle', d: 30 }), out);
  assert.deepEqual(found(egg, [0, 0, 3], { kind: 'rect', w: 30, h: 20 }), out);
  assert.deepEqual(found(egg, [0, 0, 3], { kind: 'ellipse', w: 30, h: 20 }), []);
  assert.deepEqual(found(tube, [0, 0, 8], { kind: 'rect', w: 70, h: 8 }), out);
  assert.deepEqual(found(tube, [0, 0, 8], { kind: 'rect', w: 40, h: 8 }), []);
});

test.slow('a hollow spout on a hollow round body is told without exact comparing, whether it ends in the wall or comes through', (t) => {
  const [cuts, meets] = ['cut', 'intersect'].map((how) => t.mock.method(_3DShape.prototype, how).mock);
  const c = (d) => ({ kind: 'circle', d });
  const egg = { id: 'egg', type: 'sphere', at: [0, 0, 45], size: [120, 120, 90], hollow: { t: 3, open: [] } };
  const can = { id: 'egg', type: 'cylinder', d: 120, h: 90, hollow: { t: 3, open: [] } };
  const found = (body, path, d) => {
    const spout = { id: 'spout', type: 'sweep', path, sections: [{ t: 0, shape: c(d) }, { t: 1, shape: c(12) }], hollow: { t: 2, open: ['+Z', '-X'] } };
    clean(kernel.build(part([body, spout]), { later: true }));
    [cuts, meets].forEach((mock) => mock.resetCalls());
    const texts = look(kernel).map((p) => p.text);
    assert.deepEqual([cuts.callCount(), meets.callCount()], [0, 0]);
    return texts;
  };
  const out = ['"spout" sticks out through the wall of "egg"'];
  for (const body of [egg, can]) {
    assert.deepEqual(found(body, [[58.2, 0, 45], [75, 0, 47], [90, 0, 85]], 14), []);
    assert.deepEqual(found(body, [[50, 0, 40], [75, 0, 55], [90, 0, 85]], 24), out); // its end reaches 7 mm into the space
    assert.deepEqual(found(body, [[-85, 0, 40], [0, 0, 45], [75, 0, 55], [90, 0, 85]], 24), out); // also through the far wall
  }
});

const JUST = 52.1; // so little out of the arm that only the exact shapes tell

test.slow('a hollow case and its lid that only face each other are told apart without exact comparing', (t) => {
  const meets = t.mock.method(_3DShape.prototype, 'intersect').mock;
  const hollow = { t: 2, open: [] };
  const rect = { kind: 'rect', w: 200, h: 200 };
  const egg = { type: 'sphere', size: [60, 30, 46], hollow };
  const loft = { type: 'loft', at: [0, 0, -23], sections: [[0, 40, 24, 6], [46, 60, 34, 8]].map(([h, w, d, r]) => ({ h, shape: { kind: 'rect', w, h: d, r } })), hollow };
  const box = { type: 'extrude', at: [0, 0, -23], depth: 46, shape: { kind: 'rect', w: 60, h: 30, r: 6 }, round: 4, hollow };
  const halves = (body, low, turned = {}) => [
    { ...body, id: 'case' }, { id: 'top', type: 'extrude', op: 'cut', at: [0, 0, 8], depth: 40, shape: rect, ...turned },
    { ...body, id: 'lid', group: 'lid' }, { id: 'under', type: 'extrude', op: 'cut', group: 'lid', axis: '-Z', at: [0, 0, low], depth: 60, shape: rect, ...turned },
  ];
  const found = (steps) => {
    clean(kernel.build(part(steps), { later: true }));
    meets.resetCalls();
    const start = process.cpuUsage();
    const texts = look(kernel).map((p) => p.text);
    const { user, system } = process.cpuUsage(start);
    assert.ok(user + system < 3e6, `${(user + system) / 1e6} s`);
    return texts;
  };
  const slanted = { rot: { axis: 'Y', deg: 20 } };
  for (const steps of [halves(egg, 8.2), halves(egg, 8), halves(egg, 8.2, slanted), halves(loft, 8.2), halves(box, 8.2)]) {
    assert.deepEqual(found(steps), []);
    assert.equal(meets.callCount(), 0);
  }
  const poking = { id: 'blade', type: 'extrude', group: 'blade', axis: '+X', at: [20, 0, -10], depth: 30, shape: { kind: 'rect', w: 2, h: 8 } };
  for (const body of [egg, box]) assert.deepEqual(found([...halves(body, 8.2), poking]), ['"blade" sticks out through the wall of "case"']);
  // A lid that reaches 3 mm into the case is still told.
  assert.match(found(halves(box, 5)).join(), /^"lid" and the fixed body run through each other by about 3 mm along Z/);
});

test.slow('many keys in a solid body take hardly longer to check than to cut with it once', (t) => {
  const used = (from) => Object.values(process.cpuUsage(from)).reduce((a, b) => a + b);
  const { intersect } = _3DShape.prototype;
  let cutting = 0;
  t.mock.method(_3DShape.prototype, 'intersect', function (...a) {
    const start = process.cpuUsage();
    try {
      return intersect.apply(this, a);
    } finally {
      cutting += used(start);
    }
  });
  const body = { id: 'body', type: 'extrude', depth: 20, shape: { kind: 'rect', w: 120, h: 200, r: 10 }, round: 3 };
  const at = Array.from({ length: 30 }, (_, i) => [(i % 5 - 2) * 20, (Math.floor(i / 5) - 2.5) * 30, 17]);
  const keys = { id: 'keys', type: 'extrude', group: 'keys', at, depth: 6, shape: { kind: 'rect', w: 8, h: 8, r: 2 }, round: 1 };
  clean(kernel.build(part([body, keys]), { later: true }));
  cutting = 0;
  const start = process.cpuUsage();
  const texts = look(kernel).map((p) => p.text);
  const rest = used(start) - cutting;
  assert.match(texts[0], /^"keys" and the fixed body run through each other by about 3 mm along Z/);
  assert.ok(cutting > 0);
  assert.ok(rest < 1.5e6, `${rest / 1e6} s`);
});

test('looking for parts that poke out costs nothing without a hollow step or a change', async () => {
  let looks = 0;
  const watched = await loadKernel((r) => ({ measureDistanceBetween: (...a) => (looks++, r.measureDistanceBetween(...a)) }));
  watched.build(part([{ ...openArm, hollow: undefined }, blade(JUST)]));
  assert.equal(looks, 0);
  const p = { ...part([openArm, blade(JUST, { group: 'magazine' }), HIDDEN_STEP]), joints: [{ id: 'j', group: 'magazine', axis: '-Y', at: [-80, 0, 30], min: 0, max: 90, now: 0 }] };
  watched.build(p);
  assert.ok(looks > 0);
  looks = 0;
  for (const now of [0, 30, 90]) {
    p.joints[0].now = now;
    assert.equal(watched.build(p).problems.length, 1);
  }
  // A step further on leaves what is known about these two alone.
  p.features.push({ id: 'far', type: 'sphere', group: 'far', at: [0, 0, 200], d: 5 });
  assert.equal(watched.build(p, { ghosts: ['blade'] }).problems.length, 1);
  assert.equal(looks, 0);
});

test('a build can leave the look for parts that stick out to a check of its own', async () => {
  let looks = 0;
  const counted = (r) => ({ measureDistanceBetween: (...a) => (looks++, r.measureDistanceBetween(...a)) });
  const [first, whole] = [await loadKernel(counted), await loadKernel()];
  assert.deepEqual(look(first), []);
  const p = part([openArm, blade(JUST), channel({ at: [0, 60, 0] }), lying({ at: [-30, 60, 6] })]);
  const out = first.build(p, { later: true });
  const before = looks;
  const all = whole.build(p);
  const found = all.problems;
  assert.deepEqual(found.map((x) => x.id), ['blade', 'coil', null]);
  clean(out);
  assert.deepEqual([out.triangles.length, out.volume, out.box], [all.triangles.length, all.volume, all.box]);
  assert.deepEqual(look(first), found);
  assert.ok(looks > before, 'only the check looks');
  first.build(part([openArm, blade(48)]), { later: true });
  assert.deepEqual(look(first).filter((x) => x.id), []);
});

test('a check that is cut short keeps what it and the ones before it worked out', async () => {
  const measured = [];
  const counted = (r) => ({ measureDistanceBetween: (a, b) => {
    measured.push(a.boundingBox.center[0]);
    return r.measureDistanceBetween(a, b);
  } });
  const k = await loadKernel(counted);
  // Each in a group of its own, so that only the look for parts that stick out measures them.
  const post = (id, x) => ({ id, type: 'cylinder', group: id, at: [x, 0, 30], d: 6, h: JUST - 30 });
  const spring = [channel({ at: [0, 60, 0] }), lying({ at: [-30, 60, 6] })];
  const seen = () => [...new Set(measured.splice(0).map(Math.round))];
  const built = (steps) => {
    const out = k.build(part(steps), { later: true });
    measured.length = 0; // a build may measure too
    return out;
  };
  const steps = [openArm, post('a', -60), post('b', -20)];
  built(steps);
  assert.deepEqual(look(k).map((p) => p.id), ['a', 'b']);
  // The first look also measures the arm, to work out the space inside it. The later ones must not do that again.
  assert.deepEqual(seen().slice(-2), [-60, -20]);

  steps.push(post('c', 20), post('d', 60), ...spring);
  built(steps);
  assert.equal(k.check().next().done, false);
  assert.deepEqual(seen(), [20], 'it pauses after the first pair that is new');

  steps[4] = post('d', 50);
  const out = built(steps);
  assert.deepEqual(out.problems.filter((p) => p.id), []);
  assert.deepEqual(look(k).map((p) => p.id), ['a', 'b', 'c', 'd', 'coil', null]); // the spring floats free
  assert.deepEqual(seen(), [50, 0], 'only the changed step is compared, and the group with the spring counted');
});

test('a whole wall is never trimmed to look at the parts next to it', async () => {
  let rows = 0; // holes that are cut in one go, as the two drilled here are
  const watched = await loadKernel((r) => ({ makeCompound: (list) => (rows += list.every((s) => s instanceof _3DShape), r.makeCompound(list)) }));
  const arm = [openArm, { id: 'h', type: 'hole', axis: '+Y', at: [[-60, -18, 40], [60, -18, 40]], d: 4 }];
  const post = (id, x, z = 30) => ({ id, type: 'cylinder', group: id, at: [x, 0, z], d: 6, h: JUST - 30 });
  const looks = (...posts) => {
    rows = 0;
    const out = watched.build(part([...arm, ...posts]));
    return [out.problems.filter((p) => p.id).map((p) => p.text), rows];
  };
  const text = (id) => `"${id}" sticks out through the wall of "arm"`;
  assert.deepEqual(looks(post('far', 0, 200)), [[], 1]); // only the arm itself was drilled
  assert.deepEqual(looks(post('a', -30), post('b', 0), post('c', 30)), [['a', 'b', 'c'].map(text), 0]); // the arm is kept
});

test('a part that is only inside or only outside a wall is ruled out before anything is measured', async () => {
  let measured = 0;
  const watched = await loadKernel((r) => ({ measureDistanceBetween: (...a) => (measured++, r.measureDistanceBetween(...a)) }));
  const post = (id, x, z, h) => ({ id, type: 'cylinder', group: id, at: [x, 0, z], d: 6, h });
  const looks = (...posts) => {
    watched.build(part([openArm, HIDDEN_STEP, ...posts]), { later: true });
    measured = 0;
    return [look(watched).map((p) => p.text), measured > 0];
  };
  assert.deepEqual(looks(post('inside', -30, 30, 15), post('below', 0, 10, 35), post('on_top', 30, 52, 20)), [[], false]);
  assert.deepEqual(looks(post('through', 0, 30, JUST - 30)), [['"through" sticks out through the wall of "arm"'], true]);
});

test('the space inside a hollow body is not cut out of it to look for parts that stick out', async (t) => {
  const { mock } = t.mock.method(_3DShape.prototype, 'cut');
  const k = await loadKernel();
  const curved = { kind: 'path', start: [-30, 0], to: [[30, 0], [30, 15], { curve: [[10, 28], [-15, 30], [-30, 14]] }] };
  const box = { ...block(60, 40, 30), id: 'box', hollow: { t: 2, open: ['-Z'] } };
  const arch = { ...box, axis: '+Y', both: true, depth: 40, shape: curved };
  // Bars that end so little outside, or in the wall, that only the exact shapes tell.
  const bar = (x, y, l) => ({ id: 'bar', type: 'cylinder', axis: '+Y', group: 'bar', at: [x, y, 10], d: 4, h: l });
  const found = (body, x, y = 0) => [20.1, 20].map((l) => {
    k.build(part([body, bar(x, y, l)]), { later: true });
    mock.resetCalls();
    const said = look(k).filter((p) => p.id).map((p) => p.text);
    assert.ok(mock.callCount() <= 1, `${mock.callCount()} cuts`); // the rim, once
    return said.length;
  });
  const row = { linear: { count: 3, step: [80, 0, 0] } };
  for (const body of [box, { ...box, round: 3 }, { ...box, round: 1.5 }, { ...box, hollow: { t: 2, open: [] } }, arch, { ...arch, round: 2.5 }]) {
    assert.deepEqual(found(body, 0), [1, 0]);
  }
  assert.deepEqual(found({ ...box, repeat: row }, 160), [1, 0]);
  assert.deepEqual(found({ ...arch, at: [[0, 0, 0], [0, 100, 0]], rot: { axis: 'Z', deg: 180 }, repeat: { mirror: 'X', at: 50 } }, 100, 100), [1, 0]);
});

test('the exact box of a wall and a part is not worked out again for every later cut', async (t) => {
  let proto = Solid.prototype;
  while (!Object.hasOwn(proto, 'boundingBox')) proto = Object.getPrototypeOf(proto);
  const { mock } = t.mock.method(proto, 'boundingBox', { getter: true });
  const k = await loadKernel();
  const slot = (x) => ({ id: `slot${x}`, type: 'extrude', op: 'cut', at: [x, 0, 45], depth: 20, shape: { kind: 'rect', w: 6, h: 4 } });
  const boxes = (...xs) => {
    k.build(part([openArm, blade(JUST), ...xs.map(slot)]), { later: true });
    mock.resetCalls();
    assert.deepEqual(look(k).map((p) => p.id), ['blade']);
    return mock.callCount();
  };
  boxes(); // the first look also finds the rim of the arm, which is kept
  const one = boxes(-50);
  assert.ok(one > 0);
  assert.equal(boxes(-50, -25, 0, 25, 50), one);
});

test('parts that may poke out are compared again only after a cut that touches one of them', async () => {
  let looks = 0;
  const watched = await loadKernel((r) => ({ measureDistanceBetween: (...a) => (looks++, r.measureDistanceBetween(...a)) }));
  const cut = (id, at, w, d) => ({ id, type: 'extrude', op: 'cut', at, depth: 20, shape: { kind: 'rect', w, h: d } });
  const steps = [block(300, 10, 5, { at: [0, 100, 0] }), openArm, blade(JUST)];
  const warnings = (step) => {
    steps.push(step);
    looks = 0;
    return watched.build(part(steps)).problems.filter((p) => p.id).map((p) => p.id);
  };
  assert.deepEqual(warnings(cut('far', [100, 100, -5], 6, 6)), ['blade']);
  assert.ok(looks > 0);
  assert.deepEqual(warnings(cut('far2', [-100, 100, -5], 6, 6)), ['blade']);
  assert.equal(looks, 0);
  assert.deepEqual(warnings({ id: 'far3', type: 'hole', axis: '-Z', at: [0, 100, 5], d: 4 }), ['blade']);
  assert.equal(looks, 0);
  assert.deepEqual(warnings(cut('through', [60, 0, 45], 8, 8)), ['blade']);
  assert.ok(looks > 0);
  assert.deepEqual(warnings({ ...cut('touching', [0, 59, -5], 8, 82), depth: 60 }), ['blade']); // its end lies against the arm's side
  assert.ok(looks > 0);
  assert.deepEqual(warnings(cut('way', [0, 0, 45], 142, 4)), []);
});

// A block with a 14 mm ball of its own group, sunk into its top up to the middle.
const sunkBall = (more = {}) => ({ id: 'ball', type: 'sphere', group: 'bud', at: [0, 0, 20], d: 14, ...more });
const RUNS = '"bud" and the fixed body run through each other by about 7 mm along Z, 720 mm3';
const warned = (out) => out.problems.map((p) => [p.id, p.level, p.text]);

test('two groups that run through each other are reported once, with how deep', () => {
  assert.deepEqual(warned(kernel.build(part([block(40, 30, 20), sunkBall()]))), [[null, 'warning', RUNS]]);
  assert.deepEqual(warned(kernel.build(part([sunkBall(), block(40, 30, 20)]))), [[null, 'warning', RUNS]]);
  assert.deepEqual(warned(kernel.build(part([block(40, 30, 20, { group: 'case' }), sunkBall()]))), [[null, 'warning', RUNS.replace('"bud" and the fixed body', '"case" and "bud"')]]);
  const [{ kind, groups, overlap }] = kernel.build(part([block(40, 30, 20), sunkBall()])).problems;
  assert.deepEqual([kind, groups], ['overlap', ['bud', '']]);
  // The page makes its own sentence from these.
  assert.deepEqual(overlap, { groups: ['bud', ''], deep: 7 });
  // What is said of a part in a wall is not said again of its group.
  const out = kernel.build(part([openArm, blade(58, { group: 'magazine' })]));
  assert.deepEqual(warned(out), [['blade', 'warning', '"blade" sticks out through the wall of "arm"']]);
});

test('groups that only touch, or lie in a pocket with a gap, are not reported', () => {
  clean(kernel.build(part([block(40, 30, 20), block(40, 30, 3, { id: 'cover', group: 'lid', at: [0, 0, 20] })])));
  const pocket = { id: 'pocket', type: 'hole', axis: '-Z', at: [0, 0, 20], d: 15, depth: 8 };
  clean(kernel.build(part([block(40, 30, 20), pocket, sunkBall()])));
  // Side by side on a round face, where the boxes overlap.
  clean(kernel.build(part([block(40, 30, 20), { ...pocket, d: 14 }, { id: 'plug', type: 'cylinder', group: 'plug', at: [0, 0, 12], d: 14, h: 12 }])));
});

test('groups are compared with every joint closed', () => {
  const lid = (z, axis) => ({
    ...part([block(40, 30, 20), block(40, 30, 3, { id: 'cover', group: 'lid', at: [0, 0, z] })]),
    joints: [{ id: 'j', group: 'lid', axis, at: [-20, 0, 20], min: 0, max: 90, now: 90 }],
  });
  clean(kernel.build(lid(20, '+Y'))); // turned down, it would run through the box
  assert.deepEqual(warned(kernel.build(lid(18, '-Y'))), [[null, 'warning', '"lid" and the fixed body run through each other by about 2 mm along Z, 2,400 mm3']]);
});

// Where the one joint of a model first makes two of its groups run into each other, or null.
function touchOf(features, joint) {
  const p = { ...part(features), joints: [{ id: 'j', at: [0, 0, 0], now: 0, ...joint }] };
  const out = kernel.build(p);
  clean({ ...out, problems: out.problems.filter((p) => p.kind !== 'tight') }); // these fit exactly, which slide-fit.test.js looks at
  const meshes = out.groups.map(({ name, triangles: [from, count] }) => ({ name, vertices: out.vertices, triangles: out.triangles.slice(from * 3, (from + count) * 3) }));
  return finish(findTouch(meshes, mechanismOf(p), 'j'));
}

test('pieces that only touch or slide do not run into each other on their way', () => {
  for (const k of [1, 20]) {
    const drill = (d) => ({ id: 'bore', type: 'hole', axis: '-Z', at: [0, 0, 30 * k], d: d * k, depth: 'through' });
    const body = block(40 * k, 40 * k, 30 * k);
    const rod = (d, z, h) => ({ id: 'rod', type: 'cylinder', group: 'rod', at: [0, 0, z * k], d: d * k, h: h * k });
    const rail = (y) => block(100 * k, 5 * k, 5 * k, { id: `rail${y}`, at: [0, y * k, 0] });
    const floor = block(100 * k, 40 * k, 2 * k, { at: [0, 0, -2 * k] });
    const drawer = block(60 * k, 40 * k, 15 * k, { id: 'drawer', group: 'drawer', at: [0, 0, 5 * k] });
    const slide = { group: 'rod', type: 'slide', axis: '+Z' };
    assert.equal(touchOf([floor, rail(-17.5), rail(17.5), drawer], { group: 'drawer', type: 'slide', axis: '+X', min: 0, max: 90 * k }), null, `drawer x${k}`);
    assert.equal(touchOf([body, drill(10), rod(10, 0, 50)], { group: 'rod', type: 'hinge', axis: '+Z', min: 0, max: 360 }), null, `pin x${k}`);
    assert.equal(touchOf([body, drill(20), rod(20, 5, 20)], { ...slide, min: -20 * k, max: 40 * k }), null, `piston x${k}`);
    assert.equal(touchOf([body, drill(20), rod(20, 40, 20)], { ...slide, min: -40 * k, max: 0 }), null, `piston that enters x${k}`);
  }
});

test('a lid that swings into a post and a drawer that meets a wall are found where they do', () => {
  const lid = block(80, 40, 3, { id: 'cover', group: 'lid', at: [40, 0, 0] });
  const post = block(30, 10, 40, { id: 'post', at: [-45, 0, 0] });
  const swung = touchOf([block(80, 40, 30, { at: [40, 0, -30] }), block(140, 40, 5, { id: 'foot', at: [10, 0, -30] }), block(30, 10, 30, { id: 'leg', at: [-45, 0, -30] }), post, lid], { group: 'lid', type: 'hinge', axis: '-Y', min: 0, max: 180 });
  const angle = (Math.atan2(40, -30) - Math.asin(3 / 50)) * (180 / PI);
  assert.ok(Math.abs(swung.at - angle) <= 0.5, `${swung.at} is not ${angle}`);
  assert.deepEqual(swung.groups.sort(), ['', 'lid']);

  const wall = block(2, 40, 20, { id: 'wall', at: [59, 0, 0] });
  const met = touchOf([block(120, 40, 5), wall, block(60, 40, 15, { id: 'drawer', group: 'drawer', at: [0, 0, 5] })], { group: 'drawer', type: 'slide', axis: '+X', min: 0, max: 90 });
  assert.ok(Math.abs(met.at - 28) <= 0.2, `${met.at} is not 28`);
});

test('two groups are compared again only when one of them changes, and after the model shows', async (t) => {
  let proto = Solid.prototype;
  while (!Object.hasOwn(proto, 'intersect')) proto = Object.getPrototypeOf(proto);
  const { mock } = t.mock.method(proto, 'intersect');
  const k = await loadKernel();
  const p = part([block(40, 30, 20), sunkBall(), { id: 'far', type: 'sphere', group: 'far', at: [0, 0, 200], d: 5 }]);
  const looks = () => {
    mock.resetCalls();
    clean(k.build(p, { later: true }));
    assert.equal(mock.callCount(), 0);
    return [grounded(look(k)).map((x) => x.text), mock.callCount()];
  };
  assert.deepEqual(looks(), [[RUNS], 1]);
  p.features[2].d = 8;
  assert.deepEqual(looks(), [[RUNS], 0]);
  p.features[1].at = [0, 0, 40];
  assert.deepEqual(looks(), [[], 0]); // the boxes are apart
  p.features[1].at = [0, 0, 20];
  assert.deepEqual(looks(), [[RUNS], 0]); // both bodies were kept, as for an undo
  p.features[1].at = [5, 0, 20];
  assert.deepEqual(looks(), [[RUNS], 1]);
});

test('two groups that cannot be compared give no warning', (t) => {
  let proto = Solid.prototype;
  while (!Object.hasOwn(proto, 'intersect')) proto = Object.getPrototypeOf(proto);
  t.mock.method(proto, 'intersect', () => { throw new Error('no'); });
  clean(kernel.build(part([block(40, 30, 20), sunkBall({ d: 13 })])));
});

// A channel 80 x 14 x 12 mm with an 8 mm spring lying along the middle of it.
const channel = (more = {}) => block(80, 14, 12, { id: 'channel', ...more });
const lying = (more = {}) => ({ id: 'coil', type: 'spring', axis: '+X', at: [-30, 0, 6], d: 8, wire: 0.8, h: 60, turns: 20, ...more });
const buried = (steps, body = 'channel') => {
  const out = kernel.build(part(steps));
  assert.deepEqual(out.problems.filter((p) => p.id), [{ id: 'coil', level: 'warning', text: `"coil" lies inside the solid of "${body}": make that body hollow, or move the spring into its space` }]);
};

test('a spring inside solid material is reported', () => {
  buried([channel(), lying()]);
  buried([lying(), channel()]);
  buried([channel(), lying({ at: [-30, 7, 6] })]); // half in the side face
  buried([channel({ group: 'base' }), lying({ group: 'magazine' })]);
  buried([channel(), lying({ at: [-30, 0, 40], repeat: { linear: { count: 2, step: [0, 0, -34] } } })]);
  // The pocket in the channel is filled up again by the plug.
  const pocket = { id: 'pocket', type: 'extrude', op: 'cut', at: [0, 0, 1], depth: 10, shape: { kind: 'rect', w: 70, h: 10 } };
  buried([channel(), pocket, { ...pocket, id: 'plug', op: 'add' }, lying()], 'plug');
});

test('a spring that has room is not reported', () => {
  staysIn([channel({ hollow: { t: 1, open: ['+Z'] } }), lying()]);
  staysIn([channel(), { id: 's', type: 'shell', t: 1, open: ['+Z'] }, lying()]);
  staysIn([{ id: 'rod', type: 'cylinder', axis: '+X', at: [-40, 0, 6], d: 6.4, h: 80 }, lying()]);
  const upright = { axis: '+Z', h: 20, turns: 8 };
  staysIn([block(20, 20, 5), lying({ ...upright, at: [0, 0, 4.6] })]);
  staysIn([block(20, 20, 30), { id: 'h', type: 'hole', at: [0, 0, 30], d: 8.5, depth: 25 }, lying({ ...upright, at: [0, 0, 5] })]);
  staysIn([block(20, 20, 5), lying({ axis: '+Z', h: 1.6, turns: 1, at: [0, 0, 4.6] })]); // nothing left between its ends
});

const ADDS_NOTHING = 'it adds nothing: it lies wholly inside the body, so remove it or move it to where it shows';
const lump = (more = {}) => block(10, 10, 3, { id: 'lump', at: [0, 0, 5], ...more });
const hides = (steps, ...ids) => assert.deepEqual(warned(kernel.build(part(steps))), ids.map((id) => [id, 'warning', ADDS_NOTHING]));

test('a step that lies wholly inside the body of its group is reported', () => {
  const big = block(80, 40, 20);
  const hole = { id: 'hole', type: 'hole', axis: '-Z', at: [30, 0, 20], d: 5 };
  hides([big, lump()], 'lump');
  hides([big, lump({ at: [0, 0, 17] })], 'lump'); // level with the top
  hides([big, hole, lump()], 'lump');
  hides([big, lump(), hole], 'lump'); // drilled beside it
  hides([big, lump({ repeat: { linear: { count: 3, step: [15, 0, 0], centered: true } } })], 'lump');
  hides([big, lump({ id: 'top', at: [0, 0, 20], depth: 4 }), { id: 'ball', type: 'sphere', d: 6, at: [0, 0, 20] }], 'ball'); // partly in each of the two
  hides([big, { id: 'edge', type: 'fillet', r: 2, edges: 'top' }, lump({ blend: 0 }), lump({ id: 'again' })], 'lump', 'again');
});

const rodIn = (more = {}) => ({ id: 'rod', type: 'cylinder', axis: '+X', at: [-30, 0, 6], d: 5, h: 60, ...more });
const FILLED = 'which is probably hollow on the real thing: send the step "channel" again with "hollow", open on the side one looks into, or remove';
const ONE_IN = `"rod" lies inside the solid of "channel", ${FILLED} "rod" if it is not a piece of its own`;
const TWO_IN = (a, b) => `"${a}" and "${b}" lie inside the solid of "channel", ${FILLED} those that are not pieces of their own`;
// Without what is told of the whole part, such as that it is in two pieces.
const tells = (steps, ...want) => assert.deepEqual(warned(kernel.build(part(steps))).filter(([id]) => id), want.map(([id, text]) => [id, 'warning', text]));

test('a piece inside a solid body tells that the body is probably hollow, once for each body', () => {
  const second = rodIn({ id: 'rod2', at: [-30, 4, 6], d: 3 });
  const slider = block(10, 6, 6, { id: 'slider', at: [0, 0, 3] });
  const hole = { id: 'hole', type: 'hole', axis: '-Z', at: [36, 0, 12], d: 3 };
  tells([channel(), rodIn()], ['rod', ONE_IN]);
  tells([channel(), rodIn(), second], ['rod2', TWO_IN('rod', 'rod2')]);
  tells([channel(), slider, rodIn()], ['rod', TWO_IN('slider', 'rod')]); // a block too, once something else is in there
  tells([channel(), hole, rodIn()], ['rod', ONE_IN]);
  tells([channel(), rodIn({ repeat: { linear: { count: 2, step: [0, 4, 0] } }, d: 3 })], ['rod', ONE_IN]);
  tells([channel(), channel({ id: 'other', at: [0, 50, 0] }), rodIn(), rodIn({ id: 'rod2', at: [-30, 50, 6] })],
    ['rod', ONE_IN], ['rod2', ONE_IN.replaceAll('"rod"', '"rod2"').replaceAll('"channel"', '"other"')]);
  const arched = kernel.build(part([archedTop, lump()])).problems; // a block under a curved top
  assert.deepEqual(arched.map((p) => [p.id, p.text.includes('inside the solid of "arm"')]), [['lump', true]]);
});

test('a spring and a block in one solid body are each reported once', () => {
  const texts = warned(kernel.build(part([channel(), block(4, 6, 6, { id: 'slider', at: [34, 0, 3] }), lying()]))).map(([id, , text]) => [id, text]);
  assert.deepEqual(texts, [
    ['coil', '"coil" lies inside the solid of "channel": make that body hollow, or move the spring into its space'],
    ['slider', ONE_IN.replaceAll('"rod"', '"slider"')],
  ]);
});

test('a rod in a hollow body is not reported, and one within no single solid body keeps the plain warning', () => {
  tells([channel({ hollow: { t: 1, open: ['+Z'] } }), rodIn()]);
  tells([channel(), { id: 's', type: 'shell', t: 1, open: ['+Z'] }, rodIn()]);
  hides([channel(), channel({ id: 'next', at: [80, 0, 0] }), rodIn({ at: [10, 0, 6] })], 'rod'); // half in each
  hides([channel({ hollow: { t: 4, open: ['+Z'] } }), rodIn({ at: [-30, 0, 2], d: 2 })], 'rod'); // within the floor
  const pocket = { id: 'pocket', type: 'extrude', op: 'cut', at: [0, 0, 1], depth: 10, shape: { kind: 'rect', w: 70, h: 10 } };
  const plugged = kernel.build(part([channel(), pocket, { ...pocket, id: 'plug', op: 'add' }, rodIn()])).problems;
  assert.deepEqual(plugged.map((p) => p.text.includes('inside the solid of "plug"')), [true]);
});

test('a step that shows, or that a later step lays bare, is not reported', () => {
  const big = block(80, 40, 20);
  const slot = { id: 'slot', type: 'extrude', op: 'cut', at: [0, 0, 6], depth: 20, shape: { kind: 'rect', w: 20, h: 6 } };
  hides([lump(), big]);
  hides([big, lump({ at: [0, 0, 18] })]); // 1 mm out of the top
  hides([big, lump({ repeat: { linear: { count: 2, step: [0, 0, 13] } } })]); // one of the two is out
  hides([block(80, 40, 20, { hollow: { t: 2, open: ['+Z'] } }), block(2, 36, 10, { id: 'rib', at: [0, 0, 2] })]);
  hides([big, lid, block(2, 36, 10, { id: 'rib', at: [0, 0, 2] })]);
  hides([big, lump(), slot]);
  hides([big, lump(), lid]);
  hides([big, lump(), { ...slot, op: 'intersect', at: [0, 0, 0] }]);
});

test('a hidden step is looked for after the model shows, and again only when a step before it changes', async () => {
  let looks = 0;
  const k = await loadKernel((r) => ({ measureDistanceBetween: (...a) => (looks++, r.measureDistanceBetween(...a)) }));
  const steps = [block(80, 40, 20), lump()];
  const found = () => {
    looks = 0;
    clean(k.build(part(steps), { later: true }));
    assert.equal(looks, 0);
    return [look(k).map((p) => p.id), looks > 0];
  };
  assert.deepEqual(found(), [['lump'], true]);
  steps.push({ id: 'edge', type: 'fillet', r: 2, edges: 'top' });
  assert.deepEqual(found(), [['lump'], false]);
  steps[0] = block(80, 40, 19);
  assert.deepEqual(found(), [['lump'], true]);
  k.build(part([block(80, 40, 18), lump()]), { later: true });
  assert.equal(k.check().next().done, false, 'it pauses, so a newer build can stop it');
});

// A case of 60 x 40 x 20 mm, and a ball of 16 mm in a group of its own.
const solidCase = (more = {}) => block(60, 40, 20, { id: 'case', ...more });
const looseBall = (at, more = {}) => ({ id: 'orb', type: 'sphere', group: 'ball', at, d: 16, ...more });
const crossings = (steps, joints = []) => finish((kernel.build({ ...part(steps), joints }, { later: true }), kernel.check()))
  .map((p) => p.text).filter((text) => text.includes('run through each other'));
const crossed = (got, names, deep) => {
  assert.equal(got.length, 1, JSON.stringify(got));
  assert.ok(got[0].startsWith(`${names} run through each other by about ${deep} mm along `), got[0]);
};

test('two groups are compared in any order, with or without a fixed body, and through a thin wall', () => {
  crossed(crossings([solidCase(), looseBall([0, 0, 18])]), '"ball" and the fixed body', 10);
  crossed(crossings([looseBall([0, 0, 18]), solidCase()]), '"ball" and the fixed body', 10);
  crossed(crossings([solidCase({ group: 'box' }), looseBall([0, 0, 18])]), '"box" and "ball"', 10);
  crossed(crossings([solidCase(), { id: 's', type: 'shell', t: 2, open: ['+Z'] }, looseBall([30, 0, 10])]), '"ball" and the fixed body', 2);
});

test('groups that only touch, or have room for each other, are not reported', () => {
  const none = (...steps) => assert.deepEqual(crossings(steps), []);
  const lid = (z) => block(60, 40, 3, { id: 'top', group: 'lid', at: [0, 0, z] });
  none(solidCase(), lid(20));
  none(solidCase(), lid(19.98)); // off by less than a hair
  const hole = { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 20], d: 6, depth: 'through' };
  const peg = (d) => ({ id: 'peg', type: 'cylinder', group: 'pin', at: [0, 0, 0], d, h: 25 });
  none(solidCase(), hole, peg(6));
  none(solidCase(), hole, peg(6.02));
  none(solidCase(), hole, peg(5.6));
  none(solidCase(), looseBall([0, 0, 18], { id: 'pocket', group: undefined, op: 'cut', d: 16.6 }), looseBall([0, 0, 18]));
  none(solidCase(), { id: 'coil', type: 'spring', group: 'spring', at: [0, 0, 5], d: 8, wire: 1, h: 30, turns: 6 });
});

test('an open lid is compared as if it were closed', () => {
  const lid = (z) => [solidCase(), block(60, 40, 3, { id: 'top', group: 'lid', at: [0, 0, z] })];
  const hinge = (now) => [{ id: 'j', group: 'lid', axis: '-Y', at: [-30, 0, 20], min: -90, max: 90, now }];
  assert.deepEqual(crossings(lid(20), hinge(-40)), []); // turned into the case
  crossed(crossings(lid(19), hinge(90)), '"lid" and the fixed body', 1);
});

test('two groups are intersected again only when one of their bodies changes', (t) => {
  let proto = Solid.prototype;
  while (!Object.hasOwn(proto, 'intersect')) proto = Object.getPrototypeOf(proto);
  const { mock } = t.mock.method(proto, 'intersect');
  const steps = [solidCase(), looseBall([0, 0, 18])];
  const cuts = () => {
    mock.resetCalls();
    assert.equal(crossings(steps).length, 1);
    return mock.callCount();
  };
  assert.equal(cuts(), 1);
  assert.equal(cuts(), 0);
  steps.push(looseBall([0, 0, 200], { id: 'far', group: 'far' }));
  assert.equal(cuts(), 0);
  steps[1] = looseBall([0, 0, 19]);
  assert.equal(cuts(), 1);
});

test('a spring is compared again only when it or what is around it changes', (t) => {
  let proto = Solid.prototype;
  while (!Object.hasOwn(proto, 'intersect')) proto = Object.getPrototypeOf(proto);
  const { mock } = t.mock.method(proto, 'intersect');
  const p = {
    ...part([channel(), lying({ group: 'magazine' }), { id: 'knob', type: 'sphere', at: [0, 0, 60], d: 5 }]),
    joints: [{ id: 'j', group: 'magazine', axis: '-Y', at: [-40, 0, 0], min: 0, max: 90, now: 0 }],
  };
  const warnings = () => {
    mock.resetCalls();
    return kernel.build(p).problems.filter((x) => x.id === 'coil').length;
  };
  assert.equal(warnings(), 1);
  assert.ok(mock.callCount() > 0);
  p.joints[0].now = 30;
  assert.equal(warnings(), 1);
  assert.equal(mock.callCount(), 0);
  p.features[2].d = 8; // in the same body as the channel
  p.features.push({ id: 'far', type: 'sphere', group: 'far', at: [0, 0, 200], d: 5 });
  assert.equal(warnings(), 1);
  assert.equal(mock.callCount(), 0);
  p.features[0].hollow = { t: 1, open: ['+Z'] };
  assert.equal(warnings(), 0); // compared again, or it would still be there
});

test('a spring close to the limit is measured exactly', () => {
  // A rod that fills this share of the ring the spring takes up.
  const rod = (share) => ({ id: 'rod', type: 'cylinder', axis: '+X', at: [-40, 0, 6], d: 2 * Math.sqrt(3.2 ** 2 + share * (4 ** 2 - 3.2 ** 2)), h: 80 });
  staysIn([rod(0.13), lying()]);
  buried([rod(0.17), lying()], 'rod');
});

test('a fine spring in a body with many cuts is compared by thin lines, and only when something near it changes', (t) => {
  let proto = Solid.prototype;
  while (!Object.hasOwn(proto, 'intersect')) proto = Object.getPrototypeOf(proto);
  const { mock } = t.mock.method(proto, 'intersect');
  const grooves = (id, z) => ({ id, type: 'extrude', op: 'cut', at: [-35, 0, z], depth: 2, shape: { kind: 'rect', w: 3, h: 10 }, repeat: { linear: { count: 11, step: [7, 0, 0] } } });
  const steps = [
    channel(),
    { id: 'edges', type: 'fillet', r: 1, edges: { dir: 'Z' } },
    grooves('below', -1),
    grooves('above', 11),
    { id: 'cross', type: 'hole', axis: '+Y', at: [-32, -7, 6], d: 2, repeat: { linear: { count: 5, step: [16, 0, 0] } } },
    lying({ d: 4, wire: 0.5, turns: 45 }),
  ];
  const look = (...more) => {
    mock.resetCalls();
    buried([...steps, ...more]);
    return mock.calls.map((c) => c.arguments[1]?.simplify);
  };
  const calls = look();
  assert.ok(calls.length > 0);
  assert.ok(calls.every((simplify) => simplify === false)); // never the whole sleeve
  // The lines are held against the faces near them, and only cut with the solids of single steps.
  assert.ok(mock.calls.every((c) => c.arguments[0].faces.length < 30));
  const far = { id: 'knob', type: 'cylinder', at: [30, 0, 11.5], d: 4, h: 6 };
  assert.deepEqual(look(far), []);
  staysIn([...steps, { id: 'bore', type: 'hole', axis: '+X', at: [-40, 0, 6], d: 4.5, depth: 'through' }]);
});

test('bent tube follows its path', () => {
  const out = kernel.build(part([{ id: 't', type: 'tube', d: 10, wall: 1, bend: 20, path: [[0, 0, 0], [0, 0, 60], [80, 0, 60]] }]));
  clean(out);
  near(out.volume, PI * (25 - 16) * (40 + 60 + (PI / 2) * 20), 2e-3);
});

const pipe = (more = {}) => kernel.build(part([{ id: 't', type: 'tube', d: 10, wall: 1, path: [[0, 0, 0], [0, 0, 40], [30, 0, 40]], ...more }]));
const RING = PI * (25 - 16);
const boxNear = (out, want) => out.box.flat().forEach((v, i) => assert.ok(Math.abs(v - want.flat()[i]) < 0.1, `box ${JSON.stringify(out.box)}`));

test('a pipe with a sharp bend gets a wider one, and says so', () => {
  const widened = [{ id: 't', level: 'warning', text: 'its bends were widened to 5.5 mm, because a pipe this thick cannot bend tighter' }];
  for (const more of [{}, { bend: 3 }]) {
    const out = pipe(more);
    assert.deepEqual(out.problems, widened);
    boxNear(out, [[-5, -5, 0], [30, 5, 45]]);
    near(out.volume, RING * (34.5 + 24.5 + (PI / 2) * 5.5), 2e-3);
  }
  const out = pipe({ path: [[0, 0, 0], [0, 0, 40], [30, 0, 70]] });
  assert.deepEqual(out.problems, widened);
  const lean = 5 * Math.SQRT1_2;
  boxNear(out, [[-5, -5, 0], [30 + lean, 5, 70 + lean]]);
  near(out.volume, RING * (40 + 30 * Math.SQRT2 - 11 * Math.tan(PI / 8) + (PI / 4) * 5.5), 2e-3);
});

test('a pipe with room for its bend and a solid rod stay as they were', () => {
  let out = pipe({ bend: 6 });
  clean(out);
  near(out.volume, RING * (34 + 24 + (PI / 2) * 6), 2e-3);
  out = pipe({ wall: undefined });
  clean(out);
  near(out.volume, 5497.45, 1e-4);
  out = pipe({ wall: undefined, bend: 3 });
  clean(out);
  near(out.volume, 5396.66, 1e-4);
});

test('a pipe with legs too short to bend keeps sharp corners, or is refused', () => {
  let out = pipe({ path: [[0, 0, 0], [0, 0, 40], [8, 0, 40], [8, 0, 0]] });
  assert.equal(out.problems.length, 1);
  assert.match(out.problems[0].text, /^its corners were left sharp/);
  boxNear(out, [[-5, -5, 0], [13, 5, 45]]);
  near(out.volume, 2165.5, 1e-3);
  out = pipe({ path: [[0, 0, 0], [0, 0, 40], [4, 0, 40]] });
  assert.equal(out.empty, true);
  assert.deepEqual(out.problems, [{ id: 't', level: 'error', text: 'its first and last legs must be longer than 5 mm, half its diameter' }]);
});

test('a bend shrunk to fit its legs never gets tighter than the pipe allows', () => {
  const path = (gap) => [[0, 0, 0], [0, 0, 40], [gap, 0, 40], [gap, 0, 0]];
  let out = pipe({ bend: 20, path: path(16) });
  assert.deepEqual(out.problems.map((p) => p.text), ['its bends were made 8 mm instead of 20 mm, because the legs are too short']);
  near(out.volume, RING * (64 + PI * 8), 2e-3);
  out = pipe({ bend: 20, path: path(8) });
  assert.deepEqual(out.problems.map((p) => p.text), ['its corners were left sharp, because its legs are too short to bend a pipe this thick']);
  boxNear(out, [[-5, -5, 0], [13, 5, 45]]);
  out = pipe({ path: path(10.4) });
  assert.deepEqual(out.problems.map((p) => p.text), ['its bends were widened to 5.2 mm, because a pipe this thick cannot bend tighter']);
  near(out.volume, RING * (2 * 34.8 + PI * 5.2), 2e-3);
});

test('a tube that comes out without end is refused', async () => {
  const endless = { boundingBox: { bounds: [[-5, -5, -1.8e308], [30, 5, 1.8e308]] } };
  const broken = await loadKernel(() => ({ genericSweep: () => endless }));
  const out = broken.build(part([{ id: 't', type: 'tube', d: 10, path: [[0, 0, 0], [0, 0, 40]] }]));
  assert.equal(out.empty, true);
  assert.match(out.problems[0].text, /impossible sizes/);
});

const rod = (bend, path = [[0, 0, 0], [0, 0, 40], [30, 0, 40], [30, 0, 0]]) => kernel.build(part([{ id: 't', type: 'tube', d: 6, bend, path }]));

test('bends that fit their legs are made as asked', () => {
  for (const [bend, volume] of [[14.9, 2749], [15, 2746]]) {
    const out = rod(bend);
    clean(out);
    near(out.volume, volume, 5e-4);
  }
  // The point halfway the first leg is no corner, so the bend may run past it.
  const out = rod(15, [[0, 0, 0], [0, 0, 30], [0, 0, 40], [30, 0, 40], [30, 0, 0]]);
  clean(out);
  near(out.volume, 2746, 5e-4);
});

test('bends that are too large for their legs are made to fit and reported', () => {
  const want = rod(15);
  for (const bend of [15.5, 40]) {
    const out = rod(bend);
    assert.equal(out.pieces, 1);
    boxIs(out, want.box);
    near(out.volume, want.volume);
    assert.deepEqual(out.problems.map((p) => [p.level, p.text]), [['warning', `its bends were made 15 mm instead of ${bend} mm, because the legs are too short`]]);
  }
});

test('only the bends on a short leg get smaller', () => {
  const quarter = (rad) => (PI / 2 - 2) * rad;
  const out = rod(15, [[0, 0, 0], [0, 0, 60], [20, 0, 60], [20, 0, 0], [80, 0, 0]]);
  assert.equal(out.pieces, 1);
  near(out.volume, PI * 9 * (200 + 2 * quarter(10) + quarter(15)), 1e-3);
  assert.deepEqual(out.problems.map((p) => p.text), ['2 of its 3 bends were made 10 mm instead of 15 mm, because the legs are too short']);
});

test('a bend can use up the whole last leg', () => {
  const out = rod(35, [[0, 0, 0], [0, 0, 40], [30, 0, 40]]);
  assert.equal(out.pieces, 1);
  near(out.volume, PI * 9 * (10 + (PI / 2) * 30), 1e-3);
  assert.deepEqual(out.problems.map((p) => p.text), ['its bend was made 30 mm instead of 35 mm, because the legs are too short']);
});

const wire = (path, more = {}) => kernel.build(part([{ id: 't', type: 'tube', d: 4, smooth: true, path, ...more }]));
const arched = [[0, 0, 0], [20, 0, 8], [40, 5, 10], [60, 0, 8], [80, 0, 0]];

test('a smooth tube is one curve through all its points', () => {
  const out = wire(arched, { bend: 3 });
  clean(out);
  assert.equal(out.pieces, 1);
  const solid = kernel.body();
  assert.equal(solid.faces.length, 3);
  const [length] = solid.edges.map((e) => e.length).sort((a, b) => b - a);
  near(out.volume, PI * 4 * length, 0.03); // the seam runs beside the centre line
  const skin = solid.faces.find((face) => face.geomType !== 'PLANE');
  for (const p of arched.slice(1, -1)) near(measureDistanceBetween(makeVertex(p), skin), 2, 0.01);
  const pipe = wire(arched, { wall: 1 });
  clean(pipe);
  assert.equal(kernel.body().faces.length, 4);
  near(pipe.volume, out.volume * 0.75, 2e-3);
});

// Joining these leaves faces on trimmed surfaces, which do not give their knots themselves.
for (const [name, path, at] of [
  ['share their foot', [[0, 0, 0], [0, 0, 40], [-30, 0, 80]], [0, 0, 0]],
  ['part halfway up', [[0, 0, 40], [-10, 0, 60], [-35, 0, 85]], [0, 0, 0]],
  ['stand at different heights', [[0, 0, 0], [0, 0, 40], [-30, 0, 80]], [0, 0, 10]],
]) {
  test(`two smooth pipes that ${name} do not stop the build`, () => {
    const pipe = (id, more) => ({ id, type: 'tube', d: 20, wall: 2, smooth: true, ...more });
    const out = kernel.build(part([pipe('a', { at: [0, 0, 0], path: [[0, 0, 0], [0, 0, 40], [30, 0, 80]] }), pipe('b', { at, path })]));
    assert.ok(!out.empty);
    assert.deepEqual(out.problems.filter((p) => p.level === 'error'), []);
    assert.ok(out.box.flat().every(Number.isFinite), `box ${JSON.stringify(out.box)}`);
  });
}

test('a smooth hook keeps its shank straight between the points', () => {
  const out = wire([[0, 0, 0], [0, 0, 40], [10, 0, 55], [25, 0, 50], [25, 0, 38]]);
  clean(out);
  assert.ok(out.box[0][0] > -5, `box ${JSON.stringify(out.box)}`);
});

// OpenCascade loses one of two smooth tubes that share a stretch, or leaves both lying in each other, and does not say so.
const arm = (id, d, path, more = {}) => ({ id, type: 'tube', d, smooth: true, at: [0, 0, 0], path, ...more });
const firstArm = (d, more) => arm('a', d, [[0, 0, 0], [0, 0, 40], [30, 0, 80]], more);
const reachesBothSides = (out, x) => assert.ok(out.box[0][0] < -x && out.box[1][0] > x, `box ${JSON.stringify(out.box)}`);

test('a second smooth arm on the same stem is in the part, whichever comes first', () => {
  const [a, b] = [firstArm(8), arm('b', 8, [[0, 0, 30], [0, 0, 50], [-30, 0, 90]])];
  for (const features of [[a, b], [b, a]]) {
    const out = kernel.build(part(features));
    clean(out);
    assert.equal(out.pieces, 1);
    near(out.volume, 7332, 1e-3);
    reachesBothSides(out, 30);
    assert.ok(out.box[0][2] < 0 && out.box[1][2] > 90);
  }
});

test('two pipes that branch from one stem are both on their plate', () => {
  const plate = block(80, 60, 5, { at: [0, 0, -4] });
  const wide = { wall: 2 };
  const out = kernel.build(part([plate, firstArm(20, wide), arm('b', 20, [[0, 0, 0], [0, 0, 40], [-30, 0, 80]], wide)]));
  clean(out);
  assert.equal(out.pieces, 1);
  assert.ok(out.volume > 40000, `got ${out.volume}`);
  assert.ok(out.box[1][2] > 80);
});

test('a plate stays when a smooth tube is put on it at two places that overlap', () => {
  const out = kernel.build(part([block(80, 60, 5, { at: [0, 0, -4] }), firstArm(8, { at: [[0, 0, 0], [0, 0, 10]] })]));
  clean(out);
  assert.equal(out.pieces, 1);
  assert.ok(out.volume > 24000 + 4565, `got ${out.volume}`);
  boxIs({ box: [out.box[0]] }, [[-40, -30, -4]]);
});

test('the mirrored copy of a smooth arm joins what its group has already', () => {
  const b = arm('b', 8, [[0, 0, 0], [0, 0, 40], [-40, 0, 80]], { group: 'left' });
  const out = kernel.build(part([b, { ...b, id: 'a', group: 'right', path: [[0, 0, 0], [0, 0, 40], [0, 40, 80]] }, { id: 'c', type: 'copy', of: 'left', group: 'right', mirror: 'X' }]));
  assert.deepEqual(out.problems.filter(({ level }) => level === 'error'), []);
  near(out.volume, 4915 + 8368, 1e-3); // the arm by itself, and the two of the other group with their stem once
  reachesBothSides(out, 40);
});

test('two smooth arms that lie in each other are not counted twice', () => {
  const mirrored = [[0, 0, 0], [0, 0, 40], [-40, 0, 80]];
  const out = kernel.build(part([arm('a', 8, mirrored.map(([x, y, z]) => [-x, y, z])), arm('b', 8, mirrored)]));
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, 8737, 1e-3); // 9831 for both apart
  reachesBothSides(out, 40);
});

test('an arm that cannot be joined is left out with an error, and the part stays as it was', () => {
  const thin = { wall: 1.5 };
  const a = arm('a', 6, [[0, 0, 0], [0, 0, 40], [45, 0, 80]], thin);
  const alone = kernel.build(part([a]));
  const out = kernel.build(part([a, arm('b', 6, [[0, 0, 0], [0, 0, 50], [-45, 0, 90]], thin)]));
  assert.deepEqual(out.problems.map(({ id, level }) => [id, level]), [['b', 'error']]);
  assert.match(out.problems[0].text, /^it was left out, because joining it to the part went wrong/);
  near(out.volume, alone.volume);
});

test('a smooth tube between two points is a straight rod', () => {
  const out = wire([[0, 0, 0], [0, 0, 40]]);
  clean(out);
  near(out.volume, PI * 4 * 40);
});

test('a smooth tube that cannot be made is refused in plain words', () => {
  const text = (...args) => {
    const out = wire(...args);
    assert.equal(out.empty, true);
    return out.problems.map((p) => `${p.level}: ${p.text}`).join();
  };
  assert.match(text([[0, 0, 0], [40, 0, 0], [40, 40, 0], [20, 40, 0], [20, -40, 0]]), /^error: the tube runs into itself/);
  assert.match(text([[0, 0, 0], [40, 0, 0], [20, 0, 0]], { wall: 1 }), /^error: the tube runs into itself/);
  assert.match(text([[0, 0, 0], [0, 0, 40], [10, 0, 40], [10, 0, 0]], { d: 30, wall: 1 }), /^error: the tube (bends too tightly|runs into itself)/);
});

// Points round an oval, the first one once more at the end.
const looped = (w, h, count = 8, z = () => 0) => Array.from({ length: count + 1 }, (_, i) => {
  const turn = (2 * PI * (i % count)) / count;
  return [(w / 2) * Math.cos(turn), (h / 2) * Math.sin(turn), z(turn)];
});
const isRing = (out) => {
  clean(out);
  assert.equal(out.pieces, 1);
  assert.ok(kernel.body().faces.every((face) => face.geomType !== 'PLANE'), 'it has a flat face');
};

test('a smooth tube that ends where it starts is a closed ring', () => {
  const out = wire(looped(80, 50), { d: 5 });
  isRing(out);
  const [a, b] = [40, 25];
  const around = PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  near(out.volume, PI * 2.5 ** 2 * around, 0.01);
  // Without a kink where it closes, that end is as round as the one across from it.
  near(out.box[1][0], 42.5, 1e-3);
  near(out.box[0][0], -42.5, 1e-3);
  const pipe = wire(looped(80, 50), { d: 5, wall: 1 });
  isRing(pipe);
  near(pipe.volume, out.volume * (1 - 0.6 ** 2), 2e-3);
});

test('a closed ring may leave its plane, have few points and be cut', () => {
  const wavy = wire(looped(80, 80, 8, (turn) => 8 * Math.sin(2 * turn) + 5 * Math.cos(3 * turn)), { wall: 1 });
  isRing(wavy);
  isRing(wire([[0, 0, 0], [40, 0, 0], [20, 30, 0], [0, 0, 0]]));
  const ring = { id: 't', type: 'tube', d: 5, smooth: true, path: looped(80, 50) };
  const whole = kernel.build(part([ring])).volume;
  const half = kernel.build(part([ring, { ...block(100, 100, 20), id: 'half', op: 'cut', at: [50, 0, -10] }]));
  clean(half);
  near(half.volume, whole / 2, 1e-3);
});

test('a closed ring goes through any number of points', () => {
  for (let count = 3; count <= 9; count++) {
    const out = wire(looped(80, 80, count), { d: 8 });
    isRing(out);
    near(out.volume, PI * 16 * 2 * PI * 40, count === 3 ? 0.07 : 0.02);
  }
  isRing(wire([[0, 0, 0], [60, 0, -60], [-60, 0, -60], [0, 0, 0]]));
});

test('a closed ring that runs into itself is refused, and one left open still builds', () => {
  const eight = Array.from({ length: 13 }, (_, i) => (2 * PI * (i % 12)) / 12 + 0.2).map((turn) => [40 * Math.sin(turn), 20 * Math.sin(2 * turn), 0]);
  const said = (out) => {
    assert.equal(out.empty, true);
    return out.problems.map((p) => p.text).join();
  };
  assert.match(said(wire(eight)), /^the tube runs into itself/);
  assert.match(said(wire(looped(80, 6), { d: 8 })), /^the tube (runs into itself|bends too tightly)/);
  for (const more of [{}, { wall: 1 }]) assert.match(said(wire(looped(20, 20), { d: 24, ...more })), /^the tube (runs into itself|bends too tightly)/);
  const open = wire(looped(80, 50).slice(0, -1), { d: 5 });
  clean(open);
  assert.equal(kernel.body().faces.filter((face) => face.geomType === 'PLANE').length, 2);
});

const swept = (path, shapes, more = {}) => {
  const sections = shapes.map((shape, i) => ({ t: shapes.length > 1 ? i / (shapes.length - 1) : 0, shape }));
  return kernel.build(part([{ id: 's', type: 'sweep', path, sections, ...more }]));
};
const oval = (w, h) => ({ kind: 'ellipse', w, h });
const round = (d) => ({ kind: 'circle', d });
const quarter = [0, 30, 60, 90].map((deg) => [40 - 40 * Math.cos((deg * PI) / 180), 0, 40 * Math.sin((deg * PI) / 180)]);

test('a sweep grows along a quarter bend', () => {
  const out = swept(quarter, [oval(8, 4), oval(16, 8)], { at: [5, 0, 0] });
  clean(out);
  assert.equal(out.pieces, 1);
  // The area grows from 8 pi to 32 pi with the square of the way, along 20 pi mm.
  near(out.volume, 20 * PI * PI * (8 + 16 + 32) / 3, 0.01);
  const ends = kernel.body().faces.filter((face) => face.geomType === 'PLANE').map((face) => face.center.toTuple()).sort((a, b) => a[0] - b[0]);
  assert.equal(ends.length, 2);
  [[5, 0, 0], [45, 0, 40]].forEach((want, i) => want.forEach((v, k) => assert.ok(Math.abs(ends[i][k] - v) < 0.01, `end ${i}: ${ends[i]}`)));
});

test('a sweep keeps one section all along an S', () => {
  const out = swept([[0, 0, 0], [0, 0, 20], [15, 0, 40], [30, 0, 60], [30, 0, 80]], [round(6)]);
  clean(out);
  assert.equal(out.pieces, 1);
  assert.ok(Math.abs(out.box[0][1] + 3) < 0.05 && Math.abs(out.box[1][1] - 3) < 0.05, `box ${JSON.stringify(out.box)}`);
});

test('a sweep with a long straight stretch before its bend does not bulge', () => {
  const path = [[0, 0, 0], [0, 0, 100], [10, 0, 110], [30, 0, 110]];
  const [want, out] = [wire(path, { d: 6 }), swept(path, [round(6)])];
  clean(out);
  near(out.volume, want.volume, 0.01);
  out.box.flat().forEach((v, i) => assert.ok(Math.abs(v - want.box.flat()[i]) < 0.1, `box ${JSON.stringify(out.box)}`));
});

test('a sweep has the volume of its section along its path, however that bends', () => {
  const strap = { kind: 'rect', w: 4, h: 40, r: 1 };
  const bar = { kind: 'rect', w: 10, h: 4 };
  for (const [path, shape, area] of [
    [[[0, 0, 0], [0, 0, 20], [15, 0, 35], [30, 0, 20], [30, 0, 0]], strap, 159.14],
    [[[0, 0, 0], [0, 0, 30], [30, 0, 50], [30, 30, 60]], bar, 40],
  ]) {
    const out = swept(path, [shape]);
    clean(out);
    near(out.volume, (wire(path, { d: 1 }).volume / (PI / 4)) * area, 0.03);
  }
});

test('the sections of a sweep start in the directions of an extrude along the same axis', () => {
  const shape = { kind: 'rect', w: 10, h: 4, c: [5, 2] };
  for (const [axis, end] of Object.entries({ '+Z': [0, 0, 30], '-Z': [0, 0, -30], '+Y': [0, 30, 0], '-Y': [0, -30, 0], '+X': [30, 0, 0], '-X': [-30, 0, 0] })) {
    const out = swept([[0, 0, 0], end], [shape]);
    clean(out);
    boxIs(out, kernel.build(part([{ id: 'a', type: 'extrude', axis, depth: 30, shape }])).box);
  }
});

test('a sweep between two kinds of shape is one solid', () => {
  const out = swept(quarter, [oval(10, 6), { kind: 'rect', w: 12, h: 6, r: 1 }]);
  clean(out);
  assert.equal(out.pieces, 1);
});

const closedPath = (rise = 0) => [[30, 0, 0], [0, 30, rise], [-30, 0, 0], [0, -30, rise], [30, 0, 0]];
const bar64 = { kind: 'rect', w: 6, h: 4 };
/** The length of a closed curve, from the volume of a thin sweep along it. */
const lengthOf = (path) => swept(path, [round(1)]).volume / (PI / 4);

test('a sweep whose path comes back to its start is a closed ring', () => {
  const out = swept(closedPath(), [bar64]);
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, 24 * 2 * PI * 30, 0.02);
  const { faces } = kernel.body();
  assert.equal(faces.length, 4, 'no end faces');
  // It is as far out where it closes as at the other three points.
  boxNear(out, [[-out.box[1][0], -out.box[1][0], -out.box[1][2]], [out.box[1][0], out.box[1][0], out.box[1][2]]], 0.05);
});

test('a closed sweep that also rises and falls is one ring without a kink or a step where it closes', () => {
  for (const path of [closedPath(12), [[30, 0, 0], [0, 25, 15], [-35, 5, 4], [-5, -30, -9], [30, 0, 0]]]) {
    const out = swept(path, [bar64]);
    clean(out);
    assert.equal(out.pieces, 1);
    near(out.volume, 24 * lengthOf(path), 0.02);
    swept(path, [bar64]); // measuring the length built another one
    const body = kernel.body();
    assert.equal(body.faces.length, 4, 'no end faces');
    // Each face leaves the seam in the direction in which it comes back to it.
    for (const face of body.faces) {
      const { uMin, uMax, vMin, vMax } = face.UVBounds;
      const [a, b] = [vMin, vMax].map((v) => face.normalAt(face.pointOnSurface(0.5, (v - vMin) / (vMax - vMin))).toTuple());
      assert.ok(uMax > uMin && a.reduce((sum, x, k) => sum + x * b[k], 0) / Math.hypot(...a) / Math.hypot(...b) > 0.9999, `${a} and ${b}`);
    }
  }
});

test('a closed sweep can have a round grip, be a cut and stand at a place', () => {
  const grip = { type: 'sweep', path: closedPath(), sections: [{ t: 0, shape: oval(8, 5) }] };
  const loop = kernel.build(part([{ id: 's', at: [5, 6, 7], ...grip }]));
  clean(loop);
  assert.equal(loop.pieces, 1);
  near(loop.volume, 10 * PI * 2 * PI * 30, 0.02);
  const groove = kernel.build(part([block(90, 90, 10), { id: 's', op: 'cut', at: [0, 0, 10], ...grip }]));
  clean(groove);
  near(90 * 90 * 10 - groove.volume, 5 * PI * 2 * PI * 30, 0.02);
});

test('a closed sweep may change on its way, when its first and last sections are the same', () => {
  const out = swept(closedPath(), [bar64, { ...bar64, w: 10 }, { ...bar64, w: '3 * 2' }]);
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, 4 * 8 * 2 * PI * 30, 0.05);
  const text = /^the path of the sweep closes, so its first and last sections must be the same$/;
  for (const sections of [
    [{ t: 0, shape: bar64 }, { t: 1, shape: { ...bar64, w: 10 } }],
    [{ t: 0, shape: bar64 }, { t: 0.5, shape: round(5) }],
  ]) {
    const bad = swept(closedPath(), [], { sections });
    assert.equal(bad.empty, true);
    assert.match(bad.problems[0].text, text);
  }
});

test('a closed sweep that runs into itself elsewhere is still refused', () => {
  const eight = [[0, 0, 0], [30, 20, 0], [60, 0, 0], [30, -20, 0], [0, 0, 0], [-30, 20, 0], [-60, 0, 0], [-30, -20, 0], [0, 0, 0]];
  assert.match(swept(eight, [round(4)]).problems[0].text, /^the sweep runs into itself/);
  const narrow = [[0, 0, 0], [40, 6, 0], [80, 0, 0], [40, 2, 0], [0, 0, 0]];
  assert.match(swept(narrow, [round(5)]).problems[0].text, /runs into itself|bends too tightly/);
});

test('a closed sweep can be hollow all the way round, open along its length', () => {
  const out = swept(closedPath(), [{ kind: 'rect', w: 8, h: 8 }], { hollow: { t: 1, open: ['+Z'] } });
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, (64 - 6 * 7) * 2 * PI * 30, 0.02);
  assert.deepEqual(filled([[30, 0, 0], [30, 0, 3.5], [30, 0, -3.5], [0, 30, 0], [-30, 0, 0]]), [0, 0, 1, 0, 0]);
});

test('a closed sweep can be hollow with its walls closed all round', () => {
  const soft = (w, h, rad) => ({ kind: 'rect', w, h, r: rad });
  for (const [outer, inner, [x, z]] of [[round(14), round(10), [7, 7]], [soft(16, 10, 3), soft(12, 6, 1), [8, 5]]]) {
    const at = [5, 6, 7];
    const [solid, space] = [outer, inner].map((shape) => swept(closedPath(), [shape], { at }).volume);
    const out = swept(closedPath(), [outer], { at, hollow: { t: 2, open: [] } });
    clean(out);
    assert.equal(out.pieces, 1);
    near(out.volume, solid - space, 1e-3);
    // From the middle of the section outwards, up and inwards: empty up to the wall, and filled from there.
    // Half a mm off the middle, because OpenCascade misjudges points level with the seam of a round section.
    const across = [[0, 0], ...[2.3, 1.7, 0.3].map((k) => [x - k, 0.5]), ...[2.3, 1.7, 0.3].map((k) => [0, z - k]), ...[2.3, 1.7, 0.3].map((k) => [k - x, 0.5])];
    for (const way of [[1, 0], [0, -1]]) {
      const spots = across.map(([a, b]) => [at[0] + way[0] * (30 + a), at[1] + way[1] * (30 + a), at[2] + b]);
      assert.deepEqual(filled(spots), [0, 0, 1, 1, 0, 1, 1, 0, 1, 1], `${outer.kind} at ${way}`);
    }
  }
});

test('a hollow ring can be cut open and joined by later steps', () => {
  const ring = { id: 's', type: 'sweep', path: closedPath(), sections: [{ t: 0, shape: round(14) }], hollow: { t: 2, open: [] } };
  const whole = kernel.build(part([ring])).volume;
  const half = kernel.build(part([ring, { ...block(100, 50, 20), id: 'c', op: 'cut', at: [0, 25, -10] }]));
  clean(half);
  near(half.volume, whole / 2, 1e-3);
  const drilled = kernel.build(part([ring, { id: 'h', type: 'cylinder', op: 'cut', axis: '+Z', at: [30, 0, 0], d: 4, depth: 10 }]));
  clean(drilled);
  near(whole - drilled.volume, PI * 4 * 2, 0.05);
  const joined = kernel.build(part([ring, { id: 'bar', type: 'extrude', axis: '+X', at: [-24, 0, 0], depth: 48, shape: { kind: 'rect', w: 4, h: 4 } }]));
  clean(joined);
  assert.equal(joined.pieces, 1);
  assert.ok(joined.volume > whole + 16 * 46 && joined.volume < whole + 16 * 48, `${joined.volume} of ${whole}`);
});

test('a hollow ring may rise, change on its way and have rounded edges', () => {
  for (const [path, shapes, more] of [
    [closedPath(12), [round(14)], {}],
    [closedPath(), [round(12), round(18), round(12)], {}],
    [closedPath(), [{ kind: 'rect', w: 14, h: 10 }], { round: 1 }],
    [closedPath(), [{ kind: 'rect', w: 14, h: 10 }], { round: 3 }],
  ]) {
    const solid = swept(path, shapes, more).volume;
    const out = swept(path, shapes, { ...more, hollow: { t: 2, open: [] } });
    clean(out);
    assert.equal(out.pieces, 1);
    assert.ok(out.volume > solid * 0.35 && out.volume < solid * 0.65, `${out.volume} of ${solid}`);
  }
});

test('a wall too thick for a ring leaves it solid and says so, and the same section on an open path is closed at its ends', () => {
  for (const [path, t, text] of [
    [closedPath(), 7, /^it was left solid: a wall of 7 mm does not fit$/],
    [closedPath(), 9, /^it was left solid: a wall of 9 mm does not fit$/],
  ]) {
    const out = swept(path, [round(14)], { hollow: { t, open: [] } });
    assert.equal(out.problems.length, 1);
    assert.match(out.problems[0].text, text);
    near(out.volume, swept(path, [round(14)]).volume);
  }
  const open = swept(quarter, [round(14)], { hollow: { t: 2, open: [] } });
  clean(open);
  // Along 20 pi mm, with a space that ends 2 mm before both ends.
  near(open.volume, 49 * PI * 20 * PI - 25 * PI * (20 * PI - 4), 0.01);
});

const taper = (w) => ({ kind: 'rect', w, h: 8, r: 3 });
const hump = [[0, 0, 0], [30, 0, 10], [60, 0, 0]];

test('a sweep can be hollow, open at one end', () => {
  const out = swept(hump, [taper(12), taper(18)], { hollow: { t: 1.5, open: ['+X'] } });
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, 3523, 0.01);
});

test('a sweep can be hollow, open at both ends', () => {
  const [one, both] = [['+X'], ['-X', '+X']].map((open) => swept(hump, [taper(12), taper(18)], { hollow: { t: 1.5, open } }));
  clean(both);
  assert.equal(both.pieces, 1);
  // The end that opens is 9 by 5 inside its walls, and 1.5 thick.
  near(one.volume - both.volume, 9 * 5 * 1.5, 0.1);
});

const noShell = (t) => t.mock.method(_3DShape.prototype, 'shell', () => { throw new Error('no shell'); });

test('the space inside a sweep is swept where the shell fails', (t) => {
  noShell(t);
  const out = swept(hump, [taper(12), taper(18)], { at: [5, 6, 7], hollow: { t: 1.5, open: ['+X'] } });
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, 3523, 0.02);
});

test('a round spout is a pipe open at both ends, also where the shell fails', (t) => {
  noShell(t);
  const out = swept(quarter, [round(20), round(10)], { hollow: { t: 1, open: ['-Z', '+X'] } });
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, PI * 14 * 20 * PI, 0.03); // the ring in the middle, along 20 pi mm
});

test('a bent sweep can be hollow and closed on all sides', () => {
  const out = swept([[0, 0, 0], [0, 0, 40], [30, 0, 70]], [round(30), round(18)], { at: [5, 6, 7], hollow: { t: 2, open: [] } });
  clean(out);
  assert.equal(out.pieces, 1);
  const body = kernel.body();
  assert.equal([...r.iterTopo(body.wrapped, 'shell')].length, 2, 'a space that nothing opens');
  // It starts straight up, 30 wide: 2 mm at the end there and at its sides.
  assert.deepEqual(filled([[5, 6, 8.7], [5, 6, 9.3], [5, 6, 40]]), [1, 0, 0]);
  const end = body.faces.filter((face) => face.geomType === 'PLANE').sort((a, b) => b.center.z - a.center.z)[0];
  const [at, way] = [end.center.toTuple(), end.normalAt().toTuple()];
  assert.deepEqual(filled([1.7, 2.3].map((deep) => at.map((v, k) => v - way[k] * deep))), [1, 0]);
  const [outer, inner] = [...r.iterTopo(body.wrapped, 'shell')].map((s) => r.cast(s));
  near(measureDistanceBetween(outer, inner), 2, 0.01);
});

test('a closed ring can be hollow with no opening, all the way round', () => {
  const out = swept(closedPath(), [round(14)], { hollow: { t: 2, open: [] } });
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, PI * (7 ** 2 - 5 ** 2) * 2 * PI * 30, 0.02);
  for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    assert.deepEqual(filled([23.7, 25.3, 30, 34.7, 35.3].map((rad) => [x * rad, y * rad, 0])), [1, 0, 0, 0, 1]);
    assert.deepEqual(filled([4.7, 5.3].map((z) => [x * 30, y * 30, z])), [0, 1]);
  }
});

test('a closed hollow sweep can be rounded, and stays solid when its wall does not fit', () => {
  const soft = swept(quarter, [round(10)], { round: 1, hollow: { t: 1, open: [] } });
  clean(soft);
  assert.deepEqual([...r.iterTopo(kernel.body().wrapped, 'shell')].length, 2);
  const thick = swept(quarter, [round(10)], { hollow: { t: 6, open: [] } });
  assert.deepEqual(thick.problems.map((p) => p.text), ['it was left solid: a wall of 6 mm does not fit']);
  near(thick.volume, swept(quarter, [round(10)]).volume);
});

// The body of a sweep that is hollow and closed all round: its outside and the one space inside.
const shutSweep = (path, shapes, t, more = {}) => {
  const { box } = swept(path, shapes, more);
  const out = swept(path, shapes, { ...more, hollow: { t, open: [] } });
  clean(out);
  assert.equal(out.pieces, 1);
  boxIs(out, box);
  const shells = [...r.iterTopo(kernel.body().wrapped, 'shell')].map((s) => r.cast(s));
  assert.equal(shells.length, 2);
  return shells;
};
/** The least and the most wall between the space inside and the outside, over spots on every face around that space. */
const wallOf = ([outside, inside]) => {
  const walls = inside.faces.flatMap((face) => [0, 0.25, 0.5, 0.75, 1].flatMap((u) => [0, 0.25, 0.5, 0.75, 1].map((v) => makeVertex(face.pointOnSurface(u, v).toTuple())))
    .filter((p) => measureDistanceBetween(p, inside) < 1e-3).map((p) => measureDistanceBetween(p, outside)));
  return [Math.min(...walls), Math.max(...walls)];
};
const neck = [[0, 0, 0], [0, 0, 40], [0, 30, 70]];

test('a sweep can be hollow and closed at both ends', () => {
  for (const [path, shapes, t] of [[neck, [round(30), round(16)], 2], [quarter, [{ kind: 'rect', w: 24, h: 16 }], 2], [hump, [taper(12), taper(18)], 1.5]]) {
    const shells = shutSweep(path, shapes, t);
    const [least, most] = wallOf(shells);
    assert.ok(least > t - 0.01 && most < t * 1.03, `${least} to ${most}, wanted ${t}`);
    // Both flat ends of the space inside lie one wall before those of the body.
    const ends = shells[1].faces.filter((f) => f.geomType === 'PLANE');
    assert.equal(ends.length, 2);
    for (const end of ends) near(measureDistanceBetween(end, shells[0]), t, 1e-3);
  }
});

test('a closed hollow sweep can have rounded edges, thinner or thicker than its wall', () => {
  for (const [path, shapes, rad] of [[neck, [round(30), round(16)], 3], [quarter, [{ kind: 'rect', w: 24, h: 16 }], 1]]) {
    const [least, most] = wallOf(shutSweep(path, shapes, 2, { round: rad }));
    assert.ok(least > 1.7 && most < 2.1, `${least} to ${most}`);
  }
});

test('a sweep that comes back to its start needs no side to open', () => {
  const [solid, space] = [8, 6].map((d) => swept(closedPath(), [round(d)]).volume);
  const [least, most] = wallOf(shutSweep(closedPath(), [round(8)], 1));
  assert.ok(least > 0.98 && most < 1.02, `${least} to ${most}`);
  near(measureVolume(kernel.body()), solid - space, 1e-3);
});

test('a later cut opens a closed hollow sweep', () => {
  const s = { id: 's', type: 'sweep', path: neck, sections: [{ t: 0, shape: round(30) }, { t: 1, shape: round(16) }], hollow: { t: 2, open: [] } };
  clean(kernel.build(part([s, { ...block(60, 60, 10), id: 'c', op: 'cut', at: [0, 0, -5] }])));
  assert.deepEqual(filled([[0, 0, 5.5], [0, 0, 20]]), [0, 0]);
  assert.equal([...r.iterTopo(kernel.body().wrapped, 'shell')].length, 1);
});

test('a sweep that cannot be hollow stays solid and says so', () => {
  const solid = swept(hump, [taper(12), taper(18)]).volume;
  for (const [hollow, text] of [
    [{ t: 5, open: ['+X'] }, 'it was left solid: a wall of 5 mm does not fit'],
    [{ t: 5, open: [] }, 'it was left solid: a wall of 5 mm does not fit'],
    [{ t: 1.5, open: ['+Y'] }, 'it was left solid: its flat side is too narrow to open with a wall of 1.5 mm'],
  ]) {
    const out = swept(hump, [taper(12), taper(18)], { hollow });
    assert.deepEqual(out.problems.map((p) => p.text), [text]);
    near(out.volume, solid);
  }
});

const grip = [[0, 0, 0], [40, 0, 8], [80, 0, 0]];
const box20 = { kind: 'rect', w: 20, h: 12, r: 3 };
/** Whether a small ball at each spot is all in the body, or all outside it. */
const filled = (spots) => {
  const body = kernel.body();
  return spots.map((p) => {
    const v = measureVolume(r.makeSphere(0.2).translate(p).intersect(body)) / ((4 / 3) * PI * 0.008);
    return v > 0.99 ? 1 : v < 0.01 ? 0 : v;
  });
};

for (const [side, way] of [['+Z', 1], ['-Z', -1]]) {
  test(`a bent handle is hollow and open along its length on ${side}`, () => {
    const out = swept(grip, [box20], { hollow: { t: 1.5, open: [side] } });
    clean(out);
    assert.equal(out.pieces, 1);
    near(out.volume, 5700, 0.03); // about 65 mm2 of wall along the curve, and two ends
    // The path is at 8 in the middle, and at 6 a quarter along: from the open side to the floor, and out at both sides.
    assert.deepEqual(filled([[40, 0, 8 + way * 5.7], [40, 0, 8], [40, 0, 8 - way * 4.2], [40, 0, 8 - way * 4.8], [40, 0, 8 - way * 5.7]]), [0, 0, 0, 1, 1]);
    assert.deepEqual(filled([[20, 0, 6 + way * 5], [20, 0, 6], [60, 0, 6 + way * 5], [60, 0, 6]]), [0, 0, 0, 0]);
    assert.deepEqual(filled([[40, 8.2, 8], [40, 8.8, 8], [40, 9.7, 8], [40, -8.2, 8], [40, -8.8, 8]]), [0, 1, 1, 0, 1]);
    // Both ends are closed, 1.5 mm thick.
    assert.deepEqual(filled([[0.75, 0, 0], [2.5, 0, 0.7], [79.25, 0, 0], [77.5, 0, 0.7]]), [1, 0, 1, 0]);
  });
}

test('the open side of a sweep turns along with its path', () => {
  // It starts out upwards with its open side to -X, which is on top at the end.
  const out = swept(quarter, [{ kind: 'rect', w: 10, h: 14 }], { at: [0, 0, 5], hollow: { t: 1, open: ['-X'] } });
  clean(out);
  assert.equal(out.pieces, 1);
  const spots = (rad) => [10, 45, 80].map((deg) => [40 - rad * Math.cos((deg * PI) / 180), 0, 5 + rad * Math.sin((deg * PI) / 180)]);
  assert.deepEqual(filled([...spots(44.7), ...spots(40), ...spots(35.5)]), [0, 0, 0, 0, 0, 0, 1, 1, 1]);
});

test('a sweep open along its length can open at an end, change its size and have rounded edges', () => {
  const flat = [{ kind: 'path', points: [[-8, -5], [8, -5], [8, 2], [0, 6], [-8, 2]] }, { kind: 'path', points: [[-10, -6], [10, -6], [10, 3], [0, 8], [-10, 3]] }];
  const out = swept(grip, flat, { at: [5, 6, 7], hollow: { t: 1.5, open: ['-Z', '+X'] } });
  clean(out);
  assert.equal(out.pieces, 1);
  assert.deepEqual(filled([[5.75, 6, 7], [84.4, 6, 7], [45, 6, 10], [45, 6, 15]]), [1, 0, 0, 0]);
  for (const rad of [1, 2.5]) {
    const soft = swept(quarter, [{ kind: 'rect', w: 12, h: 16 }], { round: rad, hollow: { t: 1.5, open: ['-X'] } });
    assert.equal(soft.pieces, 1);
    assert.deepEqual(soft.problems.filter((p) => /solid/.test(p.text)), []);
    assert.deepEqual(filled([[11.7 - 4, 0, 28.3 + 4], [11.7, 0, 28.3], [11.7 + 3.7, 0, 28.3 - 3.7]]), [0, 0, 1]);
  }
});

test('a bent cover with rounded edges is hollowed without measuring its whole wall exactly, also when its round is too large', async () => {
  let exact = 0;
  const watched = await loadKernel((all) => ({ makeCompound: (...args) => { exact++; return all.makeCompound(...args); } }));
  const sections = [[30, 20], [24, 14]].map(([w, h], t) => ({ t, shape: { kind: 'rect', w, h, r: 4 } }));
  const cover = (round) => watched.build(part([{ id: 's', type: 'sweep', path: [[0, 0, 0], [50, 0, 8], [100, 0, 0]], sections, round, hollow: { t: 2, open: '-Z' } }]));
  for (const [round, text] of [[1, []], [2, []], [3, ['rounded by 2 mm, because 3 mm does not fit with a wall of 2 mm']]]) {
    const out = cover(round);
    assert.deepEqual(out.problems.map((p) => p.text), text);
    assert.equal(out.pieces, 1);
    near(out.volume, round === 1 ? 13478.44 : 13375.48, 1e-3);
  }
  assert.equal(exact, 0);
});

test('a bent handle of ellipses that change size opens underneath at its widest line', () => {
  const [path, shapes] = [[[0, 0, 0], [50, 0, 8], [100, 0, 0]], [oval(30, 20), oval(24, 14)]];
  const solid = swept(path, shapes);
  const out = swept(path, shapes, { hollow: { t: 2, open: ['-Z'] } });
  clean(out);
  assert.equal(out.pieces, 1);
  assert.ok(out.volume > solid.volume * 0.12 && out.volume < solid.volume * 0.25, `${out.volume} of ${solid.volume}`);
  near(out.box[1][2], solid.box[1][2], 1e-3);
  // The path is at 8 in the middle, where the section is 27 by 17.
  near(lastMetBy([50, 0, 9], [50, 0, -20]), 0);
  isWall(lastMetBy([50, 0, 8], [50, 0, 30]), 1);
  isWall(lastMetBy([50, -30, 8.6], [50, 30, 8.6]), 2);
  assert.deepEqual(filled([[50, 13, 7.7], [50, 13, 8.3], [50, -13, 7.7], [50, -13, 8.3]]), [0, 1, 0, 1]);
  // Both ends are closed: square to the path, which starts and ends at a slant.
  assert.deepEqual(filled([[0.8, 0, 3], [4, 0, 3], [99.2, 0, 3], [96, 0, 3]]), [1, 0, 1, 0]);
});

test('a bent grip of round sections that change size opens along its length with few cuts, rounded and with its whole wall', async () => {
  let cuts = 0;
  const watched = await loadKernel((all) => ({ getOC: () => new Proxy(all.getOC(), { get: (oc, name) => {
    if (name === 'BRepAlgoAPI_Cut') cuts++;
    return oc[name];
  } }) }));
  const path = [[0, 0, 0], [40, 0, 20], [80, 0, 10], [120, 0, 30]];
  for (const [shapes, volume] of [[[oval(20, 14), oval(34, 20)], 9156], [[round(16), round(28)], 8996]]) {
    cuts = 0;
    const sections = shapes.map((shape, t) => ({ t, shape }));
    const out = watched.build(part([{ id: 's', type: 'sweep', path, sections, round: 2, hollow: { t: 2, open: ['-Z'] } }]));
    clean(out);
    assert.equal(out.pieces, 1);
    near(out.volume, volume, 0.01);
    assert.equal(cuts, 2); // the ends of the space inside, and that space
    const [outside, inside] = watched.body().faces.filter((face) => face.geomType !== 'PLANE').sort((a, b) => measureArea(b) - measureArea(a));
    near(measureDistanceBetween(outside, inside), 2, 1e-3);
  }
});

test('a round pipe along a bend opens to a trough that turns along, also at an end it names', () => {
  // It starts out upwards with its open side to -X, which is on top at the end.
  const spots = (rad) => [10, 45, 80].map((deg) => [40 - rad * Math.cos((deg * PI) / 180), 0, 5 + rad * Math.sin((deg * PI) / 180)]);
  for (const [open, atEnd] of [[['-X'], 1], [['-X', '+X'], 0]]) {
    const out = swept(quarter, [round(16)], { at: [0, 0, 5], hollow: { t: 1.5, open } });
    clean(out);
    assert.equal(out.pieces, 1);
    // The half that stays is on the inside of the bend, where its middle goes a shorter way.
    const [area, moment] = [(PI * (8 ** 2 - 6.5 ** 2)) / 2, (2 * (8 ** 3 - 6.5 ** 3)) / 3];
    near(out.volume, (area * 40 - moment) * (PI / 2) + (1 + atEnd) * 1.5 * (PI / 2) * 6.5 ** 2, 0.05);
    assert.deepEqual(filled([...spots(47), ...spots(41), ...spots(36), ...spots(32.7)]), [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1]);
    assert.deepEqual(filled([[39.3, 0, 42], [3, 0, 5.7]]), [atEnd, 1]);
  }
});

test('a ring of round sections opens to a gutter all the way round', () => {
  const out = swept(closedPath(), [round(10)], { hollow: { t: 1, open: ['+Z'] } });
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, ((PI * (25 - 16)) / 2) * 2 * PI * 30, 0.03);
  assert.deepEqual(filled([[30, 0, 3], [30, 0, -3], [30, 0, -4.5], [0, -30, -4.5]]), [0, 0, 1, 1]);
});

test('a trough from a sweep of round sections can have soft ends', () => {
  const hollow = { t: 1.5, open: ['-X'] };
  const [sharp, soft] = [0, 1].map((rad) => swept(quarter, [round(16)], { round: rad, hollow }));
  clean(soft);
  assert.equal(soft.pieces, 1);
  assert.ok(soft.volume < sharp.volume - 1 && soft.volume > sharp.volume * 0.95, `${soft.volume} of ${sharp.volume}`);
});

test('a sweep that is round only on part of its way does not open along its length', () => {
  const out = swept(grip, [round(16), box20], { hollow: { t: 1.5, open: ['-Z'] } });
  assert.match(out.problems[0].text, /^it was left solid: a sweep of both round and other sections cannot open on a long side/);
});

test('a sweep without a flat side to open stays solid and says why', () => {
  for (const [shape, open, text] of [
    [round(12), ['+Z', '-Z'], /^it was left solid: a sweep of round sections cannot be open on two opposite sides/],
    [{ kind: 'slot', len: 20, w: 10 }, ['+Y'], /^it was left solid: a sweep only opens at its flat ends or along a flat side/],
  ]) {
    const out = swept(grip, [shape], { hollow: { t: 1.5, open } });
    assert.equal(out.problems.length, 1);
    assert.match(out.problems[0].text, text);
    near(out.volume, swept(grip, [shape]).volume);
  }
});

test('a round on a sweep softens its ends and keeps it one piece', () => {
  const s = [[0, 0, 0], [0, 0, 20], [15, 0, 40], [30, 0, 60], [30, 0, 80]];
  for (const [path, shapes] of [[s, [oval(8, 4), oval(16, 8)]], [quarter, [{ kind: 'rect', w: 12, h: 6 }]]]) {
    const sharp = swept(path, shapes);
    const soft = swept(path, shapes, { round: 1 });
    clean(soft);
    assert.equal(soft.pieces, 1);
    assert.ok(soft.volume < sharp.volume - 5 && soft.volume > sharp.volume * 0.97, `${soft.volume} of ${sharp.volume}`);
  }
});

test('a round too large for a sweep is made smaller and reported', () => {
  const out = swept(quarter, [round(10)], { round: 8 });
  assert.deepEqual(out.problems, [{ id: 's', level: 'warning', text: 'rounded by 4 mm, because 8 mm does not fit' }]);
  near(out.volume, swept(quarter, [round(10)], { round: 4 }).volume);
});

test('a round on a sweep that cuts softens its far end and leaves its opening as large', () => {
  const steps = (more) => [block(60, 40, 50), { id: 'c', type: 'sweep', op: 'cut', at: [0, 0, 50], path: [[0, 0, 0], [0, 0, -15], [10, 0, -30]], sections: [{ t: 0, shape: round(10) }], ...more }];
  const removed = (more) => {
    const out = kernel.build(part(steps(more)));
    clean(out);
    return 120000 - out.volume;
  };
  const [sharp, soft] = [removed(), removed({ round: 1 })];
  assert.ok(soft < sharp - 5 && soft > sharp * 0.97, `${soft} of ${sharp}`);
  near(slice(steps({ round: 1 }), 30, 20, 49.98), slice(steps(), 30, 20, 49.98));
});

test('a sweep can be rounded and hollow at once', () => {
  const solid = swept(quarter, [round(10)], { round: 1 }).volume;
  const out = swept(quarter, [round(10)], { round: 1, hollow: { t: 1, open: ['+X'] } });
  clean(out);
  assert.equal(out.pieces, 1);
  assert.ok(out.volume < solid * 0.45 && out.volume > solid * 0.3, `${out.volume} of ${solid}`);
});

test('a sweep that cannot be made is refused in plain words', () => {
  const text = (...args) => {
    const out = swept(...args);
    assert.equal(out.empty, true);
    return out.problems.map((p) => `${p.level}: ${p.text}`).join();
  };
  assert.match(text([[0, 0, 0]], [round(6)]), /^error: a sweep needs at least 2 different path points/);
  assert.match(text([[1, 0, 0], [1, 0, 0]], [round(6)]), /^error: a sweep needs at least 2 different path points/);
  assert.match(text([[0, 0, 0], [0, 0, 40], [10, 0, 40], [10, 0, 0]], [round(30)]), /^error: the path bends too tightly for its section near/);
  assert.match(text([[0, 0, 0], [40, 0, 0], [20, 0, 0]], [round(3)]), /^error: the path bends too tightly/);
  assert.match(text(quarter, []), /^error: a sweep needs at least 1 section/);
  assert.match(text(quarter, [round(6), round(6)], { sections: [{ t: 0, shape: round(6) }, { t: 2, shape: round(6) }] }), /"t" from 0 to 1/);
  assert.match(text(quarter, [{ ...round(6), holes: [round(2)] }]), /one outline without holes/);
});

const pins = (more = {}) => ({ id: 't', type: 'tube', d: 4, at: [[0, -8, 12], [0, 8, 12]], path: [[-10, 0, 0], [10, 0, 0]], ...more });

test('a tube is made at each of its positions', () => {
  const rods = kernel.build(part([block(40, 30, 10), pins()]));
  const loose = (n) => [{ id: null, level: 'warning', kind: 'loose', groups: [''], loose: { group: '', pieces: n }, text: `the part is in ${n} separate pieces that do not touch` }];
  assert.deepEqual(rods.problems, loose(3)); // they float above the block
  boxIs(rods, [[-20, -15, 0], [20, 15, 14]]);
  near(rods.volume, 12000 + 2 * PI * 4 * 20);
  const alone = kernel.build(part([pins()]));
  assert.deepEqual(alone.problems, loose(2));
  boxIs(alone, [[-10, -10, 10], [10, 10, 14]]);
});

test('a tube cuts a channel at each of its positions', () => {
  const channels = [[0, -8, 5], [0, 8, 5]];
  const out = kernel.build(part([block(40, 30, 10), pins({ op: 'cut', at: channels, path: [[-30, 0, 0], [30, 0, 0]] })]));
  clean(out);
  near(out.volume, 12000 - 2 * PI * 4 * 40);
  // Rods that fill the channels again show that they are at y = -8 and 8.
  const filled = kernel.build(part([block(40, 30, 10), pins({ op: 'cut', at: channels, path: [[-30, 0, 0], [30, 0, 0]] }), pins({ id: 'fill', at: channels, path: [[-20, 0, 0], [20, 0, 0]] })]));
  near(filled.volume, 12000);
});

test('a single position moves a tube', () => {
  const out = kernel.build(part([pins({ at: [1, 'gap', 12] })], { gap: { value: 8, unit: 'mm' } }));
  clean(out);
  assert.equal(out.pieces, 1);
  boxIs(out, [[-9, 6, 10], [11, 10, 14]]);
});

test('a tube at several positions reports its bends once', () => {
  const out = pipe({ at: [[0, 0, 0], [0, 20, 0]] });
  assert.equal(out.pieces, 2);
  assert.deepEqual(out.problems.filter((p) => p.id === 't').map((p) => p.text), ['its bends were widened to 5.5 mm, because a pipe this thick cannot bend tighter']);
  boxNear(out, [[-5, -5, 0], [30, 25, 45]]);
});

const coil = { id: 's', type: 'spring', d: 10, wire: 1, h: 20, turns: 6 };
const coilVolume = ({ d, wire, h, turns }) => (PI / 4) * wire ** 2 * Math.hypot(PI * (d - wire) * turns, h - wire);

const meshBox = (list) => [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => list.reduce((v, x, i) => (i % 3 === k ? pick(v, x) : v), list[k])));
const fileBox = (stl) => {
  const view = new DataView(stl);
  const count = view.getUint32(80, true);
  return meshBox(Array.from({ length: count * 9 }, (_, i) => view.getFloat32(84 + Math.floor(i / 9) * 50 + 12 + (i % 9) * 4, true)));
};

test.slow('spring has the volume of its wire and fills d by h on every axis', () => {
  for (const axis of ['X', 'Y', 'Z', '-X', '-Y', '-Z']) {
    const out = kernel.build(part([{ ...coil, axis, at: [1, 2, 3] }]));
    clean(out);
    near(out.volume, coilVolume(coil), 0.03);
    const k = 'XYZ'.indexOf(axis.at(-1));
    [1, 2, 3].forEach((c, i) => {
      const [lo, hi] = i !== k ? [c - 5, c + 5] : axis[0] === '-' ? [c - 20, c] : [c, c + 20];
      assert.ok(Math.abs(out.box[0][i] - lo) < 0.05 && Math.abs(out.box[1][i] - hi) < 0.05, `${axis}: box ${JSON.stringify(out.box)}`);
    });
  }
});

test('a spring of 60 turns is still a true coil', () => {
  const long = { ...coil, h: 100, turns: 60 };
  const out = kernel.build(part([long]));
  clean(out);
  near(out.volume, coilVolume(long), 0.03);
});

test.slow('springs take part turns, rot and repeat', () => {
  const half = { ...coil, turns: 5.5 };
  near(kernel.build(part([half])).volume, coilVolume(half), 0.03);
  const turned = kernel.build(part([{ ...coil, rot: { axis: 'X', deg: 90 } }]));
  clean(turned);
  near(turned.volume, coilVolume(coil), 0.03);
  near(turned.box[0][1], -20, 0.01);
  const three = kernel.build(part([{ ...coil, repeat: { linear: { count: 3, step: [20, 0, 0] } } }]));
  assert.equal(three.pieces, 3);
  near(three.volume, 3 * coilVolume(coil), 0.03);
});

test('a spring that cannot be wound says why', () => {
  const says = (more, text) => {
    const [problem] = kernel.build(part([{ ...coil, ...more }])).problems;
    assert.equal(problem.level, 'error');
    assert.match(problem.text, text);
  };
  says({ wire: 4 }, /wire of 4 mm is thicker than the coil radius of 3 mm/);
  says({ turns: 30 }, /wire of 1 mm is thicker than the pitch of 0.63 mm/);
  says({ turns: 61, h: 200 }, /at most 60 turns/);
  says({ d: 0 }, /must be more than 0/);
});

test('a spring with legs is one solid that reaches as far as they do, at the angle asked for', async () => {
  const wound = (legs) => ({ ...coil, h: 8, turns: 5, ...legs });
  const plain = kernel.build(part([wound()]));
  near(plain.volume, coilVolume(wound()), 0.03);
  for (const angle of [undefined, 0, 90, 135, 180]) {
    const out = kernel.build(part([wound({ legs: ['arm', '2*arm'], angle: angle === undefined ? angle : `turn+${angle}` })], { arm: { value: 15 }, turn: { value: 0 } }));
    clean(out);
    assert.equal(out.pieces, 1);
    const turns = { undefined: 5, 0: 4.5, 90: 4.75, 135: 4.875, 180: 5 }[angle];
    near(out.volume, coilVolume(wound({ turns })) + (PI / 4) * 45, 0.001);
    const { body } = kernel.bodies()[0];
    assert.equal(body.solids.length, 1);
    assert.ok(new (r.getOC().BRepCheck_Analyzer)(body.wrapped, true, false).IsValid());
    // The two flat ends look along the legs.
    const ends = body.faces.filter((face) => face.geomType === 'PLANE');
    assert.equal(ends.length, 2);
    const [a, b] = ends.map((face) => face.normalAt().toTuple());
    const between = (Math.acos((a[0] * b[0] + a[1] * b[1]) / Math.hypot(a[0], a[1]) / Math.hypot(b[0], b[1])) * 180) / PI;
    assert.ok(Math.abs(between - (angle ?? 180)) < 1, `${between} degrees, wanted ${angle}`);
    // The solid, the picture on screen and the STL all reach to the ends of both legs.
    const file = fileBox(await kernel.stl().data.arrayBuffer());
    for (const face of ends) {
      const tip = face.center.toTuple();
      assert.ok(Math.hypot(tip[0], tip[1]) > 15);
      for (const box of [out.box, meshBox(out.vertices), file]) {
        tip.forEach((v, k) => assert.ok(v > box[0][k] - 0.01 && v < box[1][k] + 0.01, `${tip} is not in ${JSON.stringify(box)}`));
      }
    }
  }
  assert.match(await kernel.step('peg').text(), /MANIFOLD_SOLID_BREP/);
});

test('a spring with legs turns with its axis, and its legs hold on to what they touch', () => {
  const legs = [20, 20];
  for (const axis of ['X', '-Y', '-Z']) {
    const out = kernel.build(part([{ ...coil, h: 8, turns: 5, axis, legs, angle: 90 }]));
    clean(out);
    near(out.volume, coilVolume({ ...coil, h: 8, turns: 4.75 }) + (PI / 4) * 40, 0.001);
  }
  // A plate that only the tip of the first leg reaches: it starts at x = 4.5 and goes along -Y.
  const plate = block(4, 2, 4, { at: [4.5, -20, -2] });
  const spring = { ...coil, h: 8, turns: 5 };
  assert.equal(kernel.build(part([plate, spring])).pieces, 2);
  assert.equal(kernel.build(part([plate, { ...spring, legs }])).pieces, 1);
  assert.equal(kernel.build(part([plate, { ...spring, legs: [10, 20] }])).pieces, 2);
});

test('legs that a spring cannot have are refused, and an angle without legs is left out', () => {
  for (const legs of [[0, 10], [10, -1], [10], 10, []]) {
    const { problems } = kernel.build(part([{ ...coil, legs }]));
    assert.deepEqual(problems.map((p) => [p.level, p.text]), [['error', 'spring legs must be two lengths, both more than 0']]);
  }
  const out = kernel.build(part([{ ...coil, h: 8, turns: 3, angle: 90 }]));
  assert.deepEqual(out.problems.map((p) => [p.level, p.text]), [['warning', '"angle" was left out: it only works on a spring with "legs"']]);
  near(out.volume, coilVolume({ ...coil, h: 8, turns: 3 }), 0.03);
});

test('a part with a spring exports to STEP', async () => {
  const out = kernel.build(part([block(20, 20, 2), { ...coil, at: [0, 0, 1.5] }]));
  clean(out);
  assert.equal(out.pieces, 1);
  const step = await kernel.step('sprung plate').text();
  assert.match(step, /^ISO-10303-21/);
  assert.match(step, /MANIFOLD_SOLID_BREP/);
});

// A hollow box on a hinge with a 25-turn spring lying on its floor.
const boxed = (now, more = {}) => ({
  ...part([
    block(70, 16, 12, { group: 'arm', hollow: { t: 2, open: '+Z' } }),
    { id: 's', type: 'spring', group: 'arm', axis: '+X', at: [-30, 0, 4.5], d: 6, wire: 0.6, h: 60, turns: 25, ...more },
  ]),
  joints: [{ id: 'lid', group: 'arm', axis: '-Y', at: [-35, 0, 0], min: 0, max: 90, now }],
});

test('a spring is meshed coarsely next to its body and turns with its hinge', () => {
  const [box, spring] = boxed(0).features;
  const hollow = kernel.build(part([box]));
  for (const now of [0, 90]) {
    const out = kernel.build(boxed(now));
    clean(out);
    assert.equal(out.pieces, 1);
    assert.ok(out.triangles.length / 3 < 25000, `${out.triangles.length / 3} triangles`);
    near(out.volume, hollow.volume + coilVolume(spring), 0.01);
    assert.equal(out.normals.length, out.vertices.length);
    assert.ok(out.triangles.every((i) => i < out.vertices.length / 3));
    // The spring comes after the box, and stays inside it: closed along X, open along Z.
    const [along, across] = now ? [2, 0] : [0, 2];
    const mine = out.vertices.slice(hollow.vertices.length);
    const span = (k) => {
      const vs = mine.filter((v, i) => i % 3 === k);
      return vs.reduce(([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)], [Infinity, -Infinity]);
    };
    const size = (k) => span(k)[1] - span(k)[0];
    near(size(along), 60, 0.01);
    near(size(across), 6, 0.05);
    near(span(along)[0], 5 - (now ? 0 : 35), 0.02);
  }
});

test('a spring is meshed again only when it changes or the part gets much larger or smaller', async (t) => {
  let proto = Solid.prototype;
  while (!Object.hasOwn(proto, 'mesh')) proto = Object.getPrototypeOf(proto);
  const { mock } = t.mock.method(proto, 'mesh');
  const k = await loadKernel();
  const steps = [{ ...coil, h: 6, turns: 2, at: [0, 0, 1.5] }, block(40, 40, 2)];
  let out;
  // How often a build meshes the body, which has only flat faces, and the spring.
  const meshed = (options) => {
    mock.resetCalls();
    out = k.build(part(steps), options);
    clean(out);
    const flat = mock.calls.filter((c) => c.this.faces.every((f) => f.geomType === 'PLANE')).length;
    return { body: flat, spring: mock.callCount() - flat };
  };
  assert.deepEqual(meshed(), { body: 1, spring: 1 });
  steps.push(block(5, 5, 4, { id: 'knob', at: [15, 15, 0] }));
  assert.deepEqual(meshed(), { body: 1, spring: 0 });
  const fresh = (await loadKernel()).build(part(steps));
  // The knob changes the tolerance a little, so the same points may be listed in another order, and not to the last digit.
  const points = ({ vertices }) => Array.from({ length: vertices.length / 3 }, (_, i) => vertices.slice(i * 3, i * 3 + 3));
  const isIn = (list) => (p) => list.some((q) => p.every((v, k) => Math.abs(v - q[k]) < 1e-4));
  const [mine, its] = [points(out), points(fresh)];
  assert.equal(mine.length, its.length);
  assert.ok(mine.every(isIn(its)) && its.every(isIn(mine)), 'the kept mesh has the points of a new one');
  assert.equal(out.triangles.length, fresh.triangles.length);

  const resize = (size) => { steps[1] = block(size, size, 2); };
  resize(44);
  assert.deepEqual(meshed(), { body: 1, spring: 0 });
  resize(48);
  assert.deepEqual(meshed(), { body: 1, spring: 0 });
  resize(54); // little more than the last one, but too far from the size the spring was meshed for
  assert.deepEqual(meshed(), { body: 1, spring: 1 });

  steps[0] = { ...steps[0], d: 9 };
  assert.deepEqual(meshed(), { body: 0, spring: 1 });
  assert.deepEqual(meshed({ fine: true }), { body: 1, spring: 1 });
  resize(50);
  assert.deepEqual(meshed({ fine: true }), { body: 1, spring: 1 });
});

test.slow('a spring that floats free is a separate piece, and one between two pieces joins them', () => {
  const out = kernel.build(boxed(0, { at: [-30, 0, 30] }));
  assert.equal(out.pieces, 2);
  assert.match(out.problems[0].text, /group "arm" is in 2 separate pieces/);
  const plates = [block(20, 20, 2), block(20, 20, 2, { id: 'lid', at: [0, 0, 21] })];
  assert.equal(kernel.build(part(plates)).pieces, 2);
  const joined = kernel.build(part([...plates, { ...coil, at: [0, 0, 1.5] }]));
  clean(joined);
  assert.equal(joined.pieces, 1);
});

test('a spring counts as held where it touches a face or lies in the material, and not where it is loose', () => {
  const short = { ...coil, h: 8, turns: 2 };
  const pieces = (body, at) => kernel.build(part([body, { ...short, at }])).pieces;
  const solid = block(30, 30, 20);
  const hollow = block(30, 30, 20, { hollow: { t: 2, open: '+Z' } });
  assert.equal(pieces(solid, [0, 0, 19.5]), 1); // it reaches into the top
  assert.equal(pieces(solid, [0, 0, 6]), 1); // enclosed, clear of every face
  assert.equal(pieces(solid, [0, 0, 11.95]), 1); // enclosed just below the top
  assert.equal(pieces(solid, [0, 0, 20.1]), 2); // just above it
  assert.equal(pieces(solid, [0, 0, 60]), 2);
  assert.equal(pieces(hollow, [0, 0, 6]), 2); // free in the space inside
});

test('springs in a hollow count as they stand, and only a coil near a face is measured', async () => {
  let coils = 0; // how often a face is measured against a real coil, whose turns are no simple surface
  let all = 0;
  const watched = await loadKernel((r) => ({ measureDistanceBetween: (a, b) => {
    all++;
    if (b.faces.some((f) => !['PLANE', 'CYLINDRE'].includes(f.geomType))) coils++;
    return r.measureDistanceBetween(a, b);
  } }));
  const tray = (w) => block(w, 30, 20, { hollow: { t: 2, open: '+Z' } });
  const short = { ...coil, h: 8, turns: 2 };
  const count = (...steps) => {
    [coils, all] = [0, 0];
    return watched.build(part(steps)).pieces;
  };
  const floor = { ...short, id: 'floor', at: [-20, 0, 1.95] };
  const free = { ...short, id: 'free', at: [0, 0, 6] };
  const side = { ...short, id: 'side', at: [23.05, 0, 6] }; // the wall is at x = 28
  assert.equal(count(tray(60), floor), 1);
  assert.equal(count(tray(60), side), 1);
  assert.equal(count(tray(60), { ...side, at: [22.95, 0, 6] }), 2);
  assert.equal(count(tray(60), free), 2);
  assert.equal(coils, 0);
  // The wire slants past the end of a tilted spring's box, and a pin stands in its space.
  const pin = { id: 'pin', type: 'cylinder', at: [0, 0, 1], d: 4, h: 16 };
  assert.equal(count(tray(60), pin, { ...free, rot: { axis: 'X', deg: 10 } }), 2);
  assert.equal(coils, 0);

  // A bead that lies wholly in the wire touches no face of it.
  const wire = { ...short, wire: 2 }; // after half a turn its middle is at [-4, 0, 2.5]
  assert.equal(count({ id: 'bead', type: 'extrude', at: [-4, 0, 2.4], depth: 0.2, shape: { kind: 'rect', w: 0.2, h: 0.2 } }, wire), 1);

  assert.equal(count(tray(60), floor, free, side), 2);
  // Only what is new is measured.
  count(tray(60), floor, free, { ...side, d: 9 });
  const one = all;
  count(tray(62), floor, free, { ...side, d: 9 });
  assert.ok(one < all, `measured ${one} times for one spring and ${all} times for three`);
  // A copy of a group brings the sleeves of its springs along.
  const twin = { id: 'twin', type: 'copy', of: 'left', group: 'right', mirror: 'X', move: [80, 0, 0] };
  const left = [tray(60), free, side].map((f) => ({ ...f, group: 'left' }));
  assert.equal(count(...left, twin), 4);
});

test('a body with many faces far from a spring is not measured whole to count the pieces', async () => {
  const measured = [];
  const watched = await loadKernel((r) => ({ measureDistanceBetween: (a, b) => (measured.push([a, b]), r.measureDistanceBetween(a, b)) }));
  const holes = { id: 'h', type: 'hole', axis: '-Z', at: [20, 30, 40, 50, 60, 70].flatMap((x) => [[x, -10, 5], [x, 10, 5]]), d: 4 };
  const steps = [block(160, 40, 5), holes];
  watched.build(part(steps));
  measured.length = 0;
  const out = watched.build(part([...steps, { ...coil, h: 8, turns: 2, axis: '+X', at: [-60, 0, 9.9] }]));
  assert.equal(out.pieces, 1);
  const faces = measured.filter(([, b]) => b.faces.length).map(([a]) => a.faces.length); // without the single points
  assert.ok(faces.length > 0 && faces.every((n) => n === 1), `measured shapes of ${faces} faces`);
});

test.slow('a spring that cuts or intersects works on the body', () => {
  const wire = coilVolume(coil);
  const base = block(20, 20, 30);
  const at = [0, 0, 5];
  let out = kernel.build(part([base, { ...coil, op: 'cut', at }]));
  assert.deepEqual(out.problems.filter((p) => p.level === 'error'), []);
  near(out.volume, 12000 - wire, 0.001);
  out = kernel.build(part([base, { ...coil, op: 'intersect', at }]));
  clean(out);
  near(out.volume, wire, 0.03);
});

test('an intersect step that leaves nothing is skipped and reported', () => {
  const rod = (id, more) => ({ id, type: 'extrude', depth: 5, shape: { kind: 'circle', d: 5 }, ...more });
  const error = [{ id: 'i', level: 'error', text: 'it leaves nothing: it does not overlap the part' }];
  for (const more of [{}, { group: 'arm' }]) {
    const box = block(60, 40, 20, more);
    const missed = rod('i', { op: 'intersect', at: [200, 0, 0], ...more });
    let out = kernel.build(part([box, missed]));
    near(out.volume, 48000);
    assert.deepEqual(out.problems, error);
    out = kernel.build(part([box, missed, { id: 'c', type: 'cylinder', at: [0, 0, 20], d: 5, h: 5, ...more }]));
    near(out.volume, 48000 + PI * 2.5 ** 2 * 5);
    assert.equal(out.pieces, 1);
    assert.deepEqual(out.problems, error);
    out = kernel.build(part([box, { ...missed, at: [[0, 0, 0], [200, 0, 0]] }]));
    near(out.volume, 48000);
    assert.deepEqual(out.problems, error);
    out = kernel.build(part([box, { ...missed, at: [0, 0, 0] }]));
    clean(out);
    near(out.volume, PI * 2.5 ** 2 * 5);
  }
});

test('steps after a spring change the body and keep the spring', () => {
  const steps = [{ ...coil, at: [0, 0, 1.5] }, block(20, 20, 2), { id: 'h', type: 'hole', at: [8, 8, 2], d: 2 }];
  const out = kernel.build(part(steps));
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, 800 - PI * 2 + coilVolume(coil), 0.005);
});

test('exports hold a spring next to its body', async () => {
  const out = kernel.build(part([block(20, 20, 2), { ...coil, h: 6, turns: 2, at: [0, 0, 1.5] }]));
  near(out.box[1][2], 7.5, 0.01);
  assert.equal((await kernel.step('sprung plate').text()).match(/MANIFOLD_SOLID_BREP\(/g).length, 2);
  const stl = new DataView(await kernel.stl().data.arrayBuffer());
  let top = 0;
  for (let i = 0; i < stl.getUint32(80, true); i++) top = Math.max(top, stl.getFloat32(84 + i * 50 + 12 + 8, true));
  near(top, 7.5, 0.01);
});

test('loft and rotated steps', () => {
  let out = kernel.build(part([{ id: 'l', type: 'loft', sections: [{ h: 0, shape: { kind: 'rect', w: 20, h: 20 } }, { h: 10, shape: { kind: 'rect', w: 10, h: 10 } }] }]));
  clean(out);
  near(out.volume, (10 / 3) * (400 + 200 + 100));
  out = kernel.build(part([block(20, 10, 5, { rot: { axis: 'Z', deg: 90 } })]));
  boxIs(out, [[-5, -10, 0], [5, 10, 5]]);
});

test('a step with several positions tilts each copy in place, or all of them about a given point', () => {
  const at = [[-30, 0, 0], [0, 0, 0], [30, 0, 0]];
  const [cos, sin] = [Math.cos(PI / 6), Math.sin(PI / 6)];
  const [x, y] = [1.5 * cos + 10 * sin, 1.5 * sin + 10 * cos]; // half the box of a tilted rib
  const ribs = (rot, more) => block(3, 20, 10, { id: 'ribs', at, rot: { axis: 'Z', deg: 30, ...rot }, ...more });
  const plate = block(80, 30, 5);

  let out = kernel.build(part([plate, ribs()]));
  clean(out);
  assert.equal(out.pieces, 1);
  near(out.volume, 80 * 30 * 5 + 3 * 3 * 20 * 5);
  boxIs(out, [[-40, -15, 0], [40, 15, 10]]);
  boxIs(kernel.build(part([ribs()])), [[-30 - x, -y, 0], [30 + x, y, 10]]);
  // Each rib alone, cut out of the row by a block around its own position.
  for (const [c] of at) {
    out = kernel.build(part([ribs(), block(20, 40, 10, { id: 'only', op: 'intersect', at: [c, 0, 0] })]));
    boxIs(out, [[c - x, -y, 0], [c + x, y, 10]]);
  }
  boxIs(kernel.build(part([ribs({}, { repeat: { linear: { count: 2, step: [0, 50, 0] } } })])), [[-30 - x, -y, 0], [30 + x, 50 + y, 10]]);

  out = kernel.build(part([ribs({ about: at[0] })]));
  boxIs(out, [[-30 - x, -y, 0], [-30 + 60 * cos + x, 60 * sin + y, 10]]);
});

test('separate pieces and no-op cuts are called out', () => {
  let out = kernel.build(part([block(10, 10, 5), { id: 'b', type: 'cylinder', at: [50, 0, 0], d: 5, h: 5 }]));
  assert.equal(out.pieces, 2);
  assert.match(out.problems[0].text, /2 separate pieces/);
  out = kernel.build(part([block(10, 10, 5), { id: 'b', type: 'cylinder', op: 'cut', at: [50, 0, 0], d: 5, h: 5 }]));
  assert.match(out.problems[0].text, /removes nothing/);
});

test('a ring of holes that run into each other leaves no stray piece and takes no more than the drills', () => {
  const dome = { id: 's', type: 'sphere', d: 80, hollow: { t: 2, open: '-Z' } };
  const ring = (count) => ({ id: 'h', type: 'hole', d: 3, depth: 20, at: [0, 0, 45], axis: '-Z', rot: { axis: 'X', deg: 25, about: [0, 0, 0] }, repeat: { circle: { count, axis: 'Z' } } });
  const whole = kernel.build(part([dome])).volume;
  const each = whole - kernel.build(part([dome, ring(1)])).volume;
  for (const count of [20, 24]) { // the drills meet in the hollow, and not in the wall
    const out = kernel.build(part([dome, ring(count)]));
    clean(out);
    assert.equal(out.pieces, 1);
    boxIs(out, [[-40, -40, 0], [40, 40, 40]]);
    near(whole - out.volume, each * count, 0.01);
  }
});

test('a group of only bought parts may be in separate pieces', () => {
  const screw = (id, x, more) => ({ id, type: 'bought', part: 'screw M3', len: 10, axis: '+Z', at: [x, 0, 0], group: 'screws', ...more });
  const cube = (id, x, more) => block(10, 10, 5, { id, at: [x, 0, 0], group: 'screws', ...more });
  const loose = (...steps) => {
    const out = kernel.build(part(steps));
    assert.ok(out.problems.every((p) => p.level !== 'error'), JSON.stringify(out.problems));
    return out.problems.filter((p) => p.kind === 'loose').map((p) => [p.loose.group, p.loose.pieces]);
  };
  const three = [screw('a', 0), screw('b', 20), screw('nut', 40, { part: 'nut M3', len: undefined })];
  const copied = { id: 'more', type: 'copy', of: 'screws', group: 'others', move: [0, 50, 0] };
  assert.deepEqual(loose(...three), []);
  assert.deepEqual(loose(...three.map((f) => ({ ...f, group: undefined }))), [], 'in the fixed body');
  assert.deepEqual(loose(...three, copied), [], 'a copy of such a group');
  assert.deepEqual(loose(...three, cube('hidden', 60, { off: true })), [], 'a hidden step adds nothing');

  assert.deepEqual(loose(cube('a', 0), cube('b', 20)), [['screws', 2]]);
  assert.deepEqual(loose(cube('a', 0), screw('b', 20)), [['screws', 2]]);
  assert.deepEqual(loose(cube('a', 0), screw('b', 20), copied), [['screws', 2], ['others', 2]]);
  assert.deepEqual(loose(...three, cube('c', 0, { group: 'others' }), copied), [['others', 4]]);
});

test('separate pieces are only counted once the model is shown, and once for each group', async () => {
  let looks = 0;
  const k = await loadKernel((r) => ({ measureDistanceBetween: (...a) => (looks++, r.measureDistanceBetween(...a)) }));
  const steps = [block(10, 10, 5), { ...coil, id: 'loose', at: [50, 0, 0] }, { ...coil, group: 'arm', at: [100, 0, 4.95] }, block(10, 10, 5, { id: 'foot', group: 'arm', at: [100, 0, 0] })];
  const found = [{ id: null, level: 'warning', kind: 'loose', groups: [''], loose: { group: '', pieces: 2 }, text: 'the part is in 2 separate pieces that do not touch' }];
  const out = k.build(part(steps), { later: true });
  clean(out);
  assert.equal(out.pieces, undefined);
  assert.equal(looks, 0);
  assert.deepEqual(look(k), found);
  assert.ok(looks > 0);
  looks = 0;
  const now = k.build(part(steps));
  assert.deepEqual([now.pieces, now.problems], [3, found]);
  assert.equal(looks, 0, 'no group changed');

  // One plain block leaves nothing else to look at.
  k.build(part([block(20, 10, 5)]), { later: true });
  const check = k.check();
  assert.deepEqual([check.next().done, check.next().done], [false, true], 'it pauses after a group, so a newer build can stop it');
  assert.equal(k.check().next().done, true, 'the group is not counted again');
});

const floater = (z, more = {}) => ({ id: 'disc', type: 'cylinder', group: 'turn', at: [0, 0, z], d: 30, h: 5, ...more });
const saysFloating = (steps, ...want) => assert.deepEqual(kernel.build(part(steps)).problems.map((p) => p.text), want);

test('a piece that hangs in the air is reported with what is nearest and the gap', () => {
  const base = block(40, 40, 20);
  saysFloating([base, floater(30)], '"turn" floats 10 mm away from the fixed body, nothing holds it');
  saysFloating([base, floater(20.5)]);
  saysFloating([base, floater(20)]);
  // What hangs together is told once, and what stands on the ground can be any piece.
  const arm = block(10, 10, 30, { id: 'arm', group: 'arm', at: [0, 0, 35.5] });
  saysFloating([base, floater(30), arm], '"turn" and "arm" float in the air together, nothing holds them: "turn" is 10 mm away from the fixed body');
  saysFloating([{ ...base, group: 'foot' }, floater(30, { group: undefined })], 'the fixed body floats 10 mm away from "foot", nothing holds it');
  // The post holds it, and while that is hidden nobody can tell.
  const post = block(5, 5, 10, { id: 'post', group: 'post', at: [0, 0, 20] });
  saysFloating([base, floater(30), post]);
  saysFloating([base, floater(30), { ...post, off: true }]);
});

test('what floats, how far and from what are told as fields too', () => {
  const arm = block(10, 10, 30, { id: 'arm', group: 'arm', at: [0, 0, 35.5] });
  const [{ floating }] = kernel.build(part([block(40, 40, 20), floater(30.04), arm])).problems;
  assert.deepEqual(floating, { groups: ['turn', 'arm'], closest: 'turn', nearest: '', gap: 10 });
});

test('a spring holds the piece on top of it', () => {
  const spring = { id: 'coil', type: 'spring', at: [0, 0, 19.95], d: 12, wire: 1.5, h: 20.1, turns: 6 };
  saysFloating([block(40, 40, 20), spring, floater(40)]);
  saysFloating([block(40, 40, 20), spring, floater(50)], '"turn" floats 10 mm away from the fixed body, nothing holds it');
});

test('a lid on its box or beside it on the ground does not float', () => {
  const box = block(40, 40, 20, { hollow: { t: 2, open: ['+Z'] } });
  const lid = (at) => block(40, 40, 3, { id: 'lid', group: 'lid', at });
  saysFloating([box, lid([0, 0, 20])]);
  saysFloating([box, lid([70, 0, 0])]);
  // A piece deep inside another is held by it, though no faces are close, and one in a hollow is not.
  const ball = { id: 'ball', type: 'sphere', group: 'ball', at: [0, 0, 20], d: 6 };
  assert.ok(kernel.build(part([block(40, 40, 40), ball])).problems.every((p) => p.kind !== 'floating'));
  saysFloating([block(40, 40, 40, { hollow: { t: 2, open: ['+Z'] } }), ball], '"ball" floats 15 mm away from the fixed body, nothing holds it');
});

test('two groups that touch are settled by a measurement or two, and only once', async () => {
  let looks = 0;
  const k = await loadKernel((r) => ({ measureDistanceBetween: (...a) => (looks++, r.measureDistanceBetween(...a)) }));
  const steps = [block(40, 40, 20), floater(20)];
  k.build(part(steps), { later: true });
  looks = 0;
  assert.deepEqual(look(k), []);
  assert.ok(looks <= 2, `${looks} measurements`);
  looks = 0;
  k.build(part(steps), { later: true });
  assert.deepEqual(look(k), []);
  assert.equal(looks, 0);
  k.build(part([block(40, 40, 20), floater(0, { at: [70, 0, 0] })]), { later: true });
  looks = 0;
  assert.deepEqual(look(k), []);
  assert.equal(looks, 0, 'what stands on the ground needs no measuring');
});

test('a row of cuts that goes right through a plate still leaves two pieces', () => {
  const slot = (step) => ({ id: 'slot', type: 'extrude', op: 'cut', at: [0, -8, -1], depth: 12, shape: { kind: 'rect', w: 4, h: 12 }, repeat: { linear: { count: 3, step: [0, step, 0] } } });
  const out = kernel.build(part([block(60, 24, 10), slot(8)]));
  assert.equal(out.pieces, 2);
  assert.deepEqual(out.problems.map((p) => p.text), ['the part is in 2 separate pieces that do not touch']);
  boxIs(out, [[-30, -12, 0], [30, 12, 10]]);
  near(out.volume, 56 * 24 * 10);
});

test('copies of a cut that miss the part are counted, with the centre of the first', () => {
  const says = (text, ...steps) => {
    const out = kernel.build(part([block(60, 40, 20), ...steps]));
    assert.deepEqual(out.problems, [{ id: steps.at(-1).id, level: 'warning', text }]);
    return out;
  };
  const hole = { id: 'h', type: 'hole', at: [[0, 0, 20], [200, 0, 20]], d: 5 };
  const groove = { id: 'g', type: 'extrude', op: 'cut', at: [0, 0, 18], depth: 4, shape: { kind: 'rect', w: 2, h: 50 } };
  const row = (count, step) => ({ repeat: { linear: { count, step: [step, 0, 0] } } });
  near(says('1 of 2 copies do not touch the part, the first one with its centre at [200, 0, 20]', hole).volume, 48000 - PI * 6.25 * 20);
  says('1 of 2 copies do not touch the part, the first one with its centre at [200, 0, 10]', { ...hole, cbore: { d: 10, depth: 3 } });
  says('2 of 6 copies do not touch the part, the first one with its centre at [40, 0, 20]', { ...groove, ...row(6, 10) });
  says('14 of 30 copies do not touch the part, the first one with its centre at [32, 0, 20]', { ...groove, ...row(30, 2), shape: { kind: 'rect', w: 1, h: 50 } });
  // The box of the part reaches over the corner that was cut away, so only measuring finds this one.
  const corner = { id: 'c', type: 'extrude', op: 'cut', at: [20, 10, 0], depth: 20, shape: { kind: 'rect', w: 20, h: 20 } };
  says('1 of 2 copies do not touch the part, the first one with its centre at [22, 12, 20]', corner, { ...hole, at: [[0, 0, 20], [22, 12, 20]] });
});

test('copies just outside a body with rounded edges are counted, and its exact box is only found for that', async () => {
  let exact = 0;
  const watched = await loadKernel((r) => ({
    measureVolume: (s) => {
      if (!Object.hasOwn(s, 'boundingBox')) {
        Object.defineProperty(s, 'boundingBox', { get: () => (exact++, Reflect.get(Object.getPrototypeOf(s), 'boundingBox', s)) });
      }
      return r.measureVolume(s);
    },
  }));
  const rounded = [block(60, 40, 20), { id: 'v', type: 'fillet', r: 8, edges: { dir: 'Z' } }, { id: 'a', type: 'fillet', r: 3, edges: 'all' }];
  // The quick box of this body reaches to x = 30.66, and the exact one to x = 30.
  const grooves = (x, count) => ({
    id: 'g', type: 'extrude', op: 'cut', at: [x, 0, 18], depth: 4, shape: { kind: 'rect', w: 1, h: 50 }, repeat: { linear: { count, step: [-1.5, 0, 0] } },
  });
  const looks = (...steps) => {
    exact = 0;
    return [watched.build(part([...rounded, ...steps])).problems.map((p) => p.text), exact];
  };
  looks(); // the rounding is kept from here on. The size shown comes from the faces, not from the whole body
  for (const count of [2, 21]) {
    const [texts, more] = looks(grooves(30.8, count));
    assert.deepEqual(texts, [`1 of ${count} copies do not touch the part, the first one with its centre at [30.8, 0, 20]`]);
    assert.equal(more, count === 2 ? 1 : 0); // it is kept for the next cut
  }
  assert.deepEqual(looks(grooves(20, 2)), [[], 0]);
});

test('a moved row of holes also says which ones still miss', () => {
  const out = kernel.build(part([block(60, 40, 20), { id: 'h', type: 'hole', at: [[0, 0, 50], [200, 0, 50]], d: 5, depth: 4 }]));
  assert.deepEqual(out.problems.map((p) => p.text.split(',')[0]), ['its start point missed the part', '1 of 2 copies do not touch the part']);
});

test('copies that miss the part are only looked for once the model is shown, and once for each cut', async () => {
  let looks = 0;
  const watched = await loadKernel((r) => ({ measureDistanceBetween: (a, b) => {
    if (a.faces.length) looks++; // a point only tells whether cuts can go in at once
    return r.measureDistanceBetween(a, b);
  } }));
  // Cut away at the corner, so that the copy over it is only found by measuring.
  const corner = { id: 'c', type: 'extrude', op: 'cut', at: [20, 10, 0], depth: 20, shape: { kind: 'rect', w: 20, h: 20 } };
  const holes = { id: 'h', type: 'hole', at: [[0, 0, 20], [22, 12, 20]], d: 5 };
  const p = part([block(60, 40, 20), corner, holes]);
  const out = watched.build(p, { later: true });
  clean(out);
  near(out.volume, 40000 - PI * 6.25 * 20);
  assert.equal(looks, 0);
  const found = [{ id: 'h', level: 'warning', text: '1 of 2 copies do not touch the part, the first one with its centre at [22, 12, 20]' }];
  assert.deepEqual(look(watched), found);
  assert.ok(looks > 0);
  looks = 0;
  p.features.push({ id: 'top', type: 'sphere', at: [0, 0, 20], d: 8 });
  clean(watched.build(p, { later: true }));
  assert.deepEqual(look(watched), found);
  assert.equal(looks, 0, 'the cut came from the cache, with its warning');
  // One that was moved onto the part says so at once, and which copies still miss later.
  const moved = watched.build(part([block(60, 40, 20), { ...holes, at: [[0, 0, 50], [200, 0, 50]], depth: 4 }]), { later: true });
  assert.deepEqual(moved.problems.map((w) => w.text.split(',')[0]), ['its start point missed the part']);
  assert.deepEqual(look(watched).map((w) => w.text.split(',')[0]), ['1 of 2 copies do not touch the part']);
  // A cut that removes nothing is an error, which does not wait.
  const none = watched.build(part([block(60, 40, 20), { ...holes, at: [[200, 0, 20], [300, 0, 20]] }]), { later: true });
  assert.deepEqual(none.problems.map((w) => [w.id, w.level]), [['h', 'error']]);
  assert.deepEqual(look(watched), []);
});

test('a row of cuts that all touch the part is not reported', () => {
  const row = { linear: { count: 4, step: [10, 0, 0] } };
  const groove = { id: 'g', type: 'extrude', op: 'cut', at: [0, 0, 18], depth: 4, shape: { kind: 'rect', w: 2, h: 50 }, repeat: row };
  clean(kernel.build(part([block(60, 40, 20), groove]))); // the last one runs off the edge
  const holes = { id: 'h', type: 'hole', at: [[-10, 0, 20], [10, 0, 20]], d: 5 };
  clean(kernel.build(part([block(60, 40, 20, { hollow: { t: 2, open: '-Z' } }), holes])));
  clean(kernel.build(part([block(60, 40, 20), { id: 's', type: 'shell', t: 2, open: ['+Z'] }, { ...holes, axis: '+Z', at: [[-10, 0, 0], [10, 0, 0]] }])));
  // Bubbles wholly inside a body that was cut before.
  clean(kernel.build(part([block(60, 40, 20), { ...holes, at: [25, 15, 20] }, { id: 'b', type: 'sphere', op: 'cut', at: [-10, 0, 10], d: 4, repeat: { linear: { count: 2, step: [10, 0, 0] } } }])));
});

test('changing one size rebuilds correctly from the cache', () => {
  const p = part([block('w', 30, 10), { id: 'h', type: 'hole', at: [0, 0, 10], d: 'd' }], { w: { value: 40, unit: 'mm' }, d: { value: 8, unit: 'mm' } });
  near(kernel.build(p).volume, 12000 - PI * 160);
  p.params.d.value = 10;
  near(kernel.build(p).volume, 12000 - PI * 250);
  p.params.w.value = 50;
  near(kernel.build(p).volume, 15000 - PI * 250);
  p.features.pop();
  near(kernel.build(p).volume, 15000);
  const out = kernel.build(p, { ghosts: ['base'] });
  assert.equal(out.ghosts.base.length, 1);
});

test('a row of cuts can be built and highlighted at once', () => {
  const out = kernel.build(part([
    block(100, 20, 5),
    { id: 'ridges', type: 'extrude', op: 'cut', at: [0, 0, 4], depth: 2, shape: { kind: 'rect', w: 2, h: 30 }, repeat: { linear: { count: 19, step: [5, 0, 0], centered: true } } },
  ]), { ghosts: ['ridges'] });
  clean(out);
  near(out.volume, 10000 - 19 * 2 * 20);
  assert.equal(out.ghosts.ridges.length, 19);
  assert.ok(out.ghosts.ridges.every((g) => g.triangles.length > 0));
});

test('a highlight that cannot be meshed is skipped and the part survives', async () => {
  const broken = await loadKernel((r) => ({
    makeCylinder: (...args) => Object.assign(r.makeCylinder(...args), { mesh: () => { throw new Error('no mesh'); } }),
  }));
  const p = part([block(40, 40, 10), { id: 'c', type: 'cylinder', op: 'cut', d: 8, h: 10 }]);
  const out = broken.build(p, { ghosts: ['base', 'c'] });
  clean(out);
  near(out.volume, 16000 - PI * 160);
  assert.equal(out.ghosts.base.length, 1);
  assert.deepEqual(out.ghosts.c, []);
});

// A 40 x 20 x 5 base with an arm of 30 x 10 x 4 lying on it, hinged at the base's left end.
const hinged = (now, more = [], params) => ({
  ...part([block(40, 20, 5), block(30, 10, 4, { id: 'top', group: 'arm', at: [-5, 0, 5] }), ...more], params),
  joints: [{ id: 'lid', group: 'arm', axis: '-Y', at: [-20, 0, 5], min: 0, max: 90, now }],
});

test('a group turns on its hinge as its own body', () => {
  let out = kernel.build(hinged(0));
  clean(out);
  boxIs(out, [[-20, -10, 0], [20, 10, 9]]);
  near(out.volume, 4000 + 1200);
  out = kernel.build(hinged(90));
  clean(out);
  boxIs(out, [[-24, -10, 0], [20, 10, 35]]);
  near(out.volume, 4000 + 1200);
  boxIs(kernel.build(hinged(500)), [[-24, -10, 0], [20, 10, 35]]);
  const alone = hinged(90);
  alone.features.shift();
  boxIs(kernel.build(alone), [[-24, -5, 5], [-20, 5, 35]]);
});

test('the report tells which triangles and lines are whose, without gaps, and in which shade', () => {
  const p = {
    ...part([
      block(60, 40, 20),
      block(5, 5, 5, { id: 'knob', group: 'knob', off: true }),
      block(60, 40, 6, { id: 'lid', group: 'lid', at: [0, 0, 20] }),
      { id: 'lid_coil', type: 'spring', group: 'lid', at: [0, 0, 26], d: 8, wire: 1, h: 10, turns: 3 },
      { id: 'coil', type: 'spring', at: [0, 0, -10], d: 8, wire: 1, h: 10, turns: 3 },
    ]),
    joints: [{ id: 'hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 90 }],
  };
  const out = kernel.build(p, { later: true });
  const shades = shadesOf(p);
  assert.deepEqual(out.groups.map((g) => [g.name, g.shade]), [['', shades.get('')], ['lid', shades.get('lid')]]);
  for (const kind of ['triangles', 'lines']) {
    let at = 0;
    for (const { [kind]: [start, count] } of out.groups) {
      assert.equal(start, at);
      assert.ok(count > 0);
      at += count;
    }
    assert.equal(at * 3, out[kind].length);
  }
  // Standing open, all of the lid is above the hinge and all of the box below it.
  const heights = ({ triangles: t, lines: l }) => [
    [...out.triangles.slice(t[0] * 3, (t[0] + t[1]) * 3)].map((i) => out.vertices[i * 3 + 2]),
    [...out.lines.slice(l[0] * 3, (l[0] + l[1]) * 3)].filter((v, i) => i % 3 === 2),
  ];
  const [box, lid] = out.groups.map(heights);
  for (const list of box) assert.ok(list.every((z) => z < 20.001));
  for (const list of lid) assert.ok(list.every((z) => z > 19.999));
});

test('each group is told apart in the mesh, with its own box where the joint puts it', () => {
  const out = kernel.build(hinged(90, [{ id: 'wire', type: 'cylinder', at: [15, 0, 5], d: 2, depth: 3 }]));
  clean(out);
  assert.deepEqual(out.groups.map((g) => g.name), ['', 'arm']);
  boxIs(out.groups[0], [[-20, -10, 0], [20, 10, 8]]);
  boxIs(out.groups[1], [[-24, -5, 5], [-20, 5, 35]]);
  const [body, arm] = out.groups;
  assert.deepEqual([body.triangles[0], arm.triangles[0], (arm.triangles[0] + arm.triangles[1]) * 3], [0, body.triangles[1], out.triangles.length]);
  assert.deepEqual([body.lines[0], arm.lines[0], (arm.lines[0] + arm.lines[1]) * 3], [0, body.lines[1], out.lines.length]);
  for (const [name, { box, triangles: [from, count] }] of [['body', body], ['arm', arm]]) {
    const xs = [...out.triangles.slice(from * 3, (from + count) * 3)].map((i) => out.vertices[i * 3]);
    near(Math.min(...xs), box[0][0], 0.01, name);
    near(Math.max(...xs), box[1][0], 0.01, name);
  }
});

test('steps change only the body of their own group', () => {
  const hole = { id: 'h', type: 'hole', at: [0, 0, 9], d: 4 };
  near(kernel.build(hinged(0, [{ ...hole, group: 'arm' }])).volume, 5200 - PI * 4 * 4);
  near(kernel.build(hinged(0, [hole])).volume, 5200 - PI * 4 * 5);
  const out = kernel.build(hinged(0, [{ id: 'f', type: 'fillet', r: 2, edges: { dir: 'Z' }, group: 'arm' }, { id: 's', type: 'shell', t: 1, open: '+Z' }]));
  clean(out);
  near(out.volume, 4000 - 38 * 18 * 4 + 1200 - (16 - PI * 4) * 4);
  assert.match(kernel.build(hinged(0, [{ ...hole, group: 'lever' }])).problems[0].text, /no solid to cut/);
});

test('pieces are counted within a group, not between groups', () => {
  const far = { id: 'far', type: 'sphere', at: [100, 0, 0], d: 5 };
  clean(kernel.build(hinged(0, [{ ...far, group: 'knob' }])));
  assert.match(kernel.build(hinged(0, [{ ...far, group: 'arm' }])).problems[0].text, /group "arm" is in 2 separate pieces/);
});

// A block of 10 x 8 x 6 beside x = 0 in the group "left", and its twin in the group "right".
const twin = { id: 'right_bud', type: 'copy', of: 'left', group: 'right', mirror: 'X' };
const leftBud = block(10, 8, 6, { id: 'left_bud', group: 'left', at: [-20, 0, 0] });

test('a copy is the finished body of another group, mirrored or moved, wherever its step stands', () => {
  const corner = block(4, 4, 6, { id: 'corner', group: 'left', op: 'cut', at: [-24, 3, 0] });
  const left = kernel.build(part([leftBud, corner]));
  for (const list of [[leftBud, corner, twin], [twin, leftBud, corner], [leftBud, twin, corner]]) {
    const out = kernel.build(part(list), { ghosts: ['right_bud'] });
    clean(out);
    near(out.volume, 2 * left.volume);
    boxIs(out, [[-25, -4, 0], [25, 4, 6]]);
    assert.equal(out.pieces, 2);
    assert.equal(out.ghosts.right_bud.length, 1);
    const inCorner = (x) => measureDistanceBetween(kernel.body(), makeVertex([x, 3.5, 3])) > 0.5;
    assert.deepEqual([-24.5, 24.5, 15.5].map(inCorner), [true, true, false], 'the cut corner is mirrored too');
  }
  const { mirror: _, ...moved } = twin;
  const out = kernel.build(part([leftBud, { ...moved, shift: ['gap', 0, 5] }], { gap: { value: 3, unit: 'cm' } }));
  clean(out);
  boxIs(out, [[-25, -4, 0], [15, 4, 11]]);
});

test('a change to the first shows in the copy, and a step in the copy leaves the first alone', () => {
  const hole = (id, group, x) => ({ id, type: 'hole', group, at: [x, 0, 6], d: 4 });
  const drilled = PI * 4 * 6;
  near(kernel.build(part([leftBud, twin])).volume, 960);
  near(kernel.build(part([leftBud, twin, hole('h', 'left', -20)])).volume, 960 - 2 * drilled);
  near(kernel.build(part([leftBud, twin, hole('h', 'right', 20)])).volume, 960 - drilled);
  const sized = part([twin, { ...leftBud, depth: 'h' }], { h: { value: 6, unit: 'mm' } });
  near(kernel.build(sized).volume, 960);
  sized.params.h.value = 12;
  near(kernel.build(sized).volume, 1920);
});

test('a copy takes the springs along', () => {
  const coil = { id: 'coil', type: 'spring', group: 'left', at: [-20, 0, 5.5], d: 5, wire: 1, h: 12, turns: 5 };
  const left = kernel.build(part([leftBud, coil]));
  const out = kernel.build(part([leftBud, coil, twin]));
  clean(out);
  near(out.volume, 2 * left.volume, 1e-3);
  assert.equal(out.pieces, 2);
  near(out.box[1][2], left.box[1][2]);
});

test('each of a pair moves by its own joint', () => {
  const slide = (group, axis, now) => ({ id: `${group}_slide`, type: 'slide', group, axis, min: 0, max: 30, now });
  const at = (left, right) => kernel.build({ ...part([leftBud, twin]), joints: [slide('left', '-X', left), slide('right', '+Z', right)] });
  boxIs(at(0, 0), [[-25, -4, 0], [25, 4, 6]]);
  boxIs(at(10, 0), [[-35, -4, 0], [25, 4, 6]]);
  boxIs(at(0, 7), [[-25, -4, 0], [25, 4, 13]]);
});

test('a copy that cannot be made says why, and the rest is built', () => {
  const problem = (...list) => {
    const { problems } = kernel.build(part([leftBud, ...list]));
    assert.ok(problems.length > 0 && problems.every((p) => p.level === 'error'));
    return problems[0].text;
  };
  assert.match(problem({ ...twin, of: 'lid' }), /there is no group "lid" to copy/);
  assert.match(problem({ ...twin, of: undefined }), /needs "of"/);
  assert.match(problem({ ...twin, group: 'left' }), /group "left" cannot copy itself/);
  assert.match(problem({ ...twin, id: 'a', of: 'b', group: 'a' }, { ...twin, id: 'b', of: 'a', group: 'b' }), /in a circle/);
  assert.match(problem({ ...twin, mirror: undefined }), /needs "mirror":"X", "rot" or "move"/);
  assert.match(problem({ ...twin, mirror: undefined, shift: 5 }), /must be \[x,y,z\]/);
  near(kernel.build(part([leftBud, { ...twin, of: 'lid' }])).volume, 480);
  near(kernel.build(part([leftBud, twin])).volume, 960, 1e-4); // the refusals leave nothing behind
});

test('a group is built after the one it copies', () => {
  const step = (group, of) => ({ id: `${group}_${of}`, group, ...(of ? { type: 'copy', of } : { type: 'sphere' }) });
  assert.deepEqual(groupOrder([step('c', 'b'), step(), step('b', 'a'), step('a')]), ['a', 'b', 'c', '']);
  assert.deepEqual(groupOrder([step('a', 'b'), step('b', 'a'), step('d', 'gone')]), ['b', 'a', 'd']);
});

test('turning a hinge rebuilds no steps', async () => {
  let made = 0;
  const watched = await loadKernel((r) => ({ drawRoundedRectangle: (...a) => (made++, r.drawRoundedRectangle(...a)) }));
  const params = { x: { value: -20, unit: 'mm' } };
  const p = hinged(0, [], params);
  p.joints[0].at[0] = 'x';
  watched.build(p);
  assert.equal(made, 2);
  for (const now of [30, 90, 0, 90]) {
    p.joints[0].now = now;
    near(watched.build(p).volume, 5200);
  }
  boxIs(watched.build(p), [[-24, -10, 0], [20, 10, 35]]);
  params.x.value = -30;
  boxIs(watched.build(p), [[-34, -10, 0], [20, 10, 45]]);
  assert.equal(made, 2);
});

test.slow('turning a hinge meshes nothing again and gives what a fresh kernel gives', async () => {
  let Shape;
  const watched = await loadKernel((r) => (Shape = Object.getPrototypeOf(r.Solid.prototype), {}));
  while (!Object.hasOwn(Shape, 'mesh')) Shape = Object.getPrototypeOf(Shape);
  const { mesh, meshEdges } = Shape;
  let meshed = 0;
  Shape.mesh = function (...a) { meshed++; return mesh.apply(this, a); };
  Shape.meshEdges = function (...a) { meshed++; return meshEdges.apply(this, a); };
  try {
    const p = boxed(0, { h: 20, turns: 3 });
    p.features.push(block(90, 30, 3, { id: 'foot', at: [0, 0, -3] }), { id: 'knob', type: 'cylinder', group: 'arm', axis: '+Y', at: [30, 8, 6], d: 8, h: 6 });
    const first = watched.build(p);
    clean(first);
    assert.ok(meshed > 0);
    const tolerance = Math.hypot(...first.box[1].map((v, k) => v - first.box[0][k])) / 1500;
    for (const now of [1, 37, 90, 0]) {
      p.joints[0].now = now;
      meshed = 0;
      const out = watched.build(p);
      assert.equal(meshed, 0, `meshed again at ${now} degrees`);
      const fresh = (await loadKernel()).build(p);
      for (const name of ['vertices', 'normals', 'lines']) {
        assert.equal(out[name].length, fresh[name].length);
        assert.ok(out[name].every((v, i) => Math.abs(v - fresh[name][i]) < tolerance), `${name} at ${now} degrees`);
      }
      assert.deepEqual(out.triangles, fresh.triangles);
      near(out.volume, first.volume);
      assert.equal(out.pieces, first.pieces);
      // The exact shape, turned by the CAD engine itself.
      const exact = watched.body().boundingBox.bounds;
      out.box.flat().forEach((v, i) => assert.ok(Math.abs(v - exact.flat()[i]) < 1e-3, `box ${JSON.stringify([out.box, exact])}`));
      // Giving the arrays away, as the worker does, leaves the next build whole.
      structuredClone(out, { transfer: [out.vertices, out.normals, out.triangles, out.lines].map((a) => a.buffer) });
    }
  } finally {
    Object.assign(Shape, { mesh, meshEdges });
  }
});

test('the mesh says which triangles and edge lines are of which group', () => {
  const p = part([
    block(60, 40, 20, { hollow: { t: 2, open: '+Z' } }),
    block(60, 40, 4, { id: 'lid', group: 'lid', at: [0, 0, 20] }),
    { ...coil, h: 15, turns: 3, at: [0, 0, 2] },
  ]);
  p.joints = [{ id: 'hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 60 }];
  const out = kernel.build(p);
  assert.deepEqual(out.problems.filter((x) => x.level === 'error'), []);
  assert.deepEqual(out.groups.map((g) => g.name), ['', 'lid']);
  let [triangle, line] = [0, 0];
  for (const { name, triangles, lines } of out.groups) {
    assert.deepEqual([triangles[0], lines[0]], [triangle, line], 'each range begins where the last one ends');
    assert.ok(triangles[1] > 0 && lines[1] > 0);
    triangle += triangles[1];
    line += lines[1];
    const alone = kernel.build({ ...p, features: p.features.filter((f) => (f.group ?? '') === name) });
    const inBox = (list, i) => [0, 1, 2].every((k) => list[i * 3 + k] > alone.box[0][k] - 0.05 && list[i * 3 + k] < alone.box[1][k] + 0.05);
    assert.ok(out.triangles.slice(triangles[0] * 3, triangle * 3).every((i) => inBox(out.vertices, i)), `triangles of "${name}"`);
    for (let i = lines[0]; i < line; i++) assert.ok(inBox(out.lines, i), `edge lines of "${name}"`);
  }
  assert.deepEqual([triangle, line], [out.triangles.length / 3, out.lines.length / 3]);
});

test('a sliding joint moves the kept mesh, the box and the exported body', () => {
  const p = hinged(0);
  Object.assign(p.joints[0], { type: 'slide', axis: '-X', max: 30 });
  const first = kernel.build(p);
  p.joints[0].now = 25;
  const out = kernel.build(p);
  clean(out);
  boxIs(out, [[-45, -10, 0], [20, 10, 9]]);
  near(out.volume, first.volume);
  assert.equal(out.normals.length, first.normals.length);
  assert.ok(out.normals.every((v, i) => v === first.normals[i])); // 0 and -0 are the same here
  near(Math.min(...out.vertices.filter((v, i) => i % 3 === 0)), -45);
  boxIs({ box: kernel.body().boundingBox.bounds }, out.box);
});

test('a lid with a rise stands higher after each turn, in the mesh, the box and the exported body', () => {
  const lid = (now, more) => {
    const p = hinged(0);
    Object.assign(p.joints[0], { axis: '+Z', at: [-5, 0, 5], max: 1080, now, ...more });
    return kernel.build(p);
  };
  const first = lid(0, { rise: 4 });
  const out = lid(720, { rise: 4 });
  clean(out);
  near(out.volume, first.volume);
  boxIs(out, [[-20, -10, 0], [20, 10, 17]]);
  boxIs({ box: kernel.body().boundingBox.bounds }, out.box);
  near(Math.max(...out.vertices.filter((v, i) => i % 3 === 2)), 17);
  boxIs(lid(90, { rise: -4 }), [[-20, -15, 0], [20, 15, 8]]);
  boxIs(lid(720), [[-20, -10, 0], [20, 10, 9]]);
  assert.ok(lid(90, { rise: 'nope' }).problems.some((p) => p.id === 'lid' && p.level === 'error'));
});

// The hinged arm with a 6 x 6 x 4 pusher on top of it, which slides along the arm.
function pushed(angle, slide, on = 'arm') {
  const p = hinged(angle, [block(6, 6, 4, { id: 'push', group: 'pusher', at: [5, 0, 9] })]);
  p.joints.unshift({ id: 'slide', type: 'slide', group: 'pusher', on, axis: '+X', min: 0, max: 20, now: slide });
  return p;
}
const only = (p, group) => ({ ...p, features: p.features.filter((f) => f.group === group) });

test('a piece goes along with the moving piece that carries it', () => {
  boxIs(kernel.build(only(pushed(0, 0), 'pusher')), [[2, -3, 9], [8, 3, 13]]);
  boxIs(kernel.build(only(pushed(90, 0), 'pusher')), [[-28, -3, 27], [-24, 3, 33]]);
  boxIs(kernel.build(only(pushed(90, 10), 'pusher')), [[-28, -3, 37], [-24, 3, 43]]);
  boxIs(kernel.build(only(pushed(90, 10, undefined), 'arm')), [[-24, -5, 5], [-20, 5, 35]]);
  for (const angle of [37, 38]) {
    const out = kernel.build(pushed(angle, 10));
    clean(out);
    boxIs(out, kernel.body().boundingBox.bounds);
    const heights = out.vertices.filter((v, i) => i % 3 === 2);
    near(Math.max(...heights), out.box[1][2], 1e-3);
  }
});

test('a flap on a slanted axis stands where that turns it, and a letter written as a direction is the same', () => {
  const steps = [block(100, 100, 2, { at: [0, 0, -2] }), { ...block(10, 10, 4), id: 'flap', group: 'flap', at: [20, 0, 0] }];
  const build = (joint, params) => kernel.build({ ...part(steps, params), joints: [{ id: 'j', group: 'flap', at: [0, 0, 0], min: 0, max: 180, now: 180, ...joint }] });
  const flapBox = (out) => out.groups.find((g) => g.name === 'flap').box;
  const same = (a, b) => a.flat().forEach((v, i) => near(v, b.flat()[i]));
  const turned = build({ axis: [1, 1, 0] });
  clean(turned);
  same(flapBox(turned), [[-5, 15, -4], [5, 25, 0]]); // half a turn about x = y swaps x and y
  same(flapBox(build({ axis: ['side', 7, 0] }, { side: { value: 7, unit: 'mm' } })), [[-5, 15, -4], [5, 25, 0]]);
  same(flapBox(build({ type: 'slide', axis: [3, 0, 4], now: 10 })), [[21, -5, 8], [31, 5, 12]]);
  for (const more of [{ now: 30 }, { type: 'slide', now: 30 }]) same(flapBox(build({ axis: [1, 0, 0], ...more })), flapBox(build({ axis: '+X', ...more })));
  const lost = build({ axis: ['side', 0, 0] }, { side: { value: 0, unit: 'mm' } });
  assert.match(lost.problems.find((p) => p.id === 'j').text, /points nowhere/);
  same(flapBox(lost), [[15, -5, 0], [25, 5, 4]]);
});

test('a piece is carried through every piece in between, and stays put on one without a joint', () => {
  const p = pushed(90, 10);
  p.joints.push({ id: 'lift', type: 'slide', group: 'tray', axis: '+Z', min: 0, max: 50, now: 7 });
  p.joints[1].on = 'tray';
  boxIs(kernel.build(only(p, 'pusher')), [[-28, -3, 44], [-24, 3, 50]]);
  boxIs(kernel.build(only(pushed(90, 10, 'shelf'), 'pusher')), [[12, -3, 9], [18, 3, 13]]);
});

test('a block fixed on an arm that hangs on a turning base ends where the arm takes it', () => {
  const [base, arm, motor] = [block(20, 20, 10, { id: 'foot', group: 'base' }), block(40, 6, 4, { id: 'beam', group: 'arm', at: [20, 0, 10] }), block(8, 6, 10, { id: 'can', group: 'motor', at: [36, 0, 14] })];
  const joints = (turn, lift) => [
    { id: 'motor_mount', type: 'fixed', group: 'motor', on: 'arm', min: 0, max: 0, now: 0 },
    { id: 'arm_lift', group: 'arm', on: 'base', axis: '-Y', at: [0, 0, 10], min: 0, max: 90, now: lift },
    { id: 'base_turn', group: 'base', axis: '+Z', at: [0, 0, 0], min: 0, max: 180, now: turn },
  ];
  const at = (turn, lift) => kernel.build(only({ ...part([base, arm, motor]), joints: joints(turn, lift) }, 'motor'));
  boxIs(at(0, 0), [[32, -3, 14], [40, 3, 24]]);
  boxIs(at(0, 90), [[-14, -3, 42], [-4, 3, 50]]);
  boxIs(at(90, 90), [[-3, -14, 42], [3, -4, 50]]);
  const whole = kernel.build({ ...part([base, arm, motor]), joints: joints(90, 90) });
  assert.deepEqual(whole.problems.filter((p) => p.level === 'error' || p.id === 'motor_mount'), []);
});

test.slow('an intersect that would leave a group empty is skipped, and harms neither it nor the others', async () => {
  const rod = (id, x, more) => ({ id, type: 'cylinder', axis: '+Z', at: [x, 0, 0], d: 10, h: 6, ...more });
  const lid = rod('lid', 30, { group: 'lid' });
  const cutoff = rod('cutoff', 200, { group: 'lid', op: 'intersect' });
  const spring = { ...coil, group: 'lid', at: [30, 0, 20] };
  const joint = { id: 'j', group: 'lid', axis: '+Y', at: [20, 0, 0], min: 0, max: 90 };
  const error = [{ id: 'cutoff', level: 'error', text: 'it leaves nothing: it does not overlap the part' }];
  for (const now of [0, 37, 90]) {
    const joints = [{ ...joint, now }];
    const build = (...steps) => kernel.build({ ...part(steps), joints });
    for (const [before, after] of [[[rod('base', 0), lid], []], [[lid], []], [[lid], [spring]]]) {
      const without = build(...before, ...after);
      const out = build(...before, cutoff, ...after);
      assert.deepEqual(out.problems.filter((p) => p.level === 'error'), error);
      boxIs(out, without.box);
      near(out.volume, without.volume);
      assert.equal(out.pieces, without.pieces);
    }
    const out = build(rod('base', 0), lid, cutoff);
    near(out.volume, 2 * PI * 25 * 6);
    const back = await importSTEP(kernel.step('Rod'));
    assert.equal(back.solids.length, 2);
    boxIs({ box: back.boundingBox.bounds }, out.box);
    near((await readSTL(kernel.stl().data)).volume, out.volume, 0.02);
  }
});

test('after only a joint angle changed, the STEP file has the turned pose', async () => {
  const p = hinged(0);
  kernel.build(p);
  p.joints[0].now = 90;
  kernel.build(p);
  const step = await kernel.step('stapler').text();
  const points = [...step.matchAll(/CARTESIAN_POINT\('[^']*',\(([^)]*)\)\)/g)].map((m) => m[1].split(',').map(Number)).filter((v) => v.length === 3);
  near(Math.max(...points.map((v) => v[2])), 35);
  near(Math.min(...points.map((v) => v[0])), -24);
});

// A kernel that counts how often a shape is measured the slow way, or only those `which` picks.
async function measured() {
  const count = { slow: 0 };
  const kernel = await loadKernel();
  kernel.build(part([block(1, 1, 1)]));
  const slow = Object.getOwnPropertyDescriptor(shapeOf(kernel.body()), 'boundingBox');
  return {
    kernel,
    count(run, which = () => true) {
      count.slow = 0;
      const proto = shapeOf(kernel.body());
      Object.defineProperty(proto, 'boundingBox', { ...slow, get() { if (which(this)) count.slow++; return slow.get.call(this); } });
      try { run(); } finally { Object.defineProperty(proto, 'boundingBox', slow); }
      return count.slow;
    },
  };
}
const shapeOf = (s) => (Object.hasOwn(s, 'boundingBox') ? s : shapeOf(Object.getPrototypeOf(s)));

test('the outer box is measured again only for a body that changed or turned', async () => {
  const { kernel: k, count } = await measured();
  const p = hinged(30);
  k.build(p);
  assert.equal(count(() => k.build(p)), 0);
  p.joints[0].now = 40;
  assert.ok(count(() => k.build(p)) > 0);
  assert.equal(count(() => k.build(p)), 0);
  // A quarter turn needs no measuring: the box of the unturned body tells.
  p.joints[0].now = 90;
  assert.equal(count(() => boxIs(k.build(p), [[-24, -10, 0], [20, 10, 35]])), 0);
  p.joints[0].at = [-30, 0, 5];
  assert.equal(count(() => boxIs(k.build(p), [[-34, -10, 0], [20, 10, 45]])), 0);
  p.features[1].depth = 6;
  const n = count(() => boxIs(k.build(p), [[-36, -10, 0], [20, 10, 45]]));
  assert.ok(n > 0 && n <= 6, `${n} measured, and the arm has 6 faces`);
});

test('the outer box follows a group that slides, without measuring it again', async () => {
  const { kernel: k, count } = await measured();
  const p = hinged(0);
  p.joints = [{ id: 'j', type: 'slide', group: 'arm', axis: '+X', min: 0, max: 50, now: 0 }];
  k.build(p);
  kernel.build(p);
  for (const now of [40, 50]) {
    p.joints[0].now = now;
    assert.equal(count(() => k.build(p)), 0);
    boxIs(k.build(p), kernel.build(p).box);
    boxIs(k.build(p), k.body().boundingBox.bounds);
    assert.equal(count(() => k.build(p)), 0);
  }
});

test('only a hole that goes through measures the body, once for all its positions', async () => {
  const { kernel: k, count } = await measured();
  const row = (depth) => part([block(40, 40, 10), { id: 'h', type: 'hole', at: [[-10, 0, 10], [0, 0, 10], [10, 0, 10]], d: 4, depth }]);
  const whole = (s) => s.faces.length > 1; // the size shown is found from single faces
  const blind = count(() => clean(k.build(row(5))), whole);
  k.build(part([block(1, 1, 1)]));
  assert.equal(count(() => clean(k.build(row('through'))), whole), blind + 1);
});

test('the outer box of a turned round body is exact, from only a few of its faces', async () => {
  const { kernel: k, count } = await measured();
  const holes = { id: 'h', type: 'hole', group: 'arm', at: [-10, -5, 0, 5].map((x) => [x, 0, 9]), d: 2, depth: 'through' };
  const p = hinged(0, [{ id: 'nose', type: 'cylinder', group: 'arm', axis: '+Y', at: [10, -5, 7], d: 8, h: 10 }, holes]);
  p.features[1].round = 1;
  k.build(p);
  const faces = k.body().faces.length;
  for (const now of [3, 37, 61, 88]) {
    p.joints[0].now = now;
    let out;
    const n = count(() => { out = k.build(p); });
    assert.ok(n > 0 && n < faces / 2, `${n} of ${faces} faces measured at ${now} degrees`);
    boxIs(out, k.body().boundingBox.bounds);
  }
});

test('the outer box of a rounded, a curved and a turned body is that of the whole body, without measuring a rounded corner', async () => {
  const { kernel: k, count } = await measured();
  const rounded = [block(40, 30, 20), { id: 'v', type: 'fillet', r: 6, edges: { dir: 'Z' } }, { id: 'a', type: 'fillet', r: 2, edges: 'all' }];
  const curved = [
    { id: 'c', type: 'cylinder', axis: '+Z', at: [3, 0, 0], d: 30, h: 12 },
    { id: 'n', type: 'cylinder', axis: '+Y', at: [18, -8, 6], d: 7, h: 16 },
  ];
  const turned = { ...part(rounded.map((f) => ({ ...f, group: 'arm' }))), joints: [{ id: 'j', group: 'arm', axis: '+Y', at: [-20, 0, 0], min: 0, max: 90, now: 33 }] };
  for (const [p, want] of [[part(rounded), [[-20, -15, 0], [20, 15, 20]]], [part(curved), [[-12, -15, 0], [21.5, 15, 12]]], [turned]]) {
    let out;
    assert.equal(count(() => { out = k.build(p); }, (s) => s.geomType === 'TORUS'), 0);
    clean(out);
    const exact = k.body().boundingBox.bounds;
    out.box.flat().forEach((v, i) => assert.ok(Math.abs(v - exact.flat()[i]) < 1e-5, `box ${JSON.stringify([out.box, exact])}`));
    if (want) boxIs(out, want);
  }
});

test.slow('the outer box takes in a spring that reaches out of the bodies, at every angle', () => {
  for (const now of [0, 40, 40]) {
    const out = kernel.build(boxed(now, { at: [-30, 0, 30], h: 20, turns: 3 }));
    boxIs(out, kernel.body().boundingBox.bounds);
  }
  const alone = kernel.build(part([{ ...coil, at: [0, 0, 1.5] }]));
  boxIs(alone, kernel.body().boundingBox.bounds);
});

// Counts the rectangles drawn, by width, and the fillets tried.
async function counting() {
  const drawn = [];
  const seen = { drawn, fillets: 0 };
  const watch = (s) => {
    const { fillet } = s;
    s.fillet = (...a) => (seen.fillets++, fillet.apply(s, a));
    return s;
  };
  seen.kernel = await loadKernel((r) => ({
    drawRoundedRectangle: (...a) => (drawn.push(a[0]), r.drawRoundedRectangle(...a)),
    // A fillet step asks OpenCascade itself, and "round" the body.
    getOC: () => new Proxy(r.getOC(), { get: (oc, name) => (seen.fillets += name === 'BRepFilletAPI_MakeFillet', oc[name]) }),
    // Every blend measures its body first.
    measureVolume: (s) => r.measureVolume(Object.hasOwn(s, 'fillet') ? s : watch(s)),
  }));
  seen.since = () => drawn.splice(0);
  return seen;
}
const mm = (value) => ({ value, unit: 'mm' });

test('changing a size of one group rebuilds only that group', async () => {
  const { kernel: watched, since } = await counting();
  const p = hinged(0, [block(6, 6, 20, { id: 'post', at: [15, 0, 0] })], { w: mm(40), a: mm(30) });
  p.features[0].shape.w = 'w';
  p.features[1].shape.w = 'a';
  watched.build(p);
  assert.deepEqual(since(), [40, 30, 6]);
  p.params.w.value = 50;
  let out = watched.build(p);
  assert.deepEqual(since(), [50], 'the post after it is only joined again');
  boxIs(out, [[-25, -10, 0], [25, 10, 20]]);
  near(out.volume, 5000 + 1200 + 36 * 15);
  p.params.a.value = 32;
  out = watched.build(p);
  assert.deepEqual(since(), [32]);
  near(out.volume, 5000 + 1280 + 36 * 15);
});

test('steps that move to another group, hide, go or swap leave no stale body', async () => {
  const { kernel: watched, since } = await counting();
  const p = hinged(90, [
    block(6, 6, 20, { id: 'post', at: [15, 0, 0] }),
    block(4, 4, 3, { id: 'knob', group: 'arm', at: [5, 0, 9] }),
    { id: 'cut', type: 'hole', at: [-10, 0, 5], d: 4 },
  ]);
  const check = async (want) => {
    const out = watched.build(p);
    assert.deepEqual(since(), want);
    const plain = (await loadKernel()).build(p);
    near(out.volume, plain.volume);
    boxIs(out, plain.box);
    assert.deepEqual(out.problems, plain.problems);
  };
  const find = (id) => p.features.find((f) => f.id === id);
  await check([40, 30, 6, 4]);
  find('post').group = 'arm';
  await check([6]); // the knob after it is only joined again
  delete find('post').group;
  await check([]); // as it was at first
  find('post').off = true;
  await check([]);
  delete find('post').off;
  await check([]);
  p.features.splice(p.features.indexOf(find('top')), 1);
  await check([]);
  // The hole now comes before there is anything to cut.
  p.features.unshift(p.features.pop());
  await check([]);
});

test('problems keep the order of the steps when only one group is rebuilt', () => {
  const bad = (id, more) => ({ id, type: 'fillet', r: 'r', edges: { dir: 'Z' }, ...more });
  const p = hinged(0, [bad('f1'), bad('f2', { group: 'arm', r: 90 }), bad('f3')], { r: mm(80) });
  const ids = () => kernel.build(p).problems.map((x) => x.id);
  assert.deepEqual(ids(), ['f1', 'f2', 'f3']);
  p.params.r.value = 70;
  assert.deepEqual(ids(), ['f1', 'f2', 'f3']);
  assert.deepEqual(ids(), ['f1', 'f2', 'f3']);
});

test('lighting up steps that did not change builds nothing again', async () => {
  const seen = await counting();
  const p = part([
    block(40, 20, 5),
    { id: 'h', type: 'hole', at: [[-15, 0, 5], [-5, 0, 5], [5, 0, 5], [15, 0, 5]], d: 4 },
    { id: 'round', type: 'fillet', r: 2, edges: { dir: 'Z' } },
  ]);
  const first = seen.kernel.build(p, { ghosts: ['base', 'h'] });
  clean(first);
  assert.ok(seen.fillets > 0, 'the fillet is counted');
  seen.fillets = 0;
  seen.since();
  for (let i = 0; i < 2; i++) {
    const out = seen.kernel.build(p, { ghosts: ['base', 'h', 'round'] });
    assert.equal(seen.fillets, 0);
    assert.deepEqual(seen.since(), []);
    near(out.volume, first.volume);
    assert.equal(out.ghosts.base.length, 1);
    assert.equal(out.ghosts.h.length, 4);
    assert.ok([...out.ghosts.base, ...out.ghosts.h].every((g) => g.triangles.length > 0));
    assert.equal(out.ghosts.round, undefined);
  }
});

test('highlights turn with their group, also for a row of holes', () => {
  const row = { id: 'row', type: 'hole', group: 'arm', at: [[-15, 0, 9], [-10, 0, 9], [-5, 0, 9], [0, 0, 9]], d: 2, depth: 2 };
  const out = kernel.build(hinged(90, [row]), { ghosts: ['top', 'row'] });
  clean(out);
  const xs = out.ghosts.top[0].vertices.filter((v, i) => i % 3 === 0);
  near(Math.min(...xs), -24);
  near(Math.max(...xs), -20);
  assert.equal(out.ghosts.row.length, 4);
});

test('a hinge that cannot be placed is reported and the part still shows', () => {
  for (const now of [0, 90]) {
    const p = hinged(now);
    p.joints[0].at[0] = 'nope';
    const out = kernel.build(p);
    assert.equal(out.problems[0]?.id, 'lid', `at ${now} degrees`);
    boxIs(out, [[-20, -10, 0], [20, 10, 9]]);
  }
});

test('exports hold every body where it is turned to', async () => {
  kernel.build(hinged(90));
  assert.equal((await kernel.step('stapler').text()).match(/MANIFOLD_SOLID_BREP\(/g).length, 2);
  const stl = new DataView(await kernel.stl().data.arrayBuffer());
  let top = 0;
  for (let i = 0; i < stl.getUint32(80, true); i++) for (let k = 1; k < 4; k++) top = Math.max(top, stl.getFloat32(84 + i * 50 + k * 12 + 8, true));
  near(top, 35);
});

const products = (step) => [...step.matchAll(/\bPRODUCT\('([^']*)'/g)].map((m) => m[1]);

test('a STEP file names each moving piece, where it is turned to', async () => {
  const p = {
    ...part([
      block(60, 40, 20, { hollow: { t: 2, open: '+Z' } }),
      block(60, 40, 4, { id: 'top', group: 'top_lid', at: [0, 0, 20] }),
    ]),
    joints: [{ id: 'hinge', group: 'top_lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 45 }],
  };
  const out = kernel.build(p);
  clean(out);
  for (let i = 0; i < 2; i++) {
    const file = kernel.step('Box');
    assert.deepEqual(products(await file.text()).sort(), ['Box', 'top lid']);
    const back = await importSTEP(file);
    assert.equal(back.solids.length, 2);
    boxIs({ box: back.boundingBox.bounds }, out.box);
  }
  const again = kernel.build(p);
  clean(again);
  near(again.volume, out.volume);
  boxIs(again, out.box);
  p.joints[0].now = 0;
  const closed = kernel.build(p);
  clean(closed);
  boxIs(closed, [[-30, -20, 0], [30, 20, 24]]);
  boxIs({ box: (await importSTEP(kernel.step('Box'))).boundingBox.bounds }, closed.box);
});

test('a STEP file keeps a spring with its group, and a part with one body keeps its name', async () => {
  const p = boxed(45, { wire: 1, h: 20, turns: 3 });
  kernel.build(p);
  assert.deepEqual(products(await kernel.step('Stapler').text()), ['Stapler']);
  p.features.push(block(70, 16, 2, { id: 'foot', at: [0, 0, -2] }));
  const out = kernel.build(p);
  clean(out);
  const file = kernel.step('Stapler');
  assert.deepEqual(products(await file.text()).sort(), ['Stapler', 'arm']);
  const back = await importSTEP(file);
  assert.equal(back.solids.length, 3);
  near(back.solids.reduce((sum, s) => sum + measureVolume(s), 0), out.volume, 1e-3);
});

// The triangle count, box, volume and normals of a binary STL.
async function readSTL(blob) {
  const file = new DataView(await blob.arrayBuffer());
  const count = file.getUint32(80, true);
  assert.equal(file.byteLength, 84 + 50 * count);
  const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  let volume = 0;
  let badNormals = 0;
  for (let i = 0; i < count; i++) {
    const [n, a, b, c] = [0, 1, 2, 3].map((j) => [0, 1, 2].map((k) => file.getFloat32(84 + i * 50 + j * 12 + k * 4, true)));
    for (const p of [a, b, c]) p.forEach((v, k) => { box[0][k] = Math.min(box[0][k], v); box[1][k] = Math.max(box[1][k], v); });
    const [u, v] = [b, c].map((p) => p.map((x, k) => x - a[k]));
    const over = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    volume += (a[0] * over[0] + a[1] * over[1] + a[2] * over[2]) / 6;
    if (Math.hypot(...over) > 1e-6 && !(n[0] * over[0] + n[1] * over[1] + n[2] * over[2] > 0.99 * Math.hypot(...over))) badNormals++;
  }
  return { count, bytes: file.byteLength, box, volume, badNormals };
}

test.slow('a part with a 25-turn spring gives a small STL, in its pose', async () => {
  for (const now of [0, 90]) {
    const out = kernel.build(boxed(now, { at: [-30, 0, 10] })); // stands out above the box
    const stl = await readSTL(kernel.stl().data);
    assert.ok(stl.bytes < 8e6, `${stl.bytes} bytes`);
    stl.box.flat().forEach((v, i) => assert.ok(Math.abs(v - out.box.flat()[i]) < 0.03, `box ${JSON.stringify([stl.box, out.box])}`));
    near(stl.volume, out.volume, 0.02);
    assert.equal(stl.badNormals, 0);
  }
});

test('a joint whose end no longer makes sense at the new sizes is reported', () => {
  const sliding = (ends) => ({
    ...part([block(30, 30, 4), block(10, 10, 3, { id: 'cap', group: 'tray', at: [0, 0, 4] })]),
    joints: [{ id: 'tray_slide', type: 'slide', group: 'tray', axis: '+X', min: 0, max: 10, now: 0, ends }],
  });
  const faultsOf = (ends) => kernel.build(sliding(ends)).problems.filter((p) => p.id === 'tray_slide' && p.level === 'error').map((p) => p.text);
  assert.deepEqual(faultsOf({ max: '10' }), []);
  assert.match(faultsOf({ max: '-5' }).join(), /min below max/);
});

// ---------- springs between two pieces ----------

const coilUnder = (more = {}) => ({ id: 'coil', type: 'spring', at: [0, 0, 4], d: 8, wire: 1, h: 16, turns: 5.5, ...more });
// A button on a slide, with a spring from half a wire deep in the base up to its underside at z = 20.
const buttoned = (now, spring = { to: 'button' }) => ({
  ...part([block(30, 30, 4.5), block(12, 12, 3, { id: 'cap', group: 'button', at: [0, 0, 20] }), coilUnder(spring)]),
  joints: [{ id: 'press', type: 'slide', group: 'button', axis: '-Z', min: -10, max: 15, now }],
});
// A lever on a hinge at its left end, which rests on a spring near its right end.
const levered = (now, spring = {}) => ({
  ...part([block(60, 20, 4.5), block(60, 12, 3, { id: 'bar', group: 'lever', at: [0, 0, 20] }), coilUnder({ at: [20, 0, 4], to: 'lever', ...spring })]),
  joints: [{ id: 'pivot', group: 'lever', axis: '-Y', at: [-30, 0, 20], min: -20, max: 60, now }],
});
const pointsOf = (list) => Array.from({ length: list.length / 3 }, (_, i) => [...list.slice(i * 3, i * 3 + 3)]);
// The points of the only spring, which has the last mesh of the fixed body, after the 24 corners of the block.
function springPoints(out, group = '') {
  const { triangles: [first, count] } = out.groups.find((g) => g.name === group);
  const used = new Set(out.triangles.slice(first * 3, (first + count) * 3));
  return pointsOf(out.vertices).filter((_, i) => used.has(i)).slice(24);
}
// Checks that a spring of `d` and `wire` runs from one point to the other, and gives how often it goes round.
function coilBetween(points, from, to, { d, wire }) {
  const long = Math.hypot(...to.map((v, k) => v - from[k]));
  const dir = to.map((v, k) => (v - from[k]) / long);
  const away = points.map((p) => {
    const off = p.map((v, k) => v - from[k]);
    const up = off.reduce((sum, v, k) => sum + v * dir[k], 0);
    return { up, side: off.map((v, k) => v - dir[k] * up) };
  });
  const ups = away.map((a) => a.up);
  assert.ok(Math.abs(Math.min(...ups)) < wire / 10, `starts at ${Math.min(...ups)}`);
  assert.ok(Math.abs(Math.max(...ups) - long) < wire / 10, `ends at ${Math.max(...ups)}, wanted ${long}`);
  const radii = away.map((a) => Math.hypot(...a.side));
  near(Math.max(...radii), d / 2, 0.01);
  near(Math.min(...radii), d / 2 - wire, 0.02);
  let angle = 0;
  const rings = (points.length - 32) / 16; // 16 corners around the wire, and the two ends have their own
  for (let i = 1; i < rings; i++) {
    const [a, b] = [away[(i - 1) * 16].side, away[i * 16].side];
    const over = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    angle += Math.atan2(over.reduce((sum, v, k) => sum + v * dir[k], 0), a.reduce((sum, v, k) => sum + v * b[k], 0));
  }
  return angle / (2 * PI);
}
const spun = ([x, y, z], deg, [cx, cz]) => {
  const [c, s] = [Math.cos(deg * PI / 180), Math.sin(deg * PI / 180)];
  return [cx + (x - cx) * c - (z - cz) * s, y, cz + (x - cx) * s + (z - cz) * c];
};
const boxesNear = (a, b, tol) => a.flat().forEach((v, i) => assert.ok(Math.abs(v - b.flat()[i]) < tol, `${JSON.stringify(a)} is not ${JSON.stringify(b)}`));

test('a spring under a button on a slide stays between base and button', () => {
  for (const now of [-10, 4, 8]) {
    const out = kernel.build(buttoned(now));
    clean(out);
    near(coilBetween(springPoints(out), [0, 0, 4], [0, 0, 20 - now], coilUnder()), 5.5, 1e-3);
  }
});

test('a spring under a lever on a hinge slants along with it', () => {
  for (const now of [-6, 15, 50]) {
    const out = kernel.build(levered(now));
    clean(out);
    near(coilBetween(springPoints(out), [20, 0, 4], spun([20, 0, 20], now, [-30, 20]), coilUnder()), 5.5, 1e-3);
  }
});

test('a spring that belongs to the moving piece reaches back to the fixed one', () => {
  const p = levered(30, { group: 'lever', to: 'post', axis: '-Z', at: [20, 0, 20.5] });
  p.features[0].group = 'post';
  const out = kernel.build(p);
  clean(out);
  near(coilBetween(springPoints(out, 'lever'), spun([20, 0, 20.5], 30, [-30, 20]), [20, 0, 4.5], coilUnder()), 5.5, 1e-3);
});

test('the files hold a stretched spring as it is on screen', async () => {
  for (const p of [levered(25), buttoned(-7), buttoned(12)]) {
    const out = kernel.build(p);
    const stl = await readSTL(kernel.stl().data);
    assert.equal(stl.badNormals, 0);
    boxesNear(stl.box, out.box, 0.05);
    const [, alone] = kernel.bodies()[0].body.solids;
    const points = springPoints(out);
    const seen = [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => pick(...points.map((q) => q[k]))));
    boxesNear(alone.boundingBox.bounds, seen, 0.1);
  }
});

test('the view gets what it takes to stretch a spring between two pieces without a new build', () => {
  const matrix = (p, from, to, group) => wayBetween(jointsOf(p), from, to, group) ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const back = (now) => {
    const p = levered(now, { group: 'lever', to: 'post', axis: '-Z', at: [20, 0, 20.5] });
    p.features[0].group = 'post';
    return p;
  };
  for (const [make, ways] of [[levered, [[0, 30], [25, -6]]], [buttoned, [[0, 8], [-7, 12]]], [back, [[0, 30], [30, 10]]]]) {
    for (const [from, to] of ways) {
      const p = make(from);
      const { springs: [spring, ...more], groups } = kernel.build(p);
      assert.equal(more.length, 0);
      const { triangles: [first, count], lines: [line, points] } = groups.find((g) => g.name === spring.near);
      assert.equal(spring.triangles[0] + spring.triangles[1], first + count, 'the last of its group');
      assert.equal(spring.lines[0] + spring.lines[1], line + points);
      assert.equal(spring.triangles[0] - first, 12, 'after the plain block');
      const [{ id }] = p.joints;
      const drawn = hungCoil(spring, ...[spring.near, spring.far].map((group) => matrix(p, { [id]: from }, { [id]: to }, group)));
      const want = springPoints(kernel.build(make(to)), spring.near);
      assert.equal(drawn.vertices.length, want.length * 3);
      want.flat().forEach((v, i) => near(drawn.vertices[i], v, 1e-3));
    }
  }
  assert.deepEqual(kernel.build(levered(10, { to: undefined })).springs, [], 'one within a piece is part of it');
  assert.deepEqual(kernel.build(levered(10, { to: 'knob' })).springs, [], 'and so is one to a piece that is not there');
});

test('a film and the 3D file get the springs between two pieces on their own', async () => {
  const meshesOf = async (blob) => {
    const bytes = new DataView(await blob.arrayBuffer());
    const { meshes, accessors } = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes.buffer, 20, bytes.getUint32(12, true))));
    return meshes.map(({ weights, primitives: [p] }) => ({ corners: accessors[p.indices].count, morphs: p.targets?.length ?? 0, weights }));
  };
  const p = buttoned(6);
  kernel.build(p, { forFile: true });
  const { pieces, springs } = kernel.moving(p);
  assert.equal(springs.length, 1);
  const [{ near: group, far, from, to, coil, color }] = springs;
  assert.deepEqual([group, far, color], ['', 'button', shadesOf(p).get('').color]);
  assert.deepEqual([coil.d, coil.wire, coil.turns], [8, 1, 5.5]);
  boxesNear([from, to], [[0, 0, 4], [0, 0, 20]], 1e-6);
  assert.deepEqual(pieces.map(({ mesh }) => mesh.triangles.length / 3), [12, 12], 'two plain blocks');
  const [block, button, spring, ...rest] = await meshesOf(kernel.glb(p));
  assert.deepEqual([block, button], [36, 36].map((corners) => ({ corners, morphs: 0, weights: undefined })));
  assert.ok(spring.corners / 3 > 100);
  assert.deepEqual([spring.morphs, spring.weights.length, rest.length], [1, 1, 0]);

  for (const spring of [{}, { to: 'knob' }]) { // stiff ones stay in their piece
    const stiff = buttoned(6, spring);
    kernel.build(stiff, { forFile: true });
    const whole = kernel.moving(stiff);
    assert.deepEqual(whole.springs, []);
    assert.ok(whole.pieces[0].mesh.triangles.length / 3 > 100);
    assert.deepEqual(await meshesOf(kernel.glb(stiff)), whole.pieces.map(({ mesh }) => ({ corners: mesh.triangles.length, morphs: 0, weights: undefined })));
  }
});

test('mirrored, turned and copied springs stretch on screen as in the file', () => {
  const twins = levered(20, { at: [20, 5, 4], repeat: { mirror: 'Y' } });
  const tilted = levered(20, { rot: { axis: 'X', deg: 20 } });
  const copied = levered(20);
  copied.features[2].group = 'post';
  copied.features.push({ id: 'again', type: 'copy', of: 'post', group: 'second', mirror: 'Y', rot: { axis: 'Z', deg: 15 }, move: [-8, 3, 0] });
  for (const p of [twins, tilted, copied]) {
    const out = kernel.build(p);
    const solids = kernel.bodies().flatMap(({ body }) => body.solids).filter((s) => s.faces.length !== 6);
    assert.equal(solids.length, p === tilted ? 1 : 2);
    const all = pointsOf(out.vertices);
    for (const solid of solids) {
      // Points on the wire of the file lie on that of the picture, so it winds the same way.
      for (const e of solid.edges.slice(0, 12)) {
        const at = e.startPoint.toTuple();
        const off = Math.min(...all.map((q) => Math.hypot(...q.map((v, k) => v - at[k]))));
        assert.ok(off < 0.35, `${off} mm off`);
      }
    }
  }
});

test('a spring pressed too short stays at its shortest, with one warning', () => {
  const out = kernel.build(buttoned(12));
  assert.deepEqual(out.problems, [{ id: 'coil', level: 'warning', text: 'it cannot get shorter than 6.5 mm, where its turns touch, and "button" comes 2.5 mm too close for that: it is drawn at that length' }]);
  near(coilBetween(springPoints(out), [0, 0, 4], [0, 0, 10.5], coilUnder()), 5.5, 1e-3);
});

test('a wrong "to" is reported and changes nothing', () => {
  const plain = kernel.build(buttoned(5, {}));
  clean(plain);
  for (const [spring, why] of [[{ to: 'knob' }, /^"to" was left out.*there is no group "knob"$/], [{ to: 3 }, /must be the name of a group/]]) {
    const out = kernel.build(buttoned(5, spring));
    assert.equal(out.problems.length, 1);
    assert.equal(out.problems[0].id, 'coil');
    assert.match(out.problems[0].text, why);
    for (const name of ['vertices', 'normals', 'triangles', 'lines', 'box', 'volume']) assert.deepEqual(out[name], plain[name]);
  }
});

test('with every joint at 0 a spring with "to" is the very same as one without', () => {
  const [plain, linked] = [{}, { to: 'button' }].map((spring) => kernel.build(buttoned(0, spring)));
  assert.equal(linked.springs.length, 1);
  assert.deepEqual({ ...linked, springs: [] }, plain);
});

test('moving a joint builds and meshes nothing again, also with a spring in between', async (t) => {
  let proto = Solid.prototype;
  while (!Object.hasOwn(proto, 'mesh')) proto = Object.getPrototypeOf(proto);
  const swept = t.mock.fn();
  const k = await loadKernel((all) => ({ genericSweep: (...args) => { swept(); return all.genericSweep(...args); } }));
  k.build(levered(0));
  const { mock } = t.mock.method(proto, 'mesh');
  swept.mock.resetCalls();
  const built = [];
  for (const now of [10, 20, 30]) clean(k.build(levered(now), { onStep: (id) => built.push(id) }));
  assert.deepEqual([built.length, mock.callCount(), swept.mock.callCount()], [0, 0, 0]);
});

// Two flat arms on a hinge along Y through the origin, and a spring around that line with a leg along each arm.
const clip = (now, spring = {}, joint = {}) => ({
  ...part([
    block(32, 12, 3, { at: [-24, 4, -8] }),
    block(32, 12, 3, { id: 'top', group: 'lid', at: [-24, 4, 5] }),
    { id: 'bent', type: 'spring', axis: '+Y', at: [0, 0, 0], d: 10, wire: 1, h: 8, turns: 4.5, legs: [30, 25], angle: 0, ...spring },
  ]),
  joints: [{ id: 'pin', group: 'lid', axis: '+Y', at: [0, 0, 0], min: -10, max: 200, now, ...joint }],
});
// Checks that both legs of the last mesh in a group lie along the arms, which stand at these angles.
function legsOnArms(out, [top, bottom], { group = '', long = [30, 25], corners = 24 } = {}) {
  const { triangles: [first, count] } = out.groups.find((g) => g.name === group);
  const used = new Set(out.triangles.slice(first * 3, (first + count) * 3));
  const points = pointsOf(out.vertices).filter((_, i) => used.has(i)).slice(corners);
  const rings = points.length / 16 - 2; // the two flat ends have corners of their own
  const middle = (i) => {
    const ring = points.slice(i * 16, (i + 1) * 16);
    const at = [0, 1, 2].map((k) => ring.reduce((sum, p) => sum + p[k] / 16, 0));
    for (const p of ring) near(Math.hypot(...p.map((v, k) => v - at[k])), 0.5, 1e-3);
    return at;
  };
  for (const [root, tip, deg, z, reach] of [[1, 0, top, 4.5, long[0]], [rings - 2, rings - 1, bottom, -4.5, long[1]]]) {
    for (const [i, x] of [[root, 0], [tip, -reach]]) {
      const p = spun(middle(i), deg, [0, 0]); // back to where its arm lies flat
      assert.ok(Math.abs(p[2] - z) < 0.2 && Math.abs(p[0] - x) < 0.2, `${p} is not at ${x}, ${z}`);
    }
  }
}

test('the legs of a spring on a hinge stay along their arms', () => {
  // `spun` turns the other way about Y than a joint does, which brings a point back.
  for (const now of [20, 40, -8, 190]) {
    const out = kernel.build(clip(now));
    clean(out);
    legsOnArms(out, [now, 0]);
  }
  const closed = kernel.build(clip(0));
  clean(closed);
  const elsewhere = kernel.build(clip(0, {}, { at: [0, 0, 9] }));
  assert.deepEqual(closed, { ...elsewhere, problems: [] }); // it warns that the axis lies beside the pieces
  const [, solid] = kernel.bodies()[0].body.solids;
  for (const face of solid.faces.filter((f) => f.geomType === 'PLANE')) {
    const [x, , z] = face.center.toTuple();
    assert.ok(z > 0 ? Math.abs(z - 4.5) < 0.2 && Math.abs(x + 30) < 0.2 : Math.abs(z + 4.5) < 0.2 && Math.abs(x + 25) < 0.2, `${x}, ${z}`);
  }
});

test('the legs follow whichever piece moves, and whichever group the spring is in', () => {
  const out = kernel.build(clip(40, { group: 'lid', to: '' }, { axis: '-Y', min: -90, max: 0, now: -40 }));
  clean(out);
  legsOnArms(out, [40, 0], { group: 'lid' });
  // Both arms move, the spring is a piece of its own, and one of them could also carry the other.
  for (const [on, top] of [[undefined, 25], ['base', 10]]) {
    const p = clip(25, { group: 'wire' });
    p.features[0].group = 'base';
    p.joints[0].on = on;
    p.joints.push({ id: 'low', group: 'base', axis: '+Y', at: [0, 3, 0], min: -90, max: 90, now: -15 });
    const both = kernel.build(p);
    clean(both);
    legsOnArms(both, [top, -15], { group: 'wire', corners: 0 });
  }
});

test('the files hold an opened spring as it is on screen, also mirrored or wound tight', async () => {
  const mirrored = clip(40);
  mirrored.features[2].repeat = { mirror: 'Y' };
  mirrored.features[2].at = [0, 1, 0];
  mirrored.features[0].shape.h = mirrored.features[1].shape.h = 30;
  mirrored.features[0].at = [-24, 0, -8];
  mirrored.features[1].at = [-24, 0, 5];
  for (const p of [clip(40), mirrored, clip(-10, { h: 5.6 }), clip(40, { h: 5.6 })]) {
    const out = kernel.build(p);
    clean(out);
    if (p !== mirrored) legsOnArms(out, [p.joints[0].now, 0]);
    const stl = await readSTL(kernel.stl().data);
    assert.equal(stl.badNormals, 0);
    boxesNear(stl.box, out.box, 0.05);
    const all = pointsOf(out.vertices);
    const solids = kernel.bodies()[0].body.solids.filter((s) => s.faces.length !== 6);
    assert.equal(solids.length, p === mirrored ? 2 : 1);
    for (const solid of solids) {
      for (const face of solid.faces.filter((f) => f.geomType === 'PLANE')) {
        const tip = face.center.toTuple();
        const off = Math.min(...all.map((q) => Math.hypot(...q.map((v, k) => v - tip[k]))));
        assert.ok(off < 0.55, `${off} mm off`);
        const [x, , z] = tip[2] > 0 ? spun(tip, 40, [0, 0]) : tip;
        if (p === mirrored) assert.ok(Math.abs(Math.abs(z) - 4.5) < 0.2 && x < -24, `${tip}`);
      }
    }
  }
});

test('a spring with legs stays as it is off the hinge, on a slide, or with one piece', () => {
  const closed = kernel.build(clip(0));
  const same = (p) => {
    const out = kernel.build(p);
    assert.deepEqual(springPoints(out), springPoints(closed));
  };
  same(clip(30, {}, { at: [0, 0, 5] }));
  same(clip(30, {}, { axis: '+X' }));
  same(clip(5, {}, { type: 'slide', axis: '+Z' }));
  const apart = clip(30);
  apart.features[1].at = [-24, 4, 7]; // the leg does not reach it
  same(apart);
});

test('opening a hinge with a spring in it builds and meshes nothing again', async (t) => {
  let proto = Solid.prototype;
  while (!Object.hasOwn(proto, 'mesh')) proto = Object.getPrototypeOf(proto);
  const swept = t.mock.fn();
  const k = await loadKernel((all) => ({ genericSweep: (...args) => { swept(); return all.genericSweep(...args); } }));
  k.build(clip(0));
  const { mock } = t.mock.method(proto, 'mesh');
  swept.mock.resetCalls();
  const built = [];
  for (const now of [20, 40, 60]) clean(k.build(clip(now), { onStep: (id) => built.push(id) }));
  assert.deepEqual([built.length, mock.callCount(), swept.mock.callCount()], [0, 0, 0]);
});

test('an STL without springs is meshed as finely as ever', async () => {
  const hole = { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 6, depth: 'through' };
  for (const p of [part([block(40, 30, 10, { round: { r: 3 } }), hole]), hinged(90)]) {
    kernel.build(p);
    const stl = await readSTL(kernel.stl().data);
    const whole = await readSTL(kernel.body().blobSTL({ tolerance: 0.02, angularTolerance: 0.1, binary: true }));
    assert.equal(stl.count, whole.count);
    near(stl.volume, whole.volume);
    assert.equal(stl.badNormals, 0);
  }
});

test('the STL with the pieces apart has each one closed, standing on z = 0, in rows with 5 mm between', async () => {
  const box = block(60, 40, 20, { hollow: { t: 2, open: '+Z' } });
  const lid = block(60, 40, 6, { id: 'lid', group: 'lid', at: [0, 0, 20], hollow: { t: 2, open: '-Z' } });
  const joints = [{ id: 'hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 45 }];
  const out = kernel.build({ ...part([box, lid]), joints });
  clean(out);
  assert.equal(out.bodies, 2);
  const file = Buffer.from(await kernel.stlApart().data.arrayBuffer());
  const whole = await readSTL(new Blob([file]));
  assert.equal(whole.badNormals, 0);
  near(whole.volume, out.volume);
  // Each triangle belongs to the piece on its side of the gap.
  const triangles = Array.from({ length: whole.count }, (_, i) => file.subarray(84 + i * 50, 134 + i * 50));
  const only = (keep) => {
    const mine = triangles.filter(keep);
    const head = Buffer.alloc(84);
    head.writeUInt32LE(mine.length, 80);
    return readSTL(new Blob([head, ...mine]));
  };
  const first = await only((t) => t.readFloatLE(16) < 42.5);
  const second = await only((t) => t.readFloatLE(16) > 42.5);
  boxesNear(first.box, [[0, 0, 0], [60, 40, 20]], 1e-3);
  boxesNear(second.box, [[0, 45, 0], [60, 85, 6]], 1e-3);
  near(first.volume, kernel.build(part([box])).volume);
  near(second.volume, kernel.build(part([lid])).volume);
});

test('a piece to print lies flat in the middle as modelled, on a hinge, on a slide and carried by another piece', async () => {
  const box = block(60, 40, 30);
  const arm = block(20, 10, 5, { id: 'arm', group: 'arm', at: [0, 0, 40] });
  const lid = block(60, 40, 4, { id: 'lid', group: 'lid', at: [0, 0, 50] });
  const hinge = { id: 'hinge', group: 'lid', axis: '-X', at: [0, 20, 50], min: 0, max: 110, now: 45 };
  const slide = { id: 'slide', group: 'lid', type: 'slide', axis: '+Z', min: 0, max: 40, now: 25 };
  const carrier = { id: 'turn', group: 'arm', axis: '+Y', at: [0, 0, 40], min: 0, max: 90, now: 30 };
  for (const joints of [[hinge], [slide], [carrier, { ...hinge, on: 'arm' }], [carrier, { ...slide, on: 'arm' }]]) {
    kernel.buildToPrint(pieceAlone('lid', { ...part([box, arm, lid]), joints }).part);
    boxesNear((await readSTL(kernel.stlApart({ centred: true }).data)).box, [[-30, -20, 0], [30, 20, 4]], 1e-3);
  }
});

test('a file for printing comes with the box around what is in it: as it stands, side by side and one piece laid flat', async () => {
  const lid = block(70, 40, 6, { id: 'lid', group: 'lid', at: [0, 0, 20] });
  const joints = [{ id: 'hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 90 }];
  const whole = { ...part([block(60, 50, 20), lid]), joints };
  const boxOf = async ({ data, box }, size) => {
    boxesNear(box, (await readSTL(data)).box, 1e-3);
    boxesNear([[0, 0, 0], box[1].map((v, k) => v - box[0][k])], [[0, 0, 0], size], 1e-3);
  };
  kernel.buildToPrint(whole);
  await boxOf(kernel.stl(), [70, 51, 60]);
  await boxOf(kernel.stlApart(), [70, 95, 20]);
  assert.deepEqual(roomInRows([{ width: 60, depth: 50 }, { width: 70, depth: 40 }]), [70, 95]); // as fits.js works it out
  kernel.buildToPrint(pieceAlone('lid', whole).part);
  await boxOf(kernel.stlApart({ centred: true }), [70, 40, 6]);
});

test('a file for two of three pieces holds just those two, side by side to print and in place otherwise', async () => {
  const [box, arm, lid] = [block(60, 40, 30), block(20, 10, 5, { id: 'arm', group: 'arm', at: [0, 0, 40] }), block(60, 40, 4, { id: 'lid', group: 'lid', at: [0, 0, 50] })];
  const two = pieceAlone(['lid', 'base'], part([box, arm, lid])).part;
  kernel.buildToPrint(two);
  assert.deepEqual(kernel.bodies().map(({ group }) => group), ['', 'lid']);
  const apart = await readSTL(kernel.stlApart().data);
  boxesNear(apart.box, [[0, 0, 0], [60, 85, 30]], 1e-3);
  near(apart.volume, 60 * 40 * 34);
  kernel.build(two, { forFile: true });
  const inPlace = await readSTL(kernel.stl().data);
  boxesNear(inPlace.box, [[-30, -20, 0], [30, 20, 54]], 1e-3);
  near(inPlace.volume, 60 * 40 * 34);
});

test('seven unlike pieces lie in rows in the STL with the pieces apart, less than half as long as a single row', async () => {
  const sizes = [[120, 80, 10], [30, 90, 25], [140, 20, 8], [60, 60, 40], [15, 15, 50], [100, 45, 12], [70, 30, 5]];
  const out = kernel.build(part(sizes.map(([w, d, h], i) => block(w, d, h, { id: `p${i}`, group: i ? `p${i}` : undefined, at: [0, 0, i * 60] }))));
  clean(out);
  assert.equal(out.bodies, 7);
  const file = Buffer.from(await kernel.stlApart().data.arrayBuffer());
  const whole = await readSTL(new Blob([file]));
  near(whole.volume, out.volume);
  // A block is 12 triangles, and the pieces are written in the order of the part.
  assert.equal(whole.count, 12 * 7);
  const boxes = sizes.map((_, i) => {
    const corners = Array.from({ length: 36 }, (_, k) => [0, 4, 8].map((n) => file.readFloatLE(84 + (i * 12 + Math.floor(k / 3)) * 50 + 12 + (k % 3) * 12 + n)));
    return [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => pick(...corners.map((c) => c[k]))));
  });
  boxes.forEach(([low, high], i) => {
    boxesNear([[0, 0, low[2]], high.map((v, k) => v - (k < 2 ? low[k] : 0))], [[0, 0, 0], sizes[i]], 1e-3);
    for (const [low2, high2] of boxes.slice(i + 1)) {
      assert.ok([0, 1].some((k) => Math.max(low2[k] - high[k], low[k] - high2[k]) > 5 - 1e-3), `${i}: ${JSON.stringify(boxes)}`);
    }
  });
  const single = sizes.reduce((sum, [w]) => sum + w, 0) + 6 * 5;
  const [low, high] = whole.box;
  assert.ok(Math.max(high[0] - low[0], high[1] - low[1]) < single / 2, JSON.stringify(whole.box));
});

test('pieces in rows: small ones share a row, a wide one has its own, and none are turned or lost', () => {
  const rows = (...list) => inRows(list.map(([width, depth]) => ({ width, depth })), 5);
  assert.deepEqual(rows(), []);
  assert.deepEqual(rows([60, 40]), [[0, 0]]);
  assert.deepEqual(rows([10, 10], [200, 30], [10, 20]), [[15, 35], [0, 0], [0, 35]]);
});

test('a spring stays with its piece in the STL with the pieces apart, and is no body of its own', async () => {
  const spring = { ...coil, h: 6, turns: 2, at: [0, 0, 5] };
  const out = kernel.build(part([block(20, 20, 5), spring, block(20, 20, 5, { id: 'top', group: 'top', at: [0, 0, 30] })]));
  assert.equal(out.bodies, 2);
  boxesNear((await readSTL(kernel.stlApart().data)).box, [[0, 0, 0], [20, 45, 11]], 0.05);
  assert.equal(kernel.build(part([block(20, 20, 5), { ...spring, group: 'coil' }])).bodies, 1);
});

test('exports are real files in millimetres', async () => {
  kernel.build(part([block(40, 30, 10)]));
  const step = await kernel.step('plate').text();
  assert.match(step, /^ISO-10303-21/);
  assert.match(step, /MANIFOLD_SOLID_BREP/);
  assert.match(step, /SI_UNIT\(\.MILLI\.,\.METRE\.\)/);
  const stl = await kernel.stl().data.arrayBuffer();
  assert.equal(stl.byteLength, 84 + 50 * new DataView(stl).getUint32(80, true));
});

test.slow('a build for a file skips the checks and the preview, and gives the same files', async () => {
  const top = [[-80, 18], [-40, 26], [0, 30], [40, 27]];
  const p = {
    ...part([
      block(170, 36, 20, { hollow: { t: 2, open: '+Z' } }),
      { id: 'arm', type: 'extrude', axis: '+Y', both: true, group: 'top_arm', depth: 30, at: [0, 0, 10], shape: { kind: 'path', start: [-80, 0], to: [[80, 0], [80, 18], { curve: top.toReversed() }] }, hollow: { t: 2, open: '-Z' } },
      block(140, 16, 10, { id: 'channel', group: 'top_arm', at: [0, 0, 14], hollow: { t: 1, open: '+Z' } }),
      block(2, 33, 10, { id: 'ribs', at: [-60, -30, 0, 30, 60].map((x) => [x, 0, 1]) }),
      { id: 'spring', type: 'spring', at: [-45, 0, 1], d: 10, wire: 1, h: 16, turns: 8 }, // up through the floor of the channel
      { id: 'holes', type: 'hole', axis: '-Z', at: [[-70, 0, 2], [70, 0, 2]], d: 5, depth: 'through' },
      { id: 'slot', type: 'extrude', op: 'cut', depth: 6, at: [15, 0, -1], shape: { kind: 'slot', len: 20, w: 5 } },
    ]),
    joints: [{ id: 'hinge', group: 'top_arm', axis: '-Y', at: [-80, 0, 20], min: 0, max: 90, now: 20 }],
  };
  const made = async (how) => {
    let compared = false; // for this part only findSticking calls it, for the rims of the walls
    const k = await loadKernel((r) => ({ basicFaceExtrusion: (...a) => ((compared = true), r.basicFaceExtrusion(...a)) }));
    const out = k.build(p, how);
    const step = await k.step('Stapler').text();
    return { out, compared, names: products(step), bodies: step.match(/MANIFOLD_SOLID_BREP\(/g).length, stl: Buffer.from(await k.stl().data.arrayBuffer()) };
  };
  const [screen, file] = [await made(), await made({ forFile: true })];
  assert.ok(screen.out.problems.some((w) => /^"spring" sticks out/.test(w.text)), JSON.stringify(screen.out.problems));
  assert.equal(screen.compared, true);
  assert.equal(file.compared, false);
  assert.deepEqual(file.out, { empty: false, problems: [] });
  assert.deepEqual(file.names, screen.names);
  assert.deepEqual([...file.names].sort(), ['Stapler', 'top arm']);
  assert.equal(file.bodies, screen.bodies);
  assert.ok(file.stl.equals(screen.stl), `${file.stl.length} and ${screen.stl.length} bytes`);
});

test('each step is named just before it is built, and only when it is', () => {
  const p = part([block(20, 20, 5), { id: 'hidden', type: 'hole', d: 2, at: [5, 5, 5], off: true }, { id: 'bore', type: 'hole', d: 'd', at: [0, 0, 5] }], { d: { value: 4, unit: 'mm' } });
  const built = () => {
    const ids = [];
    clean(kernel.build(p, { onStep: (id) => ids.push(id) }));
    return ids;
  };
  assert.deepEqual(built(), ['base', 'bore']);
  assert.deepEqual(built(), []);
  p.params.d.value = 6;
  assert.deepEqual(built(), ['bore']);
});

// A group whose first cut uses "w", with later steps of most kinds, and a kernel that counts the springs it winds and meshes.
async function springAfterCut(t) {
  let proto = Solid.prototype;
  while (!Object.hasOwn(proto, 'mesh')) proto = Object.getPrototypeOf(proto);
  const { mock } = t.mock.method(proto, 'mesh');
  let wound = 0;
  const k = await loadKernel((r) => ({ genericSweep: (...a) => (wound++, r.genericSweep(...a)) }));
  const p = part([
    block(60, 30, 10, { group: 'top' }),
    { id: 'slot', type: 'extrude', op: 'cut', group: 'top', at: [-20, 0, 6], depth: 4, shape: { kind: 'rect', w: 'w', h: 10 } },
    { ...coil, group: 'top', h: 8, turns: 3, at: [0, 0, 9.5] },
    { id: 'bore', type: 'hole', group: 'top', at: [20, 8, 10], d: 4 },
    { id: 'knob', type: 'cylinder', group: 'top', at: [20, -5, 9], d: 6, h: 'knob' },
    { id: 'post', type: 'cylinder', group: 'top', at: [10, -8, 10], d: 4, h: 5, blend: 1 },
    { id: 'pit', type: 'hole', group: 'top', at: [-5, 10, 10], d: 3, depth: 2 },
    { id: 'round', type: 'extrude', group: 'top', at: [24, 8, 0], depth: 3, round: 9, shape: { kind: 'rect', w: 4, h: 4 } },
    { id: 'twin', type: 'copy', group: 'other', of: 'top', move: [0, 50, 0] },
  ], { w: { value: 8, unit: 'mm' }, knob: { value: 5, unit: 'mm' } });
  const facts = ({ volume, box, pieces, problems }) => ({ volume, box, pieces, problems });
  const build = () => {
    mock.resetCalls();
    wound = 0;
    const out = facts(k.build(p));
    return { out, wound, meshed: mock.calls.filter((c) => c.this.faces.some((f) => f.geomType === 'BSPLINE_SURFACE')).length };
  };
  const same = async (out) => {
    const want = facts((await loadKernel()).build(p));
    near(out.volume, want.volume, 1e-9);
    boxIs(out, want.box);
    assert.deepEqual([out.pieces, out.problems], [want.pieces, want.problems]);
  };
  return { p, build, same };
}

test('a spring is kept when an earlier cut of its group changes', async (t) => {
  const { p, build, same } = await springAfterCut(t);
  const first = build();
  assert.equal(first.wound, 1);
  assert.ok(first.meshed >= 2, 'the spring and its copy');
  assert.ok(first.out.problems.some((x) => x.id === 'round'), 'a step with a warning of its own');
  p.params.w.value = 10;
  const { out, wound, meshed } = build();
  assert.deepEqual([wound, meshed], [0, 1], 'only the copy, whose source changed, is meshed');
  near(first.out.volume - out.volume, 2 * 2 * 10 * 4);
  await same(out);
});

test.slow('a change to a spring makes no body again, wherever the spring stands among the steps', async (t) => {
  const winding = (id, more) => ({ id, type: 'spring', axis: '+Z', at: [0, 0, 1.5], d: 6, wire: 0.8, h: 12, turns: 5, ...more });
  const p = part([
    block(40, 30, 10, { hollow: { t: 2, open: ['+Z'] } }),
    winding('low', { at: [-10, 0, 1.5], h: 6, turns: 3 }),
    { id: 'post', type: 'cylinder', at: [10, 0, 1], d: 4, h: 6 },
    winding('between', { to: 'lid' }),
    { id: 'rib', type: 'extrude', depth: 5, at: [15, 0, 1], shape: { kind: 'rect', w: 1, h: 27 } },
    { id: 'soft', type: 'fillet', r: 1, edges: { dir: 'Z', at: { x: -20 } } },
    { id: 'plate', type: 'extrude', group: 'lid', at: [0, 0, 14], depth: 3, shape: { kind: 'rect', w: 40, h: 30 } },
    winding('high', { group: 'lid', at: [10, 8, 17] }),
    { id: 'bore', type: 'hole', group: 'lid', at: [-10, 0, 17], axis: '-Z', d: 4 },
    { id: 'case', type: 'extrude', group: 'case', at: [0, 0, 11], depth: 9, shape: { kind: 'rect', w: 60, h: 50 } },
    { id: 'room', type: 'pocket', group: 'case', for: 'lid', gap: 0.3 },
  ]);
  p.joints = [{ group: 'lid', type: 'slide', axis: '+Z', min: 0, max: 10, now: 4 }];
  let proto = Solid.prototype;
  while (!Object.hasOwn(proto, 'meshEdges')) proto = Object.getPrototypeOf(proto);
  const { mock } = t.mock.method(proto, 'meshEdges'); // only what goes on screen gets lines
  const own = await loadKernel();
  const build = (k = own) => {
    const ids = [];
    mock.resetCalls();
    const out = k.build(p, { later: true, onStep: (id) => ids.push(id) });
    const again = ids.filter((id) => p.features.find((f) => f.id === id).type !== 'spring');
    const bodies = mock.calls.filter((c) => c.this.faces.some((f) => f.geomType === 'PLANE' && f.edges.length > 1)).length;
    return { again, bodies, out: { volume: out.volume, box: out.box, problems: out.problems, said: finish(k.check()) } };
  };
  const first = build();
  assert.equal(first.bodies, 3);
  assert.deepEqual(first.out.problems, []);
  const changes = [
    ['low', (f) => { f.turns = 4; }],
    ['between', (f) => { f.turns = 7; }],
    ['high', (f) => { f.d = 8; }],
    ['low', (f) => { f.off = true; }],
    ['low', (f) => { delete f.off; f.wire = 1; }],
  ];
  for (const [id, change] of changes) {
    change(p.features.find((f) => f.id === id));
    const { again, bodies, out } = build();
    assert.deepEqual([again, bodies], [[], 0], id);
    const { out: scratch } = build(await loadKernel());
    near(out.volume, scratch.volume, 1e-9);
    boxIs(out, scratch.box);
    assert.deepEqual([out.problems, out.said], [scratch.problems, scratch.said], id);
  }
});

test.slow('a shell is the same whether a spring before it is hidden, removed or added, as in a build from scratch', async () => {
  const spring = { id: 'sp', type: 'spring', axis: '+Z', at: [25, 0, 31], d: 6, wire: 0.8, h: 12, turns: 5 };
  const base = block(80, 50, 30, { shape: { kind: 'rect', w: 80, h: 50, r: 6 }, round: 5 });
  const boss = { id: 'boss', type: 'cylinder', d: 20, h: 20, at: [0, 0, 28] };
  const shell = { id: 's', type: 'shell', t: 2, open: ['-Z'] };
  const wire = kernel.build(part([spring])).volume;
  // The second is one rounded step, which a shell makes again: that too goes by the number of steps before it.
  for (const [before, after] of [[[base], [boss, shell]], [[base], [shell]]]) {
    const plain = [...before, ...after];
    const withSpring = [...before, spring, ...after];
    const hidden = [...before, { ...spring, off: true }, ...after];
    const alone = (await loadKernel()).build(part(plain));
    clean(alone);
    assert.ok(alone.volume < 30000, `hollow: ${alone.volume}`);
    const fresh = new Map();
    for (const features of [withSpring, hidden, plain]) fresh.set(features, (await loadKernel()).build(part(features), { later: true }));
    for (const order of [[withSpring, hidden, withSpring, plain], [plain, withSpring]]) {
      const own = await loadKernel();
      for (const features of order) {
        const out = own.build(part(features), { later: true });
        const scratch = fresh.get(features);
        near(out.volume, scratch.volume, 1e-9);
        near(out.volume, alone.volume + (features === withSpring ? wire : 0), 1e-6);
        boxIs(out, scratch.box);
        assert.deepEqual([out.problems, scratch.problems], [[], []]);
      }
    }
  }
});

test('solids that were kept stay whole after the same change twice and an undo', async (t) => {
  const { p, build, same } = await springAfterCut(t);
  const first = build();
  for (const w of [10, 12]) {
    p.params.w.value = w;
    assert.equal(build().wound, 0);
  }
  p.params.w.value = 8;
  assert.deepEqual(build(), { out: first.out, wound: 0, meshed: 0 });
  p.params.w.value = 14; // joins the kept solids once more
  const { out, wound } = build();
  assert.equal(wound, 0);
  await same(out);
});

test('a through hole reaches as far as a body that grew', () => {
  const p = part([block(20, 20, 'h'), { id: 'pin', type: 'cylinder', at: [5, 5, 0], d: 2, h: 1 }, { id: 'bore', type: 'hole', at: [0, 0, 0], axis: '+Z', d: 4 }], { h: { value: 5, unit: 'mm' } });
  for (const h of [5, 200, 5]) {
    p.params.h.value = h;
    near(kernel.build(p).volume, (400 - PI * 4) * h);
  }
});

test('going back to one of the last few parts builds and checks nothing again', async () => {
  let looks = 0;
  const watched = await loadKernel((r) => ({ measureDistanceBetween: (...a) => (looks++, r.measureDistanceBetween(...a)) }));
  const p = part([
    { ...openArm, group: 'top' },
    blade(58),
    block('w', 14, 12, { id: 'channel', at: [0, 60, 0] }),
    { id: 'round', type: 'fillet', r: 1, edges: { dir: 'Z' } },
    { id: 'bore', type: 'hole', at: [30, 60, 12], d: 3 },
    lying({ at: [-30, 60, 6], h: 15, turns: 5 }),
  ], { w: { value: 80, unit: 'mm' } });
  const build = (how) => {
    const ids = [];
    looks = 0;
    const out = watched.build(p, { ...how, onStep: (id) => ids.push(id) });
    return { ids, looks, result: { volume: out.volume, box: out.box, problems: out.problems } };
  };
  const again = (want) => assert.deepEqual(build(), { ids: [], looks: 0, result: want });
  const first = build();
  assert.ok(first.looks > 0);
  assert.deepEqual(first.result.problems.filter((x) => x.id).map((x) => x.id), ['blade', 'coil']);
  p.params.w.value = 90;
  const second = build();
  assert.deepEqual(second.ids, ['channel', 'round', 'bore', 'coil']);
  assert.notEqual(second.result.volume, first.result.volume);
  p.params.w.value = 80;
  again(first.result);
  p.params.w.value = 90;
  again(second.result);
  // The only step of its group, hidden and shown.
  p.features[0].off = true;
  assert.deepEqual(build({ later: true }).ids, []);
  delete p.features[0].off;
  again(second.result);
  // Only the last three are kept.
  for (const w of [100, 110]) {
    p.params.w.value = w;
    build({ later: true });
  }
  p.params.w.value = 90;
  again(second.result);
  p.params.w.value = 80;
  assert.deepEqual(build({ later: true }).ids, second.ids);
});

test('a step after a changed one is never taken from a part with other steps before it', async () => {
  const watched = await loadKernel();
  const p = part(
    [block('w', 30, 'h'), { id: 'bore', type: 'hole', at: [0, 0, 'h'], d: 'd' }, { id: 'round', type: 'fillet', r: 2, edges: { dir: 'Z' } }],
    { w: { value: 40, unit: 'mm' }, h: { value: 10, unit: 'mm' }, d: { value: 8, unit: 'mm' } },
  );
  const check = async (sizes, want) => {
    for (const [k, value] of Object.entries(sizes)) p.params[k].value = value;
    const ids = [];
    const out = watched.build(p, { onStep: (id) => ids.push(id) });
    assert.deepEqual(ids, want);
    const plain = (await loadKernel()).build(p);
    near(out.volume, plain.volume);
    boxIs(out, plain.box);
    assert.deepEqual(out.problems, plain.problems);
  };
  await check({}, ['base', 'bore', 'round']);
  await check({ w: 50, d: 6 }, ['base', 'bore', 'round']);
  await check({ w: 40 }, ['bore', 'round']); // this hole is known, but only in the wider block
  await check({ w: 50 }, []);
  await check({ d: 8 }, ['bore', 'round']); // and this one only in the narrower block
  await check({ w: 60 }, ['base', 'bore', 'round']);
});

// An arm 160 mm long along X whose top is a shallow arch through five points.
const arch = [[-80, 18], [-40, 26], [0, 30], [40, 27], [80, 18]];
const over = { curve: arch.slice(1) };
const archOf = (shape, more = {}, how = {}) => kernel.build(part([{ id: 'arm', type: 'extrude', axis: '+Y', depth: 20, shape, ...more }]), how);
const archShape = outline([80, 0], [-80, 0], arch[0], over);
const segments = ({ lines }) => Array.from({ length: lines.length / 6 }, (_, i) => [[...lines.slice(i * 6, i * 6 + 3)], [...lines.slice(i * 6 + 3, i * 6 + 6)]]);
const fromLine = ([x, z], [a, b]) => {
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
  const k = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(a[0] + dx * k - x, a[2] + dz * k - z);
};

test.slow('a curve in a path is one smooth face through all its points', () => {
  const out = archOf(archShape, {}, { fine: true });
  clean(out);
  const all = segments(out);
  const across = all.filter(([a, b]) => Math.abs(a[1] - b[1]) > 1e-3);
  assert.ok(across.length >= 4 && across.every(([a]) => Math.abs(Math.abs(a[0]) - 80) < 1e-3), 'no edges across the top');
  const front = all.filter(([a, b]) => Math.abs(a[1]) < 1e-3 && Math.abs(b[1]) < 1e-3);
  for (const p of arch) assert.ok(Math.min(...front.map((s) => fromLine(p, s))) < 0.05, `misses ${p}`);
  for (const more of [{ round: 2 }, { hollow: { t: 2, open: ['-Z'] } }, { round: 1, hollow: { t: 2, open: ['-Z'] } }]) {
    const made = archOf(archShape, more);
    clean(made);
    assert.ok(made.volume < out.volume - 1);
  }
});

test('a curve in a turned profile is one smooth face, also when hollow', () => {
  const profile = [[0, 0], [20, 0], { curve: [[26, 20], [22, 45], [10, 60]] }, [0, 60]];
  const turned = (more) => {
    const out = kernel.build(part([{ id: 'knob', type: 'revolve', axis: 'Z', profile, ...more }]));
    clean(out);
    const sides = kernel.body().faces.filter((f) => f.geomType !== 'PLANE');
    return { volume: out.volume, sides: sides.map((f) => f.boundingBox.bounds.map((p) => p[2])) };
  };
  const whole = ([from, to]) => Math.abs(from) < 0.01 && Math.abs(to - 60) < 0.01;
  const solid = turned();
  near(solid.volume, 98558, 1e-3);
  assert.equal(solid.sides.length, 1);
  assert.ok(whole(solid.sides[0]), `side from ${solid.sides[0]}`);
  const hollow = turned({ hollow: { t: 2, open: ['+Z'] } });
  near(hollow.volume, 19486, 1e-3);
  assert.equal(hollow.sides.length, 2, 'one outside and one inside');
  assert.equal(hollow.sides.filter(whole).length, 1);
});

// A bottle standing on Z whose shoulder leaves its side, and meets its neck, at a slight corner.
const shoulder = { curve: [[26, 108], [14, 122], [12, 130]] };
const bottle = { id: 'bottle', type: 'revolve', profile: outline([0, 0], [30, 0], [30, 90], shoulder, [12, 145], [0, 145]) };
const wallsOf = (body, open) => body.faces.filter((f) => !(f.geomType === 'PLANE' && open.includes(+f.center.z.toFixed(3))));

test('a bottle whose curve starts at a slight corner can be hollow', () => {
  const solid = kernel.build(part([bottle]));
  const closed = r.makeCompound(wallsOf(kernel.body(), [145]).map((f) => f.clone()));
  const outside = kernel.body().clone();
  const out = kernel.build(part([{ ...bottle, hollow: { t: 1.5, open: ['+Z'] } }]));
  clean(out);
  boxIs(out, solid.box);
  assert.equal(out.pieces, 1);
  near(out.volume, 39500, 0.01);
  const space = outside.cut(kernel.body());
  near(measureVolume(space), solid.volume - out.volume);
  near(space.boundingBox.bounds[1][2], 145); // open at the top
  near(space.boundingBox.bounds[0][2], 1.5);
  near(measureDistanceBetween(closed, space), 1.5, 1e-3);
  // Every point of the inside is one wall away, at the corners too.
  for (const z of [10, 60, 89, 89.95, 90.1, 95, 108, 115, 122, 129, 130, 131, 140]) {
    const ring = space.clone().intersect(r.makeCylinder(40, 1e-3, [0, 0, z]));
    const radius = ring.boundingBox.bounds[1][0];
    const gap = measureDistanceBetween(makeVertex([radius, 0, z]), closed);
    near(gap, 1.5, 2e-3);
  }
});

test('turned bodies with slight corners are hollow on any axis', () => {
  const make = (more, t = 1.5, open = ['+Z']) => kernel.build(part([{ ...bottle, ...more, hollow: { t, open } }]));
  const { volume } = make();
  for (const [more, open] of [[{ axis: '-X', at: [5, 6, 7] }, '-X'], [{ axis: '+Y', at: [1, 2, 3] }, '+Y']]) {
    const out = make(more, 1.5, [open]);
    clean(out);
    near(out.volume, volume);
  }
});

test('turned bodies with slight corners are hollow with other walls and openings', () => {
  const make = (more, t = 1.5, open = ['+Z']) => kernel.build(part([{ ...bottle, ...more, hollow: { t, open } }]));
  const { volume } = make();
  const thin = make({}, 0.8);
  clean(thin);
  assert.ok(thin.volume > volume * 0.5 && thin.volume < volume * 0.6, `${thin.volume}`);
  // Without its floor.
  const through = make({}, 1.5, ['+Z', '-Z']);
  clean(through);
  near(volume - through.volume, PI * 28.5 ** 2 * 1.5);
  // A ring that does not reach its axis, drawn the other way round.
  const ring = make({ profile: outline([20, 0], [20, 60], [26, 60], { curve: [[33, 40], [34, 20], [30, 6]] }, [30, 0]) });
  clean(ring);
  const walls = 2 * PI * 1.5 * (20.75 * 60 + 31.5 * 60 + 25 * 7); // inside, outside and floor, about
  near(ring.volume, walls, 0.04);
});

test('a wall that does not fit a bottle is refused', () => {
  const solid = kernel.build(part([bottle])).volume;
  for (const t of [13, 40]) { // wider than the neck, and than the whole bottle
    const out = kernel.build(part([{ ...bottle, hollow: { t, open: ['+Z'] } }]));
    assert.deepEqual(out.problems.map((p) => p.text), [`it was left solid: a wall of ${t} mm does not fit`]);
    near(out.volume, solid);
  }
});

test('a curve may be the first or the last segment, and hold expressions', () => {
  const { volume } = archOf(archShape);
  const back = { curve: arch.slice(0, 4).reverse() };
  near(archOf(outline(arch[0], over, [80, 0], [-80, 0])).volume, volume);
  near(archOf({ kind: 'path', points: [{ curve: arch }, [80, 0], [-80, 0]] }).volume, volume);
  near(archOf(outline(arch[0], [-80, 0], [80, 0], [80, 18], back)).volume, volume);
  const named = part([{ id: 'arm', type: 'extrude', axis: '+Y', depth: 20, shape: outline([80, 0], [-80, 0], arch[0], { curve: [[-40, 26], [0, 'top'], [40, 'top-3'], [80, 18]] }) }], { top: { value: 30, unit: 'mm' } });
  near(kernel.build(named).volume, volume);
  const alone = archOf(outline([0, 0], { curve: [[10, 5], [20, 0], [10, -5], [0, 0]] }));
  clean(alone);
  assert.equal(alone.pieces, 1);
});

test('a curve does not bulge out between points at uneven distances', () => {
  const out = archOf(outline([-80, 0], [-80, 18], { curve: [[-60, 10], [-40, 18], [-20, 10], [0, 18], [80, 18]] }, [80, 0]));
  clean(out);
  assert.ok(out.box[1][2] < 23, `${out.box[1][2]} high`);
});

test('corners before and after a curve can be rounded', () => {
  const { volume } = archOf(archShape);
  const ends = (r) => ({ curve: [...arch.slice(1, 4), [80, 18, r]] });
  const lost = (shape) => {
    const out = archOf(shape);
    clean(out);
    return volume - out.volume;
  };
  // What a radius takes off a corner between straight lines, to compare with.
  const corner = (slope) => { const half = (Math.PI / 2 - Math.atan(slope)) / 2; return 20 * 16 * (Math.tan(half) - half); };
  const [before, after] = [corner(0.22), corner(0.24)];
  const left = lost(outline([80, 0], [-80, 0], [-80, 18, 4], over));
  near(lost(outline([-80, 18, 4], over, [80, 0], [-80, 0])), left, 0.01);
  const right = lost(outline([80, 0], [-80, 0], arch[0], ends(4)));
  near(left, before, 0.05);
  near(right, after, 0.05);
  near(lost(outline([-80, 0], [-80, 18, 4], ends(4), [80, 0])), left + right, 0.01); // the volume of the whole arm is good to a few parts in a million
  near(lost(outline([-80, 18, 4], [-80, 0], [80, 0], [80, 18], { curve: arch.slice(0, 4).reverse() })), left, 0.01);
  // One that does not fit is made smaller, until it takes the whole short side.
  const tight = archOf(outline([80, 0], [-80, 0], arch[0], ends(60)));
  assert.match(tight.problems.map((p) => p.text).join(), /^rounded by [\d.]+ mm, because 60 mm does not fit$/);
  assert.ok(volume - tight.volume > after * 10, `${volume - tight.volume}`);
  assert.equal(tight.pieces, 1);
});

// What a radius takes off a square corner, 10 deep.
const offCorner = (...radii) => radii.reduce((sum, rad) => sum + (1 - PI / 4) * rad ** 2 * 10, 0);
const barOf = (start, ...to) => kernel.build(part([{ id: 'bar', type: 'extrude', depth: 10, shape: outline(start, ...to) }]));
const texts = (out) => out.problems.map((p) => [p.level, p.text]);
const less = (used, asked) => ['warning', `rounded by ${used} mm, because ${asked} mm does not fit`];

test('two corners that fill a whole side make a true round end', () => {
  for (const [out, want] of [
    [barOf([0, 0], [40, 0, 2.5], [40, 5, 2.5], [0, 5]), 2000 - offCorner(2.5, 2.5)],
    [barOf([0, 0], [40, 0, 1], [40, 5, 4], [0, 5]), 2000 - offCorner(1, 4)],
    [barOf([0, 0, 2.5], [40, 0], [40, 5], [0, 5, 2.5]), 2000 - offCorner(2.5, 2.5)],
    [barOf([0, 0, 2.5], [40, 0, 2.5], [40, 5, 2.5], [0, 5, 2.5]), 2000 - offCorner(2.5, 2.5, 2.5, 2.5)],
    [barOf([0, 0, 5], [10, 0, 5], [10, 10, 5], [0, 10, 5]), PI * 250],
    [barOf([0, 0], [40, 0, 5], [40, 5], [0, 5]), 2000 - offCorner(5)], // one corner takes the side alone
    [kernel.build(part([{ id: 'bar', type: 'extrude', depth: 10, shape: { ...outline([0, 0], [40, 0], [40, 5], [0, 5]), r: 2.5 } }])), 2000 - offCorner(2.5, 2.5, 2.5, 2.5)],
  ]) {
    clean(out);
    assert.equal(out.pieces, 1);
    near(out.volume, want);
  }
});

test('corner radii that do not fit are made smaller until they do, with one warning', () => {
  const cases = [
    [barOf([0, 0], [40, 0, 3], [40, 5, 3], [0, 5]), [2.5, 2.5], [less(2.5, 3)]],
    [barOf([0, 0], [40, 0, 8], [40, 5], [0, 5]), [5], [less(5, 8)]],
    [barOf([0, 0, 3], [40, 0], [40, 5], [0, 5, 3]), [2.5, 2.5], [less(2.5, 3)]],
    [barOf([0, 0, 9], [40, 0, 1], [40, 5], [0, 5]), [5, 1], [less(5, 9)]], // one that fits stays as it is
    [barOf([0, 0], [40, 0, 2], [40, 5, 8], [0, 5]), [1, 4], [['warning', `${less(1, 2)[1]}, and by 4 mm, because 8 mm does not fit`]]],
    [kernel.build(part([{ id: 'bar', type: 'extrude', depth: 10, at: [[0, 0, 0], [0, 20, 0]], shape: { ...outline([0, 0], [40, 0], [40, 5], [0, 5]), r: 3 } }])), null, [less(2.5, 3)]],
  ];
  for (const [out, radii, says] of cases) {
    assert.deepEqual(texts(out).filter(([, text]) => !/separate pieces/.test(text)), says);
    near(out.volume, radii ? 2000 - offCorner(...radii) : 2 * (2000 - offCorner(2.5, 2.5, 2.5, 2.5)));
  }
});

test('corners beside an arc or a curve fill a side, or are made smaller and reported', () => {
  const half = (rad) => barOf([-10, 0, rad], [10, 0, rad], { arc: [-10, 0], via: [0, 10] });
  const fits = half(2);
  clean(fits);
  const tight = half(8);
  // The two largest circles in a half disc are one and the same, half as wide as the disc.
  assert.match(texts(tight).join(), /^warning,rounded by (5|4\.99\d) mm, because 8 mm does not fit$/);
  near(tight.volume, PI * 250, 0.01);
  assert.ok(tight.volume < fits.volume && fits.volume < PI * 500);
  // A bar with a bulging top, whose end is all round.
  const bulge = (rad) => barOf([0, 0], [40, 0, rad], [40, 5, rad], { curve: [[20, 9], [0, 5]] });
  const [sharp, small, large] = [0, 2, 6].map(bulge);
  clean(small);
  assert.match(texts(large).join(), /^warning,rounded by [23]\.\d+ mm, because 6 mm does not fit$/);
  assert.ok(sharp.volume > small.volume && small.volume > large.volume && large.volume > sharp.volume - 60, `${large.volume}`);
});

test('the profile of a revolve takes corners that fill a side, and reports those that do not fit', () => {
  const disc = (rad) => kernel.build(part([{ id: 'disc', type: 'revolve', profile: [[0, 0], [20, 0, rad], [20, 5, rad], [0, 5]] }]));
  const want = 2 * PI * (17.5 * 5 * 8.75 + (PI * 2.5 ** 2 / 2) * (17.5 + (4 * 2.5) / (3 * PI)));
  clean(disc(2.5));
  near(disc(2.5).volume, want);
  near(disc(3).volume, want);
  assert.deepEqual(texts(disc(3)), [less(2.5, 3)]);
});

test('a curve with too few points is a line, or is reported', () => {
  near(archOf(outline([0, 0], [10, 0], { curve: [[10, 10]] }, [0, 10])).volume, 2000);
  near(archOf(outline([0, 0], [10, 0], { curve: [[10, 0], [10, 10], [10, 10]] }, [0, 10])).volume, 2000);
  near(archOf(outline([0, 0], [10, 0], [10, 10], [0, 10], { curve: [[0, 0]] })).volume, 2000);
  for (const curve of [[], 'x', [5, 5]]) {
    assert.equal(archOf(outline([0, 0], [10, 0], { curve }, [0, 10])).problems[0].text, 'a curve needs a list of points');
  }
});

test('a curve that crosses another side is refused, and a band follows a curve', () => {
  const dips = archOf(outline([-80, 0], [-80, 18], { curve: [[-40, 10], [0, -8], [40, 10], [80, 18]] }, [80, 0]));
  assert.match(dips.problems[0].text, /crosses itself near .* between side 2 and side 4/);
  const band = archOf({ ...archShape, band: { w: 2, inset: 1 } });
  clean(band);
  assert.equal(band.pieces, 1);
  assert.ok(band.volume > 0 && band.volume < archOf(archShape).volume * 0.25, `${band.volume}`);
});

// The angle in degrees between the two side faces that meet at [x, z].
const kinkAt = (out, [x, z]) => {
  const found = [];
  for (let i = 0; i < out.vertices.length; i += 3) {
    const [vx, , vz] = out.vertices.slice(i, i + 3);
    const n = out.normals.slice(i, i + 3);
    if (Math.hypot(vx - x, vz - z) < 1e-3 && Math.abs(n[1]) < 0.5) found.push(Math.atan2(n[2], n[0]));
  }
  assert.ok(found.length >= 4, `two faces meet at ${x}, ${z}`);
  return Math.max(...found.map((a) => Math.abs(Math.atan2(Math.sin(a - found[0]), Math.cos(a - found[0]))))) * (180 / PI);
};
// How many lines there are between the side faces: one at each corner that is not smooth.
const sideFaces = ({ lines }) => segments({ lines }).filter(([a, b]) => Math.abs(a[1] - b[1]) > 1e-3).length;

test('a smooth arc carries on from the side before it', () => {
  const bend = archOf(outline([0, 0], [40, 0], { arc: [60, 20], smooth: true }, [60, 40], [0, 40]));
  clean(bend);
  assert.ok(kinkAt(bend, [40, 0]) < 0.5);
  near(bend.volume, 20 * (60 * 40 - (400 - PI * 100)));
  assert.ok(kinkAt(archOf(outline([0, 0], [40, 0], { arc: [60, 20], via: [52, 6] }, [60, 40], [0, 40])), [40, 0]) > 0.5);
  // From a slanted line, from another arc, and more than half a circle.
  const chain = archOf(outline([0, 0], [40, -10], { arc: [60, 10], smooth: true }, { arc: [50, 40], smooth: true }, [0, 40]));
  clean(chain);
  for (const p of [[40, -10], [60, 10]]) assert.ok(kinkAt(chain, p) < 0.5);
  const round = archOf(outline([0, 0], [40, 0], { arc: [30, 30], smooth: true }, [0, 30]));
  clean(round);
  assert.ok(kinkAt(round, [40, 0]) < 0.5);
  // Straight ahead it is a line.
  near(archOf(outline([0, 0], [20, 0], { arc: [40, 0], smooth: true }, [40, 10], [0, 10])).volume, 20 * 400);
});

test('a smooth curve carries on from the side before it, through all its points', () => {
  const points = [[60, 8], [75, 25], [80, 50]];
  const shape = (curve, ...more) => outline([0, 0], [40, 0], ...more, { curve, smooth: true }, [0, 50]);
  const out = archOf(shape(points), {}, { fine: true });
  clean(out);
  assert.ok(kinkAt(out, [40, 0]) < 0.5);
  assert.equal(sideFaces(out), 3); // the curve runs on from the side before it without a line
  for (const p of points) assert.ok(Math.min(...segments(out).map((s) => fromLine(p, s))) < 0.05, `misses ${p}`);
  assert.ok(kinkAt(archOf(outline([0, 0], [40, 0], { curve: points }, [0, 50])), [40, 0]) > 0.5);
  const single = archOf(shape([[80, 50]]));
  clean(single);
  assert.ok(kinkAt(single, [40, 0]) < 0.5);
  const afterArc = archOf(shape(points, { arc: [50, 3], smooth: true }));
  clean(afterArc);
  assert.ok(kinkAt(afterArc, [50, 3]) < 0.5);
});

test('smooth goes with rounded corners elsewhere in the path', () => {
  const to = [[40, 0], { arc: [60, 20], smooth: true }, [60, 40], [0, 40]];
  const sharp = archOf(outline([0, 0], ...to));
  const all = archOf({ ...outline([0, 0], ...to), r: 4 });
  clean(all);
  near(sharp.volume - all.volume, 3 * 20 * 16 * (1 - PI / 4), 1e-3); // three square corners
  assert.ok(kinkAt(all, [40, 0]) < 0.5);
  const own = archOf(outline([0, 0], [40, 0, 4], ...to.slice(1)));
  clean(own);
  near(own.volume, sharp.volume);
});

test('smooth is ignored on a first segment, and reported where it cannot be met', () => {
  const half = (more) => archOf(outline([-5, 0], { arc: [5, 0], via: [0, 5], ...more }, [0, -5])).volume;
  near(half({ smooth: true }), half({}));
  near(archOf(outline(arch[0], { ...over, smooth: true }, [80, 0], [-80, 0])).volume, archOf(archShape).volume);
  const text = (...to) => archOf(outline([0, 0], ...to)).problems[0].text;
  const back = 'side 2 cannot be smooth, because it goes straight back along the side before it';
  assert.equal(text([40, 0], { arc: [10, 0], smooth: true }, [0, 40]), back);
  assert.equal(text([40, 0], { curve: [[10, 0], [0, 20]], smooth: true }, [0, 40]), back);
  assert.match(text([40, 0], { arc: [60, 20] }, [0, 40]), /^side 2 is an arc and needs a "via" point/);
  assert.match(text({ arc: [60, 20], smooth: true }, [0, 40]), /^side 1 is an arc and needs a "via" point/);
});

test('a part with plain numbers, a spring and a hinge halves when its length does', () => {
  const guess = (value) => ({ label: 'x', value, unit: 'mm', source: 'guess' });
  const p = part([
    block('length', 'width', 'base_h', { round: 1 }),
    { id: 'recess', type: 'hole', axis: '-Z', at: ['length/2-17', 0, 'base_h'], d: 12, depth: 5 },
    { id: 'grooves', type: 'extrude', op: 'cut', axis: '+Z', at: ['-length/2+8', 0, 0], depth: 1, shape: { kind: 'rect', w: 1.8, h: 'width-8' }, repeat: { linear: { count: 3, step: [6, 0, 0] } } },
    { id: 'spring', type: 'spring', axis: '+Z', at: [-30, 0, 'base_h-0.5'], d: 8, wire: 1, h: 11, turns: 6 },
    { id: 'arm', type: 'extrude', group: 'top', at: [0, 0, 30], depth: 10, shape: { kind: 'rect', w: 'length-10', h: 34 }, hollow: { t: 2, open: ['-Z'] } },
  ], { length: guess(170), width: guess(40), base_h: guess(12) });
  p.joints = [{ id: 'hinge', group: 'top', axis: '-Y', at: ['-length*0.4', 0, 35], min: 0, max: 180, now: 30 }];
  const before = kernel.build(p);
  clean(before);
  const half = clone(p);
  Object.assign(half.params.length, { value: 85, source: 'said' });
  scaleGuesses(half, 'length', p.params.length, longestSide(before));
  const after = kernel.build(half);
  clean(after);
  const sides = ({ box: [low, high] }) => high.map((v, k) => v - low[k]);
  sides(after).forEach((v, k) => near(v, sides(before)[k] / 2, 0.01));
  near(after.volume, before.volume / 8, 0.01);
});

// ---------- a pocket for another piece ----------

const stemmedBud = (more = {}) => [
  { id: 'ball', type: 'sphere', group: 'bud', at: [0, 0, 15], d: 'ball_d', ...more },
  { id: 'stem', type: 'cylinder', group: 'bud', at: [0, 0, 15], d: 4, h: 25 },
];
const pocketFor = (name, more = {}) => ({ id: `${name}_pocket`, type: 'pocket', for: name, gap: 'gap', ...more });
const budSizes = (ball_d = 12) => ({ ball_d: { value: ball_d, unit: 'mm' }, gap: { value: 0.3, unit: 'mm' } });
const caseWithBud = (ball_d, ...steps) => part([block(30, 30, 30), ...steps], budSizes(ball_d));

test('a pocket leaves the gap all round the piece in it, wherever that piece stands in the list', () => {
  for (const steps of [[...stemmedBud(), pocketFor('bud')], [pocketFor('bud'), ...stemmedBud()]]) {
    const out = kernel.build(caseWithBud(12, ...steps));
    clean(out);
    const solids = kernel.body().solids;
    assert.equal(solids.length, 2);
    near(measureVolume(solids[0].intersect(solids[1])), 0);
    near(measureDistanceBetween(solids[0], solids[1]), 0.3, 1e-3);
  }
});

test('a pocket changes with the piece in it, and is left alone otherwise', () => {
  const caseVolume = (p) => {
    const ids = [];
    clean(kernel.build(p, { onStep: (id) => ids.push(id) }));
    return { ids, volume: Math.max(...kernel.body().solids.map((s) => measureVolume(s))) };
  };
  const steps = [pocketFor('bud'), ...stemmedBud()];
  const small = caseVolume(caseWithBud(12, ...steps));
  assert.deepEqual(caseVolume(caseWithBud(12, ...steps)).ids, []);
  const large = caseVolume(caseWithBud(16, ...steps));
  assert.deepEqual(large.ids, ['ball', 'stem', 'bud_pocket']);
  assert.ok(large.volume < small.volume - 1000, `${large.volume} is not much less than ${small.volume}`);
});

// Pieces with a pocket in a body, each with small changes that need no more room and some that do.
const own = (id, more) => ({ id, group: 'piece', ...more });
const inBody = (body, ...steps) => part([body, ...steps, pocketFor('piece')], budSizes());
const MOVING = {
  lid: {
    body: block(80, 60, 20),
    piece: [own('plate', { type: 'extrude', axis: '+Z', at: [0, 0, 14], depth: 6, shape: { kind: 'rect', w: 60, h: 40, r: 5 } }),
      own('plug', { type: 'cylinder', axis: '-Z', at: [0, 0, 15], d: 24, h: 9 })],
    inside: { type: 'cylinder', axis: '+Z', at: [18, 8, 15], d: 6, h: 4 },
    blind: { type: 'hole', axis: '+Z', at: [-20, 0, 14], d: 5, depth: 3 },
    boss: { type: 'cylinder', axis: '-Z', at: [20, 0, 15], d: 6, h: 6 },
  },
  drawer: {
    body: block(80, 60, 40),
    piece: [own('tray', { type: 'extrude', axis: '+Z', at: [0, -10, 8], depth: 24, shape: { kind: 'rect', w: 50, h: 50 }, hollow: { t: 4, open: ['+Z'] } })],
    inside: { type: 'cylinder', axis: '+Y', at: [0, -34, 20], d: 8, h: 2 },
    blind: { type: 'hole', axis: '+Y', at: [10, -35, 20], d: 3, depth: 2 },
    boss: { type: 'cylinder', axis: '-Z', at: [0, 0, 10], d: 8, h: 6 },
  },
  lever: {
    body: block(100, 50, 30),
    piece: [own('hub', { type: 'cylinder', axis: '+Z', at: [-25, 0, 10], d: 24, h: 10 }),
      own('arm', { type: 'extrude', axis: '+Z', at: [5, 0, 10], depth: 8, shape: { kind: 'rect', w: 60, h: 10 } })],
    inside: { type: 'cylinder', axis: '+Z', at: [15, 0, 11], d: 6, h: 5 },
    blind: { type: 'hole', axis: '-Z', at: [20, 0, 18], d: 5, depth: 4 },
    boss: { type: 'cylinder', axis: '+Z', at: [10, 0, 12], d: 6, h: 12 },
  },
};
for (const [name, { body, piece, inside, blind, boss }] of Object.entries(MOVING)) {
  test(`a pocket for a ${name} is only made again for a change that needs more room`, async () => {
    const [k, fresh] = [await loadKernel(), await loadKernel()];
    const build = (...more) => {
      const ids = [];
      const p = inBody(body, ...piece, ...more);
      const out = k.build(p, { onStep: (id) => ids.push(id) });
      assert.deepEqual(out.problems.filter(({ text }) => !/^it adds nothing|inside the solid of/.test(text)), []);
      const alone = fresh.build(p);
      near(out.volume, alone.volume, 1e-9);
      boxIs(out, alone.box);
      return ids.includes('piece_pocket');
    };
    const [pin, hole, stud] = [own('pin', inside), own('hole', blind), own('stud', boss)];
    assert.ok(build());
    assert.equal(build(pin), false, 'a cylinder inside the piece');
    assert.equal(build(pin, hole), false, 'and a blind hole');
    assert.ok(build(pin, hole, stud), 'a boss that reaches out');
    assert.equal(build(pin, { ...hole, d: hole.d - 1 }, stud), false, 'another size for a hole before the boss');
  });
}

// Hollow pieces with details that get a pin or roller which reaches out of them, and the body with a pocket for them.
const flatRect = (w, h) => ({ kind: 'rect', w, h });
const PINNED = {
  drawer: {
    body: block(90, 64, 40, { hollow: { t: 2, open: '+Z' } }),
    piece: [own('tray', { type: 'extrude', axis: '+Z', at: [0, -4, 4], depth: 24, shape: flatRect(76, 58), hollow: { t: 1.6, open: '+Z' } }),
      own('front', { type: 'extrude', axis: '-Y', at: [0, -31, 16], depth: 3, shape: flatRect(84, 30) })],
    detail: own('walls', { type: 'extrude', axis: '+Z', at: [[-14, -4, 5], [14, -4, 5]], depth: 18, shape: flatRect(1.6, 56) }),
    pin: own('pin', { type: 'cylinder', axis: '+X', at: [-41, 18, 14], d: 5, h: 82 }),
  },
  lid: {
    body: block(104, 70, 40, { hollow: { t: 2.4, open: '+Z' } }),
    piece: [own('lid', { type: 'extrude', axis: '+Y', both: true, at: [0, 0, 0], depth: 60, shape: outline([-50, 30], [50, 30], [50, 44], { curve: [[30, 52], [0, 56], [-30, 52], [-50, 44]] }), hollow: { t: 2, open: '-Z' } })],
    detail: own('ribs', { type: 'extrude', axis: '+Z', at: [[-25, 0, 40], [25, 0, 40]], depth: 11, shape: flatRect(1.6, 57) }),
    pin: own('roller', { type: 'extrude', axis: '+X', at: [-46, 28, 34], depth: 92, shape: { kind: 'circle', d: 8 } }),
  },
};
for (const [name, { body, piece, detail, pin }] of Object.entries(PINNED)) {
  test(`a pin on a hollow ${name} only makes the pocket larger around the pin`, async () => {
    let offsets = 0;
    let fails = 0;
    const wrap = (lib) => ({
      makeOffset: (...args) => {
        offsets++;
        if (fails-- > 0) throw new Error('no offset');
        return lib.makeOffset(...args);
      },
    });
    const build = (k, ...steps) => {
      offsets = 0;
      const out = k.build(inBody(body, ...steps), { later: true });
      assert.deepEqual(out.problems, []);
      return { ...out, offsets, solids: k.body().solids };
    };
    const k = await loadKernel(wrap);
    build(k, ...piece, detail);
    const added = build(k, ...piece, detail, pin);
    assert.equal(added.offsets, 1, 'nothing but the pin is moved out');
    const same = (other) => {
      near(other.volume, added.volume, 1e-6);
      boxIs(other, added.box);
    };
    same(build(await loadKernel(), ...piece, detail, pin)); // opened from a file
    const whole = build(await loadKernel(wrap), ...piece, pin, detail); // with the pin further up, all steps are moved out
    assert.ok(whole.offsets > 1);
    same(whole);

    const careful = await loadKernel(wrap);
    build(careful, ...piece, detail);
    fails = 1; // the pin cannot be moved out by itself
    const again = build(careful, ...piece, detail, pin);
    assert.ok(again.offsets > 2, 'the whole piece is moved out instead');
    same(again);
  });
}

test('a pocket is made again when in doubt', () => {
  const { body, piece, inside } = MOVING.lever;
  const made = (steps, gap = 0.3) => {
    const ids = [];
    const p = inBody(body, ...steps);
    p.params.gap.value = gap;
    const out = kernel.build(p, { onStep: (id) => ids.push(id) });
    assert.deepEqual(out.problems.filter((x) => x.level === 'error'), []);
    return ids.includes('piece_pocket');
  };
  const bore = own('bore', { type: 'hole', axis: '-Z', at: [-25, 0, 20], d: 8, depth: 'through' });
  const rib = (w) => own('rib', { type: 'extrude', axis: '+Z', at: [15, 0, 11], depth: 5, shape: { kind: 'rect', w: 10, h: w } });
  made(piece);
  assert.ok(made(piece, 0.4), 'another gap');
  made(piece);
  assert.equal(made([...piece, rib(10.4)]), false, 'a rib that stays in the gap');
  assert.ok(made([...piece, rib(10.8)]), 'one that does not');
  assert.ok(made([...piece, bore]), 'a hole right through');
  assert.ok(made([...piece, bore, own('plug', { type: 'cylinder', axis: '+Z', at: [-25, 0, 10], d: 8, h: 10 })]), 'a plug in it');
  assert.ok(made([...piece, own('cup', { type: 'extrude', op: 'cut', axis: '-Z', at: [5, 0, 18], depth: 5, shape: { kind: 'rect', w: 50, h: 8 } })]), 'a tray cut into it');
  assert.ok(made([...piece, own('pin', inside), own('thin', { type: 'shell', t: 1, open: ['+Z'] })]), 'a shell');
});

test('a pocket follows loose balls too, and is made for the closed position', () => {
  const p = caseWithBud(8, { ...stemmedBud()[0], at: [[-6, 0, 15], [6, 0, 15]] }, pocketFor('bud'));
  p.joints = [{ id: 'out', type: 'slide', group: 'bud', axis: '+Z', min: 0, max: 50, now: 50 }];
  const out = kernel.build(p);
  assert.deepEqual(out.problems.filter((x) => x.level === 'error'), []);
  near(out.volume, 27000 - 2 * (4 / 3) * PI * (4.3 ** 3 - 4 ** 3));
});

// OpenCascade cannot measure between some round faces on one axis. Then every corner of both meshes is measured.
const leastGap = (a, b) => {
  try {
    return measureDistanceBetween(a, b);
  } catch {
    return Math.min(...[[a, b], [b, a]].map(([from, to]) => {
      const { vertices } = from.mesh({ tolerance: 0.02, angularTolerance: 0.2 });
      const spots = Array.from({ length: vertices.length / 3 }, (_, i) => makeVertex(vertices.slice(i * 3, i * 3 + 3)));
      return measureDistanceBetween(makeCompound(spots), to);
    }));
  }
};

// Checks the gap at places all over the pocket, as the least distance alone could hide a wide spot.
// It may be wider by the share `wider`, but never tighter than a tenth.
const gapAllRound = (steps, gap, wider = 0.1) => {
  const out = kernel.build(part([block(60, 40, 20), ...steps, pocketFor('egg', { gap })]));
  clean(out);
  const [base, egg] = kernel.body().solids.sort((a, b) => b.boundingBox.width - a.boundingBox.width);
  assert.ok(measureVolume(base) < 48000 - 500, `the block still has ${measureVolume(base)}`);
  near(leastGap(base, egg), gap, 0.1);
  const walls = base.faces.filter((face) => face.geomType !== 'PLANE');
  assert.ok(walls.length);
  for (const wall of walls) {
    // The corners of its mesh lie on the wall itself, and not on its surface beyond the edge.
    const { vertices } = wall.mesh({ tolerance: 0.1, angularTolerance: 0.4 });
    const every = 3 * Math.ceil(vertices.length / 3 / 12);
    for (let i = 0; i < vertices.length; i += every) {
      const found = measureDistanceBetween(makeVertex(vertices.slice(i, i + 3)), egg);
      near(found, gap, found > gap ? wider : 0.1);
    }
  }
};
const eggStep = (more = {}) => ({ id: 'egg', type: 'sphere', group: 'egg', at: [0, 0, 18], size: [30, 22, 20], ...more });

test('a pocket for an egg leaves the gap all round it', () => {
  for (const gap of [0.3, 1]) gapAllRound([eggStep()], gap);
});

test('a pocket for a flat pebble or a long bean leaves the gap all round it, turned or not', () => {
  gapAllRound([eggStep({ size: [30, 24, 5], rot: { axis: 'X', deg: 25 } })], 1);
  gapAllRound([eggStep({ size: [40, 8, 9], at: [3, -2, 17] })], 0.3);
});

test('a pocket for an egg that is joined to something else leaves the gap too', () => {
  gapAllRound([eggStep(), { id: 'stem', type: 'cylinder', group: 'egg', at: [0, 0, 18], d: 4, h: 20 }], 0.3);
});

const wideBlock = () => block(120, 60, 20, { shape: { kind: 'rect', w: 120, h: 60, r: 8 } });
const leftEgg = (size, more = {}) => [eggStep({ at: [-30, 0, 18], size, ...more }), pocketFor('egg', { gap: 0.3 })];
const eggCopy = (more) => [{ id: 'twin', type: 'copy', of: 'egg', group: 'twin', ...more }, pocketFor('twin', { gap: 0.3 })];

test('a pocket for an egg takes under a second and a half, and two with a mirrored copy under two and a half', (t) => {
  kernel.build(part([wideBlock(), ...leftEgg([28, 20, 17])])); // the engine warms up
  for (const [name, long, more, most] of [['one', 30, [], 1.5], ['two', 32, eggCopy({ mirror: 'X' }), 2.5]]) {
    let best = Infinity;
    for (const k of [0, 0.3, 0.6]) {
      const from = now();
      const out = kernel.build(part([wideBlock(), ...leftEgg([long + k, 20, 18 - k]), ...more]));
      best = Math.min(best, minus(now(), from).processor / 1000);
      clean(out);
    }
    t.diagnostic(`${name}: ${best.toFixed(2)} s of processor time`);
    assert.ok(best < most, `${name}: ${best} s`);
  }
});

// A smooth piece to hold, such as a handle, through these sections and with rounded edges.
const smoothGrip = (sections, more = {}) => ({ id: 'egg', type: 'loft', group: 'egg', axis: '+X', at: [-20, 0, 18], ruled: false, round: 1, sections: sections.map(([h, shape]) => ({ h, shape })), ...more });

test('a pocket for a smooth grip with rounded edges leaves the gap all round it', () => {
  gapAllRound([smoothGrip([[0, soft(12, 9, 2)], [20, soft(18, 11, 3)], [40, soft(10, 8, 2)]])], 0.4);
});

test.slow('a pocket for a smooth grip with a waist, or an oval one that is turned, leaves the gap all round it', () => {
  gapAllRound([smoothGrip([[0, soft(20, 14, 4)], [20, soft(10, 8, 3)], [40, soft(20, 14, 4)]])], 0.4);
  const oval = (w, h) => ({ kind: 'ellipse', w, h });
  gapAllRound([smoothGrip([[0, oval(14, 10)], [20, oval(20, 13)], [40, oval(12, 9)]], { rot: { axis: 'Z', deg: 15 } })], 0.6);
});

test('a pocket for a smooth grip with rounded edges takes less than three seconds of processor time', async (t) => {
  const own = await loadKernel();
  const took = [44, 44.4, 43.6].map((w) => {
    const p = part([
      block(150, 70, 30, { shape: soft(150, 70, 8) }),
      smoothGrip([[0, soft(30, 18, 4)], [50, soft(w, 24, 6)], [100, soft(24, 16, 4)]], { at: [-50, 0, 28], round: 2 }),
      pocketFor('egg', { gap: 0.4 }),
    ]);
    const from = process.cpuUsage();
    const out = own.build(p, { later: true });
    const { user, system } = process.cpuUsage(from);
    clean(out);
    return (user + system) / 1e6;
  });
  t.diagnostic(`${took.map((s) => s.toFixed(2)).join(', ')} s`);
  assert.ok(Math.min(...took) < 3, `${took} s`);
});

test('a piece that is too large for the pocket of an egg is still reported', () => {
  const steps = [wideBlock(), ...leftEgg([30, 20, 18])];
  clean(kernel.build(part(steps)));
  const { problems } = kernel.build(part([...steps, { ...steps[1], id: 'big', group: 'big', size: [34, 24, 22] }]));
  assert.ok(problems.some(({ text }) => /"big" and the fixed body run through each other/.test(text)), JSON.stringify(problems));
});

test('a pocket for a copy is that of the first piece put where the copy is, with the gap all round', async () => {
  let offsets = 0;
  const own = await loadKernel((all) => ({ makeOffset: (...args) => {
    offsets++;
    return all.makeOffset(...args);
  } }));
  for (const [size, turn, put] of [
    [[30, 20, 18], undefined, { mirror: 'X' }],
    [[30, 24, 7], { axis: 'X', deg: 25 }, { rot: { axis: 'Z', deg: 40, about: [-30, 0, 0] }, move: [55, 3, 0] }],
  ]) {
    offsets = 0;
    clean(own.build(part([wideBlock(), ...leftEgg(size, { rot: turn }), ...eggCopy(put)])));
    assert.equal(offsets, 1);
    const [base, ...eggs] = own.body().solids.toSorted((a, b) => b.boundingBox.width - a.boundingBox.width);
    assert.equal(eggs.length, 2);
    const walls = base.faces.filter((face) => face.geomType === 'OFFSET_SURFACE');
    for (const egg of eggs) {
      const mine = walls.filter((wall) => (wall.boundingBox.center[0] > 0) === (egg.boundingBox.center[0] > 0));
      assert.ok(mine.length);
      for (const wall of mine) {
        const { vertices } = wall.mesh({ tolerance: 0.1, angularTolerance: 0.4 });
        const every = 3 * Math.ceil(vertices.length / 3 / 8);
        for (let i = 0; i < vertices.length; i += every) {
          const gap = measureDistanceBetween(makeVertex(vertices.slice(i, i + 3)), egg);
          assert.ok(gap > 0.3 * 0.95 && gap < 0.3 * 2, `the gap is ${gap}`);
        }
      }
    }
  }
});

// Pieces with a text on them, each sunk into a block with a pocket for it. `raised` and `cut` are how high and how deep the text is.
const markedPieces = {
  lid: {
    steps: [
      { id: 'plate', type: 'extrude', group: 'g', at: [0, 0, 14], depth: 6, shape: { kind: 'rect', w: 60, h: 40, r: 6 } },
      { id: 'soft', type: 'fillet', group: 'g', r: 1.5, edges: { face: '+Z' } },
      { id: 'knob', type: 'cylinder', group: 'g', at: [0, 14, 19], d: 8, h: 7 },
    ],
    text: { axis: '+Z', at: [0, -4, 20], shape: { kind: 'text', text: 'SALT', h: 9 } },
  },
  drawer: {
    steps: [
      { id: 'tray', type: 'extrude', group: 'g', at: [0, 0, 6], depth: 18, shape: { kind: 'rect', w: 60, h: 40, r: 4 }, hollow: { t: 2, open: ['+Z'] } },
      { id: 'grip', type: 'cylinder', group: 'g', axis: '-Y', at: [22, -19, 15], d: 6, h: 6 },
    ],
    text: { axis: '-Y', at: [-6, -20, 15], shape: { kind: 'text', text: 'NAILS', h: 7 } },
  },
  lever: {
    steps: [
      { id: 'arm', type: 'extrude', group: 'g', at: [0, 0, 12], depth: 6, shape: { kind: 'slot', len: 64, w: 16 } },
      { id: 'hub', type: 'cylinder', group: 'g', at: [-24, 0, 11], d: 20, h: 9 },
      { id: 'pin', type: 'hole', group: 'g', axis: '-Z', at: [-24, 0, 20], d: 5, depth: 'through' },
    ],
    text: { axis: '+Z', at: [8, 0, 18], shape: { kind: 'text', text: 'PUSH', h: 8 } },
  },
};
const markStep = (text, depth, more = {}) => {
  const cut = depth < 0;
  const k = text.axis === '-Y' ? 1 : 2;
  const into = text.axis === '-Y' ? 1 : -1; // the way into the piece
  const at = text.at.map((v, i) => (i === k && !cut ? v + into * 0.2 : v));
  const axis = cut ? { '+Z': '-Z', '-Y': '+Y' }[text.axis] : text.axis;
  return { id: 'name', type: 'extrude', group: 'g', op: cut ? 'cut' : 'add', ...text, axis, at, depth: cut ? -depth : depth + 0.2, ...more };
};
const markedCase = (...steps) => part([block(90, 70, 30), ...steps, pocketFor('g', { gap: 0.4 })]);
const blockLeft = (k) => measureVolume(k.bodies().find(({ group }) => !group).body);
const inEachOther = (k) => measureVolume(k.bodies()[0].body.intersect(k.bodies()[1].body));

for (const [name, { steps, text }] of Object.entries(markedPieces)) {
  test(`a pocket for a ${name} is made without the text on it`, async (t) => {
    let offsets = 0;
    const load = () => loadKernel((lib) => ({ makeOffset: (...args) => (offsets++, lib.makeOffset(...args)) }));
    const depths = [0.3, 1, -0.6];
    const parts = [markedCase(...steps), ...depths.map((depth) => markedCase(...steps, markStep(text, depth)))];
    const least = parts.map(() => Infinity);
    const kernels = [];
    // In turns, as the first builds of all are slower while the engine warms up.
    for (let round = 0; round < 5; round++) {
      for (const [i, p] of parts.entries()) {
        kernels[i] = await load();
        const from = now();
        clean(kernels[i].build(p));
        least[i] = Math.min(least[i], minus(now(), from).processor);
      }
    }
    t.diagnostic(`${least.map((ms) => ms.toFixed(0)).join(', ')} ms without text and with it ${depths.join(', ')} mm high`);
    const taken = 90 * 70 * 30 - blockLeft(kernels[0]);
    for (const [i, depth] of depths.entries()) {
      const k = kernels[i + 1];
      assert.ok(least[i + 1] <= least[0] * 1.5, `${least[i + 1]} ms with the text, ${least[0]} ms without`);
      near(inEachOther(k), 0);
      const more = 90 * 70 * 30 - blockLeft(k) - taken;
      if (depth < 0.4) near(more / taken, 0, 0);
      else assert.ok(more > 0 && more < 40 * 10 * 1.1, `the block takes ${more}`);
      offsets = 0;
      const ids = [];
      clean(k.build(markedCase(...steps, markStep(text, depth, { shape: { ...text.shape, text: 'OIL' } })), { onStep: (id) => ids.push(id) }));
      assert.equal(offsets, 0);
      assert.deepEqual(ids, depth < 0.4 ? ['name'] : ['name', 'g_pocket']);
      near(inEachOther(k), 0);
    }
  });
}

test('a pocket leaves out a text around a round piece, on a copy, or under later steps', async () => {
  const wrapped = [
    { id: 'can', type: 'cylinder', group: 'g', at: [0, 0, 8], d: 30, h: 22 },
    { id: 'name', type: 'extrude', group: 'g', axis: '-Y', at: [0, -15, 18], depth: 1, wrap: 30, shape: { kind: 'text', text: 'TEA', h: 7 } },
  ];
  const k = await loadKernel();
  clean(k.build(markedCase(...wrapped)));
  near(inEachOther(k), 0);
  const removed = 90 * 70 * 30 - blockLeft(k) - PI * 15.4 ** 2 * 22.4;
  assert.ok(removed > 50 && removed < 300, `the block takes ${removed}`);

  const { steps: [plate, soft, knob], text } = markedPieces.lid;
  const ids = [];
  const build = (...steps) => {
    ids.length = 0;
    clean(k.build(part([block(90, 70, 30, { at: [0, 60, 0] }), ...steps]), { onStep: (id) => ids.push(id) }));
  };
  const twin = (words) => [plate, markStep(text, 0.3, { shape: { ...text.shape, text: words } }), { id: 'twin', type: 'copy', of: 'g', group: 'h', move: [0, 60, 0] }, pocketFor('h', { gap: 0.4 })];
  build(...twin('SALT'));
  build(...twin('OIL'));
  assert.deepEqual(ids, ['name', 'twin']);

  clean(k.build(markedCase(plate, markStep(text, 1), knob, soft)));
  near(inEachOther(k), 0);
});

test('a pocket leaves out other shallow marks, but not a rim, a deep cut or a hole right through', async () => {
  const [plate] = markedPieces.lid.steps;
  const k = await loadKernel();
  const taken = (...steps) => {
    clean(k.build(markedCase(plate, ...steps)));
    near(inEachOther(k), 0);
    return 90 * 70 * 30 - blockLeft(k);
  };
  const bare = taken();
  const on = (more) => ({ id: 'mark', type: 'extrude', group: 'g', at: [0, 0, 19.8], depth: 0.5, shape: { kind: 'circle', d: 12 }, ...more });
  near(taken(on()), bare, 1e-6);
  near(taken(on({ op: 'cut', axis: '-Z', at: [0, 0, 20], depth: 0.6 })), bare, 1e-6);
  near(taken(on({ depth: 1 })) - bare, 12.8 ** 2 * 0.8, 0.01);
  const rim = taken(on({ depth: 1, shape: { kind: 'circle', d: 30, holes: [{ kind: 'circle', d: 28 }] } })) - bare;
  assert.ok(rim > 0 && rim < 200, `the rim takes ${rim}`);
  const deep = (d) => taken(on({ op: 'cut', axis: '-Z', at: [0, 0, 20], depth: 4, shape: { kind: 'circle', d } }));
  near(deep(12), bare, 1e-6); // a small blind one is left out too, or a pin would stand in it
  assert.ok(deep(26) < bare - 200);
  assert.ok(taken({ id: 'mark', type: 'hole', group: 'g', axis: '-Z', at: [0, 0, 20], d: 12, depth: 'through' }) < bare - 500);
});

test('a pocket for a copy changes with the first piece, and also fits a copy with more on it', () => {
  const build = (size, ...more) => {
    const out = kernel.build(part([wideBlock(), ...leftEgg(size), ...eggCopy({ mirror: 'X' }), ...more]));
    clean(out);
    const [base] = kernel.body().solids.toSorted((a, b) => b.boundingBox.width - a.boundingBox.width);
    return measureVolume(base);
  };
  const [small, large] = [build([20, 16, 14]), build([26, 20, 16])];
  assert.ok(large < small - 1000, `${large} is not much less than ${small}`);
  const stemmed = build([20, 16, 14], { id: 'stem', type: 'cylinder', group: 'twin', axis: '-Z', at: [30, 0, 18], d: 4, h: 14 });
  assert.ok(stemmed < small - 30, `${stemmed} leaves no room for the stem, next to ${small}`);
});

// A tool that bends and gets thicker along its way, lying in a block.
const taperedTool = (from, to, more = {}) => ({
  id: 'tool', type: 'sweep', group: 'tool', at: [-45, 0, 18], path: [[0, 0, 0], [45, 6, 0], [90, 0, 0]], sections: [{ t: 0, shape: from }, { t: 1, shape: to }], ...more,
});

test('a pocket for a swept piece that changes width is checked without measuring between its curved faces', async (t) => {
  let slow = 0;
  const own = await loadKernel((lib) => ({ measureDistanceBetween: (a, b) => {
    if ([a, b].every((s) => s.faces.some((face) => /BSPLINE|OFFSET/.test(face.geomType)))) slow++;
    return lib.measureDistanceBetween(a, b);
  } }));
  // What was left of the block when OpenCascade measured the gap between all faces.
  for (const [name, from, to, left] of [
    ['round', { kind: 'circle', d: 10 }, { kind: 'circle', d: 16 }, 110355.35],
    ['rounded rectangle', { kind: 'rect', w: 10, h: 8, r: 2 }, { kind: 'rect', w: 16, h: 12, r: 3 }, 110697.13],
  ]) {
    const start = process.cpuUsage();
    const out = own.build(part([block(120, 50, 20, { shape: { kind: 'rect', w: 120, h: 50, r: 5 } }), taperedTool(from, to), pocketFor('tool', { gap: 0.3 })]));
    const { user, system } = process.cpuUsage(start);
    t.diagnostic(`${name}: ${((user + system) / 1e6).toFixed(2)} s of processor time`);
    clean(out);
    assert.equal(slow, 0, name);
    const [base, tool] = own.body().solids.toSorted((a, b) => b.boundingBox.width - a.boundingBox.width);
    near(measureVolume(base), left, left * 0.01);
    near(measureDistanceBetween(base, tool), 0.3, 0.015);
  }
});

test('a peg that goes into a swept piece after its pocket was cut is still reported', () => {
  const steps = [block(120, 50, 20), taperedTool({ kind: 'circle', d: 10 }, { kind: 'circle', d: 16 }), pocketFor('tool', { gap: 0.3 })];
  const { problems } = kernel.build(part([...steps, { id: 'peg', type: 'cylinder', at: [0, 6, 5], d: 6, h: 14 }]));
  assert.ok(problems.some(({ text }) => /"tool" and the fixed body run through each other/.test(text)), JSON.stringify(problems));
});

test('a pocket that is turned or repeated away from its piece does not hide that the two run through each other', () => {
  for (const more of [
    { rot: { axis: '+Z', deg: 10, about: [0, 0, 18] } },
    { rot: { axis: '+Z', deg: 3, about: [0, 0, 18] } },
    { repeat: { linear: { count: 2, step: [0, 16, 0], centered: true } } },
  ]) {
    const { problems } = kernel.build(part([
      block(120, 50, 20, { shape: { kind: 'rect', w: 120, h: 50, r: 5 } }), taperedTool({ kind: 'circle', d: 10 }, { kind: 'circle', d: 16 }), pocketFor('tool', { gap: 0.3, ...more }),
    ]));
    assert.ok(problems.some(({ text }) => /"tool" and the fixed body run through each other/.test(text)), JSON.stringify([more, problems]));
  }
});

const softStem = (more = {}) => ({ id: 'stem', type: 'cylinder', group: 'egg', axis: '-Z', at: [4, 0, 18], d: 6, h: 12, blend: 1.5, ...more });

test.slow('a pocket for an egg joined softly to a stem leaves the gap all round it', () => {
  gapAllRound([eggStep({ at: [0, 0, 20], size: [18, 16, 14] }), softStem()], 0.3);
  gapAllRound([eggStep({ at: [0, 0, 16], size: [30, 24, 10] }), softStem({ at: [-6, 3, 16], d: 5, h: 10, blend: 2 })], 0.5);
});

test.slow('a pocket for a piece that cannot be made larger in one go is made from its steps', () => {
  gapAllRound([eggStep({ at: [0, 0, 20], size: [18, 16, 14] }), softStem({ d2: 4 })], 0.3);
});

test.slow('a pocket with a gap wider than the soft joint is not too tight there', () => {
  gapAllRound([eggStep({ at: [0, 0, 20], size: undefined, d: 16 }), softStem({ at: [2, 0, 18], h: 14, blend: 2 })], 3);
});

const domedPiece = (sections, more) => ({ id: 'egg', type: 'loft', group: 'egg', at: [0, 0, 6], sections: sections.map(([h, shape]) => ({ h, shape })), ...more });
const discs = [[0, { kind: 'circle', d: 15 }], [14, { kind: 'circle', d: 12 }]];
const softBlocks = [[0, soft(20, 15, 4)], [15, soft(17, 13, 4)]];
const softBelly = [[0, soft(20, 15, 4)], [7.5, soft(22, 17, 4.5)], [15, soft(19, 14, 4)]];

test('a pocket for a straight or smooth piece with a soft domed end leaves the gap all round it', () => {
  gapAllRound([domedPiece(softBlocks, { dome: { end: 3 } })], 0.4);
  gapAllRound([domedPiece(discs, { ruled: false, dome: { end: 4 } })], 0.4);
});

test.slow('a pocket for a domed piece fits with other sections, domes, directions and a stem', () => {
  // Sides that slant towards a dome move further, which leaves a little more elsewhere.
  gapAllRound([domedPiece(softBelly, { ruled: false, dome: { end: 3 } })], 0.4, 0.25);
  gapAllRound([domedPiece(softBlocks, { dome: { start: 2, end: 3 } })], 0.4, 0.25);
  gapAllRound([domedPiece(discs, { dome: { start: 3 } })], 0.4, 0.25);
  gapAllRound([domedPiece(softBlocks, { axis: '-Y', at: [3, 8, 14], rot: { axis: 'Z', deg: 20 }, dome: { end: 3 } })], 0.4, 0.25);
  gapAllRound([domedPiece(softBlocks, { dome: { end: 3 } }), { id: 'stem', type: 'cylinder', group: 'egg', axis: '+X', at: [0, 0, 12], d: 5, h: 20 }], 0.4, 0.25);
});

test.slow('a pocket for an oval piece with domes leaves the gap all round it', () => {
  gapAllRound([domedPiece([[0, { kind: 'ellipse', w: 20, h: 14 }], [12, { kind: 'ellipse', w: 16, h: 11 }]], { ruled: false, dome: { start: 2, end: 4 } })], 0.4);
});

// A block with a pocket for a piece with two outlines, such as a computer mouse or a tool handle.
const mouseStep = (more = {}) => ({
  id: 't', group: 'tool', type: 'extrude', axis: '+Y', both: true, depth: 60, at: [0, 0, 10],
  shape: { kind: 'path', start: [-60, 0], to: [[60, 0], [60, 14], { curve: [[30, 34], [-20, 38], [-60, 18]] }] },
  within: { axis: '+Z', shape: { kind: 'path', start: [-60, -24], to: [{ curve: [[0, -30], [60, -18]] }, [60, 18], { curve: [[0, 30], [-60, 24]] }, [-60, -24]] } },
  ...more,
});
const twoOutlines = (steps, gap = 0.4) => {
  const out = kernel.build(part([block(150, 70, 20, { shape: { kind: 'rect', w: 150, h: 70, r: 8 } }), ...steps, pocketFor('tool', { gap })]));
  clean(out);
  const [base, piece, ...more] = kernel.body().solids.sort((a, b) => b.boundingBox.width - a.boundingBox.width);
  assert.equal(more.length, 0);
  near(leastGap(base, piece), gap, 0.1);
  // Only at a corner is the wall further off, and never by more than the corner of a square.
  const walls = base.faces.filter((face) => {
    const [x, y, z] = face.center.toTuple();
    return Math.abs(x) < 70 && Math.abs(y) < 34 && z > 0.01 && z < 19.99;
  });
  assert.ok(walls.length > 3);
  for (const wall of walls) {
    const { vertices } = wall.mesh({ tolerance: 0.2, angularTolerance: 0.5 });
    const every = 3 * Math.ceil(vertices.length / 3 / 8);
    for (let i = 0; i < vertices.length; i += every) {
      const found = measureDistanceBetween(makeVertex(vertices.slice(i, i + 3)), piece);
      assert.ok(found > gap * 0.95 && found < gap * 1.5, `the gap is ${found}`);
    }
  }
};

test('a pocket for a piece with two outlines leaves the gap all round it', () => {
  twoOutlines([mouseStep()]);
  const side = { kind: 'path', start: [-40, -15], to: [{ curve: [[0, -22], [40, -10]] }, [40, 12], [-40, 18]] };
  twoOutlines([mouseStep({ axis: '-Y', at: [5, 3, 14], shape: { kind: 'rect', w: 90, h: 12, r: 3 }, within: { axis: '-Z', at: [8, 2, 0], shape: side } })]);
});

test.slow('a pocket for a piece with two outlines fits when it is turned, shifted, or has more on it or cut out of it', () => {
  twoOutlines([mouseStep({ rot: { axis: 'Z', deg: 5 } })], 1);
  twoOutlines([mouseStep({ within: { axis: '+X', at: [0, 0, 20], shape: { kind: 'circle', d: 40 } } })]);
  twoOutlines([mouseStep(), { id: 'stem', group: 'tool', type: 'cylinder', axis: '-Z', at: [0, 0, 12], d: 10, h: 8 }]);
  twoOutlines([mouseStep(), { id: 'slot', group: 'tool', type: 'extrude', op: 'cut', axis: '+Z', at: [30, 0, 5], depth: 40, shape: { kind: 'rect', w: 14, h: 6 } }]);
});

test('a pocket for a piece with a closed space inside leaves nothing standing in it', () => {
  const cube = (id, w, more) => ({ id, type: 'extrude', axis: '+Z', both: true, group: 'bud', at: [0, 0, 15], depth: w, shape: { kind: 'rect', w, h: w }, ...more });
  const out = kernel.build(caseWithBud(12, cube('box', 10), cube('space', 6, { op: 'cut' }), pocketFor('bud')));
  clean(out);
  assert.equal(out.pieces, 2);
});

// A block with a pocket for the group "tray". Where the pocket runs is measured from the tray's own surface: the places
// `away` lie more than the gap from it and must be in the block, and the places `close` lie closer and must not.
const pocketRound = (steps, { away, close }, off = 0.01) => {
  const gap = 0.4;
  clean(kernel.build(part([block(100, 80, 60), ...steps, pocketFor('tray', { gap })])));
  const [base, tray] = kernel.body().solids.sort((a, b) => b.boundingBox.width - a.boundingBox.width);
  near(measureVolume(base.intersect(tray)), 0);
  // Two arcs around the same middle cannot be measured, so the tray is moved a hair.
  near(measureDistanceBetween(base, tray.clone().translate([4e-4, 3e-4, 2e-4])), gap, off);
  const inBase = (p) => measureDistanceBetween(makeVertex(p), base) < 1e-6;
  for (const p of away) assert.ok(inBase(p), `the pocket takes away ${p}`);
  for (const p of close) assert.ok(!inBase(p), `the pocket leaves ${p} standing`);
};
const roundedTray = (open, more = {}) => ({ id: 'tray', type: 'extrude', group: 'tray', at: [0, 0, 10], depth: 40, shape: { kind: 'rect', w: 50, h: 40, r: 8 }, hollow: { t: 2, open }, ...more });
// Just outside the gap beside its walls, and just within it.
const besideTray = [[25.45, 0, 30], [0, 20.45, 30]];
const inTrayGap = [[25.35, 0, 30], [0, 20.35, 30]];

test('a pocket for a hollow box with rounded corners leaves the gap all round it, and what stands inside when it is open', () => {
  const inside = [[22.55, 0, 30], [0, 0, 30]];
  const insideGap = [[22.65, 0, 30]];
  pocketRound([roundedTray(['+Z'])], { away: [...besideTray, ...inside, [0, 0, 50], [0, 0, 12.45]], close: [...inTrayGap, ...insideGap, [0, 0, 12.35], [0, 0, 9.65]] });
  pocketRound([roundedTray(['-Z'])], { away: [...besideTray, ...inside, [0, 0, 10], [0, 0, 47.55]], close: [...inTrayGap, ...insideGap, [0, 0, 47.65], [0, 0, 50.35]] });
  pocketRound([roundedTray([])], { away: besideTray, close: [...inTrayGap, ...inside] });
});

test('a pocket for a hollow box with a hole in its floor has room for the rib that stands in it', () => {
  const drain = { id: 'drain', type: 'hole', group: 'tray', axis: '-Z', at: [12, 0, 12], d: 20, depth: 'through' };
  const rib = { id: 'rib', type: 'extrude', group: 'tray', axis: '+Z', at: [0, 0, 11], depth: 10, shape: { kind: 'rect', w: 2, h: 30 } };
  pocketRound([roundedTray(['+Z']), drain, rib], { away: [...besideTray, [1.45, 0, 18], [0, 0, 21.45]], close: [...inTrayGap, [1.35, 0, 18], [0, 0, 21.35], [12, 0, 11]] });
});

test('a pocket for a rounded box counts its later steps, and a shell as well as a hollow', () => {
  const knob = { id: 'knob', type: 'cylinder', group: 'tray', axis: '+X', at: [24, 0, 30], d: 8, h: 8 };
  pocketRound([roundedTray(['+Z']), knob], { away: [[32.45, 0, 30], [30, 4.45, 30], [0, 0, 30]], close: [[32.35, 0, 30], [30, 4.35, 30]] });
  const shell = { id: 'shell', type: 'shell', group: 'tray', t: 2, open: ['+Z'] };
  pocketRound([roundedTray([], { hollow: undefined }), shell], { away: [...besideTray, [0, 0, 30]], close: inTrayGap });
});

const domedTray = (open) => {
  const sections = [[0, 50, 40, 15], [10, 60, 48, 20], [24, 52, 42, 18]].map(([h, w, d, r]) => ({ h, shape: { kind: 'rect', w, h: d, r } }));
  return { id: 'tray', type: 'loft', ruled: false, group: 'tray', at: [0, 0, 10], sections, dome: { end: 6 }, hollow: { t: 2, open } };
};

test.slow('a pocket for a hollow smooth loft with a dome leaves the gap all round it, and what stands inside when it is open', () => {
  pocketRound([domedTray(['-Z'])], { away: [[0, 0, 40.5], [0, 0, 30], [0, 0, 10]], close: [[0, 0, 40.3], [0, 0, 39]] }, 0.05);
  pocketRound([domedTray([])], { away: [[0, 0, 40.5]], close: [[0, 0, 40.3], [0, 0, 30]] }, 0.05);
});

// Two sections whose sides slant: the space inside is wider or narrower at its mouth than further in.
const slantedCap = ([w, d, q], [w2, d2, q2], end) => ({ ...domedTray(['-Z']), dome: { end }, sections: [
  { h: 0, shape: { kind: 'rect', w, h: d, r: q } }, { h: 24, shape: { kind: 'rect', w: w2, h: d2, r: q2 } },
] });

test.slow('a pocket for a domed cap with slanted sides keeps what stands inside', () => {
  const places = { away: [[0, 0, 10], [0, 0, 15], [0, 0, 25]], close: [[0, 0, 39]] };
  pocketRound([slantedCap([50, 40, 10], [46, 36, 8], 6)], places, 0.05);
  pocketRound([slantedCap([46, 36, 8], [50, 40, 10], 6)], places, 0.05);
});

test.slow('a pocket for a domed cap keeps what stands inside, but not in a hole through its wall', () => {
  const vent = { id: 'vent', type: 'hole', group: 'tray', axis: '-Z', at: [0, 0, 42], d: 8, depth: 10 };
  pocketRound([domedTray(['-Z']), vent], { away: [[0, 0, 30], [0, 0, 10]], close: [[0, 0, 39], [10, 0, 39]] }, 0.05);
});

// A block with a pocket for a round piece with teeth, and what is sunk into it.
const gear = (d, count = 20, more = {}) => [
  { id: 'disc', type: 'cylinder', group: 'g', at: [0, 0, 12], d, h: 8 },
  { id: 'teeth', type: 'extrude', group: 'g', at: [d / 2 + 1, 0, 12], depth: 8, shape: { kind: 'path', start: [-3, -2.5], to: [[2.5, -1], [2.5, 1], [-3, 2.5]] }, repeat: { circle: { count } }, ...more },
];
const gearCase = (...steps) => part([block(80, 80, 20, { shape: { kind: 'rect', w: 80, h: 80, r: 8 } }), ...steps, pocketFor('g', { gap: 0.3 })]);

test('a pocket for a gear takes less than two seconds of processor time', async (t) => {
  const own = await loadKernel();
  const took = [40, 40.2, 39.8].map((d) => {
    const p = gearCase(...gear(d));
    const from = process.cpuUsage();
    const out = own.build(p);
    const { user, system } = process.cpuUsage(from);
    clean(out);
    return (user + system) / 1e6;
  });
  // Between so many faces this takes seconds, so only for the last one.
  const least = leastGap(...own.body().solids);
  assert.ok(least >= 0.95 * 0.3 && least < 0.301, `the gap is ${least}`);
  t.diagnostic(`${took.map((s) => s.toFixed(2)).join(', ')} s`);
  assert.ok(Math.min(...took) < 2, `${took} s`);
});

test('a pocket for a straight piece is made from its outline, with holes, curves and turned too', async () => {
  let offsets = 0;
  const own = await loadKernel((lib) => ({ makeOffset: (...args) => (offsets++, lib.makeOffset(...args)) }));
  const wave = { kind: 'path', start: [-12, 0], to: [{ curve: [[-10, 9], [10, 14], [12, 0]] }, { curve: [[10, -14], [-6, -8], [-12, 0]], smooth: true }] };
  const bore = { id: 'bore', type: 'hole', group: 'g', axis: '-Z', at: [0, 0, 20], d: 8, depth: 'through' };
  // How much of the block goes: the outline moved out by the gap, and as deep as the piece and the gap below it.
  for (const [name, steps, removed] of [
    ['a bore', [gear(40)[0], bore], PI * (20.3 ** 2 - 3.7 ** 2) * 8.3],
    ['a gear with a bore', [...gear(30, 6), bore]],
    ['a curved knob', [{ id: 'knob', type: 'extrude', group: 'g', at: [0, 0, 12], depth: 8, shape: wave }]],
    ['a bar that lies turned', [{ id: 'bar', type: 'extrude', group: 'g', axis: '+X', at: [-15, 0, 14], depth: 30, shape: { kind: 'rect', w: 6, h: 5 }, rot: { axis: 'Z', deg: 20 } }]],
  ]) {
    const out = own.build(gearCase(...steps));
    clean(out);
    const all = own.body().solids.sort((a, b) => b.boundingBox.width - a.boundingBox.width);
    const least = leastGap(all[0], all[1]);
    assert.ok(least >= 0.95 * 0.3 && least < 0.301, `${name}: the gap is ${least}`);
    if (removed) near((6400 - (4 - PI) * 64) * 20 - measureVolume(all[0]), removed, 1e-4);
  }
  assert.equal(offsets, 0);
});

test('a pocket for a piece whose sides slant, or that has a step, keeps the gap', () => {
  for (const steps of [
    [{ id: 'cone', type: 'cylinder', group: 'g', at: [0, 0, 12], d: 20, d2: 16, h: 8 }],
    [gear(20)[0], { id: 'hub', type: 'cylinder', group: 'g', axis: '-Z', at: [0, 0, 12], d: 8, h: 5 }],
  ]) {
    clean(kernel.build(gearCase(...steps)));
    const [base, piece] = kernel.body().solids.sort((a, b) => b.boundingBox.width - a.boundingBox.width);
    near(leastGap(base, piece), 0.3, 1e-2);
  }
});

// A block with a pocket for the group "g", which is shaped like a tray, cup or cap.
const caseFor = (g, ...more) => part([block(100, 80, 40), { id: 'g', group: 'g', ...g }, pocketFor('g', { gap: 0.4 }), ...more]);
const trayStep = { type: 'extrude', at: [0, 0, 10], depth: 40, shape: { kind: 'rect', w: 50, h: 40 }, hollow: { t: 2, open: ['+Z'] } };
const cupStep = { type: 'cylinder', at: [0, 0, 10], d: 40, h: 40, hollow: { t: 2, open: ['+Z'] } };
// The solids of the case, without the piece in it, which is the only one that reaches above `top`.
const caseSolids = (top = 40) => kernel.body().solids.filter((s) => s.boundingBox.bounds[1][2] < top + 0.01);

test('a pocket for a tray or cup that is open on top leaves no block standing in it', () => {
  for (const step of [trayStep, cupStep, { ...trayStep, rot: { axis: 'Z', deg: 30 } }]) {
    clean(kernel.build(caseFor({ ...step, hollow: undefined })));
    const [full, ...none] = caseSolids();
    assert.equal(none.length, 0);
    const want = measureVolume(full);
    clean(kernel.build(caseFor(step)));
    const left = caseSolids();
    assert.equal(left.length, 1);
    near(measureVolume(left[0]), want);
  }
});

test('a pocket for a tray leaves no block when more is cut after it', () => {
  const hole = { id: 'h', type: 'hole', axis: '-Z', at: [40, 30, 40], d: 6, depth: 'through' };
  clean(kernel.build(caseFor(trayStep)));
  const want = measureVolume(caseSolids()[0]) - PI * 9 * 40;
  clean(kernel.build(caseFor(trayStep, hole)));
  assert.equal(caseSolids().length, 1);
  near(measureVolume(caseSolids()[0]), want);
});

// A thin tray that slants, with small openings, something across it and a roller that stands out, so that it cannot be
// made larger in one go. The block has a wall that reaches down into it from above.
const slantedTray = (w) => {
  const own = (id, more) => ({ id, group: 'g', axis: '+Y', both: true, ...more });
  return part([
    block(150, 40, 30),
    own('g', { type: 'extrude', at: [0, 0, 0], depth: w, shape: { kind: 'path', start: [-60, 8], to: [[60, 8], [60, 12], [10, 12], [-40, 26], [-60, 26]] }, hollow: { t: 0.8, open: ['+Z'] } }),
    own('slot', { type: 'extrude', op: 'cut', at: [-52, 0, 15], depth: w + 2, shape: { kind: 'slot', len: 7, w: 2.8 } }),
    { id: 'pusher', type: 'extrude', group: 'g', at: [-44, 0, 8.3], depth: 8, shape: { kind: 'rect', w: 8, h: w - 1 } },
    { id: 'holes', type: 'cylinder', op: 'cut', group: 'g', at: [[-30, 0, 7], [30, 0, 7]], d: 6, h: 2.8 },
    { id: 'roller', type: 'cylinder', group: 'g', axis: '+Y', at: [54, -w / 2, 14], d: 7.5, h: w },
    pocketFor('g', { gap: 0.3 }),
    { id: 'foot', type: 'cylinder', axis: '-Z', d: 10, h: w / 10 },
  ]);
};
const drawerWithGrip = (w) => part([
  block(90, 120, 40),
  { id: 'g', type: 'extrude', group: 'g', at: [0, -8, 8], depth: 24, shape: { kind: 'rect', w: w + 50, h: 110 }, hollow: { t: 2, open: ['+Z'] } },
  { id: 'grip', type: 'extrude', op: 'cut', group: 'g', axis: '+Y', at: [0, -64, 20], depth: 4, shape: { kind: 'slot', len: 30, w: 10 } },
  pocketFor('g', { gap: 0.3 }),
  { id: 'foot', type: 'cylinder', axis: '-Z', d: 10, h: w / 10 },
]);

for (const [name, made, inside] of [['slanted tray with a roller', slantedTray, [-55, 0, 20]], ['drawer with a hole for the hand', drawerWithGrip, [0, 0, 30]]]) {
  test(`a pocket for a ${name} keeps the gap and what reaches into it, in under a second when the piece changes`, async (t) => {
    let slow = 0;
    let making = false; // the pocket, as hollowing the piece itself may measure its wall
    const own = await loadKernel((lib) => ({ measureDistanceBetween: (a, b) => {
      if (making && [a, b].every((s) => s.faces.length > 1)) slow++;
      return lib.measureDistanceBetween(a, b);
    } }));
    const took = [17, 17.1, 17.2, 17.3].map((w) => {
      let from;
      let ms;
      clean(own.build(made(w), { later: true, onStep: (id) => {
        making = id === 'g_pocket';
        if (making) from = now();
        if (id === 'foot') ms = minus(now(), from).processor;
      } }));
      return ms;
    }).slice(1);
    assert.equal(slow, 0, 'the gap was measured between all faces');
    const [base, piece] = ['', 'g'].map((group) => own.bodies().find((b) => b.group === group).body.solids[0]);
    near(measureDistanceBetween(base, piece), 0.3, 1e-3);
    near(measureVolume(base.intersect(piece)), 0);
    assert.ok(measureDistanceBetween(makeVertex(inside), base) < 1e-6, 'what reaches into it is gone');
    t.diagnostic(`${took.map((ms) => ms.toFixed(0)).join(', ')} ms`);
    assert.ok(Math.min(...took) < 1000, `${took} ms`);
  });
}

test('a pocket for a cap leaves the neck that reaches up into it', () => {
  const cap = { type: 'cylinder', at: [0, 0, 20], d: 40, h: 25, hollow: { t: 2, open: ['-Z'] } };
  clean(kernel.build(caseFor(cap)));
  const left = caseSolids();
  assert.equal(left.length, 1);
  assert.ok(measureDistanceBetween(makeVertex([0, 0, 35]), left[0]) < 1e-6, 'the neck is gone');
});

test('a pocket keeps pieces that were loose before it, and those it cuts apart outside the piece', () => {
  const ball = { id: 'ball', type: 'sphere', at: [0, 0, 25], d: 10 };
  const low = block(100, 80, 11);
  kernel.build(part([low, ball, { id: 'g', group: 'g', ...trayStep }, pocketFor('g', { gap: 0.4 })]));
  assert.equal(caseSolids().length, 2);
  const wall = { type: 'extrude', at: [0, 0, -5], depth: 50, shape: { kind: 'rect', w: 4, h: 100 } };
  kernel.build(caseFor(wall));
  assert.equal(caseSolids().length, 2);
  // An insert that sits wholly in the cup, and is cut in two by the wall across it.
  const split = { id: 'split', type: 'extrude', group: 'g', at: [0, 0, 10], depth: 38, shape: { kind: 'rect', w: 2, h: 39 } };
  kernel.build(part([block(20, 20, 20, { at: [0, 0, 15] }), { id: 'g', group: 'g', ...cupStep }, split, pocketFor('g', { gap: 0.4 })]));
  assert.equal(caseSolids().length, 2);
});

// A case with room for a second piece that stands 20 mm deep in it, and the volume of that piece grown by the gap up to the top of the case.
const HOST = { id: 'base', type: 'extrude', axis: '+Z', depth: 40, shape: { kind: 'rect', w: 100, h: 80, r: 12 } };
const HOLLOW = { t: 2, open: '+Z' };
const inTray = (step, ...more) => {
  const out = kernel.build(part([HOST, { id: 'tray', group: 'tray', at: [0, 0, 20], ...step }, pocketFor('tray'), ...more], budSizes()));
  const solids = kernel.body().solids.sort((a, b) => b.boundingBox.width - a.boundingBox.width);
  return { out, solids, taken: (100 * 80 - (4 - PI) * 144) * 40 - measureVolume(solids[0]) };
};
const boxTray = (r, more = {}) => ({ type: 'extrude', axis: '+Z', depth: 40, shape: { kind: 'rect', w: 50, h: 30, ...(r && { r }) }, hollow: HOLLOW, ...more });
const loftTray = { type: 'loft', axis: '+Z', sections: [{ h: 0, shape: { kind: 'rect', w: 40, h: 30, r: 5 } }, { h: 40, shape: { kind: 'rect', w: 50, h: 36, r: 5 } }], hollow: HOLLOW };

// The room each needs where that is easy to tell, without the little that the edge round the bottom is rounded by the gap.
const TRAYS = {
  'box with sharp corners': [boxTray(0), 50.6 * 30.6 * 20.3],
  'box with rounded corners': [boxTray(8), (50.6 * 30.6 - (4 - PI) * 8.3 ** 2) * 20.3],
  'rounded cup': [{ type: 'cylinder', d: 40, h: 40, round: 3, hollow: HOLLOW }],
  'turned cup': [{ type: 'revolve', axis: '+Z', profile: [[0, 0], [20, 0], [20, 40], [0, 40]], hollow: HOLLOW }, PI * 20.3 ** 2 * 20.3],
  'loft with rounded corners': [loftTray],
};
for (const [name, [tray, want]] of Object.entries(TRAYS)) {
  test(`a pocket for a hollow ${name} is that of the filled piece`, () => {
    const { out, solids, taken } = inTray(tray);
    clean(out);
    assert.equal(solids.length, 2);
    // From its corners, as OpenCascade cannot measure between some of the round faces.
    const corners = solids[1].edges.map((e) => makeVertex(e.startPoint.toTuple()));
    near(Math.min(...corners.map((v) => measureDistanceBetween(v, solids[0]))), 0.3, 0.05);
    near(taken, want ?? inTray({ ...tray, hollow: undefined }).taken, 1e-3);
  });
}

test('later steps of a hollow piece do not leave anything standing in its pocket', () => {
  const own = (id, more) => ({ id, group: 'tray', ...more });
  const plain = inTray(boxTray(0)).taken;
  const hole = own('hole', { type: 'hole', axis: '+X', at: [-30, 0, 30], d: 6, depth: 10 });
  const drain = own('drain', { type: 'hole', axis: '-Z', at: [0, 0, 22], d: 8, depth: 'through' });
  const rib = own('rib', { type: 'extrude', axis: '+Z', at: [0, 0, 21], depth: 10, shape: { kind: 'rect', w: 2, h: 28 } });
  for (const step of [hole, drain, rib]) {
    const { out, solids, taken } = inTray(boxTray(0), step);
    assert.deepEqual(out.problems, [], step.id);
    assert.equal(solids.length, 2, step.id);
    near(taken, plain, 1e-3);
  }
  const { out, taken } = inTray(boxTray(0), own('foot', { type: 'cylinder', axis: '-Z', at: [0, 0, 21], d: 10, h: 11 }));
  clean(out);
  near(taken, plain + PI * 5.3 ** 2 * 10, 1e-3);
});

test('a pocket for a piece made hollow with a shell is that of the filled piece', () => {
  const shell = { id: 'thin', group: 'tray', type: 'shell', ...HOLLOW };
  const { out, solids, taken } = inTray(boxTray(0, { hollow: undefined }), shell);
  clean(out);
  assert.equal(solids.length, 2);
  near(taken, inTray(boxTray(0)).taken, 1e-3);
});

// The part with a piece in it that the pocket is for: what is left of the block, how many solids there are and how long it took.
const inCase = (own, piece, ...later) => {
  const from = now();
  const out = own.build(part([block(80, 50, 40, { shape: { kind: 'rect', w: 80, h: 50, r: 8 } }), { id: 'egg', type: 'sphere', group: 'egg', at: [0, 0, 34], ...piece }, ...later, pocketFor('egg', { gap: 0.3 })]), { later: true });
  const seconds = minus(now(), from).processor / 1000;
  clean(out);
  assert.deepEqual(look(own), []);
  const solids = own.body().solids.toSorted((x, y) => y.boundingBox.width - x.boundingBox.width);
  assert.equal(solids.length, 2);
  return { left: measureVolume(solids[0]), seconds };
};
const CLOSED = { hollow: { t: 2, open: [] } };

test('a pocket for an egg that is hollow and closed is that of the solid egg, in less than four seconds', async (t) => {
  const own = await loadKernel();
  for (const size of [[50, 30, 24], [30, 30, 60]]) {
    const { left, seconds } = inCase(own, { size, ...CLOSED });
    t.diagnostic(`${size}: ${seconds.toFixed(2)} s of processor time`);
    assert.ok(seconds < 4, `${size}: ${seconds} s`);
    near(left, inCase(own, { size }).left, 1e-3);
  }
});

test('a pocket for a closed egg that a later cut opens is that of the whole egg, as for a ball', () => {
  const cut = (more) => ({ id: 'cut', type: 'extrude', group: 'egg', op: 'cut', axis: '+Z', depth: 40, ...more });
  const slit = cut({ at: [0, 0, 38], shape: { kind: 'circle', d: 6 } });
  const half = cut({ at: [0, 0, 34], shape: { kind: 'rect', w: 90, h: 90 } });
  for (const size of [[50, 30, 24], [30, 30, 30]]) {
    const { left } = inCase(kernel, { size });
    for (const step of [slit, half]) near(inCase(kernel, { size, ...CLOSED }, step).left, left, 1e-3);
  }
});

test('a peg that comes after the pocket stands up into the tray', () => {
  const peg = { id: 'peg', type: 'cylinder', at: [0, 0, 10], d: 5, h: 25 };
  const drain = { id: 'drain', group: 'tray', type: 'hole', axis: '-Z', at: [0, 0, 22], d: 8, depth: 'through' };
  const { out, solids, taken } = inTray(boxTray(0), drain, peg);
  clean(out);
  assert.equal(solids.length, 2);
  near(taken, inTray(boxTray(0)).taken - PI * 2.5 ** 2 * (35 - 19.7), 1e-3);
});

// Pieces with raised text on them, for a pocket, none of which runs straight from end to end, as those need no offset: the body with a size of it that can change, and where a cylinder goes that
// ends just above a face of it.
const label = (more) => ({ id: 'label', type: 'extrude', group: 'g', depth: 0.6, shape: { kind: 'text', text: 'L', h: 5 }, ...more });
const movingPieces = {
  lid: { body: (w) => [{ id: 'g', type: 'cylinder', group: 'g', at: [0, 0, 14], d: w, d2: w - 2, h: 6 }, label({ at: [0, 0, 20] })], w: 30, pin: { at: [10, 0, 16], h: 4.2 } },
  drawer: {
    body: (w) => [
      { id: 'g', group: 'g', at: [0, 0, 6], ...block(w, 24, 14, { id: 'g' }), hollow: { t: 3, open: ['+Z'] } },
      label({ axis: '-Y', at: [0, -12, 11] }),
    ],
    w: 40, pin: { axis: '-Y', at: [10, -10, 13], h: 2.2 },
  },
  lever: {
    body: (w) => [
      { id: 'g', group: 'g', at: [0, 0, 14], ...block(w, 10, 6, { id: 'g' }), rot: { axis: 'Z', deg: 20 } },
      { id: 'hub', type: 'cylinder', group: 'g', at: [0, 0, 10], d: 8, h: 6 },
      label({ at: [0, 0, 20] }),
    ],
    w: 44, pin: { at: [12, 4.4, 16], h: 4.2 },
  },
};
const seconds = (run) => {
  const from = process.cpuUsage();
  const out = run();
  const { user, system } = process.cpuUsage(from);
  return [out, (user + system) / 1e6];
};

for (const [name, { body, w, pin }] of Object.entries(movingPieces)) {
  test(`the pocket for a ${name} with text stays when what is added lies in the room it has`, async (t) => {
    let offsets = 0;
    const wrap = (lib) => ({ makeOffset: (...args) => (offsets++, lib.makeOffset(...args)) });
    const own = await loadKernel(wrap);
    const pinOf = (more) => ({ id: 'pin', type: 'cylinder', group: 'g', d: 3, ...pin, ...more });
    const build = (k, wide, ...more) => {
      const ids = [];
      offsets = 0;
      const [out, took] = seconds(() => k.build(part([block(80, 60, 30), ...body(wide), ...more, pocketFor('g', { gap: 0.4 })]), { later: true, onStep: (id) => ids.push(id) }));
      clean(out);
      const host = k.body().solids.toSorted((a, b) => b.boundingBox.width - a.boundingBox.width)[0];
      return { ids, offsets, took, host: measureVolume(host) };
    };
    const first = build(own, w);
    assert.ok(first.offsets > 0);
    const inside = build(own, w, pinOf());
    t.diagnostic(`${first.took.toFixed(2)} s, with the cylinder ${inside.took.toFixed(2)} s`);
    assert.deepEqual([inside.ids, inside.offsets, inside.host], [['pin'], 0, first.host]);
    assert.ok(inside.took < 1, `${inside.took} s`);
    const hole = build(own, w, pinOf({ op: 'cut', d: 2 }));
    assert.deepEqual([hole.ids, hole.offsets, hole.host], [['pin'], 0, first.host]);
    const out = build(own, w, pinOf({ h: pin.h + 2 }));
    assert.ok(out.offsets > 0 && out.host < first.host - 5, `${out.host} is not less than ${first.host}`);
    const longer = build(own, w + 4, pinOf());
    assert.ok(longer.offsets > 0 && longer.host < first.host - 50, `${longer.host} is not less than ${first.host}`);
    assert.deepEqual(build(own, w).ids, []); // undone
    near(build(await loadKernel(wrap), w, pinOf()).host, inside.host, 1e-9);
  });
}

test('a pocket is made again when a cut takes an end or a large share of the piece, and not for the small holes before it', async () => {
  const own = await loadKernel();
  const bar = { ...block(40, 10, 6), id: 'g', group: 'g', at: [0, 0, 14] };
  const hole = (id, x, d = 2) => ({ id, type: 'hole', group: 'g', axis: '-Z', at: [x, 0, 20], d, depth: 'through' });
  const cut = (id, x, w) => ({ ...block(w, 12, 8), id, op: 'cut', group: 'g', at: [x, 0, 13] });
  const host = (...steps) => {
    clean(own.build(part([block(80, 60, 30), bar, ...steps, pocketFor('g', { gap: 0.4 })]), { later: true }));
    return measureVolume(own.body().solids.toSorted((a, b) => b.boundingBox.width - a.boundingBox.width)[0]);
  };
  const whole = host();
  const holes = [hole('a', -10), hole('b', 0), hole('c', 10)];
  assert.equal(host(...holes), whole);
  assert.ok(host(cut('end', 20, 2)) > whole + 50); // a fortieth of it, but its whole end
  assert.ok(host(hole('wide', 0, 8)) > whole + 50);
  // The small holes fall into what the pocket was made for last.
  assert.equal(host(...holes, cut('end', 20, 8), hole('d', 5)), host(...holes, cut('end', 20, 8)));
});

test('a piece set aside shapes its pocket and is not in the file', () => {
  const p = caseWithBud(12, ...stemmedBud(), pocketFor('bud'));
  const wanted = kernel.build(p);
  const alone = kernel.build({ ...p, aside: ['bud'] });
  assert.deepEqual(alone.problems, []);
  assert.equal(alone.bodies, 1);
  assert.ok(alone.volume < 27000 - 900 && alone.volume < wanted.volume, `${alone.volume}`);
  kernel.build({ ...p, aside: ['bud'] }, { forFile: true });
  assert.deepEqual(kernel.bodies().map(({ group }) => group), ['']);
});

// Pieces with a name on them, which `name` puts on the side that faces -Y: it gets where that side is, and more of the step.
const NAMED = {
  lid: (name) => [
    { id: 'box', type: 'extrude', group: 'g', at: [0, 0, 20], depth: 12, shape: { kind: 'rect', w: 80, h: 30, r: 6 } },
    { id: 'soft', type: 'fillet', group: 'g', r: 2, edges: { at: 'top' } },
    ...name([0, -15, 26]),
  ],
  // The name stands between the other steps here.
  drawer: (name) => [
    { id: 'tray', type: 'extrude', group: 'g', at: [0, 0, 12], depth: 24, shape: { kind: 'rect', w: 80, h: 40, r: 3 }, hollow: { t: 2, open: '+Z' } },
    ...name([0, -20, 18]),
    { id: 'pull', type: 'extrude', group: 'g', axis: '+Y', at: [0, 19, 28], depth: 5, shape: { kind: 'rect', w: 20, h: 4 } },
  ],
  lever: (name) => [
    { id: 'hub', type: 'cylinder', group: 'g', at: [-30, 0, 14], d: 24, h: 14 },
    { id: 'arm', type: 'extrude', group: 'g', at: [10, 0, 14], depth: 9, shape: { kind: 'rect', w: 70, h: 12 } },
    ...name([14, -6, 18.5], { shape: { kind: 'text', text: 'SWINGLINE', h: 5 } }),
  ],
};
const writing = {
  none: () => [],
  raised: (at, more) => [{ id: 'name', type: 'extrude', group: 'g', axis: '-Y', at, depth: 0.6, shape: { kind: 'text', text: 'SWINGLINE', h: 6 }, ...more }],
  low: (at, more) => writing.raised(at, { ...more, depth: 0.3 }), // within the gap
  'cut in': (at, more) => [{ id: 'name', type: 'extrude', op: 'cut', group: 'g', axis: '+Y', at, depth: 0.6, shape: { kind: 'text', text: 'SWINGLINE', h: 6 }, ...more }],
};
const namedCase = (steps, gap = 0.4, ...more) => part([block(120, 70, 25), ...steps, pocketFor('g', { gap }), { id: 'foot', type: 'cylinder', axis: '-Z', d: 10, h: 3 }, ...more]);
const blockVolume = () => measureVolume(kernel.body().solids.toSorted((a, b) => b.boundingBox.width - a.boundingBox.width)[0]);

// What the block for a raised name takes from the case, which ends at a height of 25: as deep as the name, and larger by the gap all round.
const blockFor = ({ at, depth, shape }, gap = 0.4) => {
  const xs = layOut(shape.text, shape.h).letters.flatMap(({ outer }) => outer.flat().map(([x]) => x));
  const wide = 2 * Math.max(...xs.map(Math.abs)) + 2 * gap;
  return depth * wide * (Math.min(25, at[2] + shape.h / 2 + gap) - (at[2] - shape.h / 2 - gap));
};

// The pocket is the same each of these ways, { name: steps }, and takes no more than 1.5 times as long as the first.
// `blocks` tells how much more it takes away for those with a high name, and no way may run into the pocket.
function samePocket(t, cases, blocks = {}) {
  const ways = Object.keys(cases);
  const lifted = (how, by) => cases[how].map((f) => (f.at ? { ...f, at: [f.at[0], f.at[1], f.at[2] + by] } : f));
  const volumes = ways.map((how) => {
    clean(kernel.build(namedCase(lifted(how, 0))));
    near(measureVolume(kernel.bodies()[0].body.intersect(kernel.bodies()[1].body)), 0);
    return blockVolume();
  });
  volumes.forEach((volume, i) => (blocks[ways[i]] ? near(volumes[0] - volume, blocks[ways[i]], 0.01) : near(volume, volumes[0], 1e-6)));
  // Each time at another height, so that nothing is known from the time before.
  const took = ways.map((how, i) => Math.min(...[1, 2, 3].map((k) => {
    let from;
    let ms;
    clean(kernel.build(namedCase(lifted(how, (i * 3 + k) / 100)), { onStep: (id) => {
      if (id === 'g_pocket') from = now();
      if (id === 'foot') ms = minus(now(), from).processor;
    } }));
    return ms;
  })));
  t.diagnostic(ways.map((how, i) => `${how}: ${took[i].toFixed(0)} ms`).join(', '));
  took.forEach((ms, i) => assert.ok(ms < took[0] * 1.5, `${ways[i]}: ${ms} ms, and ${took[0]} without it`));
}

for (const [piece, steps] of Object.entries(NAMED)) {
  test(`a pocket for a ${piece} with a name on it is that of the ${piece} without it, with a block for a high one, and as quick`, (t) => {
    const raised = blockFor(steps(writing.raised).find(({ id }) => id === 'name'));
    samePocket(t, Object.fromEntries(Object.entries(writing).map(([how, name]) => [how, steps(name)])), { raised });
  });
}

const grooves = (depth = 0.5) => ({ id: 'grip', type: 'extrude', op: 'cut', group: 'g', axis: '+Y', at: [-33, -15, 24], depth, shape: { kind: 'rect', w: 2, h: 6 }, repeat: { linear: { count: 12, step: [6, 0, 0] } } });
const ribs = (depth = 0.3) => ({ id: 'ribs', type: 'extrude', group: 'g', axis: '-Y', at: [-31.5, -20, 24], depth, shape: { kind: 'rect', w: 2, h: 12 }, repeat: { linear: { count: 10, step: [7, 0, 0] } } });

test('a pocket for a lid with grip grooves is that of the lid without them, and as quick', (t) => {
  const lid = NAMED.lid(writing.none);
  samePocket(t, { plain: lid, grooves: [...lid, grooves()] });
});

test('a pocket for a drawer with small ribs is that of the drawer without them, and as quick', (t) => {
  samePocket(t, { plain: NAMED.drawer(writing.none), ribs: NAMED.drawer(() => [ribs()]) });
});

// How much more the pocket takes away for these steps on the piece.
const pocketGains = (steps, ...more) => {
  const [plain, marked] = [steps, [...steps, ...more]].map((all) => {
    clean(kernel.build(namedCase(all)));
    return blockVolume();
  });
  return plain - marked;
};

test('a high rib and a slot through the wall still shape the pocket', () => {
  // They stand low in the block, which ends at 25.
  const drawer = NAMED.drawer(writing.none);
  const rib = { ...ribs(3), at: [0, -20, 18], repeat: undefined };
  near(pocketGains(drawer, rib), (2 + 0.8) * (12 + 0.8) * 3, 0.02);
  const lid = NAMED.lid(writing.none);
  const through = { id: 'slot', type: 'extrude', op: 'cut', group: 'g', axis: '+Y', at: [0, -16, 20], depth: 32, shape: { kind: 'rect', w: 10, h: 6 } };
  assert.ok(pocketGains(lid, through) < -200);
});

test.slow('a pocket leaves out shallow marks of any shape, and keeps what is deeper, higher or goes on', () => {
  const lid = NAMED.lid(writing.none);
  const cup = [{ id: 'cup', type: 'cylinder', group: 'g', at: [0, 0, 12], d: 40, h: 30 }];
  const onSide = (more) => ({ id: 'mark', type: 'extrude', group: 'g', axis: '-Y', at: [0, -15, 23], depth: 0.3, shape: { kind: 'circle', d: 3 }, ...more });
  const cutIn = (more) => onSide({ op: 'cut', axis: '+Y', depth: 0.8, ...more });
  const four = { linear: { count: 4, step: [8, 0, 0] } };
  const marks = {
    'round dots': [lid, onSide({ repeat: four })],
    'round holes with one near the corner': [lid, cutIn({ at: [9, -15, 23], repeat: four })],
    'an engraved triangle': [lid, cutIn({ shape: { kind: 'path', points: [[-3, -2], [3, -2], [0, 2]] } })],
    'a groove from end to end': [[{ ...lid[0], shape: { kind: 'rect', w: 80, h: 30 } }], cutIn({ shape: { kind: 'rect', w: 100, h: 1 } })],
    'a groove around a cup': [cup, cutIn({ axis: '+Z', at: [0, 0, 18], shape: { kind: 'circle', d: 42, holes: [{ kind: 'circle', d: 38.8 }] } })],
  };
  for (const [what, [piece, mark]] of Object.entries(marks)) assert.ok(Math.abs(pocketGains(piece, mark)) < 1e-3, what);

  // These cuts are large, as small ones do not change the pocket however deep they are.
  const wide = (w, h) => ({ shape: { kind: 'rect', w, h } });
  const groove = cutIn({ id: 'groove', depth: 0.5, ...wide(40, 5.4) });
  const thin = [{ ...lid[0], shape: { kind: 'rect', w: 80, h: 0.9 } }];
  const plain = [lid[0]];
  const kept = {
    'a rib higher than the gap': [plain, onSide({ depth: 0.5 })],
    'a layer over a whole side': [cup, { id: 'coat', type: 'extrude', group: 'g', at: [0, 0, 12], depth: 30, shape: { kind: 'circle', d: 40.6 } }],
    'a deep cut': [plain, cutIn({ depth: 3, ...wide(60, 5) })],
    'a hole through a thin wall': [thin, cutIn({ at: [0, -1, 23], depth: 2, ...wide(20, 5) })],
    'a hole on from the floor of a groove': [plain, groove, cutIn({ at: [0, -14.5, 23], depth: 12, ...wide(36, 5) })],
  };
  for (const [what, [piece, ...more]] of Object.entries(kept)) assert.ok(Math.abs(pocketGains(piece, ...more)) > 1, what);
});

test.slow('a pocket leaves out shallow marks that come before a rounding, or are on a piece that is copied', () => {
  const [box] = NAMED.lid(writing.none);
  const soft = { id: 'soft', type: 'fillet', group: 'g', r: 2, edges: { face: '+Z' } };
  const under = (more) => more.map((f) => ({ ...f, group: 'src', at: [f.at[0], f.at[1], f.at[2] - 60] }));
  const twin = { id: 'twin', type: 'copy', of: 'src', group: 'g', move: [0, 0, 60] };
  const pull = { id: 'pull', type: 'cylinder', group: 'g', at: [0, 0, 31], d: 8, h: 6 };
  for (const wrap of [(more) => [box, ...more, soft], (more) => [...under([box, ...more]), twin], (more) => [...under([box, ...more]), twin, pull]]) {
    const [plain, marked] = [[], [grooves()]].map((more) => {
      clean(kernel.build(namedCase(wrap(more))));
      return blockVolume();
    });
    near(marked, plain, 1e-6);
  }
});

test.slow('a pocket leaves out a name around a round wall, on a copy, before a rounding or a shell, and next to other shapes', () => {
  const cup = { id: 'cup', type: 'cylinder', group: 'g', at: [0, 0, 12], d: 40, h: 30 };
  const around = { id: 'name', type: 'extrude', group: 'g', axis: '-Y', at: [0, -20, 18], depth: 0.3, wrap: 40, shape: { kind: 'text', text: 'CUP', h: 6 } };
  const bar = { kind: 'rect', w: 30, h: 2, c: [0, -5] };
  const [box] = NAMED.lid(writing.none);
  const soft = { id: 'soft', type: 'fillet', group: 'g', r: 0.2, edges: { at: 'bottom' } };
  const [name] = writing.low([0, -15, 26]);
  const [high] = writing.raised([0, -15, 26]);
  const tall = { ...name, axis: '+Z', at: [0, 0, 32], depth: 4, shape: { kind: 'text', text: 'I', h: 14 } };
  const thin = { id: 'thin', type: 'shell', group: 'g', t: 1, open: '-Z' };
  const mixed = (shape) => [box, { ...name, shape }];
  const cases = {
    wrapped: [[cup, around], [cup]],
    'before a rounding': [[box, high, soft], [box, soft], blockFor(high)],
    'before a shell': [[box, tall, thin], [box, thin]],
    'with a bar in "also"': [mixed({ ...name.shape, also: [bar] }), mixed(bar)],
    'in the "also" of a bar': [mixed({ ...bar, also: [name.shape] }), mixed(bar)],
  };
  for (const [what, [named, plain, block = 0]] of Object.entries(cases)) {
    const [got, want] = [named, plain].map((steps) => {
      const { problems } = kernel.build(namedCase(steps));
      assert.deepEqual(problems, [], what);
      return blockVolume();
    });
    if (block) near(want - got, block, 0.01);
    else near(got, want, 1e-6);
  }
  const copied = [[name], []].map((more) => {
    const twin = { id: 'twin', type: 'copy', of: 'src', group: 'g', move: [0, 0, 60] };
    clean(kernel.build(namedCase([...[box, ...more].map((f) => ({ ...f, group: 'src', at: [f.at[0], f.at[1], f.at[2] - 60] })), twin])));
    return blockVolume();
  });
  near(copied[0], copied[1], 1e-6);
});

test.slow('a pocket keeps room for what a name kept from being rounded or hollowed in full', () => {
  const [box] = NAMED.lid(writing.none);
  const low = { ...box, at: [0, 0, 14] };
  const [name] = writing.raised([0, -15, 20]);
  clean(kernel.build(namedCase([low])));
  const want = blockVolume();
  for (const step of [{ id: 'soft', type: 'fillet', group: 'g', r: 2, edges: { at: 'top' } }, { id: 'thin', type: 'shell', group: 'g', t: 2, open: '+Z' }]) {
    const { problems } = kernel.build(namedCase([low, name, step]));
    assert.deepEqual(problems.map(({ id }) => id), [step.id]);
    near(want - blockVolume(), blockFor(name), 0.01);
  }
});

test('pieces with a name on them that run through each other are still reported', () => {
  const lid = NAMED.lid(writing.raised);
  const runs = (p) => kernel.build(p).problems.map(({ text }) => text).join();
  // A post that comes after the pocket stands in the lid.
  const post = { id: 'post', type: 'cylinder', at: [20, 0, 15], d: 8, h: 12 };
  assert.match(runs(namedCase(lid, 0.4, post)), /^"g" and the fixed body run through each other by about \S+ mm along Z/);
  // Without a pocket the letters count too.
  const wall = { id: 'wall', type: 'extrude', group: 'wall', at: [0, -20.2, 20], depth: 12, shape: { kind: 'rect', w: 80, h: 10 } };
  assert.match(runs(part([...lid, wall])), /^"g" and "wall" run through each other by about 0.4 mm along Y/);
});

test('a pocket for a piece that is only letters is made for those', () => {
  const letters = { id: 'name', type: 'extrude', group: 'g', at: [0, 0, 20], depth: 10, shape: { kind: 'text', text: 'I', h: 20 } };
  clean(kernel.build(namedCase([letters])));
  const left = 120 * 70 * 25 + PI * 25 * 3 - blockVolume();
  assert.ok(left > 100, `only ${left} mm3 was cut out`);
});

test('a pocket that cannot be made says why', () => {
  const problem = (...steps) => {
    const { problems } = kernel.build(caseWithBud(12, ...steps));
    const errors = problems.filter((p) => p.level === 'error');
    assert.equal(errors.length, 1, JSON.stringify(problems));
    return `${errors[0].id}: ${errors[0].text}`;
  };
  assert.equal(problem(pocketFor('bud')), 'bud_pocket: there is no group "bud" to make a pocket for');
  assert.match(problem(...stemmedBud(), pocketFor('bud', { group: 'bud' })), /^bud_pocket: "bud" is its own group/);
  assert.match(problem(...stemmedBud(), pocketFor('bud', { for: undefined })), /^bud_pocket: it needs "for"/);
  assert.match(problem(...stemmedBud().map((f) => ({ ...f, off: true })), pocketFor('bud')), /^bud_pocket: all steps of "bud" are hidden/);
  assert.equal(problem(...stemmedBud(), pocketFor('bud', { gap: 0 })), 'bud_pocket: gap must be more than 0');
  const lid = { ...block(20, 20, 20), id: 'lid', group: 'lid' };
  const circle = problem(...stemmedBud(), lid, pocketFor('bud', { group: 'lid' }), pocketFor('lid', { group: 'bud' }));
  assert.match(circle, /^bud_pocket|^lid_pocket/);
  assert.match(circle, /the pockets go round in a circle/);
});

test('a piece that cannot be grown is reported on the pocket', async () => {
  const no = () => { throw new Error('no'); };
  const k = await loadKernel(({ getOC }) => ({ makeOffset: no, getOC: () => new Proxy(getOC(), { get: (oc, name) => (name === 'BRepOffsetAPI_MakeOffsetShape' ? no : oc[name]) }) }));
  const { problems } = k.build(caseWithBud(12, ...stemmedBud(), pocketFor('bud')));
  assert.deepEqual(problems.map((p) => [p.id, p.level]), [['bud_pocket', 'error'], [null, 'warning']]); // without the pocket the two run through each other
  assert.match(problems[0].text, /^"bud" could not be made 0.3 mm larger all round/);
});

test('groups are built after the pieces they have a pocket for', () => {
  const step = (group, inner) => ({ group, type: inner ? 'pocket' : 'sphere', for: inner });
  assert.deepEqual(groupOrder([step('b'), step(), step('a')]), ['b', '', 'a']);
  assert.deepEqual(groupOrder([step(undefined, 'a'), step('a', 'b'), step('c'), step('b')]), ['b', 'a', '', 'c']);
  assert.deepEqual(groupOrder([step('a', 'b'), step('b', 'a')]), ['b', 'a']);
  assert.deepEqual(groupOrder([step('a', 'a'), step('b', 'gone')]), ['a', 'b']);
});

// A bud of 10 x 8 x 6 on the left, and the right one made from it. The copy comes first in the list.
const buds = (copy = {}, more = []) => part([
  { id: 'right_bud', type: 'copy', group: 'right', of: 'left', mirror: 'X', ...copy },
  block('w', 8, 6, { id: 'left_bud', group: 'left', at: [-20, 0, 0] }),
  ...more,
], { w: { value: 10, unit: 'mm' } });

test('a mirrored copy of a group is the same body in its mirrored place', () => {
  const stem = block(2, 2, 6, { id: 'stem', group: 'left', at: [-26, 0, 0] });
  const out = kernel.build(buds({}, [stem]), { ghosts: ['right_bud'] });
  clean(out);
  near(out.volume, 2 * (480 + 24));
  boxIs(out, [[-27, -4, 0], [27, 4, 6]]);
  assert.equal(out.pieces, 2);
  assert.equal(out.ghosts.right_bud.length, 1);
});

test('a changed size, a new hole and a removed step in the source show in the copy too', () => {
  const p = buds();
  near(kernel.build(p).volume, 960);
  p.params.w.value = 12;
  let out = kernel.build(p);
  clean(out);
  near(out.volume, 2 * 576);
  boxIs(out, [[-26, -4, 0], [26, 4, 6]]);
  p.features.push({ id: 'h', type: 'hole', group: 'left', at: [-20, 0, 6], d: 4 });
  out = kernel.build(p);
  clean(out);
  near(out.volume, 2 * (576 - PI * 4 * 6));
  p.features.pop();
  near(kernel.build(p).volume, 2 * 576);
});

test('later steps of its group change only the copy', () => {
  const out = kernel.build(buds({}, [{ id: 'h', type: 'hole', group: 'right', at: [20, 0, 6], d: 4 }]));
  clean(out);
  near(out.volume, 960 - PI * 4 * 6);
});

test('a copy is turned about the origin and then moved, also without a mirror', () => {
  let out = kernel.build(buds({ mirror: undefined, move: ['w', 30, 0] }));
  clean(out);
  boxIs(out, [[-25, -4, 0], [-5, 34, 6]]);
  out = kernel.build(buds({ rot: { axis: 'Z', deg: 90 }, move: [0, 0, 10] }));
  clean(out);
  boxIs(out, [[-25, -4, 0], [4, 25, 16]]);
});

test('a source and its copy each move on their own joint', () => {
  const p = buds();
  const slide = (group, now) => ({ id: `${group}_slide`, type: 'slide', group, axis: '+Z', min: 0, max: 50, now });
  p.joints = [slide('left', 0), slide('right', 30)];
  const boxes = () => {
    const { vertices } = kernel.build(p);
    const heights = (side) => Array.from(vertices).filter((_, i) => i % 3 === 2 && vertices[i - 2] * side > 0);
    return [-1, 1].map((side) => [Math.min(...heights(side)), Math.max(...heights(side))]);
  };
  assert.deepEqual(boxes(), [[0, 6], [30, 36]]);
  p.joints = [slide('left', 20), slide('right', 0)];
  assert.deepEqual(boxes(), [[20, 26], [0, 6]]);
});

test.slow('a copy takes the springs along, and a hollow source raises no false warnings', () => {
  const left = { group: 'left' };
  const p = part([
    block(20, 20, 20, { ...left, id: 'cup', at: [-30, 0, 0], hollow: { t: 2, open: ['+Z'] } }),
    { ...left, id: 'coil', type: 'spring', at: [-30, 0, 1.5], d: 8, wire: 1, h: 12, turns: 5 },
  ]);
  const alone = kernel.build(p);
  clean(alone);
  p.features.push({ id: 'twin', type: 'copy', group: 'right', of: 'left', mirror: 'X' });
  const both = kernel.build(p);
  clean(both);
  near(both.volume, 2 * alone.volume);
  assert.equal(both.pieces, 2);
  boxIs(both, [[-40, -10, 0], [40, 10, 20]]);
});

test('a copy of a copy follows the first one', () => {
  const p = buds({}, [{ id: 'third', type: 'copy', group: 'far', of: 'right', move: [40, 0, 0] }]);
  clean(kernel.build(p));
  p.params.w.value = 12;
  const out = kernel.build(p);
  clean(out);
  near(out.volume, 3 * 576);
  boxIs(out, [[-26, -4, 0], [66, 4, 6]]);
});

test('a copy that has nothing to copy, copies itself or goes in a circle is reported', () => {
  const problems = (p) => kernel.build(p).problems.map(({ id, level, text }) => `${id} ${level}: ${text}`);
  assert.deepEqual(problems(buds({ of: 'middle' })), ['right_bud error: there is no group "middle" to copy']);
  assert.deepEqual(problems(buds({ of: 'right' })), ['right_bud error: group "right" cannot copy itself: "of" names another group']);
  const hidden = buds();
  hidden.features[1].off = true;
  assert.deepEqual(problems(hidden), ['right_bud error: group "left" is empty, so there is nothing to copy']);
  delete hidden.features[1].off;
  clean(kernel.build(hidden));
  const circle = kernel.build(buds({}, [{ id: 'back', type: 'copy', group: 'left', of: 'right', mirror: 'X' }]));
  assert.deepEqual(circle.problems.map((p) => p.id), ['right_bud', 'back']);
  for (const { text } of circle.problems) assert.match(text, /would copy each other in a circle/);
  near(circle.volume, 480);
});

// A tray with six adds in a row, some of which overlap, and then six cuts in a row.
const tray = () => [
  block('w', 50, 20, { hollow: { t: 2, open: '+Z' } }),
  ...[-40, -20, 0, 20].map((x, i) => ({ id: `rib${i}`, type: 'extrude', at: [x, 0, 1], depth: 12, shape: { kind: 'rect', w: 2, h: 47 } })),
  { id: 'bar', type: 'extrude', at: [0, 0, 1], depth: 6, shape: { kind: 'rect', w: 90, h: 3 } },
  { id: 'post', type: 'cylinder', at: [20, 0, 1], d: 8, h: 16 },
  { id: 'bore', type: 'hole', axis: '-Z', at: [20, 0, 17], d: 3, depth: 10 },
  { id: 'drains', type: 'hole', axis: '-Z', at: [[-30, 12, 2], [30, 12, 2]], d: 4 },
  { id: 'notch', type: 'extrude', op: 'cut', at: [0, 25, 12], depth: 10, shape: { kind: 'rect', w: 16, h: 8 } },
  { id: 'wider', type: 'extrude', op: 'cut', at: [6, 25, 14], depth: 10, shape: { kind: 'rect', w: 16, h: 8 } },
  { id: 'slot', type: 'extrude', op: 'cut', at: [-10, -12, -1], depth: 5, shape: { kind: 'slot', len: 12, w: 4 } },
  { id: 'side', type: 'hole', axis: '+Y', at: [-30, -25, 14], d: 5, depth: 4 },
];

const wide = (value) => ({ w: { value, unit: 'mm' } });

// Lets the part grow, so that every step goes in alone.
const oneByOne = async (p) => {
  const slow = await loadKernel();
  p.features.forEach((_, i) => slow.build({ ...p, features: p.features.slice(0, i + 1) }, { forFile: true, later: true }));
  return slow.build(p, { ghosts: p.features.map((f) => f.id) });
};
const ghostsOf = (out) => Object.entries(out.ghosts).map(([id, list]) => [id, list.length]);
const sameAs = (out, want) => {
  near(out.volume, want.volume);
  boxIs(out, want.box);
  if ('pieces' in out) assert.equal(out.pieces, want.pieces); // left out of a build with `later`
  assert.deepEqual(out.problems, want.problems);
  assert.deepEqual(ghostsOf(out), ghostsOf(want));
};

test('steps in a row go in at once after a change before them, with the same result as one by one', async (t) => {
  const own = await loadKernel();
  const calls = ['fuse', 'cut'].map((how) => t.mock.method(_3DShape.prototype, how));
  const build = (features, w) => {
    const p = part(features, wide(w));
    calls.forEach((c) => c.mock.resetCalls());
    return [own.build(p, { ghosts: features.map((f) => f.id), later: true }), calls.map((c) => c.mock.callCount()), p];
  };
  build(tray(), 100);
  const [larger, count, p] = build(tray(), 110);
  calls.forEach((c) => c.mock.resetCalls());
  const alone = (await loadKernel()).build(part(tray().slice(0, 1), wide(110)), { later: true });
  assert.ok(alone.volume < 110 * 50 * 20 / 2, 'the tray is hollow');
  assert.deepEqual(count, calls.map((c) => c.mock.callCount())); // no more than the tray itself takes
  larger.problems.push(...look(own));
  clean(larger);
  sameAs(larger, await oneByOne(p));

  // A change in the middle of each row, one taken out, and one taken from the end.
  const edits = [
    (f) => { f[3].depth = 15; },
    (f) => { f[9].depth = 5; },
    (f) => { f.splice(4, 1); },
    (f) => { f.pop(); },
  ];
  for (const edit of edits) {
    const changed = tray();
    edit(changed);
    const [out, , now] = build(changed, 110);
    out.problems.push(...look(own));
    sameAs(out, await oneByOne(now));
  }
  sameAs(build(tray(), 110)[0], larger);
});

test('a step in a row that goes wrong is still the one that is named', async () => {
  const cases = {
    'a cut beside the part': (f) => { f[9].at = [0, 90, 12]; },
    'a cut that lies against the part': (f) => { f[9].at = [0, 29, 12]; },
    'a cut where an earlier one took everything': (f) => { f[10] = { ...f[9], id: 'wider', depth: 9 }; },
    'a cut with a copy that misses': (f) => { f[8].at = [[-30, 12, 2], [300, 12, 2]]; },
    'a hole that points away': (f) => { Object.assign(f[7], { axis: '+Z', at: [20, 0, 20] }); },
    'a hole that starts off the part': (f) => { f[12].at = [-30, -60, 14]; },
    'an add that cannot be made': (f) => { f[3].depth = 0; },
    'a cut of everything': (f) => { f[10] = block(300, 300, 90, { id: 'wider', op: 'cut', at: [0, 0, -9] }); },
  };
  // Solid, as looking over a hollow one takes most of the time.
  const solidTray = () => tray().map(({ hollow, ...f }) => f);
  const right = part(solidTray(), wide(110));
  const good = await oneByOne(right);
  for (const [name, edit] of Object.entries(cases)) {
    const own = await loadKernel();
    const features = solidTray();
    edit(features);
    own.build(part(features, wide(100)));
    const p = part(features, wide(110));
    const ghosts = features.map((f) => f.id);
    const want = await oneByOne(p);
    assert.ok(want.problems.length, name);
    sameAs(own.build(p, { ghosts }), want);
    sameAs(own.build(right, { ghosts }), good);
    sameAs(own.build(p, { ghosts }), want);
  }
});

test('a build tells when steps go in together, and with `singly` none do, with the same result', async () => {
  const p = part(tray().map(({ hollow, ...f }) => f), wide(100));
  const build = async (how) => {
    const told = [];
    const out = (await loadKernel()).build(p, { ...how, later: true, onStep: (id) => told.push(id), onRow: () => told.push(null) });
    return { out, told };
  };
  const [usual, alone] = [await build(), await build({ singly: true })];
  assert.ok(usual.told.includes(null));
  assert.deepEqual(alone.told, p.features.map((f) => f.id));
  sameAs(alone.out, usual.out);
});

// The upper half of a hollow rounded body, and then one more cut.
const lidWith = (last) => [
  { id: 'cover', type: 'sphere', at: [0, 0, 14.5], size: [72, 54, 32] },
  { id: 'space', type: 'sphere', op: 'cut', at: [0, 0, 14.5], size: [67, 49, 27] },
  { id: 'below', type: 'extrude', op: 'cut', axis: '-Z', at: [0, 0, 16.5], depth: 20, shape: { kind: 'rect', w: 80, h: 60 } },
  { id: 'last', op: 'cut', ...last },
];

test('a cut in a row on a rounded body that overlaps the one before goes in with it, and one inside that is named', async (t) => {
  let times = 0; // operations that cut the body itself
  const { BRepAlgoAPI_Cut } = r.getOC();
  const { SetArguments } = BRepAlgoAPI_Cut.prototype;
  t.mock.method(BRepAlgoAPI_Cut.prototype, 'SetArguments', function (list) {
    if (r.cast(list.First()).boundingBox.width > 70) times++;
    return SetArguments.call(this, list);
  });
  const compare = async (last) => {
    times = 0;
    const out = (await loadKernel()).build(part(lidWith(last)));
    const made = times;
    const want = await oneByOne(part(lidWith(last)));
    near(out.volume, want.volume);
    assert.equal(out.pieces, want.pieces);
    assert.deepEqual(out.problems, want.problems);
    return { out, made };
  };
  // Its half below is gone already, and on the rest it leaves a narrow bent face.
  const over = await compare({ type: 'cylinder', axis: '+X', at: [-10.5, 27, 16.5], d: 5, h: 21 });
  clean(over.out);
  assert.equal(over.made, 1);

  const inside = await compare({ type: 'sphere', at: [0, 25, 11], d: 6 });
  assert.deepEqual(inside.out.problems.map((p) => p.id), ['last']);
  assert.match(inside.out.problems[0].text, /removes nothing/);
  assert.ok(inside.made > 1);
});

test('an egg shape of any proportions is true to its size, smooth all over and like a real one', () => {
  for (const size of [[90, 90, 60], [30, 200, 8], [5, 7, 40]]) {
    const out = kernel.build(part([{ id: 'body', type: 'sphere', size }]));
    clean(out);
    boxIs(out, [size.map((v) => -v / 2), size.map((v) => v / 2)]);
    const egg = kernel.body();
    near(measureVolume(egg), (PI / 6) * size[0] * size[1] * size[2], 1e-6);
    for (const face of egg.faces) {
      for (const [u, v] of [[0.03, 0.03], [0.3, 0.8], [0.5, 0.5], [1, 0.4]]) {
        const p = face.pointOnSurface(u, v);
        const [x, y, z] = p.toTuple().map((w, k) => w / (size[k] / 2));
        near(Math.hypot(x, y, z), 1, 2e-6);
        const way = [x, y, z].map((w, k) => w / size[k]); // straight out of a true one
        const out = face.normalAt(p).toTuple();
        near(out.reduce((sum, w, k) => sum + w * way[k], 0) / Math.hypot(...out) / Math.hypot(...way), 1, 1e-6);
      }
    }
  }
});

test.slow('many holes in an egg shape take far less time than in the one replicad makes', () => {
  const time = (make) => {
    const start = process.cpuUsage();
    const made = make();
    const { user, system } = process.cpuUsage(start);
    return { made, took: user + system };
  };
  const row = (step) => ({ linear: { count: 7, step, centered: true } });
  const p = part([
    { id: 'body', type: 'sphere', size: [90, 90, 60] },
    { id: 'holes', type: 'hole', axis: '-Z', at: [0, 0, 50], d: 3, repeat: [row([7, 0, 0]), row([0, 7, 0])] },
  ]);
  const drills = Array.from({ length: 49 }, (_, i) => r.makeCylinder(1.5, 100, [((i % 7) - 3) * 7, (Math.floor(i / 7) - 3) * 7, -50]));
  const other = time(() => r.makeEllipsoid(45, 45, 30).cut(makeCompound(drills)));
  const own = time(() => kernel.build(p));
  clean(own.made);
  near(own.made.volume, measureVolume(other.made), 1e-5);
  assert.equal(kernel.body().faces.length, other.made.faces.length);
  assert.ok(own.took < other.took * 0.6, `${(own.took / other.took).toFixed(2)} of the time`);
});

test('a freely curved body is cut in a single operation, with the same result as with replicad', (t) => {
  const cut = t.mock.method(_3DShape.prototype, 'cut');
  const row = { linear: { count: 3, step: [9, 0, 0], centered: true } };
  const hole = { id: 'cut', type: 'hole', axis: '-Z', at: [2, 5, 40], d: 3 };
  const slot = { id: 'cut', type: 'extrude', op: 'cut', axis: '+Z', at: [2, 5, 5], depth: 40, shape: { kind: 'rect', w: 4, h: 2 } };
  const egg = { id: 'body', type: 'sphere', size: [90, 90, 60] };
  const square = (w) => ({ kind: 'rect', w, h: w });
  const loft = { id: 'body', type: 'loft', axis: '+Z', sections: [{ h: 0, shape: square(70) }, { h: 25, shape: square(66) }], dome: { end: 10 } };
  for (const body of [egg, loft]) {
    for (const [f, count] of [[{ ...hole, repeat: row }, 3], [hole, 1], [{ ...slot, repeat: row }, 3]]) {
      cut.mock.resetCalls();
      const out = kernel.build(part([body, f]));
      clean(out);
      assert.equal(cut.mock.callCount(), 0);
      const made = kernel.body();
      kernel.build(part([body]));
      const tools = Array.from({ length: count }, (_, i) => {
        const x = 2 + (i - (count - 1) / 2) * 9;
        return f.type === 'hole' ? r.makeCylinder(1.5, 200, [x, 5, -100]) : r.makeBox([x - 2, 4, 5], [x + 2, 6, 45]);
      });
      const want = tools.reduce((rest, tool) => rest.cut(tool), kernel.body());
      near(out.volume, measureVolume(want), 1e-5);
      assert.equal(made.faces.length, want.faces.length);
    }
  }
  cut.mock.resetCalls();
  clean(kernel.build(part([block(60, 40, 5), { ...hole, repeat: row }])));
  assert.equal(cut.mock.callCount(), 1); // a flat plate is quick either way
});

test('steps go in one at a time when they cannot go in at once', async () => {
  const broken = await loadKernel((r) => ({ getOC: () => new Proxy(r.getOC(), {
    get: (oc, name) => (/^BRepAlgoAPI_(Fuse|Cut)$/.test(name) ? class { constructor() { throw new Error('no'); } } : oc[name]),
  }) }));
  const p = part(tray(), wide(110));
  sameAs(broken.build(p, { ghosts: p.features.map((f) => f.id) }), await oneByOne(p));
});

// The edge lines of a part whose ends lie at the same height, and those that go up or down.
const inked = (features) => {
  const out = kernel.build(part(features));
  clean(out);
  const all = segments(out);
  return { all, rising: all.filter(([a, b]) => Math.abs(a[2] - b[2]) > 1e-3) };
};

test('edges are drawn where a body has a crease, and not where it runs on smoothly', () => {
  assert.equal(inked([block(60, 40, 20)]).all.length, 12);
  assert.equal(inked([block(60, 40, 20, { round: 5 })]).all.length, 0);
  assert.equal(inked([{ id: 'ball', type: 'sphere', d: 30 }]).all.length, 0);

  // Two circles, without the seam between them.
  const pin = inked([{ id: 'pin', type: 'cylinder', d: 20, h: 30 }]);
  assert.equal(pin.rising.length, 0);
  for (const z of [0, 30]) {
    const circle = pin.all.filter(([a]) => Math.abs(a[2] - z) < 1e-3);
    near(circle.reduce((sum, [a, b]) => sum + Math.hypot(...a.map((v, k) => v - b[k])), 0), PI * 20, 0.01);
  }

  // A hole in the rounded block shows both of its rims and nothing else.
  const holed = inked([block(60, 40, 20, { round: 5 }), { id: 'hole', type: 'hole', axis: '-Z', at: [0, 0, 20], d: 8, depth: 'through' }]);
  assert.equal(holed.rising.length, 0);
  assert.ok(holed.all.flat().every(([x, y]) => Math.abs(Math.hypot(x, y) - 4) < 1e-3));
  assert.deepEqual([...new Set(holed.all.map(([a]) => Math.round(a[2])))].sort((a, b) => a - b), [0, 20]);
});

test('the one side of a drop shape keeps the line where it closes with a corner', () => {
  const drop = { kind: 'path', start: [0, -15], to: [{ curve: [[12, 5], [0, 14], [-12, 5], [0, -15]] }] };
  const { rising } = inked([{ id: 'drop', type: 'extrude', axis: '+Z', depth: 10, shape: drop }]);
  assert.ok(rising.length > 0 && rising.flat().every(([x, y]) => Math.hypot(x, y + 15) < 1e-3));
});

test('which edges are smooth is found once for a body, also when it is meshed anew', async () => {
  let asked = 0;
  const watched = await loadKernel(() => ({
    getOC: () => new Proxy(r.getOC(), { get: (oc, name) => (name === 'BRepAdaptor_Curve2d' && asked++, oc[name]) }),
  }));
  const features = [block(60, 40, 20, { round: 5 })];
  const first = watched.build(part(features));
  assert.ok(asked > 0);
  asked = 0;
  assert.deepEqual(watched.build(part(features)).lines, first.lines);
  watched.build(part(features), { fine: true });
  assert.equal(asked, 0);
});

test('a part with a hole, a fillet, a hinge, a slide and a repeat doubles in each direction', () => {
  const size = (value, unit = 'mm') => ({ label: 'x', value, unit, source: 'said' });
  const p = {
    ...part([
      block('w', 30, 10),
      { id: 'soft', type: 'fillet', r: 2, edges: { dir: 'Z' } },
      { id: 'hole', type: 'hole', axis: '-Z', at: ['w/2-10', 0, 10], d: 'd', depth: 'through' },
      { id: 'pegs', type: 'cylinder', axis: '+Z', at: [-20, 0, 9], d: 4, h: 6, repeat: [{ linear: { count: 'n', step: ['5*(n-1)', 0, 0] } }] },
      { id: 'lid', type: 'extrude', group: 'lid', axis: '+Z', at: [0, 40, 0], depth: 3, shape: { kind: 'rect', w: 20, h: 10 }, rot: { axis: 'Z', deg: 'tilt' } },
      { id: 'drawer', type: 'extrude', group: 'drawer', axis: '+Z', at: [0, -40, 0], depth: 5, shape: { kind: 'rect', w: 12, h: 10 } },
    ], { w: size(60), d: size(0.25, 'in'), n: size(3, ''), tilt: size(30, 'deg') }),
    joints: [
      { id: 'hinge', group: 'lid', axis: '+X', at: [0, 35, 0], min: 0, max: 90, now: 45 },
      { id: 'slide', type: 'slide', group: 'drawer', axis: '-Y', min: 0, max: 20, now: 5 },
    ],
  };
  const was = clone(p);
  const before = kernel.build(p);
  scaleWhole(p, 2);
  const after = kernel.build(p);
  clean(before);
  clean(after);
  boxIs(after, before.box.map((corner) => corner.map((v) => v * 2)));
  near(after.volume, before.volume * 8, 1e-3);
  assert.deepEqual([p.params.n, p.params.tilt], [was.params.n, was.params.tilt]);
  assert.deepEqual(p.joints, [{ ...was.joints[0], at: [0, 70, 0] }, { ...was.joints[1], max: 40, now: 10 }]);
});

// A part built as it is, and again with every sector refused, so that all copies are cut from the whole body.
async function ringBothWays(features) {
  let sectors = 0;
  const fast = (await loadKernel((r) => ({ makePolygon: (p) => (sectors++, r.makePolygon(p)) }))).build(part(features), { ghosts: ['g'] });
  const plain = (await loadKernel(() => ({ makePolygon: () => { throw new Error('no'); } }))).build(part(features), { ghosts: ['g'] });
  near(fast.volume, plain.volume, 1e-5);
  boxIs(fast, plain.box);
  assert.deepEqual([fast.problems, fast.pieces], [plain.problems, plain.pieces]);
  return { sectors, fast };
}
const knob = (more = {}) => ({ id: 'k', type: 'cylinder', d: 40, h: 15, round: 1, ...more });
const teeth = (count, more = {}) => ({ id: 'g', type: 'extrude', op: 'cut', at: [20, 0, -1], depth: 20, shape: { kind: 'polygon', sides: 3, af: 2 }, repeat: { circle: { count, axis: 'Z', center: [0, 0, 0], angle: 360 } }, ...more });

test('a ring of grooves in a rounded knob is cut in one sector, and gives the same solid', async () => {
  const { sectors, fast } = await ringBothWays([knob(), teeth(30)]);
  assert.equal(sectors, 1);
  clean(fast);
  assert.equal(fast.pieces, 1);
});

test('a ring of grips on another axis, off the middle and with a shaft hole after it, is cut in one sector too', async () => {
  const { sectors, fast } = await ringBothWays([
    knob({ axis: '+X', at: [3, 10, 5] }),
    { id: 'g', type: 'cylinder', op: 'cut', axis: '+X', at: [2, 30, 5], d: 8, h: 20, repeat: { circle: { count: 12, axis: 'X', center: [0, 10, 5] } } },
    { id: 'o', type: 'hole', axis: '-X', at: [18, 10, 5], d: 6, depth: 'through' },
  ]);
  assert.equal(sectors, 1);
  clean(fast);
});

const cone = (more = {}) => ({ id: 'k', type: 'cylinder', d: 60, d2: 80, h: 60, hollow: { t: 2, open: ['+Z'] }, ...more });
const ringed = (count) => ({ circle: { count, axis: 'Z', center: [0, 0, 0] } });
const tiers = (count, step) => ({ linear: { count, step, centered: true } });
const pierced = (repeat, more = {}) => ({ id: 'g', type: 'hole', axis: '-X', at: [37, 0, 30], d: 5, depth: 14, repeat, ...more });

test.slow('rows of holes around a hollow cone are cut in one sector, whatever their number and order', async () => {
  const narrowing = cone({ d: 90, d2: 50, h: 80 });
  for (const [body, holes] of [
    [narrowing, pierced([ringed(17), tiers(3, [0, 0, 12])], { at: [42, 0, 40], d: 4, depth: 20 })],
    [cone(), pierced([tiers(4, [0, 0, 10]), ringed(12)])],
    [cone(), pierced([ringed(5), tiers(4, [0, 0, 9])])],
  ]) {
    const { sectors, fast } = await ringBothWays([body, holes]);
    assert.equal(sectors, 1);
    clean(fast);
    assert.equal(fast.pieces, 1);
  }
});

test.slow('rows of holes around a cone that run into each other or the rim give the same solid', async () => {
  for (const row of [tiers(4, [0, 0, 4]), tiers(6, [0, 0, 10])]) {
    clean((await ringBothWays([cone(), pierced([ringed(12), row])])).fast);
  }
});

test.slow('a ring of holes repeated aside of its axis is cut from the whole cone', async () => {
  const { sectors } = await ringBothWays([cone(), pierced([ringed(8), tiers(2, [1, 0, 10])])]);
  assert.equal(sectors, 0);
});

test.slow('a cone with 96 holes takes far less time than when they are cut from the whole of it', async (t) => {
  const steps = [cone(), pierced([ringed(24), tiers(4, [0, 0, 10])])];
  const time = async (wrap) => {
    const own = await loadKernel(wrap);
    const start = process.cpuUsage();
    clean(own.build(part(steps)));
    const { user, system } = process.cpuUsage(start);
    return user + system;
  };
  await time(); // the first one also waits for the engine to warm up
  const [fast, whole] = [await time(), await time(() => ({ makePolygon: () => { throw new Error('no'); } }))];
  t.diagnostic(`${(fast / 1e6).toFixed(2)} s of processor time, and ${(whole / 1e6).toFixed(2)} s from the whole`);
  assert.ok(fast < whole * 0.6, `${(fast / whole).toFixed(2)} of the time`);
});

test('a ring of grooves in a body that is not the same all round is cut from the whole of it', async () => {
  const hole = { id: 'o', type: 'hole', axis: '-Z', at: [8, 3, 15], d: 5, depth: 'through' };
  const rib = { id: 'o', type: 'extrude', at: [5, 0, 14], depth: 4, shape: { kind: 'rect', w: 12, h: 3 } };
  const aside = { circle: { count: 8, axis: 'Z', center: [1, 0, 0] } };
  let sectors = 0;
  const watched = await loadKernel((r) => ({ makePolygon: (p) => (sectors++, r.makePolygon(p)) }));
  const [holed] = [[knob(), hole, teeth(8)], [knob(), rib, teeth(8)], [knob(), teeth(8, { repeat: aside })]].map((steps) => {
    const out = watched.build(part(steps));
    clean(out);
    return out;
  });
  assert.equal(sectors, 0);
  const whole = watched.build(part([knob(), teeth(8)]));
  assert.equal(sectors, 1);
  near(whole.volume - holed.volume, PI * 2.5 ** 2 * 15);
  boxIs(holed, whole.box);
});

test('grooves over -360 degrees, where the last one lies on the first, stay as far apart as they were', async () => {
  const over = (count, angle) => teeth(count, { repeat: { circle: { count, axis: 'Z', center: [0, 0, 0], angle } } });
  const { sectors, fast } = await ringBothWays([knob(), over(13, -360)]);
  assert.equal(sectors, 0);
  const twelve = await ringBothWays([knob(), over(12, 360)]);
  assert.equal(twelve.sectors, 1);
  near(fast.volume, twelve.fast.volume, 1e-5);
});

test('the box around a rounded body is exact where a piece of its rounding reaches furthest, and where only its edge does', () => {
  const slab = { id: 's', type: 'extrude', op: 'cut', at: [0, 0, -20], depth: 40, shape: { kind: 'rect', w: 30, h: 60, c: [27, 0] } };
  const ring = knob({ h: 6, round: 2.9 });
  for (const steps of [
    [knob(), slab],
    [knob(), teeth(9)],
    [knob({ axis: '+X', round: 3 }), slab],
    [knob({ round: 3 }), { ...slab, rot: { axis: 'Z', deg: 35 } }],
    [ring, slab],
    [ring, { ...slab, rot: { axis: 'Y', deg: 25, about: [0, 0, 0] } }],
    [{ ...ring, rot: { axis: 'X', deg: 40 } }, slab],
  ]) {
    const out = kernel.build(part(steps));
    clean(out);
    boxIs(out, kernel.body().boundingBox.bounds);
  }
});

test('a spot on the model tells which step made it', () => {
  const steps = [
    { ...block(80, 40, 10), id: 'plate' },
    { id: 'small', type: 'hole', axis: '-Z', at: [-20, 0, 10], d: 6 },
    { id: 'large', type: 'hole', axis: '-Z', at: [20, 0, 10], d: 12 },
    { id: 'rib', type: 'extrude', at: [0, 0, 10], depth: 8, shape: { kind: 'rect', w: 4, h: 20 } },
    { id: 'soft', type: 'fillet', r: 4, edges: { dir: 'Z', x: 40 } },
    { id: 'lid', type: 'extrude', group: 'lid', at: [0, 0, 30], depth: 5, shape: { kind: 'rect', w: 20, h: 20 } },
    { id: 'eye', type: 'hole', group: 'lid', axis: '-Z', at: [0, 0, 35], d: 6 },
  ];
  const p = part(steps);
  p.joints = [{ id: 'j', group: 'lid', type: 'hinge', axis: '+Y', at: [0, 0, 30], min: 0, max: 90, now: 90 }];
  clean(kernel.build(p));
  const corner = 4 * Math.SQRT1_2;
  for (const [id, group, ...spot] of [
    ['small', '', -23, 0, 5], ['small', '', -20, 2.98, 9], ['large', '', 26, 0, 5], ['large', '', 20, -5.98, 2],
    ['rib', '', 2, 3, 14], ['rib', '', 0, 0, 18], ['plate', '', 10, 15, 10], ['plate', '', -40, 0, 5],
    ['soft', '', 36 + corner, 16 + corner, 5],
    // Turned a quarter about Y, what was up is towards +X.
    ['eye', 'lid', 2, 3, 30], ['lid', 'lid', 5, 8, 30],
  ]) assert.equal(kernel.pick(group, spot), id, `at ${spot}`);
  assert.equal(kernel.pick('', [0, 0, 60]), null);
  assert.equal(kernel.pick('nowhere', [10, 15, 10]), null);
  kernel.build(part([]));
  assert.equal(kernel.pick('', [10, 15, 10]), null);
});

test('a piece that stands open is measured as it is closed', () => {
  const lid = block(160, 60, 3, { id: 'lid', group: 'lid', at: [0, 0, 40] });
  const joint = { id: 'hinge', group: 'lid', axis: '-X', at: [0, 30, 40], min: 0, max: 110, now: 45 };
  const p = { ...part([block(160, 60, 40), lid]), joints: [joint] };
  const out = kernel.build(p);
  clean(out);
  assert.ok(out.box[1][2] > 60, 'the lid stands open');
  const boxed = (group, want) => kernel.sizeOf(group).flat().forEach((v, i) => near(v, want.flat()[i]));
  boxed('lid', [[-80, -30, 40], [80, 30, 43]]);
  boxed('', [[-80, -30, 0], [80, 30, 40]]);
  assert.equal(kernel.sizeOf('nowhere'), null);
  kernel.build(part([]));
  assert.equal(kernel.sizeOf('lid'), null, 'nothing is left of it');
});

// A rod with a long ridge along `axis`, and a nut that has the groove for it.
function screwAlong(axis, more) {
  const winds = { type: 'thread', axis, d: 20, pitch: 4, h: 30, depth: 1.5, ...more };
  const nut = (id, op, d) => ({ id, group: 'nut', type: 'cylinder', op, axis, d, h: 12 });
  return {
    ridge: { id: 'ridge', ...winds },
    rod: { id: 'rod', type: 'cylinder', axis, d: 17, h: 30 },
    nut: [nut('nut', 'add', 28), nut('bore', 'cut', 17.6), { id: 'groove', group: 'nut', op: 'cut', gap: 0.3, ...winds }],
  };
}
const solidsOf = (steps) => {
  clean(kernel.build(part(steps)));
  return kernel.body().solids.map((solid) => solid.clone());
};
const LEFT_HAND = { hand: 'left' };

test('a left-handed thread is the mirror image of a right-handed one', () => {
  // Each mirror is a plane through the axis and the place where the helix starts.
  const cases = [
    ['+Z', 'XZ', ({ rod, ridge }) => [{ ...rod, h: 9 }, ridge]],
    ['-X', 'XZ', ({ nut }) => nut],
    ['+Y', 'YZ', ({ ridge }) => [ridge]],
  ];
  for (const [axis, plane, steps] of cases) {
    const [[right], [wound]] = [{}, LEFT_HAND].map((more) => solidsOf(steps(screwAlong(axis, { h: 9, ...more }))));
    const volume = measureVolume(wound);
    near(volume, measureVolume(right), 1e-4);
    const rest = measureVolume(wound.cut(right.mirror(plane)));
    assert.ok(Math.abs(rest) < volume * 1e-4, `${axis}: ${rest} of ${volume} is left`);
  }
});

// Whether the solid is there a quarter turn after the start of a ridge along +Z, for one hand: 1 for right, -1 for left.
const isAtQuarter = (solid, hand) => measureDistanceBetween(makeVertex([0, hand * 9.5, 2.5]), solid) < 1e-6;

function goesThrough(axis, ...angles) {
  const dir = ['X', 'Y', 'Z'].map((l) => (l === axis[1] ? Number(`${axis[0]}1`) : 0));
  const { rod, ridge, nut } = screwAlong(axis, { h: 14, ...LEFT_HAND });
  const [bolt, own] = solidsOf([{ ...rod, h: 14 }, ridge, ...nut]);
  for (const angle of angles) {
    const turned = own.clone().rotate(angle, [0, 0, 0], dir).translate(dir.map((x) => (x * -4 * angle) / 360));
    assert.ok(measureVolume(bolt.clone().intersect(turned)) < 1e-6, `${axis}: turned by ${angle} it moves back`);
  }
}

test('a left-handed rod does not touch its left-handed nut', () => goesThrough('+X', 0));

test.slow('a left-handed rod goes through its left-handed nut, on every axis', () => {
  for (const axis of ['+Z', '-Z', '+X', '-X', '+Y', '-Y']) goesThrough(axis, 0, 200);
});

test('a left-handed rod runs into a right-handed nut', () => {
  const [other, own] = [{}, LEFT_HAND].map((more) => screwAlong('+Z', { h: 14, ...more }));
  const [bolt] = solidsOf([own.rod, own.ridge]);
  assert.deepEqual([bolt, ...[own, other].map(({ nut }) => solidsOf(nut)[0])].map((solid) => isAtQuarter(solid, -1)), [true, false, true]);
});

test('the hand of a thread is told apart from an earlier build, and any other hand is refused', () => {
  const { rod, ridge } = screwAlong('+Z', { h: 14 });
  for (const [hand, way] of [[undefined, 1], ['left', -1], ['right', 1], ['left', -1]]) {
    const [solid] = solidsOf([rod, { ...ridge, hand }]);
    assert.deepEqual([isAtQuarter(solid, way), isAtQuarter(solid, -way)], [true, false], hand);
  }
  const { problems } = kernel.build(part([rod, { ...ridge, hand: 'both' }]));
  assert.deepEqual(problems.map(({ level, text }) => [level, text]), [['error', '"hand" must be "left" or "right", not "both"']]);
});

test('a long left-handed thread is joined with its rod as quickly as a right-handed one', () => {
  const build = (hand, h) => {
    const { rod, ridge } = screwAlong('+Z', { pitch: 2.5, h, hand });
    const start = process.cpuUsage();
    const { volume } = kernel.build(part([{ ...rod, h: 52 }, ridge]));
    const { user, system } = process.cpuUsage(start);
    return { volume, took: (user + system) / 1e6 };
  };
  const [, own, right] = [build('left', 49.8), build('left', 50), build('right', 50)];
  near(own.volume, right.volume, 1e-4);
  assert.ok(own.took < 2.5 * right.took, `took ${own.took} s, the right-handed one ${right.took} s`);
});
