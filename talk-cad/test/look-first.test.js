// The first whole model replaces the rough sketch at once, while the words said meanwhile have no answer yet.
import assert from 'node:assert/strict';
import { bench, dimsAre, gate, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const block = [{ say: 'A rough block.' }, { param: 'deep', value: 20, source: 'said' }, { param: 'w', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 'deep' } } }];
const hole = { feature: { id: 'side_hole', type: 'hole', axis: '-Z', at: [25, 0, 10], d: 5 } };
const boss = (id, depth) => ({ feature: { id, type: 'extrude', at: [0, 0, 9], depth: depth + 1, shape: { kind: 'circle', d: 8 } } });
const idIn = (prompt) => /\b(new_\d+)"/.exec(prompt.split('---- NOW ----')[1])[1];
const standIn = (prompt) => [boss(idIn(prompt), 5), { say: 'A boss.' }];
const tall = (prompt) => boss(idIn(prompt), 12);
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const asking = (words) => bench.asked.filter((a) => a.prompt.split('NEW words:\n')[1]?.includes(words));
const ids = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.map((f) => f.id));
const savedAs = (...want) => until((w) => JSON.stringify(JSON.parse(localStorage.getItem('talk-cad')).part.features.map((f) => f.id)) === JSON.stringify(w), want).catch(async () => assert.deepEqual(await ids(), want));
const count = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
async function soon(done, what) {
  for (const end = Date.now() + 9000; !done(); await wait(20)) assert.ok(Date.now() < end, what);
}

// A new sketch, whose whole model comes once `look` opens.
async function sketch(look, ...answers) {
  await idle();
  await speak('new part');
  bench.quicks = [];
  bench.answers = [block, ...answers];
  bench.looks = [[{ wait: look.opened }, { say: 'There is a hole.' }, hole]];
  const from = looks();
  await speak('It is a small flat block.');
  await dimsAre('77 mm', '20 mm', '10 mm');
  await soon(() => looks() > from, 'the pictures are studied');
}

test('the whole model shows while the words have no answer yet, and they are asked anew about it', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  const [look, never, again] = [gate(), gate(), gate()];
  const words = 'There is a tall boss in the middle.';
  await sketch(look, [{ wait: never.opened }], (prompt) => [{ wait: again.opened }, { say: 'A tall boss.' }, tall(prompt)]);
  await speak(words);
  await soon(() => asking(words).length === 1, 'the words are sent');
  look.open();
  await count(2);
  await savedAs('body', 'side_hole');
  await soon(() => asking(words).length === 2, 'the words are asked anew');
  const [first, second] = asking(words);
  assert.ok(first.ended, 'the first question was stopped');
  assert.doesNotMatch(first.prompt, /side_hole/);
  assert.match(second.prompt, /side_hole/);
  const quoted = ({ prompt }) => prompt.split('\n').filter((l) => l.includes(`finished saying "${words}"`)).length;
  assert.ok(quoted(first) > 0);
  assert.equal(quoted(second), quoted(first), 'with the picture of the sentence');
  await count(2); // on show before the first line of the new answer
  again.open();
  await count(3);
  await idle();
  await dimsAre('77 mm', '20 mm', '22 mm');
  await wait(1500); // longer than it waits before asking about words
  assert.equal(asking(words).length, 2);
  await bench.page.click('#undo');
  await count(2);
  await bench.page.click('#undo');
  await count(1);
  never.open();
});

test('a stand-in that is on show comes back on the whole model, and none is left in the end', async () => {
  const [look, never, again] = [gate(), gate(), gate()];
  const words = 'There is a second boss in the middle.';
  await sketch(look, [{ wait: never.opened }], (prompt) => [{ wait: again.opened }, { say: 'A tall boss.' }, tall(prompt)]);
  bench.quicks = [standIn, standIn];
  await speak(words);
  await count(2);
  await soon(() => asking(words).length === 1, 'the words are sent');
  look.open();
  await soon(() => asking(words).length === 2, 'the words are asked anew');
  await count(3); // the block, the hole and the new stand-in
  assert.match(asking(words)[1].prompt, /side_hole/);
  again.open();
  await dimsAre('77 mm', '20 mm', '22 mm');
  await idle();
  await count(3);
  await bench.page.click('#undo');
  await count(2);
  await bench.page.click('#undo');
  await count(1);
  await savedAs('body'); // without the stand-in of the sketch
  never.open();
});

test('a quick question that is running goes on, and its stand-in lands on the whole model', async () => {
  const [look, never, again, quick] = [gate(), gate(), gate(), gate()];
  const words = 'There is a third boss in the middle.';
  await sketch(look, [{ wait: never.opened }], (prompt) => [{ wait: again.opened }, { say: 'A tall boss.' }, tall(prompt)]);
  bench.quicks = [(prompt) => [{ wait: quick.opened }, ...standIn(prompt)]];
  const from = bench.quick.length;
  await speak(words);
  await soon(() => asking(words).length === 1 && bench.quick.length === from + 1, 'both questions are sent');
  look.open();
  await count(2);
  await soon(() => asking(words).length === 2, 'the words are asked anew');
  assert.equal(bench.quick.at(-1).ended, null, 'the quick question was not stopped');
  quick.open();
  await count(3);
  again.open();
  await dimsAre('77 mm', '20 mm', '22 mm');
  await idle();
  assert.equal(bench.quick.length, from + 1);
  await savedAs('body', 'side_hole', idIn(bench.quick.at(-1).prompt));
  await bench.page.click('#undo');
  await count(2);
  never.open();
});

