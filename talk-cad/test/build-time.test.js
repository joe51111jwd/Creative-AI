// The script that times each step of a part, with and without the checks.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { BUILT_IN, describe, fastest, grow, readPart } from '../scripts/build-time.mjs';

test('a part grows by one step at a time, and the checks are timed apart', () => {
  let now = 0;
  const seen = [];
  const kernel = {
    build(part, { later }) {
      seen.push([later, part.features.map((f) => f.id)]);
      now += 10;
      return { problems: part.features.length === 2 ? [{ id: 'c', level: 'error', text: 'no' }] : [] };
    },
    * check() { now += 5; },
  };
  const steps = grow(kernel, { features: [{ id: 'a' }, { id: 'b', off: true }, { id: 'c' }] }, () => now);
  assert.deepEqual(seen, [[true, ['a']], [true, ['a', 'c']]]);
  assert.deepEqual(steps, [{ id: 'a', build: 10, checks: 5, failed: false }, { id: 'c', build: 10, checks: 5, failed: true }]);
});

test('the fastest times count, and the end names the slowest step and those over the limit', () => {
  const run = (...times) => times.map(([build, checks], i) => ({ id: 'abc'[i], build, checks, failed: false }));
  const steps = fastest([run([900, 100], [100, 300], [100, 100]), run([800, 200], [200, 150], [100, 100])]);
  assert.deepEqual(steps.map((s) => [s.build, s.checks, s.total]), [[800, 100, 900], [100, 150, 250], [100, 100, 200]]);
  assert.deepEqual(describe(steps).split('\n').slice(-2), ['Slowest step: a, 0.90 s', 'More than twice as long with the checks: b (2.5 times)']);
  assert.match(describe(steps.slice(0, 1)), /No step takes more than twice as long/);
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
