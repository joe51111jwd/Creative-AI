// Pictures without the part: Claude says which they are, and those sides go.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const block = [{ say: 'A rough block.' }, { param: 'w', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];
const turnTo = (side) => bench.page.evaluate((n) => (window.side = n), side);
const kept = () => bench.page.locator('#views button').count();
const keeps = (count) => until((n) => document.querySelectorAll('#views button').length === n, count);
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt));
const pictures = (request) => request.prompt.split('---- PICTURES ----')[1].split('---- NOW ----')[0];
async function nextLook(from) {
  for (let i = 0; i < 200 && looks().length === from; i++) await wait(50);
  assert.equal(looks().length, from + 1);
  return looks().at(-1);
}

test('a side without the part leaves the row, and numbers that are no side are ignored', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await keeps(1);
  await speak('It is a small flat block.');
  await until(() => document.querySelectorAll('#steps li').length === 1 && document.querySelector('#rough-tag').hidden);
  await idle();
  const from = looks().length;
  bench.looks = [[{ wait: 1000 }, { say: 'Only you in view.' }, { empty: [2, 99, 0, 1] }]];
  await turnTo(1);
  await keeps(2);
  assert.match(pictures(await nextLook(from)), /1\. The camera right now\.\n2\. MODEL/);
  await keeps(1);
  await idle();
});

test('it stays out of the next request, and is not kept again', async () => {
  await turnTo(0);
  await wait(1500);
  await turnTo(1);
  await wait(2000);
  assert.equal(await kept(), 1);
  await turnTo(0);
  await wait(1500);
  await bench.page.click('#compare');
  for (let i = 0; i < 100 && !/whether the model matches/.test(bench.asked.at(-1).prompt); i++) await wait(50);
  assert.match(bench.asked.at(-1).prompt, /whether the model matches/);
  assert.doesNotMatch(pictures(bench.asked.at(-1)), /Another side/, 'a check is sent every kept side');
  await idle();
});

test('it also goes when words overtook the answer that says so', async () => {
  const from = looks().length;
  bench.looks = [[{ wait: 3000 }, { say: 'Only you in view.' }, { empty: [1] }]];
  bench.answers = [[{ say: 'Noted.' }]];
  await turnTo(2);
  await keeps(2);
  await nextLook(from);
  await speak('that corner is a bit rounder');
  await until(() => document.querySelector('#said').textContent === 'Noted.');
  assert.equal(await kept(), 2, 'the look is still being answered');
  await keeps(1);
});

test('a new part starts without what was dropped', async () => {
  await idle();
  await speak('new part');
  await keeps(0);
  await turnTo(0);
  await keeps(1);
  await turnTo(1);
  await keeps(2);
  assert.deepEqual(bench.errors, []);
});
