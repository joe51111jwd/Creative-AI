// Which bodies were made hollow though nothing shows or says so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hollowGuesses } from '../src/hollow.js';

const body = { id: 'body', type: 'extrude', hollow: { t: 2, open: ['-Z'] } };
const found = ({ features = [body], problems = [], seen = [{ side: 'top', open: false }, undefined], said = ['This is a computer mouse.'] } = {}) =>
  hollowGuesses({ part: { features }, report: { problems }, seen, said }).map((f) => f.id);

test('a body that was made hollow from outside pictures is a guess', () => {
  assert.deepEqual(found(), ['body']);
  assert.deepEqual(found({ features: [{ id: 'wheel', type: 'cylinder' }, body] }), ['body']);
});

test('a body that is hidden, gone or was left solid is not', () => {
  assert.deepEqual(found({ features: [{ ...body, off: true }] }), []);
  assert.deepEqual(found({ features: [] }), []);
  for (const text of ['it was left solid: the wall is too thick', '"hollow" was left out: it only works when adding extrude']) {
    assert.deepEqual(found({ problems: [{ id: 'body', level: 'warning', text }] }), []);
    assert.deepEqual(found({ problems: [{ id: 'lid', level: 'warning', text }] }), ['body']);
  }
  assert.deepEqual(found({ problems: [{ id: 'body', level: 'warning', text: 'it does not touch the rest' }] }), ['body']);
});

test('a picture of the inside or of the open part settles it', () => {
  assert.deepEqual(found({ seen: [{ side: 'top' }, { side: 'inside', open: false }] }), []);
  assert.deepEqual(found({ seen: [{ side: 'front', open: true }] }), []);
});

test('words about an inside, an opening or a hollow thing settle it', () => {
  for (const said of ['It is hollow.', 'the bottom is open', 'the inner wall is thin', 'a plastic shell', 'This is my glasses case', 'a pencil box']) assert.deepEqual(found({ said: ['Look at this.', said] }), [], said);
  for (const said of ['It is a door stop.', 'just in case, here is the back', 'in that case make it longer', "it's solid"]) assert.deepEqual(found({ said: [said] }), ['body'], said);
});
