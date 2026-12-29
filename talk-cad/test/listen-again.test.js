// Listening goes on at once after a silence, and ever more slowly when the recogniser keeps failing.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

let sessions; // every one that was started, the newest last
let states;

class Recognition {
  start() {
    sessions.push(this);
    this.onstart();
  }
}
Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-US' }, configurable: true });
globalThis.SpeechRecognition = Recognition;
const { createVoice } = await import('../src/voice.js');

beforeEach((t) => {
  sessions = [];
  states = [];
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
});

async function listening() {
  const voice = createVoice({ onStart() {}, onPartial() {}, onFinal() {}, onState: (...s) => states.push(s) });
  await voice.ready;
  voice.start();
  return voice;
}

/** Ends the open session after `ran` ms, and gives the ms until the next one starts, or null when none does. */
function gap(t, ran, error) {
  const mine = sessions.at(-1);
  const before = sessions.length;
  t.mock.timers.tick(ran);
  if (error) mine.onerror({ error });
  mine.onend();
  for (let ms = 0; ms <= 5000; ms++) {
    if (sessions.length > before) return ms;
    t.mock.timers.tick(1);
  }
  return null;
}
const gaps = (t, n, ...how) => Array.from({ length: n }, () => gap(t, ...how));

test('after each of ten silent sessions the next one starts at once', async (t) => {
  await listening();
  for (const ms of gaps(t, 10, 1500, 'no-speech')) assert.ok(ms < 100, `${ms} ms`);
});

test('sessions that end at once get a growing wait, up to three seconds', async (t) => {
  await listening();
  const waits = gaps(t, 17, 0);
  assert.deepEqual(waits.slice(0, 4), [200, 400, 600, 800]);
  assert.deepEqual(waits.slice(-3), [3000, 3000, 3000]);
});

test('a session that really listened ends the growing wait', async (t) => {
  await listening();
  gaps(t, 4, 0);
  assert.ok(gap(t, 1500) < 100);
  assert.equal(gap(t, 0), 200);
});

test('network errors wait longer each time and give up after five, however long the sessions ran', async (t) => {
  await listening();
  assert.deepEqual(gaps(t, 5, 1500, 'network'), [200, 400, 600, 800, 1000]);
  assert.equal(gap(t, 1500, 'network'), null);
  assert.ok(states.some(([state, why]) => state === 'off' && why === 'network'));
});

test('turning the mic off right after a silence starts nothing', async (t) => {
  const voice = await listening();
  t.mock.timers.tick(1500);
  sessions[0].onend();
  voice.stop();
  t.mock.timers.tick(5000);
  assert.equal(sessions.length, 1);
});
