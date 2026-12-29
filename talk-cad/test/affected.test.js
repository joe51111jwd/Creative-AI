import { test } from 'node:test';
import assert from 'node:assert/strict';
import { affected, readProject } from '../scripts/affected.mjs';

const project = readProject(new URL('..', import.meta.url).pathname);
const every = affected([], project);

test('a change runs the tests that can reach it, also through other files', () => {
  assert.ok(affected(['src/kernel.js'], project).includes('test/kernel.test.js'));
  assert.ok(affected(['src/model.js'], project).includes('test/kernel.test.js'));
  assert.deepEqual(affected(['test/side.test.js'], project), ['test/side.test.js']);
});

test('a change to the page leaves the CAD engine tests out', () => {
  assert.ok(!affected(['src/app.js', 'src/style.css', 'README.md'], project).includes('test/kernel.test.js'));
  assert.ok(!affected(['src/camera.js'], project).includes('test/kernel.test.js'));
});

test('page tests are never among them', () => {
  assert.ok(every.length > 5);
  for (const file of ['test/live.test.js', 'test/update.test.js']) assert.ok(!every.includes(file), file);
  assert.deepEqual(affected(['test/live.test.js'], project), []);
});

test('a change to a note runs the tests that read it, and no others', () => {
  for (const file of ['README.md', 'RECORDINGS.md']) {
    const tests = affected([file], project);
    assert.ok(tests.includes('test/readme.test.js'), file);
    assert.ok(!tests.includes('test/kernel.test.js'), file);
  }
  assert.deepEqual(affected(['docs/unread.md'], project), []);
});

test('everything runs when it is not clear what a change touches', () => {
  for (const file of ['package.json', 'example/part.step', 'src/deleted.js']) assert.deepEqual(affected([file, 'src/camera.js'], project), every, file);
});
