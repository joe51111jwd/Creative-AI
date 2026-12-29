// The camera drops out in the middle of a recording: words still reach Claude,
// but the frame the video froze on does not, until a camera is picked again.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { bench, dimsAre, idle, openPage, speak, steadyCamera, test, text, until, wait } from './page.js';

openPage(steadyCamera);
const block = (w) => [{ say: 'A block.' }, { param: 'w', value: w, source: 'said' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];

const drop = () => bench.page.evaluate(() => {
  const [track] = document.querySelector('#video').srcObject.getVideoTracks();
  track.stop();
  track.dispatchEvent(new Event('ended')); // stop() alone does not say so
});
const reconnect = () => bench.page.locator('#reconnect');
const filmed = (name) => readdirSync(process.env.TALK_CAD_RECORDINGS, { recursive: true }).some((f) => f.includes(name));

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
  assert.equal(await reconnect().isVisible(), false);
  await drop();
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

test('the list of cameras follows what is plugged in', async () => {
  await bench.page.evaluate(() => {
    const { mediaDevices } = navigator;
    mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'phone', label: 'Phone' }];
    mediaDevices.dispatchEvent(new Event('devicechange'));
  });
  await until(() => document.querySelector('#record select').textContent === 'Phone');
  assert.equal(await bench.page.locator('#record select').inputValue(), '', 'a camera that is not in use is not shown as chosen');
  await bench.page.evaluate(() => delete navigator.mediaDevices.enumerateDevices);
});

test('“Reconnect camera” brings the picture back and films it, while the model stays', async () => {
  assert.match(await text('#problem'), /Reconnect camera/);
  assert.ok(await reconnect().isVisible());
  assert.ok(!filmed('camera-2.'));
  await reconnect().click();
  await reconnect().waitFor({ state: 'hidden' });
  await until(() => {
    const video = document.querySelector('#video');
    return video.srcObject.getVideoTracks()[0].readyState === 'live' && !video.paused && video.videoWidth > 0;
  });
  await until(() => !/The camera disconnected/.test(document.querySelector('#problem').textContent));
  for (let i = 0; i < 300 && !filmed('camera-2.'); i++) await wait(30);
  assert.ok(filmed('camera-2.'), 'a second camera film is on disk');
  await dimsAre('90 mm', '20 mm', '10 mm');
  assert.ok((await sentWith('That edge is flat.')).images >= 1);
  await idle();
});

test('after the camera is picked again, the next words have a picture', async () => {
  await drop();
  await reconnect().waitFor();
  await bench.page.locator('#record select').dispatchEvent('change');
  await until(() => !/The camera disconnected/.test(document.querySelector('#problem').textContent));
  const { images, prompt } = await sentWith('This end is square.');
  assert.ok(images >= 1);
  assert.match(prompt, /The camera as they finished saying "This end is square/);
  assert.doesNotMatch(await text('#problem'), /camera/);
  assert.equal(await reconnect().isVisible(), false);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
