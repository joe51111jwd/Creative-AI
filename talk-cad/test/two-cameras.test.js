// With more than one camera, the recording bar says which one is filmed while the
// model builds, and another can be picked there without ending the recording.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { bench, openPage, test, until, wait } from './page.js';

// Two cameras that say which one they are, as real ones do.
openPage(() => {
  const { mediaDevices } = navigator;
  const real = mediaDevices.getUserMedia.bind(mediaDevices);
  window.cameras = [['mac', 'MacBook Pro Camera'], ['phone', 'The iPhone with a very long name that someone gave it years ago, Camera']];
  mediaDevices.enumerateDevices = async () => window.cameras.map(([deviceId, label]) => ({ kind: 'videoinput', deviceId, label }));
  mediaDevices.getUserMedia = async (want) => {
    if (want.video && window.taken) throw new DOMException('Could not start video source', 'NotReadableError');
    const stream = await real(want.video ? { video: true } : want);
    if (!want.video) return stream;
    const [track] = stream.getVideoTracks();
    const settings = track.getSettings.bind(track);
    const deviceId = want.video.deviceId?.ideal ?? 'mac';
    track.getSettings = () => ({ ...settings(), deviceId });
    return stream;
  };
});

const menu = () => bench.page.locator('.bar-rec select');
const filming = () => bench.page.evaluate(() => document.querySelector('#video').srcObject.getVideoTracks()[0].getSettings().deviceId);
const filmed = (name) => readdirSync(process.env.TALK_CAD_RECORDINGS, { recursive: true }).some((f) => f.includes(name));
const plugIn = (n) => bench.page.evaluate((count) => {
  window.all ??= window.cameras;
  window.cameras = window.all.slice(0, count);
  navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
}, n);

test('the bar shows which camera is filmed while the model builds', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await menu().waitFor();
  assert.equal(await menu().inputValue(), 'mac');
  assert.equal(await bench.page.locator('#record select').count(), 1);
});

test('a camera that another app is using can be chosen again, and the first is filmed meanwhile', async () => {
  await bench.page.evaluate(() => (window.taken = true));
  await menu().selectOption('phone');
  await until(() => document.querySelector('#problem').textContent.includes('Close that app, then choose the camera again.'));
  await until(() => document.querySelector('.bar-rec select').value === 'mac');
  assert.equal(await filming(), 'mac');
  await bench.page.evaluate(() => (window.taken = false));
});

test('choosing the other camera films that one, and the recording goes on', async () => {
  assert.ok(!filmed('camera-2.'));
  await menu().selectOption('phone');
  await until(() => document.querySelector('#video').srcObject.getVideoTracks()[0].getSettings().deviceId === 'phone');
  for (let i = 0; i < 300 && !filmed('camera-2.'); i++) await wait(30);
  assert.ok(filmed('camera-2.'), 'the film of the second camera is on disk');
  assert.equal(await filming(), 'phone');
  assert.equal(await menu().inputValue(), 'phone');
  assert.equal(await bench.page.evaluate(() => document.querySelector('#stage').dataset.mode), 'live');
  const clock = await bench.page.locator('.clock').innerText();
  await until((was) => document.querySelector('.clock').textContent !== was, clock);
});

test('a long camera name leaves everything in the bar its own place, beside a warning too', async () => {
  const { bar, parts, width } = await bench.page.evaluate(() => {
    const bar = document.querySelector('.bar-rec');
    document.querySelector('.brief').textContent = '1920 × 1080, 60 frames a second, 120 MB saved';
    document.querySelector('.unheard').textContent = 'Nothing heard. Is the right mic on?';
    const rect = (n) => n.getBoundingClientRect().toJSON();
    return { bar: rect(bar), parts: [...bar.querySelectorAll('.clock, .brief, select, .unheard, button:not([hidden])')].map(rect), width: innerWidth };
  });
  assert.equal(width, 1360);
  const over = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  for (const [i, part] of parts.entries()) {
    assert.ok(part.left >= bar.left && part.right <= bar.right && part.bottom <= bar.bottom, `part ${i} is in the bar`);
    assert.ok(!parts.some((other) => other !== part && over(part, other)), `part ${i} has its own place`);
  }
  const buttons = parts.slice(4);
  assert.ok(buttons.every((b) => b.top === buttons[0].top), 'the buttons are on one line');
  assert.ok(parts[2].width >= 110 && parts[2].width <= 220, `the menu is ${parts[2].width} wide`);
});

test('with one camera there is no menu, and it comes back with the second', async () => {
  await plugIn(1);
  await menu().waitFor({ state: 'hidden' });
  await plugIn(2);
  await menu().waitFor();
  assert.equal(await menu().inputValue(), 'phone');
});

test('when only recording, the menu stays with the other facts, also for one camera', async () => {
  await plugIn(1);
  await bench.page.evaluate(async () => {
    const { createRecordPanel } = await import('/src/record-panel.js');
    document.body.dataset.record = 'only';
    const panel = createRecordPanel({ recorder: { info: { home: '', free: 0 }, list: async () => [] }, building: () => false, onGuide() {} });
    await panel.started(document.createElement('canvas').captureStream());
  });
  assert.ok(await bench.page.locator('#record .pad dd select').isVisible());
  assert.equal(await menu().count(), 0);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
