// A black part in a bright room: the page says once that it is hard to see.
import assert from 'node:assert/strict';
import { bench, openPage, speak, test, text, until, wait } from './page.js';

openPage(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 960 });
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want.video) return real(want);
    const g = canvas.getContext('2d');
    setInterval(() => {
      g.fillStyle = '#bbb';
      g.fillRect(0, 0, 1280, 960);
      g.fillStyle = '#080808';
      g.fillRect(480 + 100 * Math.sin(performance.now() / 300), 250, 200, 500);
    }, 50);
    return canvas.captureStream(20);
  };
  window.offers = 0;
  addEventListener('DOMContentLoaded', () => {
    const said = document.querySelector('#said');
    new MutationObserver(() => (window.offers += /hard to see/.test(said.textContent))).observe(said, { childList: true });
  });
});

test('a dark part that is moved about brings the offer, beside the question', async () => {
  await bench.page.click('#start');
  await until(() => window.offers === 1);
  assert.equal(await bench.page.locator('#ask').isVisible(), true);
});

test('it is not offered a second time', async () => {
  await speak('undo');
  await until(() => !/hard to see/.test(document.querySelector('#said').textContent));
  await wait(4500);
  assert.equal(await bench.page.evaluate(() => window.offers), 1);
  assert.doesNotMatch(await text('#said'), /hard to see/);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []);
});
