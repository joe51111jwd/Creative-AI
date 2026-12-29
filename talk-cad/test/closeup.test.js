// Which pictures go along when a new side is studied. The camera is a canvas
// large enough for close-ups, and every side has a colour and a dark patch of its own.
// Every side stays kept, so a test that needs a new one shows a number not used before it.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { UNSAID_MOVEMENT } from '../src/prompt.js';
import { bench, idle, openPage, speak, steps, test, until, wait } from './page.js';

openPage(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const canvas = Object.assign(document.createElement('canvas'), { width: 1920, height: 1440 });
  // Until a side is chosen the camera is paused, so none is kept before the session is under way.
  window.side = null;
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want.video) return real(want);
    const g = canvas.getContext('2d');
    setInterval(() => {
      g.fillStyle = window.side === 6 ? '#fff' : window.side < 6 ? `hsl(${window.side * 60} 100% 75%)` : `hsl(${(window.side - 7) * 60} 100% 85%)`;
      g.fillRect(0, 0, 1920, 1440);
      g.fillStyle = '#666'; // darker, and the picture would be sent brightened, in other colours
      const [x, y, w = 900, h = 700] = [
        [0, 0], [510, 0], [1020, 0], [0, 740], [510, 740], [1020, 740], [510, 370],
        [0, 0, 450, 1400], [490, 0, 450, 1400], [980, 0, 450, 1400], [1470, 0, 450, 1400], [0, 0, 1400, 450], [0, 990, 1400, 450],
      ][window.side] ?? [0, 0];
      g.fillRect(x, y, w, h);
      // Lines all over that change with the side: with movement everywhere the camera cannot tell
      // where the part is, and does not cut the pictures to it.
      g.fillStyle = !window.side ? '#000' : window.side % 2 ? '#969696' : '#3c3c3c';
      for (const at of [0, 936, 1872]) g.fillRect(at, 0, 48, 1440);
      for (const at of [0, 696, 1392]) g.fillRect(0, at, 1920, 48);
    }, 50);
    const stream = canvas.captureStream(20);
    Object.defineProperty(stream.getVideoTracks()[0], 'muted', { get: () => window.side === null });
    return stream;
  };
});

const MAIN = 'The camera right now.';
const CUT = 'A closer cut of that same picture, where the part is being moved, for small details and for reading a ruler.';
const MODEL = 'MODEL: the current CAD model from six sides. Not a photo.';
const NEW = 'A new side of the part, not studied yet.';
const NEW_CUT = 'A closer cut of that same new side, for small details.';
const MOVED = UNSAID_MOVEMENT; // going from one side to another is a movement, which goes last and once

const block = [{ say: 'A rough block.' }, { param: 'w', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt));
const given = (a) => a.prompt.split('---- PICTURES ----')[1].split('---- NOW ----')[0].trim().split('\n').map((l) => l.replace(/^\d+\. /, ''));
const TAKEN = / Taken \d+ s after the side kept before it\.$/;
const FIRST = ' Shown first: this side is the front.';
const labels = (a) => given(a).map((l) => l.replace(TAKEN, '').replace(FIRST, ''));
const kept = () => bench.page.evaluate(() => document.querySelector('#views button:last-child img')?.src);

async function soon(done, what) {
  for (let i = 0; i < 500 && !(await done()); i++) await wait(20);
  assert.ok(await done(), what);
}
async function show(side) {
  const before = await kept();
  await bench.page.evaluate((n) => (window.side = n), side);
  await soon(async () => (await kept()) !== before, `side ${side} is kept`);
}
async function nextLook(from) {
  await soon(() => looks().length > from, 'the waiting side is studied');
  return looks()[from];
}
// Keeps Claude busy with a look at the camera for a while, so that sides pile up: words would not hold them up.
async function whileBusy(run) {
  await idle();
  bench.looks.unshift([{ wait: 8000 }, { say: 'Done with that.' }]);
  const sent = bench.asked.length;
  await bench.page.click('#look');
  await soon(() => bench.asked.length > sent, 'the look is sent');
  const from = looks().length;
  await run();
  assert.equal(looks().length, from, 'nothing is studied meanwhile');
  return from;
}
// The width of each picture sent, and which side it shows, by its colour.
const seen = (a, places) => bench.page.evaluate((list) => Promise.all(list.map(async (data) => {
  const image = Object.assign(new Image(), { src: `data:image/jpeg;base64,${data}` });
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: 40, height: 30 });
  const g = canvas.getContext('2d');
  g.drawImage(image, 0, 0, 40, 30);
  const { data: px } = g.getImageData(0, 0, 40, 30);
  let best = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > best[0] + best[1] + best[2]) best = [px[i], px[i + 1], px[i + 2]];
  const most = Math.max(...best); // a pale side is sent with less glare, in the same colour
  const colour = ['100', '110', '010', '011', '001', '101', '111'].indexOf(best.map((v) => (v > most * 0.85 ? 1 : 0)).join(''));
  return { width: image.width, side: colour < 6 && Math.min(...best) > most * 0.6 ? colour + 7 : colour };
})), places.map((i) => a.pictures[i]));

