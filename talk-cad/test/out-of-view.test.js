// The part has left the view by the time they speak of it: Claude gets the last picture that shows it.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const EMPTY = 3; // the picture that stands for a room without the part
const block = [{ say: 'A rough block.' }, { param: 'w', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];
const turnTo = async (side) => {
  await bench.page.evaluate((n) => (window.side = n), side);
  await wait(300);
};
const keeps = (count) => until((n) => document.querySelectorAll('#views button').length === n, count);
const heard = (said) => until((t) => document.querySelector('#said').textContent === t, said);
const captions = (request) => request.prompt.split('---- PICTURES ----')[1].split('---- NOW ----')[0].trim().split('\n').filter((l) => /^\d+\. /.test(l));
const photos = (request) => captions(request).filter((c) => !/A closer cut/.test(c));
async function nextSpoken(from) {
  const spoken = () => bench.asked.slice(from).find((a) => /^NEW words:/m.test(a.prompt));
  for (let i = 0; i < 180 && !spoken(); i++) await wait(50);
  assert.ok(spoken(), 'the words were sent');
  return spoken();
}
// How far two sent pictures are apart, on a scale where the same scene is close to 0.
const apart = (a, b) => bench.page.evaluate(async (pair) => {
  const grey = await Promise.all(pair.map(async (data) => {
    const image = Object.assign(new Image(), { src: `data:image/jpeg;base64,${data}` });
    await image.decode();
    const g = Object.assign(document.createElement('canvas'), { width: 40, height: 30 }).getContext('2d');
    g.drawImage(image, 0, 0, 40, 30);
    return g.getImageData(0, 0, 40, 30).data;
  }));
  return grey[0].reduce((sum, v, i) => sum + Math.abs(v - grey[1][i]), 0) / grey[0].length;
}, [a, b].map((p) => (typeof p === 'string' ? p : p.data ?? Buffer.from(p).toString('base64'))));

let shownPicture;
let emptyPicture;

test('a sentence with the part in view brings its own picture', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await keeps(1);
  await speak('It is a small flat block.');
  await until(() => document.querySelectorAll('#steps li').length === 1 && document.querySelector('#rough-tag').hidden);
  await idle();
  const from = bench.asked.length;
  bench.answers = [[{ say: 'Seen.' }]];
  await speak('This is the front of it.');
  const request = await nextSpoken(from);
  assert.deepEqual(photos(request), ['1. The camera as they finished saying "This is the front of it.".']);
  shownPicture = request.pictures[0];
  await heard('Seen.');
  await idle();
});

test('a scene not yet known to be empty is sent as it is', async () => {
  const from = bench.asked.length;
  bench.looks = [];
  bench.answers = [[{ say: 'Only you in view.' }, { empty: [1] }]];
  await turnTo(EMPTY);
  await speak('So the front looks like this.');
  const request = await nextSpoken(from);
  assert.deepEqual(photos(request), ['1. The camera as they finished saying "So the front looks like this.".']);
  emptyPicture = request.pictures[0];
  await heard('Only you in view.');
  await keeps(1);
  await idle();
});

test('with the part out of view, the last picture that shows it goes instead', async () => {
  const from = bench.asked.length;
  bench.answers = [[{ say: 'From before.' }]];
  await speak('So the front looks like');
  const request = await nextSpoken(from);
  assert.equal(photos(request).length, 1, photos(request).join());
  assert.match(photos(request)[0], /^1\. The part (a moment|\d+ seconds) before they said "So the front looks like"\. It was out of view while they spoke\.$/);
  assert.equal(request.images, captions(request).length);
  const [near, far] = [await apart(request.pictures[0], shownPicture), await apart(request.pictures[0], emptyPicture)];
  assert.ok(near < 5 && far > 10, `${near} from the part, ${far} from the empty room`);
  await heard('From before.');
  await idle();
});

test('a side is remembered by the last picture that shows it, not by the empty room', async () => {
  const from = bench.asked.length;
  bench.answers = [[{ say: 'Remembered.' }]];
  await turnTo(1);
  await speak('Make the front a bit rounder.');
  const request = await nextSpoken(from);
  const texts = captions(request);
  assert.match(texts[0], /finished saying "Make the front a bit rounder\."/);
  const at = texts.findIndex((t) => /The front, as they showed it earlier\./.test(t));
  assert.ok(at > 0, texts.join());
  const [near, far] = [await apart(request.pictures[at], shownPicture), await apart(request.pictures[at], emptyPicture)];
  assert.ok(near < 5 && far > 10, `${near} from the part, ${far} from the empty room`);
  await heard('Remembered.');
  await turnTo(EMPTY);
  await idle();
});

test('sentences said without a pause send that picture once, for all of them, within the limit', async () => {
  const from = bench.asked.length;
  bench.answers = [[{ say: 'All heard.' }]];
  await turnTo(1);
  await bench.page.evaluate(async (empty) => {
    await window.speakIn('Look at the back of it here.');
    window.mic.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'So the back' }], { isFinal: false })] }); // they talk on, so nothing is sent yet
    window.side = empty;
    await new Promise((ok) => setTimeout(ok, 300));
    await window.speakIn('So the back looks like a step.');
    await window.speakIn('And it is quite thin there.');
  }, EMPTY);
  const request = await nextSpoken(from);
  const [only, ...others] = photos(request);
  assert.deepEqual(others, []);
  assert.match(only, /^1\. The part a moment before they said "And it is quite thin there\."/);
  assert.match(only, /The part a moment before they said "So the back looks like a step\."/);
  assert.match(only, /finished saying "Look at the back of it here\."/);
  assert.ok(request.images === captions(request).length && request.images <= 6);
  assert.ok((await apart(request.pictures[0], emptyPicture)) > 10);
  await heard('All heard.');
  await idle();
});

test('without an earlier picture of the part, the sentence keeps its own', async () => {
  await speak('new part');
  await keeps(0);
  bench.answers = [[{ say: 'Nothing there.' }, { empty: [1] }], [{ say: 'Still nothing.' }]];
  let from = bench.asked.length;
  await speak('It is a sort of clip.');
  await nextSpoken(from);
  await heard('Nothing there.');
  await idle();
  from = bench.asked.length;
  await speak('It has a round end.');
  assert.match(photos(await nextSpoken(from))[0], /finished saying "It has a round end\."/);
  assert.deepEqual(bench.errors, []);
});
