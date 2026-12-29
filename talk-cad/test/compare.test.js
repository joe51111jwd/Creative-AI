// The model is compared with the pictures during a long session, also when sides
// are waiting and the person keeps talking, and once more when Stop is pressed.
// The camera here is a canvas, and every side is a pattern of its own.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, idle, openPage, speak, steps, test, until, wait } from './page.js';

openPage(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
  // Until a side is chosen the camera is paused, so none is kept before the session is under way.
  window.side = null;
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want.video) return real(want);
    const g = canvas.getContext('2d');
    setInterval(() => {
      for (let i = 0; i < 48; i++) {
        g.fillStyle = Math.sin(window.side * 78.233 + i * 12.9898) * 43758.5453 % 1 > 0 ? '#fff' : '#000';
        g.fillRect((i % 8) * 80, Math.floor(i / 8) * 80, 80, 80);
      }
    }, 50);
    const stream = canvas.captureStream(20);
    Object.defineProperty(stream.getVideoTracks()[0], 'muted', { get: () => window.side === null });
    return stream;
  };
});

const HOME = process.env.TALK_CAD_RECORDINGS;
const kept = () => JSON.parse(readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'project.json'), 'utf8'));
const block = [{ say: 'A rough block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 77, h: 20 } } }];
const hole = (i) => ({ feature: { id: `h${i}`, type: 'hole', axis: '-Z', at: [i * 6 - 33, 0, 10], d: 3 } });
const kind = (a) => (/whether the model matches the real part/.test(a.prompt) ? 'check' : /No new words: they/.test(a.prompt) ? 'look' : 'words');
const since = (from) => bench.asked.slice(from).map(kind).filter((k) => k !== 'words');
const count = (k) => since(0).filter((x) => x === k).length;
const saved = () => until(() => /Watch it back/.test(document.querySelector('#record').textContent));

async function soon(done, what) {
  for (let i = 0; i < 450 && !(await done()); i++) await wait(20);
  assert.ok(await done(), what);
}
const newest = () => bench.page.evaluate(() => document.querySelector('#views button:last-child img')?.src);
let side = 1;
async function show() {
  const before = await newest();
  await bench.page.evaluate((n) => (window.side = n), ++side);
  await soon(async () => (await newest()) !== before, `side ${side} is kept`);
}
async function studied() {
  const from = count('look');
  await show();
  await soon(() => count('look') > from, `side ${side} is studied`);
  await idle();
}
// A block with three sides studied, and too few steps for a check of its own.
async function record() {
  const again = bench.page.getByRole('button', { name: 'All recordings' });
  if (await again.count()) await again.click();
  bench.answers = [block];
  const looks = count('look');
  await bench.page.evaluate(() => (window.side = null));
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await bench.page.evaluate((n) => (window.side = n), side);
  await soon(newest, 'the first side is kept');
  await speak('It is a small flat block.');
  await until(() => document.querySelectorAll('#steps li').length === 1 && document.querySelector('#rough-tag').hidden);
  await soon(() => count('look') > looks, 'the first side is studied');
  await idle();
  await studied();
  await studied();
  assert.equal(await bench.page.locator('#views button').count(), 3);
}

test('after six changed steps a check goes before the waiting side, while sentences keep coming, and then a look', async () => {
  await record();
  assert.equal(count('check'), 0);
  const from = bench.asked.length;
  bench.answers = [[{ say: 'Six holes.' }, { wait: 6000 }, ...[1, 2, 3, 4, 5, 6].map(hole)]];
  bench.looks = [[{ wait: 10000 }, { say: 'Nothing new.' }]];
  await speak('there are six holes along the middle');
  await soon(() => bench.asked.length > from, 'the words are sent');
  await show();
  await soon(() => since(from).length === 1, 'that side is studied beside the words');
  await until(() => document.querySelectorAll('#steps li').length === 7);
  await show(); // this one has to wait for the look
  for (let i = 0; i < 25 && since(from).length < 3; i++) {
    await speak(`and here is remark number ${i} about this part`);
    await wait(600);
  }
  assert.deepEqual(since(from).slice(0, 3), ['look', 'check', 'look']);
  const words = bench.asked.slice(from).map(kind);
  assert.ok(words.slice(words.indexOf('check')).includes('words'), 'they went on talking');
  assert.equal(await steps(), 7);
  await idle();
});

const checks = (from) => since(from).filter((k) => k === 'check').length;
const promised = () => until(() => document.querySelector('#said').textContent === 'I will compare it after this.');

test('"check it" said twice during an answer gives one check after it', async () => {
  const from = bench.asked.length;
  bench.answers = [[{ wait: 3000 }, { say: 'Noted.' }]];
  await speak('the outside of it is painted blue');
  await soon(() => bench.asked.length > from, 'the words are sent');
  await speak('Check it');
  await promised();
  await speak('Check it');
  await wait(500);
  assert.equal(checks(from), 0, 'it waits for the answer');
  await soon(() => checks(from) > 0, 'the check follows');
  assert.ok(bench.asked.at(-1).at - bench.asked[from].at >= 3000);
  await idle();
  await wait(1000);
  assert.equal(checks(from), 1);
});

test('a check asked for with the button outlasts a failed request, and goes after its words', async () => {
  const from = bench.asked.length;
  bench.answers = [[{ wait: 1500 }, new Error('It broke.')]];
  await speak('the inside of it is painted green');
  await soon(() => bench.asked.length > from, 'the words are sent');
  await bench.page.click('#compare');
  await promised();
  await bench.page.waitForSelector('#retry', { state: 'visible' });
  await wait(500);
  assert.equal(checks(from), 0, 'the words come first');
  await bench.page.click('#retry');
  await soon(() => checks(from) > 0, 'the check follows');
  assert.deepEqual(bench.asked.slice(from).map(kind), ['words', 'words', 'check']);
  await idle();
});

test('undo takes back the wish for a check', async () => {
  const from = bench.asked.length;
  bench.answers = [[{ wait: 1500 }, { say: 'Noted.' }]];
  await speak('the underside of it is painted red');
  await soon(() => bench.asked.length > from, 'the words are sent');
  await speak('Check it');
  await promised();
  await bench.page.click('#undo');
  await until(() => document.querySelector('#said').textContent === 'Cancelled that.');
  await wait(2500);
  assert.equal(checks(from), 0);
  assert.equal(await steps(), 7);
});

test('Stop sends no check when nothing has changed since the last one', async () => {
  const from = count('check');
  await bench.page.click('#stop-recording');
  await saved();
  assert.equal(count('check'), from);
});

test('Stop sends one check after the last side when the model has changed', async () => {
  await record();
  await show();
  const from = bench.asked.length;
  bench.looks = [[{ say: 'A hole.' }, hole(1)]];
  bench.answers = [[{ say: 'That hole is not there.' }, { remove: 'h1' }]];
  await bench.page.click('#stop-recording');
  await saved();
  assert.deepEqual(since(from), ['look', 'check']);
  assert.deepEqual(kept().part.features.map((f) => f.id), ['body']);
});

test('a check still holds the only picture of the front after many of the top', async () => {
  const seen = (name) => ({ seen: [{ picture: 1, side: name, open: false, pieces: ['body'], sure: true }] });
  const top = [{ say: 'The top.' }, seen('top')];
  // The first look fills in the rough shape, from the first side.
  bench.looks = [[{ say: 'The front.' }, seen('front')], [...top, hole(1)], top];
  await record();
  bench.looks = [[...top, hole(2)], top, top];
  for (let i = 0; i < 3; i++) await studied();
  const from = count('check');
  await bench.page.click('#compare');
  await soon(() => count('check') > from, 'the check is sent');
  const { prompt, images } = bench.asked.findLast((a) => kind(a) === 'check');
  const given = prompt.split('---- PICTURES ----')[1].split('---- NOW ----')[0];
  assert.match(given, /Another side of the part, seen as the front, closed\./);
  assert.match(given, /Another side of the part, seen as the top, closed\./);
  assert.equal(images, 6);
  await idle();
  await bench.page.click('#stop-recording');
  await saved();
});

test('pressing Stop again ends that check at once', async () => {
  await record();
  const from = count('check');
  bench.answers = [[{ wait: 6000 }, { remove: 'body' }]];
  await bench.page.click('#stop-recording');
  await soon(() => count('check') > from, 'the check is sent');
  const began = Date.now();
  await bench.page.click('#stop-recording');
  await until(() => document.querySelector('#stage').dataset.mode === 'idle');
  assert.ok(Date.now() - began < 1000, `${Date.now() - began} ms`);
  await saved();
  assert.equal(kept().part.features.length, 1);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_|status of 502/.test(e)), []);
});
