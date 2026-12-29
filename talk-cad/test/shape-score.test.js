// The score of each piece and of the way it moves, on parts built here instead of by Claude.
import { test } from './part.js';
import assert from 'node:assert/strict';
import { measureVolume } from 'replicad';
import { axisText, limitsText, modelScore, pieceScore, posedScore, shapeScore } from '../scripts/shape-score.mjs';
import { CASES } from '../scripts/eval-cases.mjs';
import { applyLine, clone, emptyPart } from '../src/model.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const rect = (w, h, c = [0, 0]) => ({ kind: 'rect', w, h, c });

function partOf(features, joints = []) {
  const part = emptyPart();
  for (const feature of features) assert.equal(applyLine(part, { feature }).kind, 'feature');
  for (const joint of joints) assert.equal(applyLine(part, { joint }).kind, 'joint');
  return part;
}
function build(part) {
  const out = kernel.build(part, { fine: true });
  assert.deepEqual(out.problems, []);
  return { ...out, body: kernel.body().clone(), bodies: kernel.bodies() };
}
const built = (...lines) => build(partOf(...lines));

const box = [
  { id: 'box', type: 'extrude', depth: 20, shape: rect(60, 40) },
  { id: 'room', type: 'extrude', op: 'cut', at: [0, 0, 3], depth: 17, shape: rect(54, 34) },
];
const lid = { id: 'lid', type: 'extrude', group: 'lid', at: [0, 0, 20], depth: 4, shape: rect(60, 40) };
const lip = { id: 'lip', type: 'extrude', group: 'lid', at: [0, -23, 20], depth: 4, shape: rect(16, 6) }; // tells the front from the back
const hinge = { id: 'pin', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110 };
const boxWithLid = (joint = {}) => built([...box, lid, lip], [{ ...hinge, ...joint }]);
// The same thing, turned a quarter about Z and half as large again.
const turnedAndScaled = (more) => built([
  { id: 'box', type: 'extrude', depth: 30, shape: rect(60, 90) },
  { id: 'room', type: 'extrude', op: 'cut', at: [0, 0, 4.5], depth: 25.5, shape: rect(51, 81) },
  { id: 'lid', type: 'extrude', group: 'top', at: [0, 0, 30], depth: 6, shape: rect(60, 90) },
  ...more,
], [{ id: 'pin', group: 'top', axis: '-Y', at: [-30, 0, 30], min: 0, max: 110 }]);

const truth = boxWithLid();
const scores = (t, m, poses) => {
  const { pieces, moves } = pieceScore(t, m, poses);
  const list = (all) => Object.fromEntries(all.map((s) => [s.group || 'fixed', +(s.score * 100).toFixed(1)]));
  return { pieces: list(pieces), moves: list(moves) };
};
const NO_MESH = { size: [], shape: [] };
const ALL = { pieces: { fixed: 100, lid: 100 }, moves: { lid: 100 } };

test('a box with a lid is the same as itself, also turned, scaled and with other names', () => {
  assert.deepEqual(scores(truth, truth), ALL);
  assert.deepEqual(scores(truth, turnedAndScaled([{ id: 'lip', type: 'extrude', group: 'top', at: [34.5, 0, 30], depth: 6, shape: rect(9, 24) }])), ALL);
});

test('the limits of a joint stand beside those of the piece that was taken for it', () => {
  const model = turnedAndScaled([{ id: 'lip', type: 'extrude', group: 'top', at: [34.5, 0, 30], depth: 6, shape: rect(9, 24) }]);
  const { moves } = pieceScore(truth, model);
  const joints = [{ group: 'top', type: 'slide', min: 0, max: 30 }];
  assert.equal(limitsText({ joints: [hinge] }, { joints }, moves), 'lid: hinge 0 to 110, Claude slide 0 to 30');
  assert.equal(limitsText({ joints: [hinge] }, { joints: [] }, pieceScore(truth, { bodies: [] }).moves), 'lid: hinge 0 to 110, Claude none');
});