test('a new side is studied with its close-up, though the camera shows something else by then', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await show(0);
  await speak('It is a small flat block.');
  await soon(async () => (await steps()) === 1, 'the rough shape is there');
  // The tag is hidden before the rough answer has ended too, so wait for the look that fills it in.
  await soon(() => looks().length === 1, 'the rough shape is filled in');
  await until(() => document.querySelector('#rough-tag').hidden);
  const from = await whileBusy(async () => {
    await show(1);
    await bench.page.evaluate(() => (window.side = 0));
  });
  const look = await nextLook(from);
  assert.deepEqual(labels(look), [MAIN, CUT, MODEL, NEW, NEW_CUT, MOVED]);
  assert.equal(look.images, 6);
  assert.deepEqual(given(look).filter((l) => l.includes(FIRST)), [`${MAIN}${FIRST}`], 'the camera is back on the side shown first');
  assert.deepEqual(await seen(look, [0, 1, 3, 4]), [{ width: 1920, side: 0 }, { width: 960, side: 0 }, { width: 1920, side: 1 }, { width: 960, side: 1 }]);
});

test('two waiting sides both go in one look, newest first, in place of the closer cut of the camera', async () => {
  const from = await whileBusy(async () => {
    for (const side of [2, 3]) await show(side);
    await bench.page.evaluate(() => (window.side = 0));
    await wait(600);
  });
  const look = await nextLook(from);
  assert.deepEqual(labels(look), [MAIN, MODEL, NEW, NEW_CUT, NEW, MOVED]);
  assert.equal(look.images, 6);
  assert.deepEqual(await seen(look, [0, 2, 3, 4]), [{ width: 1920, side: 0 }, { width: 1920, side: 3 }, { width: 960, side: 3 }, { width: 1920, side: 2 }]);
  await idle();
  await wait(4500); // longer than from one look to the next
  assert.equal(looks().length, from + 1, 'no second look for the same sides');
});

test('sides that do not fit wait for the next look, those sent are spread over time, and the newest keeps its close-up when it is on camera', async () => {
  const from = await whileBusy(async () => {
    await show(5);
    await wait(1500); // so 6 is clearly further in time from its neighbours than 7, however fast the computer is
    for (const side of [6, 7, 8]) await show(side);
  });
  const look = await nextLook(from);
  assert.deepEqual(labels(look), [MAIN, CUT, MODEL, NEW, NEW, MOVED]);
  assert.deepEqual(await seen(look, [0, 1, 3, 4]), [{ width: 1920, side: 8 }, { width: 960, side: 8 }, { width: 1920, side: 5 }, { width: 1920, side: 6 }]);
  const next = await nextLook(from + 1);
  assert.deepEqual(labels(next), [MAIN, CUT, MODEL, NEW, NEW_CUT]);
  assert.deepEqual(await seen(next, [3, 4]), [{ width: 1920, side: 7 }, { width: 960, side: 7 }]);
});

test('a new side that is still in front of the camera is not sent twice', async () => {
  await idle();
  const from = looks().length;
  await bench.page.evaluate(() => (window.side = 9));
  const look = await nextLook(from);
  assert.deepEqual(labels(look), [MAIN, CUT, MODEL, MOVED]);
  assert.deepEqual(await seen(look, [0, 1]), [{ width: 1920, side: 9 }, { width: 960, side: 9 }]);
});

test('the last side Claude was sure of goes along with a new one, with the seconds between', async () => {
  await idle();
  const says = (picture, side, sure) => [{ say: 'I see it.' }, { seen: [{ picture, side, open: false, pieces: ['body'], sure }] }];
  const first = looks().length;
  bench.looks = [says(1, 'front', true), says(3, 'left', false)];
  await bench.page.evaluate(() => (window.side = 10));
  await nextLook(first);
  await idle();
  const from = await whileBusy(async () => {
    await show(11);
    await bench.page.evaluate(() => (window.side = 0));
    await wait(600);
  });
  const look = await nextLook(from);
  assert.deepEqual(labels(look).toSpliced(4, 1), [MAIN, MODEL, NEW, NEW_CUT, MOVED]);
  assert.match(given(look)[2], TAKEN);
  assert.match(given(look)[4], /^The picture before it, [1-9]\d* s earlier, seen as the front\.$/);
  assert.equal(look.images, 6);
  assert.deepEqual(await seen(look, [2, 3, 4]), [{ width: 1920, side: 11 }, { width: 960, side: 11 }, { width: 1920, side: 10 }]);
  await idle();
});

