// Looks that keep changing nothing stop, and the page says so once when a new side then waits.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, idle, openPage, steadyCamera, steps, test, until, wait } from './page.js';

// The camera is covered until the first side is shown: one kept while the recording starts is forgotten again.
function covered() {
  const open = navigator.mediaDevices.getUserMedia;
  navigator.mediaDevices.getUserMedia = async (want) => {
    const stream = await open(want);
    if (want.video) Object.defineProperty(stream.getVideoTracks()[0], 'muted', { get: () => !window.uncovered });
    return stream;
  };
}
openPage(`(${steadyCamera})(); (${covered})();`);

const PAUSED = 'The last sides changed nothing, so I have stopped looking. Say what is missing, or press Model this view.';
const HOME = process.env.TALK_CAD_RECORDINGS;
const told = () => readFileSync(path.join(HOME, readdirSync(HOME)[0], 'events.ndjson'), 'utf8').split('\n').slice(0, -1)
  .map((l) => JSON.parse(l)).filter((e) => e.type === 'shown' && e.text === PAUSED).length;
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const checks = () => bench.asked.filter((a) => /whether the model matches the real part/.test(a.prompt)).length;
async function reaches(count, want, what) {
  for (let i = 0; i < 300 && count() < want; i++) await wait(50);
  assert.equal(count(), want, what);
}
let kept = 0;
async function showSide(side) {
  await bench.page.evaluate((n) => Object.assign(window, { side: n, uncovered: true }), side);
  kept++;
  await until((n) => document.querySelectorAll('#views button').length === n, kept)
    .catch(async () => assert.equal(await bench.page.locator('#views button').count(), kept, `sides kept after showing ${side}`));
  await wait(1500);
}
const block = [{ say: 'A rough block.' }, { param: 'w', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];

test('it says once that it has stopped looking, when a new side waits', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await showSide(0);
  await reaches(looks, 1, 'after the quick first request, which is the first of the four');
  await showSide(1);
  await reaches(looks, 2);
  await showSide(2);
  await reaches(looks, 3);
  await idle();
  await wait(3500);
  assert.equal(told(), 0, 'no side is waiting');
  await showSide(3);
  await until((text) => document.querySelector('#said').textContent === text, PAUSED);
  await showSide(4);
  await wait(6000); // longer than the sentence is given to be read
  assert.equal(told(), 1);
  assert.equal(looks(), 3, 'it did stop');
});

test('"Model this view" brings a change, and new sides are studied again', async () => {
  bench.looks = [block];
  await bench.page.click('#look');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await idle();
  assert.equal(looks(), 4);
  await showSide(5);
  await reaches(looks, 5);
  assert.equal(await steps(), 1);
  assert.equal(told(), 1);
});

test('the next pause is told too', async () => {
  for (const side of [6, 7, 8]) {
    const from = looks();
    await showSide(side);
    await reaches(looks, from + 1);
  }
  await reaches(checks, 1, 'the comparison goes first');
  await idle();
  await showSide(9);
  await reaches(told, 2);
  assert.equal(looks(), 8);
  assert.deepEqual(bench.errors, []);
});

test('typing "model this view" asks as the button does, and while an answer runs only says so', async () => {
  const { page } = bench;
  const type = async (words) => {
    await page.fill('#words', words);
    await page.press('#words', 'Enter');
  };
  const from = looks();
  let open;
  bench.looks = [[{ wait: new Promise((done) => (open = done)) }, { note: 'Seen again.' }]];
  await type('model this view');
  await reaches(looks, from + 1);
  const asked = bench.asked.length;
  assert.equal(await page.locator('#look').isDisabled(), true);
  await type('study this side');
  await until(() => document.querySelector('#said').textContent === 'Still working. Say it again in a moment.');
  await until(() => document.querySelector('#said').textContent === 'Working in the pictures');
  open();
  await idle();
  await wait(1000); // a request that had waited its turn would be out by now
  assert.equal(bench.asked.length, asked);
  assert.deepEqual(bench.errors, []);
});
