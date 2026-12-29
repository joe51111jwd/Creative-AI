// What the engine leaves out after a step that never finishes, with a stand-in for the CAD worker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.js';

// Builds one part. `hangs` tells which steps the worker never finishes.
async function build(features, hangs) {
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
        if (type === 'check') return this.say({ type: 'reply', id, out: { problems: [] } });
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
  await engine.build({ name: 't', params: { soft: { value: 2, unit: 'mm' } }, features, notes: [] });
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
