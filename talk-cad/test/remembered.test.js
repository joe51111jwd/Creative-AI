// A side they named while showing it: its picture goes along when they talk about it again.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const LABEL = 'The front, as they showed it earlier.';
const block = [{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 77, h: 20 } } }];
async function sentWith(words) {
  await speak(words);
  const find = () => bench.asked.find((a) => a.prompt.split('NEW words:\n')[1]?.includes(words));
  for (let i = 0; i < 200 && !find(); i++) await wait(50);
  assert.ok(find(), `"${words}" is sent`);
  await idle();
  return find();
}
async function turnTo(side) {
  await bench.page.evaluate((n) => (window.side = n), side);
  await wait(600); // until the video shows it
}

let front;
test('the front is shown and named', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await wait(600);
  front = await sentWith('This is what the front looks like');
  assert.ok(!front.prompt.includes(LABEL), 'the same picture does not go twice');
});

test('its picture goes along when they talk about it from another side', async () => {
  await turnTo(2);
  const { prompt, pictures } = await sentWith('the front should be rounder');
  const at = Number(new RegExp(`(\\d+)\\. ${LABEL}`).exec(prompt)?.[1]);
  assert.ok(at > 1, 'after the picture of now');
  const apart = (a, b) => bench.page.evaluate(async (two) => {
    const [x, y] = await Promise.all(two.map(async (data) => {
      const image = Object.assign(new Image(), { src: `data:image/jpeg;base64,${data}` });
      await image.decode();
      const g = Object.assign(document.createElement('canvas'), { width: 40, height: 30 }).getContext('2d');
      g.drawImage(image, 0, 0, 40, 30);
      return g.getImageData(0, 0, 40, 30).data;
    }));
    return x.reduce((sum, v, i) => sum + Math.abs(v - y[i]), 0) / x.length;
  }, [a, b]);
  assert.ok(await apart(pictures[at - 1], front.pictures[0]) < 3, 'it is the picture of the front');
  assert.ok(await apart(pictures[0], front.pictures[0]) > 3, 'the camera shows another side');
});

test('it stays out when they mean something else', async () => {
  assert.ok(!(await sentWith('the front hinge should be rounder')).prompt.includes(LABEL));
});

test('a new part forgets it', async () => {
  await bench.page.click('#new');
  bench.answers = [block];
  await sentWith('It is another block');
  assert.ok(!(await sentWith('the front should be flatter')).prompt.includes(LABEL));
});
