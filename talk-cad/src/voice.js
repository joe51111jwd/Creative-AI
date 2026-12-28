// Hands-free listening. Uses the Claude viewer's dictation where it exists and
// the browser's own speech recognition elsewhere (Safari, a plain local page).

import { tally, trace } from './trace.js';

// `local` keeps speech on this computer: the browser's own recogniser or none.
export function createVoice({ onStart, onPartial, onFinal, onState, local = () => false }) {
  let dictation = null;
  let recognizer = null;
  let wanted = false;
  let speaking = false; // inside a phrase
  let restarts = 0;

  const partial = (text) => {
    tally('guesses at the words');
    if (text) trace('partial', { text });
    if (text && !speaking) {
      speaking = true;
      onStart();
    }
    onPartial(text);
  };
  const final = (text) => {
    const t = text.trim();
    if (!t) return;
    if (!speaking) onStart();
    speaking = false;
    onPartial('');
    onFinal(t);
  };

  const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;

  const language = navigator.language || 'en-US';
  const pack = { langs: [language], processLocally: true };
  let onDevice = Promise.resolve('unavailable');

  async function connect() {
    dictation = (await globalThis.claude?.use?.('dictation').catch(() => null)) ?? null;
    if (!dictation) return;
    dictation.onPartial(({ text }) => partial(text));
    dictation.onFinal(({ text }) => final(text));
    dictation.onState(({ state, reason }) => {
      if (state === 'idle') {
        wanted = false;
        speaking = false;
      }
      onState(state === 'idle' ? 'off' : state === 'starting' ? 'starting' : 'on', reason);
    });
  }

  function listen() {
    recognizer = new Recognition();
    recognizer.continuous = true;
    recognizer.interimResults = true;
    recognizer.lang = language;
    if (local()) recognizer.processLocally = true;
    recognizer.onstart = () => onState('on');
    recognizer.onresult = (e) => {
      restarts = 0;
      let guess = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final(e.results[i][0].transcript);
        else guess += e.results[i][0].transcript;
      }
      if (guess) partial(guess);
    };
    recognizer.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      if (e.error === 'network' && restarts < 5) return;
      wanted = false;
      onState('off', e.error);
    };
    recognizer.onend = () => {
      speaking = false;
      if (!wanted) return onState('off', 'stopped');
      // Browsers end a session after a pause; carry on listening.
      restarts++;
      setTimeout(() => wanted && listen(), Math.min(200 * restarts, 3000));
    };
    recognizer.start();
  }

  return {
    ready: connect(),
    get available() {
      return Boolean(dictation || Recognition);
    },
    get on() {
      return wanted;
    },
    // The language pack downloads once, and only straight from a click. Asking
    // whether it is there first, with available(), crashes some Chromium builds.
    prepareLocal() {
      if (Recognition?.install) onDevice = Recognition.install(pack).then((ok) => (ok ? 'available' : 'unavailable'), (e) => `unavailable: ${e.message}`);
    },
    // Must be called straight from a click.
    start() {
      if (wanted) return;
      wanted = true;
      restarts = 0;
      if (dictation) {
        dictation.start().catch((e) => {
          wanted = false;
          onState('off', e.code);
        });
      } else if (Recognition && local()) {
        onState('pack');
        onDevice.then((state) => {
          trace('speech', { on_this_computer: state });
          if (!wanted) return;
          if (state === 'available') return listen();
          wanted = false;
          onState('off', 'not_local');
        });
      } else if (Recognition) listen();
      else {
        wanted = false;
        onState('off', 'unavailable');
      }
    },
    stop() {
      wanted = false;
      if (dictation) dictation.stop().catch(() => {});
      else recognizer?.stop();
    },
  };
}
