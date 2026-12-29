// The page asks once whether a body is really hollow, when no picture and no word shows its inside.
import assert from 'node:assert/strict';
import { bench, idle, openPage, test, text, until } from './page.js';

openPage();

const QUESTION = 'I made the body hollow without seeing inside. Is it hollow, or solid?';
const shape = { kind: 'rect', w: 60, h: 40 };
const solid = { feature: { id: 'body', type: 'extrude', depth: 20, shape } };
const hollow = { feature: { ...solid.feature, hollow: { t: 2, open: ['-Z'] } } };
const seen = (side, open = false) => ({ seen: [{ picture: 1, side, open, pieces: ['body'], sure: true }] });
const said = (want) => until((t) => document.querySelector('#said').textContent === t, want);
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}
async function answered(want) {
  await said(want);
  await idle();
}
let photo = 0;
async function show(...lines) {
  const done = `Photo ${++photo} is in.`;
  bench.looks = [[{ say: done }, ...lines]];
  await bench.page.setInputFiles('#photo', `example/${(photo % 4) + 1}.jpg`);
  await answered(done);
}
async function tell(words, ...lines) {
  const done = `Answer to "${words}".`;
  bench.answers = [[{ say: done }, ...lines]];
  await type(words);
  await answered(done);
}
const newPart = () => bench.page.click('#new');
const asks = () => text('#ask-text');

test('outside pictures and a hollow body bring the question, and a look that asks nothing leaves it', async () => {
  await show(seen('top'), hollow);
  assert.equal(await asks(), QUESTION);
  await show(seen('front'), { param: 'w', value: 60, source: 'guess' });
  assert.equal(await asks(), QUESTION);
});

test('"it\'s solid" goes to Claude with the question, which goes with the hollow and does not come again', async () => {
  await tell("it's solid", solid);
  assert.ok(bench.asked.at(-1).prompt.includes(`The page itself now asks them: ${QUESTION}`));
  assert.match(bench.asked.at(-1).prompt, /NEW words:\n.*it's solid/);
  assert.equal(await asks(), '');
  await show(seen('back'), hollow);
  assert.equal(await asks(), '', 'once for each part');
});

test('a question of Claude itself comes first, and a picture of the inside takes the question away', async () => {
  await newPart();
  await show(seen('top'), hollow, { ask: 'How long is it?' });
  assert.equal(await asks(), 'How long is it?');
  await show(seen('front'));
  assert.equal(await asks(), QUESTION);
  await show(seen('inside'));
  assert.equal(await asks(), '');
});

test('it is not asked when a picture or a word shows the inside, nor in a design', async () => {
  await newPart();
  await show(seen('top', true), hollow);
  assert.equal(await asks(), '', 'open');
  await newPart();
  await show(seen('top'), solid);
  await tell('it is hollow', hollow);
  assert.equal(await asks(), '', 'said');
  await newPart();
  bench.answers = [[{ say: 'A sketch.' }, hollow], [{ say: 'Designed.' }, hollow]];
  await type('Design a door stop.');
  await answered('Designed.');
  assert.equal(await asks(), '', 'a design');
  assert.deepEqual(bench.errors, []);
});