test('a lid that is not there gets nothing, and neither does an empty model', () => {
  const { pieces, moves } = scores(truth, built(box));
  assert.equal(pieces.lid, 0);
  assert.equal(moves.lid, 0);
  assert.ok(pieces.fixed > 90, `the box is still in its place: ${pieces.fixed}`);
  const none = pieceScore(truth, { bodies: [] });
  assert.deepEqual({ pieces: none.pieces, moves: none.moves }, { pieces: [{ group: '', score: 0, fromMesh: [] }, { group: 'lid', score: 0, fromMesh: [] }], moves: [{ group: 'lid', score: 0 }] });
});

test('a joint loses a share for each thing that is wrong, and the shapes keep their score', () => {
  const poses = shapeScore(truth, truth).poses(); // only the joint differs
  const moves = (joint) => {
    const got = scores(truth, boxWithLid(joint), poses);
    assert.deepEqual(got.pieces, ALL.pieces);
    return got.moves.lid;
  };
  assert.equal(moves({ axis: '+X', at: [0, -20, 20] }), 75, 'opposite edge, still opening upwards');
  assert.equal(moves({ at: [0, -20, 20] }), 50, 'opposite edge, opening downwards');
  assert.equal(moves({ axis: '+X' }), 75, 'opens the wrong way');
  assert.equal(moves({ axis: '+X', min: -110, max: 0 }), 100, 'the same movement written the other way round');
  assert.equal(moves({ axis: '-Y', at: [-30, 0, 20] }), 50, 'a side edge');
  assert.equal(moves({ type: 'slide', axis: '-X', max: 50 }), 0, 'a slide');
});

test('the axis of a joint is given in degrees and its line as a share of the longest length', () => {
  const poses = shapeScore(truth, truth).poses(); // only the joint differs
  const axis = (joint, t = truth) => axisText(pieceScore(t, boxWithLid(joint), poses).moves);
  // A joint written down points along X, Y or Z, but one on a piece that was turned can point anywhere.
  const dir = [-Math.cos(Math.PI / 9), 0, Math.sin(Math.PI / 9)];
  const tilted = { ...truth, bodies: truth.bodies.map((b) => (b.joint ? { ...b, joint: { ...b.joint, dir } } : b)) };
  assert.equal(axis({}), 'lid: 0° off, line 0% off');
  assert.equal(axis({ axis: '+X', min: -110, max: 0 }), 'lid: 0° off, line 0% off', 'the same movement written the other way round');
  assert.equal(axisText(pieceScore(truth, tilted, poses).moves), 'lid: 20° off, line 0% off');
  assert.equal(axis({ at: [0, 14, 20] }), 'lid: 0° off, line 10% off', '6 of 60 mm');
  assert.equal(axis({ type: 'slide', max: 50 }), 'lid: slide, not hinge');
  assert.equal(axisText(pieceScore(truth, built([...box, lid, lip]), poses).moves), 'lid: none', 'a lid without a joint');
  assert.equal(axisText(pieceScore(truth, { bodies: [] }).moves), 'lid: none', 'an empty model');
  const slid = boxWithLid({ type: 'slide', axis: '+X', max: 50 });
  assert.equal(axis({ type: 'slide', axis: '+Y', max: 50 }, slid), 'lid: 90° off', 'a slide has no line');
  assert.equal(axisText([]), '-');
});

test('a slide is scored without a line', () => {
  const slid = (axis) => boxWithLid({ type: 'slide', axis, max: 50 });
  const t = slid('+X');
  const poses = shapeScore(t, t).poses();
  assert.equal(scores(t, slid('+X'), poses).moves.lid, 100);
  assert.equal(scores(t, slid('-X'), poses).moves.lid, 66.7);
  assert.equal(scores(t, slid('+Y'), poses).moves.lid, 33.3);
});

test('a whole that looks the same from all sides is laid by its pieces and its joint', () => {
  const block = (joint) => built([box[0], lid], [{ ...hinge, ...joint }]);
  assert.deepEqual(scores(block(), block()), ALL);
  const poses = shapeScore(block(), block()).poses();
  // Without a front, a hinge on the other long edge is the same box seen from behind.
  assert.deepEqual(scores(block(), block({ axis: '+X', at: [0, -20, 20] }), poses), ALL);
  assert.equal(scores(block(), block({ axis: '-Y', at: [-30, 0, 20] }), poses).moves.lid, 50);
});

