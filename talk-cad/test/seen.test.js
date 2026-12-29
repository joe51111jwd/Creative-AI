// Claude says which side each picture shows: the recording keeps it, the list ticks it and the model turns along.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, gate, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME)[0], 'events.ndjson'), 'utf8').split('\n').slice(0, -1).map((l) => JSON.parse(l));
const of = (type) => events().filter((e) => e.type === type);
async function written(type, count) {
  for (let i = 0; i < 160 && of(type).length < count; i++) await wait(50);
  assert.equal(of(type).length, count, type);
  return of(type);
}
async function once(what) {
  for (let i = 0; i < 160 && !what().length; i++) await wait(50);
  return what();
}
const block = [{ say: 'A rough block.' }, { param: 'w', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];
const turnTo = (side) => bench.page.evaluate((n) => (window.side = n), side);
const keeps = (count) => until((n) => document.querySelectorAll('#views button').length === n, count);
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt));
async function nextLook(from) {
  for (let i = 0; i < 200 && looks().length === from; i++) await wait(50);
  assert.equal(looks().length, from + 1);
}
const front = { picture: 1, side: 'front', open: false, pieces: ['body'], sure: true };
const taskOf = (seen) => of('request').find((e) => e.id === seen.cause)?.task;
const told = ({ picture, side, open, pieces, sure }) => ({ picture, side, open, pieces, sure });

