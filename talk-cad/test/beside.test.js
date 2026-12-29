// What the pictures showed goes into the model as soon as it is ready, also while the answer to later words is still coming in.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, gate, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const block = [{ say: 'A rough block.' }, { param: 'deep', value: 20, source: 'said' }, { param: 'w', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 'deep' } } }];
const peg = (id, x, more) => ({ feature: { id, type: 'extrude', at: [x, 0, 10], depth: 3, shape: { kind: 'rect', w: 4, h: 4 }, ...more } });
const wide = (value) => ({ param: 'w', value, source: 'said' });
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const ids = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.map((f) => f.id));
const listed = (...want) => until((w) => JSON.stringify([...document.querySelectorAll('#steps li[data-step]')].map((li) => li.dataset.step).sort()) === JSON.stringify(w), want.sort());
const working = () => bench.page.evaluate(() => document.querySelector('#said').classList.contains('busy'));

// A block with two pegs, and a look at a new side that words overtake. Both answers wait: the look for `pictures`, and
// the words, after `first`, for `words`.
let side = 0;
async function overtaken(look, first, rest) {
  const [pictures, words] = [gate(), gate()];
  await idle();
  await speak('new part');
  await until(() => !document.querySelector('#steps li'));
  bench.answers = [[...block, peg('left_peg', -15), peg('right_peg', 15)], [{ wait: words.opened }, ...rest]];
  bench.answers[1].unshift(...first);
  bench.looks = [[{ say: 'Nothing to add.' }], [{ wait: pictures.opened }, ...look]];
  const from = looks();
  await speak('It is a small flat block with two pegs.');
  await listed('body', 'left_peg', 'right_peg');
  for (let i = 0; i < 200 && looks() < from + 1; i++) await wait(50); // the tag comes a moment after the shape, and a side shown before this look would go along with it
  assert.equal(looks(), from + 1, 'the rough shape is filled in');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  side = (side + 1) % 12;
  await bench.page.evaluate((n) => (window.side = n + 4), side);
  for (let i = 0; i < 200 && looks() < from + 2; i++) await wait(50);
  assert.equal(looks(), from + 2, 'the new side is studied');
  await speak('Stretch it out to where my thumb is.');
  await dimsAre('90 mm', '20 mm', '13 mm');
  return { pictures, words };
}

test('a look that is ready goes in while the words after it are still being answered', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  // The words also send the knob the look has found, take a peg away, and build on a peg that the look has taken away.
  const { pictures, words } = await overtaken(
    [{ say: 'More pegs.' }, { param: 'w', value: 70, source: 'guess' }, peg('found', 25), peg('knob', 0), { remove: 'left_peg' }],
    [{ say: 'Longer.' }, wide(90)],
    [peg('button', 0), { remove: 'right_peg' }, peg('left_peg', -20), peg('later', -30)],
  );
  pictures.open();
  await listed('body', 'right_peg', 'found', 'knob');
  assert.ok(await working(), 'the words are still being answered');
  await dimsAre('90 mm', '20 mm', '13 mm');
  words.open();
  await listed('body', 'found', 'button', 'left_peg', 'later');
  await idle();
  assert.deepEqual((await ids()).sort(), ['body', 'button', 'found', 'later', 'left_peg']);
  await dimsAre('90 mm', '20 mm', '13 mm');
  await wait(800); // until it is on disk
  const all = events();
  const look = all.findLast((e) => e.type === 'request' && e.task === 'look');
  const sent = all.findLast((e) => e.type === 'request' && e.task === 'words');
  const landed = all.filter((e) => e.type === 'landed' && e.cause === look.id);
  assert.equal(landed.length, 1);
  assert.ok(landed[0].t < all.find((e) => e.type === 'reply' && e.cause === sent.id).t);
  assert.ok(!all.some((e) => e.type === 'request' && e.task === 'repair'), 'nothing of either answer went wrong');
});

