// A long session: new sides go on being studied for as long as that changes the
// part. The camera here is a canvas, and every side is a pattern of its own.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, steps, test, until, wait } from './page.js';

openPage(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
  window.side = 1;
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want.video) return real(want);
    const g = canvas.getContext('2d');
    setInterval(() => {
      for (let i = 0; i < 48; i++) {
        g.fillStyle = Math.abs(Math.sin(window.side * 78.233 + i * 12.9898) * 43758.5453) % 1 > 0.5 ? '#fff' : '#000';
        g.fillRect((i % 8) * 80, Math.floor(i / 8) * 80, 80, 80);
      }
    }, 50);
    return canvas.captureStream(20);
  };
});

const hole = (i) => [{ say: `Hole ${i}.` }, { feature: { id: `h${i}`, type: 'hole', axis: '-Z', at: [i * 6 - 33, 0, 10], d: 3 } }];
const block = [{ say: 'A rough block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 77, h: 20 } } }];
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
async function soon(done, what) {
  for (let i = 0; i < 400 && !(await done()); i++) await wait(20);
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
  const from = looks();
  await show();
  await soon(() => looks() > from, `side ${side} is studied`);
  await idle();
}

test('more than eight new sides are all studied while they change the part', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a small flat block.');
  await until(() => document.querySelectorAll('#steps li').length === 1 && document.querySelector('#rough-tag').hidden);
  await idle();
  for (let i = 1; i <= 10; i++) {
    bench.looks = [hole(i)];
    await studied();
    assert.equal(await steps(), i + 1);
  }
});

test('after four looks that change nothing, it waits', async () => {
  // A note or a name is not a change to the part's shape.
  bench.looks = [[{ note: 'one' }], [{ rename: 'Block' }]];
  for (let i = 0; i < 4; i++) await studied();
  const from = looks();
  await show();
  await wait(4500);
  assert.equal(looks(), from);
});

test('a new sentence starts them again, with the side that was waiting', async () => {
  const from = looks();
  await speak('there is a groove along this edge');
  await soon(() => looks() > from, 'the waiting side is studied');
  await idle();
  await studied();
});

test('so does Model this view', async () => {
  for (let i = 0; i < 2; i++) await studied();
  let from = looks();
  await show();
  await wait(4500);
  assert.equal(looks(), from, 'waiting again');
  await bench.page.click('#look');
  await soon(() => looks() > from, 'the view is modelled');
  await idle();
  await studied();
});

test('Stop gives the waiting side one last look and ends the session', async () => {
  bench.answers = [[{ wait: 2500 }, { say: 'Done with that.' }]];
  await speak('that corner is a bit rounder');
  await soon(() => /that corner is a bit rounder/.test(bench.asked.at(-1).prompt), 'the words are sent');
  await show();
  const from = looks();
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.equal(looks(), from + 1);
});
