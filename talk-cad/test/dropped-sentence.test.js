// A sentence that the speech recognition drops without a final version is passed on all the same, and a corrected one is not said twice.
import assert from 'node:assert/strict';
import { test } from 'node:test';

let mic; // the browser's own recogniser, once it listens
class Recognition {
  start() {
    mic = this;
    this.onstart();
  }
  stop() {
    this.onend();
  }
}
Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-US' }, configurable: true });
globalThis.SpeechRecognition = Recognition;
const { createVoice } = await import('../src/voice.js');

const result = (transcript, isFinal) => Object.assign([{ transcript }], { isFinal });

/** Each way of listening: `hear` brings in text as the recogniser would. */
const WAYS = {
  async browser(on) {
    delete globalThis.claude;
    const voice = createVoice(on);
    await voice.ready;
    voice.start();
    return { voice, hear: (text, isFinal = false) => mic.onresult({ resultIndex: 0, results: [result(text, isFinal)] }) };
  },
  async viewer(on) {
    const tell = {};
    const dictation = {
      onPartial: (f) => (tell.partial = f),
      onFinal: (f) => (tell.final = f),
      onState: (f) => (tell.state = f),
      start: async () => {},
      stop: async () => tell.state({ state: 'idle' }),
    };
    globalThis.claude = { use: async () => dictation };
    const voice = createVoice(on);
    await voice.ready;
    voice.start();
    return { voice, hear: (text, isFinal = false) => tell[isFinal ? 'final' : 'partial']({ text }) };
  },
};

const SLOW = "And just next thing that's very slow like it hasn't all good also";
const PUT = "That's why I didn't want to put the";

for (const [way, listen] of Object.entries(WAYS)) {
  const listening = async () => {
    const got = [];
    let starts = 0;
    const on = { onStart: () => starts++, onPartial() {}, onFinal: (t) => got.push(t), onState() {} };
    return { got, starts: () => starts, ...(await listen(on)) };
  };

  test(`${way}: a dropped sentence comes before the final one, each with its own start`, async () => {
    const { got, starts, hear } = await listening();
    hear(SLOW);
    hear('And');
    hear('And then', true);
    assert.deepEqual(got, [SLOW, 'And then']);
    assert.equal(starts(), 2);
    hear('and a hole', true);
    assert.deepEqual(got.slice(2), ['and a hole']);
  });

  test(`${way}: a sentence that the final text does bring is said once`, async () => {
    const { got, hear } = await listening();
    hear(PUT);
    hear('So');
    hear("I know that's why I didn't want to put them so", true);
    assert.deepEqual(got, ["I know that's why I didn't want to put them so"]);
  });

  test(`${way}: a corrected sentence is said once`, async () => {
    const { got, hear } = await listening();
    hear("It's the best fight we're gonna do a State player");
    hear("We're gonna do a skateboard again", true);
    assert.deepEqual(got, ["We're gonna do a skateboard again"]);
  });

  test(`${way}: a few words that are guessed anew are said once`, async () => {
    const { got, hear } = await listening();
    hear('Andrew princess okay');
    hear('Um');
    hear('Um', true);
    assert.deepEqual(got, ['Um']);
  });

  test(`${way}: a dropped sentence is kept when listening ends without a final text`, async () => {
    const { got, hear, voice } = await listening();
    hear(SLOW);
    hear('And');
    hear('And then');
    await voice.stop();
    assert.deepEqual(got, [SLOW, 'And then']);
  });

  test(`${way}: two dropped sentences both come, and one that was dropped twice comes once`, async () => {
    const { got, hear } = await listening();
    for (const text of [SLOW, 'And', SLOW, 'So', PUT, 'I']) hear(text);
    hear('I see', true);
    assert.deepEqual(got, [SLOW, PUT, 'I see']);
  });
}

test('browser: a sentence whose final text comes after the next one began is said once', async () => {
  const got = [];
  const { hear, voice } = await WAYS.browser({ onStart() {}, onPartial() {}, onFinal: (t) => got.push(t), onState() {} });
  hear(PUT);
  mic.onresult({ resultIndex: 1, results: [result(PUT, false), result('So', false)] });
  mic.onresult({ resultIndex: 0, results: [result(`${PUT} lid`, true), result('So it', false)] });
  await voice.stop();
  assert.deepEqual(got, [`${PUT} lid`, 'So it']);
});
