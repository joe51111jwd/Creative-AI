// A microphone that is missing or hears nothing, and listening that broke off, are pointed out in the recording bar while the model builds live.
import assert from 'node:assert/strict';
import { bench, idle, openPage, test, until } from './page.js';

openPage();

const warning = () => bench.page.locator('.bar-rec .unheard[role=status]');
const deaf = () => bench.page.locator('.bar-rec .deaf[role=status]');
const listen = () => bench.page.getByRole('button', { name: 'Turn the mic on' });
const listening = () => until(() => document.querySelector('#mic').textContent === 'Mic on');
const sound = () => bench.page.locator('.level + span').textContent(); // beside the level, in the list of what is recorded
const hear = (mic, seconds = 1, name = '') => bench.page.evaluate(([level, n, label]) => {
  for (let i = 0; i < n; i++) window.panel.stats({ mic: level, mic_name: label, seconds: i, per_second: {}, totals: {}, stills: 0, camera_fps: 30, size: [1920, 1440], written: 120e6, free: 50e9, waiting: 0 });
}, [mic, seconds, name]);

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
      return { bar: rect(bar), parts: [...bar.querySelectorAll('.clock, .brief, .unheard, .deaf:not(:empty), button:not([hidden])')].map(rect) };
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

test('and with the warning that listening broke off, which the sound level leaves alone', async () => {
  await bench.page.evaluate(() => window.panel.words('off', 'network', true));
  await hear(0);
  assert.ok(await warning().isVisible());
  assert.ok(await deaf().isVisible());
  await nothingCovered();
  await bench.page.evaluate(() => window.panel.words('on'));
});

test('it goes away with the first sound', async () => {
  await hear(0.1);
  assert.equal(await warning().textContent(), '');
});

test('a microphone with a name is named in the warning, until sound comes back', async () => {
  const name = 'Default - MacBook Pro Microphone';
  await hear(0, 9, name);
  assert.equal(await warning().textContent(), '');
  await hear(0, 1, name);
  assert.equal(await warning().innerText(), 'Nothing heard from MacBook Pro Microphone. Choose another in your sound settings, then stop and start again.');
  await nothingCovered();
  await hear(0.1, 1, name);
  assert.equal(await warning().textContent(), '');
  assert.equal(await sound(), 'MacBook Pro Microphone');
});

test('a missing microphone is said at once', async () => {
  await hear(null);
  assert.ok(await warning().isVisible());
  assert.equal(await warning().innerText(), 'No microphone');
});

const breakOff = () => bench.page.evaluate(() => {
  window.mic.onerror({ error: 'audio-capture' });
  window.mic.onend();
});

test('listening that broke off is said until it listens again', async () => {
  await bench.page.setViewportSize({ width: 1360, height: 850 });
  await bench.page.reload();
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  await listening();
  assert.match(await sound(), /Fake/, 'the recorder passes on the name of the microphone');
  assert.equal(await deaf().textContent(), '');
  await breakOff();
  assert.equal(await deaf().innerText(), 'Your words are not being heard');
  bench.answers = [[{ say: 'A small block, then.' }]];
  await bench.page.fill('#words', 'It is a small block.');
  await bench.page.press('#words', 'Enter');
  await until(() => /A small block, then/.test(document.querySelector('#said').textContent));
  await idle();
  assert.ok(await deaf().isVisible());
  await listen().click();
  await listening();
  assert.equal(await deaf().textContent(), '');
  assert.equal(await listen().count(), 0);
});

test('turning the mic off brings up no warning', async () => {
  await bench.page.click('#mic');
  await until(() => document.querySelector('#mic').textContent === 'Mic off');
  assert.equal(await deaf().textContent(), '');
  assert.equal(await listen().count(), 0);
});

test('the warning goes when the recording is ending', async () => {
  await bench.page.click('#mic');
  await listening();
  await breakOff();
  assert.ok(await listen().isVisible());
  await bench.page.click('#stop-recording');
  assert.equal(await deaf().count(), 0);
  assert.equal(await listen().count(), 0);
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
