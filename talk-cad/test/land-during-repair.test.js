// What the pictures showed goes into the model while the answer before it is being repaired, and does not wait for that.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, gate, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'events.ndjson'), 'utf8').split('\n').slice(0, -1).map((l) => JSON.parse(l));
const block = [{ say: 'A block.' }, { param: 'deep', value: 20, source: 'said' }, { param: 'w', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 'deep' } } }];
const peg = (id, x, depth = 3) => ({ feature: { id, type: 'extrude', at: [x, 0, 10], depth, shape: { kind: 'rect', w: 3, h: 3 } } });
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt));
const sentWith = (words) => bench.asked.find((a) => a.prompt.split('NEW words:\n')[1]?.includes(words));
const shows = (name) => until((n) => Boolean(document.querySelector(`#steps li[data-step="${n}"]`)), name);
async function once(what, ms = 9000) {
  for (const end = Date.now() + ms; !what() && Date.now() < end; ) await wait(20);
  assert.ok(what(), String(what));
  return what();
}
const replied = (words) => once(() => events().find((e) => e.type === 'reply' && e.text.includes(words)));

// Says `words`, which get `answer`, and shows a new side that is studied beside them.
async function lookBeside(words, answer, side, look) {
  await idle();
  await wait(3200); // since the last look
  bench.answers = [answer];
  bench.looks = [look];
  const from = looks().length;
  await speak(words);
  await once(() => sentWith(words));
  await bench.page.evaluate((n) => (window.side = n), side);
  await once(() => looks().length > from);
}
const repairs = () => events().filter((e) => e.type === 'request' && e.task === 'repair').length;
const lastRepair = () => bench.asked.findLast((a) => !/No new words: they|NEW words:\n/.test(a.prompt));
const listed = (...want) => until((w) => JSON.stringify([...document.querySelectorAll('#steps li[data-step]')].map((li) => li.dataset.step).sort()) === JSON.stringify(w), want.sort());
const step = (id) => bench.page.evaluate((n) => JSON.parse(localStorage.getItem('talk-cad')).part.features.find((f) => f.id === n), id);

test('it starts with a block, a knob and a rib', async () => {
  bench.checks = [];
  bench.answers = [[...block, peg('knob', 0), peg('rib', -20)]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a small flat block with a knob and a rib');
  await listed('body', 'knob', 'rib');
  await until(() => document.querySelector('#rough-tag').hidden);
});

test('a look that ends during a repair lands at once, and the words that end that repair know of it', async () => {
  const [words, pictures, repair] = [gate(), gate(), gate()];
  const from = repairs();
  await lookBeside('There is a stud at the back', [{ wait: words.opened }, { say: 'A stud.' }, peg('stud', 30, 0)], 6, [{ wait: pictures.opened }, { say: 'I see a lip.' }, peg('lip', -30)]);
  bench.answers = [[{ wait: repair.opened }]];
  words.open();
  await once(() => repairs() === from + 1);
  pictures.open();
  await shows('lip');
  assert.equal(lastRepair().ended, null, 'the repair is still running');
  await replied('I see a lip.');
  bench.answers = [[{ say: 'A notch.' }, peg('notch', 10)]];
  await speak('And a notch beside it');
  await shows('notch');
  repair.open();
  await idle();
  assert.ok(sentWith('And a notch beside it').prompt.includes('"lip"'), 'asked with the new model');
  assert.deepEqual(bench.errors, []);
});

test('the repair wins over a look that landed beside it, and Undo takes back each of the two alone', async () => {
  const [words, pictures, more, repair, rest] = [gate(), gate(), gate(), gate(), gate()];
  await idle();
  const were = await bench.page.locator('#steps li[data-step]').evaluateAll((all) => all.map((li) => li.dataset.step));
  const without = were.filter((id) => id !== 'rib');
  const from = repairs();
  await lookBeside(
    'There is a pin at the front',
    [{ wait: words.opened }, { say: 'A pin.' }, peg('pin', 34, 0)],
    7,
    [{ wait: pictures.opened }, { say: 'I see a bump.' }, peg('bump', -34), peg('knob', 0, 6), peg('rib', -20, 6), { wait: more.opened }, peg('pin', 34, 8), peg('dot', 26)],
  );
  bench.answers = [[{ wait: repair.opened }, { say: 'Mended the pin.' }, peg('pin', 34, 2), { wait: rest.opened }, peg('knob', 0, 4), { remove: 'rib' }]];
  words.open();
  await once(() => repairs() === from + 1);
  pictures.open();
  await listed(...were, 'pin', 'bump');
  repair.open();
  await until(() => document.querySelector('#said').textContent === 'Mended the pin.');
  more.open(); // the repair has changed the part by now, and goes on
  await listed(...were, 'pin', 'bump', 'dot');
  assert.equal(lastRepair().ended, null, 'the repair is still running');
  rest.open();
  await listed(...without, 'pin', 'bump', 'dot');
  await idle();
  await wait(800);
  assert.equal((await step('pin')).depth, 2);
  assert.equal((await step('knob')).depth, 4);
  assert.equal(repairs(), from + 1);
  await bench.page.click('#undo');
  await listed(...without, 'pin');
  assert.equal((await step('pin')).depth, 2);
  assert.equal((await step('knob')).depth, 4);
  await bench.page.click('#undo');
  await listed(...were);
  assert.equal((await step('knob')).depth, 3);
  assert.deepEqual(bench.errors, []);
});

test('a step that a look brought during a repair is repaired after it', async () => {
  const [words, pictures, repair] = [gate(), gate(), gate()];
  const from = repairs();
  await lookBeside('There is a tab on the left', [{ wait: words.opened }, { say: 'A tab.' }, peg('tab', 18, 0)], 8, [{ wait: pictures.opened }, { say: 'I see a foot.' }, peg('foot', -26, 0), peg('toe', -10)]);
  bench.answers = [[{ wait: repair.opened }, peg('tab', 18)], [{ say: 'Mended the foot.' }, peg('foot', -26)]];
  words.open();
  await once(() => repairs() === from + 1);
  pictures.open();
  await shows('toe');
  repair.open();
  await until(() => document.querySelector('#said').textContent === 'Mended the foot.');
  await idle();
  await wait(800);
  assert.equal(repairs(), from + 2);
  assert.equal((await step('foot')).depth, 3);
  assert.equal((await step('tab')).depth, 3);
  assert.deepEqual(bench.errors, []);
});
