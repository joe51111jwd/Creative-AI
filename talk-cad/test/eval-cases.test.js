// The cases of the accuracy check: what they model, and which side of the part each shot looks at and in which pose.
import assert from 'node:assert/strict';
import { measureVolume } from 'replicad';
import { test } from './part.js';
import { CASES, framesOf, posed, sideOf, standing, wordTurns } from '../scripts/eval-cases.mjs';
import { shapeScore } from '../scripts/shape-score.mjs';
import { arrived, drive, mechanismOf } from '../src/linkage.js';
import { clone } from '../src/model.js';
import { piecesOf } from '../src/pieces.js';
import { movementShown } from '../src/sides.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();

test.slow('the box with a hinged lid has two moving pieces, and the score tells a changed lid', async () => {
  const { truth } = CASES.find((c) => c.name === 'shape-hinged-box');
  assert.deepEqual(piecesOf(truth).map((p) => p.id), ['box', 'lid']);
  const built = (part) => {
    const report = kernel.build(part, { fine: true });
    assert.deepEqual(report.problems, []);
    return { ...report, body: kernel.body().clone() };
  };
  const real = built(truth);
  assert.ok(shapeScore(real, built(clone(truth))).shape > 0.99);
  const closed = clone(truth);
  closed.joints[0].now = 0;
  assert.ok(shapeScore(real, built(closed)).shape < 0.8);
});

test('every case has a name of its own, which its files are kept under', () => {
  const names = CASES.map((c) => c.name);
  assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), []);
});

test('every case can be told without pictures, as one text or turn by turn', () => {
  for (const c of CASES) {
    const turns = wordTurns(c);
    assert.ok(turns.length, c.name);
    for (const { say } of turns) assert.ok(typeof say === 'string' && say.trim(), c.name);
  }
  const turns = [{ say: 'a box' }, { shots: [] }, { say: 'with a lid' }];
  assert.deepEqual(wordTurns({ turns }), [{ say: 'a box' }, { say: 'with a lid' }]);
  assert.deepEqual(wordTurns({ turns, told: 'A box. It has a lid.' }), [{ say: 'A box. It has a lid.' }]);
  assert.deepEqual(wordTurns({ turns, told: ['A box.', 'It has a lid.'] }), [{ say: 'A box.' }, { say: 'It has a lid.' }]);
});

test.slow('the case with two eggs and the mouse build without problems, closed and in every pose', async () => {
  const kernel = await loadKernel();
  const cases = [
    ['shape-egg-case', 4, ['pebble', 'lid', 'egg']], // the left egg is a copy, so it is a body but no piece to redo
    ['shape-mouse', 2, ['body', 'wheel']],
  ];
  for (const [name, count, pieces] of cases) {
    const { truth, turns, told } = CASES.find((c) => c.name === name);
    assert.deepEqual(piecesOf(truth).map((p) => p.id), pieces, name);
    const sentences = told.split(/(?<=\.) /).length;
    assert.ok(sentences >= 3 && sentences <= 5, `${name}: ${sentences} sentences`);
    const poses = turns.flatMap((t) => t.shots).flatMap((s) => s.pose ?? []);
    for (const pose of [{}, ...poses]) {
      const out = kernel.build(posed(truth, pose), { fine: true });
      assert.deepEqual(out.problems, [], `${name} ${JSON.stringify(pose)}`);
      assert.equal(out.pieces, count, name);
    }
  }
});

test.slow('the bottle, the spoon and the clip build without problems, closed and in every pose', async () => {
  const kernel = await loadKernel();
  for (const [name, pieces] of [['shape-bottle', 2], ['shape-spoon', 1], ['shape-clip', 2]]) {
    const { truth, turns, told } = CASES.find((c) => c.name === name);
    assert.ok(told, `${name} is described in words`);
    const shots = turns.flatMap((t) => t.shots);
    const poses = new Map([{}, ...shots.map((s) => s.pose ?? {})].map((pose) => [JSON.stringify(pose), pose]));
    for (const pose of poses.values()) {
      const out = kernel.build(posed(truth, pose));
      assert.deepEqual(out.problems, [], `${name} at ${JSON.stringify(pose)}`);
      assert.equal(out.pieces, pieces, name);
    }
  }
});

