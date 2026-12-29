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
    await said('Overall width is back to 60 mm.');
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
  // The same bracket as a part of their own, which stays whatever they say.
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

test('Enter on a guess that is right confirms it, and leaving the box does not', async () => {
  const { page } = bench;
  const part = emptyPart();
  for (const beat of EXAMPLE) for (const line of beat.lines) applyLine(part, line);
  part.params.back_up.value = 20.123456;
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  const box = size('Back hole height');
  const from = (words) => until((w) => document.querySelector('#size-back_up').parentNode.querySelector('.from').textContent === w, words);
  const left = (words) => until((w) => document.querySelector('#guess-count').textContent === w, words);
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.params.back_up);
  await until(() => document.querySelector('#size-back_up').value.startsWith('20.1'));
  await left('2 still guesses');
  const shown = await box.inputValue();
  assert.equal(await box.getAttribute('title'), 'Press Enter if this is right');

  for (const leave of [() => box.press('Tab'), () => box.press('Escape'), () => page.click('#guess-count')]) {
    await box.focus();
    await leave();
    await until(() => document.activeElement.id !== 'size-back_up');
    await from('guess');
    await left('2 still guesses');
  }

  await box.press('Enter');
  await from('typed');
  await left('1 still a guess');
  assert.equal(await box.inputValue(), shown);
  assert.equal(await box.getAttribute('title'), '');
  const { value, unit, source } = await kept();
  assert.deepEqual({ value, unit, source }, { value: 20.123456, unit: 'mm', source: 'typed' });
  await dimsAre(...WHOLE);

  await box.press('Enter'); // no longer a guess, so there is nothing more to undo
  await page.click('#undo');
  await from('guess');
  await left('2 still guesses');

  await type('Back hole height', '21');
  await from('typed');
  await page.click('#undo');
  await from('guess');
  assert.equal(await box.inputValue(), shown);
});

test("That's right beside a guess confirms it, and only a guess has the button", async () => {
  const { page } = bench;
  const part = emptyPart();
  for (const beat of EXAMPLE) for (const line of beat.lines) applyLine(part, line);
  part.params.back_up.value = 20.123456;
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  const left = (words) => until((w) => document.querySelector('#guess-count').textContent === w, words);
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.params.back_up);
  const right = page.getByRole('button', { name: "That's right: Back hole height", exact: true });
  const from = page.locator('#sizes li', { has: page.locator('#size-back_up') }).locator('.from');
  const buttons = () => page.locator('#sizes .right:visible').count();
  await until(() => document.querySelector('#size-back_up').value.startsWith('20.1'));
  await left('2 still guesses');
  assert.equal(await buttons(), 2);
  assert.notEqual(part.params.width.source, 'guess');
  assert.equal(await page.getByRole('button', { name: `That's right: ${part.params.width.label}` }).count(), 0);
  assert.ok((await right.boundingBox()).height >= 44);

  await right.click();
  await left('1 still a guess');
  assert.equal(await from.textContent(), 'typed');
  assert.equal(await right.count(), 0);
  const { value, unit, source } = await kept();
  assert.deepEqual({ value, unit, source }, { value: 20.123456, unit: 'mm', source: 'typed' });

  await page.click('#undo');
  await left('2 still guesses');
  assert.equal(await from.textContent(), 'guess');
  assert.equal(await buttons(), 2);

  await size('Back hole height').fill('tall');
  await size('Back hole height').press('Tab');
  await until(() => document.querySelector('#size-back_up').getAttribute('aria-invalid') === 'true');
  assert.equal(await right.count(), 0, 'the box does not show the size it would confirm');
  await size('Back hole height').press('Escape');
  await right.waitFor();
});

test('saying that a guess is right confirms it on the spot, and Undo makes it a guess again', async () => {
  const { page } = bench;
  const part = emptyPart();
  for (const beat of EXAMPLE) for (const line of beat.lines) applyLine(part, line);
  part.params.wall.label = 'Wall thickness';
  part.params.wall.source = 'guess';
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  const from = (words) => until((w) => document.querySelector('#sizes li:has(#size-wall) .from')?.textContent === w, words);
  await from('guess');
  await idle();
  await page.waitForTimeout(1500); // what follows the opening by itself
  const asked = bench.asked.length;
  await page.fill('#words', 'the wall thickness is right');
  await page.press('#words', 'Enter');
  await from('you said');
  await said(`Wall thickness is ${part.params.wall.value} mm.`);
  await page.waitForTimeout(1500); // longer than it waits before asking about words
  assert.equal(bench.asked.length, asked);
  await page.click('#undo');
  await from('guess');
});

test('saying that all the sizes are right confirms every guess on the spot, and one Undo brings them all back', async () => {
  const { page } = bench;
  const part = emptyPart();
  for (const beat of EXAMPLE) for (const line of beat.lines) applyLine(part, line);
  const sizes = Object.values(part.params);
  for (const p of sizes) p.source = 'guess';
  assert.ok(sizes.length > 3, 'enough to be counted, not listed');
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  const guesses = (n) => until((n) => [...document.querySelectorAll('#sizes li .from')].filter((from) => from.textContent === 'guess').length === n, n);
  await guesses(sizes.length);
  await idle();
  await page.waitForTimeout(1500); // what follows the opening by itself
  const asked = bench.asked.length;
  await page.fill('#words', 'all the sizes are right');
  await page.press('#words', 'Enter');
  await guesses(0);
  await said(`${sizes.length} guessed sizes confirmed.`);
  await page.waitForTimeout(1500); // longer than it waits before asking about words
  assert.equal(bench.asked.length, asked);
  await page.click('#undo');
  await guesses(sizes.length);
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
