// The accuracy check with a stand-in for Claude: what is sent with and without pictures.
// It opens a browser through 'playwright', so it runs with the page tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { CASES } from '../scripts/eval-cases.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-eval-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const out = path.join(dir, 'out');
const script = fileURLToPath(new URL('../scripts/eval.mjs', import.meta.url));

// Writes down every request, and answers each with the same cylinder.
writeFileSync(path.join(dir, 'claude'), `#!${process.execPath}
let sent = '';
process.stdin.on('data', (d) => (sent += d)).on('end', () => {
  if (!sent) return;
  const { content } = JSON.parse(sent).message;
  const text = content.at(-1).text;
  require('node:fs').appendFileSync(process.env.REQUESTS, JSON.stringify({ images: content.length - 1, text }) + '\\n');
  const say = (event) => console.log(JSON.stringify({ type: 'stream_event', event }));
  say({ delta: { type: 'text_delta', text: JSON.stringify({ feature: { id: 'a', type: 'cylinder', d: 40, h: 10 } }) } });
  say({ delta: { stop_reason: 'end_turn' } });
});
`);
chmodSync(path.join(dir, 'claude'), 0o755);

async function run(name, ...options) {
  const file = path.join(dir, `requests-${name}-${options.length}`);
  const env = { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}`, REQUESTS: file };
  const { stdout } = await promisify(execFile)(process.execPath, [script, name, '--out', out, ...options], { env });
  assert.ok(existsSync(file), stdout);
  const requests = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map(({ images, text }) => ({
    images,
    words: /\nNEW words:\n(.*)/.exec(text)?.[1],
    pictures: [...text.split('---- PICTURES ----')[1].split('---- NOW ----')[0].matchAll(/^\d+\. (.*)/gm)].map((m) => m[1]),
  }));
  return { requests, stdout };
}
const isModel = (text) => text.startsWith('MODEL');
const row = (file) => JSON.parse(readFileSync(path.join(out, file), 'utf8'))[0];

test('with --no-pictures all the words go in order, with no picture but the model', async () => {
  const names = ['shape-stepped-pulley', 'bracket-spoken']; // one with a "told", one without
  const runs = await Promise.all(names.map((name) => run(name, '--no-pictures', '--check', 'low')));
  for (const [i, { requests, stdout }] of runs.entries()) {
    const c = CASES.find((o) => o.name === names[i]);
    const words = c.told ?? c.turns.map((t) => t.say);
    assert.deepEqual(requests.map((r) => r.words).filter(Boolean), words);
    assert.equal(requests.length, words.length + 2, 'the words, filling in the sketch, and the check');
    assert.equal(requests[0].images, 0);
    for (const r of requests.slice(1)) {
      assert.equal(r.images, 1);
      assert.ok(r.pictures.length === 1 && isModel(r.pictures[0]), r.pictures.join());
    }
    assert.match(stdout, /words only/);
  }
});

test('with pictures the photos go along, and the results of both are kept', async () => {
  const name = 'shape-stepped-pulley';
  const { requests } = await run(name);
  assert.deepEqual(requests.map((r) => r.words).filter(Boolean), ['can you model this']);
  assert.deepEqual(requests.map((r) => r.pictures.filter((p) => !isModel(p)).length), [1, 2, 2]);
  assert.deepEqual(requests.map((r) => r.images), [1, 3, 3]);
  assert.equal(row('rows.json').given, undefined);
  assert.match(row('rows.json')['answers (clock)'], /^rough \d+\/\d+\/\d+s, fill /);
  for (const kind of ['processor', 'clock']) assert.ok(row('rows.json')[`rebuilds (${kind} s)`] > 0, kind);
  assert.equal(row('rows-words.json').given, 'words only');
  for (const file of [`${name}-1.row.json`, `${name}-words-1.row.json`]) assert.ok(existsSync(path.join(out, file)), file);
});
