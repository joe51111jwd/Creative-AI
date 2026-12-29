// Someone who only adds photos gets the model compared with them, without pressing Compare.
import assert from 'node:assert/strict';
import { bench, idle, openPage, steps, test, until, wait } from './page.js';

openPage();

const CHECK = 5500; // longer than a check waits after an answer
const AGAIN = 13500; // and longer than it waits after a look or a check that came by itself
const photos = (...sides) => bench.page.setInputFiles('#photo', sides.map((i) => `example/${i}.jpg`));
const peg = (i) => ({ feature: { id: `peg${i}`, type: 'cylinder', d: 6, h: 6, at: [i * 4, 0, 0], axis: 'Z' } });
const pegs = (from, to) => Array.from({ length: to - from }, (_, i) => peg(from + i));
const checks = () => bench.asked.filter((a) => /whether the model matches the real part/.test(a.prompt)).length;
const stepsAre = (count) => until((n) => document.querySelectorAll('#steps li').length === n, count);
const checksAre = async (count) => {
  for (let i = 0; i < 400 && checks() < count; i++) await wait(50);
  assert.equal(checks(), count);
};
const openPart = async () => {
  const part = { name: 'Peg', params: {}, features: [peg(0).feature], joints: [], notes: [] };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await stepsAre(1);
};

test('four photos and a model of eight steps are compared once', async () => {
  bench.looks = [[{ say: 'Eight pegs.' }, ...pegs(0, 8)]];
  await photos(1, 2, 3, 4);
  await stepsAre(8);
  await checksAre(1);
  await idle();
  await wait(AGAIN);
  assert.equal(checks(), 1);
  assert.equal(bench.asked.length, 2, 'the look and the check');
});

test('a later photo that changes the model brings one more, and one that changes nothing none', async () => {
  bench.looks = [[{ say: 'One more peg.' }, peg(8)]];
  await photos(2);
  await stepsAre(9);
  await checksAre(2);
  await idle();
  await photos(3);
  await until(() => document.querySelector('#said').textContent === 'Nothing new.');
  await idle();
  await wait(AGAIN);
  assert.equal(checks(), 2);
});

test('two photos are too few to compare with', async () => {
  await openPart();
  bench.looks = [[{ say: 'More pegs.' }, ...pegs(1, 8)]];
  await photos(1, 2);
  await stepsAre(8);
  await idle();
  await wait(CHECK);
  assert.equal(checks(), 2);
});

test('none starts after "Back to start"', async () => {
  await openPart();
  bench.looks = [[{ say: 'More pegs.' }, ...pegs(1, 8)]];
  await photos(1, 2, 3, 4);
  await stepsAre(8);
  await idle();
  await bench.page.click('#stop');
  await wait(CHECK);
  assert.equal(checks(), 2);
  assert.equal(await steps(), 8);
});

test('none starts after a failed request', async () => {
  await openPart();
  bench.looks = [[...pegs(1, 8), new Error('it broke')]];
  await photos(1, 2, 3, 4);
  await until(() => !document.querySelector('#retry').hidden);
  await wait(CHECK);
  assert.equal(checks(), 2);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
