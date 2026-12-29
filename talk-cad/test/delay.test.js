// How long a sentence took to change the model, counted from the events of a recording.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { delays } from '../scripts/delay.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/delay.mjs', import.meta.url));

const EVENTS = [
  { id: 1, t: 1000, type: 'heard', text: 'It is a box' },
  { id: 2, t: 2000, type: 'heard', text: 'with a lid' },
  { id: 3, t: 2500, type: 'heard', text: 'Okay' },
  { id: 4, t: 3000, type: 'request', task: 'words', file: 'requests/001.json', cause: 1, causes: [1, 2] },
  { id: 5, t: 3500, type: 'build', steps: 0, ms: 1 }, // nothing led to it
  { id: 6, t: 4000, type: 'line', cause: 4 },
  { id: 7, t: 5000, type: 'build', steps: 1, ms: 10, cause: 6 },
  { id: 8, t: 6000, type: 'reply', cause: 4, first_ms: 800, ms: 3000, text: '{"a":1}' },
  { id: 9, t: 7000, type: 'request', task: 'quick', file: 'requests/002.json', cause: 7, causes: [7] },
  { id: 10, t: 8000, type: 'build', steps: 2, ms: 40, cause: 9 }, // too late to count for 1 and 2
  { id: 11, t: 9000, type: 'reply', cause: 9, first_ms: 0, ms: 2000, text: '' },
];

test('a sentence counts until the first build it led to, over any number of steps', () => {
  const d = delays(EVENTS, new Map([['requests/001.json', 50]]));
  assert.equal(d.first, 5000);
  assert.deepEqual(d.change, { middle: 3500, worst: 4000 });
  assert.deepEqual(d.rebuild, { middle: 10, worst: 40 });
  assert.deepEqual(d.tasks, {
    words: { answers: 1, first: { middle: 800, worst: 800 }, end: { middle: 3000, worst: 3000 }, prompt: { middle: 50, worst: 50 }, answer: { middle: 7, worst: 7 } },
    quick: { answers: 1, first: null, end: { middle: 2000, worst: 2000 }, prompt: null, answer: { middle: 0, worst: 0 } },
  });
});

test('a sentence that changed nothing is counted apart', () => {
  const d = delays(EVENTS);
  assert.deepEqual([d.unchanged, d.heard], [1, 3]);
  assert.equal(delays([EVENTS[2]]).change, null);
});

test('two recordings stand side by side, a cut-off last line is left out, and nothing is written', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'talk-cad-delay-'));
  t.after(() => rmSync(root, { recursive: true }));
  const make = (name, events, end = '') => {
    const dir = path.join(root, name);
    mkdirSync(path.join(dir, 'requests'), { recursive: true });
    writeFileSync(path.join(dir, 'events.ndjson'), events.map((e) => `${JSON.stringify(e)}\n`).join('') + end);
    writeFileSync(path.join(dir, 'requests', '001.json'), JSON.stringify({ prompt: 'x'.repeat(50) }));
    return dir;
  };
  const dirs = [make('one', EVENTS), make('two', EVENTS.slice(0, 7), '{"id":12,"t":9500,"type":"heard","te')];
  const before = readdirSync(root, { recursive: true });
  const rows = execFileSync(process.execPath, [SCRIPT, ...dirs], { encoding: 'utf8' }).trimEnd().split('\n').map((l) => l.trim().split(/ {3,}/));
  assert.deepEqual(rows.slice(0, 5), [
    ['middle / worst', 'one', 'two'],
    ['first model', '5.0 s', '5.0 s'],
    ['sentence to change', '3.5 / 4.0 s', '3.5 / 4.0 s'],
    ['sentences that changed nothing', '1 of 3', '1 of 3'],
    ['rebuild', '10 / 40 ms', '6 / 10 ms'],
  ]);
  assert.deepEqual(rows.find((r) => r[0] === 'letters of the prompt'), ['letters of the prompt', '50 / 50', '-']);
  assert.deepEqual(readdirSync(root, { recursive: true }), before);
});
