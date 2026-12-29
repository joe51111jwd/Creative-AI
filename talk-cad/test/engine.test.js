// What the engine leaves out after a step that never finishes, with a stand-in for the CAD worker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.js';

// Builds one part. `hangs` tells which steps the worker never finishes.
async function build(features, hangs, more) {
  const sent = [];
  globalThis.Worker = class {
    constructor() {
      setTimeout(() => this.say({ type: 'ready' }));
    }
    say(data) {
      if (!this.gone) this.onmessage({ data });
    }
    terminate() {
      this.gone = true;
    }
    postMessage({ id, type, part }) {
      setTimeout(() => {
        if (type !== 'build') return this.say({ type: 'reply', id, out: { problems: [] } });
        const steps = part.features.filter((f) => !f.off);
        sent.push(steps);
        for (const f of steps) {
          this.say({ type: 'step', id: f.id });
          if (hangs(f)) return;
        }
        this.say({ type: 'reply', id, out: { problems: [] } });
      });
    }
  };
  let problems;
  const engine = createEngine({ onBuilt: (out) => (problems = out.problems), onChecked() {}, onStatus() {}, limit: 20 });
  await engine.build({ name: 't', params: { soft: { value: 2, unit: 'mm' } }, features, notes: [], ...more });
  await engine.checked();
  return { problems, last: sent.at(-1), builds: sent.length };
}

const ball = { id: 'ball', type: 'sphere', d: 16 };
const stem = { id: 'stem', type: 'cylinder', d: 6, h: 25 };

test('a step whose blend never finishes keeps its solid, with a sharp joint', async () => {
  const { problems, last, builds } = await build([ball, { ...stem, blend: 'soft' }], (f) => f.blend);
  assert.deepEqual(problems, [{ id: 'stem', level: 'warning', text: 'its joint was left sharp: the blend took too long to build' }]);
  assert.deepEqual(last, [ball, stem]);
  assert.equal(builds, 2);
});

test('a step that never finishes without its blend either is left out', async () => {
  for (const more of [{}, { blend: 'soft' }]) {
    const { problems, last } = await build([ball, { ...stem, ...more }], (f) => f.id === 'stem');
    assert.deepEqual(problems, [{ id: 'stem', level: 'error', text: 'took too long to build, so it was left out' }]);
    assert.deepEqual(last, [ball]);
  }
});

test('a gear that does not fit its motor shaft is told of with the build', async () => {
  const motor = { id: 'motor', type: 'bought', group: 'motor', part: 'stepper nema17', at: [0, 0, 0] };
  const gear = { id: 'pinion', type: 'gear', group: 'pinion', at: [0, 0, 8], teeth: 20, module: 1, h: 8, bore: 8 };
  const { problems } = await build([motor, gear], () => false);
  assert.deepEqual(problems.map(({ id, level }) => [id, level]), [['pinion', 'warning'], ['motor', 'warning']], 'and that nothing holds the motor');
});

test('a movement is built once it rests, or with what else changes meanwhile, and counts as unbuilt until then', async () => {
  const sent = [];
  globalThis.Worker = class {
    constructor() {
      setTimeout(() => this.onmessage({ data: { type: 'ready' } }));
    }
    postMessage({ id, type, part }) {
      if (type === 'build') sent.push(part.name);
      setTimeout(() => this.onmessage({ data: { type: 'reply', id, out: { problems: [] } } }));
    }
  };
  const engine = createEngine({ onBuilt() {}, onChecked() {}, onStatus() {} });
  const build = (name) => engine.build({ name, params: {}, features: [], notes: [] }, [], null, true, null);
  const turns = () => new Promise((ok) => setTimeout(ok, 20));
  const told = [];
  for (let i = 0; i < 3; i++) engine.expect();
  assert.ok(engine.busy());
  engine.settled().then(() => told.push('settled'));
  engine.caughtUp().then(() => told.push('caught up'));
  await turns();
  assert.deepEqual([sent, told], [[], []]);
  build('a');
  await engine.settled();
  await turns();
  assert.deepEqual(sent, ['a']);
  assert.deepEqual(told.sort(), ['caught up', 'settled']);
  engine.expect();
  build('b'); // such as an answer that lands during the movement
  engine.expect();
  await turns();
  assert.deepEqual(sent, ['a', 'b']);
  assert.ok(engine.busy(), 'the piece still moves');
  build('c');
  await engine.checked();
  assert.deepEqual(sent, ['a', 'b', 'c']);
  assert.ok(!engine.busy());
});

