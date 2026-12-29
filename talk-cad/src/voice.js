// Hands-free listening. Uses the Claude viewer's dictation where it exists and
// the browser's own speech recognition elsewhere (Safari, a plain local page).

import { tally, trace } from './trace.js';

const LAST_WORDS = 1500; // longest wait after stopping for the final version of the last phrase
const REALLY_LISTENED = 1000; // a session that ran longer than this did work, and only ended after a silence
const MARKS = /(?:\s*<\/?[a-z]{1,10}>)+\s*/gi; // the recogniser's own, such as </S> or <unk>, with the spaces around them

const VERSIONS = 4; // of a final phrase, the most likely one first
const SENTENCE = 4; // words: a dropped guess this long is worth keeping

const words = (text) => text.replace(MARKS, ' ').trim();
const split = (text) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);

/** Whether most words of `part` are in `text`, each counted once. */
function holds(text, part) {
  const left = split(text);
  const all = split(part);
  const found = all.filter((word) => {
    const i = left.indexOf(word);
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  });
  return found.length > all.length / 2;
}

/** What else a final result may have been, each once. */
function othersIn(result) {
  const all = Array.from(result, ({ transcript }) => words(transcript));
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  return all.filter((text, i) => text && all.findIndex((t) => same(t, text)) === i).slice(1);
}

// `local` keeps speech on this computer: the browser's own recogniser or none.
export function createVoice({ onStart, onPartial, onFinal, onState, local = () => false }) {
  let dictation = null;
  let recognizer = null;
  let wanted = false;
  let live = false; // a session is open: it stays so for a moment after stopping
  let ending = null; // { done, free, timer } from stopping until the session has ended
  let speaking = false; // inside a phrase
  let guess = ''; // the phrase so far, until its final version comes
  let dropped = []; // long guesses that a much shorter one took the place of, until a final version shows whether they were lost
  let restarts = 0; // sessions in a row that ended at once or with a network error

  const partial = (raw) => {
    const text = words(raw);
    if (raw && !text) return; // nothing heard, so the last guess stands
    tally('guesses at the words');
    const had = split(guess).length;
    if (had >= SENTENCE && split(text).length < had / 2) dropped = [...dropped.filter((d) => !holds(guess, d)), guess];
    guess = text;
    if (text) trace('partial', { text });
    if (text && !speaking) {
      speaking = true;
      onStart();
    }
    onPartial(text);
  };
  // Passes on the final text, after any dropped guess that is neither in it nor in what is still being guessed.
  const settle = (text, others = []) => {
    const lost = dropped.filter((d) => !holds(`${text} ${guess}`, d));
    dropped = [];
    guess = '';
    for (const [t, more] of [...lost.map((d) => [d, []]), [text, others]]) {
      if (!t) continue;
      if (!speaking) onStart();
      speaking = false;
      onPartial('');
      onFinal(t, { others: more });
    }
  };
  const final = (raw, others) => {
    const text = words(raw);
    if (text) settle(text, others);
  };
  // The session has ended. A phrase that never got its final version goes on as
  // last guessed; whatever that session still sends is ignored, so it goes on once.
  function ended() {
    live = false;
    recognizer = null;
    settle(guess);
    speaking = false;
    clearTimeout(ending?.timer);
    ending?.free();
    ending = null;
  }

  const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;

  const language = navigator.language || 'en-US';
  const pack = { langs: [language], processLocally: true };
  let onDevice = Promise.resolve('unavailable');

  async function connect() {
    dictation = (await globalThis.claude?.use?.('dictation').catch(() => null)) ?? null;
    if (!dictation) return;
    dictation.onPartial(({ text }) => live && partial(text));
    dictation.onFinal(({ text }) => live && final(text));
    dictation.onState(({ state, reason }) => {
      if (state === 'idle') {
        const stopped = Boolean(ending);
        ended();
        if (stopped && wanted) return begin(); // started again meanwhile
        wanted = false;
      }
      onState(state === 'idle' ? 'off' : state === 'starting' ? 'starting' : 'on', reason);
    });
  }

  function listen() {
    const mine = (recognizer = new Recognition());
    live = true;
    let since = Infinity; // when it began to listen
    let cutOff = false; // by the network
    recognizer.continuous = true;
    recognizer.interimResults = true;
    recognizer.maxAlternatives = VERSIONS;
    recognizer.lang = language;
    if (local()) recognizer.processLocally = true;
    recognizer.onstart = () => {
      since = Date.now();
      onState('on');
    };
    recognizer.onresult = (e) => {
      if (recognizer !== mine) return;
      restarts = 0;
      let unsure = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final(e.results[i][0].transcript, othersIn(e.results[i]));
        else unsure += e.results[i][0].transcript;
      }
      if (unsure) partial(unsure);
    };
    recognizer.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      cutOff = e.error === 'network';
      if (cutOff && restarts < 5) return;
      wanted = false;
      onState('off', e.error);
    };
    recognizer.onend = () => {
      if (recognizer !== mine) return;
      ended();
      if (!wanted) return onState('off', 'stopped');
      // Browsers end a session after a pause; carry on listening, at once so that
      // no words are lost. Only a recogniser that keeps failing has to wait.
      restarts = !cutOff && Date.now() - since > REALLY_LISTENED ? 0 : restarts + 1;
      setTimeout(() => wanted && !live && listen(), Math.min(200 * restarts, 3000));
    };
    recognizer.start();
  }

  function begin() {
    if (dictation) {
      live = true;
      dictation.start().catch((e) => {
        wanted = false;
        ended();
        onState('off', e.code);
      });
    } else if (Recognition && local()) {
      onState('pack');
      onDevice.then((state) => {
        trace('speech', { on_this_computer: state });
        if (!wanted || live) return;
        if (state === 'available') return listen();
        wanted = false;
        onState('off', 'not_local');
      });
    } else if (Recognition) listen();
    else {
      wanted = false;
      onState('off', 'unavailable');
    }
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
      if (!live) begin(); // otherwise once the last session has ended
    },
    // Resolves once the last words are in.
    stop() {
      const was = wanted;
      wanted = false;
      if (!live) {
        if (was) onState('off', 'stopped');
        return Promise.resolve();
      }
      if (ending) return ending.done;
      let free;
      const done = new Promise((ok) => (free = ok));
      const timer = setTimeout(() => {
        const late = recognizer;
        ended();
        late?.abort?.();
        if (wanted) begin();
        else onState('off', 'stopped');
      }, LAST_WORDS);
      ending = { done, free, timer };
      if (dictation) dictation.stop().catch(() => {});
      else recognizer.stop();
      return done;
    },
  };
}
