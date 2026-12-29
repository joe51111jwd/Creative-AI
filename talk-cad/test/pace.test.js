// How soon a new side is studied while someone keeps talking. The camera here is
// a canvas, so the test decides when a side is shown.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, steps, test, until, wait } from './page.js';

openPage(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 960 });
  const pictures = [1, 2, 3, 4].map((i) => Object.assign(new Image(), { src: `example/${i}.jpg` }));
  window.side = 0;
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want.video) return real(want);
    await Promise.all(pictures.map((p) => p.decode()));
    setInterval(() => canvas.getContext('2d').drawImage(pictures[window.side], 0, 0, 1280, 960), 50);
    return canvas.captureStream(20);
  };
  // Someone in the middle of a sentence that does not end.
  window.keepTalking = () => {
    window.talking = setInterval(() => window.mic.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'and then this bit here' }], { isFinal: false })] }), 300);
  };
});

const block = [{ say: 'A rough block.' }, { param: 'w', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const kept = () => bench.page.locator('#views button').count();
async function soon(done, what) {
  for (let i = 0; i < 400 && !(await done()); i++) await wait(20);
  assert.ok(await done(), what);
  return Date.now();
}
async function show(side) {
  const before = await kept();
  await bench.page.evaluate((n) => (window.side = n), side);
  return soon(async () => (await kept()) > before, 'the new side is kept');
}

test('a new side is studied at once, though they are mid-phrase', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await soon(async () => (await kept()) === 1, 'the first side is kept');
  await speak('It is a small flat block.');
  await soon(async () => (await steps()) === 1, 'the rough shape is there');
  await until(() => document.querySelector('#rough-tag').hidden); // and filled in from the first side
  await idle();
  const from = looks();
  await bench.page.evaluate(() => window.keepTalking());
  await wait(3200); // since the last look
  const shown = await show(1);
  const took = (await soon(() => looks() > from, 'the new side is studied')) - shown;
  assert.ok(took < 1500, `${took} ms`);
});

test('a side shown while Claude is busy is studied once it is free', async () => {
  await idle();
  await bench.page.evaluate(() => clearInterval(window.talking));
  bench.answers = [[{ wait: 4000 }, { say: 'Done with that.' }]];
  await speak('that corner is a bit rounder');
  await soon(() => /that corner is a bit rounder/.test(bench.asked.at(-1).prompt), 'the words are sent');
  await bench.page.evaluate(() => window.keepTalking());
  const from = looks();
  await show(2);
  await wait(1200);
  assert.equal(looks(), from, 'not while the words are being worked on');
  await until(() => document.querySelector('#said').textContent === 'Done with that.');
  const free = Date.now();
  const took = (await soon(() => looks() > from, 'the waiting side is studied')) - free;
  assert.ok(took < 1500, `${took} ms`);
});
