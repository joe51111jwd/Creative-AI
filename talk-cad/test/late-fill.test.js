// The first full version of a part that is still being worked out from the pictures when words change its rough sketch.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, gate, idle, openPage, speak, steadyCamera, steps, test, until, wait } from './page.js';

openPage(`(${steadyCamera})()`);
const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const box = (id, w, x = 0) => ({ feature: { id, type: 'extrude', depth: 10, at: [x, 0, 0], shape: { kind: 'rect', w, h: 20 } } });
const sketch = [{ say: 'Three blocks.' }, box('one', 30), box('two', 30, 30), box('three', 30, 60)];
const hole = { feature: { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 5 } };
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const roughTag = () => bench.page.locator('#rough-tag').isVisible();

// A sketch of three blocks, with a fill under way that finds a hole once `pictures` is opened, and then words that are answered with `answer`.
async function wordsDuringFill(pictures, ...answers) {
  bench.answers = [sketch, ...answers];
  bench.looks = [[{ wait: pictures.opened }, { say: 'There is a hole.' }, box('one', 32), hole]];
  const from = looks();
  await speak('It is a row of three blocks.');
  await dimsAre('90 mm', '20 mm', '10 mm');
  for (let i = 0; i < 100 && looks() === from; i++) await wait(50);
  assert.equal(looks(), from + 1);
  await speak('Out to where my finger is.');
}

test('a fill that lands after words have redesigned the sketch is dropped', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  const pictures = gate();
  await wordsDuringFill(pictures, [{ say: 'One long bar with a post.' }, box('one', 120), { remove: 'two' }, { remove: 'three' }, box('post', 10, 65)]);
  await dimsAre('130 mm', '20 mm', '10 mm');
  await idle();
  assert.ok(await roughTag(), 'the fill is still awaited');
  const asked = bench.asked.length;

  pictures.open();
  await until(() => document.querySelector('#rough-tag').hidden);
  await wait(3000); // longer than it waits before asking about words or pictures
  await dimsAre('130 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 2);
  assert.equal(bench.asked.length, asked, 'nothing is asked again');
  const all = events();
  const fill = all.findLast((e) => e.type === 'request' && e.task === 'fill');
  assert.deepEqual(all.filter((e) => e.type === 'dropped').map((e) => [e.cause, e.task, e.why]), [[fill.id, 'fill', 'words have redesigned the sketch since']]);
  assert.ok(!all.some((e) => e.type === 'landed' && e.cause === fill.id));

  await bench.page.click('#undo');
  await dimsAre('90 mm', '20 mm', '10 mm'); // the words are still the last step to undo
});

test('a fill still lands after words that changed one step of three', async () => {
  await speak('new part');
  await until(() => !document.querySelectorAll('#steps li').length);
  const pictures = gate();
  const longer = [{ say: 'The last one is longer.' }, box('three', 50, 70)];
  await wordsDuringFill(pictures, longer, longer);
  await dimsAre('110 mm', '20 mm', '10 mm');
  await idle();
  pictures.open();
  await until(() => document.querySelectorAll('#steps li').length === 4 && document.querySelector('#rough-tag').hidden);
  await dimsAre('111 mm', '20 mm', '10 mm'); // the wider first block of the fill, and the longer last one of the words
  assert.equal(events().filter((e) => e.type === 'dropped').length, 1, 'only the one before');
  assert.deepEqual(bench.errors, []);
});
