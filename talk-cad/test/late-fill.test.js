// The first full version of a part that is still being worked out from the pictures when words change its rough sketch.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, gate, idle, openPage, size, speak, steadyCamera, steps, test, until, wait } from './page.js';

openPage(`(${steadyCamera})()`);
const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const box = (id, w, x = 0) => ({ feature: { id, type: 'extrude', depth: 10, at: [x, 0, 0], shape: { kind: 'rect', w, h: 20 } } });
const sketch = [{ say: 'Three blocks.' }, box('one', 30), box('two', 30, 30), box('three', 30, 60)];
const hole = { feature: { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 5 } };
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const names = () => bench.page.locator('#steps li').evaluateAll((all) => all.map((li) => li.dataset.step).sort());
const roughTag = () => bench.page.locator('#rough-tag').isVisible();

// A sketch of three blocks, with a fill under way that finds a hole once `pictures` is opened, and then words that are answered with `answer`.
async function wordsDuringFill(pictures, ...answers) {
  bench.answers = [sketch, ...answers];
  bench.looks = [[{ wait: pictures.opened }, { say: 'There is a hole.' }, box('one', 32), hole]];
  const from = looks();
  await speak('It is a row of three blocks.');
  await dimsAre('90 mm', '20 mm', '10 mm');
  for (let i = 0; i < 100 && looks() === from; i++) await wait(50);
  assert.equal(looks(), from + 1);
  await speak('Out to where my finger is.');
}

test('a fill that lands after words have redesigned the sketch is dropped', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  const pictures = gate();
  await wordsDuringFill(pictures, [{ say: 'One long bar with a post.' }, box('one', 120), { remove: 'two' }, { remove: 'three' }, box('post', 10, 65)]);
  await dimsAre('130 mm', '20 mm', '10 mm');
  await idle();
  assert.ok(await roughTag(), 'the fill is still awaited');
  const asked = bench.asked.length;

  pictures.open();
  await until(() => document.querySelector('#rough-tag').hidden);
  await wait(3000); // longer than it waits before asking about words or pictures
  await dimsAre('130 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 2);
  assert.equal(bench.asked.length, asked, 'nothing is asked again');
  const all = events();
  const fill = all.findLast((e) => e.type === 'request' && e.task === 'fill');
  assert.deepEqual(all.filter((e) => e.type === 'dropped').map((e) => [e.cause, e.task, e.why]), [[fill.id, 'fill', 'words have redesigned the sketch since']]);
  assert.ok(!all.some((e) => e.type === 'landed' && e.cause === fill.id));

  await bench.page.click('#undo');
  await dimsAre('90 mm', '20 mm', '10 mm'); // the words are still the last step to undo
});

test('a fill still lands after words that changed one step of three', async () => {
  await speak('new part');
  await until(() => !document.querySelectorAll('#steps li').length);
  const pictures = gate();
  const longer = [{ say: 'The last one is longer.' }, box('three', 50, 70)];
  await wordsDuringFill(pictures, longer, longer);
  await dimsAre('110 mm', '20 mm', '10 mm');
  await idle();
  pictures.open();
  await until(() => document.querySelectorAll('#steps li').length === 4 && document.querySelector('#rough-tag').hidden);
  await dimsAre('111 mm', '20 mm', '10 mm'); // the wider first block of the fill, and the longer last one of the words
  assert.equal(events().filter((e) => e.type === 'dropped').length, 1, 'only the one before');
  assert.deepEqual(bench.errors, []);
});

