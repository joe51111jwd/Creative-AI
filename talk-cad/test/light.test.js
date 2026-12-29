// The screen as a ring light: a white frame around the camera picture.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const words = () => bench.asked.filter((a) => /NEW words:\n/.test(a.prompt)); // the camera's own looks don't count
const lit = (on) => until((want) => document.querySelector('#stage').hasAttribute('data-light') === want
  && document.querySelector('#light').getAttribute('aria-pressed') === String(want), on);
const boxes = () => bench.page.evaluate(() => ['#stage', '#video'].map((sel) => {
  const { left, top, width, height } = document.querySelector(sel).getBoundingClientRect();
  return { left, top, width, height };
}));

async function framed() {
  const [stage, video] = await boxes();
  assert.ok(Math.abs(video.left - stage.left - stage.width * 0.18) < 1 && Math.abs(video.top - stage.top - stage.height * 0.18) < 1);
  assert.ok(Math.abs(video.width - stage.width * 0.64) < 1 && Math.abs(video.height - stage.height * 0.64) < 1);
  assert.equal(await bench.page.locator('#video').isVisible(), true);
  assert.equal(await bench.page.locator('#stage').evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(255, 255, 255)');
}

test('the button is there while the camera is live, and turns the frame on and off', async () => {
  const { page } = bench;
  assert.equal(await page.locator('#light').isVisible(), false);
  await page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  await page.click('#light');
  await lit(true);
  await framed();
  await page.click('#light');
  await lit(false);
  const [stage, video] = await boxes();
  assert.deepEqual(video, stage);
});

test('the words do the same without asking Claude', async () => {
  for (const [on, off] of [['light on', 'light off'], ['Turn the light on.', 'Turn the light off.'], ['turn on the light', 'turn off the light']]) {
    await speak(on);
    await lit(true);
    await speak(off);
    await lit(false);
  }
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(words().length, 0);
});

test('a sentence about a light part goes to Claude', async () => {
  await speak('The light part is on top');
  for (let i = 0; i < 80 && !words().length; i++) await wait(100);
  assert.match(words()[0].prompt, /NEW words:\nThe light part is on top/);
  await lit(false);
  await idle();
});

test('the question, captions and buttons fit on the frame, wide and narrow, light and dark', async () => {
  const { page } = bench;
  bench.answers = [[{ say: 'A dark cover.' }, { ask: 'How wide is the cover?' }]];
  await speak('It is a black cover.');
  await until(() => document.querySelector('#ask-text').textContent === 'How wide is the cover?');
  await idle();
  await speak('light on');
  await lit(true);
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      await framed();
      for (const sel of ['#ask', '#heard', '#light']) assert.equal(await page.locator(sel).isVisible(), true, `${sel} at ${width}`);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/light-${width}-${colorScheme}.png` });
    }
  }
});

test('stopping the camera ends the light', async () => {
  await speak('stop and save');
  await until(() => document.querySelector('#stage').dataset.mode === 'idle');
  await lit(false);
  assert.equal(await bench.page.locator('#light').isVisible(), false);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []);
});
