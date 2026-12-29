// While Claude is busy, the page says with what: the words, the pictures, or a check of either.
import assert from 'node:assert/strict';
import { bench, gate, idle, openPage, test, text, until } from './page.js';

openPage();

const said = (words) => until((w) => document.querySelector('#said').textContent === w, words);
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
const box = [{ say: 'A box.' }, { feature: { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 80, h: 50 } } }];

// Holds the answer back until the page has said what it is busy with, and gives what stands there after it.
async function during(answers, begin, working, lines = []) {
  const { opened, open } = gate();
  answers.push([{ wait: opened }, ...lines]);
  await begin();
  await said(working);
  open();
  await idle();
  return text('#said');
}

test('a part made from words is worked out, and words overtake that with a text of their own', async () => {
  const sketch = gate();
  const details = gate();
  const words = gate();
  bench.answers = [[{ wait: sketch.opened }, ...box.slice(1)], [{ wait: details.opened }], [{ wait: words.opened }, { say: 'Red it is.' }]];
  await type('make me a box');
  await said('Working out the shape');
  sketch.open();
  await said('Working out the details');
  await type('it will be painted red');
  await said('Working on what you said');
  words.open();
  await said('Red it is.');
  details.open();
  await idle();
  await until(() => document.querySelector('#rough-tag').hidden);
});

test('a typed change and a check of that part say so, and leave nothing behind', async () => {
  assert.equal(await during(bench.answers, () => type('make it look friendlier'), 'Working on what you said'), '');
  assert.equal(await during(bench.answers, () => type('check it'), 'Checking the design'), '');
  assert.equal(await during(bench.answers, () => type('check it'), 'Checking the design', [{ say: 'It holds up.' }]), 'It holds up.');
});

test('with a photo it works in the pictures and compares with them', async () => {
  const photo = () => bench.page.setInputFiles('#photo', 'example/1.jpg');
  assert.equal(await during(bench.looks, photo, 'Working in the pictures'), '');
  assert.equal(await during(bench.answers, () => bench.page.click('#compare'), 'Comparing with the pictures'), '');
  assert.equal(await during(bench.answers, () => type('it is made of steel'), 'Working on what you said'), '');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
