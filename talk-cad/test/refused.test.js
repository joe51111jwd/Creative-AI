// A change of the person's own that a step cannot take is said where they look.
import assert from 'node:assert/strict';
import { EXAMPLE } from '../src/example.js';
import { applyLine, emptyPart } from '../src/model.js';
import { bench, dimsAre, idle, openPage, size, test, text, until } from './page.js';

openPage();
const WHOLE = ['60 mm', '40 mm', '35 mm'];
const said = (words) => until((w) => document.querySelector('#said').textContent === w, words);
const heading = (words) => until((w) => document.querySelector('#steps-box summary').textContent === w, words);
const pane = (words) => until((w) => document.querySelector('#engine').textContent === w, words);
const type = async (label, value, key = 'Enter') => {
  await size(label).fill(value);
  await size(label).press(key);
};
const NO_BODY = 'The L-shaped body cannot be built with that size. Undo takes it back.';
const EMPTY = 'Nothing can be built with these sizes.';

test('a size that works says nothing', async () => {
  await dimsAre(...WHOLE);
  await type('Overall width', '70');
  await dimsAre('70 mm', '40 mm', '35 mm');
  await heading('Steps');
  assert.equal(await text('#said'), '');
  await bench.page.click('#undo');
  await dimsAre(...WHOLE);
});

// Tab goes on to the next size, which asks for a build of its own.
for (const key of ['Enter', 'Tab']) {
  test(`a width of 0 and ${key} says what broke, and Undo brings it all back`, async () => {
    await type('Overall width', '0', key);
    await said(NO_BODY);
    await heading('Steps, 4 with a problem');
    await pane(EMPTY);
    await bench.page.click('#undo');
    await said('Took that back.');
    await heading('Steps');
    await pane('');
    await dimsAre(...WHOLE);
  });
}

test('a size that works again takes the sentence away', async () => {
  await type('Overall width', '0');
  await said(NO_BODY);
  await type('Overall width', '60');
  await dimsAre(...WHOLE);
  await said('');
  await heading('Steps');
});

test('a spoken size and a hidden step say so too', async () => {
  const { page } = bench;
  // Words to the example would start a new part, so this is their own.
  const part = emptyPart();
  for (const beat of EXAMPLE) for (const line of beat.lines) applyLine(part, line);
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await until(() => document.querySelector('#sample-tag').hidden);
  await dimsAre(...WHOLE);
  await page.fill('#words', 'corner radius 40 mm');
  await page.press('#words', 'Enter');
  await said('The rounded corners cannot be built with that size. Undo takes it back.');
  await heading('Steps, 1 with a problem');
  assert.equal(await text('#engine'), '', 'the rest is still there');
  await page.click('#undo');
  await heading('Steps');
  await page.click('#steps-box summary');
  await page.locator('#steps li').first().getByRole('button', { name: 'Hide' }).click();
  await until(() => /^The two bottom holes cannot be built/.test(document.querySelector('#said').textContent));
  await page.click('#undo');
  await dimsAre(...WHOLE);
});

test('a step Claude gets wrong is counted, not said', async () => {
  const { page } = bench;
  bench.answers = [[{ say: 'A peg.' }, { feature: { id: 'peg', label: 'Peg', type: 'extrude', depth: 0, shape: { kind: 'rect', w: 5, h: 5 } } }], [{ say: 'Left as it is.' }]];
  await page.fill('#words', 'There is a peg on top.');
  await page.press('#words', 'Enter');
  await heading('Steps, 1 with a problem');
  await said('Left as it is.');
  await idle();
  assert.equal(await text('#said'), 'Left as it is.');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