test('an open lid is compared as well, and a joint goes along with the piece that carries it', () => {
  const open = boxWithLid({ now: 90 });
  assert.deepEqual(scores(open, open), ALL);
  const flap = { id: 'flap', type: 'extrude', group: 'flap', at: [0, 0, 24], depth: 3, shape: rect(20, 10) };
  const { bodies } = built([...box, lid, lip, flap], [{ ...hinge, now: 90 }, { id: 'flap_pin', group: 'flap', on: 'lid', axis: '-X', at: [0, 5, 24], max: 90, now: 30 }]);
  const { joint } = bodies.find((b) => b.group === 'flap');
  const near = (a, b) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-9, `${a} is not ${b}`));
  near(joint.at, [0, 24, 35]);
  near(joint.dir, [-1, 0, 0]);
  assert.equal(bodies.find((b) => b.group === '').joint, null);
});

test('a tall piece that is missing does not pull the others out of their place', () => {
  const tower = { id: 'tower', type: 'extrude', group: 'tower', at: [15, 0, 20], depth: 50, shape: rect(20, 20) };
  const { pieces } = scores(built([box[0], tower]), built([box[0]]));
  assert.ok(pieces.fixed > 95, `${pieces.fixed}`);
  assert.equal(pieces.tower, 0);
});

test('the scores of the whole are what they were', () => {
  const { size, shape, form, fromMesh } = shapeScore(truth, built(box));
  assert.deepEqual(fromMesh, NO_MESH);
  assert.deepEqual([size, shape, form].map((x) => +x.toFixed(4)), [0.2552, 0.6258, 0.6258]);
});

// The part with a CAD engine that fails whenever its solids are intersected.
const failing = (part, intersect) => {
  const spoil = (body) => {
    const bad = body.clone();
    const { clone } = bad;
    bad.clone = () => Object.assign(clone.call(bad), { intersect });
    return Object.defineProperty(bad, 'solids', { value: body.solids.map((solid) => (body.solids.length > 1 ? spoil(solid) : bad)) });
  };
  return { ...part, body: spoil(part.body), bodies: part.bodies.map((b) => ({ ...b, body: spoil(b.body) })) };
};
const failures = {
  'finds nothing': () => ({ solids: [] }),
  throws: () => { throw new Error('the boolean failed'); },
};

for (const [what, intersect] of Object.entries(failures)) {
  test(`the meshes give the score when the exact intersection ${what}`, () => {
    const bad = failing(truth, intersect);
    const whole = shapeScore(bad, truth);
    assert.ok(whole.size > 0.9 && whole.shape > 0.9, `${whole.size}, ${whole.shape}`);
    assert.deepEqual(whole.fromMesh, { size: ['fixed', 'lid'], shape: ['fixed', 'lid'] });
    const { pieces, moves } = pieceScore(bad, turnedAndScaled([{ id: 'lip', type: 'extrude', group: 'top', at: [34.5, 0, 30], depth: 6, shape: rect(9, 24) }]));
    for (const p of pieces) assert.ok(p.score > 0.9 && p.fromMesh.length, `${p.group}: ${p.score}`);
    assert.equal(moves[0].score, 1);
  });
}

// An engine that finds as much in common as makes the exact score `score`.
const finding = (score) => function (other) {
  const real = Object.getPrototypeOf(this).intersect.call(this, other.clone());
  if (!real.solids.length) return real; // two that only touch
  const both = (score * (measureVolume(this) + measureVolume(other))) / (1 + score);
  return other.clone().scale(Math.cbrt(both / measureVolume(other)), [0, 0, 0]);
};
const wholeOf = ({ size, shape, form, fromMesh }) => ({ size, shape, form, fromMesh });
let meshed; // each model with what the meshes alone say of it
const byMesh = () => (meshed ??= [truth, built(box)].map((model) => {
  const none = failing(truth, failures.throws);
  const whole = shapeScore(none, model);
  const poses = whole.poses();
  return { model, poses, whole: wholeOf(whole), pieces: pieceScore(none, model, poses).pieces };
}));

