// Which side a sentence says is being shown, while recording.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sideShown } from '../src/record-panel.js';

const check = (cases) => {
  for (const [sentence, side] of cases) assert.equal(sideShown(sentence), side, sentence);
};

test('saying which side is shown gives that side', () => check([
  ["That's more the back", 'back'],
  ["Oh also let's check out the bottom", 'bottom'],
  ["Let's look at the front look at that front of the skateboard", 'front'],
  ["That's the side profile", 'edge'],
  ['And that’s the back of it.', 'back'],
  ['right side', 'right'],
  ['this is the right side', 'right'],
  ['Okay, this is the right', 'right'],
]));

test('the short ways of saying it still work', () => check([
  ['back', 'back'],
  ['the top', 'top'],
  ['okay now the left side', 'left'],
  ['this is the back', 'back'],
  ['underneath', 'bottom'],
  ['Edge-on', 'edge'],
  ['holes', 'details'],
]));

test('a side that is only mentioned gives nothing', () => check([
  ['Right', null],
  ['Okay, right.', null],
  ["That's right", null],
  ['Right here', null],
  ['The hinge right', null],
  ["That's the right size", null],
  ["There's a hole in the bottom", null],
  ['No good see the spring back there', null],
  ["That's the back hinge", null],
  ['back there', null],
]));