test('one undo takes back what the look found, and the next one what the words did', async () => {
  await bench.page.click('#undo');
  await listed('body', 'button', 'left_peg', 'later');
  await dimsAre('90 mm', '20 mm', '13 mm');
  await bench.page.click('#undo');
  await listed('body', 'left_peg', 'right_peg');
  await dimsAre('77 mm', '20 mm', '13 mm');
});

test('Redo twice brings both back', async () => {
  await bench.page.click('#redo');
  await listed('body', 'button', 'left_peg', 'later');
  await dimsAre('90 mm', '20 mm', '13 mm');
  await bench.page.click('#redo');
  await listed('body', 'found', 'button', 'left_peg', 'later');
  await dimsAre('90 mm', '20 mm', '13 mm');
});

test('an undo while the words are still being answered takes back only what the look found', async () => {
  const { pictures, words } = await overtaken([{ say: 'One more.' }, peg('found', 25)], [{ say: 'Longer.' }, wide(90)], [peg('later', -30)]);
  pictures.open();
  await listed('body', 'left_peg', 'right_peg', 'found');
  assert.ok(await working());
  await bench.page.click('#undo');
  await listed('body', 'left_peg', 'right_peg');
  await dimsAre('90 mm', '20 mm', '13 mm');
  words.open();
  await bench.page.click('#undo');
  await dimsAre('77 mm', '20 mm', '13 mm');
});

test('what the look found is no undo step once the words have made all of it anew', async () => {
  const { pictures, words } = await overtaken([{ say: 'One more.' }, peg('found', 25)], [{ say: 'Longer.' }, wide(90)], [peg('found', 28)]);
  pictures.open();
  await listed('body', 'left_peg', 'right_peg', 'found');
  words.open();
  await idle();
  await bench.page.click('#undo');
  await listed('body', 'left_peg', 'right_peg');
  await dimsAre('77 mm', '20 mm', '13 mm');
});

test('a step they have taken out meanwhile stays away', async () => {
  const { pictures, words } = await overtaken(
    [{ say: 'Longer pegs.' }, peg('left_peg', -15, { depth: 6 }), peg('found_peg', 25)],
    [{ say: 'Longer.' }, wide(90)],
    [peg('later', -30)],
  );
  await speak('Remove the left peg');
  await listed('body', 'right_peg');
  assert.ok(await working(), 'the words are still being answered');
  pictures.open();
  await listed('body', 'right_peg', 'found_peg');
  await speak('Remove the found peg'); // also one that has only just come in
  await listed('body', 'right_peg');
  assert.ok(await working());
  words.open();
  await listed('body', 'right_peg', 'later');
  await idle();
  assert.deepEqual((await ids()).sort(), ['body', 'later', 'right_peg']);
});

test('what the words did after a change by hand stays until their own undo', async () => {
  for (const left of [['right_peg', 'found_peg', 'later'], ['right_peg', 'later'], ['left_peg', 'right_peg', 'later'], ['left_peg', 'right_peg']]) {
    await bench.page.click('#undo');
    await listed('body', ...left);
  }
  await dimsAre('77 mm', '20 mm', '13 mm');
  for (let i = 0; i < 4; i++) await bench.page.click('#redo');
  await listed('body', 'right_peg', 'later');
  await dimsAre('90 mm', '20 mm', '13 mm');
});

test('the lines of a look go in one by one while the words after it are still being answered', async () => {
  const [second, end] = [gate(), gate()];
  const { pictures, words } = await overtaken(
    [{ say: 'More pegs.' }, peg('one', 25), { wait: second.opened }, peg('two', -25), { wait: end.opened }, peg('three', 0)],
    [{ say: 'Longer.' }, wide(90)],
    [peg('button', 35)],
  );
  const open = () => bench.asked.findLast((a) => /No new words: they/.test(a.prompt)).ended === null;
  pictures.open();
  await listed('body', 'left_peg', 'right_peg', 'one');
  assert.ok(open() && await working());
  second.open();
  await listed('body', 'left_peg', 'right_peg', 'one', 'two');
  assert.ok(open() && await working(), 'neither answer has ended');
  // The words end first. The next ones know of what has come in, and take some of it away.
  words.open();
  await listed('body', 'left_peg', 'right_peg', 'one', 'two', 'button');
  await idle();
  assert.ok(open(), 'the look goes on');
  const later = gate();
  bench.answers = [[{ say: 'Without it.' }, { remove: 'one' }, { wait: later.opened }, peg('last', -35)]];
  await speak('I do not like the one near my thumb, lose it.');
  await listed('body', 'left_peg', 'right_peg', 'two', 'button');
  end.open();
  await listed('body', 'left_peg', 'right_peg', 'two', 'button', 'three');
  assert.ok(await working(), 'the later words are still being answered');
  later.open();
  await listed('body', 'left_peg', 'right_peg', 'two', 'button', 'three', 'last');
  await idle();
  assert.ok(!events().some((e) => e.type === 'request' && e.task === 'repair'), 'nothing went wrong');
});

