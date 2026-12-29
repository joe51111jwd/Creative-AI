// Which waiting sentences go to Claude in one question.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { questionsFrom } from '../src/questions.js';

// Sentences said two seconds after each other, unless they have a time of their own.
const spoken = (...said) => said.map((t, i) => ({ who: 'person', fresh: true, at: 1000 + i * 2000, ...(typeof t === 'string' ? { text: t } : t) }));
const typed = (text) => ({ who: 'person', fresh: true, text });
const texts = (waiting, asked) => questionsFrom(waiting, asked).map((group) => group.map((t) => t.text));
const together = (...said) => assert.deepEqual(texts(spoken(...said)), [said]);
const apart = (...said) => assert.deepEqual(texts(spoken(...said)), said.map((t) => [t]));

test('sentences about different things stay apart, however soon they follow', () => {
  apart('The box is 80 mm long', 'The bottle has a round neck', 'Put two holes in the bracket');
  apart('The box needs a lid.', 'And the bottle needs a cap.', 'Then make the bracket thicker.');
  apart('There is a handle on the drawer', "On the left side there's a button", 'At the top is a hook', 'In the middle there is a hole');
  apart('How wide should it be', 'For the handle use a bar');
  apart('This is a box', "That's a bottle", 'This one is a bracket');
  assert.deepEqual(questionsFrom([]), []);
});

test('a sentence that was cut off goes with its other half', () => {
  together('The bottle has a cap on the', 'narrow end');
  together('The bracket is', 'bent in the middle');
  together('Make the box as long as the width of', 'my hand');
  together('I want a shelf and', 'two hooks');
  together("There's", 'a slot in the box.');
  together('The hole goes through the...', 'bottom plate');
  together('How long is', 'the bracket');
  together("What's the width of", 'the bottle');
});

test('the end of a sentence goes with its start', () => {
  together('The bracket has two holes', '12 mm apart');
  together('Put a hook', 'on the left side');
  together('Make the bottle wider', 'than the box');
  together('Give the box a lid', 'and with a small knob');
  together('The slot is on the back', 'which is flat');
  together('The shelf sticks out', 'twenty millimetres');
});

test('a whole sentence may end in a word like "is", "for" or "on"', () => {
  apart('Show me where the lid is', 'The bottle has a round neck');
  apart('What is it for', 'The box is blue');
  apart('What is the bottle made of', 'The box is blue');
  apart('Put the lid on', 'The bracket is thin');
});

test('what goes on about the same thing right after it shares a question', () => {
  together("There's a tab on the front", "It's 12 mm wide");
  together('The box has four feet', 'and they are round', 'make them shorter');
  together('The bottle has a cap', 'I think it’s made to screw on');
});

test('a question holds only so much, so a fast talker does not get one big one', () => {
  const said = ['The box has a lid', "It's flat", "It's 3 mm thick", 'It has a knob', "It's round", 'It opens upwards', 'It is blue'];
  assert.deepEqual(questionsFrom(spoken(...said)).map((g) => g.length), [3, 3, 1]);
  const halves = Array.from({ length: 12 }, () => 'and a hole and a');
  assert.deepEqual(questionsFrom(spoken(...halves)).map((g) => g.length), [5, 5, 2]);
  together('The box has a lid', "It's flat", 'It has a knob on the', 'front edge');
});

test('after more than five seconds nothing is joined', () => {
  const pair = (gap) => texts(spoken({ text: 'The bracket is on the', at: 1000 }, { text: 'left', at: 1000 + gap })).length;
  assert.equal(pair(5000), 1);
  assert.equal(pair(5001), 2);
});

test('a remark goes with the sentence before it and makes no question by itself', () => {
  assert.deepEqual(texts(spoken('The box is blue', 'Okay', 'The bottle is round', { text: 'Perfect', at: 90000 })), [['The box is blue', 'Okay'], ['The bottle is round', 'Perfect']]);
  together('Um', 'The box is blue');
  assert.deepEqual(texts(spoken('Um', 'Okay so')), []);
  together('The box has a', 'um', 'lid');
  const slow = spoken({ text: 'The box has a', at: 1000 }, { text: 'um', at: 5000 }, { text: 'lid', at: 9000 });
  assert.equal(questionsFrom(slow).length, 1, 'they were still thinking');
});

test('"yeah" is a question of its own when it answers one', () => {
  assert.deepEqual(texts(spoken('Yeah'), 'Is the box hollow?'), [['Yeah']]);
});

test('typed sentences stay alone', () => {
  const said = ['The box has a', 'lid', "It's 12 mm wide", 'Okay'];
  assert.deepEqual(texts(said.map(typed)), said.map((t) => [t]));
  const mixed = [spoken('The box has a lid')[0], typed("It's flat"), spoken({ text: "It's round", at: 2000 })[0]];
  assert.equal(questionsFrom(mixed).length, 3);
});

test('"it" is another thing when another step was clicked', () => {
  const [one, two] = [{ text: 'Make it wider', clicked: 'lid' }, { text: 'Make it wider', clicked: 'foot' }];
  assert.equal(questionsFrom(spoken(one, two)).length, 2);
  assert.equal(questionsFrom(spoken(one, one)).length, 1);
});
