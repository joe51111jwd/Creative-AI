// Questions about using the page: which words ask about what, and that every answer names a real button and words that work.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { asksLast } from '../src/earlier-parts.js';
import { howToAsked, howToSaid } from '../src/how-to.js';
import { emptyPart, fileAsked, plainWords, printAsked, quickEdits, stepsMoved, stepsToUndo, workingJoints } from '../src/model.js';
import { viewAsked } from '../src/sides.js';
import { appWith } from './commands.js';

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
  assert.equal(topic('how do I open the lid', named('lid')), 'swing');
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

// ---------- working with pieces ----------

const hinge = { id: 'lid_hinge', group: 'lid', type: 'hinge', at: [0, 0, 10], axis: '+X', min: 0, max: 90, now: 0 };
const hole = { id: 'vent', label: 'Vent hole', type: 'hole', axis: '-Z', at: [5, 5, 10], d: 3, depth: 'through' };
const box = { ...partWith([body, hole, { ...body, id: 'cover', group: 'lid' }], {}, [hinge]), name: 'Box' };
const arm = { ...partWith([{ ...body, id: 'base', group: 'stand' }, { ...body, id: 'upper', group: 'swing_arm' }, { ...body, id: 'peg', label: 'Peg' }], {}, [{ ...hinge, id: 'shoulder', group: 'swing_arm', min: -90 }]), name: 'Desk lamp' };
const fixedBox = { ...box, joints: [] };
const stateOf = (part, now) => ({ empty: !part.features.length, idle: false, earlier: false, part, own: true, pieces: new Set(part.features.filter((f) => !f.off).map((f) => f.group ?? '')).size, apart: false, out: false, inside: false, plays: workingJoints(part).length > 0, playing: false, ...now });
const answer = (words, part, now) => {
  const asked = howToAsked(plainWords(words), part);
  return asked && howToSaid(asked, stateOf(part, now));
};

const WORKING = {
  'how do I hide a piece': ['Open Steps beside the model and press Hide, or say "hide the lid".', 'Open Steps beside the model and press Hide, or say "hide the swing arm".'],
  'how do I delete a piece': ['Open Steps beside the model and press Remove, or say "remove the lid".', 'Open Steps beside the model and press Remove, or say "remove the swing arm".'],
  'how do I look inside': Array(2).fill('Press Inside under the model, or say "show me the inside".'),
  'how do I take it apart': Array(2).fill('Press Take apart under the model, or say "take it apart".'),
  'how do I play it': Array(2).fill('Press Play under the model, or say "play it".'),
  'how do I open a piece': ['Drag the lid or its slider under the model, or say "open the lid".', 'Drag the swing arm or its slider under the model, or say "open the swing arm".'],
  'how do I move a piece': ['Say how far and which way, as in "move the vent hole 5 mm to the left".', 'Say how far and which way, as in "move the peg 5 mm to the left".'],
};

test('how to work with pieces is told with a piece of the model on screen, in words that work', () => {
  for (const [words, wanted] of Object.entries(WORKING)) {
    [box, arm].forEach((part, i) => {
      const said = answer(words, part);
      assert.equal(said, wanted[i], words);
      const [, quoted] = /"(.+)"/.exec(said);
      const app = appWith({ part, pieces: 2, round: {} });
      assert.ok(app.runs(quoted) || stepsMoved(quoted, part), quoted);
      assert.equal(app.runs(words), 'howToSaid,sayAloud', words);
    });
  }
});

