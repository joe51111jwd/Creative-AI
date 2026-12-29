// Runs in every quick test, since any change can add a test file that keeps this Mac busy for minutes.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

test('every test file that uses the engine is kept short on this Mac', () => {
  const files = readdirSync(import.meta.dirname).filter((f) => f.endsWith('.test.js'));
  const long = files.filter((f) => {
    const text = readFileSync(path.join(import.meta.dirname, f), 'utf8');
    return /^import .* from '\.\/load-kernel\.js'/m.test(text) && /^import .*\btest\b.* from 'node:test'/m.test(text);
  });
  assert.deepEqual(long, [], "take test from './part.js' there, and test.slow for a test of more than a second: GitHub runs all of them");
});