test('what a look says of a picture is kept with its side', async () => {
  const turned = gate(); // so that the first look, right after the rough shape, is at the new side
  bench.answers = [[...block, { wait: turned.opened }]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await keeps(1);
  await speak('It is a small flat block.');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  const from = looks().length;
  // 2 is the MODEL picture and 99 is none, so neither has a side.
  bench.looks = [[{ say: 'I see the front.' }, { seen: [front, { ...front, picture: 2 }, { ...front, picture: 99 }] }]];
  await turnTo(1);
  await keeps(2);
  turned.open();
  await nextLook(from);
  const [seen] = await written('seen', 1);
  assert.deepEqual(told(seen), front);
  assert.equal(seen.view, of('view').at(-1).view);
  assert.equal(taskOf(seen), 'fill', 'the first look after a rough shape');
  await idle();
});

test('it also counts when words overtook the look that says so', async () => {
  const from = looks().length;
  const inside = { picture: 1, side: 'inside', open: true, pieces: ['body', 'lid'], sure: false };
  bench.looks = [[{ wait: 3000 }, { say: 'I see the inside.' }, { seen: [inside] }]];
  bench.answers = [[{ say: 'Noted.' }, { wait: 5000 }]];
  await turnTo(2);
  await keeps(3);
  await nextLook(from);
  await speak('that corner is a bit rounder');
  await until(() => document.querySelector('#said').textContent === 'Noted.');
  assert.equal(of('seen').length, 1, 'the look is still being answered');
  const seen = (await written('seen', 2))[1];
  assert.deepEqual(told(seen), inside);
  assert.equal(seen.view, of('view').at(-1).view);
  assert.equal(taskOf(seen), 'look');
  assert.equal(of('overtaken').at(-1).cause, seen.cause);
  await idle();
  const [reply] = await once(() => of('reply').filter((e) => e.text.includes('Noted.')));
  const all = events();
  assert.ok(all.findIndex((e) => e.id === seen.id) < all.findIndex((e) => e.id === reply.id), 'it did not wait for the words to be answered');
});

const ticked = () => bench.page.locator('.sides .seen').evaluateAll((all) => all.map((li) => li.dataset.side));
const glance = () => bench.page.locator('.glance li').evaluateAll((all) => all.filter((li) => li.checkVisibility()).map((li) => li.textContent));
const sides = () => of('side').map((e) => [e.side, e.by]);
// From the back the height stands to the right of the model and the width under its middle; no other side has both.
const facesBack = () => {
  const pane = document.querySelector('#pane').getBoundingClientRect();
  const [width, depth, height] = [...document.querySelectorAll('.dim')].map((el) => {
    const r = el.getBoundingClientRect();
    return el.hidden ? null : r.left + r.width / 2 - pane.left - pane.width / 2;
  });
  return depth === null && width !== null && Math.abs(width) < 2 && height > 2;
};

test('a side seen in the newest picture is ticked, and the model turns to it, without a word', async () => {
  assert.deepEqual(await ticked(), ['front'], 'the inside it was not sure of is not listed');
  assert.equal(await bench.page.locator('.sides li').count(), 6);
  assert.deepEqual(await glance(), ['Front, seen', 'Back', 'Left', 'Right', 'Top', 'Bottom'], 'the row on screen while the model builds');
  assert.equal(await bench.page.evaluate(facesBack), false);
  const [from, words] = [looks().length, of('heard').length];
  bench.looks = [[{ say: 'I see the back.' }, { seen: [{ ...front, side: 'back' }] }, { param: 'w', value: 120, source: 'guess' }]];
  await turnTo(3);
  await keeps(4);
  await nextLook(from);
  await until(facesBack);
  await idle();
  await wait(700); // longer than a turn takes
  assert.ok(await bench.page.evaluate(facesBack), 'also once the new size is in');
  assert.deepEqual(await ticked(), ['front', 'back']);
  await written('side', 2);
  assert.deepEqual(sides(), [['front', 'picture'], ['back', 'picture']]);
  assert.equal(of('heard').length, words);
});

test('an older picture ticks its side but leaves the view, and an unsure one does nothing', async () => {
  const count = of('seen').length;
  bench.answers = [[{ say: 'It matches.' }, { seen: [{ ...front, side: 'top', sure: false }, { ...front, picture: 3, side: 'left' }, { ...front, picture: 4, side: 'inside' }] }]];
  await bench.page.click('#compare');
  await written('seen', count + 3);
  await until(() => document.querySelector('.sides [data-side=inside]')?.textContent === 'Inside, seen');
  await idle();
  await wait(700);
  assert.deepEqual(await ticked(), ['front', 'back', 'left', 'inside']);
  assert.ok(await bench.page.evaluate(facesBack));
});

test('a side a picture ticked is not counted again when they name it, and their name wins', async () => {
  const count = of('seen').length;
  bench.answers = [[{ say: 'I see the right.' }, { seen: [{ ...front, side: 'right' }] }]];
  await speak('This is the left side');
  await until(() => ![...document.querySelectorAll('.dim')][1].hidden); // the view does turn
  await written('seen', count + 1);
  await idle();
  assert.equal(await bench.page.locator('.sides [data-side=left]').textContent(), 'Left side, seen');
  assert.deepEqual(sides().map(([side]) => side), ['front', 'back', 'left', 'inside']);
  assert.deepEqual(bench.errors, []);
});

test('pictures alone tick the whole list, and a side profile or holes join it once named', async () => {
  const open = () => bench.page.locator('.sides li:not(.seen)').allTextContents();
  assert.deepEqual(await open(), ['Right side', 'Top', 'Bottom']);
  const count = of('seen').length;
  bench.answers = [[{ say: 'It matches.' }, { seen: ['right', 'top', 'bottom'].map((side) => ({ ...front, picture: 3, side })) }]];
  await bench.page.click('#compare');
  await written('seen', count + 3);
  await until(() => !document.querySelector('.sides li:not(.seen)'));
  await idle();
  assert.deepEqual(await ticked(), ['front', 'back', 'left', 'right', 'top', 'bottom', 'inside']);
  assert.ok(sides().every(([, by]) => by === 'picture'), 'no tick needed a word');
  await speak('this is the side profile');
  await until(() => document.querySelector('.sides .seen[data-side=edge]')?.textContent === 'Edge-on, seen');
  await speak('look at the holes');
  await until(() => document.querySelector('.sides .seen[data-side=details]')?.textContent === 'Holes, slots, steps, seen');
  await written('side', 9);
  assert.deepEqual(sides().slice(-2), [['edge', 'said'], ['details', 'said']]);
  assert.deepEqual(await open(), []);
  await idle();
  assert.deepEqual(bench.errors, []);
});

test('New part clears the ticks in the row and in the list, and a side can be ticked again', async () => {
  assert.deepEqual(await glance(), ['Front, seen', 'Back, seen', 'Left, seen', 'Right, seen', 'Top, seen', 'Bottom, seen', 'Inside, seen']);
  assert.equal(await bench.page.locator('.glance li').evaluateAll((all) => new Set(all.map((li) => li.getBoundingClientRect().top)).size), 1, 'one line');
  assert.ok(await bench.page.locator('.glance li').evaluateAll((all) => all.every((li) => li.clientHeight < 2 * parseFloat(getComputedStyle(li).lineHeight))), 'no name is broken over two lines');
  assert.equal(await bench.page.locator('.glance :is(button, a, input)').count(), 0);
  await bench.page.click('#new');
  assert.deepEqual(await glance(), ['Front', 'Back', 'Left', 'Right', 'Top', 'Bottom']);
  assert.deepEqual(await ticked(), []);
  assert.equal(await bench.page.locator('.sides li').count(), 6);
  assert.doesNotMatch(await bench.page.locator('#ask-text').textContent(), /\b(front|back|left|right|top|bottom|inside)\b/i);
  await speak('this is the front');
  await until(() => document.querySelector('.glance .seen')?.textContent === 'Front, seen');
  assert.deepEqual(await ticked(), ['front']);
  assert.deepEqual(bench.errors, []);
});
