import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, text, until, wait } from './page.js';

openPage();
const spoken = () => bench.asked.filter((a) => /NEW words/.test(a.prompt));
const count = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
const cylinder = (id, x) => ({ feature: { id, type: 'cylinder', d: 6, h: 6, at: [x, 0, 0], axis: 'Z' } });
// What the prompt of the next request says was taken or put back.
const told = async (words, answer) => {
  bench.answers = [answer];
  await speak(words);
  await until((t) => document.querySelector('#said').textContent === t, answer[0].say);
  await idle();
  return spoken().at(-1).prompt.split('\n').filter((l) => /^Person: .*(took back|put that change)/.test(l));
};
const tookPeg = 'Person: I took back the last change (steps: peg). Do not make it again unless I ask.';

test('the next request names the step that was taken back, and the undo asks nothing', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  await told('there is a knob on it', [{ say: 'A knob.' }, cylinder('knob', 0)]);
  assert.deepEqual(await told('there is a peg on it', [{ say: 'A peg.' }, cylinder('peg', 4)]), []);
  await count(2);
  const asked = spoken().length;
  await speak('Undo that.');
  await count(1);
  await wait(2000);
  assert.equal(spoken().length, asked);
  assert.deepEqual(await told('the side is flat', [{ say: 'Plain.' }]), [tookPeg]);
  assert.match(spoken().at(-1).prompt, /NEW words:\nthe side is flat\n/);
});

test('a redo says so, and undos in a row share one line', async () => {
  await speak('Put it back');
  await count(2);
  const back = [tookPeg, 'Person: I put that change back.'];
  assert.deepEqual(await told('the top is flat', [{ say: 'Kept.' }]), back);
  await speak('Undo that.');
  await count(1);
  await speak('Undo that.');
  await count(0);
  assert.deepEqual(await told('the back is flat', [{ say: 'Again.' }]), [...back, 'Person: I took back the last 2 changes (steps: peg, knob). Do not make them again unless I ask.']);
});

test('undoing "New part" is not told as a change taken back', async () => {
  await told('there is a rib on it', [{ say: 'A rib.' }, cylinder('rib', 0)]);
  await count(1);
  await bench.page.click('#new');
  await count(0);
  await bench.page.click('#undo');
  await count(1);
  assert.deepEqual(await told('the front is flat', [{ say: 'Fine.' }]), []);
});

test('the first real length scales the guessed sizes along, and one undo takes it all back', async () => {
  await bench.page.click('#new');
  await count(0);
  const guess = (param, value, label) => ({ param, value, unit: 'mm', source: 'guess', label });
  await told('there is a plate', [
    { say: 'A plate.' }, guess('length', 170, 'Overall length'), guess('width', 40, 'Overall width'), guess('height', 10, 'Overall height'),
    { feature: { id: 'plate', type: 'extrude', depth: 'height', shape: { kind: 'rect', w: 'length', h: 'width' } } },
  ]);
  await dimsAre('170 mm', '40 mm', '10 mm');
  await speak('The overall length is 85 millimeters');
  await dimsAre('85 mm', '20 mm', '5 mm');
  assert.equal(await text('#said'), 'Overall length is 85 mm. The other guesses were scaled to match.');
  await bench.page.click('#undo');
  await dimsAre('170 mm', '40 mm', '10 mm');
});
