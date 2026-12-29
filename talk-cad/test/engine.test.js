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

test('a movement is built once it rests, and at once when it ends or something else changes', async (t) => {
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
  const build = (name, rest) => engine.build({ name, params: {}, features: [], notes: [] }, [], null, true, null, rest);
  for (const name of ['a', 'b', 'c']) build(name, 40);
  assert.ok(engine.busy());
  assert.deepEqual(sent, []);
  await engine.settled();
  assert.deepEqual(sent, ['c']);
  const long = 60000; // the test would run out of time if this were waited for
  const waits = new Set();
  const { setTimeout: begin, clearTimeout: end } = globalThis;
  t.after(() => Object.assign(globalThis, { setTimeout: begin, clearTimeout: end }));
  globalThis.setTimeout = (run, ms, ...more) => {
    const clock = begin(run, ms, ...more);
    if (ms > long / 2 && ms <= long) waits.add(clock);
    return clock;
  };
  globalThis.clearTimeout = (clock) => {
    waits.delete(clock);
    end(clock);
  };
  build('d', long);
  engine.hurry();
  await engine.settled();
  build('e', long);
  build('f');
  await engine.settled();
  assert.deepEqual(sent, ['c', 'd', 'f']);
  // One that still runs keeps the tests of every change open for the whole minute.
  assert.equal(waits.size, 0, 'no wait goes on once it is called off');
});

test('a linkage that cannot go its whole way is in the report', async () => {
  const gear = (group, max) => ({ id: `${group}_turn`, group, axis: '+Z', at: [0, 0, 0], min: 0, max, now: 0 });
  const { problems } = await build([ball], () => false, { joints: [gear('small', 360), gear('big', 90)], ties: [{ id: 'mesh', joints: ['small_turn', 'big_turn'], ratio: 0.5 }] });
  assert.equal(problems.length, 1);
  assert.match(problems[0].text, /"small_turn" is allowed 0 to 360 but the linkage stops at 180.* because "big_turn" reaches its end/);
});
