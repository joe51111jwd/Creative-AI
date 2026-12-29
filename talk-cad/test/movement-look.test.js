// A movement shown without a word goes along with the next look, once.
import assert from 'node:assert/strict';
import { bench, gate, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const block = [{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 77, h: 20 } } }];
const list = ({ prompt }) => prompt.split('---- PICTURES ----')[1].split('---- NOW ----')[0].trim().split('\n');
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt));
const moved = (request) => list(request).filter((l) => /MOVEMENT picture/.test(l)).length;
const turnTo = (side) => bench.page.evaluate((n) => (window.side = n), side);
async function soon(find, what) {
  for (let i = 0; i < 400 && !find(); i++) await wait(50);
  assert.ok(find(), what);
  return find();
}
const lookAfter = (from) => soon(() => looks()[from], 'a look is sent');
async function pressLook() {
  await idle();
  const from = looks().length;
  await bench.page.click('#look');
  const look = await lookAfter(from);
  await idle();
  return look;
}
const sentWith = (words) => soon(() => bench.asked.find((a) => a.prompt.split('NEW words:\n')[1]?.includes(words)), `"${words}" is sent`);

test('with a still film no movement is sent', async () => {
  bench.looks = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await soon(() => bench.begun.length, 'the first side is seen');
  await wait(1500);
  assert.equal(moved(await pressLook()), 0);
  assert.equal(moved(await pressLook()), 0);
});

test('after a movement the next look has its frames, and the one after it does not', async () => {
  const from = looks().length;
  await turnTo(1);
  const look = await lookAfter(from);
  const lines = list(look);
  assert.equal(moved(look), 1);
  assert.match(lines.at(-1), /shown without a word: the frames of one movement in order.* its time from the first one\. .*only when one piece clearly moves against the rest\..*change nothing/);
  assert.equal(look.images, lines.length);
  const size = await bench.page.evaluate(async (jpeg) => {
    const image = Object.assign(new Image(), { src: `data:image/jpeg;base64,${jpeg}` });
    await image.decode();
    return [image.width, image.height];
  }, look.pictures.at(-1));
  assert.deepEqual(size, [960, 392], 'two frames beside each other, under their captions');
  assert.equal(moved(await pressLook()), 0);
});

test('a sentence does not wait for a look that has the movement', async () => {
  const from = looks().length;
  const { opened, open } = gate();
  bench.looks = [[{ wait: opened }, { say: 'Nothing new.' }]];
  await turnTo(2);
  assert.equal(moved(await lookAfter(from)), 1);
  await speak('The block is made of wood.');
  const request = await sentWith('The block is made of wood.'); // the look has no answer yet
  assert.equal(moved(request), 0);
  open();
  await idle();
});

test('a sentence that took the movement along uses it up', async () => {
  await turnTo(3);
  await wait(900); // until the camera has looked at it
  await speak('It goes like this');
  const request = await sentWith('It goes like this');
  assert.equal(moved(request), 1);
  const from = bench.asked.indexOf(request) + 1;
  await idle();
  await pressLook();
  assert.deepEqual(bench.asked.slice(from).filter(moved), []);
});

test('a look that fails takes the movement along when it is tried again', async () => {
  const from = looks().length;
  bench.looks = [new Error('gone')];
  await turnTo(5);
  assert.equal(moved(await lookAfter(from)), 1);
  assert.equal(moved(await lookAfter(from + 1)), 1);
  assert.equal(moved(await pressLook()), 0);
});

test('a sentence said while the request before it is put together keeps its pictures for its own', async () => {
  await idle();
  await turnTo(6);
  await wait(900);
  await bench.page.evaluate(() => { // no picture is ready until window.develop()
    const proto = HTMLCanvasElement.prototype;
    const real = proto.toBlob;
    const ready = new Promise((ok) => (window.develop = ok));
    proto.toBlob = function (...given) {
      ready.then(() => real.apply(this, given));
    };
  });
  const quick = bench.quick.length;
  await speak('It goes like this');
  await soon(() => bench.quick.length > quick, 'its request has begun');
  await turnTo(7);
  await wait(900);
  await speak('The lid opens like this');
  await bench.page.evaluate(() => window.develop());
  const about = (request, words) => list(request).filter((l) => l.includes(`"${words}"`)).map((l) => (/MOVEMENT picture/.test(l) ? 'movement' : 'camera'));
  const second = await sentWith('The lid opens like this');
  const first = bench.asked.findLast((a) => a.prompt.split('NEW words:\n')[1]?.startsWith('It goes like this\n'));
  assert.doesNotMatch(first.prompt, /The lid opens like this/);
  assert.deepEqual(about(first, 'It goes like this'), ['camera', 'movement']);
  assert.deepEqual(about(second, 'The lid opens like this'), ['camera', 'movement']);
  assert.deepEqual(about(second, 'It goes like this'), []);
});
