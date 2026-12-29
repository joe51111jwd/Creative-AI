// A microphone that is missing or hears nothing is pointed out in the recording bar while the model builds live.
import assert from 'node:assert/strict';
import { bench, openPage, test } from './page.js';

openPage();

const warning = () => bench.page.locator('.bar-rec .unheard[role=status]');
const hear = (mic, seconds = 1) => bench.page.evaluate(([level, n]) => {
  for (let i = 0; i < n; i++) window.panel.stats({ mic: level, seconds: i, per_second: {}, totals: {}, stills: 0, camera_fps: 30, size: [1920, 1440], written: 120e6, free: 50e9, waiting: 0 });
}, [mic, seconds]);

test('ten seconds without a sound bring up the warning, once', async () => {
  await bench.page.evaluate(async () => {
    const { createRecordPanel } = await import('/src/record-panel.js');
    document.body.dataset.record = 'live';
    window.panel = createRecordPanel({ recorder: { info: { home: '', free: 0 }, list: async () => [] }, building: () => true });
    await window.panel.started(document.createElement('canvas').captureStream());
    window.changes = 0;
    new MutationObserver((all) => (window.changes += all.length)).observe(document.querySelector('.unheard'), { childList: true, characterData: true, subtree: true });
  });
  await hear(0, 9);
  assert.equal(await warning().textContent(), '');
  await hear(0, 2);
  assert.ok(await warning().isVisible());
  assert.equal(await warning().innerText(), 'Nothing heard. Is the right mic on?');
  await hear(0, 5);
  assert.equal(await bench.page.evaluate(() => window.changes), 1);
});

async function nothingCovered() {
  for (const width of [1360, 900, 390]) {
    await bench.page.setViewportSize({ width, height: 850 });
    const { bar, parts } = await bench.page.evaluate(() => {
      const rect = (n) => n.getBoundingClientRect().toJSON();
      const bar = document.querySelector('.bar-rec');
      return { bar: rect(bar), parts: [...bar.querySelectorAll('.clock, .brief, .unheard, button:not([hidden])')].map(rect) };
    });
    for (const [i, a] of parts.entries()) {
      assert.ok(a.width > 0 && a.left >= bar.left && a.right <= bar.right && a.bottom <= bar.bottom, `part ${i} is inside the bar at ${width}`);
      for (const b of parts.slice(i + 1)) assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `part ${i} is not covered at ${width}`);
    }
    assert.ok(parts[1].width > 150, `the camera text is not squeezed at ${width}`);
  }
}

test('the camera and size text stays readable beside it, also in a narrow window', nothingCovered);

test('so does it with “Reconnect camera” there too', async () => {
  await bench.page.evaluate(() => window.panel.camera(null));
  assert.ok(await bench.page.locator('#reconnect').isVisible());
  await nothingCovered();
});

test('it goes away with the first sound', async () => {
  await hear(0.1);
  assert.equal(await warning().textContent(), '');
});

test('a missing microphone is said at once', async () => {
  await hear(null);
  assert.ok(await warning().isVisible());
  assert.equal(await warning().innerText(), 'No microphone');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
