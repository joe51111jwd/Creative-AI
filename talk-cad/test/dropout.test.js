// The camera drops out in the middle of a recording: words still reach Claude,
// but the frame the video froze on does not, until a camera is picked again.
// The microphone drops out too: another one takes over, or the page says there is no sound.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, idle, openPage, speak, steadyCamera, test, text, until, wait } from './page.js';

openPage(steadyCamera);
const holdMic = () => bench.page.evaluate(() => { // the microphone in use can be reached, and can be missing
  const real = navigator.mediaDevices.getUserMedia;
  window.micsAsked = 0;
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (want.video) return real(want);
    window.micsAsked++;
    if (window.noMic) throw new DOMException('Requested device not found', 'NotFoundError');
    return (window.sound = await real(want));
  };
});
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
  await holdMic();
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

const HOME = process.env.TALK_CAD_RECORDINGS;
const session = () => readdirSync(HOME).sort().at(-1);
const events = () => readFileSync(path.join(HOME, session(), 'events.ndjson'), 'utf8').split('\n').slice(0, -1).map((l) => JSON.parse(l));
const films = () => events().filter((e) => e.type === 'film-start' && e.film === 'camera').map((e) => e.file);
const lost = () => events().filter((e) => e.where === 'mic');
const written = (file) => statSync(path.join(HOME, session(), file)).size;
const levels = (after) => events().filter((e) => e.type === 'stats' && e.id > after).map((e) => e.mic);
async function come(ready, what) {
  for (let i = 0; i < 300 && !ready(); i++) await wait(30);
  assert.ok(ready(), what);
}
const endMic = () => bench.page.evaluate(() => {
  const [track] = window.sound.getAudioTracks();
  track.stop();
  track.dispatchEvent(new Event('ended'));
});
// The loudest moment of a film's sound.
const loudest = (file) => bench.page.evaluate(async (url) => {
  const sound = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await fetch(url)).arrayBuffer());
  return sound.getChannelData(0).reduce((most, v) => Math.max(most, Math.abs(v)), 0);
}, `/rec/${session()}/file/${file}`);
const noSound = /The microphone disconnected, so the recording goes on without sound\./;

test('when the microphone disconnects, the next one is filmed and measured', async () => {
  const before = films().length;
  await endMic();
  await come(() => films().length === before + 1, 'another camera film starts');
  assert.deepEqual(lost().map((e) => [e.type, e.text]), [['error', 'the microphone disconnected']]);
  await come(() => levels(lost()[0].id).some((v) => v > 0), 'the level moves again');
  await come(() => written(films().at(-1)) > 200000, 'the new film grows');
  assert.ok((await loudest(films().at(-1))) > 0.01, 'the new film has sound');
  assert.doesNotMatch(await text('#problem'), noSound);
});

test('with no microphone left the recording goes on, and says it has no sound', async () => {
  const before = films().length;
  await bench.page.evaluate(() => (window.noMic = true));
  await endMic();
  await until(() => /goes on without sound/.test(document.querySelector('#problem').textContent));
  const size = written(films().at(-1));
  await come(() => written(films().at(-1)) > size + 100000, 'the camera is still filmed');
  assert.equal(films().length, before);
  assert.equal(lost().length, 2);
  await come(() => levels(lost()[1].id).includes(null), 'no level is shown');
});

test('a camera that drops out and comes back leaves that sentence', async () => {
  await drop();
  await until(() => /goes on without sound.*The camera disconnected|The camera disconnected.*goes on without sound/.test(document.querySelector('#problem').textContent));
  await reconnect().click();
  await until(() => !/The camera disconnected/.test(document.querySelector('#problem').textContent));
  assert.match(await text('#problem'), noSound);
});

test('a microphone that is plugged in brings the sound back', async () => {
  const before = films().length;
  await bench.page.evaluate(() => {
    window.noMic = false;
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
  });
  await until(() => !/without sound/.test(document.querySelector('#problem').textContent));
  await come(() => films().length > before && levels(lost()[1].id).some((v) => v > 0), 'it is filmed and measured');
});

test('once Stop was pressed, a microphone that ends is not replaced', async () => {
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  const asked = await bench.page.evaluate(() => window.micsAsked);
  const before = events().length;
  await endMic();
  await bench.page.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange')));
  await wait(300);
  assert.equal(await bench.page.evaluate(() => window.micsAsked), asked);
  assert.equal(events().length, before);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