for (const score of [1.03, 1.25, -5]) {
  test(`the meshes give the score when the exact one is ${score * 100}`, () => {
    const bad = failing(truth, finding(score));
    for (const { model, poses, whole, pieces } of byMesh()) {
      const got = shapeScore(bad, model);
      assert.deepEqual(wholeOf(got), whole);
      assert.ok(got.fromMesh.size.includes('fixed') && got.fromMesh.shape.includes('fixed'), JSON.stringify(got.fromMesh));
      assert.ok(Math.max(got.size, got.shape, got.form) <= 1, `${got.size}, ${got.shape}, ${got.form}`);
      const its = pieceScore(bad, model, poses).pieces;
      assert.deepEqual(its, pieces);
      assert.ok(its[0].fromMesh.length && its.every((p) => p.score <= 1), JSON.stringify(its));
    }
  });
}

test('the meshes give the score when the exact one is possible but far above theirs', () => {
  const { model, whole } = byMesh()[1];
  assert.deepEqual(wholeOf(shapeScore(failing(truth, finding(0.95)), model)), whole);
});

test('an exact score that is above 100 by a rounding error is 100', () => {
  const near = failing(truth, finding(1 + 1e-6));
  const whole = shapeScore(near, truth);
  assert.deepEqual(wholeOf(whole), { size: 1, shape: 1, form: 1, fromMesh: NO_MESH });
  assert.deepEqual(pieceScore(near, truth, whole.poses()).pieces, [{ group: '', score: 1, fromMesh: [] }, { group: 'lid', score: 1, fromMesh: [] }]);
});

test('a score of the solids is not marked, also when pieces only touch or one is missing', () => {
  assert.deepEqual(shapeScore(truth, truth).fromMesh, NO_MESH);
  const pin = { id: 'pin_body', type: 'extrude', group: 'pin', at: [0, 0, 3], depth: 17, shape: rect(10, 10) }; // stands free in the room of the box
  const { pieces } = pieceScore(built([...box, pin]), built(box));
  assert.deepEqual(pieces.map((p) => p.fromMesh), [[], []]);
  assert.equal(pieces[1].score, 0);
});

// The clip has a spring whose ends are sunk into its arms. The engine can't intersect it with one of thicker wire that
// winds around the same line.
const clip = (changes = {}) => {
  const part = clone(CASES.find((c) => c.name === 'shape-clip').truth);
  for (const [id, change] of Object.entries(changes)) Object.assign(part.features.find((f) => f.id === id), change);
  return build(part);
};

test('a clip with a spring is compared exactly and is the same as itself', () => {
  const { size, shape, fromMesh } = shapeScore(clip(), clip());
  assert.deepEqual([size, shape].map((x) => +(x * 100).toFixed(1)), [100, 100]);
  assert.deepEqual(fromMesh, NO_MESH);
});

test('of a clip with a wider arm and thicker wire only the spring is read off the mesh', () => {
  const { size, shape, fromMesh } = shapeScore(clip(), clip({ lower: { depth: 16.5 }, coil: { wire: 0.84 } }));
  assert.deepEqual(fromMesh, { size: ['fixed spring'], shape: ['fixed spring'] });
  // 168 mm3 more of the arm and 6 mm3 more of the spring, on 11,092 mm3.
  for (const score of [size, shape]) assert.ok(Math.abs(score - 11091 / 11265) < 0.001, `${score}`);
});

test('space that a spring and an arm share is counted once', () => {
  const post = { id: 'post', type: 'extrude', depth: 20, shape: rect(20, 20) };
  const sunk = built([post, { id: 'coil', type: 'spring', at: [0, 0, 19], d: 10, wire: 2, h: 15, turns: 3 }]);
  const { size, fromMesh } = shapeScore(sunk, built([post]));
  assert.deepEqual(fromMesh, NO_MESH);
  const [solid, coil] = sunk.body.solids;
  const all = measureVolume(solid.clone().fuse(coil.clone()));
  assert.ok(size < 1 && all < measureVolume(solid) + measureVolume(coil) - 1, 'part of the spring is in the post');
  const { pieces } = pieceScore(sunk, built([post]), [{ turn: [[0, 1], [1, 1], [2, 1]], k: [1, 1, 1], shift: [0, 0, 0], from: { mid: [0, 0, 0] }, onto: { mid: [0, 0, 0], size: [20, 20, 30] } }]);
  assert.ok(Math.abs(pieces[0].score - 8000 / all) < 1e-3, `${pieces[0].score} is not ${8000 / all}`);
});