test('a fill still lands after a sentence that only sets the wall of both steps of a sketch, and has that wall', async () => {
  await idle();
  await speak('new part');
  await until(() => !document.querySelectorAll('#steps li').length);
  const from = events().length;
  const [pictures, again] = [gate(), gate()];
  const wall = (value, source) => ({ param: 'wall', label: 'Wall', value, source });
  const tray = (t) => ({ feature: { ...box('tray', 60).feature, hollow: { t, open: ['+Z'] } } });
  const lid = (t) => ({ feature: { id: 'lid', type: 'cylinder', group: 'lid', at: [0, 0, 10], d: 20, h: 5, hollow: { t, open: ['-Z'] } } });
  const thicker = [{ say: 'Thicker walls.' }, wall(2.5, 'said'), tray('wall'), lid('wall')];
  bench.answers = [[{ say: 'A tray with a lid.' }, tray(2), lid(2)], thicker, [{ wait: again.opened }, ...thicker]];
  bench.looks = [[{ wait: pictures.opened }, { say: 'There is a hole.' }, wall(2, 'guess'), tray('wall'), lid('wall'), { feature: { ...hole.feature, at: [25, 0, 10], depth: 'through' } }]];
  const before = looks();
  await speak('It is a tray with a round lid.');
  for (let i = 0; i < 100 && looks() === before; i++) await wait(50);
  await speak('The walls are 2.5 mm thick.');
  await until(() => document.querySelector('#said').textContent === 'Thicker walls.');
  await idle();
  assert.equal(await steps(), 2);

  pictures.open();
  await until(() => document.querySelectorAll('#steps li').length === 3 && document.querySelector('#rough-tag').hidden);
  assert.equal(await size('Wall').inputValue(), '2.5 mm', 'before the sentence is answered again');
  again.open();
  await idle();
  assert.deepEqual(await names(), ['h', 'lid', 'tray']);
  assert.equal(await size('Wall').inputValue(), '2.5 mm');
  await wait(800); // until it is on disk
  assert.ok(!events().slice(from).some((e) => e.type === 'dropped'));
  assert.deepEqual(bench.errors, []);
});

// Three blocks whose fill ends while words that redesign them are being answered, with `post` in that answer.
// `meanwhile` comes before the answer. Returns what was recorded from the moment the fill was dropped.
async function fillEndsDuringWords(post, answers, meanwhile, shown) {
  await idle();
  await speak('new part');
  await until(() => !document.querySelectorAll('#steps li').length);
  const from = events().length;
  const [pictures, words] = [gate(), gate()];
  await wordsDuringFill(pictures, [{ say: 'A bar with a post.' }, box('one', 120), { remove: 'two' }, { remove: 'three' }, { wait: words.opened }, post], ...answers);
  for (let i = 0; i < 100 && !/NEW words:\n[^]*Out to where my finger is/.test(bench.asked.at(-1).prompt); i++) await wait(50);
  await dimsAre('120 mm', '20 mm', '10 mm'); // redesigned already, or the fill would go in beneath the words
  pictures.open();
  const since = () => events().slice(from);
  for (let i = 0; i < 100 && !since().some((e) => e.type === 'reply' && /There is a hole/.test(e.text)); i++) await wait(50);
  await meanwhile?.();
  assert.ok(!since().some((e) => e.type === 'dropped'), 'the words are still being answered');
  words.open();
  await until((text) => document.querySelector('#said').textContent === text, shown);
  await idle();
  await wait(800); // until it is on disk
  const all = since();
  const dropped = all.findIndex((e) => e.type === 'dropped');
  assert.ok(dropped >= 0, 'the fill was dropped');
  assert.ok(!all.some((e) => e.type === 'landed'));
  assert.equal(await roughTag(), false);
  return all.slice(dropped);
}

test('words that wait are sent when a fill that ended during an answer is dropped', async () => {
  const after = await fillEndsDuringWords(box('post', 10, 65), [[{ say: 'A knob.' }, box('knob', 5, -70)]], async () => {
    await speak('And a knob in the middle');
    await wait(400); // longer than it waits before asking about words
  }, 'A knob.');
  const next = after.find((e) => e.type === 'request' && e.task !== 'quick');
  assert.equal(next.task, 'words');
  assert.ok(next.t - after[0].t < 1500, `${next.t - after[0].t} ms`);
  assert.deepEqual(await names(), ['knob', 'one', 'post']);
});

test('a refused step is repaired when a fill that ended during its answer is dropped', async () => {
  const flat = { feature: { ...box('post', 10, 65).feature, depth: 0 } };
  const after = await fillEndsDuringWords(flat, [[{ say: 'Mended the post.' }, box('post', 10, 65)]], null, 'Mended the post.');
  assert.deepEqual(after.filter((e) => e.type === 'request' && e.task !== 'quick').map((e) => e.task), ['repair']);
  assert.deepEqual(await names(), ['one', 'post']);
  assert.deepEqual(bench.errors, []);
});