test('other words for the same, and the name of a piece', () => {
  const same = {
    'how do I hide a piece': ['how do I hide something', 'how can I hide a part of it', 'can I hide a piece', 'how do I hide the lid', 'where is the hide button'],
    'how do I delete a piece': ['how do I delete something', 'how do I remove a step', 'how do I get rid of the lid', 'is there a way to remove a piece'],
    'how do I look inside': ['how do I see the inside', 'how can I look inside it', 'how do I look inside the box', 'how do I see what is inside', 'where is the inside button'],
    'how do I take it apart': ['how do I take the model apart', 'how do I take the box apart', 'how do I see the pieces'],
    'how do I open a piece': ['how do I open the lid', 'how do I open it', 'how do I open the box'],
    'how do I move a piece': ['how do I move a step a little', 'how do I nudge something to the left', 'how do I move the vent hole'],
    'how do I play it': ['how do I play the movement', 'how can I see it move', 'where is the play button'],
  };
  for (const [first, others] of Object.entries(same)) for (const words of others) assert.equal(answer(words, box), WORKING[first][0], words);
  assert.match(answer('how do I hide the vent hole', box), /"hide the vent hole"/);
  assert.match(answer('how do I close the lid', box), /"close the lid"/);
  assert.equal(answer('how do I move the lid', box), 'Drag the lid or its slider under the model, or say "open the lid".');
  assert.equal(answer('how do I move the swing arm', arm), 'Drag the swing arm or its slider under the model, or say "turn the swing arm 30 degrees".');
});

test('it tells when that cannot work now', () => {
  for (const words of [...Object.keys(WORKING), 'how do I open the lid', 'how do I hide the lid']) assert.match(answer(words, emptyPart()), /^There is no model /, words);
  assert.equal(answer('how do I open the lid', fixedBox), 'No piece on show moves, so there is nothing to open or close.');
  assert.equal(answer('how do I play it', fixedBox), 'Nothing on this model moves, so there is nothing to play.');
  assert.equal(answer('how do I take it apart', block), 'The model is only one piece now, so there is nothing to take apart.');
  assert.equal(answer('how do I show hidden pieces', box), 'Nothing is hidden now.');
});

test('it goes by how the model is shown now', () => {
  const hidden = { ...box, features: box.features.map((f) => (f.group ? { ...f, off: true } : f)) };
  assert.equal(answer('how do I show the lid again', hidden), 'Open Steps beside the model and press Show, or say "show the lid".');
  assert.match(answer('how do I show a hidden piece', hidden), /"show everything"/);
  assert.match(answer('how do I look inside', box, { inside: true }), /"close the cut"/);
  assert.equal(answer('how do I put it back together', box, { apart: true }), 'Press Put together under the model, or say "put it together".');
  assert.equal(answer('how do I put it together', box, { out: true }), 'Press Put it back on the model, or say "put it back".');
  assert.match(answer('how do I play it', box, { playing: true }), /press Stop/);
  assert.equal(answer('how do I delete a piece', box, { own: false }), 'Open Steps beside the model and press Remove.'); // saying it would leave the example
});

test('a command is done and not explained', () => {
  const app = appWith({ part: box, pieces: 2, round: {} });
  for (const words of ['hide the lid', 'can you hide the lid', 'can I hide the lid', 'remove the lid', 'can I remove the lid', 'open the lid', 'can I open it', 'can I look inside', 'take it apart', 'can I take it apart', 'play it', 'could you play it']) {
    assert.equal(answer(words, box), null, words);
    assert.doesNotMatch(String(app.runs(words)), /^false$|howToSaid/, words);
  }
});

test('what is no piece of the model goes on as before', () => {
  for (const words of ['how do I hide the handle', 'how do I delete a picture', 'how do I open a part', 'how do I show a part', 'how do I show the lid', 'where is the lid', 'how do I move the hinge pin', 'how do I make it move', 'how do I hide the lid and the knob']) assert.equal(answer(words, box), null, words);
  for (const words of ['how do I move the camera', 'how do I delete a picture', 'how do I show a part', 'how do I open it']) assert.equal(answer(words, emptyPart()), null, words);
});

test('the buttons and lists that these answers name are on the page', () => {
  const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
  for (const name of ['Steps', 'Inside', 'Take apart', 'Play', 'Put it back']) assert.match(read('../index.html'), new RegExp(`>${name}\\b`), name);
  for (const name of ['Hide', 'Show', 'Remove']) assert.ok(read('../src/panel.js').includes(`'${name}'`), name);
  for (const name of ['Put together', 'Stop']) assert.ok(read('../src/app.js').includes(`'${name}'`), name);
});
