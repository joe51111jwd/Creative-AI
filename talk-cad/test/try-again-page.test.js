// "Try again" said aloud does what the button does, while the button is there.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, steadyCamera, test, text, until, wait } from './page.js';

openPage(steadyCamera);
const refused = () => Object.assign(new Error('No.'), { code: 'refused' }); // not tried again by itself
const block = [{ say: 'A block.' }, { param: 'w', value: 77, source: 'said' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];
const isLook = (a) => /No new words: they/.test(a.prompt);
const askedFrom = async (from) => {
  for (let i = 0; i < 90 && bench.asked.length === from; i++) await wait(100);
  return bench.asked[from];
};

test('a look that failed is done again as a look, without those words', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('This is a flat block.');
  await dimsAre('77 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  bench.looks = [refused(), [{ say: 'There is a hole.' }]];
  await bench.page.evaluate(() => (window.side = 1));
  await bench.page.locator('#retry').waitFor();
  assert.ok(isLook(bench.asked.at(-1)));

  await bench.page.press('#what-to-say', 'Enter');
  assert.match(await text('#sayings'), /try again/);
  const from = bench.asked.length;
  await speak('Please try again.');
  const next = await askedFrom(from);
  assert.ok(next && isLook(next));
  assert.doesNotMatch(next.prompt, /try again/i);
  await until(() => document.querySelector('#said').textContent === 'There is a hole.' && document.querySelector('#problem').hidden);
});

test('with no problem on screen the words go to Claude', async () => {
  await idle();
  await wait(500);
  await bench.page.press('#what-to-say', 'Enter');
  assert.doesNotMatch(await text('#sayings'), /try again/);
  const from = bench.asked.length;
  await speak('try again');
  await askedFrom(from);
  assert.ok(bench.asked.slice(from).some((a) => /NEW words:\ntry again/.test(a.prompt)));
});
