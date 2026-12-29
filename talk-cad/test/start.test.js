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
  window.refuse = true; // the camera is not allowed yet
  window.breaks = false; // the next recording fails at its very last step
  window.shares = [];
  window.mics = [];
  window.films = [];
  const { mediaDevices } = navigator;
  const ask = mediaDevices.getUserMedia.bind(mediaDevices);
  mediaDevices.getUserMedia = async (want) => {
    if (want.video && window.refuse) throw new DOMException('Permission denied', 'NotAllowedError');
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
const failed = (words) => until((w) => document.querySelector('#idle-note').textContent.includes(w) && !document.querySelector('#start').disabled, words);

async function recordsNormally() {
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent > '0:01');
  assert.equal(await bench.page.locator('#problem').isVisible(), false, await text('#problem'));
  assert.equal((await states('shares')).at(-1), 'live');
  await bench.page.click('#stop-recording');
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