test('the whole model takes the place of the sketch while an answer goes on, with what that has changed so far', async () => {
  const [look, rest] = [gate(), gate()];
  const words = 'It is 90 wide, and there is a fourth boss.';
  const peg = { feature: { id: 'peg', type: 'extrude', at: [-25, 0, 9], depth: 21, shape: { kind: 'circle', d: 4 } } };
  await sketch(look, (prompt) => [{ say: 'Wider, with a boss.' }, { param: 'w', value: 90, source: 'said' }, tall(prompt), { wait: rest.opened }, peg]);
  bench.looks[0]?.splice(2, 0, { param: 'w', value: 70, source: 'guess' });
  await speak(words);
  await dimsAre('90 mm', '20 mm', '22 mm');
  await count(2);
  look.open();
  await count(3);
  const boss = idIn(asking(words)[0].prompt);
  await savedAs('body', 'side_hole', boss);
  await dimsAre('90 mm', '20 mm', '22 mm');
  assert.ok(await bench.page.locator('#rough-tag').isHidden(), 'it is no rough shape any more');
  assert.equal(asking(words)[0].ended, null, 'the question goes on');
  rest.open();
  await count(4);
  await idle();
  await dimsAre('90 mm', '20 mm', '30 mm');
  await wait(1500); // longer than it waits before asking about words
  assert.equal(asking(words).length, 1);
  await bench.page.click('#undo');
  await savedAs('body', 'side_hole');
  await bench.page.click('#undo');
  await savedAs('body');
  await dimsAre('77 mm', '20 mm', '10 mm');
});

test('a stand-in stays on show when its answer has only said something so far', async () => {
  const [look, rest] = [gate(), gate()];
  const words = 'There is a fifth boss in the middle.';
  await sketch(look, (prompt) => [{ say: 'Looking at the boss.' }, { wait: rest.opened }, tall(prompt)]);
  bench.quicks = [standIn];
  await speak(words);
  await count(2);
  await until(() => document.querySelector('#said').textContent === 'Looking at the boss.' || document.querySelector('#said').textContent === 'A boss.');
  await wait(300);
  look.open();
  await savedAs('body', 'side_hole', idIn(asking(words)[0].prompt));
  await dimsAre('77 mm', '20 mm', '15 mm');
  rest.open();
  await dimsAre('77 mm', '20 mm', '22 mm');
  await idle();
  assert.equal(asking(words).length, 1);
  await bench.page.click('#undo');
  await savedAs('body', 'side_hole');
});

test('an answer that no longer fits the whole model is asked for once more', async () => {
  const [look, rest] = [gate(), gate()];
  const words = 'There is a hole on the right side.';
  const wider = { feature: { ...hole.feature, d: 9 } };
  await sketch(look, [{ say: 'A hole.' }, { wait: rest.opened }, wider, { say: 'Not reached.' }], [{ say: 'It is wider now.' }, wider]);
  await speak(words);
  await until(() => document.querySelector('#said').textContent === 'A hole.');
  look.open();
  await savedAs('body', 'side_hole');
  assert.equal(asking(words)[0].ended, null, 'nothing misfits so far');
  rest.open();
  await soon(() => asking(words).length === 2, 'the words are asked anew');
  assert.match(asking(words)[1].prompt, /side_hole/);
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.features[1]?.d === 9);
  await idle();
  await wait(1500);
  assert.equal(asking(words).length, 2);
  await savedAs('body', 'side_hole');
});

test('an earlier sentence that the whole model lacks is asked again beside the one being answered', async () => {
  const [look, rest] = [gate(), gate()];
  const [first, second] = ['There is a peg on the left.', 'There is a sixth boss in the middle.'];
  const peg = { feature: { id: 'peg', type: 'extrude', at: [-25, 0, 9], depth: 6, shape: { kind: 'circle', d: 4 } } };
  await sketch(look, [{ say: 'A peg.' }, peg], (prompt) => [tall(prompt), { wait: rest.opened }], ...Array(2).fill((prompt) => (prompt.split('NEW words:\n')[1].includes(first) ? [peg] : [tall(prompt)])));
  await speak(first);
  await count(2);
  await idle();
  await speak(second);
  await count(3);
  look.open();
  await soon(() => asking(second).length === 2, 'the words are asked anew');
  await soon(() => asking(first).length === 2, 'and so is the sentence before them');
  assert.ok(asking(second)[0].ended, 'the first question was stopped');
  assert.notEqual(asking(second)[1], asking(first)[1], 'each in a request of its own');
  await count(4);
  await idle();
  await wait(1500);
  assert.deepEqual([asking(first).length, asking(second).length], [2, 2]);
  rest.open();
});

test('the page logged no errors', () => assert.deepEqual(bench.errors, []));
