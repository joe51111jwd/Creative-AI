// Once a request runs for over ten seconds, the time since it was sent stands behind what Claude is busy with.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, gate, idle, openPage, test, text, until, wait } from './page.js';

// A clock that the tests can move on.
openPage(() => {
  const now = Date.now.bind(Date);
  window.ahead = 0;
  Date.now = () => now() + window.ahead;
});
const HOME = process.env.TALK_CAD_RECORDINGS;
const WORDS = 'Working on what you said';

const later = (seconds) => bench.page.evaluate((s) => void (window.ahead += s * 1000), seconds);
const said = (words) => until((w) => document.querySelector('#said').textContent === w, words);
const waited = () => bench.page.evaluate(() => document.querySelector('#waited').textContent);
const shows = (pattern) => until((p) => new RegExp(p).test(document.querySelector('#waited').textContent), pattern);
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
const body = (w) => ({ feature: { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w, h: 50 } } });

// Types words whose answer waits for each gate in turn, and returns once the request is out.
async function ask(words, answer, working = WORDS) {
  const from = bench.asked.length;
  bench.answers.push(answer);
  await type(words);
  await said(working);
  for (let i = 0; i < 100 && bench.asked.length === from; i++) await wait(20);
  assert.equal(bench.asked.length, from + 1);
}

test('no time before ten seconds, then one that rises, and after thirty how long it can take', async () => {
  const [first, end] = [gate(), gate()];
  bench.answers = [];
  await ask('make me a box', [{ wait: first.opened }, body(80), { wait: end.opened }], 'Working out the shape');
  await later(7);
  await wait(500);
  assert.equal(await waited(), '');
  await later(5);
  await shows('^, 1[2-9] s$');
  const before = parseInt((await waited()).slice(2), 10);
  await until((n) => parseInt(document.querySelector('#waited').textContent.slice(2), 10) > n, before);
  await later(20);
  await shows('^, 3\\d s\\. This can take up to a minute$');
  assert.equal(await text('#said'), 'Working out the shape', 'the line that is announced holds no time');
  first.open();
  await shows('^$');
  await later(20);
  await wait(500);
  assert.equal(await waited(), '', 'none after the first change, though it still runs');
  assert.equal(await text('#said'), 'Working out the shape');
  end.open();
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
});

test('the next request counts from its own start, and a sentence ends it', async () => {
  const [first, end] = [gate(), gate()];
  await ask('it should look friendlier', [{ wait: first.opened }, { say: 'What a box.' }, { wait: end.opened }]);
  await wait(500);
  assert.equal(await waited(), '');
  await later(14);
  await shows('^, 1[4-9] s$');
  first.open();
  await said('What a box.');
  assert.equal(await waited(), '');
  await later(20);
  await wait(500);
  assert.equal(await waited(), '');
  end.open();
  await idle();
  assert.equal(await text('#said'), 'What a box.');
});

test('words that overtake other work have a time of their own, and the line is cleared at the end', async () => {
  const [details, words] = [gate(), gate()];
  await bench.page.click('#new');
  await later(10); // what New part says has had its time
  const from = bench.asked.length;
  bench.answers = [[body(60)], [{ wait: details.opened }]];
  await type('make me a small box');
  await said('Working out the details');
  for (let i = 0; i < 100 && bench.asked.length < from + 2; i++) await wait(20);
  await later(15);
  await shows('^, 1[5-9] s$');
  await ask('it will be painted red', [{ wait: words.opened }]);
  await wait(500);
  assert.equal(await waited(), '', 'the time of the words, not of what goes on beside them');
  await later(11);
  await shows('^, 1[1-5] s$');
  words.open();
  details.open();
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  assert.equal(await waited(), '');
  assert.equal(await text('#said'), '');
});

test('the seconds are not in the recording', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  const end = gate();
  await ask('it will be painted blue', [{ wait: end.opened }]);
  await later(12);
  await shows('^, 1[2-9] s$');
  end.open();
  await idle();
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  const events = readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const lines = events.filter((e) => e.type === 'shown' && e.where === 'said').map((e) => e.text);
  assert.ok(lines.includes(WORDS));
  assert.ok(!lines.some((l) => /\d+ s\b/.test(l)), lines.join('\n'));
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
