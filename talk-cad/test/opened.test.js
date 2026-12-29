// A part that is opened: a small change in the whole view, but a new side all the same.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, idle, openPage, speak, test, until, wait } from './page.js';

openPage(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 960 });
  // Until the lid is set the camera is paused, so no side is kept before the session is under way.
  window.open = null;
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want.video) return real(want);
    const g = canvas.getContext('2d');
    const fill = (color, ...box) => {
      g.fillStyle = color;
      g.fillRect(...box);
    };
    setInterval(() => {
      fill('#888', 0, 0, 1280, 960);
      fill('#555', 200, 500, 700, 300);
      if (!window.open) return;
      // A fifth of the picture: the raised lid, and the dark inside below it.
      fill('#ababab', 300, 260, 512, 240);
      fill('#323232', 300, 500, 512, 240);
    }, 50);
    const stream = canvas.captureStream(20);
    Object.defineProperty(stream.getVideoTracks()[0], 'muted', { get: () => window.open === null });
    return stream;
  };
});

const block = [{ say: 'A rough block.' }, { param: 'w', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];
const open = (on) => bench.page.evaluate((v) => (window.open = v), on);
// Closed by the page itself as soon as that side is kept: a look goes out 800 ms later, which a slow computer
// can need just to tell the test, and the camera's own picture would then show the open lid.
const openUntilKept = () => bench.page.evaluate(() => {
  const views = document.querySelector('#views');
  const before = views.querySelectorAll('button').length;
  new MutationObserver((_, watcher) => {
    if (views.querySelectorAll('button').length === before) return;
    window.open = false;
    watcher.disconnect();
  }).observe(views, { childList: true });
  window.open = true;
});
const kept = () => bench.page.locator('#views button').count();
const keeps = (count) => until((n) => document.querySelectorAll('#views button').length === n, count);
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt));

test('opening the lid is kept as a new side, and Claude gets it though the lid is closed by then', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await open(false);
  await keeps(1);
  await speak('It is a small flat block.');
  await until(() => document.querySelectorAll('#steps li').length === 1 && document.querySelector('#rough-tag').hidden);
  await idle();
  bench.answers = [[{ wait: 4000 }, { say: 'Done with that.' }]];
  await speak('that corner is a bit rounder');
  for (let i = 0; i < 100 && !bench.asked.at(-1).prompt.includes('a bit rounder'); i++) await wait(50);
  const from = looks().length;
  await openUntilKept();
  await keeps(2);
  for (let i = 0; i < 200 && looks().length === from; i++) await wait(50);
  assert.match(looks()[from]?.prompt ?? '', /\d\. A new side of the part, not studied yet\./);
});

test('the kept picture says where the whole lid is', async () => {
  const home = process.env.TALK_CAD_RECORDINGS;
  const views = () => readFileSync(path.join(home, readdirSync(home)[0], 'events.ndjson'), 'utf8').split('\n').slice(0, -1).map((l) => JSON.parse(l)).filter((e) => e.type === 'view');
  for (let i = 0; i < 100 && views().length < 2; i++) await wait(50);
  const [x, y, w, h] = views()[1].box;
  const cell = [1 / 40, 1 / 30]; // an edge may fall inside a cell
  const [left, top, right, bottom] = [300 / 1280, 260 / 960, 812 / 1280, 740 / 960];
  assert.ok(x <= left + cell[0] && y <= top + cell[1] && x + w >= right - cell[0] && y + h >= bottom - cell[1], `${[x, y, w, h]} cuts the lid off`);
  assert.ok(w * h < 0.35, `${[x, y, w, h]} is not tight`);
});

test('the same scenes shown again are not kept', async () => {
  await wait(1500);
  assert.equal(await kept(), 2, 'closed again');
  await open(true);
  await wait(1500);
  assert.equal(await kept(), 2, 'opened again');
  assert.deepEqual(bench.errors, []);
});
