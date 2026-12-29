// A look that has ended goes into the model before a repair or the next words are sent: at once beside an answer, and during a repair as soon as words end that.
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
// The look that said `look` was in the model before the last request for `task` went out.
function landedBefore(task, look) {
  const all = events();
  const { cause } = all.find((e) => e.type === 'reply' && e.text.includes(look));
  const landed = all.findIndex((e) => e.type === 'landed' && e.cause === cause);
  const next = all.findLastIndex((e) => e.type === 'request' && e.task === task);
  assert.ok(landed >= 0, 'it landed');
  assert.ok(next > landed, `landed at ${landed}, the next request at ${next}`);
}

test('a look that ended during an answer lands before its repair, also with later words on their way', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a small flat block');
  await shows('body');
  await until(() => document.querySelector('#rough-tag').hidden);
  const words = gate();
  await lookBeside('There is a post near the end', [{ wait: words.opened }, { say: 'A post.' }, peg('post', 20, 0)], 5, [{ say: 'I see a rib.' }, peg('rib', -20)]);
  await replied('I see a rib.');
  await shows('rib');
  bench.answers = [[{ say: 'A knob.' }, peg('knob', 0)]];
  await speak('And a knob in the middle');
  await replied('A knob.');
  bench.answers = [[{ say: 'Mended the post.' }, peg('post', 20)]];
  assert.ok(!events().some((e) => e.type === 'reply' && e.text.includes('A post.')), 'the answer is still being written');
  words.open();
  await shows('knob');
  await until(() => document.querySelector('#said').textContent === 'Mended the post.');
  await idle();
  await wait(800); // until it is on disk
  landedBefore('repair', 'I see a rib.');
  assert.ok(sentWith('And a knob in the middle').prompt.includes('"rib"'), 'asked with the new model');
  const ids = await bench.page.locator('#steps li').evaluateAll((all) => all.map((li) => li.dataset.step).sort());
  assert.deepEqual(ids, ['body', 'knob', 'post', 'rib']);
  assert.equal(events().filter((e) => e.type === 'request' && e.task === 'repair').length, 1);
});

test('a look that ended during a repair is in the model before the words that end that repair', async () => {
  const [words, pictures, repair] = [gate(), gate(), gate()];
  await lookBeside('There is a stud at the back', [{ wait: words.opened }, { say: 'A stud.' }, peg('stud', 30, 0)], 6, [{ wait: pictures.opened }, { say: 'I see a lip.' }, peg('lip', -30)]);
  bench.answers = [[{ wait: repair.opened }]];
  words.open();
  const repairs = () => events().filter((e) => e.type === 'request' && e.task === 'repair').length;
  await once(() => repairs() === 2);
  pictures.open();
  await replied('I see a lip.');
  await shows('lip');
  assert.ok(await bench.page.evaluate(() => document.querySelector('#said').classList.contains('busy')), 'the repair is still running');
  bench.answers = [[{ say: 'A notch.' }, peg('notch', 10)]];
  await speak('And a notch beside it');
  await shows('notch');
  repair.open();
  await idle();
  await wait(800);
  landedBefore('words', 'I see a lip.');
  assert.ok(sentWith('And a notch beside it').prompt.includes('"lip"'), 'asked with the new model');
  assert.deepEqual(bench.errors, []);
});
