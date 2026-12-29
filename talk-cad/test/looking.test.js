// Showing the part without a word: sides are modelled as they come, then the
// shape is checked against all of them once.
import assert from 'node:assert/strict';
import { EXAMPLE } from '../src/example.js';
import { bench, openPage, test, until, wait } from './page.js';

openPage();

test('after the sides are in, the shape is compared once without being asked', async () => {
  bench.looks = [EXAMPLE[0].lines];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  const checks = () => bench.asked.filter((a) => /whether the model matches the real part/.test(a.prompt));
  for (let i = 0; i < 220 && !checks().length; i++) await wait(200);
  assert.equal(checks().length, 1);
  assert.ok(checks()[0].images >= 4, `${checks()[0].images} pictures: every side and the model`);
  const from = bench.asked.length;
  await wait(9000);
  assert.equal(bench.asked.length, from, 'then it waits for the person');
});
