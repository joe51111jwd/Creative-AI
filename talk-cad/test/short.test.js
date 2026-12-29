// Runs in every quick test, since any change can add a test file that keeps this Mac busy for minutes, or a name that is taken.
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

test('no function takes the name of something its file imports, which would then be called instead', () => {
  const root = path.join(import.meta.dirname, '..');
  const files = ['src', 'scripts'].flatMap((dir) => readdirSync(path.join(root, dir)).filter((f) => /\.m?js$/.test(f)).map((f) => path.join(dir, f)));
  const taken = files.flatMap((f) => {
    const text = readFileSync(path.join(root, f), 'utf8');
    const imported = new Set([...text.matchAll(/^import \{([^}]*)\}/gm)].flatMap(([, names]) => names.split(',').map((name) => name.trim().split(' as ').at(-1))));
    return [...text.matchAll(/\bfunction\*? ([\w$]+)\(/g)].filter(([, name]) => imported.has(name)).map(([, name]) => `${f}: ${name}`);
  });
  assert.deepEqual(taken, []);
});
