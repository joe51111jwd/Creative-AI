import test from 'node:test';
import assert from 'node:assert/strict';
import { MECHANISMS, findMechanism } from '../src/mechanisms.js';
import { emptyPart } from '../src/model.js';
import { buildPrompt } from '../src/prompt.js';

const HEADING = /HOW SUCH THINGS ARE USUALLY MADE/;
const named = (name) => ({ ...emptyPart(), name });
const find = (name, said) => findMechanism(name, said)?.name;

test('a mechanism is found by the name of the part or by what was said', () => {
  assert.equal(find('Hole punch'), 'Hole punch');
  assert.equal(find('Untitled part', "we're gonna make a hole punch"), 'Hole punch');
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
  assert.equal(find('Hole punch', 'the hinge, right, the hinge'), 'Hole punch');
  assert.equal(find('', 'the hinge right\nthis hole punch\nthe hole punch opens'), 'Hole punch');
  assert.equal(find('', 'a hole punch\nand here is the hinge'), 'Hole punch');
  assert.equal(find('', 'a hole punch beside a ballpoint pen'), 'Hole punch');
});

test('a named thing that is not listed is not taken for a part of it', () => {
  assert.equal(findMechanism('Stapler', 'the hinge, right, the hinge'), null);
  assert.equal(find('Untitled part', 'the hinge, right, the hinge'), 'Hinge');
});

test('the prompt carries it, except for a first stand-in or a repair', () => {
  for (const task of ['fill', 'look', 'check', 'talk', 'words']) {
    const prompt = buildPrompt({ part: named('Padlock'), task });
    assert.match(prompt, HEADING, task);
    assert.match(prompt, /shackle/i, task);
  }
  for (const task of ['rough', 'repair']) assert.doesNotMatch(buildPrompt({ part: named('Padlock'), task }), HEADING, task);
  assert.doesNotMatch(buildPrompt({ part: named('Bracket'), task: 'look' }), HEADING);
});

test('the prompt goes by what the person said, early or late, not by what Claude said', () => {
  const later = Array.from({ length: 20 }, () => ({ who: 'you', text: 'and this side' }));
  const prompt = (who) => buildPrompt({ part: emptyPart(), talk: [{ who, text: "we're gonna make a hole punch" }, ...later], task: 'fill' });
  assert.match(prompt('you'), HEADING);
  assert.doesNotMatch(prompt('claude'), HEADING);
});
