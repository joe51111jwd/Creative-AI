// How far a piece can go is changed by a sentence, without waiting for Claude.
import assert from 'node:assert/strict';
import { bench, gate, idle, openPage, test, text, until } from './page.js';

openPage();

const block = (id, more) => ({ id, type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 40 }, ...more });
const lid = { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 100 };
const drawer = { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '-Y', min: 0, max: 100, now: 30 };
const part = {
  name: 'Case', params: {}, notes: [], joints: [lid, drawer],
  features: [block('box'), block('cover', { group: 'lid', at: [0, 0, 20] }), block('tray', { group: 'drawer', at: [0, 0, -20] })],
};
const tell = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
// The largest value and the present one of both sliders.
const sliders = () => bench.page.locator('#joints input').evaluateAll((all) => all.map((i) => [Number(i.max), Number(i.value)]));
const slidersAre = (...want) => until((w) => JSON.stringify([...document.querySelectorAll('#joints input')].map((i) => [Number(i.max), Number(i.value)])) === w, JSON.stringify(want))
  .catch(async () => assert.deepEqual(await sliders(), want));
const START = [[110, 100], [100, 30]];

test('each sentence sets the end at once, brings the piece back inside, and is one undo step', async () => {
  await until(() => !document.querySelector('#engine').textContent);
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await slidersAre(...START);
  const asked = bench.asked.length;
  for (const [words, want, said] of [
    ['the lid only opens 90 degrees', [[90, 90], [100, 30]], /^The lid now stops at 90/],
    ['the lid opens to 120 degrees at most', [[120, 100], [100, 30]], /^The lid now stops at 120/],
    ['the lid should open up to 120 degrees', [[120, 100], [100, 30]], /^The lid now stops at 120/],
    ['limit the lid to 90 degrees', [[90, 90], [100, 30]], /^The lid now stops at 90/],
    ['the drawer slides out 60 mm at most', [[110, 100], [60, 30]], /^The drawer now stops at 60 mm/],
    ['make the lid open to 180 degrees', [[180, 100], [100, 30]], /^The lid now stops at 180/],
    ['the lid should open all the way to 180 degrees', [[180, 100], [100, 30]], /^The lid now stops at 180/],
    ['let the drawer slide out 120 mm', [[110, 100], [120, 30]], /^The drawer now stops at 120 mm/],
  ]) {
    await tell(words);
    await slidersAre(...want);
    assert.match(await text('#said'), said, words);
    await bench.page.click('#undo');
    await slidersAre(...START);
  }
  await tell('the lid only opens 110 degrees');
  assert.match(await text('#said'), /^The lid already stops at 110/);
  await tell('open the lid to 45 degrees');
  await slidersAre([110, 45], [100, 30]);
  await bench.page.click('#undo');
  await slidersAre(...START);
  assert.equal(bench.asked.length, asked);
});

test('an answer that was under way does not overwrite the new end', async () => {
  const held = gate();
  bench.answers.push([{ say: 'The lid gets a new pivot.' }, { wait: held.opened }, { joint: { ...lid, at: [0, 20, 19] } }, { note: 'The pivot sits lower.' }]);
  await tell('the pivot of the lid sits a little lower');
  await until(() => document.querySelector('#said').textContent === 'The lid gets a new pivot.');
  await tell('the lid only opens 90 degrees');
  await slidersAre([90, 90], [100, 30]);
  held.open();
  await until(() => /sits lower/.test(document.querySelector('#notes').textContent));
  await idle();
  assert.deepEqual(await sliders(), [[90, 90], [100, 30]]);
  assert.deepEqual(bench.errors, []);
});
