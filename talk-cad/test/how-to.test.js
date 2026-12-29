// Questions about using the page: which words ask about what, and that every answer names a real button and words that work.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { asksLast } from '../src/earlier-parts.js';
import { howToAsked, howToSaid } from '../src/how-to.js';
import { emptyPart, fileAsked, plainWords, printAsked, quickEdits, stepsToUndo } from '../src/model.js';
import { viewAsked } from '../src/sides.js';

const body = { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 20, h: 20 } };
const partWith = (features, params = {}, joints = []) => ({ ...emptyPart(), features, params, joints });
const block = partWith([body], { wall: { value: 2, unit: 'mm', label: 'Wall thickness', source: 'said' } });
const topic = (words, part = block, onScreen = true) => howToAsked(plainWords(words), part, onScreen)?.topic ?? null;

const ASKED = {
  save: ['How do I save this?', 'can I download it', 'where do I export the model', 'where is the save button', 'how can I save it as a STEP', 'how to save my work', 'okay, how do I save it to my computer', 'is there a way to save the animation', 'what do I press to save'],
  print: ['how do I print it', 'can I 3D print this', 'how can I print the part on my 3D printer', 'how do I print', 'where is the print button', 'how do I get it ready for printing'],
  undo: ['how do I undo', 'can I undo that', "where's the undo button", 'how do I undo the last two changes'],
  new: ['how do I start a new part', 'can I start over', 'where is the new part button', 'how can I make a new project'],
  open: ['how do I open an earlier part', 'can I open a project', 'where do I find my old projects', 'where are my earlier parts', 'where are my saved projects', 'where is my project', 'where are my old files', 'how do I get back to my last part'],
  size: ['how do I change a size', 'can I edit the dimensions', 'where do I change the size of it', 'how can I resize this'],
  turn: ['how do I turn the model', 'can I rotate it', 'how can I spin the view around', 'how do I see it from the other side'],
  file: [
    'where did you save it', 'Where did the file go?', 'where is the file', 'where is my file', 'where are my files', 'where is my STL', "where's my STL file", 'where is it saved', 'okay, where did you just save it to',
    'where is the saved file', 'where is my step file', 'where did you save the animation', 'where did my download go', 'which folder did you save it in', 'where can I find the file', 'where did it get saved', 'where was the model saved', 'where is my file on my computer',
  ],
  mic: ['how do I turn the mic on', 'can I turn off the microphone', 'where is the mic button', 'how do I mute it'],
};

test('each topic is found in every form of the question', () => {
  for (const [want, asked] of Object.entries(ASKED)) for (const words of asked) assert.equal(topic(words), want, words);
});

test('what is about the part, asks for more or is no question goes on as before', () => {
  for (const words of [
    'can I make it wider', 'how do I open the lid', 'can I make the wall 3 mm', 'how do I change the wall thickness', 'how do I print the name on the lid', 'how do I save this and make it wider',
    'can I turn it on', 'how do I save weight', 'can I save the lid', 'where is the hole', 'where is the button', 'how do I start', 'save it', 'undo', 'can we undo that', 'how do I print it in PETG', 'can I save it as a 3MF',
    'how do I turn the crank', 'can I add a new part', 'can I open it', 'where is the lid',
    'where did it go', 'where is it', 'where is my step', 'where is the film', 'where did you put the hole', 'where did you save weight', 'where is the file holder',
  ]) assert.equal(topic(words), null, words);
});

test('a step, piece or size of that name comes first', () => {
  const named = (group) => partWith([body, { ...body, id: 'other', group }]);
  assert.equal(topic('where is the save button', named('save_button')), null);
  assert.equal(topic('how do I turn the mic on', named('mic')), null);
  assert.equal(topic('how do I open the lid', named('lid')), null);
  assert.equal(topic('how do I change the size', partWith([body], { size: { value: 2, unit: 'mm', label: 'Size', source: 'said' } })), null);
  assert.equal(topic('how do I save this', named('save_button')), 'save');
  assert.equal(topic('where is the file', named('file')), null);
  assert.equal(topic('where is my file', partWith([body], { file: { value: 2, unit: 'mm', label: 'File', source: 'said' } })), null);
  assert.equal(topic('where did you save it', named('file')), 'file');
});

test('"turn it" is about the view only when nothing else can be meant', () => {
  const crank = partWith([body, { ...body, id: 'arm', group: 'crank' }], {}, [{ id: 'turn', group: 'crank', type: 'hinge', at: [0, 0, 0], axis: '+Z', min: 0, max: 360, now: 0 }]);
  assert.equal(topic('how do I turn it', crank), null);
  assert.equal(topic('how do I turn it', block, false), null);
  assert.equal(topic('how do I turn the model', crank, false), 'turn');
});

test('every answer is one sentence with buttons that are on the page and words that work', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const works = (words) => fileAsked(words) || printAsked(words) || stepsToUndo(words) || asksLast(words, block) || viewAsked(words) || quickEdits(words, block) || ['new part', 'mute'].includes(words);
  const ready = { empty: false, idle: false, earlier: true };
  for (const [name, asked] of Object.entries(ASKED)) {
    for (const words of asked) {
      for (const now of [ready, { ...ready, idle: true }]) {
        const said = howToSaid(howToAsked(plainWords(words), block), now);
        assert.match(said, /^[^.]+\.$/, said);
        const says = [...said.matchAll(/"(.+?)"/g)].map(([, quoted]) => quoted);
        assert.ok(says.length, said);
        for (const quoted of says) assert.ok(works(plainWords(quoted)), `${name}: "${quoted}"`);
        for (const button of said.replace(/"[^"]*"/g, '').match(/\b(?:Save|STL|Undo|New part|Open a project|Sizes|Front|Top|Side|Mic)\b/g)) assert.match(page, new RegExp(`>${button}\\b`), button);
      }
    }
  }
  const said = (words, now) => howToSaid(howToAsked(words, block), { ...ready, ...now });
  assert.equal(said('how do i save this'), 'Press Save at the top, or say "save it as an STL".');
  assert.equal(said('how do i save it as a step'), 'Press Save at the top, or say "save it as a STEP".');
  assert.equal(said('how do i save this', { empty: true }), 'There is nothing to save yet.');
  assert.equal(said('how do i print it', { empty: true }), 'There is nothing to print yet.');
  assert.equal(said('how do i open a project', { earlier: false }), 'Press Save, then “Open a project”.');
  assert.equal(said('where did you save it', { saved: 'box.stl' }), "box.stl is in your browser's downloads folder, usually Downloads, unless the browser asked you for another place.");
  assert.equal(said('where is my file'), 'No file has been saved yet: press Save at the top, or say "save it as an STL".');
  assert.equal(said('where is my file', { empty: true }), 'No file has been saved yet, and there is nothing to save.');
});
