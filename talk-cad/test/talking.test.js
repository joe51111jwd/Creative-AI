import assert from 'node:assert/strict';
import { EXAMPLE } from '../src/example.js';
import { bench, dimsAre, idle, openPage, size, speak, steps, test, text, until, wait } from './page.js';

openPage();
const spoken = (from = 0) => bench.asked.slice(from).filter((a) => /NEW words/.test(a.prompt));

test('the camera and mic start, and the example makes way', async () => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(bench.asked.length, 0, 'nothing is sent to Claude before the person starts');
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
  assert.match(await text('#ask'), /Hold the part up/);
});

test('words and pictures become a model while they talk', async () => {
  bench.answers = [EXAMPLE[0].lines];
  await speak(EXAMPLE[0].said);
  await dimsAre('60 mm', '40 mm', '45 mm');
  assert.match(spoken().at(-1).prompt, /NEW words:\nOkay, this is a bracket/);
  assert.ok(spoken().at(-1).images >= 1, 'the camera picture goes along');
  await until(() => /Stand the ruler/.test(document.querySelector('#ask').textContent));
  assert.match(await text('#guess-count'), /2 still guesses/);
});

test('a bare number answers the question without asking Claude', async () => {
  const from = bench.asked.length;
  await idle();
  await speak('Thirty-five millimeters.');
  await dimsAre('60 mm', '40 mm', '35 mm');
  await speak('Make the metal thickness four millimeters');
  await until(() => document.querySelector('#guess-count').textContent === '');
  assert.equal(await size('Metal thickness').inputValue(), '4 mm');
  assert.equal(spoken(from).length, 0);
});

test('what is said during an answer is sent in the next one', async () => {
  bench.answers = [EXAMPLE[2].lines, EXAMPLE[3].lines];
  await speak(EXAMPLE[2].said);
  await until(() => document.querySelectorAll('#steps li').length > 1);
  await speak(EXAMPLE[3].said);
  await until(() => document.querySelectorAll('#steps li').length === 4);
  assert.match(spoken().at(-1).prompt, /NEW words:\nThe outside corners/);
  assert.equal(await bench.page.locator('#steps em').count(), 0, 'every step built');
});

test('spoken undo and redo', async () => {
  await idle();
  await speak('Undo that.');
  await until(() => document.querySelectorAll('#steps li').length === 3);
  await speak('Put it back');
  await until(() => document.querySelectorAll('#steps li').length === 4);
});

test('a step the kernel cannot build is sent back once', async () => {
  const from = bench.asked.length;
  bench.answers = [
    [{ say: 'Rounding more.' }, { feature: { id: 'big_round', type: 'fillet', r: 90, edges: { dir: 'X' } } }],
    [{ remove: 'big_round' }],
  ];
  await speak('round the long edges a lot more');
  await until(() => /Rounding more/.test(document.querySelector('#said').textContent));
  await idle();
  assert.equal(await steps(), 4);
  const repairs = bench.asked.slice(from).filter((a) => /could not build/.test(a.prompt));
  assert.equal(repairs.length, 1);
  assert.match(repairs[0].prompt, /error in "big_round"/);
});

test('a dropped connection keeps the words and offers another try', async () => {
  bench.answers = [new Error('gone'), [{ say: 'Added a rib.' }, { note: 'rib added' }]];
  await speak('there is a rib in the corner');
  await bench.page.click('#retry');
  await until(() => document.querySelector('#said').textContent === 'Added a rib.');
  assert.match(spoken().at(-1).prompt, /NEW words:\nthere is a rib in the corner/);
});

test('a refusal leaves the part untouched', async () => {
  await idle();
  bench.answers = [[{ feature: { id: 'oops', type: 'sphere', at: [0, 0, 60], d: 9 } }, { stop: 'I will not model that.' }]];
  await bench.page.fill('#words', 'something it must not model');
  await bench.page.click('#type button');
  await until(() => document.querySelector('#said').textContent === 'I will not model that.');
  assert.equal(await steps(), 4);
});

test('showing sides without a word gets them modelled', async () => {
  await idle();
  await bench.page.click('#new');
  const from = bench.asked.length;
  for (let i = 0; i < 80 && bench.asked.length === from; i++) await wait(200);
  assert.match(bench.asked[from]?.prompt ?? '', /No new words: they are showing you the part/);
  assert.ok(bench.asked[from].images >= 1);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/ERR_INCOMPLETE_CHUNKED|status of 502|fonts\./.test(e)), []));