// A box of 70 x 44 x 24 with a hinged lid, as Claude may leave it. The knob tells the front from the back.
const hingedBox = ({ now = 0, t = 4, w = 70, joint = {} } = {}) => partOf([
  { id: 'body', type: 'extrude', depth: 24, shape: rect(70, 44) },
  { id: 'hollow', type: 'shell', t: 2.5, open: ['+Z'] },
  { id: 'lid', type: 'extrude', group: 'lid', at: [0, 0, 24], depth: t, shape: rect(w, 44) },
  { id: 'knob', type: 'extrude', group: 'lid', at: [0, -25, 24], depth: t, shape: rect(16, 6) },
], [{ id: 'pin', group: 'lid', axis: '-X', at: [0, 22, 24], max: 110, now, ...joint }]);
const inPose = (truthPart, modelPart) => {
  const real = { part: truthPart, out: build(truthPart) };
  const { asLeft, posed, ...whole } = posedScore(real, { part: modelPart, out: build(modelPart) }, build);
  const { pieces, moves } = pieceScore(real.out, posed.out, whole.poses());
  const pct = (x) => +(x * 100).toFixed(1);
  return { shape: pct(whole.shape), form: pct(whole.form), lid: pct(pieces.find((p) => p.group === 'lid')?.score ?? 0), moves: pct(moves[0]?.score ?? 0), asLeft: pct(asLeft.shape), now: posed.part.joints.map((j) => +j.now.toFixed(3)) };
};

test('a lid that was only left open scores as if it were shut, and the model itself stays open', () => {
  const open = hingedBox({ now: 80 });
  const before = clone(open);
  const { asLeft, ...left } = inPose(hingedBox(), open);
  const { asLeft: same, ...shut } = inPose(hingedBox(), hingedBox());
  assert.deepEqual(left, shut);
  assert.deepEqual([shut.shape, shut.lid, shut.moves, same], [100, 100, 100, 100]);
  assert.ok(asLeft < 60, `as it was left: ${asLeft}`);
  assert.deepEqual(open, before);
});

test('an open lid of the wrong size or on the wrong hinge still loses points', () => {
  const thin = inPose(hingedBox(), hingedBox({ now: 80, t: 2.5 }));
  assert.ok(thin.shape < 95 && thin.lid < 80 && thin.lid > 0, JSON.stringify(thin));
  const wrong = inPose(hingedBox(), hingedBox({ now: 80, joint: { axis: '+X', at: [0, -22, 24] } }));
  assert.deepEqual([wrong.shape, wrong.lid, wrong.moves], [100, 100, 75]);
});

test('a true part that stands open has the joints of the model brought to where its own are', () => {
  const truthOpen = hingedBox({ now: 75 });
  for (const joint of [{}, { axis: '+X', min: -110, max: 0 }]) { // the same movement, also written the other way round
    const got = inPose(truthOpen, hingedBox({ joint }));
    assert.ok(got.shape > 99 && got.lid > 99 && got.asLeft < 60, JSON.stringify(got));
    assert.deepEqual(got.now, [joint.min ? -75 : 75]);
  }
  assert.deepEqual(inPose(truthOpen, hingedBox({ now: 80, joint: { type: 'slide' } })).now, [0], 'mm are no degrees');
  // A drawer pulled out 20 mm, in a model half as large again under another name, with a joint that has no partner.
  const drawer = (k, group, now, more = []) => partOf([
    { id: 'case', type: 'extrude', depth: 30 * k, shape: rect(60 * k, 40 * k) },
    { id: 'tray', type: 'extrude', group, at: [0, 0, 30 * k], depth: 10 * k, shape: rect(50 * k, 20 * k, [0, 5 * k]) },
    ...more.map(() => ({ id: 'bead', type: 'extrude', group: 'bead', at: [-25 * k, -15 * k, 30 * k], depth: 2, shape: rect(3, 3) })),
  ], [{ id: 'pull', group, type: 'slide', axis: '+X', max: 40 * k, now }, ...more]);
  const got = inPose(drawer(1, 'tray', 20), drawer(1.5, 'box', 0, [{ id: 'spare', group: 'bead', type: 'slide', axis: '+Z', max: 30, now: 25 }]));
  assert.ok(Math.abs(got.now[0] - 30) < 1, `${got.now}`);
  assert.equal(got.now[1], 0);
  assert.ok(got.shape > 95, JSON.stringify(got));
});

