import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, dimsAre, gate, idle, openPage, size, speak, steps, test, text, until, wait } from './page.js';

openPage();
const spoken = () => bench.asked.filter((a) => /NEW words:\n/.test(a.prompt));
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

test('a line that only ties two pieces together is a change of its own, which Undo takes back and Redo brings again', async () => {
  const ties = (want) => until((n) => (JSON.parse(localStorage.getItem('talk-cad')).part.ties ?? []).map((t) => t.id).join() === n, want);
  const turn = (id, x) => ({ joint: { id: `${id}_turn`, group: id, axis: 'Z', at: [x, 0, 0], min: 0, max: 90, now: 0 } });
  const wheel = (id, x) => ({ feature: { ...cylinder(id, x).feature, group: id } });
  await told('there are two gears on it', [{ say: 'Two gears.' }, wheel('small', 0), wheel('big', 9), turn('small', 0), turn('big', 9)]);
  await told('one gear turns the other', [{ say: 'Tied.' }, { tie: { id: 'mesh', joints: ['small_turn', 'big_turn'], ratio: 0.5 } }]);
  await ties('mesh');
  await bench.page.click('#undo');
  await ties('');
  await count(2);
  assert.match((await told('the rim is flat', [{ say: 'Noted.' }])).at(-1), /\(ties: mesh\)/);
  await bench.page.click('#redo');
  await ties('mesh');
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

test('the first real length scales the guessed sizes and plain numbers along, and one undo takes it all back', async () => {
  await bench.page.click('#new');
  await count(0);
  const guess = (param, value, label) => ({ param, value, unit: 'mm', source: 'guess', label });
  await told('there is a plate', [
    { say: 'A plate.' }, guess('length', 170, 'Overall length'), guess('height', 10, 'Overall height'),
    { feature: { id: 'plate', type: 'extrude', depth: 'height', shape: { kind: 'rect', w: 'length', h: 40 } } },
  ]);
  await dimsAre('170 mm', '40 mm', '10 mm');
  await speak('The overall length is 85 millimeters');
  await dimsAre('85 mm', '20 mm', '5 mm');
  assert.equal(await text('#said'), 'Overall length is 85 mm. The other guesses were scaled to match.');
  await bench.page.click('#undo');
  await dimsAre('170 mm', '40 mm', '10 mm');
});

test('all the sizes in one sentence change at once, and one undo takes them back', async () => {
  await bench.page.click('#new');
  await count(0);
  const param = (name, value, label) => ({ param: name, value, unit: 'mm', source: 'guess', label });
  await told('there is a tray', [
    { say: 'A tray.' }, param('l', 150, 'Overall length'), param('w', 50, 'Overall width'), param('h', 25, 'Overall height'), param('wall', 2, 'Wall thickness'),
    { feature: { id: 'tray', type: 'extrude', depth: 'h', shape: { kind: 'rect', w: 'l', h: 'w' } } },
    { feature: { id: 'lip', type: 'extrude', at: [0, 0, 'h'], depth: 'wall', shape: { kind: 'rect', w: 10, h: 10 } } },
    { ask: 'How wide is it?', params: ['w'] },
  ]);
  await dimsAre('150 mm', '50 mm', '27 mm');
  const asked = spoken().length;
  await speak('it is 160 long 40 wide and 30 tall');
  await saidIs('Overall length is 160 mm, overall width is 40 mm and overall height is 30 mm. The other guesses were scaled to match.');
  await until(() => document.querySelector('#ask-text').textContent === 'Next, measure this: wall thickness.');
  await bench.page.click('#undo');
  await dimsAre('150 mm', '50 mm', '27 mm');
  await speak('the wall is 3 mm and the length is 75 mm');
  await dimsAre('75 mm', '25 mm', '15.5 mm');
  await bench.page.click('#undo');
  await dimsAre('150 mm', '50 mm', '27 mm');
  await wait(1500); // longer than it waits before asking about words
  assert.equal(spoken().length, asked, 'nothing was sent');

  const both = 'the wall is 3 mm and add a hole 5 mm from the edge';
  await told(both, [{ say: 'Seen.' }]);
  assert.ok(spoken().at(-1).prompt.includes(`NEW words:\n${both}\n`));
  await dimsAre('150 mm', '50 mm', '27 mm');
});

test('two sizes are swapped at once without a request, and one undo takes the swap back', async () => {
  await bench.page.click('#new');
  await count(0);
  const param = (name, value, source, label) => ({ param: name, value, unit: 'mm', source, label });
  await told('there is a block', [
    { say: 'A block.' }, param('l', 150, 'said', 'Overall length'), param('w', 80, 'guess', 'Overall width'), param('h', 40, 'guess', 'Overall height'),
    { feature: { id: 'block', type: 'extrude', depth: 'h', shape: { kind: 'rect', w: 'l', h: 'w' } } },
  ]);
  await dimsAre('150 mm', '80 mm', '40 mm');
  const asked = spoken().length;
  await speak('swap the length and the width');
  await saidIs('Overall length is 80 mm and overall width is 150 mm.');
  await dimsAre('80 mm', '150 mm', '40 mm');
  await bench.page.click('#undo');
  await dimsAre('150 mm', '80 mm', '40 mm');
  await speak('make it as wide as it is long');
  await dimsAre('150 mm', '150 mm', '40 mm');
  await bench.page.click('#undo');
  await dimsAre('150 mm', '80 mm', '40 mm');
  await wait(1500); // longer than it waits before asking about words
  assert.equal(spoken().length, asked, 'nothing was sent');
});

test('several sizes in one sentence change at once without a request, and one undo takes them all back', async () => {
  await bench.page.click('#new');
  await count(0);
  const guess = (param, value, label) => ({ param, value, unit: 'mm', source: 'guess', label });
  await told('there is a plate with a hole', [
    { say: 'A plate with a hole.' }, guess('length', 80, 'Overall length'), guess('width', 50, 'Overall width'), guess('height', 10, 'Overall height'),
    guess('wall', 4, 'Wall thickness'), guess('hole', 6, 'Hole diameter'),
    { feature: { id: 'plate', type: 'extrude', depth: 'height', shape: { kind: 'rect', w: 'length', h: 'width' } } },
    { feature: { id: 'peg', type: 'cylinder', d: 'hole', h: 'height+wall', at: [0, 0, 0], axis: 'Z' } },
    { ask: 'How wide is it?', params: ['width'] },
  ]);
  await count(2);
  const labels = ['Overall length', 'Overall width', 'Overall height', 'Wall thickness', 'Hole diameter'];
  const sizes = () => Promise.all(labels.map((label) => size(label).inputValue()));
  const before = await sizes();
  const asked = spoken().length;
  await speak("It's 160 mm long, 60 wide and 15 tall");
  await saidIs('Overall length is 160 mm, overall width is 60 mm and overall height is 15 mm. The other guesses were scaled to match.');
  assert.deepEqual(await sizes(), ['160 mm', '60 mm', '15 mm', '8 mm', '12 mm']);
  await until(() => document.querySelector('#ask-text').textContent === 'Next, measure this: wall thickness.');
  await speak('Make the wall 5 mm and the hole 10 mm');
  await saidIs('Wall thickness is 5 mm and hole diameter is 10 mm.');
  assert.deepEqual(await sizes(), ['160 mm', '60 mm', '15 mm', '5 mm', '10 mm']);
  await bench.page.click('#undo');
  assert.deepEqual(await sizes(), ['160 mm', '60 mm', '15 mm', '8 mm', '12 mm']);
  await bench.page.click('#undo');
  assert.deepEqual(await sizes(), before);
  await wait(1500);
  assert.equal(spoken().length, asked);
});

test('a removed step takes the guesses only it used along, and no unused size is asked for', async () => {
  const { page } = bench;
  await page.click('#new');
  await count(0);
  const param = (name, value, label, source = 'guess') => ({ param: name, value, unit: 'mm', source, label });
  await told('there is a disc with a peg and a rod', [
    { say: 'A disc.' }, param('stray', 9, 'Stray size'), param('disc_d', 30, 'Disc width'), param('thick', 6, 'Thickness'),
    param('peg_d', 5, 'Peg width'), param('peg_x', 8, 'Peg place', 'said'), param('rod_d', 4, 'Rod width'),
    { feature: { id: 'disc', type: 'cylinder', d: 'disc_d', h: 'thick', at: [0, 0, 0], axis: 'Z' } },
    { feature: { id: 'peg', type: 'cylinder', d: 'peg_d', h: 'thick*2', at: ['peg_x', 0, 0], axis: 'Z' } },
    { feature: { id: 'rod', type: 'cylinder', d: 'rod_d', h: 'thick*2', at: [0, 0, 0], axis: 'Z' } },
    { ask: 'How wide is the peg?', params: ['peg_d'] },
  ]);
  await count(3);
  const sizes = () => page.locator('#sizes label').allTextContents();
  const note = () => page.locator('#save-note').textContent();
  const asks = (words) => until((t) => document.querySelector('#ask-text').textContent === t, words);
  const [allSizes, allGuesses] = [await sizes(), 'Still guesses: disc width, thickness, peg width, rod width.'];
  assert.ok(allSizes.includes('Peg width'));
  assert.equal(await note(), allGuesses);
  await asks('How wide is the peg?');

  await page.locator('#steps-box').evaluate((d) => (d.open = true));
  await page.locator('#steps li[data-step="peg"]').getByRole('button', { name: 'Remove', exact: true }).click();
  await count(2);
  assert.deepEqual(await sizes(), allSizes.filter((label) => label !== 'Peg width'));
  assert.equal(await note(), 'Still guesses: disc width, thickness, rod width.');
  await asks('Next, measure this: disc width.');

  await page.click('#undo');
  await count(3);
  assert.deepEqual(await sizes(), allSizes);
  assert.equal(await note(), allGuesses);
  await page.click('#redo');
  await count(2);

  await told('the disc is round', [{ say: 'Round.' }, { ask: 'How wide is the disc?', params: ['disc_d'] }]);
  await asks('How wide is the disc?');
  for (const [label, next] of [['Disc width', 'Next, measure this: thickness.'], ['Thickness', 'Next, measure this: rod width.'], ['Rod width', 'Every size is known. Turn it to show a side I have not seen.']]) {
    await page.getByLabel(label, { exact: true }).fill('7');
    await page.getByLabel(label, { exact: true }).press('Enter');
    await asks(next);
  }
  assert.equal(await page.locator('#save-note').evaluate((p) => p.hidden), true);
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

test('other ways to say undo and redo work at once, and words about a part of the model go to Claude', async () => {
  await bench.page.click('#new');
  await count(0);
  await told('there is a knob on it', [{ say: 'A knob.' }, cylinder('knob', 0)]);
  await told('there is a peg on it', [{ say: 'A peg.' }, cylinder('peg', 4)]);
  await count(2);
  const asked = spoken().length;
  for (const words of ['Undo that change', 'Undo this', 'Undo the last thing', 'Undo the last step', 'Undo what you just did', 'Go back one', 'No, go back one step.']) {
    await speak(words);
    await count(1);
    await bench.page.click('#redo');
    await count(2);
  }
  for (const words of ['Redo that change', 'Redo the last one', 'Put that change back']) {
    await bench.page.click('#undo');
    await count(1);
    await speak(words);
    await count(2);
  }
  await wait(2000);
  assert.equal(spoken().length, asked);
  for (const words of ['Undo the last hole', 'Go back to the front']) {
    await told(words, [{ say: `Heard: ${words}.` }]);
    assert.ok(spoken().at(-1).prompt.includes(`NEW words:\n${words}\n`), words);
  }
  assert.equal(spoken().length, asked + 2);
  await count(2);
});

test('every way to say "new part" starts one at once, and words about a piece of the model go to Claude', async () => {
  await bench.page.click('#new');
  await count(0);
  await told('there is a knob on it', [{ say: 'A knob.' }, cylinder('knob', 0)]);
  await count(1);
  const asked = spoken().length;
  for (const words of ['Begin a new part.', 'Make a new part', 'Do a new part', "Let's do a new part", 'Start the next part', 'Okay, start on a new part', 'Start from scratch', "No, let's start from scratch."]) {
    await speak(words);
    await count(0);
    await bench.page.click('#undo');
    await count(1);
  }
  await wait(2000);
  assert.equal(spoken().length, asked);
  for (const words of ['Make a new part for the lid', 'Start a new one']) {
    await told(words, [{ say: `Heard: ${words}.` }]);
    assert.ok(spoken().at(-1).prompt.includes(`NEW words:\n${words}\n`), words);
    await count(1);
  }
  assert.equal(spoken().length, asked + 2);
});

test('"start a new project" starts a new part at once, and "open a project" and "start a new one" stay as they were', async () => {
  await bench.page.click('#new');
  await count(0);
  await told('there is a knob on it', [{ say: 'A knob.' }, cylinder('knob', 0)]);
  await count(1);
  const asked = spoken().length;
  await speak('Open a project');
  await until(() => /“Open a project”/.test(document.querySelector('#said').textContent));
  await count(1);
  await speak('Start a new project');
  await count(0);
  assert.equal(await bench.page.locator('#said').textContent(), 'Started a new part. Undo brings the last one back.');
  await wait(2000);
  assert.equal(spoken().length, asked);
  await bench.page.click('#undo');
  await count(1);
  await told('Start a new one', [{ say: 'Heard.' }]);
  assert.equal(spoken().length, asked + 1);
  await count(1);
});

test('"delete everything" starts a new part at once, and with more words it goes to Claude', async () => {
  await bench.page.click('#new');
  await count(0);
  await told('there is a knob on it', [{ say: 'A knob.' }, cylinder('knob', 0)]);
  await count(1);
  const asked = spoken().length;
  await speak('Delete everything.');
  await count(0);
  await saidIs('Started a new part. Undo brings the last one back.');
  await speak('Undo.');
  await count(1);
  await wait(2000);
  assert.equal(spoken().length, asked);
  const words = 'Delete everything on the left';
  await told(words, [{ say: 'What is on the left?' }]);
  assert.equal(spoken().length, asked + 1);
  assert.ok(spoken().at(-1).prompt.includes(`NEW words:\n${words}\n`));
  await count(1);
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
  await saidIs('Took back: knob.');
  await count(0);
});

const undone = async (words, left, sentence) => {
  await speak(words);
  await count(left);
  await saidIs(sentence);
};

test('several changes are undone at once, and Redo brings them back one by one', async () => {
  const { page } = bench;
  await page.click('#new');
  await count(0);
  for (const [i, id] of ['knob', 'peg', 'rod'].entries()) {
    await told(`there is a ${id} on it`, [{ say: `A ${id}.` }, cylinder(id, i * 10)]);
    await count(i + 1);
  }
  const asked = spoken().length;
  await undone('Undo the last two changes', 1, 'Took back the last 2 changes.');
  assert.equal(await page.locator('#steps li').getAttribute('data-step'), 'knob');
  await page.click('#redo');
  await count(2);
  await page.click('#redo');
  await count(3);
  assert.equal(await page.locator('#redo').isDisabled(), true);
  await wait(2000);
  assert.equal(spoken().length, asked);

  const words = 'Undo the two holes on the left';
  await told(words, [{ say: `Heard: ${words}.` }]);
  assert.equal(spoken().length, asked + 1);
  assert.ok(spoken().at(-1).prompt.includes(`NEW words:\n${words}\n`));
  await count(3);

  bench.answers = [slowPeg];
  await speak('there is another peg on it');
  await undone('Undo twice', 2, 'Took back the last 2 changes.'); // the words without an answer are the first
});

test('several changes are redone at once, and "redo everything" stops before it crosses into another part', async () => {
  const { page } = bench;
  await page.click('#new');
  await count(0);
  for (const [i, id] of ['knob', 'peg', 'rod'].entries()) {
    await told(`there is a ${id} on it`, [{ say: `A ${id}.` }, cylinder(id, i * 10)]);
    await count(i + 1);
  }
  const asked = spoken().length;
  await undone('Undo everything', 0, 'Took back the last 3 changes.');
  await undone('Redo the last two changes', 2, 'Put back 2 changes.');
  await undone('Redo everything', 3, 'Put back: rod.');
  await undone('Redo everything', 3, 'Nothing to redo.');
  await undone('Undo twice', 1, 'Took back the last 2 changes.');
  await undone('Redo the last 5 changes', 3, 'Put back 2 changes, there was nothing more to redo.');

  await page.click('#new');
  await count(0);
  await page.click('#undo');
  await count(3);
  await undone('Undo everything', 0, 'Took back the last 3 changes.');
  await undone('Redo everything', 3, 'Put back 3 changes.');
  await undone('Redo it all', 3, 'Nothing to redo.');
  await undone('Redo', 0, 'Put it back.'); // one at a time, "New part" itself can still be redone
  await page.click('#undo');
  await count(3);
  await wait(2000);
  assert.equal(spoken().length, asked);

  for (const words of ['Redo the hole', 'Redo the lid']) {
    await told(words, [{ say: `Heard: ${words}.` }]);
    assert.ok(spoken().at(-1).prompt.includes(`NEW words:\n${words}\n`), words);
  }
  assert.equal(spoken().length, asked + 2);
  await count(3);
});

test('a command at the start of a longer sentence is carried out, and the rest is a sentence of its own', async () => {
  const { page } = bench;
  await page.click('#new');
  await count(0);
  await told('there is a plate with a wall', [
    { say: 'A plate.' }, { param: 'wall', value: 2, unit: 'mm', source: 'said', label: 'Wall' },
    { feature: { id: 'plate', type: 'extrude', depth: 'wall', shape: { kind: 'rect', w: 40, h: 20 } } },
  ]);
  const wall = (mm) => dimsAre('40 mm', '20 mm', `${mm} mm`);
  await wall(2);
  const asked = spoken().length;
  await speak('Make the wall 5 mm');
  await wall(5);
  await speak('Undo that and make the wall 3 mm');
  await wall(3);
  await saidIs('Wall is 3 mm.');
  await page.click('#undo');
  await wall(2);
  await page.click('#undo');
  await count(0);
  await page.click('#redo');
  await wall(2);
  await page.click('#redo');
  await wall(3);
  assert.equal(await page.locator('#redo').isDisabled(), true);
  await wait(2000);
  assert.equal(spoken().length, asked);

  await told('there is a lid on it', [
    { say: 'A lid.' }, { feature: { id: 'top', type: 'extrude', depth: 4, shape: { kind: 'rect', w: 30, h: 10 }, group: 'lid', at: [-5, 0, 5] } },
    { joint: { id: 'lid_hinge', group: 'lid', axis: '-Y', at: [-20, 0, 5], min: 0, max: 90, now: 0 } },
  ]);
  await count(2);
  await speak('Open the lid and show me the inside');
  await until(() => document.querySelector('#joint-lid_hinge').valueAsNumber === 90 && document.querySelector('#inside').getAttribute('aria-pressed') === 'true');
  await wait(2000);
  assert.equal(spoken().length, asked + 1);

  const whole = 'Undo the two holes and the slot';
  await told(whole, [{ say: `Heard: ${whole}.` }]);
  assert.ok(spoken().at(-1).prompt.includes(`NEW words:\n${whole}\n`));
  await told('Undo that and add a slot', [{ say: 'A slot.' }]);
  assert.ok(spoken().at(-1).prompt.includes('NEW words:\nadd a slot\n'));
  await until(() => document.querySelector('#joint-lid_hinge').valueAsNumber === 0);
});

test('"never mind" cancels only words without an answer, and is an answer itself when Claude has a question open', async () => {
  const { page } = bench;
  await page.click('#new');
  await count(0);
  await told('there is a plate with a wall', [
    { say: 'A plate.' }, { param: 'wall', value: 2, unit: 'mm', source: 'said', label: 'Wall' },
    { feature: { id: 'plate', type: 'extrude', depth: 'wall', shape: { kind: 'rect', w: 40, h: 20 } } },
  ]);
  const wall = (mm) => dimsAre('40 mm', '20 mm', `${mm} mm`);
  await wall(2);
  const sent = async (n) => {
    for (let i = 0; i < 100 && spoken().length < n; i++) await wait(50);
    assert.equal(spoken().length, n);
  };
  let asked = spoken().length;

  bench.answers = [slowPeg];
  await speak('there is a peg on it');
  await sent(++asked);
  await speak('Never mind.');
  await saidIs('Cancelled that.');
  await wait(3500);
  await count(1);
  assert.equal(spoken().length, asked);

  await speak('Make the wall 5 mm');
  await wall(5);
  await saidIs('Wall is 5 mm.');
  // The page may still say something about what the camera shows meanwhile.
  await page.evaluate(() => {
    window.lines = [];
    new MutationObserver(() => window.lines.push(document.querySelector('#said').textContent)).observe(document.querySelector('#said'), { childList: true });
  });
  for (const words of ['Never mind', 'Oh, nevermind.', 'Forget it', 'Forget that', 'Forget about it', 'Ignore that']) await speak(words);
  await wait(2000);
  await wall(5);
  assert.ok(!(await page.evaluate(() => window.lines)).some((line) => /cancel|took|undo/i.test(line)));
  assert.equal(spoken().length, asked);

  await speak('Never mind, make the wall 3 mm');
  await wall(3);
  bench.answers = [slowPeg];
  await speak('there is a peg on it');
  await sent(++asked);
  await speak('Never mind, make the wall 4 mm');
  await wall(4);
  await wait(3500);
  await count(1);
  assert.equal(spoken().length, asked);

  for (const words of ['Forget the hole', 'Ignore the scratch']) {
    await told(words, [{ say: `Heard: ${words}.` }]);
    assert.ok(spoken().at(-1).prompt.includes(`NEW words:\n${words}\n`), words);
  }
  await told('there is a slot too', [{ say: 'A slot.' }, { ask: 'How long is the slot?' }]);
  await until(() => document.querySelector('#ask-text').textContent === 'How long is the slot?');
  await told('Never mind', [{ say: 'Leaving it out.' }]);
  assert.ok(spoken().at(-1).prompt.includes('NEW words:\nNever mind\n'));
  assert.equal(spoken().length, asked + 4);
});

test('an undo after an "oops", a wish or a verdict takes back one change and asks nothing', async () => {
  const { page } = bench;
  await page.click('#new');
  await count(0);
  await told('there is a plate with a wall', [
    { say: 'A plate.' }, { param: 'wall', value: 2, unit: 'mm', source: 'said', label: 'Wall' },
    { feature: { id: 'plate', type: 'extrude', depth: 'wall', shape: { kind: 'rect', w: 40, h: 20 } } },
  ]);
  const wall = (mm) => dimsAre('40 mm', '20 mm', `${mm} mm`);
  await wall(2);
  const asked = spoken().length;
  await speak('Make the wall 3 mm');
  await wall(3);
  for (const words of ['Oops, undo that', 'Sorry, undo that', "That's wrong, undo it", 'No, that is wrong, undo that', 'I want to undo that', 'Just undo that', 'Let me undo that']) {
    await speak('Make the wall 5 mm');
    await wall(5);
    await speak(words);
    await saidIs('Wall is back to 3 mm.');
    await wall(3);
  }
  await wait(2000);
  await wall(3);
  assert.equal(spoken().length, asked);
});

test('Undo reads out the size that is back, and Redo the one it has again', async () => {
  const { page } = bench;
  await page.click('#new');
  await count(0);
  await told('there is a plate with a wall', [
    { say: 'A plate.' }, { param: 'wall', value: 3, unit: 'mm', source: 'said', label: 'Wall thickness' },
    { feature: { id: 'plate', type: 'extrude', depth: 'wall', shape: { kind: 'rect', w: 40, h: 20 } } },
  ]);
  await dimsAre('40 mm', '20 mm', '3 mm');
  await size('Wall thickness').fill('5');
  await size('Wall thickness').press('Enter');
  await dimsAre('40 mm', '20 mm', '5 mm');
  await page.click('#undo');
  await saidIs('Wall thickness is back to 3 mm.');
  await dimsAre('40 mm', '20 mm', '3 mm');
  await page.click('#redo');
  await saidIs('Wall thickness is back to 5 mm.');
  await dimsAre('40 mm', '20 mm', '5 mm');
});

test('a sentence that rejects the last change takes it back, or cancels what has no answer yet, and a longer one goes to Claude', async () => {
  const { page } = bench;
  await page.click('#new');
  await count(0);
  await told('there is a plate with a wall', [
    { say: 'A plate.' }, { param: 'wall', value: 2, unit: 'mm', source: 'said', label: 'Wall' },
    { feature: { id: 'plate', type: 'extrude', depth: 'wall', shape: { kind: 'rect', w: 40, h: 20 } } },
  ]);
  const wall = (mm) => dimsAre('40 mm', '20 mm', `${mm} mm`);
  await wall(2);
  const asked = spoken().length;
  for (const words of ["I didn't mean that", "That's not what I meant", 'It was better before', 'That was better before', 'I liked it better before', 'Put it back the way it was', 'Put it back how it was']) {
    await speak('Make the wall 5 mm');
    await wall(5);
    await speak(words);
    await saidIs('Wall is back to 2 mm.');
    await wall(2);
  }
  assert.equal(spoken().length, asked);

  await speak('Make the wall 5 mm');
  await wall(5);
  const { opened, open } = gate();
  bench.answers = [[{ wait: opened }, { say: 'A peg.' }, cylinder('peg', 4)]];
  await speak('there is a peg on it');
  for (let i = 0; i < 100 && spoken().length === asked; i++) await wait(50);
  assert.equal(spoken().length, asked + 1);
  await speak("I didn't mean that");
  await saidIs('Cancelled that.');
  open();
  await wait(1500);
  await wall(5);
  await count(1);

  const longer = "I didn't mean that, I meant the other hole";
  await told(longer, [{ say: 'The other one.' }]);
  assert.ok(spoken().at(-1).prompt.includes(`NEW words:\n${longer}\n`));
  await wall(5);
});

test('"never mind", "cancel that" and Undo stop a check they asked for, and keep the last change', async () => {
  const { page } = bench;
  const kept = () => page.evaluate(() => {
    const [{ part }, { past }] = ['talk-cad', 'talk-cad-undo'].map((key) => JSON.parse(localStorage.getItem(key)));
    return JSON.stringify({ part, past });
  });
  // Looks at what the camera shows go on by themselves meanwhile.
  const checks = () => bench.asked.filter((a) => /whether the model matches the real part/.test(a.prompt));
  const sent = async (n, which = checks) => {
    for (let i = 0; i < 100 && which().length < n; i++) await wait(50);
    assert.equal(which().length, n);
  };
  await page.click('#new');
  await count(0);
  await told('there is a plate with a wall', [
    { say: 'A plate.' }, { param: 'wall', value: 2, unit: 'mm', source: 'said', label: 'Wall' },
    { feature: { id: 'plate', type: 'extrude', depth: 'wall', shape: { kind: 'rect', w: 40, h: 20 } } },
  ]);
  await speak('Make the wall 5 mm');
  await saidIs('Wall is 5 mm.');
  await wait(1000);
  await idle();
  const before = await kept();
  const stops = [() => speak('Never mind'), () => speak('Cancel that'), () => page.click('#undo')];

  for (const stop of stops) {
    const from = checks().length;
    const { opened, open } = gate();
    bench.answers = [[{ wait: opened }, { say: 'A peg is missing.' }, cylinder('peg', 4)]];
    await speak('Check it');
    await sent(from + 1);
    await page.click('#what-to-say');
    assert.match(await text('#sayings'), /never mind/);
    await stop();
    await saidIs('Cancelled that.');
    open();
    await wait(1500);
    assert.equal(await kept(), before);
    await sent(from + 1);
  }

  for (const stop of stops) {
    const from = checks().length;
    const words = spoken().length;
    const { opened, open } = gate();
    bench.answers = [[{ wait: opened }, { say: 'Noted.' }]];
    await speak('it is painted blue');
    await sent(words + 1, spoken);
    await speak('Check it');
    await until(() => /^I will (check|compare) it after this\.$/.test(document.querySelector('#said').textContent));
    await stop();
    await saidIs('Cancelled that.');
    open();
    await wait(1500);
    assert.equal(await kept(), before);
    await sent(from);
  }

  await speak('Cancel that');
  await saidIs('Wall is back to 2 mm.');
  await dimsAre('40 mm', '20 mm', '2 mm');
});

test('"undo everything" stops at the start of this part, also in an opened project', async () => {
  const { page } = bench;
  const twoChanges = async (have) => {
    await told('there is a rib on it', [{ say: 'A rib.' }, cylinder('rib', 0)]);
    await told('there is a boss on it', [{ say: 'A boss.' }, cylinder('boss', 10)]);
    await count(have + 2);
  };
  const before = await steps(); // of the part that is on screen from the test before
  assert.ok(before > 0);
  await page.click('#new');
  await count(0);
  await twoChanges(0);
  const asked = spoken().length;
  await undone('Undo everything', 0, 'Took back the last 2 changes.');
  await undone('Undo everything', 0, 'Nothing to undo.');
  await page.click('#undo'); // one at a time, "New part" itself can still be undone
  await count(before);
  for (const left of [0, 1, 2]) {
    await page.click('#redo');
    await count(left);
  }
  await undone('Undo everything', 0, 'Took back the last 2 changes.');
  await wait(2000);
  assert.equal(spoken().length, asked);

  const part = { name: 'Box', params: {}, features: [{ id: 'base', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 40, h: 20 } }] };
  await twoChanges(0);
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await count(1);
  await twoChanges(1);
  await undone('Undo everything', 1, 'Took back the last 2 changes.');
  assert.equal(await page.inputValue('#part-name'), 'Box');
});

const keptSteps = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad-undo')));
const nameIs = (name) => until((want) => document.querySelector('#part-name').value === want, name);
const rename = async (name) => {
  await bench.page.fill('#part-name', name);
  await bench.page.press('#part-name', 'Enter');
};

test('Undo and Redo still work after a reload, and the saved project holds none of their steps', async () => {
  const { page } = bench;
  await page.click('#new');
  await count(0);
  await told('there is a knob on it', [{ say: 'A knob.' }, cylinder('knob', 0)]);
  await told('there is a peg on it', [{ say: 'A peg.' }, cylinder('peg', 4)]);
  await count(2);
  await page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  await page.reload();
  await count(2);
  await page.click('#undo');
  await count(1);
  await page.click('#undo');
  await count(0);
  await page.click('#redo');
  await count(1);
  await page.reload();
  await count(1);
  await page.click('#redo');
  await count(2);
  assert.equal(await page.locator('#redo').isDisabled(), true);

  await page.locator('#save').evaluate((d) => (d.open = true));
  const saved = page.waitForEvent('download');
  await page.click('[data-save=json]');
  const project = JSON.parse(readFileSync(await (await saved).path(), 'utf8'));
  assert.equal(project.part.features.length, 2);
  for (const key of ['past', 'future', 'mark']) assert.ok(!Object.hasOwn(project, key), key);
});

test('after a reload "undo everything" still stops at "New part", and asking for more than there is takes back what there is', async () => {
  const { page } = bench;
  const type = (words) => page.evaluate((said) => {
    const form = document.querySelector('#type');
    form.querySelector('input').value = said;
    form.requestSubmit();
  }, words);
  await page.reload();
  await count(2);
  await type('Undo everything');
  await count(0);
  await saidIs('Took back the last 2 changes.');
  for (const left of [1, 2]) {
    await page.click('#redo');
    await count(left);
  }
  const { past } = await keptSteps();
  await type(`Undo the last ${past.length + 5} changes`);
  await saidIs(`Took back ${past.length} changes, there was nothing more to undo.`);
  assert.equal(await undoOff(), true);
  for (let i = 0; i < past.length; i++) await page.click('#redo');
  await count(2);
});

test('the newest 20 undo steps are kept', async () => {
  for (let i = 1; i <= 22; i++) await rename(`Name ${i}`);
  await bench.page.reload();
  await nameIs('Name 22');
  for (let i = 0; i < 20; i++) await bench.page.click('#undo');
  await nameIs('Name 2');
  assert.equal(await undoOff(), true);
});

test('a moving slider writes the part and the undo steps once, also when the page goes before the hand rests', async () => {
  const { page } = bench;
  const part = {
    name: 'Box',
    params: {},
    features: [
      { id: 'base', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 40, h: 20 } },
      { id: 'top', type: 'extrude', depth: 4, shape: { kind: 'rect', w: 30, h: 10 }, group: 'arm', at: [-5, 0, 5] },
    ],
    joints: [{ id: 'top_lid', group: 'arm', axis: '-Y', at: [-20, 0, 5], min: 0, max: 90, now: 0 }],
  };
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await nameIs('Box');
  const { during, keys: writes } = await page.getByLabel('top lid', { exact: true }).evaluate(async (slider) => {
    const real = Storage.prototype.setItem;
    const keys = [];
    Storage.prototype.setItem = function (k, v) {
      keys.push(k);
      real.call(this, k, v);
    };
    for (const angle of [10, 20, 30, 40]) {
      slider.value = angle;
      slider.dispatchEvent(new Event('input'));
    }
    const during = keys.length;
    dispatchEvent(new Event('pagehide'));
    await new Promise((ok) => setTimeout(ok, 400));
    Storage.prototype.setItem = real;
    return { during, keys };
  });
  assert.equal(during, 0);
  assert.equal(writes.filter((k) => k === 'talk-cad').length, 1);
  assert.equal(writes.filter((k) => k === 'talk-cad-undo').length, 1);
  const angle = (want) => until((n) => document.querySelector('#joint-top_lid').valueAsNumber === n, want);
  await page.reload();
  await angle(40);
  await page.click('#undo');
  await angle(0);
});

test('a full storage drops the oldest undo steps, and still saves the part', async () => {
  const { page } = bench;
  for (let i = 1; i <= 5; i++) await rename(`Full ${i}`);
  const before = (await keptSteps()).past;
  await page.evaluate(() => {
    const real = Storage.prototype.setItem;
    const taken = (without) => Object.keys(localStorage).filter((k) => k !== without).reduce((sum, k) => sum + localStorage[k].length, 0);
    const room = taken();
    Storage.prototype.setItem = function (k, v) {
      if (taken(k) + v.length > room) throw new DOMException('full', 'QuotaExceededError');
      real.call(this, k, v);
    };
  });
  const long = 'A name so long that the part itself no longer fits beside its undo steps';
  await rename(long);
  const steps = await keptSteps();
  assert.ok(steps.past.length > 0 && steps.past.length <= before.length, `${steps.past.length} of ${before.length} and the new one`);
  assert.notDeepEqual(steps.past[0], before[0], 'the oldest is gone');
  await page.reload();
  await nameIs(long);
  await page.click('#undo');
  await nameIs('Full 5');
});

test('undo steps of another part are not brought back', async () => {
  const { page } = bench;
  await page.evaluate(() => {
    const kept = JSON.parse(localStorage.getItem('talk-cad'));
    kept.part.name = 'From another tab';
    localStorage.setItem('talk-cad', JSON.stringify({ ...kept, mark: 'another tab' }));
  });
  await page.reload();
  await nameIs('From another tab');
  assert.equal(await undoOff(), true);
  assert.equal(await page.locator('#redo').isDisabled(), true);
});

const photos = (...which) => which.map((i) => `example/${i}.jpg`);
const pictures = async (n) => {
  await until((want) => {
    const all = [...document.querySelectorAll('#views img')];
    return all.length === want && all.every((img) => img.naturalWidth === 1280);
  }, n);
};

test('undoing "New part" brings its photos back once, and a redo leaves only those added since', async () => {
  const { page } = bench;
  await page.click('#new');
  bench.looks = [[{ say: 'A post.' }, cylinder('post', 0), { seen: [{ picture: 1, side: 'front', open: false, pieces: ['post'], sure: true }] }]];
  await page.setInputFiles('#photo', photos(1, 2));
  await count(1);
  await pictures(2);
  await idle();
  await page.click('#new');
  await count(0);
  await pictures(0);
  for (let i = 0; i < 2; i++) {
    await page.click('#undo');
    await count(1);
    await pictures(2);
    await page.locator('#compare').waitFor();
    await page.click('#redo');
    await count(0);
    await pictures(0);
  }
  await page.setInputFiles('#photo', photos(3));
  await pictures(1);
  await idle();
  for (let i = 0; i < 2; i++) {
    await page.click('#undo');
    await pictures(3);
    await page.click('#redo');
    await pictures(1);
  }
  await page.click('#undo');
  await pictures(3);
  await wait(1500); // until they are written
  await page.reload();
  await count(1);
  await pictures(3);
  await page.locator('#compare').waitFor();
});

test('undoing the opening of a project brings back the photos of the part before it, without one that was taken out', async () => {
  const { page } = bench;
  const part = { name: 'Box', params: {}, features: [cylinder('one', 0).feature, cylinder('two', 10).feature] };
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await count(2);
  await pictures(0);
  await page.setInputFiles('#photo', photos(4));
  await pictures(1);
  await idle();
  for (let i = 0; i < 2; i++) {
    await page.click('#undo');
    await count(1);
    await pictures(3);
    assert.equal(await page.locator('#still').evaluate((img) => img.src === document.querySelector('#views button:last-child img').src), true);
    await page.click('#redo');
    await count(2);
    await pictures(1);
  }
  await page.click('#undo');
  await pictures(3);
  await page.locator('#views button').first().click();
  await page.click('#remove-picture');
  await pictures(2);
  await page.click('#redo');
  await pictures(1);
  await page.click('#undo');
  await count(1);
  await pictures(2);
  await page.locator('#compare').waitFor();
  await wait(1500);
  await page.reload();
  await count(1);
  await pictures(2);
});

const redoOff = () => bench.page.locator('#redo').isDisabled();
const watchExample = async () => {
  await bench.page.click('#example');
  await bench.page.locator('#skip').waitFor();
  assert.equal(await undoOff(), true);
  assert.equal(await redoOff(), true);
  await until(() => document.querySelector('#steps li')); // the example has begun to build
  assert.equal(await redoOff(), true);
  await bench.page.click('#skip');
  await count(0);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
};

test('after "New part", watching the example keeps the undo steps', async () => {
  const { page } = bench;
  await page.evaluate(() => ['talk-cad', 'talk-cad-undo'].forEach((key) => localStorage.removeItem(key)));
  await page.reload();
  await page.locator('#sample-tag').waitFor();
  const part = { name: 'Two posts', params: {}, features: [cylinder('one', 0).feature, cylinder('two', 10).feature] };
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await nameIs('Two posts');
  await count(2);
  await page.click('#new');
  await count(0);
  await watchExample();
  assert.equal(await undoOff(), false);
  await page.click('#undo');
  await count(2);
  await nameIs('Two posts');
});

test('after undoing everything, Redo is off during the example and puts the steps back afterwards', async () => {
  const { page } = bench;
  await page.click('#undo');
  await count(0);
  assert.equal(await undoOff(), true);
  await watchExample();
  assert.equal(await undoOff(), true);
  assert.equal(await redoOff(), false);
  await page.click('#redo');
  await count(2);
  await nameIs('Two posts');
});

const openPart = (part) => bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
const twoSteps = { name: 'Finished', params: {}, features: [cylinder('one', 0).feature, cylinder('two', 10).feature] };
const isEmpty = async () => {
  await until(() => !document.querySelector('#undo').disabled);
  await count(0);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
};
const newPartAndReload = async () => {
  await bench.page.click('#new');
  await count(0);
  await bench.page.reload();
  await isEmpty();
};
const finishedIsBack = async () => {
  await bench.page.click('#undo');
  await count(2);
  await nameIs('Finished');
};

test('after "New part" and a reload, Undo brings the part back', async () => {
  const { page } = bench;
  await openPart(twoSteps);
  await nameIs('Finished');
  await newPartAndReload();
  await finishedIsBack();

  await newPartAndReload();
  bench.answers = [[{ say: 'A peg.' }, cylinder('peg', 4)]];
  await page.fill('#words', 'there is a peg on it');
  await page.press('#words', 'Enter');
  await count(1);
  await idle();
  await page.click('#undo');
  await count(0);
  await finishedIsBack();
});

test('the example or a recording opened on that empty part does not drop it either', async () => {
  const { page } = bench;
  await newPartAndReload();
  await page.click('#example');
  await count(1);
  await page.click('#skip');
  await isEmpty();

  await page.route('**/project.json', (route) => route.fulfill({ json: { part: { ...twoSteps, name: 'Recorded' } } }));
  await page.goto(new URL('./?open=20200101-000000', page.url()).href);
  await nameIs('Recorded');
  await page.unroute('**/project.json');
  await page.click('#undo');
  await count(0);
  await finishedIsBack();
});

test('a part with only sizes is kept over a reload too, and comes back after "New part"', async () => {
  const { page } = bench;
  await openPart({ name: 'Sizes', params: { width: { label: 'Width', value: 40, unit: 'mm', source: 'said' } }, features: [] });
  await nameIs('Sizes');
  await page.evaluate(() => localStorage.removeItem('talk-cad-undo'));
  await page.reload();
  await nameIs('Sizes');
  await size('Width').waitFor();
  await newPartAndReload();
  await page.click('#undo');
  await nameIs('Sizes');
  assert.equal(await size('Width').inputValue(), '40 mm');
});

// Types a phrase, and gives the request it caused.
const typed = async (words, answer = [{ say: `Noted: ${words}.` }]) => {
  bench.answers = [answer];
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
  await saidIs(answer[0].say);
  await idle();
  return spoken().at(-1).prompt;
};
const holds = (prompt, own, others) => {
  for (const words of own) assert.ok(prompt.includes(words), `"${words}" is in: ${prompt}`);
  for (const words of others) assert.ok(!prompt.includes(words), `"${words}" is not in: ${prompt}`);
};
const SHELF = 'it is a shelf for spices';
const makeShelf = async () => {
  await bench.page.click('#new');
  await count(0);
  await typed(SHELF, [
    { say: 'A shelf.' }, { param: 'long', value: 170, unit: 'mm', source: 'guess', label: 'Shelf length' },
    { feature: { id: 'plate', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'long', h: 40 } } },
  ]);
  await shelfIsChosen();
};
const shelfIsChosen = async () => {
  await count(1);
  await size('Shelf length').waitFor();
  assert.equal(await size('Shelf length').locator('xpath=..').locator('.from').textContent(), 'chosen for you');
};

test('after "New part" and a reload, Undo and Redo bring back what was said about each part, and that it was made from words', async () => {
  const { page } = bench;
  await makeShelf();
  await newPartAndReload();
  await page.click('#undo');
  await shelfIsChosen();
  holds(await typed('the shelf is shiny'), [SHELF], []);

  await page.reload();
  await shelfIsChosen();
  await page.click('#redo');
  await count(0);
  holds(await typed('this one is brass'), [], [SHELF, 'the shelf is shiny']);

  await page.click('#undo');
  await shelfIsChosen();
  await page.reload();
  await shelfIsChosen();
  await page.click('#redo');
  await count(0);
  holds(await typed('it is heavy'), ['this one is brass'], [SHELF, 'the shelf is shiny']);

  await page.reload();
  await isEmpty();
  await page.click('#undo');
  await shelfIsChosen();
  holds(await typed('the shelf is old'), [SHELF, 'the shelf is shiny', 'this one is brass'], []);
});

test('the same holds for a project opened over the part', async () => {
  const { page } = bench;
  const clamp = 'This is a red clamp.';
  await makeShelf();
  const project = { part: { ...twoSteps, name: 'Clamp' }, talk: [{ who: 'person', text: clamp }] };
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await nameIs('Clamp');
  await page.reload();
  await nameIs('Clamp');
  await page.click('#undo');
  await shelfIsChosen();
  holds(await typed('the shelf is wide'), [SHELF], [clamp]);

  await page.reload();
  await shelfIsChosen();
  await page.click('#redo');
  await nameIs('Clamp');
  holds(await typed('the clamp is dull'), [clamp], [SHELF, 'the shelf is wide']);
});

test('undo steps stored without what was said still load', async () => {
  const { page } = bench;
  await page.evaluate(() => {
    const { cleared, ...older } = JSON.parse(localStorage.getItem('talk-cad-undo'));
    if (!cleared.length) throw new Error('nothing was put away');
    localStorage.setItem('talk-cad-undo', JSON.stringify(older));
  });
  await page.reload();
  await nameIs('Clamp');
  await page.click('#undo');
  await count(1);
  await size('Shelf length').waitFor();
});

test('a browser with nothing kept shows the example', async () => {
  const { page } = bench;
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await until(() => !document.querySelector('#sample-tag').hidden && document.querySelector('#steps li'));
  assert.equal(await undoOff(), true);
});

const oneStep = { name: 'Opened', params: {}, features: [cylinder('one', 0).feature] };
const opensOverExample = async (part) => {
  const { page } = bench;
  await page.click('#example');
  await page.locator('#skip').waitFor();
  await until(() => document.querySelector('#steps li'));
  await openPart(part);
  await nameIs(part.name);
  assert.equal(await page.locator('#skip').isVisible(), false);
  assert.equal(await page.locator('#start').isVisible(), true);
  await wait(1500); // longer than the example takes to notice that it was ended
  await nameIs(part.name);
  await count(part.features.length);
  assert.equal(await page.locator('#sample-tag').isVisible(), false);
};

test('a wrong file leaves the example playing', async () => {
  const { page } = bench;
  await page.click('#example');
  await page.locator('#skip').waitFor();
  for (const wrong of ['no project', 'null', '{"part":{}}']) {
    await page.evaluate(() => (document.querySelector('#save-result').textContent = ''));
    await page.setInputFiles('#open', { name: 'wrong.json', mimeType: 'application/json', buffer: Buffer.from(wrong) });
    await until(() => /not a Talk CAD project/.test(document.querySelector('#save-result').textContent));
    assert.equal(await page.locator('#skip').isVisible(), true, wrong);
  }
  await until(() => document.querySelector('#steps li')); // it goes on to build
  assert.equal(await page.locator('#skip').isVisible(), true);
  await page.click('#skip');
});

test('a project opened while the example plays ends it and stays', async () => {
  await opensOverExample(twoSteps);
});

test('one Undo then brings back their own part from before the example', async () => {
  await opensOverExample(oneStep);
  await finishedIsBack();
});
