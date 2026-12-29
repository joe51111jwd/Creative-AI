// Switching the mic off only ends the listening, so while the model builds the recording bar says that the voice is still recorded.
import assert from 'node:assert/strict';
import { bench, openPage, speak, test, until } from './page.js';

openPage();

const LINE = 'Not listening. Your voice is still being recorded.';
const line = () => bench.page.locator('.bar-rec .voice-kept[role=status]');
const listening = () => until(() => document.querySelector('#mic').textContent === 'Mic on');
const shown = () => until((t) => document.querySelector('.voice-kept').textContent === t, LINE);
const words = (...how) => bench.page.evaluate((h) => window.panel.words(...h), how);
const hear = (mic) => bench.page.evaluate((level) => window.panel.stats({ mic: level, mic_name: '', seconds: 1, per_second: {}, totals: {}, stills: 0, camera_fps: 30, size: [1920, 1440], written: 120e6, free: 50e9, waiting: 0 }), mic);

test('it is said only while the recording has a microphone', async () => {
  await bench.page.evaluate(async () => {
    const { createRecordPanel } = await import('/src/record-panel.js');
    document.body.dataset.record = 'live';
    window.panel = createRecordPanel({ recorder: { info: { home: '', free: 0 }, list: async () => [] }, building: () => true });
    await window.panel.started(document.createElement('canvas').captureStream());
  });
  await hear(null);
  await words('off', 'stopped', false);
  assert.equal(await line().textContent(), '');
  await hear(0.1);
  assert.equal(await line().innerText(), LINE);
  await hear(null);
  assert.equal(await line().textContent(), '');
});

test('it is never beside the warning that listening broke off', async () => {
  await hear(0.1);
  assert.equal(await line().textContent(), LINE);
  await words('off', 'network', true);
  assert.equal(await line().textContent(), '');
  await words('off', 'stopped', false); // follows for the same end
  assert.equal(await line().textContent(), '');
  await words('on');
  await words('off', 'viewer_stopped', false);
  assert.equal(await line().textContent(), LINE);
});

test('the Mic button brings it up, and takes it away again', async () => {
  await bench.page.reload();
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  await listening();
  assert.equal(await line().textContent(), '');
  await bench.page.click('#mic');
  await shown();
  assert.ok(await line().isVisible());
  await bench.page.click('#mic');
  await listening();
  assert.equal(await line().textContent(), '');
});

test('so does saying “mic off”', async () => {
  await speak('mic off');
  await shown();
  await bench.page.click('#mic');
  await listening();
  assert.equal(await line().textContent(), '');
});

test('Stop does not bring it up', async () => {
  await bench.page.evaluate((t) => {
    window.said = false;
    new MutationObserver(() => (window.said ||= document.querySelector('#record').textContent.includes(t))).observe(document.querySelector('#record'), { childList: true, characterData: true, subtree: true });
  }, LINE);
  await bench.page.click('#stop-recording');
  assert.equal(await line().count(), 0);
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.equal(await bench.page.evaluate(() => window.said), false);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
