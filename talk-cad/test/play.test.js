// Play shows how the model works, over and over, without the engine and without changing the part.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, until, wait } from './page.js';

openPage(() => {
  window.builds = 0;
  const { postMessage } = Worker.prototype;
  Worker.prototype.postMessage = function (msg, ...more) {
    if (msg?.type === 'build') window.builds++;
    return postMessage.call(this, msg, ...more);
  };
});
const block = (id, w, h, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more } });
const slider = () => bench.page.locator('#joints input');
const now = async () => Number(await slider().inputValue());
const play = () => bench.page.click('#play');
const undo = () => bench.page.click('#undo');
const builds = () => bench.page.evaluate(() => window.builds);
const reads = (want) => until((w) => document.querySelector('#play').textContent === w, want);
const nowIs = (want) => until((w) => document.querySelector('#joints input').value === w, String(want));
const between = (low, high) => until(([a, b]) => {
  const at = Number(document.querySelector('#joints input').value);
  return at > a && at < b;
}, [low, high]);
const savedNow = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.joints[0].now);
const staysPut = async () => {
  const at = await now();
  await wait(300);
  assert.equal(await now(), at, 'it stands still');
  return at;
};

test('a part without joints has no Play', async () => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(await bench.page.locator('#play').isVisible(), false);
});

test('a box with a lid has one', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[
    block('box', 40, 40, 16), block('lid', 40, 40, 4, { group: 'lid', at: [0, 0, 16] }),
    { joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 16], min: 0, max: 90, now: 0 } },
  ]];
  await speak('It is a box with a lid.');
  await dimsAre('40 mm', '40 mm', '20 mm');
  await idle();
  await bench.page.locator('#play').waitFor();
  await reads('Play');
  await slider().fill('30');
  await until(() => parseFloat(document.querySelectorAll('.dim')[2].textContent) > 35);
  await wait(500);
});

test('it goes to the start, opens the lid and closes it again, and nothing is built or saved for that', async () => {
  const before = await builds();
  await play();
  await reads('Stop');
  await between(-1, 2);
  await between(80, 91);
  assert.match(await bench.page.locator('#joints output').innerText(), /^(8|9)\d°$/);
  await between(-1, 10);
  await between(40, 91);
  assert.equal(await builds(), before, 'no build for the frames');
  assert.equal(await savedNow(), 30, 'the part is as it was');
});

test('Stop keeps the pose with one build, and one undo brings the one before it back', async () => {
  const before = await builds();
  await between(40, 80);
  await play();
  await reads('Play');
  const at = await staysPut();
  assert.notEqual(at, 30);
  assert.equal(await builds(), before + 1);
  assert.ok(Math.abs((await savedNow()) - at) <= 0.5);
  await undo();
  await nowIs(30);
});

test('taking hold of the slider stops it there, and the slider goes on from the pose on screen', async () => {
  await play();
  await between(1, 29);
  await between(40, 80);
  const { x, y, width, height } = await slider().boundingBox();
  await bench.page.mouse.move(x + width / 2, y + height / 2);
  await bench.page.mouse.down();
  await reads('Play');
  await between(40, 50);
  await staysPut();
  await bench.page.mouse.move(x + width - 8, y + height / 2);
  await nowIs(90);
  await bench.page.mouse.up();
});

test('taking hold of the lid stops it too', async () => {
  const { x, y, width, height } = await bench.page.locator('#view').boundingBox();
  await play();
  await bench.page.mouse.move(x + width / 2, y + height / 2);
  await between(40, 80);
  await between(-1, 8); // nearly shut, the lid is what lies in the middle of the view
  await bench.page.mouse.down();
  await reads('Play');
  await staysPut();
  await bench.page.mouse.up();
});

test('a command that moves the lid takes over', async () => {
  await play();
  await between(-1, 5);
  await speak('Open it.');
  await reads('Play');
  await nowIs(90);
  assert.equal(await staysPut(), 90);
});

test('a command that turns the lid by an angle counts from the pose on screen', async () => {
  await play();
  await between(-1, 5);
  await between(30, 60);
  await speak('Turn the lid back 10 degrees.');
  await reads('Play');
  assert.ok((await staysPut()) < 79.5, 'not 10 less than the 90 it stood at before');
});

test('a change that lands meanwhile plays on with the new round, until nothing moves any more', async () => {
  await idle();
  await play();
  bench.answers = [[{ joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 16], min: 0, max: 40, now: 0 } }]];
  await speak('The lid stops much earlier than that.');
  await until(() => document.querySelector('#joints input').max === '40');
  await reads('Stop');
  await between(-1, 3);
  await between(35, 41);
  await between(-1, 3);
  await idle();
  await bench.page.click('#new');
  await until(() => document.querySelector('#play').hidden);
  await reads('Play');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/ERR_INCOMPLETE_CHUNKED|status of 502|fonts\./.test(e)), []));
