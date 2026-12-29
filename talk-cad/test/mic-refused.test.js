// A mic that is blocked, missing or cut off: the page says what helps, since pressing Mic alone may not.
import assert from 'node:assert/strict';
import { bench, openPage, test, text, until } from './page.js';

openPage(() => {
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    static install = async () => true;
    start() {
      window.tries = (window.tries ?? 0) + 1;
      setTimeout(() => {
        this.onerror({ error: window.fails });
        this.onend();
      });
    }
  };
});

// Presses the button with a mic that fails this way, and gives what the page says once listening has ended.
async function saidAfter(button, error) {
  const before = await bench.page.evaluate((e) => {
    window.fails = e;
    document.querySelector('#said').textContent = '';
    return window.tries ?? 0;
  }, error);
  await bench.page.click(button);
  await until((n) => window.tries > n && document.querySelector('#said').textContent && document.querySelector('#mic').textContent === 'Mic off', before);
  return text('#said');
}

test('a blocked mic at “Start talking” shows the way through the address bar and the settings of the Mac', async () => {
  const said = await saidAfter('#talk', 'not-allowed');
  assert.match(said, /Click the icon in the address bar, allow the microphone, then press Mic\./);
  assert.match(said, /On a Mac, also check System Settings, Privacy & Security, Microphone\./);
  assert.match(said, /type below/);
});

test('a missing mic is said to be missing', async () => {
  assert.equal(await saidAfter('#mic', 'audio-capture'), 'No microphone was found, or it could not be used. Connect or choose one, then press Mic, or type below.');
});

test('a lost connection still says that the mic stopped', async () => {
  assert.equal(await saidAfter('#mic', 'network'), 'The mic stopped. Press Mic to go on, or type below.');
});

test('on the published page, where Mic asks again, a refusal says to press it', async () => {
  await bench.page.evaluate(() => (window.claude = { use: async () => null }));
  assert.equal(await saidAfter('#mic', 'not-allowed'), 'The mic is not allowed yet. Press Mic to allow it, or type below.');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
