// A side they named while showing it, or a side or piece that Claude saw in a picture: that picture goes along when they talk about it again.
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

// How far two sent pictures differ, per colour value.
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

const seen = (side) => ({ seen: [{ picture: 1, side, open: false, pieces: ['body'], sure: true }] });
const earlier = (side) => `${side}, as they showed it earlier.`;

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

test('a side only seen in a picture goes along too', async () => {
  await bench.page.click('#new');
  await turnTo(1);
  bench.answers = [[...block, seen('front')]];
  await sentWith('It is a steel block');
  await turnTo(2);
  const { prompt } = await sentWith('the front is too flat');
  assert.ok(prompt.includes(LABEL));
  assert.ok(!prompt.includes('They said this is'), 'they never named it');
});

test('a name they say wins over what Claude saw', async () => {
  await turnTo(1);
  bench.answers = [[{ say: 'Noted.' }, seen('front')]];
  await sentWith('This is the back');
  await turnTo(2);
  assert.ok(!(await sentWith('the front should be softer')).prompt.includes(LABEL));
  assert.ok((await sentWith('the back should be softer')).prompt.includes(`${earlier('The back')} They said this is the back.`));
});

test('a check gets that picture under their name, not the one Claude gave it', async () => {
  const from = bench.asked.length;
  bench.answers = [[{ say: 'It matches.' }]];
  await bench.page.click('#compare');
  for (let i = 0; i < 100 && bench.asked.length === from; i++) await wait(50);
  await idle();
  const { prompt } = bench.asked[from];
  assert.match(prompt, /seen as the back, closed\..* They said this is the back\./);
  assert.ok(!prompt.includes('seen as the front'));
});

test('undoing "New part" brings it back, also after a redo', async () => {
  const steps = (count) => until((n) => document.querySelectorAll('#steps li').length === n, count);
  const press = async (button, count) => {
    await bench.page.click(button);
    await steps(count);
  };
  await press('#new', 0);
  await press('#undo', 1);
  await press('#redo', 0);
  assert.ok(!(await sentWith('the back should be wider')).prompt.includes(earlier('The back')));
  await press('#undo', 1);
  assert.ok((await sentWith('the back should be longer')).prompt.includes(`${earlier('The back')} They said this is the back.`));
});

test('undo to an empty part forgets it', async () => {
  await speak('undo');
  await until(() => !document.querySelectorAll('#steps li').length);
  assert.ok(!(await sentWith('the back should be thinner')).prompt.includes(earlier('The back')));
});

test('a picture of the inside goes along once the part is closed, and a name they say wins there too', async () => {
  await bench.page.click('#new');
  await turnTo(1);
  bench.answers = [[...block, { seen: [{ ...seen('inside').seen[0], open: true }] }]];
  const open = await sentWith('It is a hollow box');
  await turnTo(2);
  const { prompt, pictures } = await sentWith('the inside is not right');
  const at = Number(new RegExp(`(\\d+)\\. ${earlier('The inside')}`).exec(prompt)?.[1]);
  assert.ok(at > 1, 'after the picture of now');
  assert.ok(await apart(pictures[at - 1], open.pictures[0]) < 3, 'it is the picture of the inside');
  assert.ok(!prompt.includes('They said this is'), 'they never named it');

  await turnTo(1);
  bench.answers = [[{ say: 'Noted.' }, seen('front')]];
  await sentWith('This is the inside');
  await turnTo(2);
  assert.ok(!(await sentWith('the front should be softer')).prompt.includes(LABEL));
  assert.ok((await sentWith('the inside has ribs')).prompt.includes(`${earlier('The inside')} They said this is the inside.`));
});

test('a piece they name goes along as a close cut of the picture that shows it', async () => {
  await bench.page.click('#new');
  await turnTo(1);
  await wait(600); // until that side is kept
  const channel = { feature: { ...block[1].feature, id: 'channel' } };
  bench.answers = [[{ say: 'A channel.' }, channel, { seen: [{ picture: 1, side: 'inside', open: true, pieces: ['channel'], sure: true, boxes: { channel: [0.2, 0.2, 0.4, 0.3] } }] }]];
  await sentWith('It is a folded sheet');
  const label = earlier('The channel');
  assert.ok(!(await sentWith('the channel is shiny')).prompt.includes(label), 'the camera still shows it');
  await turnTo(2);
  const { prompt, pictures } = await sentWith('the metal channel has two holes');
  const at = Number(new RegExp(`(\\d+)\\. ${label}`).exec(prompt)?.[1]);
  assert.ok(at > 1, 'after the picture of now');
  const size = await bench.page.evaluate(async (data) => {
    const image = Object.assign(new Image(), { src: `data:image/jpeg;base64,${data}` });
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, pictures[at - 1]);
  assert.deepEqual(size, [666, 374], 'its box in 1280 x 960, with some room around it');
  const other = await sentWith('this part is made of steel');
  assert.ok(!other.prompt.includes('as they showed it earlier'));
  assert.equal(other.images, pictures.length - 2, 'neither the channel nor the model, which went along when they named it');
  assert.deepEqual(bench.errors, []);
});
