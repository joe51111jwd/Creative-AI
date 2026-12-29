// The model is compared with the pictures during a long session, also when sides
// are waiting and the person keeps talking, and once more when Stop is pressed.
// The camera here is a canvas, and every side is a pattern of its own.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, gate, idle, openPage, size, speak, steps, test, until, wait } from './page.js';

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

test('"compare it with the pictures" asks for the same check as "check it"', async () => {
  for (const words of ['Check it', 'Compare it with the pictures']) {
    const from = bench.asked.length;
    await speak(words);
    await soon(() => bench.asked.length > from, `"${words}" is sent`);
    await idle();
    assert.deepEqual(bench.asked.slice(from).map(kind), ['check'], words);
  }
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

test('a comparison that made the model worse is taken back, and a size typed during it stays', async () => {
  await record();
  bench.answers = [[{ say: 'Noted.' }, { param: 'tall', label: 'Thickness', value: 10, source: 'guess' }, { feature: { ...block[1].feature, depth: 'tall' } }]];
  await speak('I will tell you how thick it is later');
  await size('Thickness').waitFor();
  await idle();
  const { opened, open } = gate();
  const judged = bench.judged.length;
  bench.answers = [[{ say: 'Two holes.' }, hole(3), { wait: opened }, hole(4)]];
  bench.verdicts = [[{ better: 'before' }]];
  await bench.page.click('#compare');
  await until(() => document.querySelectorAll('#steps li').length === 2);
  await size('Thickness').fill('12');
  await size('Thickness').press('Enter');
  open();
  await until(() => document.querySelectorAll('#steps li').length === 3);
  await speak('and the outside of it is painted blue');
  await soon(() => bench.judged.length > judged, 'the two models are judged');
  await until(() => document.querySelector('#said').textContent === 'I kept the earlier model, it matched the pictures better.');
  assert.equal(await steps(), 1);
  assert.equal(await size('Thickness').inputValue(), '12 mm');
  await idle();
  await bench.page.click('#undo');
  await soon(async () => (await size('Thickness').inputValue()) === '10 mm', 'the typed size is undone');
  assert.equal(await steps(), 1, 'the undo step before it has none of the comparison either');
  await bench.page.click('#stop-recording');
  await saved();
});

test('a comparison is not taken back once the part has another scale', async () => {
  await record();
  bench.answers = [[{ say: 'Noted.' }, { param: 'long', label: 'Length', value: 77, source: 'guess' }, { feature: { ...block[1].feature, shape: { kind: 'rect', w: 'long', h: 20 } } }, hole(3), hole(4)]];
  await speak('I will tell you how long it is later');
  await size('Length').waitFor();
  const length = (want) => soon(async () => (await size('Length').inputValue()) === want, `the length is ${want}`);
  // A comparison that removes a hole, with words during it, so that its judging goes on beside what they do.
  async function judging(id) {
    await idle();
    const [compared, verdict] = [gate(), gate()];
    const judged = bench.judged.length;
    bench.answers = [[{ say: 'That hole is not there.' }, { remove: id }, { wait: compared.opened }]];
    bench.verdicts = [[{ wait: verdict.opened }, { better: 'before' }]];
    const had = await steps();
    await bench.page.click('#compare');
    await until((n) => document.querySelectorAll('#steps li').length === n, had - 1);
    await speak('and the outside of it is painted blue');
    compared.open();
    await soon(() => bench.judged.length > judged, 'the two models are judged');
    await idle();
    return verdict.open;
  }
  const stays = async (n) => {
    await wait(1200);
    assert.equal(await steps(), n);
  };
  const said = await judging('h3');
  await speak('Make it twice as big');
  await length('154 mm');
  said();
  await stays(2);
  const typed = await judging('h4');
  await size('Length').fill('200');
  await size('Length').press('Enter');
  await length('200 mm');
  typed();
  await stays(1);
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
