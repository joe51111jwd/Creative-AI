// A look that is all in goes into the model at once, however many sentences are being answered. While one that replaces a rough
// sketch is on its way only one sentence is, and the next is sent once that look is in or dropped.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, gate, idle, openPage, size, speak, steadyCamera, test, until, wait } from './page.js';

openPage(`(${steadyCamera})();
  // A CAD engine that takes window.slow ms longer over everything.
  window.Worker = class extends Worker {
    postMessage(...given) { setTimeout(() => super.postMessage(...given), window.slow ?? 0); }
  };`);
const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const block = [{ say: 'A rough block.' }, { param: 'deep', label: 'Depth', value: 20, source: 'said' }, { param: 'w', label: 'Width', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 'deep' } } }];
const peg = (id, x) => ({ feature: { id, type: 'extrude', at: [x, 0, 10], depth: 3, shape: { kind: 'rect', w: 3, h: 3 } } });
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const newWords = (a) => a.prompt.split('NEW words:\n')[1] ?? '';
const sentWith = (words) => bench.asked.filter((a) => newWords(a).includes(words));
const names = () => bench.page.locator('#steps li').evaluateAll((all) => all.map((li) => li.dataset.step));
async function comes(what, ms = 9000) {
  for (const end = Date.now() + ms; !what() && Date.now() < end; ) await wait(20);
  assert.ok(what(), String(what));
}

// With a look under way: a sentence overtakes it, a second one is said, the look ends and goes in, and only then the first is answered.
// `anew`: the look replaces a sketch, so the second waits for it, and the first is asked anew beside that. Otherwise the second is sent at once.
async function twoSentences({ look, name, first, second, anew = false }) {
  const words = gate();
  bench.answers = [[{ wait: words.opened }, ...first.answer], [{ wait: words.opened }, ...second.answer]];
  await speak(first.text);
  await comes(() => sentWith(first.text).length);
  await speak(second.text);
  if (!anew) await comes(() => sentWith(second.text).length);
  look.open();
  await comes(() => events().some((e) => e.type === 'reply' && e.text.includes(name)));
  await wait(300);
  assert.ok((await names()).includes(name), 'it goes in while the words are being answered');
  await bench.page.evaluate(() => (window.slow = 1500)); // so the second sentence is due during the rebuild
  words.open();
  await comes(() => sentWith(second.text).length);
  const [next] = sentWith(second.text);
  if (anew) assert.ok(next.prompt.includes(name), 'the request is about the model with what the look found');
  await bench.page.evaluate(() => (window.slow = 0));
  await until((id) => document.querySelector(`#steps li[data-step="${id}"]`), second.name);
  await idle();
  await comes(() => events().some((e) => e.type === 'reply' && e.text.includes(second.name))); // the recording is written a little later
  const all = events();
  const asked = all.findLast((e) => e.type === 'request' && ['look', 'fill'].includes(e.task) && all.some((r) => r.type === 'reply' && r.cause === e.id && r.text.includes(name)));
  const landed = all.filter((e) => e.type === 'landed' && e.cause === asked.id);
  assert.equal(landed.length, 1);
  const lastSent = all.findLastIndex((e) => e.type === 'request' && e.task === 'words');
  assert.equal(all.indexOf(landed[0]) < lastSent, anew, 'only one that replaces a sketch has the words asked after it');
  return next;
}

test('a look that replaces a rough sketch goes in first, and the words it lacks are asked again beside the ones that wait', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  const look = gate();
  bench.answers = [block];
  bench.looks = [[{ wait: look.opened }, { say: 'Filled in.' }, peg('fromfill', 25)]];
  await speak('It is a small flat block');
  await comes(looks);
  await dimsAre('77 mm', '20 mm', '10 mm');
  await size('Width').fill('95');
  await size('Width').press('Enter');
  const next = await twoSentences({
    look, name: 'fromfill', anew: true,
    first: { text: 'There is a peg on the left', answer: [{ say: 'A peg.' }, peg('leftpeg', -25)] },
    second: { text: 'And there is one in the middle', name: 'midpeg', answer: [{ say: 'Both pegs.' }, peg('leftpeg', -25), peg('midpeg', 0)] },
  });
  assert.doesNotMatch(newWords(next), /There is a peg on the left/);
  await wait(1500); // longer than it waits before asking about words
  await idle();
  assert.equal(sentWith('There is a peg on the left').length, 2, 'the sentence the look did not know is asked again');
  assert.equal(sentWith('And there is one in the middle').length, 1);
  assert.deepEqual((await names()).sort(), ['body', 'fromfill', 'leftpeg', 'midpeg']);
  assert.equal(await size('Width').inputValue(), '95 mm', 'the size set by hand is kept');
});

