// What Claude says stays on screen until it can be read, also when the next request starts at once.
import assert from 'node:assert/strict';
import { EXAMPLE } from '../src/example.js';
import { applyLine, emptyPart } from '../src/model.js';
import { bench, idle, openPage, test, text, until, wait } from './page.js';

openPage();
const said = (words) => until((w) => document.querySelector('#said').textContent === w, words);
const isBusy = () => bench.page.evaluate(() => document.querySelector('#said').classList.contains('busy'));
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
async function asked(count) {
  for (let i = 0; i < 100 && bench.asked.length < count; i++) await wait(20);
  assert.equal(bench.asked.length, count);
}
// Notes on screen every sentence that comes, and when.
const watch = () => bench.page.evaluate(() => {
  const el = document.querySelector('#said');
  window.seen = [];
  window.watcher?.disconnect();
  window.watcher = new MutationObserver(() => window.seen.at(-1)?.text !== el.textContent && window.seen.push({ text: el.textContent, at: performance.now() }));
  window.watcher.observe(el, { childList: true, characterData: true, subtree: true });
});
const seen = () => bench.page.evaluate(() => window.seen);

test('a sentence stays while the next request runs, and then makes way for what Claude is busy with', async () => {
  const part = emptyPart();
  for (const beat of EXAMPLE) for (const line of beat.lines) applyLine(part, line);
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await until(() => document.querySelector('#sample-tag').hidden);
  await watch();
  bench.answers = [[{ say: 'Which bit sticks out?' }], [{ wait: 5000 }, { say: 'That one.' }]];
  const from = bench.asked.length;
  await type('there is a scratch near the bend');
  await said('Which bit sticks out?');
  await idle();
  await type('the scratch is a long one');
  await asked(from + 2);
  await said('Working on what you said');
  assert.equal(await isBusy(), true);
  await said('That one.');
  const all = await seen();
  const i = all.findIndex((l) => l.text === 'Which bit sticks out?');
  assert.deepEqual(all.slice(i).map((l) => l.text), ['Which bit sticks out?', 'Working on what you said', 'That one.']);
  const stood = all[i + 1].at - all[i].at;
  assert.ok(stood >= 2400 && stood < 3500, `${stood} ms`);
  await idle();
});

test('it is still there 2 s later with the dots, and a new sentence replaces it at once', async () => {
  await wait(2600);
  const long = 'I can make out the front and the left side, but not yet how deep that slot in the middle goes.';
  bench.answers = [[{ say: long }], [{ wait: 2800 }, { say: 'Got it.' }]];
  const from = bench.asked.length;
  await type('there is a slot in the middle');
  await said(long);
  await idle();
  await type('the slot is a narrow one');
  await asked(from + 2);
  await wait(2000);
  assert.equal(await text('#said'), long);
  assert.equal(await isBusy(), true);
  await watch();
  await said('Got it.');
  await idle();
  await wait(3000);
  assert.deepEqual((await seen()).map((l) => l.text), ['Got it.'], 'nothing comes between, and the end of the request leaves it');
});

const NEW_PART = 'Started a new part. Undo brings the last one back.';

test('New part takes the old sentence away with its time, and says how to get the part back', async () => {
  bench.answers = [[{ say: 'A dent, noted.' }], [{ wait: 4000 }]];
  const from = bench.asked.length;
  await type('there is a dent on the left');
  await said('A dent, noted.');
  await idle();
  await type('the dent is a small one');
  await asked(from + 2);
  await bench.page.click('#new');
  await said(NEW_PART);
  await watch();
  await wait(3000);
  assert.deepEqual(await seen(), [], 'neither the old sentence nor the working text comes after it');
  assert.equal(await text('#said'), NEW_PART);
});

const steps = (count) => until((n) => document.querySelectorAll('#steps li').length === n, count);
const ways = { pressed: () => bench.page.click('#new'), said: () => type('new part') };

test('pressed or said, New part tells that Undo brings the part back, and it does', async () => {
  await bench.page.click('#undo');
  await said('Took that back.');
  const count = await bench.page.locator('#steps li').count();
  assert.ok(count > 0);
  for (const begin of Object.values(ways)) {
    await begin();
    await said(NEW_PART);
    await steps(0);
    await bench.page.click('#undo');
    await said('Took that back.');
    await steps(count);
  }
});

test('with only the example or an empty page there is nothing to bring back, so it says nothing', async () => {
  const { page } = bench;
  for (const [way, begin] of Object.entries(ways)) {
    await page.evaluate(() => ['talk-cad', 'talk-cad-undo'].forEach((key) => localStorage.removeItem(key)));
    await page.reload();
    await page.locator('#sample-tag').waitFor();
    await watch();
    await begin();
    await steps(0);
    await begin();
    await wait(300);
    assert.ok(!(await seen()).some((l) => l.text === NEW_PART), way);
    assert.equal(await text('#said'), '', way);
  }
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
