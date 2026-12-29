// A dark picture of the part reaches Claude brighter than it was kept. A normal one, and drawings of the model, go as they are.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, idle, openPage, speak, test, until, wait } from './page.js';

openPage(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const canvas = Object.assign(document.createElement('canvas'), { width: 1920, height: 1440 }); // large enough for close-ups
  window.dark = true;
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want.video) return real(want);
    const g = canvas.getContext('2d');
    setInterval(() => {
      g.fillStyle = window.dark ? '#444' : '#ddd';
      g.fillRect(0, 0, 1920, 1440);
      g.fillStyle = window.dark ? '#080808' : '#777';
      g.fillRect(0, 0, window.dark ? 960 : 1920, window.dark ? 1440 : 720);
    }, 50);
    return canvas.captureStream(20);
  };
  // Every picture that is opened to see how bright it is.
  window.opened = [];
  const open = window.createImageBitmap.bind(window);
  window.createImageBitmap = (source, ...rest) => {
    if (source instanceof Blob) window.opened.push(source);
    return open(source, ...rest);
  };
});

const HOME = process.env.TALK_CAD_RECORDINGS;
const inSession = (...file) => path.join(HOME, readdirSync(HOME).sort().at(-1), ...file);
const block = [{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 20 } } }];
const hole = { feature: { id: 'h1', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 5 } };
const captions = (request) => request.prompt.split('---- PICTURES ----').at(-1).split('---- NOW ----')[0].trim().split('\n').filter((l) => /^\d+\. /.test(l));
const opened = () => bench.page.evaluate(() => Promise.all(window.opened.map(async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
})));
const light = (data) => bench.page.evaluate(async (from) => {
  const image = Object.assign(new Image(), { src: `data:image/jpeg;base64,${from}` });
  await image.decode();
  const g = Object.assign(document.createElement('canvas'), { width: 40, height: 30 }).getContext('2d');
  g.drawImage(image, 0, 0, 40, 30);
  const px = g.getImageData(0, 0, 40, 30).data;
  return px.reduce((sum, v, i) => sum + (i % 4 === 3 ? 0 : v), 0) / (px.length * 0.75);
}, data);
async function soon(find, what) {
  for (let i = 0; i < 450 && !find(); i++) await wait(20);
  assert.ok(find(), what);
  return find();
}
async function say(words, answer) {
  await idle();
  bench.answers = [answer];
  await speak(words);
  return soon(() => bench.asked.find((a) => a.prompt.includes(`NEW words:\n${words}`)), 'the words are sent');
}

test('a dark picture and its closer cut are sent brighter, and kept as filmed', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelectorAll('#views button').length === 1);
  await say('It is a flat block.', block);
  await until(() => document.querySelectorAll('#steps li').length === 1 && document.querySelector('#rough-tag').hidden);
  const request = await say('This is the front of it.', [{ say: 'Seen.' }]);
  assert.match(captions(request)[1], /A closer cut/);
  const kept = await light(readFileSync(inSession('views', '001.jpg')).toString('base64'));
  assert.ok(kept < 60, `kept at ${kept}`);
  for (const data of request.pictures.slice(0, 2)) {
    const sent = await light(data);
    assert.ok(sent > kept + 40, `sent at ${sent}, kept at ${kept}`);
  }
  const files = readdirSync(inSession('requests')).filter((f) => f.endsWith('.jpg')).map((f) => readFileSync(inSession('requests', f)).toString('base64'));
  assert.ok(files.includes(request.pictures[0]), 'the recording has the picture that was sent');
});

test('a normal picture is sent as it is', async () => {
  await idle();
  await bench.page.evaluate(() => (window.dark = false));
  await until(() => document.querySelectorAll('#views button').length === 2);
  const { pictures } = await say('This is the back of it.', [{ say: 'Seen too.' }]);
  assert.ok((await opened()).includes(pictures[0]));
});

test('drawings of the model are left alone, also when two models are judged', async () => {
  await idle();
  const from = bench.asked.length;
  bench.answers = [[{ say: 'A hole.' }, hole]];
  bench.verdicts = [[{ better: 'after' }]];
  await bench.page.click('#compare');
  const judged = await soon(() => bench.judged[0], 'the two models are judged');
  const looked = await opened();
  let drawings = 0;
  for (const request of [...bench.asked.slice(from), judged]) {
    for (const [i, caption] of captions(request).entries()) {
      if (!/^\d+\. (BEFORE\. |AFTER\. )?MODEL/.test(caption)) continue;
      drawings++;
      assert.ok(!looked.includes(request.pictures[i]), caption);
    }
  }
  assert.ok(drawings >= 3, `${drawings} drawings`);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []);
});