test('a look at a new side goes in while two sentences are being answered, as an undo step of its own', async () => {
  await wait(3000); // since the last look
  const look = gate();
  bench.looks = [[{ wait: look.opened }, { say: 'One more.' }, peg('fromlook', 35)]];
  const from = looks();
  await bench.page.evaluate(() => (window.side = 1));
  await comes(() => looks() > from);
  await twoSentences({
    look, name: 'fromlook',
    first: { text: 'There is a peg near the left end', answer: [{ say: 'A peg.' }, peg('endpeg', -35)] },
    second: { text: 'And there is one more beside the middle', name: 'lastpeg', answer: [{ say: 'The last peg.' }, peg('lastpeg', 10)] },
  });
  const has = async (...want) => assert.deepEqual((await names()).filter((id) => ['endpeg', 'fromlook', 'lastpeg'].includes(id)).sort(), want);
  await has('endpeg', 'fromlook', 'lastpeg');
  for (const words of ['There is a peg near the left end', 'And there is one more beside the middle']) assert.equal(sentWith(words).length, 1, 'neither is asked again');
  await bench.page.click('#undo');
  await has('endpeg', 'fromlook');
  await bench.page.click('#undo');
  await has('endpeg');
  assert.deepEqual(bench.errors, []);
});

test('a sentence that waits is sent at once when the fill before it is dropped', async () => {
  await idle();
  await speak('new part');
  await until(() => !document.querySelectorAll('#steps li').length);
  const box = (id, w, x = 0) => ({ feature: { id, type: 'extrude', depth: 10, at: [x, 0, 0], shape: { kind: 'rect', w, h: 20 } } });
  const [fill, words] = [gate(), gate()];
  bench.answers = [
    [{ say: 'Three blocks.' }, box('one', 30), box('two', 30, 30), box('three', 30, 60)],
    [{ say: 'One long bar with a post.' }, box('one', 120), { remove: 'two' }, { remove: 'three' }, { wait: words.opened }, box('post', 10, 65)],
    [{ say: 'A knob.' }, peg('knob', 0)],
  ];
  bench.looks = [[{ wait: fill.opened }, { say: 'Filled in.' }, box('one', 32), peg('fromlate', 5)]];
  const from = looks();
  await speak('It is a row of three blocks');
  await comes(() => looks() > from);
  await dimsAre('90 mm', '20 mm', '10 mm');
  await speak('Out to where my finger is');
  await comes(() => sentWith('Out to where my finger is').length);
  await dimsAre('120 mm', '20 mm', '10 mm'); // the sketch is redesigned before the fill is in
  await speak('And there is a knob on top of it');
  fill.open();
  await comes(() => events().some((e) => e.type === 'reply' && e.text.includes('fromlate')));
  await bench.page.evaluate(() => (window.slow = 1500));
  words.open();
  await comes(() => sentWith('And there is a knob on top of it').length);
  await bench.page.evaluate(() => (window.slow = 0));
  await until(() => document.querySelector('#steps li[data-step="knob"]'));
  await idle();
  const all = events();
  const dropped = all.findIndex((e) => e.type === 'dropped' && e.task === 'fill');
  const next = all.findLastIndex((e) => e.type === 'request' && e.task === 'words');
  assert.ok(dropped >= 0 && dropped < next, 'the fill was dropped first');
  assert.ok(all[next].t - all[dropped].t < 1000, `${all[next].t - all[dropped].t} ms`);
  assert.deepEqual((await names()).sort(), ['knob', 'one', 'post']);
  assert.equal(sentWith('Out to where my finger is').length, 1);
  assert.equal(sentWith('And there is a knob on top of it').length, 1);
  assert.deepEqual(bench.errors, []);
});
