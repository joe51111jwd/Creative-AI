// What else a sentence may have been, when the browser is unsure what it heard.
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

async function listening() {
  const got = [];
  const voice = createVoice({ onStart() {}, onPartial() {}, onFinal: (text, { others }) => got.push([text, others]), onState() {} });
  await voice.ready;
  voice.start();
  const hear = (isFinal, ...versions) => mic.onresult({ resultIndex: 0, results: [Object.assign(versions.map((transcript) => ({ transcript })), { isFinal })] });
  return { got, hear, voice };
}

test('the browser is asked for more than one version', async () => {
  await listening();
  assert.equal(mic.maxAlternatives, 4);
});

test('the other versions come with the final text, cleaned and each once', async () => {
  const { got, hear } = await listening();
  hear(true, ' add a whole', 'add a hole </S>', 'Add a whole', 'add a hole', '</S>');
  hear(true, 'and a lid');
  assert.deepEqual(got, [['add a whole', ['add a hole']], ['and a lid', []]]);
});

test('sizes that differ only by a point are two versions', async () => {
  const { got, hear } = await listening();
  hear(true, 'make it 15', 'make it 1.5');
  assert.deepEqual(got, [['make it 15', ['make it 1.5']]]);
});

test('a dropped guess and a phrase without a final version have none', async () => {
  const { got, hear, voice } = await listening();
  hear(false, 'there is a long slot in the side', 'there is a long slit in the side');
  hear(false, 'And');
  hear(true, 'And then', 'And than');
  hear(false, 'a hole', 'a whole');
  await voice.stop();
  assert.deepEqual(got, [['there is a long slot in the side', []], ['And then', ['And than']], ['a hole', []]]);
});

test('dictation has none', async () => {
  const tell = {};
  const dictation = { onPartial() {}, onFinal: (f) => (tell.final = f), onState() {}, start: async () => {}, stop: async () => {} };
  globalThis.claude = { use: async () => dictation };
  const { got } = await listening();
  delete globalThis.claude;
  tell.final({ text: 'add a hole' });
  assert.deepEqual(got, [['add a hole', []]]);
});