test('a linkage that cannot go its whole way is in the report', async () => {
  const gear = (group, max) => ({ id: `${group}_turn`, group, axis: '+Z', at: [0, 0, 0], min: 0, max, now: 0 });
  const { problems } = await build([ball], () => false, { joints: [gear('small', 360), gear('big', 90)], ties: [{ id: 'mesh', joints: ['small_turn', 'big_turn'], ratio: 0.5 }] });
  assert.equal(problems.length, 1);
  assert.match(problems[0].text, /"small_turn" is allowed 0 to 360 but the linkage stops at 180.* because "big_turn" reaches its end/);
});

test('tied gears that cannot mesh are in the report', async () => {
  const gear = (group, teeth, x) => ({ id: group, type: 'gear', group, at: [x, 0, 0], teeth, module: 2, h: 8, bore: 5 });
  const turn = (group, x) => ({ id: `${group}_turn`, group, axis: '+Z', at: [x, 0, 0], min: 0, max: 0, now: 0 });
  const { problems } = await build([gear('small', 12, 0), gear('big', 24, 40)], () => false, { joints: [turn('small', 0), turn('big', 40)], ties: [{ id: 'mesh', joints: ['small_turn', 'big_turn'], ratio: -0.5 }] });
  assert.deepEqual(problems.map((p) => p.text), ['gears "small" and "big" are 40 mm apart but mesh at 36 mm']);
});

test('pulleys on one belt that turn at the wrong ratio are in the report', async () => {
  const turn = (group, x) => ({ id: `${group}_turn`, group, axis: '+Z', at: [x, 0, 0], min: -360, max: 360, now: 0 });
  const disc = (group, x, d) => ({ id: group, type: 'cylinder', group, at: [x, 0, 0], d, h: 8 });
  const band = { id: 'band', type: 'extrude', group: 'band', depth: 6, shape: { kind: 'belt', around: [{ c: [0, 0], d: 20 }, { c: [80, 0], d: 40 }], t: 2 } };
  const { problems } = await build([disc('small', 0, 20), disc('big', 80, 40), band], () => false, { joints: [turn('small', 0), turn('big', 80)], ties: [{ id: 'drive', joints: ['small_turn', 'big_turn'], ratio: -2 }] });
  assert.ok(problems.some((p) => /but the belt in "band" turns their pulleys at 0\.5$/.test(p.text)), JSON.stringify(problems));
});

test('a joint on a piece that does not exist is in the report, also of a part that is not shown', async () => {
  const turn = { id: 'wrist', group: 'hand', on: 'forarm', axis: '+Z', at: [0, 0, 0], min: 0, max: 90, now: 0 };
  const steps = [{ ...ball, group: 'forearm' }, { ...ball, id: 'palm', group: 'hand' }];
  const { problems } = await build(steps, () => false, { joints: [turn] });
  assert.deepEqual(problems.map((p) => p.id), ['wrist']);
  const engine = createEngine({ onBuilt() {}, onChecked() {}, onStatus() {}, limit: 20 });
  assert.deepEqual(await engine.problemsOf({ params: {}, features: steps, joints: [turn] }), problems);
});

test('checked() tells whether the check went through', async () => {
  let fails = '';
  globalThis.Worker = class {
    constructor() {
      setTimeout(() => this.onmessage({ data: { type: 'ready' } }));
    }
    postMessage({ id, type }) {
      setTimeout(() => this.onmessage({ data: { type: 'reply', id, ...(type === fails ? { error: 'no luck' } : { out: { problems: [] } }) } }));
    }
  };
  const engine = createEngine({ onBuilt() {}, onChecked() {}, onStatus() {} });
  for (const [failing, went] of [['', true], ['check', false], ['', true], ['build', false], ['touch', true]]) {
    fails = failing;
    engine.build({ name: '', params: {}, features: [], notes: [], joints: [{ id: 'a', now: 0 }] });
    assert.equal(await engine.checked(), went, failing);
    await engine.lookedOver();
    assert.equal(await engine.checked(), went, failing);
  }
});
