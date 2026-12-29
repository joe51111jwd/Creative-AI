import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const OLD = `import { test } from ${JSON.stringify(path.resolve(import.meta.dirname, 'part.js'))};
const work = (ms) => { const end = process.cpuUsage().user + ms * 1000; while (process.cpuUsage().user < end); };
test('first', () => work(150));
test('second', () => {});
test.slow('slow', () => {});
`;
const NEW = `test.slow('new and slow', () => { work(1); });\n`;

function ran(t, env = {}, args = []) {
  const dir = mkdtempSync(path.join(tmpdir(), 'part-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...rest) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...rest], { cwd: dir });
  writeFileSync(path.join(dir, 'a.test.mjs'), OLD);
  git('init', '-q', '-b', 'claude/talk-cad');
  git('add', '-A');
  git('commit', '-qm', 'before');
  writeFileSync(path.join(dir, 'a.test.mjs'), OLD + NEW);
  const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(NODE_TEST_CONTEXT|GITHUB_ACTIONS|PART|ALL)$/.test(name)));
  const { stdout } = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...args, 'a.test.mjs'], { cwd: dir, env: { ...clean, ...env }, encoding: 'utf8' });
  return [...stdout.matchAll(/^\s*ok \d+ - ([\w ]+?)( # SKIP.*)?$/gm)].filter((m) => !m[2]).map((m) => m[1]);
}

test('what is new always runs, the others for a few seconds, and the slow ones only on GitHub', (t) => {
  assert.deepEqual(ran(t, { ENGINE_SECONDS: '0.1' }), ['first', 'new and slow']);
  assert.deepEqual(ran(t), ['first', 'second', 'new and slow']);
});

test('GitHub runs all of them, and so does ALL=1', (t) => {
  const all = ['first', 'second', 'slow', 'new and slow'];
  assert.deepEqual(ran(t, { GITHUB_ACTIONS: 'true', ENGINE_SECONDS: '0.1' }), all);
  assert.deepEqual(ran(t, { ALL: '1', ENGINE_SECONDS: '0.1' }), all);
});

test('a test asked for by its name runs', (t) => {
  assert.deepEqual(ran(t, {}, ['--test-name-pattern=^slow$']), ['slow']);
});

test('every test file that uses the engine is kept short on this Mac', () => {
  const files = readdirSync(import.meta.dirname).filter((f) => f.endsWith('.test.js'));
  const long = files.filter((f) => {
    const text = readFileSync(path.join(import.meta.dirname, f), 'utf8');
    return /^import .* from '\.\/load-kernel\.js'/m.test(text) && /^import .*\btest\b.* from 'node:test'/m.test(text);
  });
  assert.deepEqual(long, [], "take test from './part.js' there, and test.slow for a test of more than a second: GitHub runs all of them");
});
