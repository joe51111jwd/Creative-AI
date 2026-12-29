// The script that times each step of a part, with and without the checks.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { BUILT_IN, describe, fastest, grow, readPart } from '../scripts/build-time.mjs';
import { minus, now } from '../scripts/stopwatch.mjs';

test('a part grows by one step at a time, and the checks are timed apart', () => {
  const now = { clock: 0, processor: 0 };
  const work = (clock, processor) => { now.clock += clock; now.processor += processor; };
  const seen = [];
  const kernel = {
    build(part, { later }) {
      seen.push([later, part.features.map((f) => f.id)]);
      work(30, 10);
      return { problems: part.features.length === 2 ? [{ id: 'c', level: 'error', text: 'no' }] : [] };
    },
    * check() { work(8, 5); },
  };
  const steps = grow(kernel, { features: [{ id: 'a' }, { id: 'b', off: true }, { id: 'c' }] }, () => ({ ...now }));
  assert.deepEqual(seen, [[true, ['a']], [true, ['a', 'c']]]);
  const took = { build: { clock: 30, processor: 10 }, checks: { clock: 8, processor: 5 } };
  assert.deepEqual(steps, [{ id: 'a', ...took, failed: false }, { id: 'c', ...took, failed: true }]);
});

test('the fastest times count, and the end names the slowest step and those over the limit', () => {
  const same = (ms) => ({ clock: ms, processor: ms });
  const run = (...times) => times.map(([build, checks], i) => ({ id: 'abc'[i], build: same(build), checks: same(checks), failed: false }));
  const steps = fastest([run([900, 100], [100, 300], [100, 100]), run([800, 200], [200, 150], [100, 100])]);
  assert.deepEqual(steps.map((s) => [s.build, s.checks, s.total]), [[800, 100, 900], [100, 150, 250], [100, 100, 200]].map((row) => row.map(same)));
  assert.deepEqual(describe(steps).split('\n').slice(-2), ['Slowest step: a, 0.90 s (0.90 s on the clock)', 'More than twice as long with the checks: b (2.5 times)']);
  assert.match(describe(steps.slice(0, 1)), /No step takes more than twice as long/);
});

test('the slowest step and the limit follow the processor time, not the clock', () => {
  const step = (id, build, checks) => ({ id, build: { clock: build[0], processor: build[1] }, checks: { clock: checks[0], processor: checks[1] }, failed: false });
  const steps = fastest([
    [step('waited', [500, 100], [4000, 50]), step('worked', [900, 200], [300, 300])],
    [step('waited', [400, 110], [5000, 60]), step('worked', [800, 210], [310, 290])],
  ]);
  assert.deepEqual(steps[0].total, { clock: 4400, processor: 150 });
  const lines = describe(steps).split('\n');
  assert.deepEqual(lines[1].trim().split(/\s+/), ['step', 'clock', 'processor', 'clock', 'processor', 'clock', 'processor']);
  assert.deepEqual(lines[2].match(/[\d.]+(?= s)/g), ['0.40', '0.10', '4.00', '0.05', '4.40', '0.15']);
  assert.deepEqual(lines.slice(-2), ['Slowest step: worked, 0.49 s (1.10 s on the clock)', 'More than twice as long with the checks: worked (2.5 times)']);
});

test('processor time counts work and not waiting', async () => {
  const start = now();
  await new Promise((ok) => setTimeout(ok, 300));
  const waited = minus(now(), start);
  assert.ok(waited.clock > 290 && waited.processor < waited.clock / 2, JSON.stringify(waited));
});

test('a part is read from a project and from a model of a recording', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-build-time-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = (data) => {
    const name = path.join(dir, 'part.json');
    writeFileSync(name, JSON.stringify(data));
    return name;
  };
  assert.deepEqual(readPart(file({ part: BUILT_IN, talk: [] })), BUILT_IN);
  assert.deepEqual(readPart(file(BUILT_IN)), BUILT_IN);
  assert.throws(() => readPart(file({ talk: [] })), /holds no part/);
  assert.throws(() => readPart(file({ part: { features: [] } })), /has no steps/);
});
