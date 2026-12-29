// A name the person types is theirs: it is not wiped while they type, nor changed by a later answer.
import assert from 'node:assert/strict';
import { bench, gate, idle, openPage, speak, steps, test, until, wait } from './page.js';

openPage();
const box = () => bench.page.locator('#part-name');
const count = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
const said = (t) => until((w) => document.querySelector('#said').textContent === w, t);
const peg = (id, x) => ({ feature: { id, type: 'cylinder', d: 6, h: 6, at: [x, 0, 0], axis: 'Z' } });
const kept = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part);
async function sent(words, answer) {
  bench.answers = [answer];
  await speak(words);
  await said(answer.at(-1).say);
  await idle();
}

const isExample = () => bench.page.locator('#sample-tag').isVisible();
async function typeName(name) {
  await box().fill(name);
  await box().press('Tab');
}

test('on the first visit, focusing the box and leaving it keeps the example', async () => {
  await until(() => document.querySelectorAll('#steps li').length > 0);
  const before = await steps();
  await box().focus();
  await box().press('Tab');
  assert.equal(await isExample(), true);
  assert.equal(await steps(), before);
  assert.equal(await box().inputValue(), 'Shelf bracket');
  assert.equal(await bench.page.evaluate(() => localStorage.getItem('talk-cad')), null);
});

test('a name typed on the first visit begins their own part, also after a reload', async () => {
  await typeName('Coat hook');
  await count(0);
  assert.equal(await isExample(), false);
  // Without the undo steps, which would count as work too.
  await bench.page.evaluate(() => localStorage.removeItem('talk-cad-undo'));
  await bench.page.reload();
  await until(() => document.querySelector('#part-name').value === 'Coat hook');
  assert.equal(await isExample(), false);
  assert.equal(await steps(), 0);
});

test('a name typed while the example plays goes to the part that was there before', async () => {
  await bench.page.click('#example');
  await until(() => document.querySelector('#stage').dataset.mode === 'playing');
  assert.equal(await isExample(), true);
  await typeName('Towel hook');
  await until(() => document.querySelector('#stage').dataset.mode === 'idle');
  assert.equal(await isExample(), false);
  assert.equal(await box().inputValue(), 'Towel hook');
  assert.deepEqual([(await kept()).name, (await kept()).named], ['Towel hook', true]);
  await bench.page.click('#undo');
  assert.equal(await box().inputValue(), 'Coat hook');
});

test('a name typed before the first words stays when Claude sends another', async () => {
  await bench.page.evaluate(() => localStorage.clear());
  await bench.page.reload();
  await until(() => document.querySelector('#part-name').value === 'Shelf bracket' && document.querySelectorAll('#steps li').length > 0);
  await typeName('Coat hook');
  await bench.page.click('#talk');
  await until(() => document.querySelector('#stage').dataset.mode === 'talk' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  await sent('there is a peg on it', [{ rename: 'Peg' }, peg('peg', 0), { say: 'A peg.' }]);
  await count(1);
  assert.equal(await box().inputValue(), 'Coat hook');
  assert.deepEqual([(await kept()).name, (await kept()).named], ['Coat hook', true]);
  await bench.page.evaluate(() => localStorage.clear());
  await bench.page.reload();
  await until(() => document.querySelector('#part-name').value === 'Shelf bracket');
});

test('letters typed while an answer streams in stay', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  await sent('there is a knob on it', [{ rename: 'Knob' }, peg('knob', 0), { say: 'A knob.' }]);
  assert.equal(await box().inputValue(), 'Knob');
  const rest = gate();
  bench.answers = [[peg('a', 10), { wait: rest.opened }, peg('b', 20), { wait: 300 }, { rename: 'Row of pegs' }, { wait: 300 }, peg('c', 30), { say: 'Three pegs.' }]];
  await speak('there are three pegs beside it');
  await count(2);
  await box().fill('');
  await box().pressSequentially('Coat h');
  assert.equal(await steps(), 2, 'typed before the rest of the answer');
  rest.open();
  await count(4);
  await said('Three pegs.');
  await idle();
  assert.equal(await box().inputValue(), 'Coat h');
});

test('the finished name stays when Claude sends another', async () => {
  await box().pressSequentially('ook');
  await box().press('Tab');
  await sent('the top is flat', [{ rename: 'Peg board' }, { say: 'Flat.' }]);
  await wait(300);
  assert.equal(await box().inputValue(), 'Coat hook');
  assert.deepEqual([(await kept()).name, (await kept()).named], ['Coat hook', true]);
});

test('undo takes the typed name back with its mark, and redo brings both', async () => {
  await bench.page.click('#undo');
  assert.equal(await box().inputValue(), 'Row of pegs');
  assert.equal((await kept()).named, undefined);
  await bench.page.click('#redo');
  assert.equal(await box().inputValue(), 'Coat hook');
  assert.equal((await kept()).named, true);
});

test('leaving the box without a change shows the current name', async () => {
  await box().fill('');
  await box().press('Tab');
  assert.equal(await box().inputValue(), 'Coat hook');
});

test('a rename they ask for is taken', async () => {
  await box().focus();
  await sent('call it a bracket', [{ rename: 'Bracket' }, { say: 'A bracket.' }]);
  assert.equal(await box().inputValue(), 'Coat hook');
  await box().blur();
  assert.equal(await box().inputValue(), 'Bracket');
});

test('a new part starts without the mark', async () => {
  await bench.page.click('#new');
  await count(0);
  await sent('there is a rib on it', [{ rename: 'Rib' }, peg('rib', 0), { say: 'A rib.' }]);
  assert.equal(await box().inputValue(), 'Rib');
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []);
});