test('a sure answer takes the place of an unsure one, and never the other way round', async () => {
  const check = async (answer) => {
    bench.answers = [answer];
    const from = bench.asked.length;
    await bench.page.click('#compare');
    await soon(() => bench.asked.length > from, 'the check is sent');
    await idle();
    return labels(bench.asked[from]);
  };
  const entry = (picture, side, sure) => ({ picture, side, open: false, pieces: ['body'], sure });
  const before = await check([{ say: 'It matches.' }, { seen: [entry(4, 'right', true), entry(3, 'top', false)] }]);
  assert.deepEqual(before.slice(0, 4), [MAIN, MODEL, 'Another side of the part, seen as the front, closed.', 'Another side of the part, seen as the left, closed, but not sure.'], 'other sides go in place of the closer cut');
  const after = await check([{ say: 'It matches.' }]);
  assert.deepEqual(after.slice(2, 4).sort(), ['Another side of the part, seen as the front, closed.', 'Another side of the part, seen as the right, closed.']);
});

test('a side whose pieces have a box goes cut to the part, and a box in the answer counts in the whole picture', async () => {
  const check = async (seen) => {
    bench.answers = [[{ say: 'It matches.' }, { seen }]];
    const from = bench.asked.length;
    await bench.page.click('#compare');
    await soon(() => bench.asked.length > from, 'the check is sent');
    await idle();
    return bench.asked[from];
  };
  const FRONT = 'Another side of the part, seen as the front, closed.';
  const RIGHT = 'Another side of the part, seen as the right, closed.';
  const CLOSE = ' Cut close around the part.';
  const place = (a, label, isCut = false) => given(a).findIndex((l) => l.startsWith(label) && l.endsWith(CLOSE) === isCut) + 1;
  const entry = (picture, box) => ({ picture, side: 'front', open: false, pieces: ['body'], sure: true, boxes: { body: box } });
  const sizes = (a, n) => bench.page.evaluate(async (data) => {
    const image = Object.assign(new Image(), { src: `data:image/jpeg;base64,${data}` });
    await image.decode();
    return [image.width, image.height];
  }, a.pictures[n - 1]);

  const whole = await check([]);
  const at = place(whole, FRONT);
  assert.ok(at > 0);
  assert.deepEqual(await sizes(whole, at), [1920, 1440], 'nobody has said where the part is');
  await check([entry(at, [0.3, 0.3, 0.4, 0.4])]);
  const cut = await check([entry(at, [0.25, 0.5, 0.5, 0.25])]);
  assert.equal(place(cut, FRONT, true), at);
  const [width, height] = await sizes(cut, at);
  assert.equal(width, 1500);
  assert.ok(Math.abs(height - 1125) <= 2, `${height} px high`);
  assert.deepEqual(await sizes(cut, place(cut, RIGHT)), [1920, 1440], 'a side without a box goes whole');

  const home = process.env.TALK_CAD_RECORDINGS;
  const boxes = () => readFileSync(path.join(home, readdirSync(home).sort().at(-1), 'events.ndjson'), 'utf8').split('\n').slice(0, -1).map((l) => JSON.parse(l)).filter((e) => e.type === 'seen' && e.boxes).map((e) => e.boxes.body);
  await soon(() => boxes().length === 2, 'both boxes are written down');
  // The cut runs from 0.24 to 0.76 both ways.
  boxes()[1].forEach((v, i) => assert.ok(Math.abs(v - [0.37, 0.5, 0.26, 0.13][i]) < 0.002, `${boxes()[1]}`));
});

test('a side without a close-up is sent once', async () => {
  await idle();
  const from = looks().length;
  await bench.page.setInputFiles('#more', ['example/1.jpg', 'example/2.jpg']);
  const look = await nextLook(from);
  assert.deepEqual(labels(look), ['A photo they just added.', MODEL, NEW]);
  assert.equal(look.images, 3);
});

test('the model goes along with words that say it is wrong or name one of its pieces, and with no others', async () => {
  await idle();
  bench.answers = [[{ say: 'Added a lid.' }, { feature: { id: 'lid', type: 'extrude', at: [0, 0, 10], depth: 4, shape: { kind: 'rect', w: 'w', h: 20 } } }]];
  const sentWith = async (words) => {
    const find = () => bench.asked.find((a) => a.prompt.split('NEW words:\n')[1]?.includes(words));
    await speak(words);
    await soon(find, `"${words}" is sent`);
    await idle();
    return find();
  };
  await sentWith('put a cover on top');
  await soon(async () => (await steps()) === 2, 'the lid is there');
  for (const words of ['the top is wrong', 'the lid is too flat']) {
    const request = await sentWith(words);
    assert.equal(labels(request).filter((l) => l === MODEL).length, 1, words);
    assert.match(labels(request)[0], /^The camera as they finished saying/);
    assert.equal(request.images, labels(request).length);
  }
  assert.ok(!labels(await sentWith('add a hole here')).includes(MODEL));
  assert.deepEqual(bench.errors, []);
});
