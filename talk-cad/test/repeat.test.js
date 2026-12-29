// The open question or the last answer once more, for someone whose eyes are on the part.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as model from '../src/model.js';
import { appWith } from './commands.js';

const QUESTION = ['what was the question', 'What did you ask?', 'repeat the question', 'ask me again', 'Sorry, what was the question again?', 'can you repeat the question please', "what's the question"];
const ANSWER = ['say that again', 'repeat that', 'What did you say?', 'could you say that again please', 'what did you just say'];
const body = { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 20, h: 20 } };
const block = { ...model.emptyPart(), params: { wall: { value: 2, unit: 'mm', label: 'Wall thickness', source: 'said' } }, features: [body] };
const asks = 'How thick is the wall?';
const lastSaid = { text: 'The wall is 2 mm.', spoken: 'The wall is 2 mm.' };

test('an open question is said again, and nothing else happens', () => {
  for (const part of [block, model.emptyPart()]) {
    for (const words of [...QUESTION, ...ANSWER]) {
      const waiting = [{ who: 'person', text: 'add a hole', fresh: true }];
      const app = appWith({ part, pieces: 1, asks, lastSaid, waiting });
      assert.equal(app.runs(words), 'sayAloud', words); // so it asks Claude nothing and cancels nothing
      assert.equal(app.answers(words), asks, words);
      assert.equal(app.answers(words), asks, `${words}, a second time`);
      assert.ok(app.now.asked);
      assert.equal(waiting.length, 1);
      assert.ok(app.commandIn(words).viewOnly, words);
    }
  }
});

test('with no question open only some repeat the last answer', () => {
  const app = appWith({ part: block, pieces: 1, lastSaid });
  for (const words of QUESTION) assert.equal(app.answers(words), 'I have not asked anything yet.', words);
  for (const words of ANSWER) assert.equal(app.answers(words), lastSaid.text, words);
  const reloaded = appWith({ part: block, pieces: 1, waiting: [{ who: 'claude', text: 'Made it wider.' }, { who: 'person', text: 'good' }] });
  for (const words of ANSWER) assert.equal(reloaded.answers(words), 'Made it wider.', words);
});

test('with neither, the page says that it asked nothing', () => {
  const app = appWith({ part: block, pieces: 1 });
  for (const words of [...QUESTION, ...ANSWER]) {
    assert.equal(app.runs(words), 'sayAloud', words);
    assert.equal(app.answers(words), 'I have not asked anything yet.', words);
  }
});

test('a question that is kept for after the recording is not said', () => {
  const app = appWith({ part: block, pieces: 1, asks, askHidden: true });
  assert.equal(app.answers('what was the question'), 'No question is open now.');
  assert.ok(!app.now.asked);
});

test('words that may be about the part go on to Claude', () => {
  const app = appWith({ part: block, pieces: 1, asks, lastSaid });
  for (const words of ['repeat that on the other side', 'repeat that hole', 'say that', 'ask me', 'say that again on the lid', 'what did you change the wall to']) assert.equal(app.runs(words), false, words);
  assert.equal(app.commandAfter('move the hole 5 mm and repeat that'), null);
});

test('it is listed only while a question is open', () => {
  const listed = (state) => appWith({ part: block, pieces: 1, ...state }).listed.some(({ examples }) => examples.includes('what was the question'));
  assert.ok(listed({ asks }));
  assert.ok(!listed({ lastSaid }));
});
