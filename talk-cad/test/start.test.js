// A recording that cannot start lets go of everything it asked for, and the
// next press of Start records as if nothing had happened.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, openPage, test, text, until, wait } from './page.js';

const HOME = process.env.TALK_CAD_RECORDINGS;
const sessions = () => readdirSync(HOME).sort();
const events = (id) => readFileSync(path.join(HOME, id, 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

openPage(() => {
  window.refuse = 'NotAllowedError'; // the camera is not allowed yet
  window.breaks = false; // the next recording fails at its very last step
  window.shares = [];
  window.mics = [];
  window.films = [];
  window.locks = [];
  const wakeLock = {
    async request() {
      const lock = { released: false, release: async () => void (lock.released = true) };
      window.locks.push(lock);
      return lock;
    },
  };
  Object.defineProperty(navigator, 'wakeLock', { value: wakeLock });
  window.seen = (visible) => {
    Object.defineProperty(document, 'hidden', { value: !visible, configurable: true });
    if (!visible) for (const l of window.locks) l.released = true; // as the browser does
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const { mediaDevices } = navigator;
  const ask = mediaDevices.getUserMedia.bind(mediaDevices);
  mediaDevices.getUserMedia = async (want) => {
    if (want.video && window.refuse) throw new DOMException('The browser’s own words', window.refuse);
    const stream = await ask(want);
    if (!want.video) window.mics.push(stream);
    return stream;
  };
  const share = mediaDevices.getDisplayMedia.bind(mediaDevices);
  mediaDevices.getDisplayMedia = async (options) => {
    const stream = await share(options);
    window.shares.push(stream);
    return stream;
  };
  window.MediaRecorder = new Proxy(window.MediaRecorder, {
    construct(Real, args) {
      const film = new Real(...args);
      window.films.push(film);
      return film;
    },
  });
  const listen = document.addEventListener.bind(document);
  document.addEventListener = (type, run, how) => {
    if (type === 'click' && how === true && window.breaks) {
      window.breaks = false;
      throw new Error('the recorder broke');
    }
    listen(type, run, how);
  };
  window.states = (streams) => streams.flatMap((s) => s.getTracks().map((t) => t.readyState));
}, { build: false });

const states = (name) => bench.page.evaluate((n) => window.states(window[n]), name);
const locks = () => bench.page.evaluate(() => window.locks.map((l) => (l.released ? 'let go' : 'held')));
const failed = (words) => until((w) => document.querySelector('#idle-note').textContent.includes(w) && !document.querySelector('#start').disabled, words);

async function recordsNormally() {
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent > '0:01');
  assert.equal(await bench.page.locator('#problem').isVisible(), false, await text('#problem'));
  assert.equal((await states('shares')).at(-1), 'live');
  const before = await locks();
  assert.deepEqual(before.filter((l) => l === 'held'), ['held'], 'the screen is kept on');
  await bench.page.evaluate(() => window.seen(false));
  assert.ok(!(await locks()).includes('held'));
  await bench.page.evaluate(() => window.seen(true));
  assert.deepEqual(await locks(), [...before.map(() => 'let go'), 'held'], 'and again after another tab was looked at');
  await bench.page.click('#stop-recording');
  await until(() => window.locks.every((l) => l.released));
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  const id = sessions().at(-1);
  const { films } = JSON.parse(readFileSync(path.join(HOME, id, 'summary.json'), 'utf8'));
  assert.deepEqual(films.map((f) => f.file.split('-')[0]).sort(), ['camera', 'screen']);
  assert.deepEqual(events(id).filter((e) => e.type === 'error'), []);
}

test('when the camera is refused, the tab is no longer shared, however often they try', async () => {
  for (const tries of [1, 2]) {
    await bench.page.click('#start');
    await until((n) => window.shares.length === n, tries);
    await failed('The camera is not allowed.');
    assert.deepEqual(await states('shares'), Array(tries).fill('ended'));
  }
  assert.deepEqual(sessions(), []);
  assert.deepEqual(await locks(), []);
});

const refuse = (name) => bench.page.evaluate((n) => (window.refuse = n), name);
const buildLive = (on) => bench.page.locator('#record input[type=checkbox]').setChecked(!on);

test('a camera that another app is using is said to be, with the button to press', async () => {
  await refuse('NotReadableError');
  await bench.page.click('#start');
  await failed('Another app, such as a video call, may be using it. Close that app, then press “Start recording” again.');
  assert.ok((await states('shares')).every((s) => s === 'ended'));
});

test('without a camera, a photo or talking is offered while the model builds', async () => {
  await refuse('NotFoundError');
  await bench.page.click('#start');
  await failed('No camera was found. Connect one, then press “Start recording” again.');
  assert.doesNotMatch(await text('#idle-note'), /photo/);
  await buildLive(true);
  await bench.page.click('#start');
  await failed('then press “Start camera” again. A photo or “Start talking” works without a camera.');
  await buildLive(false);
});

test('with the camera allowed again, the next press records', async () => {
  await bench.page.evaluate(() => (window.refuse = false));
  await recordsNormally();
});

test('a recorder that fails to start leaves nothing running', async () => {
  await bench.page.evaluate(() => {
    window.breaks = true;
    window.films.length = 0;
  });
  await bench.page.click('#start');
  await failed('Recording could not start: the recorder broke');
  for (const name of ['shares', 'mics']) assert.ok((await states(name)).every((s) => s === 'ended'), name);
  assert.ok((await locks()).every((l) => l === 'let go'), 'the screen may sleep');
  await until(() => window.films.length === 2 && window.films.every((f) => f.state === 'inactive'));
  await bench.page.evaluate(() => dispatchEvent(new Event('resize'))); // nobody is listening for the recording any more
  await wait(700);
  const id = sessions().at(-1);
  const kept = events(id);
  assert.equal(kept.find((e) => e.type === 'error' && e.where === 'start').text, 'the recorder broke');
  await wait(1300);
  assert.equal(events(id).length, kept.length, 'nothing more is written');
});

test('and the next press records', recordsNormally);

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
