// "It goes like this" takes the movement the camera has just seen along to Claude.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';
import { movementShown } from '../src/sides.js';

openPage(steadyCamera);

const block = [{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 77, h: 20 } } }];
const list = ({ prompt }) => prompt.split('---- PICTURES ----')[1].split('---- NOW ----')[0].trim().split('\n');
const rowIn = (request) => list(request).findIndex((l) => /MOVEMENT picture/.test(l));
async function asked(find, what) {
  for (let i = 0; i < 200 && !bench.asked.some(find); i++) await wait(50);
  assert.ok(bench.asked.some(find), what);
  await idle();
  return bench.asked.find(find);
}
async function sentWith(words) {
  await speak(words);
  return asked((a) => a.prompt.split('NEW words:\n')[1]?.includes(words), `"${words}" is sent`);
}
async function turnTo(side) {
  await bench.page.evaluate((n) => (window.side = n), side);
  await wait(900); // until the camera has looked at it
}
const sizeOf = (data) => bench.page.evaluate(async (jpeg) => {
  const image = Object.assign(new Image(), { src: `data:image/jpeg;base64,${jpeg}` });
  await image.decode();
  return [image.width, image.height];
}, data);

test('squeezing, twisting and popping up are movements, a shape or a fault is not', () => {
  for (const sentence of [
    'you squeeze it like this', 'watch it twist', 'see how it extends', 'this bit twists', 'it extends', 'this part spins', 'it clicks open', 'when I press this it pops up',
  ]) assert.equal(movementShown(sentence), true, sentence);
  for (const sentence of [
    'it bends here', 'it twists too far', 'I want to see how it moves', 'it does not extend',
  ]) assert.equal(movementShown(sentence), false, sentence);
});

test('a movement shown with the first words waits for the request after the rough sketch', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await wait(900);
  await turnTo(1);
  assert.equal(rowIn(await sentWith('It goes like this')), -1);
  await asked((a) => rowIn(a) >= 0, 'the movement is sent after it');
  assert.equal(bench.asked.filter((a) => rowIn(a) >= 0).length, 1, 'once');
});

test('with a still camera only the usual pictures go', async () => {
  await sentWith('This is what the front looks like');
  await wait(8500);
  const request = await sentWith('it moves like that');
  assert.equal(rowIn(request), -1);
  assert.match(list(request)[0], /finished saying "it moves like that"/);
});

test('the row goes with the sentence, before the sides shown earlier', async () => {
  await turnTo(2);
  const request = await sentWith('it opens like this at the front');
  const lines = list(request);
  const at = rowIn(request);
  assert.match(lines[0], /finished saying/);
  assert.match(lines[at], /for "it opens like this at the front": the frames of one movement in order.* its time from the first one\./);
  assert.ok(at > 0 && at < lines.findIndex((l) => /The front, as they showed it earlier/.test(l)), lines.join('\n'));
  assert.equal(request.images, lines.length);
  assert.deepEqual(await sizeOf(request.pictures[at]), [960, 392], 'two frames beside each other, under their captions');
  assert.deepEqual(bench.errors, []);
});

test('a sentence that a pause cut in two sends one row', async () => {
  let side = 2;
  // How many rows go with these phrases, said `pause` apart, while the thing moves before the last one.
  async function rows(phrases, pause = 2000, between = () => {}) {
    const from = bench.asked.length;
    const last = phrases.at(-1);
    for (const words of phrases) {
      if (words === last) {
        await between();
        if (phrases.length > 1) await wait(pause - 900);
        await turnTo((side = side === 2 ? 1 : 2));
      }
      await speak(words);
    }
    const sent = () => bench.asked.slice(from).filter((a) => a.prompt.split('NEW words:\n')[1]?.split('\n').includes(last));
    for (let i = 0; i < 200 && !sent().length; i++) await wait(50);
    assert.ok(sent().length, `"${last}" is sent`);
    await idle();
    return bench.asked.slice(from).filter((a) => rowIn(a) >= 0).map((a) => list(a)[rowIn(a)].match(/for "(.*?)"/)[1]);
  }
  const open = "now we're gonna open it up";
  assert.deepEqual(await rows([open, 'like this']), [`${open} like this`]);
  assert.deepEqual(await rows([open, 'like this'], 10000), [], 'too long ago');
  assert.deepEqual(await rows(['it does not open', 'like this']), [], 'denied');
  assert.deepEqual(await rows(['it opens like this']), ['it opens like this']);
  assert.deepEqual(await rows(['it opens like this', 'like this']), ['it opens like this'], 'sent already');
  assert.deepEqual(await rows([open, 'like this'], 2000, () => bench.page.evaluate(() => document.querySelector('#new').click())), [], 'about another part');
  assert.deepEqual(bench.errors, []);
});
