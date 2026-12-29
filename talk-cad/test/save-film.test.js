// The film of how a part moves, from the Save menu to a video that plays.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mechanismOf } from '../src/linkage.js';
import { roundOf } from '../src/round.js';
import { bench, dimsAre, openPage, test, text, until } from './page.js';

openPage();

const block = (id, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w: 'length', h: 40 }, ...more });
const box = {
  name: 'Pencil box',
  named: true,
  params: { length: { label: 'Length', value: 60, unit: 'mm', source: 'said' } },
  features: [block('box', 20), block('lid', 6, { group: 'lid', at: [0, 0, 20] })],
  joints: [{ id: 'hinge', group: 'lid', type: 'hinge', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 0 }],
};
const button = () => bench.page.locator('[data-save=film]');
const openMenu = () => bench.page.locator('#save').evaluate((d) => (d.open = true));
async function open(part) {
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await until((n) => document.querySelector('#part-name').value === n, part.name);
  await openMenu();
}

test('only a part with a piece that moves has the button', async () => {
  await openMenu();
  assert.equal(await button().isVisible(), false, 'the example has no moving piece');
  await open(box);
  assert.equal(await button().isVisible(), true);
  await open({ ...box, name: 'Fixed box', joints: [{ ...box.joints[0], max: 0 }] });
  assert.equal(await button().isVisible(), false, 'a joint without a way does not move');
});

test('the film shows the part as it was, while a typed sentence changes the model', async () => {
  const { page } = bench;
  await open(box);
  await dimsAre('60 mm', '40 mm', '26 mm');
  const saved = page.waitForEvent('download', { timeout: 60000 });
  await button().click();
  await page.waitForFunction(() => /^Making the film: \d+%$/.test(document.querySelector('#save-result').textContent), null, { timeout: 40000 });
  assert.equal(await button().isDisabled(), true);
  await page.fill('#words', 'make the length 80 mm');
  await page.press('#words', 'Enter');
  await dimsAre('80 mm', '40 mm', '26 mm');
  await page.fill('#part-name', 'Another box');
  await page.press('#part-name', 'Enter');
  assert.match(await text('#save-result'), /^Making the film/, 'the model changed before the film was done');

  const file = await saved;
  const [, extension] = /^pencil-box\.(mp4|webm)$/.exec(file.suggestedFilename()) ?? assert.fail(file.suggestedFilename());
  await until(() => document.querySelector('#save-result').textContent.startsWith('Saved'));
  const said = await text('#save-result');
  assert.ok(said.startsWith(`Saved pencil-box.${extension}.`), said);
  assert.equal(/cannot make an MP4/.test(said), extension !== 'mp4');
  assert.equal(await button().isDisabled(), false);

  const film = await page.evaluate(async ([data, type]) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const video = Object.assign(document.createElement('video'), { muted: true, src: URL.createObjectURL(new Blob([bytes], { type })) });
    const once = (what) => new Promise((ok, no) => {
      video.addEventListener(what, ok, { once: true });
      video.addEventListener('error', () => no(new Error(video.error.message)), { once: true });
    });
    await once('loadeddata');
    const pictureAt = async (time) => {
      const there = once('seeked');
      video.currentTime = time;
      await there;
      const g = new OffscreenCanvas(video.videoWidth, video.videoHeight).getContext('2d');
      g.drawImage(video, 0, 0);
      return g.getImageData(0, 0, video.videoWidth, video.videoHeight).data;
    };
    const apart = (a, b) => a.reduce((n, v, i) => n + (Math.abs(v - b[i]) > 40), 0);
    const last = await pictureAt(1e6); // also makes the browser find the length of a WebM
    const seconds = video.duration;
    const [first, middle] = [await pictureAt(0), await pictureAt(seconds / 2)];
    video.currentTime = 0;
    await video.play();
    await once('timeupdate');
    return { seconds, size: [video.videoWidth, video.videoHeight], opened: apart(first, middle), back: apart(first, last), plays: !video.paused };
  }, [readFileSync(await file.path()).toString('base64'), `video/${extension}`]);
  const { t: seconds } = roundOf(mechanismOf(box), ['', 'lid']).at(-1);
  assert.ok(film.seconds > seconds - 0.15 && film.seconds < seconds + 0.4, `${film.seconds} s long and not ${seconds}`);
  assert.deepEqual(film.size, [1280, 720]);
  assert.ok(film.plays);
  assert.ok(film.opened > 10000 && film.back < film.opened / 5, `the lid opens (${film.opened}) and closes again (${film.back})`);
});

test('a film that fails says so, and its drawing is freed', async () => {
  const { page } = bench;
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.captureStream = function () {
      window.filmed = this;
      throw new Error('no film today');
    };
  });
  await openMenu();
  await button().click();
  await page.waitForFunction(() => document.querySelector('#save-result').textContent === 'Could not save: no film today.', null, { timeout: 40000 });
  await until(() => window.filmed.getContext('webgl2').isContextLost());
  assert.equal(await button().isDisabled(), false);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []);
});