test('a size set by hand between two lines of a look stays', async () => {
  const [second, end] = [gate(), gate()];
  const { pictures, words } = await overtaken(
    [{ say: 'More pegs.' }, peg('one', 25), { wait: second.opened }, { param: 'deep', value: 30, source: 'said' }, peg('two', -25), { wait: end.opened }],
    [{ say: 'Longer.' }, wide(90)],
    [peg('button', 35)],
  );
  pictures.open();
  await listed('body', 'left_peg', 'right_peg', 'one');
  await bench.page.fill('#size-deep', '24');
  await bench.page.press('#size-deep', 'Enter');
  await dimsAre('90 mm', '24 mm', '13 mm');
  second.open();
  await listed('body', 'left_peg', 'right_peg', 'one', 'two');
  await dimsAre('90 mm', '24 mm', '13 mm');
  assert.ok(await working(), 'the words are still being answered');
  words.open();
  end.open();
  await listed('body', 'left_peg', 'right_peg', 'one', 'two', 'button');
  await idle();
  await dimsAre('90 mm', '24 mm', '13 mm');
});

test('a comparison that is ready goes in the same way', async () => {
  const [pictures, words] = [gate(), gate()];
  const checks = () => bench.asked.filter((a) => /whether the model matches the real part/.test(a.prompt)).length;
  for (const n of [1, 2, 3]) {
    const before = await bench.page.evaluate((to) => ((window.side = to), [...document.querySelectorAll('#views img')].at(-1)?.src), side + 4 + n);
    await until((src) => [...document.querySelectorAll('#views img')].at(-1)?.src !== src, before);
  }
  for (let seen = -1; seen !== bench.asked.length; ) {
    seen = bench.asked.length;
    await wait(4000);
    await idle();
  }
  const from = checks();
  const six = [1, 2, 3, 4, 5, 6].map((i) => peg(`row_${i}`, i * 6 - 20, { at: [i * 6 - 20, 7, 10] }));
  bench.answers = [[{ say: 'Six more pegs.' }, ...six], [{ wait: pictures.opened }, { say: 'One more.' }, peg('compared', 38)], [{ say: 'Longer.' }, wide(95), { wait: words.opened }, peg('last', -38)]];
  await speak('There are six more pegs in a row');
  for (let i = 0; i < 500 && checks() === from; i++) await wait(50);
  assert.equal(checks(), from + 1);
  await speak('Stretch it a little more, to my finger.');
  await dimsAre('95 mm', '24 mm', '13 mm');
  const were = await ids();
  pictures.open();
  await listed(...were, 'compared');
  assert.ok(await working(), 'the words are still being answered');
  words.open();
  await listed(...were, 'compared', 'last');
  await idle();
  assert.deepEqual(bench.errors, []);
});

const repairs = () => events().filter((e) => e.type === 'request' && e.task === 'repair').length;
const landings = () => events().filter((e) => e.type === 'landed').length;
const depthOf = (id) => bench.page.evaluate((i) => JSON.parse(localStorage.getItem('talk-cad')).part.features.find((f) => f.id === i)?.depth, id);
async function comes(what) {
  for (const end = Date.now() + 9000; !(await what()) && Date.now() < end; ) await wait(20);
  assert.ok(await what(), String(what));
}

