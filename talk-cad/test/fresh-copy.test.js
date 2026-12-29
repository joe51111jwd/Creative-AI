// What someone meets on a fresh copy, before the page tests' browser is there.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const empty = () => mkdtempSync(path.join(tmpdir(), 'talk-cad-fresh-'));

test('without their browser the page tests say how to get it', () => {
  const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: empty() };
  delete env.NODE_TEST_CONTEXT; // or the inner run reports to this one instead of printing
  const run = spawnSync(process.execPath, ['--test', 'test/version.test.js'], { env, encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stdout, /npx playwright install chromium/);
});

test('starting the app for the first time downloads no test browser', () => {
  const dir = empty();
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  copyFileSync('start.command', path.join(dir, 'start.command'));
  writeFileSync(path.join(bin, 'npm'), '#!/bin/bash\necho "$1 skip=$PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD" >> npm.log\n', { mode: 0o755 });
  writeFileSync(path.join(bin, 'node'), '#!/bin/bash\n[ "$1" = -p ] && echo 22\nexit 0\n', { mode: 0o755 });
  spawnSync('/bin/bash', [path.join(dir, 'start.command')], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  assert.match(readFileSync(path.join(dir, 'npm.log'), 'utf8'), /^install skip=1$/m);
});
