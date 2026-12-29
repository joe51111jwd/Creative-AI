// What is left of a part after a crash inside the CAD engine, with a tiny WebAssembly module as a stand-in for OpenCascade.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watched } from '../src/crash.js';
import { createEngine } from '../src/engine.js';

// Exports `t`, a table with a function that crashes and one that does nothing, and `f`, the one that crashes.
const TINY = new WebAssembly.Module(new Uint8Array([
  0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, // the header
  1, 4, 1, 0x60, 0, 0, // one type: () -> ()
  3, 3, 2, 0, 0, // two functions
  4, 4, 1, 0x70, 0, 2, // the table
  7, 9, 2, 1, 0x74, 1, 0, 1, 0x66, 0, 0, // the exports
  9, 8, 1, 0, 0x41, 0, 0x0b, 2, 0, 1, // what is in the table
  10, 8, 2, 3, 0, 0, 0x0b, 2, 0, 0x0b, // unreachable, and nothing
]));
const tiny = (onCrash) => watched(new WebAssembly.Instance(TINY).exports, onCrash);

// Builds the parts one after the other with workers that go on failing after a crash, as the real one does.
// `crashes` tells which steps, looks and files crash, and `fails` which steps just do not work out.
async function session({ crashes, fails = () => false, rows = false }, use) {
  const log = { workers: 0, built: [], checked: [], status: [] };
  globalThis.Worker = class {
    constructor() {
      log.workers++;
      this.engine = tiny((err) => this.say({ type: 'crash', text: err.message }));
      this.ready = new Promise((ok) => setTimeout(() => {
        this.onmessage({ data: { type: 'ready' } });
        ok();
      }));
    }
    say(data) {
      if (!this.gone) setTimeout(() => this.gone || this.onmessage({ data }));
    }
    terminate() {
      this.gone = true;
    }
    // The error goes no further, as in a kernel that then tries another way.
    run(what) {
      try {
        this.damaged ||= crashes(what);
        this.engine.t.get(this.damaged ? 0 : 1)();
        if (fails(what)) throw new Error('the radius does not fit');
        return [];
      } catch (err) {
        return [{ id: what.id, level: 'error', text: err.message }];
      }
    }
    async postMessage({ id, type, part, singly }) {
      await this.ready;
      if (type !== 'build') return this.say({ type: 'reply', id, out: { problems: this.run({ type }) } });
      const steps = part.features.filter((f) => !f.off);
      const problems = steps.flatMap((f) => {
        this.say({ type: 'step', id: f.id });
        return rows && !singly ? [] : this.run(f);
      });
      if (rows && !singly) {
        this.say({ type: 'step', id: null });
        steps.forEach((f) => this.run(f));
      }
      this.say({ type: 'reply', id, out: { problems, steps: steps.map((f) => f.id) } });
    }
  };
  const engine = createEngine({ onBuilt: (out) => log.built.push(out), onChecked: (problems) => log.checked.push(problems), onStatus: (m) => log.status.push(m.type) });
  await use(engine, log);
  return log;
}

const part = (...features) => ({ name: 't', params: {}, features, notes: [] });
const plate = { id: 'plate', type: 'extrude' };
const loft = { id: 'loft', type: 'loft' };
const pin = { id: 'pin', type: 'cylinder' };
const LEFT_OUT = [{ id: 'loft', level: 'error', text: 'stopped the CAD engine, so it was left out' }];

test('a crash is told wherever it leaves the engine, and an ordinary error is not', () => {
  const crashes = [];
  const { t, f } = tiny((err) => crashes.push(err));
  assert.throws(() => t.get(0)(), WebAssembly.RuntimeError);
  assert.throws(() => f(), WebAssembly.RuntimeError);
  assert.equal(crashes.length, 2);
  t.get(1)();
  assert.throws(() => watched({ g() { throw new Error('no'); } }, (err) => crashes.push(err)).g(), /no/);
  assert.equal(crashes.length, 2);
});

for (const rows of [false, true]) {
  test(`only the step that crashes the engine is left out, and the next part is whole${rows ? ', also when steps go in together' : ''}`, async () => {
    const log = await session({ crashes: (f) => f.id === 'loft', rows }, async (engine) => {
      await engine.build(part(plate, loft, pin));
      await engine.build(part(plate, pin));
    });
    assert.deepEqual(log.built, [{ steps: ['plate', 'pin'], problems: LEFT_OUT }, { steps: ['plate', 'pin'], problems: [] }]);
    assert.equal(log.workers, rows ? 3 : 2);
    assert.ok(!log.status.includes('broken'));
  });
}

test('an ordinary error keeps the worker', async () => {
  const log = await session({ crashes: () => false, fails: (f) => f.id === 'loft' }, (engine) => engine.build(part(plate, loft)));
  assert.equal(log.workers, 1);
  assert.deepEqual(log.built, [{ steps: ['plate', 'loft'], problems: [{ id: 'loft', level: 'error', text: 'the radius does not fit' }] }]);
});

for (const type of ['check', 'touch', 'export']) {
  test(`a crash in "${type}" costs only that, and the next part is built`, async () => {
    const jointed = (...features) => ({ ...part(...features), joints: [{ id: 'turn', group: 'a', axis: '+Z', at: [0, 0, 0], min: 0, max: 90, now: 0 }] });
    let once = true;
    const crashes = (what) => what.type === type && once && !(once = false);
    const log = await session({ crashes }, async (engine) => {
      await engine.build(jointed(plate));
      await engine.lookedOver();
      if (type === 'export') {
        await assert.rejects(engine.export(part(plate), 'stl'));
        assert.deepEqual(await engine.export(part(plate), 'stl'), { problems: [] });
      }
      await engine.build(jointed(plate, pin));
      await engine.lookedOver();
    });
    assert.deepEqual(log.built.map((out) => out.steps), [['plate'], ['plate', 'pin']]);
    assert.ok([...log.built.map((out) => out.problems), ...log.checked].every((list) => !list.length));
    assert.equal(log.workers, type === 'export' ? 3 : 2);
  });
}