test('a comparison that is ready goes in while the answer before it is being repaired', async () => {
  const [pictures, repair] = [gate(), gate()];
  const checks = () => bench.asked.filter((a) => /whether the model matches the real part/.test(a.prompt)).length;
  const [from, mended] = [checks(), repairs()];
  const six = [1, 2, 3, 4, 5, 6].map((i) => peg(`edge_${i}`, i * 6 - 20, { at: [i * 6 - 20, -7, 10] }));
  bench.answers = [
    [{ say: 'Six at the other edge.' }, ...six],
    [{ wait: pictures.opened }, { say: 'A hook.' }, peg('hook', 30), peg('compared', 38, { depth: 6 }), peg('edge_1', -14, { at: [-14, -7, 10], depth: 5 })],
    [{ say: 'Longer.' }, wide(105), peg('stud', 46, { depth: 0 })],
    [{ wait: repair.opened }, peg('stud', 46), peg('edge_1', -14, { at: [-14, -7, 10], depth: 4 }), peg('brace', -46)],
  ];
  await speak('There are six more pegs along the other edge');
  for (let i = 0; i < 500 && checks() === from; i++) await wait(50);
  assert.equal(checks(), from + 1);
  await speak('Stretch it again, to my other finger.');
  await comes(() => repairs() > mended);
  pictures.open();
  await until(() => document.querySelector('#steps li[data-step="hook"]'));
  await comes(async () => (await depthOf('compared')) === 6 && (await depthOf('edge_1')) === 5);
  assert.ok(await working(), 'the repair is still running');
  repair.open();
  await until(() => document.querySelector('#steps li[data-step="brace"]'));
  await idle();
  // The repair changed one of the same steps later, so there it wins. The rest of what the comparison did stays.
  await comes(async () => (await depthOf('edge_1')) === 4 && (await depthOf('compared')) === 6 && (await depthOf('stud')) === 3);
  assert.ok((await ids()).includes('hook'));
  await wait(800); // until it is on disk
  assert.equal(repairs(), mended + 1);
  await bench.page.click('#undo');
  await until(() => !document.querySelector('#steps li[data-step="hook"]'));
  await comes(async () => (await depthOf('compared')) === 3 && (await depthOf('edge_1')) === 4 && (await depthOf('stud')) === 3 && (await depthOf('brace')) === 3);
  await dimsAre('105 mm', '24 mm', '14 mm');
});

test('an undo during the repair takes back only what the look found', async () => {
  const { pictures, words } = await overtaken([{ say: 'One more.' }, peg('found', 25)], [{ say: 'Longer.' }, wide(90)], [peg('stud', 35, { depth: 0 })]);
  const mended = repairs();
  bench.answers = [[{ wait: gate().opened }]];
  words.open();
  await comes(() => repairs() > mended);
  pictures.open();
  await until(() => document.querySelector('#steps li[data-step="found"]'));
  assert.ok(await working(), 'the repair is still running');
  await bench.page.click('#undo');
  await until(() => !document.querySelector('#steps li[data-step="found"]'));
  await dimsAre('90 mm', '20 mm', '13 mm');
});

test('what a look brings during a repair is mended after it', async () => {
  const { pictures, words } = await overtaken([{ say: 'One more.' }, peg('found', 25, { depth: 0 })], [{ say: 'Longer.' }, wide(90)], [peg('stud', 35, { depth: 0 })]);
  const [mended, landed, repair] = [repairs(), landings(), gate()];
  bench.answers = [[{ wait: repair.opened }, peg('stud', 35)], [peg('found', 25)]];
  words.open();
  await comes(() => repairs() > mended);
  pictures.open();
  await comes(() => landings() > landed);
  assert.equal(repairs(), mended + 1);
  repair.open();
  await comes(async () => (await depthOf('stud')) === 3 && (await depthOf('found')) === 3);
  await idle();
  await wait(800); // until it is on disk
  assert.equal(repairs(), mended + 2);
  assert.deepEqual(bench.errors, []);
});