test('the two cases with tied pieces build in every pose, and their first joint goes all its way', () => {
  for (const [name, second] of [['shape-rack-knob', 'bar_slide'], ['shape-lift-shelf', 'upper_swing']]) {
    const { truth, turns, told } = CASES.find((c) => c.name === name);
    assert.ok(told, `${name} is described in words`);
    const shots = turns.flatMap((t) => t.shots);
    const poses = new Map([{}, ...shots.map((s) => s.pose ?? {})].map((pose) => [JSON.stringify(pose), pose]));
    assert.ok(poses.size >= 3, `${name} is shown at rest and in at least two poses`);
    for (const [at, pose] of poses) {
      const part = posed(truth, pose);
      const out = kernel.build(part);
      assert.deepEqual(out.problems, [], `${name} at ${at}`);
      assert.equal(kernel.bodies().length, truth.joints.length + 1, `${name} at ${at}`);
      if (at !== '{}') assert.ok(part.joints.find((j) => j.id === second).now > 1, `${name} at ${at}: "${second}" goes along`);
    }
    const [first] = truth.joints;
    const start = Object.fromEntries(truth.joints.map((j) => [j.id, j.now]));
    const { values, stuck } = drive(mechanismOf(truth), start, first.id, first.max);
    assert.equal(stuck, null, name);
    assert.ok(arrived(values[first.id], first.max), name);
    const back = drive(mechanismOf(truth), values, first.id, first.min);
    assert.equal(back.stuck, null, name);
    for (const j of truth.joints) assert.ok(Math.abs(back.values[j.id] - j.now) < 0.01, `${name}: "${j.id}" comes back`);
  }
});

test('a pose that tied pieces cannot take is refused, and says where they stop', () => {
  const { truth } = CASES.find((c) => c.name === 'shape-rack-knob');
  const short = clone(truth);
  short.joints[1].max = 10;
  assert.throws(() => posed(short, { knob_turn: 90 }), /"knob_turn" at 90, but it gets stuck at 47\.\d+, where "bar_slide" reaches its end/);
  assert.throws(() => posed(truth, { knob_turn: 90, bar_slide: 5 }), /"knob_turn" at 90, but a joint tied to it takes it to 23\.87/);
  assert.equal(truth.joints[1].now, 0);
});

test('the side comes from where the camera stands and looks', () => {
  assert.equal(sideOf({ eye: [0, -230, 14], look: [0, 0, 13] }), 'front');
  assert.equal(sideOf({ eye: [0, -30, 290], look: [0, 0, 5] }), 'top');
  assert.equal(sideOf({ eye: [240, -50, 60], look: [0, 0, 12] }), 'right');
  assert.equal(sideOf({ eye: [-240, 0, 10] }), 'left');
  assert.equal(sideOf({ eye: [19, -10, 130], look: [19, 0, 6] }), 'top');
});

test('a part that is turned over or stood on edge shows another side', () => {
  assert.equal(sideOf({ rot: [180, 0, 0], eye: [-40, -60, 210], look: [2, 0, 10] }), 'bottom');
  assert.equal(sideOf({ rot: [180, 0, 0], eye: [0, -230, 14] }), 'back');
  assert.equal(sideOf({ rot: [90, 0, 0], eye: [0, -30, 170], look: [0, 0, 40] }), 'back');
  assert.equal(sideOf({ rot: [0, 90, 0], eye: [0, 0, 200] }), 'left');
  assert.equal(sideOf({ rot: [0, 0, 90], eye: [0, -200, 10] }), 'left');
  assert.equal(sideOf({ rot: [90, 0, 90], eye: [0, 0, 200] }), 'right');
});

test('a slanted shot that shows two sides about equally has none', () => {
  assert.equal(sideOf({ eye: [110, -190, 180], look: [0, 0, 8] }), null);
  assert.equal(sideOf({ rot: [180, 0, 0], eye: [100, -180, 150], look: [0, 0, 8] }), null);
});

const box = CASES.find((c) => c.name === 'hinged-box').truth;

test('a pose moves the joints it names and leaves the true part closed', () => {
  const two = { ...box, joints: [...box.joints, { id: 'drawer', type: 'slide', group: 'drawer', axis: '-Y', min: 0, max: 30, now: 5 }] };
  assert.deepEqual(posed(two, { lid_hinge: 80 }).joints.map((j) => j.now), [80, 5]);
  assert.deepEqual(posed(two, { drawer: 0 }).joints.map((j) => j.now), [0, 0]);
  assert.deepEqual(two.joints.map((j) => j.now), [0, 5]);
  assert.deepEqual(posed(two), two);
});

