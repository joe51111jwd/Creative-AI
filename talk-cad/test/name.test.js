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
