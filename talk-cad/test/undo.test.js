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

const slowPeg = [{ wait: 3000 }, { say: 'A peg.' }, cylinder('peg', 4)];
const saidIs = (words) => until((t) => document.querySelector('#said').textContent === t, words);
const undoOff = () => bench.page.locator('#undo').isDisabled();

test('the Undo button cancels the very first request while it is being answered', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  assert.equal(await undoOff(), true);
  bench.answers = [slowPeg];
  await speak('there is a peg on it');
  for (let i = 0; i < 100 && !spoken().length; i++) await wait(50);
  assert.equal(spoken().length, 1);
  await bench.page.click('#undo');
  await saidIs('Cancelled that.');
  assert.equal(await undoOff(), true);
  await wait(3500);
  await count(0);
});

test('the next request names the step that was taken back, and the undo asks nothing', async () => {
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
  await bench.page.click('#new'); // what the tests above took back would rightly come back too
  await told('there is a rib on it', [{ say: 'A rib.' }, cylinder('rib', 0)]);
  await count(1);
  await bench.page.click('#new');
  await count(0);
  await bench.page.click('#undo');
  await count(1);
  assert.deepEqual(await told('the front is flat', [{ say: 'Fine.' }]), []);
});

test('undoing "New part" brings the conversation and the question back, and a redo clears them again', async () => {
  const earlier = () => spoken().at(-1).prompt.split('Earlier:\n')[1]?.split('NEW words:')[0] ?? '';
  const [first, second, since] = ['it is a bracket for a shelf', 'there is a boss on it', 'this one is made of brass'];
  const question = 'How wide is the boss?';
  await bench.page.click('#new');
  await count(0);
  await told(first, [{ say: 'A bracket.' }]);
  await told(second, [{ say: 'A boss.' }, cylinder('boss', 0), { ask: question }]);
  await count(1);
  await until((t) => document.querySelector('#ask-text').textContent === t, question);

  await bench.page.click('#new');
  await count(0);
  assert.equal(await bench.page.locator('#ask-text').textContent(), '');
  await told(since, [{ say: 'Brass.' }]);
  assert.ok(!earlier().includes(first));

  const asked = spoken().length;
  await bench.page.click('#undo');
  await count(1);
  assert.equal(await text('#ask-text'), question);
  await wait(2000);
  assert.equal(spoken().length, asked, 'the undo sends nothing');
  await told('the left is flat', [{ say: 'Left.' }]);
  const places = [first, second, since].map((words) => earlier().indexOf(`Person: ${words}`));
  assert.ok(places[0] >= 0 && places[0] < places[1] && places[1] < places[2], earlier());

  await bench.page.click('#redo');
  await count(0);
  assert.equal(await bench.page.locator('#ask-text').textContent(), '');
  await told('the right is flat', [{ say: 'Right.' }]);
  assert.ok(!earlier().includes(first) && !earlier().includes(second));
  assert.ok(earlier().includes(since));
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

test('a correction out loud takes the step back at once, and words about the part go to Claude as said', async () => {
  await bench.page.click('#new');
  await count(0);
  const pegs = [cylinder('one', 0), cylinder('two', 10), cylinder('three', 20), cylinder('four', 30)];
  await told('there are four pegs', [{ say: 'Four pegs.' }]);
  for (const [i, peg] of pegs.entries()) {
    await told(`this is peg number ${i + 1}`, [{ say: `Peg ${i + 1}.` }, peg]);
    await count(i + 1);
  }
  const asked = spoken().length;
  for (const [i, words] of ['No, undo that', 'Wait, go back', 'Cancel that', 'Take it back'].entries()) {
    await speak(words);
    await count(3 - i);
  }
  await wait(2000);
  assert.equal(spoken().length, asked);
  for (const words of ['No holes on this side', 'Cancel those grooves']) {
    await told(words, [{ say: `Heard: ${words}.` }]);
    assert.ok(spoken().at(-1).prompt.includes(`NEW words:\n${words}\n`), words);
  }
  assert.equal(spoken().length, asked + 2);
});

test('an undo before the answer only cancels the request, and a second one takes back the change before it', async () => {
  await bench.page.click('#new');
  await count(0);
  await told('there is a knob on it', [{ say: 'A knob.' }, cylinder('knob', 0)]);
  await count(1);
  bench.answers = [slowPeg];
  await speak('there is a peg on it');
  await speak('Undo that.');
  await saidIs('Cancelled that.');
  await wait(4500);
  await count(1);
  await told('the side is flat', [{ say: 'Plain.' }]);
  const { prompt } = spoken().at(-1);
  assert.match(prompt, /Person: I cancelled what I just asked for \("there is a peg on it"\)\. Do not do it unless I ask again\./);
  assert.match(prompt, /NEW words:\nthe side is flat\n/);
  bench.answers = [slowPeg];
  await speak('there is a peg on it');
  await speak('Undo that.');
  await saidIs('Cancelled that.');
  await speak('Undo that.');
  await saidIs('Took that back.');
  await count(0);
});
