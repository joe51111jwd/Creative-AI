// Wishes for a colour, which the app cannot set: the page says so at once, and all else goes on to Claude.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { colourAsked } from '../src/colours.js';
import { emptyPart, plainWords } from '../src/model.js';
import { appWith } from './commands.js';

const body = { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 20, h: 20 } };
const size = (label) => ({ value: 2, unit: 'mm', label, source: 'said' });
const partWith = (more = [], params = { wall: size('Wall thickness') }) => ({ ...emptyPart(), params, features: [body, { ...body, id: 'cover', group: 'lid' }, ...more] });
const part = partWith();
const asked = (words, on = part) => colourAsked(plainWords(words), on);

const WISHES = [
  'make it red', 'Make the lid blue.', 'paint the lid blue', 'color it black', 'colour it black', 'change the color to green', 'change the colour to green', 'change the color of the lid', 'can you make it white?',
  'Change the colour of the lid to dark grey', 'can I change the color', 'could we make it navy blue', 'turn it pink', 'change it to red', 'I want it in black and white', "I'd like the lid to be yellow", 'can it be orange',
  'the lid should be blue', 'make the whole thing red', 'make the lid and the body green', 'make it a different colour', 'give it a red color', 'make the blue one red', 'make everything light blue', 'set the colour to gray',
];

test('a wish for a colour is answered at once and leaves the model as it is', () => {
  const { runs, splits, commandIn } = appWith({ part, pieces: 2 });
  const before = structuredClone(part);
  for (const words of WISHES) {
    assert.equal(runs(words), 'sayAloud', words);
    assert.ok(commandIn(words).viewOnly, words);
    assert.equal(splits(words)?.[1], null, `${words}: nothing is left for Claude`);
  }
  assert.deepEqual(part, before);
});

test('what is no colour, or more than one, goes on to Claude', () => {
  const { runs, splits, commandAfter } = appWith({ part, pieces: 2 });
  for (const words of [
    'make it round', 'make it light', 'make it lighter', 'make the red button bigger', 'make it red and 5 mm thicker', 'make it 5 mm thicker and red', 'make the lid thicker, red', 'make the lid round and blue', 'make it red and make it thicker',
    'add a red button', 'change the color to round', 'paint it', 'it is red', 'the lid is blue', 'make the lid 5 mm thicker and paint it blue', 'make the wall 4 mm and make it red',
  ]) {
    assert.equal(asked(words), null, words);
    assert.equal(runs(words), false, words);
    assert.equal(splits(words), null, words);
    assert.equal(commandAfter(words), null, words);
  }
});

test('a colour in a name on the part, or an answer to Claude, goes to Claude', () => {
  const button = { ...body, id: 'knob', label: 'Red button' };
  for (const on of [partWith([button]), partWith([{ ...body, group: 'red_cap' }]), partWith([], { red: size('Width') }), partWith([], { w: size('Red ring width') })]) {
    assert.equal(asked('make it red', on), null);
    assert.equal(asked('make it blue', on), true);
  }
  assert.equal(asked('make the red button blue', partWith([button])), null);
  assert.equal(asked('make it gray', partWith([{ ...button, label: 'Grey button' }])), null);
  assert.equal(asked('change the color', partWith([{ ...button, label: 'Colour wheel' }])), null);
  assert.equal(appWith({ part, pieces: 2, asks: 'Which one is the lid?' }).runs('make it red'), false);
  assert.equal(appWith({ part, pieces: 2, building: false }).runs('make it red'), false, 'only recording');
});
