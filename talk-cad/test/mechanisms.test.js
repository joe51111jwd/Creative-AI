import test from 'node:test';
import assert from 'node:assert/strict';
import { MECHANISMS, findMechanism } from '../src/mechanisms.js';
import { emptyPart } from '../src/model.js';
import { buildPrompt } from '../src/prompt.js';

const HEADING = /HOW SUCH THINGS ARE USUALLY MADE/;
const named = (name) => ({ ...emptyPart(), name });
const find = (name, said) => findMechanism(name, said)?.name;

test('a mechanism is found by the name of the part or by what was said', () => {
  assert.equal(find('Stapler'), 'Desk stapler');
  assert.equal(find('Untitled part', "we're gonna make a stapler"), 'Desk stapler');
  assert.equal(find('Red C-Clamp'), 'C-clamp');
  assert.equal(find('', 'these are two door hinges.'), 'Hinge');
  for (const m of MECHANISMS) for (const w of m.words) assert.equal(find(w), m.name, w);
});

test('only whole words count', () => {
  assert.equal(findMechanism('bracket', 'an open box with a staple in it'), null);
  assert.equal(findMechanism('Pencil', 'it opens at the end'), null);
  assert.equal(findMechanism(), null);
});

test('the name decides, then what is mentioned most, then first', () => {
  assert.equal(find('Stapler', 'the hinge, right, the hinge'), 'Desk stapler');
  assert.equal(find('', 'the hinge right\nthis stapler\nthe stapler opens'), 'Desk stapler');
  assert.equal(find('', 'a stapler\nand here is the hinge'), 'Desk stapler');
  assert.equal(find('', 'a stapler beside a ballpoint pen'), 'Desk stapler');
});

test('the prompt carries it, except for a first stand-in or a repair', () => {
  for (const task of ['fill', 'look', 'check', 'talk', 'words']) {
    const prompt = buildPrompt({ part: named('Stapler'), task });
    assert.match(prompt, HEADING, task);
    assert.match(prompt, /forming plate/, task);
  }
  for (const task of ['rough', 'repair']) assert.doesNotMatch(buildPrompt({ part: named('Stapler'), task }), HEADING, task);
  assert.doesNotMatch(buildPrompt({ part: named('Bracket'), task: 'look' }), HEADING);
});

test('the prompt goes by what the person said, early or late, not by what Claude said', () => {
  const later = Array.from({ length: 20 }, () => ({ who: 'you', text: 'and this side' }));
  const prompt = (who) => buildPrompt({ part: emptyPart(), talk: [{ who, text: "we're gonna make a stapler" }, ...later], task: 'fill' });
  assert.match(prompt('you'), HEADING);
  assert.doesNotMatch(prompt('claude'), HEADING);
});