test('a true part without joints is scored as before, whatever the model has', () => {
  const real = partOf(box);
  const model = hingedBox({ now: 80 });
  const { asLeft, posed, poses, ...whole } = posedScore({ part: real, out: build(real) }, { part: model, out: build(model) }, () => assert.fail('nothing is built again'));
  const { poses: _, ...before } = shapeScore(build(real), build(model));
  assert.deepEqual(whole, before);
  assert.equal(posed.part, model);
});

test('a model that did not change gets the same score each time, whatever was built before', () => {
  const real = { part: hingedBox({ now: 75 }), out: build(hingedBox({ now: 75 })) };
  const model = hingedBox({ now: 75, t: 3 }); // in the pose of the true part, so it needs no other
  let laid; // found once, as that is slow
  const again = () => {
    const { poses, posed, left, asLeft: { poses: _, ...asLeft }, ...whole } = modelScore(real, model, kernel);
    const { pieces, moves } = pieceScore(real.out, posed.out, (laid ??= poses()));
    assert.ok(pieces.find((p) => p.group === 'lid').score > 0.5, `the lid is found: ${JSON.stringify(pieces)}`);
    assert.deepEqual(kernel.body().boundingBox.bounds, left.body.boundingBox.bounds, 'the kernel is left with the model');
    return { ...whole, asLeft, pieces, moves, faces: left.body.faces.length };
  };
  const first = again();
  assert.deepEqual(again(), first, 'twice in a row');
  build(partOf(box));
  assert.deepEqual(again(), first, 'after another part was built');
});

test('an empty model scores nothing, also after another part was built', () => {
  const real = { part: hingedBox(), out: build(hingedBox()) };
  const { size, shape, form, asLeft, posed } = modelScore(real, emptyPart(), kernel);
  assert.deepEqual([size, shape, form, asLeft.shape, posed.out.bodies], [0, 0, 0, 0, []]);
});

// Scored as eval.mjs does: the model is built once, and each score takes the bodies that the kernel holds then.
const again = (truthPart, modelPart) => {
  const real = { part: truthPart, out: build(truthPart) };
  const report = build(modelPart);
  return [1, 2].map(() => {
    const out = { ...report, body: kernel.body().clone(), bodies: kernel.bodies() };
    const { size, shape, form, asLeft, posed, poses } = posedScore(real, { part: modelPart, out }, build);
    const { pieces, moves } = pieceScore(real.out, posed.out, poses());
    return { size, shape, form, asLeft: asLeft.shape, pieces: pieces.map((p) => p.score), moves: moves.map((m) => m.score), held: kernel.bodies().map((b) => b.joint?.now ?? null) };
  });
};
for (const [what, joint, now, trueNow] of [
  ['hinge', {}, 75, 75],
  ['slide', { type: 'slide', axis: '+X', max: 40 }, 30, 30],
  ['hinge that is shut in the true part', {}, 75, 0],
]) {
  test(`an unchanged model with a ${what} gets the same score each time, and stays in the kernel as it was left`, () => {
    const [first, second] = again(hingedBox({ now: trueNow, joint }), hingedBox({ now, joint }));
    assert.deepEqual(second, first);
    assert.ok(first.shape > 0.99 && first.pieces.every((p) => p > 0.99), JSON.stringify(first));
    assert.deepEqual(first.held, [null, now]);
  });
}
