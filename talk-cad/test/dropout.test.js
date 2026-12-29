// The camera drops out in the middle of a recording: words still reach Claude,
// but the frame the video froze on does not, until a camera is picked again.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, steadyCamera, test, text, until, wait } from './page.js';

openPage(steadyCamera);
const block = (w) => [{ say: 'A block.' }, { param: 'w', value: w, source: 'said' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];

async function sentWith(words) {
  const mine = () => bench.asked.find((a) => a.prompt.includes(`NEW words:\n${words}`));
  await speak(words);
  for (let i = 0; i < 300 && !mine(); i++) await wait(30);
  assert.ok(mine(), `"${words}" is sent`);
  return mine();
}

test('while the camera runs, words go with a picture', async () => {
  bench.answers = [block(77)];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  assert.ok((await sentWith('It is a small flat block.')).images >= 1);
  await dimsAre('77 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await bench.page.evaluate(() => (window.side = 1));
  await until(() => document.querySelector('#views button')); // a side is kept, and must not go with later words
  await idle();
});

test('a paused camera gives no picture', async () => {
  await bench.page.evaluate(() => Object.defineProperty(document.querySelector('#video').srcObject.getVideoTracks()[0], 'muted', { configurable: true, value: true }));
  assert.equal((await sentWith('There is a groove along this edge.')).images, 0);
  await idle();
  await bench.page.evaluate(() => delete document.querySelector('#video').srcObject.getVideoTracks()[0].muted);
  assert.ok((await sentWith('The groove is on this side.')).images >= 1);
  await idle();
});

test('once the camera has disconnected, words go without a picture and are still acted on', async () => {
  await bench.page.evaluate(() => {
    const [track] = document.querySelector('#video').srcObject.getVideoTracks();
    track.stop();
    track.dispatchEvent(new Event('ended')); // stop() alone does not say so
  });
  await until(() => /The camera disconnected/.test(document.querySelector('#problem').textContent));
  bench.answers = [block(90)];
  const { images, prompt } = await sentWith('Stretch it out to where my thumb is.');
  assert.equal(images, 0);
  assert.match(prompt, /No pictures this time/);
  await dimsAre('90 mm', '20 mm', '10 mm');
  await idle();
});

test('a photo added meanwhile does not cover the camera', async () => {
  const from = bench.asked.length;
  await bench.page.setInputFiles('#more', 'example/3.jpg');
  const after = () => bench.asked.slice(from).map((a) => a.prompt.split('---- PICTURES ----')[1]);
  for (let i = 0; i < 300 && !after().some((p) => /A photo they just added/.test(p)); i++) await wait(30);
  assert.ok(after().some((p) => /A photo they just added/.test(p)), 'the photo is sent');
  assert.ok(!after().some((p) => /The camera right now/.test(p)), 'the frozen frame is not');
  assert.equal(await bench.page.evaluate(() => document.querySelector('#stage').dataset.mode), 'live');
  assert.equal(await bench.page.locator('#still').isVisible(), false);
  await idle();
});

test('after the camera is picked again, the next words have a picture', async () => {
  await bench.page.locator('#record select').dispatchEvent('change');
  await until(() => !/The camera disconnected/.test(document.querySelector('#problem').textContent));
  const { images, prompt } = await sentWith('This end is square.');
  assert.ok(images >= 1);
  assert.match(prompt, /The camera as they finished saying "This end is square/);
  assert.doesNotMatch(await text('#problem'), /camera/);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
