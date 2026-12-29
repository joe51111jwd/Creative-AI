// Marks that the speech recognition puts into the text, such as </S>, never arrive with the words.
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

/** Each way of listening: `hear` brings in text as the recogniser would. */
const WAYS = {
  async browser(on) {
    delete globalThis.claude;
    const voice = createVoice(on);
    await voice.ready;
    voice.start();
    const hear = (transcript, isFinal) => mic.onresult({ resultIndex: 0, results: [Object.assign([{ transcript }], { isFinal })] });
    return { voice, hear };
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
    return { voice, hear: (text, isFinal) => tell[isFinal ? 'final' : 'partial']({ text }) };
  },
};

for (const [way, listen] of Object.entries(WAYS)) {
  const listening = async () => {
    const got = { starts: 0, partial: [], final: [] };
    const on = { onStart: () => got.starts++, onPartial: (t) => t && got.partial.push(t), onFinal: (t) => got.final.push(t), onState() {} };
    return { got, ...(await listen(on)) };
  };

  test(`${way}: marks are taken out and the rest stays as it was said`, async () => {
    for (const [said, words] of [
      ['undo </S>', 'undo'],
      ['<s> undo</s>', 'undo'],
      ['make it <unk> <UNK> longer', 'make it longer'],
      ['make it 5 < 6', 'make it 5 < 6'],
      ['5 < 6 and 7 > 3', '5 < 6 and 7 > 3'],
    ]) {
      const { got, hear } = await listening();
      hear(said, false);
      hear(said, true);
      assert.deepEqual(got, { starts: 1, partial: [words], final: [words] }, said);
    }
  });

  test(`${way}: a mark alone is nothing heard`, async () => {
    const { got, hear, voice } = await listening();
    hear('</S>', false);
    hear(' <s> </S> ', true);
    await voice.stop();
    assert.deepEqual(got, { starts: 0, partial: [], final: [] });
  });

  test(`${way}: a mark alone after a guess does not lose the guess`, async () => {
    const { got, hear, voice } = await listening();
    hear('undo', false);
    hear('</S>', false);
    await voice.stop();
    assert.deepEqual(got.final, ['undo']);
  });
}