test('a pose that the part cannot take is refused', () => {
  assert.throws(() => posed(box, { lid: 80 }), /"lid", which is not a joint/);
  assert.throws(() => posed(box, { lid_hinge: 200 }), /from 0 to 110/);
  assert.throws(() => posed(box, { lid_hinge: '80 deg' }), /from 0 to 110/);
});

test('every shot of every case has a pose and a light that work', () => {
  for (const c of CASES) for (const shot of c.turns.flatMap((t) => t.shots ?? [])) {
    assert.doesNotThrow(() => standing(c.truth, shot), c.name);
    const { light = 1 } = shot;
    assert.ok(light > 0 && light <= 1, `${c.name}: light ${light}`);
  }
});

test('what a case is made of is something the pictures can show', () => {
  for (const { name, look } of CASES.filter((c) => c.look)) {
    assert.deepEqual(Object.keys(look).filter((k) => !['color', 'metalness', 'roughness'].includes(k)), [], name);
    assert.match(look.color ?? '#000000', /^#[0-9a-f]{6}$/, name);
    for (const v of [look.metalness ?? 0, look.roughness ?? 0]) assert.ok(v >= 0 && v <= 1, `${name}: ${v}`);
  }
});

test('the white cover and the polished knob are one piece each, shown from below too, and no detail is said', () => {
  for (const name of ['shape-white-cover', 'shape-polished-knob']) {
    const c = CASES.find((o) => o.name === name);
    assert.ok(c.look, name);
    const out = kernel.build(c.truth);
    assert.deepEqual(out.problems, [], name);
    assert.equal(out.pieces, 1, name);
    assert.ok(shotsOf(c).length >= 4 && shotsOf(c).some((s) => s.rot?.[0] === 180), name);
    for (const { say = '' } of c.turns) assert.doesNotMatch(say, /\d|groove|seam|recess|dent|step|flat|bore|hole|white|shiny|polish/, name);
  }
});

const shotsOf = (c) => c.turns.flatMap((t) => t.shots ?? []);
const pebble = CASES.find((c) => c.name === 'shape-pebble-case');

test.slow('every known part builds without problems in every stand its pictures use', () => {
  for (const c of CASES) {
    const stands = new Map([{}, ...shotsOf(c)].map((s) => standing(c.truth, s)).map((p) => [JSON.stringify(p), p]));
    for (const part of stands.values()) assert.deepEqual(kernel.build(part).problems, [], c.name);
  }
});

test.slow('the pebble case opens, and its pieces lift out, without changing the closed part', () => {
  const before = JSON.stringify(pebble.truth);
  const build = (shot) => kernel.build(standing(pebble.truth, shot));
  const closed = build({});
  const open = build({ pose: { lid_hinge: 95 } });
  assert.equal(closed.pieces, 4);
  assert.ok(open.box[1][2] > closed.box[1][2] + 20, 'the lid stands up');
  assert.equal(build({ hide: ['left'] }).pieces, 3);
  assert.equal(build({ hide: ['', 'lid'] }).pieces, 2);
  assert.equal(JSON.stringify(pebble.truth), before);
  assert.deepEqual(build({}).box, closed.box);
});

test('the pebble case is shown closed, open, emptied, dark and slanted, and no size is said', () => {
  const shots = shotsOf(pebble);
  assert.ok(shots.length >= 8);
  assert.ok(shots.filter((s) => !s.pose && !s.hide).length >= 3);
  assert.ok(shots.some((s) => s.pose && !s.hide));
  assert.ok(shots.some((s) => s.hide?.includes('left') && s.hide.includes('right')));
  assert.equal(shots.filter((s) => s.light < 1).length, 1);
  assert.ok(shots.filter((s) => s.rot && !s.hide).length >= 2);
  for (const { say = '' } of pebble.turns) assert.doesNotMatch(say, /\d|\b(mil|millimet|inch|cm)/);
});

test('a shot that names an unknown joint or group is refused', () => {
  assert.throws(() => standing(pebble.truth, { pose: { door: 90 } }), /door/);
  assert.throws(() => standing(pebble.truth, { hide: ['middle'] }), /middle/);
});

test('three things are shown while they move, step by step, and nothing said tells how', () => {
  const moving = CASES.filter((c) => c.turns.some((t) => t.movement?.joint));
  const types = moving.map((c) => {
    const turn = c.turns.find((t) => t.movement);
    const joint = c.truth.joints.find((j) => j.id === turn.movement.joint);
    const frames = framesOf(turn.movement);
    assert.equal(frames.length, 6);
    assert.equal(frames[0].at, 0);
    assert.equal(frames.at(-1).at, turn.movement.seconds * 1000);
    const places = frames.map(({ shot }) => standing(c.truth, shot)).map((part) => {
      assert.deepEqual(kernel.build(part).problems, [], c.name);
      return part.joints.find((j) => j.id === joint.id).now;
    });
    assert.deepEqual([places[0], places.at(-1)], [joint.min, joint.max], `${c.name}: the limits can be seen`);
    places.slice(1).forEach((p, i) => assert.ok(p > places[i], `${c.name}: ${places}`));
    assert.ok(movementShown(turn.say), 'the app would send it');
    assert.equal(turn.shots[0].pose[joint.id], places.at(-1), 'the camera sees where it stopped');
    assert.equal(c.told, undefined);
    for (const { say = '' } of c.turns) assert.doesNotMatch(say, /\d|hing|slid|pivot|turn|rotat|swing|axis|degree|pull|straight|pin\b/i, c.name);
    return joint.type ?? 'hinge';
  });
  assert.deepEqual(types.toSorted(), ['hinge', 'hinge', 'slide']);
});

test('the frames of a moved joint are the shot with only the joint going on', () => {
  const steps = { 'moving-pebble-case': [0, 22, 44, 66, 88, 110], 'moving-bottle': [0, 8, 16, 24, 32, 40], 'moving-clip': [0, 8, 16, 24, 32, 40] };
  for (const [name, places] of Object.entries(steps)) {
    const { movement } = CASES.find((c) => c.name === name).turns.find((t) => t.movement);
    const { joint, from, to, seconds, ...shot } = movement;
    const frames = framesOf(movement);
    assert.deepEqual(frames.map((f) => Math.round(f.at)), [0, 1, 2, 3, 4, 5].map((i) => i * seconds * 200), name);
    assert.deepEqual(frames.map((f) => ({ ...f.shot, pose: { [joint]: +f.shot.pose[joint].toFixed(6) } })), places.map((now) => ({ ...shot, pose: { [joint]: now } })), name);
  }
});

const plate = CASES.find((c) => c.name === 'turned-over-plate');

test('the plate is turned over without a word, from its top to its underside', () => {
  const turn = plate.turns.find((t) => t.movement);
  assert.equal(turn.say, undefined);
  assert.equal(plate.turns[0].shots[0].rot, undefined);
  assert.equal(sideOf(plate.turns[0].shots[0]), 'top');
  const frames = framesOf(turn.movement);
  assert.deepEqual(frames.map((f) => Math.round(f.at)), [0, 400, 800, 1200, 1600, 2000]);
  assert.deepEqual(frames.map((f) => f.shot.rot.map(Math.round)), [0, 36, 72, 108, 144, 180].map((deg) => [deg, 0, 0]));
  assert.ok(frames.every((f) => !f.shot.pose), 'no joint moves');
  assert.equal(sideOf(frames[0].shot), 'top');
  assert.equal(sideOf(frames.at(-1).shot), 'bottom');
  assert.deepEqual(turn.shots, [frames.at(-1).shot], 'the camera sees where it stopped');
  for (const { say = '' } of plate.turns) assert.doesNotMatch(say, /\d|pocket|deep|under|bottom|turn|flip|same|side/i);
});

test('the two faces of the plate differ only in how deep one pocket is', () => {
  // How much of the part is not shared with the part turned over, in mm3.
  const apart = (part) => {
    assert.deepEqual(kernel.build(part).problems, []);
    const body = kernel.body();
    const over = body.clone().rotate(180, [0, 0, 9], [1, 0, 0]);
    return measureVolume(body) - measureVolume(body.clone().intersect(over));
  };
  const pocket = 36 * 28 - (4 - Math.PI) * 4 ** 2; // its area, with the round corners
  assert.ok(Math.abs(apart(plate.truth) - pocket * 6) < 1, `${apart(plate.truth)}`);
  const alike = clone(plate.truth);
  alike.features.find((f) => f.id === 'under_pocket').depth = 3;
  assert.ok(Math.abs(apart(alike)) < 1, `${apart(alike)}`);
});

test('a movement beyond what the joint can do is refused', () => {
  const last = framesOf({ joint: 'lid_hinge', from: 0, to: 200, seconds: 1, eye: [1, 1, 1] }).at(-1);
  assert.throws(() => standing(box, last.shot), /from 0 to 110/);
});

test('no name of a case begins with that of another, so asking for one runs only that one', () => {
  for (const a of CASES) assert.deepEqual(CASES.filter((b) => b.name.startsWith(a.name)), [a]);
});
