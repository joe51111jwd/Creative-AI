// Claude goes silent in the middle of a session: the page says so, keeps what
// was said, and the next sentence carries on from there.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, steadyCamera, steps, test, text, until, wait } from './page.js';

openPage(steadyCamera);
const slow = () => Object.assign(new Error('Claude printed nothing for 30 seconds'), { code: 'slow' });
const block = [{ say: 'A block.' }, { param: 'w', value: 77, source: 'said' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
async function show(side) {
  const kept = await bench.page.locator('#views button').count();
  await bench.page.evaluate((n) => (window.side = n), side);
  await until((n) => document.querySelectorAll('#views button').length > n, kept);
}
async function looked(count) {
  for (let i = 0; i < 90 && looks() < count; i++) await wait(100);
  assert.equal(looks(), count);
}

test('an answer that never comes is reported, and the page is free again', async () => {
  bench.answers = [[{ wait: 1000 }, slow()], block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('This is a flat block.');
  await bench.page.locator('#retry').waitFor();
  assert.equal(await text('#problem span'), 'Claude did not answer. Trying again.');
  await idle();
});

test('the next sentence sends both, and the part is built', async () => {
  const from = bench.asked.length;
  await speak('It is seventy seven long.');
  await dimsAre('77 mm', '20 mm', '10 mm');
  assert.match(bench.asked[from].prompt, /NEW words:\nThis is a flat block\.\nIt is seventy seven long\./);
  assert.equal(await bench.page.locator('#problem').isVisible(), false);
  await wait(3500); // longer than the wait those words cut short
  assert.equal(bench.asked.filter((a) => /NEW words:\nThis is a flat block/.test(a.prompt)).length, 2, 'the one that failed, and one with both');
});

test('a look that words have overtaken is dropped without a warning, and the next one still comes', async () => {
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  const from = looks();
  bench.looks = [[{ wait: 4000 }, slow()], [{ say: 'There is a hole.' }, { feature: { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 5 } }]];
  bench.answers = [[{ say: 'Noted, the back.' }]];
  await show(1);
  await looked(from + 1);
  await speak('That is more the back.');
  await until(() => document.querySelector('#said').textContent === 'Noted, the back.');
  await looked(from + 2);
  await until(() => document.querySelectorAll('#steps li').length === 2);
  assert.equal(await steps(), 2);
  assert.equal(await bench.page.locator('#problem').isVisible(), false);
});
