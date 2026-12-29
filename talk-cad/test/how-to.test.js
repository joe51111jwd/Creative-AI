// Questions about using the page: which words ask about what, and that every answer names a real button and words that work.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { asksLast } from '../src/earlier-parts.js';
import { emptyPart, fileAsked, guessesConfirmed, limitSaid, nameGiven, pieceFileAsked, plainWords, printAsked, quickEdits, stepsMoved, stepsToRedo, stepsToUndo, unitsAsked, wholeFactor, wholeToSize, workingJoints } from '../src/model.js';
import { howToAsked, howToSaid, otherFileSaid } from '../src/how-to.js';
import { viewAsked } from '../src/sides.js';
import { appWith } from './commands.js';

const body = { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 20, h: 20 } };
const partWith = (features, params = {}, joints = []) => ({ ...emptyPart(), features, params, joints });
const block = partWith([body], { wall: { value: 2, unit: 'mm', label: 'Wall thickness', source: 'said' } });
const topic = (words, part = block, onScreen = true) => howToAsked(plainWords(words), part, onScreen)?.topic ?? null;

const CAMERA_ON = ['how do I start the camera', 'how do I turn on the camera', 'can I use my webcam', 'where is the camera button', 'how do I turn the camera on', 'how do I use the camera', 'how do I show you a part', 'how do I show it to you', 'how do I show you something', 'how do I get to the camera'];
const CAMERA_OFF = ['how do I turn off the camera', 'how do I stop the camera', 'can I turn the camera off', 'how do I switch my webcam off', 'where is the stop camera button'];
const CAMERA_FLIP = ['how do I flip the camera', 'how do I switch cameras', 'can I use the other camera', 'how do I switch to the front camera', 'where is the flip button'];

const ASKED = {
  save: ['How do I save this?', 'can I download it', 'where do I export the model', 'where is the save button', 'how can I save it as a STEP', 'can I save it as a 3MF', 'how to save my work', 'okay, how do I save it to my computer', 'is there a way to save the animation', 'what do I press to save'],
  print: ['how do I print it', 'can I 3D print this', 'how can I print the part on my 3D printer', 'how do I print', 'where is the print button', 'how do I get it ready for printing'],
  undo: ['how do I undo', 'can I undo that', "where's the undo button", 'how do I undo the last two changes'],
  redo: ['How do I redo?', 'how do I redo that', 'where is the redo button', 'can I redo that', 'can I redo the last two changes'],
  name: ['How do I rename it?', 'how do I change the name', 'how do I name the part', 'where do I change the name', 'can I give it another name', 'how do I change the name of the model', 'how can I rename the project', 'can I rename the part', "where do I change the part's name", 'how do I give it a new name'],
  apart: ['How do I take it apart?', 'how do I see the pieces', 'where is the take apart button', 'how can I pull the model apart', 'how do I look at all the pieces separately'],
  new: ['how do I start a new part', 'can I start over', 'where is the new part button', 'how can I make a new project'],
  open: ['how do I open an earlier part', 'can I open a project', 'where do I find my old projects', 'where are my earlier parts', 'where are my saved projects', 'where is my project', 'where are my old files', 'how do I get back to my last part'],
  import: [
    'can I import an STL', 'how do I open an STL', 'how do I load a STEP file', 'can I upload a CAD file', 'how do I import a model', 'how do I bring in an OBJ', 'can I bring a 3MF file in', 'can I open GLB files here', 'is it possible to import a DXF',
    'how do I import a STEP', 'where do I upload my S.T.L. file', 'can I load an existing .stp file into this app', 'how do I import a 3D model from my computer', 'how do I open a .3mf',
  ],
  size: ['how do I change a size', 'can I edit the dimensions', 'where do I change the size of it', 'how can I resize this'],
  turn: ['how do I turn the model', 'can I rotate it', 'how can I spin the view around', 'how do I see it from the other side'],
  file: [
    'where did you save it', 'Where did the file go?', 'where is the file', 'where is my file', 'where are my files', 'where is my STL', "where's my STL file", 'where is it saved', 'okay, where did you just save it to',
    'where is the saved file', 'where is my step file', 'where did you save the animation', 'where did my download go', 'which folder did you save it in', 'where can I find the file', 'where did it get saved', 'where was the model saved', 'where is my file on my computer',
  ],
  mic: ['how do I turn the mic on', 'can I turn off the microphone', 'where is the mic button', 'how do I mute it'],
  measure: ['how do I measure it', 'how do I measure', 'can I measure the part', 'how do I measure on the picture', 'where is the measure button', 'how can I take a measurement'],
  camera: [...CAMERA_ON, ...CAMERA_OFF, ...CAMERA_FLIP],
  photo: ['how do I add a photo', 'can I use a picture', 'how do I upload photos', 'where is the photo button', 'how do I show you a picture of it', 'where do I add another photo'],
  units: ['how do I change the units', 'how do I switch to inches', 'can I change the units', 'how do I show it in millimetres', 'where is the units button', 'how do I see the sizes in inches'],
  zoom: ['how do I zoom in', 'how do I zoom', 'can I zoom out', 'how do I zoom in on the model', 'how can I see it up close', 'how do I zoom out', 'how do I get closer', 'how do I see all of it again', 'how do I see the whole model', 'how do I reset the zoom'],
  aloud: ['how do I turn on read aloud', 'how do I turn read aloud off', 'can I turn off the voice', 'how do I get you to read the answers out loud', 'where is the read aloud button', 'how do I hear the answers'],
  light: ['how do I turn on the light', 'can I turn the light off', 'where is the light button', 'how do I use the light'],
};

test('each topic is found in every form of the question', () => {
  for (const [want, asked] of Object.entries(ASKED)) for (const words of asked) assert.equal(topic(words), want, words);
});

test('what is about the part, asks for more or is no question goes on as before', () => {
  for (const words of [
    'can I make it wider', 'how do I open the lid', 'can I make the wall 3 mm', 'how do I change the wall thickness', 'how do I print the name on the lid', 'how do I save this and make it wider',
    'can I turn it on', 'how do I save weight', 'can I save the lid', 'where is the hole', 'where is the button', 'how do I start', 'save it', 'undo', 'can we undo that', 'how do I print it in PETG', 'can I save it as an OBJ',
    'how do I turn the crank', 'can I add a new part', 'can I open it', 'where is the lid',
    'how do I take the lid off', 'how do I take the lid apart', 'how do I rename the lid', 'how do I change the name on the lid', 'how do I put it back', 'how do I redo the lid', 'how do I see the lid', 'take it apart', 'where is the name',
    'where did it go', 'where is it', 'where is my step', 'where is the film', 'where did you put the hole', 'where did you save weight', 'where is the file holder',
    'where do I measure it', 'how do I measure the hole', 'how do I add a picture frame', 'how do I add a photo to the lid', 'how do I zoom in on the lid', 'how do I get closer to the lid', 'how do I see all of the holes', 'how do I fit the screen', 'how do I show you the lid', 'how do I show you how it moves',
    'how do I add a light', 'how do I make it lighter', 'can I use a camera mount', 'can I make it 5 inches', 'can I use inches', 'can I see it in inches',
  ]) assert.equal(topic(words), null, words);
});

test('a step, piece or size of that name comes first', () => {
  const named = (group) => partWith([body, { ...body, id: 'other', group }]);
  assert.equal(topic('where is the save button', named('save_button')), null);
  assert.equal(topic('how do I turn the mic on', named('mic')), null);
  assert.equal(topic('how do I open the lid', named('lid')), 'swing');
  assert.equal(topic('how do I change the size', partWith([body], { size: { value: 2, unit: 'mm', label: 'Size', source: 'said' } })), null);
  assert.equal(topic('how do I change the name', named('name')), null);
  assert.equal(topic('how do I see the pieces', named('chess_pieces')), null);
  assert.equal(topic('where is the redo button', named('redo_button')), null);
  assert.equal(topic('where is the take apart button', named('take_apart_button')), null);
  assert.equal(topic('how do I save this', named('save_button')), 'save');
  assert.equal(topic('where is the file', named('file')), null);
  assert.equal(topic('where is my file', partWith([body], { file: { value: 2, unit: 'mm', label: 'File', source: 'said' } })), null);
  assert.equal(topic('where did you save it', named('file')), 'file');
  for (const [name, words] of [
    ['Light', 'how do I turn on the light'], ['Lights', 'how do I turn the lights on'], ['light_button', 'where is the light button'], ['camera', 'how do I start the camera'], ['photo', 'how do I add a photo'],
    ['unit', 'how do I change the units'], ['name', 'how do I change the name'], ['part', 'how do I measure the part'], ['part', 'how do I rename the part'], ['model', 'how do I zoom in on the model'], ['read_aloud', 'how do I turn on read aloud'],
  ]) {
    assert.notEqual(topic(words), null, words);
    assert.equal(topic(words, named(name)), null, `${words}, with ${name}`);
  }
});

test('"turn it" is about the view only when nothing else can be meant', () => {
  const crank = partWith([body, { ...body, id: 'arm', group: 'crank' }], {}, [{ id: 'turn', group: 'crank', type: 'hinge', at: [0, 0, 0], axis: '+Z', min: 0, max: 360, now: 0 }]);
  assert.equal(topic('how do I turn it', crank), null);
  assert.equal(topic('how do I turn it', block, false), null);
  assert.equal(topic('how do I turn the model', crank, false), 'turn');
});

test('every answer is one sentence with buttons that are on the page and words that work', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const works = (words) => fileAsked(words) || printAsked(words) || stepsToUndo(words) || asksLast(words, block) || viewAsked(words) || quickEdits(words, block) || stepsToRedo(words) || unitsAsked(words) || nameGiven(words) || [true, false].some((lit) => appWith({ part: block, mode: 'live', lit }).runs(words)) || words === 'take it apart';
  const ready = { empty: false, earlier: true, mode: 'photo', live: false, back: 'Stop', unit: 'mm', pieces: 2 };
  const pages = [ready, ...['idle', 'playing', 'talk', 'measure'].map((mode) => ({ ...ready, mode })), ...['live', 'measure'].map((mode) => ({ ...ready, mode, live: true, unit: 'in' }))];
  for (const [name, asked] of Object.entries(ASKED)) {
    for (const words of asked) {
      for (const now of pages) {
        const said = howToSaid(howToAsked(plainWords(words), block), now);
        assert.match(said, /^[^.]+\.$/, said);
        const says = [...said.matchAll(/"(.+?)"/g)].map(([, quoted]) => quoted);
        assert.ok(says.length || ['import', 'measure', 'camera', 'photo', 'light'].includes(name), said);
        for (const quoted of says) assert.ok(works(plainWords(quoted)), `${name}: "${quoted}"`);
        const plain = said.replace(/"[^"]*"/g, '');
        for (const [, button] of plain.matchAll(/“(.+?)”/g)) assert.ok(page.includes(`>${button}<`), button);
        for (const button of plain.match(/\b(?:Save|STL|Undo|Redo|Take apart|New part|Open a project|Sizes|Front|Top|Side|Mic|Measure|Photo|Cancel|Light|Flip)\b/g) ?? []) assert.match(page, new RegExp(`>${button}\\b`), button);
      }
    }
  }
  assert.match(page, /<claude-header[^>]*>\s*<input id="part-name"/); // "the name at the top" is a field, no button
  const said = (words, now) => howToSaid(howToAsked(words, block), { ...ready, ...now });
  assert.equal(said('how do i save this'), 'Press Save at the top, or say "save it as an STL".');
  assert.equal(said('how do i save it as a step'), 'Press Save at the top, or say "save it as a STEP".');
  assert.equal(said('how do i save this', { empty: true }), 'There is nothing to save yet.');
  assert.equal(said('how do i print it', { empty: true }), 'There is nothing to print yet.');
  assert.equal(said('how do i redo'), 'Press Redo at the top, or say "redo".');
  assert.equal(said('how do i rename it'), 'Type over the name at the top, or say "rename it to phone stand".');
  assert.equal(said('how do i take it apart'), 'Press Take apart under the model, or say "take it apart".');
  assert.equal(said('how do i take it apart', { pieces: 1 }), 'The model is only one piece now, so there is nothing to take apart.');
  assert.equal(said('how do i take it apart', { empty: true, pieces: 0 }), 'There is no model to take apart yet.');
  assert.equal(said('how do i open a project', { earlier: false }), 'Press Save, then “Open a project”.');
  assert.equal(said('where did you save it', { saved: 'box.stl' }), "box.stl is in your browser's downloads folder, usually Downloads, unless the browser asked you for another place.");
  assert.equal(said('where is my file'), 'No file has been saved yet: press Save at the top, or say "save it as an STL".');
  assert.equal(said('where is my file', { empty: true }), 'No file has been saved yet, and there is nothing to save.');
});

test('it says which files can be opened, and where', () => {
  const said = (words, mode, part = block) => howToSaid(howToAsked(plainWords(words), part), { mode, earlier: true });
  const only = 'Talk CAD opens only its own project files and photos, not';
  assert.equal(said('can I import an STL', 'idle'), `${only} STL files: for a project, press “Open a project”, below the two ways to start.`);
  assert.equal(said('how do I open a STP file', 'photo'), `${only} STEP files: for a project, press Save, then “Open a project”.`);
  assert.equal(said('how do I import a model', 'live'), `${only} files from other CAD programs: for a project, press Save, then “Open a project”.`);
  assert.equal(topic('how do I open an STL', emptyPart()), 'import');

  assert.equal(topic('how do I save an STL'), 'save');
  assert.equal(topic('can I import a photo'), 'photo');
  assert.equal(topic('how do I open a file'), 'open');
  assert.equal(topic('how do I import a part', partWith([{ ...body, group: 'part' }])), null);
  for (const words of ['how do I open a step', 'how do I open a model', 'how do I open the STL', 'where is my CAD file', 'can I import an STL and make it wider', 'how do I bring in the walls', 'how do I load a spring']) assert.equal(topic(words), null, words);
});

test('a file from another program is known by its ending', () => {
  for (const [name, kind] of [['part.stl', 'STL'], ['My part.v2.STEP', 'STEP'], ['a.stp', 'STEP'], ['a.obj', 'OBJ'], ['a.3mf', '3MF'], ['a.glb', 'GLB'], ['a.dxf', 'DXF']]) {
    assert.equal(otherFileSaid(name), `Talk CAD opens only its own project files and photos, not ${kind} files.`, name);
  }
  for (const name of ['part.json', 'stl', 'stl.txt', 'part.', 'notes']) assert.equal(otherFileSaid(name), null, name);
});

const FIND = [
  'Where are my recordings?', 'where is my recording', 'where are the recordings saved', 'how do I find my recordings', 'where can I find my last recording', 'how do I watch it back', 'how can I watch the recording',
  'how do I see the recording', 'how do I play the recording back', 'where do you save the recordings', 'which folder are my recordings saved in', 'where did my recording go',
];
const END = ['How do I stop recording?', 'how do I end the recording', 'how can I finish this recording', 'how do I stop recording and save it', 'how do I save the recording', 'where is the stop recording button'];

test('questions about recordings are found, unless the part has one or more is asked', () => {
  for (const words of [...FIND, ...END]) assert.equal(topic(words), 'recordings', words);
  for (const words of ['stop recording', 'how do I stop it', 'how do I put the lid back', 'where is the recording light', 'how do I stop the lid', 'how do I watch it', 'can I make a recording stand']) assert.equal(topic(words), null, words);
  const studio = partWith([body, { ...body, id: 'other', group: 'recording' }]);
  for (const words of ['where is the recording', 'where did the recording go']) assert.equal(topic(words, studio), null, words);
});

test('the page says where recordings are and how to end one, also when only recording', () => {
  const panel = ['../index.html', '../src/record-panel.js', '../src/app.js'].map((file) => readFileSync(new URL(file, import.meta.url), 'utf8')).join();
  for (const building of [true, false]) {
    const inState = (more) => appWith({ part: block, pieces: 1, building, ...more });
    const [idle, live, saved, ending] = [{}, { recording: true, mode: 'live' }, { listed: false }, { recording: true, mode: 'live', finishing: true }].map(inState);
    const buttons = building ? '“Start camera” or “Start talking”' : '“Start recording”';
    for (const words of FIND) {
      assert.equal(idle.answers(words), 'They are listed on this page under Recordings: press one to watch it back. The files are in /me/recordings.', words);
      assert.equal(live.answers(words), 'Say "stop and save" to end this one, then press “Watch it back” to see it, or “All recordings” for the list. The files are in /me/recordings.', words);
      assert.equal(saved.answers(words), 'Press “Watch it back” to see it, or “All recordings” for the list. The files are in /me/recordings.', words);
      assert.match(ending.answers(words), /^Once this one is saved, press “Watch it back”/, words);
    }
    for (const words of END) {
      assert.equal(idle.answers(words), `Nothing is being recorded now. To begin, press ${buttons} on the start screen.`, words);
      assert.equal(live.answers(words), 'Press “Stop and save”, or say "stop and save".', words);
      assert.equal(ending.answers(words), 'The recording is already ending, and is saved by itself.', words);
    }
    for (const app of [idle, live, saved]) {
      for (const [, button] of [...FIND, ...END].map(app.answers).join().matchAll(/“(.+?)”/g)) assert.match(panel, new RegExp(`[>']${button}['<]`), button);
    }
    for (const words of ['stop recording', 'stop and save', 'end the recording']) assert.equal(live.runs(words, 'voice'), 'stopCamera', words);
  }
});

test('without the recorder those questions go to Claude, and when only recording the other topics still get no answer', () => {
  const plain = appWith({ part: block, pieces: 1, records: false });
  for (const words of [...FIND, ...END]) assert.equal(plain.runs(words), false, words);
  const only = appWith({ part: block, pieces: 1, building: false });
  assert.equal(only.answers('how do I undo'), null);
  assert.match(only.answers('how do I mute it'), /^Press Mic/);
});

test('where the camera, photo, measure and light buttons are depends on what stands beside the model', () => {
  const said = (words, now) => howToSaid(howToAsked(words, block), { empty: false, earlier: false, mode: 'idle', live: false, back: 'Stop', unit: 'mm', ...now });
  const live = { mode: 'live', live: true };
  const measuring = { mode: 'measure' };
  const START = '“Start camera” in the box “Model from video”, then turn the part slowly and say what it is.';

  assert.equal(said('how do i add a photo'), 'Press “Use a photo” in the box “Model from video”.');
  assert.equal(said('how do i add a photo', { mode: 'photo' }), 'Press Photo under the picture.');
  assert.equal(said('how do i add a photo', live), 'Press Photo under the picture.');
  assert.equal(said('how do i add a photo', { mode: 'talk' }), 'Press Photo beside “Read aloud”.');
  assert.equal(said('how do i add a photo', measuring), 'Press Cancel, then Photo under the picture.');
  assert.equal(said('how do i add a photo', { mode: 'playing' }), 'Press “Stop the example”, then “Use a photo” in the box “Model from video”.');

  assert.equal(said('how do i start the camera'), `Press ${START}`);
  for (const words of CAMERA_ON.map(plainWords)) {
    assert.equal(said(words), `Press ${START}`, words);
    assert.equal(said(words, { mode: 'talk' }), `Press “Stop”, then ${START}`, words);
    assert.equal(said(words, { mode: 'talk', back: 'Stop and save' }), `Press “Stop and save”, then ${START}`, words);
    assert.equal(said(words, { mode: 'playing' }), `Press “Stop the example”, then ${START}`, words);
    assert.equal(said(words, { mode: 'photo', back: 'Back to start' }), `Press “Back to start”, then ${START}`, words);
    assert.equal(said(words, { mode: 'measure', back: 'Back to start' }), `Press Cancel, then “Back to start”, then ${START}`, words);
    assert.equal(said(words, live), 'The camera is on: hold the part up, turn it slowly, and press “Model this view” or say "model this view".', words);
    assert.equal(said(words, { mode: 'measure', live: true }), 'The camera is on: press Cancel, then hold the part up, turn it slowly, and press “Model this view” or say "model this view".', words);
  }

  assert.equal(said('how do i measure it'), 'Measuring needs a picture: press “Start camera” or “Use a photo” in the box “Model from video”, and then Measure under the picture.');
  assert.equal(said('how do i measure it', { mode: 'talk' }), 'Measuring needs a picture: press Photo beside “Read aloud”, and then Measure under the picture.');
  assert.equal(said('how do i measure it', { mode: 'photo' }), 'Press Measure under the picture, or say "measure it".');
  assert.equal(said('how do i measure it', measuring), 'Drag the marks on the picture, then press “Use it” under it.');

  assert.equal(said('how do i turn on the light'), 'The light only works with the camera on: press “Start camera” in the box “Model from video”, and then Light under the picture.');
  assert.equal(said('how do i turn on the light', live), 'Press Light under the picture, or say "light on".');
  assert.equal(said('how do i turn the light off', live), 'Press Light under the picture, or say "light off".');

  assert.equal(said('how do i turn on read aloud'), 'Say "read aloud".');
  assert.equal(said('how do i turn on read aloud', live), 'Press “Read aloud” under the picture, or say "read aloud".');
  assert.equal(said('how do i turn read aloud off', live), 'Press “Read aloud” under the picture, or say "stop reading aloud".');
});

// The plain commands, with the question that gets the same answer.
const PRESSES = {
  'turn on the camera': 'how do I turn on the camera', 'start the camera': 'how do I start the camera', 'please turn the camera on': 'how do I turn the camera on',
  'turn off the camera': 'how do I turn off the camera', 'stop the camera': 'how do I stop the camera', 'can you turn my webcam off': 'how do I turn off the camera',
  'flip the camera': 'how do I flip the camera', 'switch to the back camera': 'how do I flip the camera',
  'add a photo': 'how do I add a photo', 'use a photo': 'how do I use a photo', 'upload some pictures': 'how do I add a photo',
};

test('turning the camera off and flipping it are told by whether it is on', () => {
  const said = (words, now) => howToSaid(howToAsked(plainWords(words), block), { mode: 'idle', live: false, back: 'Stop', ...now });
  const START = '“Start camera” in the box “Model from video”, and then Flip on the picture.';
  for (const words of CAMERA_OFF) {
    for (const mode of ['idle', 'talk', 'photo', 'playing', 'measure']) assert.equal(said(words, { mode }), 'The camera is off already.', words);
    assert.equal(said(words, { mode: 'live', live: true }), 'Press “Stop” to turn the camera off.', words);
    assert.equal(said(words, { mode: 'live', live: true, back: 'Stop and save' }), 'Press “Stop and save” to turn the camera off.', words);
    assert.equal(said(words, { mode: 'measure', live: true }), 'Press Cancel, then press “Stop” to turn the camera off.', words);
  }
  for (const words of CAMERA_FLIP) {
    assert.equal(said(words), `The camera is off: press ${START}`, words);
    assert.equal(said(words, { mode: 'talk' }), `The camera is off: press “Stop”, then ${START}`, words);
    assert.equal(said(words, { mode: 'photo', back: 'Back to start' }), `The camera is off: press “Back to start”, then ${START}`, words);
    assert.equal(said(words, { mode: 'live', live: true }), 'Press Flip on the picture.', words);
    assert.equal(said(words, { mode: 'measure', live: true }), 'Press Cancel, then press Flip on the picture.', words);
  }
});

test('the plain commands for the camera and photos get the same answers, and start or stop nothing', () => {
  for (const mode of ['idle', 'talk', 'live', 'photo']) {
    for (const part of [block, emptyPart()]) {
      const app = appWith({ part, mode, live: mode === 'live', recording: mode === 'live' });
      for (const [words, question] of Object.entries(PRESSES)) {
        assert.match(String(app.runs(words)), /^howToSaid,(?:taping,)?sayAloud$/, `${words}, ${mode}`); // taping() only tells what the Stop button is called
        assert.ok(app.answers(words), words);
        assert.equal(app.answers(words), app.answers(question), `${words}, ${mode}`);
      }
    }
  }
});

test('those commands go to Claude when they may be about the part or answer a question', () => {
  for (const words of Object.keys(PRESSES)) {
    assert.equal(appWith({ part: block, asks: 'What should the button do?' }).runs(words), false, words);
    for (const name of ['camera', 'photo']) {
      for (const part of [partWith([body, { ...body, id: 'other', group: name }]), partWith([body, { ...body, id: 'other', label: name }]), partWith([body], { [name]: { value: 2, unit: 'mm', label: name, source: 'said' } })]) {
        assert.equal(appWith({ part }).answers(words), null, `${words}, with ${name}`);
      }
    }
  }
  for (const words of ['add a camera', 'add a camera mount', 'use the photo', 'add a photo frame', 'add a photo to the lid', 'show you a part', 'turn on the camera and make it wider', 'flip the camera mount', 'stop']) assert.equal(appWith({ part: block }).answers(words), null, words);
});

test('with a piece or step called camera, every camera question goes to Claude', () => {
  for (const more of [{ group: 'camera' }, { label: 'Camera' }]) {
    const part = partWith([body, { ...body, id: 'other', ...more }]);
    for (const words of ASKED.camera) {
      assert.equal(topic(words, part), null, words);
      assert.equal(appWith({ part }).answers(words), null, words);
    }
  }
});

test('zooming is told with the words for that way', () => {
  const said = (words, empty = false) => howToSaid(howToAsked(plainWords(words), block), { empty });
  const closer = 'Scroll or pinch on the model, or say "zoom in", and "zoom to fit" to see all of it again.';
  for (const words of ['how do I zoom', 'how do I zoom in', 'how do I get closer', 'how do I zoom in and out']) assert.equal(said(words), closer, words);
  for (const words of ['how do I zoom out', 'how do I zoom out on the model']) assert.equal(said(words), 'Scroll or pinch on the model, or say "zoom out".', words);
  for (const words of ['how do I see all of it again', 'how do I see it all', 'how do I zoom all the way out']) assert.equal(said(words), 'Scroll or pinch on the model, or say "zoom to fit".', words);
  assert.equal(said('how do I zoom in', true), 'There is no model to zoom in on yet.');
});

test('the units button is named as it is now', () => {
  const said = (words, unit) => howToSaid(howToAsked(words, block), { unit });
  assert.equal(said('how do i change the units', 'mm'), 'Press the mm button above the model, or say "show it in inches".');
  assert.equal(said('how do i change the units', 'in'), 'Press the in button above the model, or say "show it in millimetres".');
  assert.equal(said('how do i switch to inches', 'in'), 'Sizes are in inches already: to change that, press the in button above the model, or say "show it in millimetres".');
});

test('the page takes each question for one about itself', () => {
  for (const words of Object.values(ASKED).flat()) assert.match(String(appWith({ part: block }).runs(words)), /sayAloud$/, words);
});

// ---------- the marks beside the sizes ----------

const MARKS = [
  'What does guess mean?', 'what does "guess" mean', 'what does the word guess mean', 'what does guess mean here', 'what does guess next to the size mean', 'what is a guess', "what's a guess", 'why does it say guess', 'why do the sizes say guess', 'why are some sizes marked as guesses',
  'how do I confirm a size', 'how do I confirm the guesses', 'how can I confirm all the sizes', 'how do I say that a size is right', 'how do I get rid of the guesses', 'how do I remove the guess marks',
];
const CHOSEN = ['what does chosen for you mean', 'what does “chosen for you” mean', 'why does it say chosen for you'];
const sized = (source, label = 'Wall thickness') => partWith([{ ...body, depth: '=wall' }], { wall: { value: 2, unit: 'mm', label, source } });
const BY_EYE = '“Guess” beside a size means that Claude judged it by eye.';
const BY_CHOICE = '“Chosen for you” beside a size means that Claude chose it, for a part made from words alone.';

test('the marks beside the sizes are explained, and the button is named only when it shows', () => {
  const settle = `To settle a guess, press “That's right” beside it, type over the number, or say "all the sizes are right".`;
  const none = 'No size is a guess now: to change one, type over its number under Sizes.';
  for (const [state, does, about = BY_EYE] of [
    [{ part: sized('guess') }, settle],
    [{ part: sized('guess'), example: true }, "To settle a guess, press “That's right” beside it or type over the number."], // saying it would leave the example
    [{ part: sized('said') }, none],
    [{ part: sized('guess'), invented: true }, 'There is nothing to confirm: to change a size, type over its number under Sizes.', BY_CHOICE],
    [{ part: emptyPart() }, 'There is no model yet, so no size has that mark.'],
  ]) {
    const app = appWith(state);
    for (const words of MARKS) assert.equal(app.answers(words), `${about} ${does}`, words);
    for (const words of CHOSEN) assert.equal(app.answers(words), `${BY_CHOICE} ${does}`, words);
  }
  assert.ok(guessesConfirmed('all the sizes are right', sized('guess')));
  const panel = readFileSync(new URL('../src/panel.js', import.meta.url), 'utf8');
  for (const words of ["That's right", "guess: 'guess'", "'chosen for you'"]) assert.ok(panel.includes(words), words);
});

test('which sizes are guesses, and a piece or size called so, are something else', () => {
  for (const words of ['which sizes are still guesses', 'what is still a guess', 'what are the guesses', 'which one is a guess', 'what did you guess']) {
    assert.equal(topic(words, sized('guess')), null, words);
    assert.match(appWith({ part: sized('guess') }).runs(words), /^sayGuesses$|sayAloud$/, words);
    assert.doesNotMatch(String(appWith({ part: sized('guess') }).answers(words)), /means that/, words);
  }
  for (const words of ['what does the lid mean', 'why does it say hello', 'how do I confirm the lid', 'how do I get rid of the hole', 'guess the size']) assert.notEqual(topic(words), 'guess', words);
  for (const words of ['what does guess mean', 'how do I confirm the guesses']) assert.equal(topic(words, sized('said', 'Guess')), null, words);
  assert.equal(topic('how do I change a size'), 'size');
});

// ---------- working with pieces ----------

const hinge = { id: 'lid_hinge', group: 'lid', type: 'hinge', at: [0, 0, 10], axis: '+X', min: 0, max: 90, now: 0 };
const hole = { id: 'vent', label: 'Vent hole', type: 'hole', axis: '-Z', at: [5, 5, 10], d: 3, depth: 'through' };
const box = { ...partWith([body, hole, { ...body, id: 'cover', group: 'lid' }], {}, [hinge]), name: 'Box' };
const arm = { ...partWith([{ ...body, id: 'base', group: 'stand' }, { ...body, id: 'upper', group: 'swing_arm' }, { ...body, id: 'peg', label: 'Peg' }], {}, [{ ...hinge, id: 'shoulder', group: 'swing_arm', min: -90 }]), name: 'Desk lamp' };
const fixedBox = { ...box, joints: [] };
const stateOf = (part, now) => ({ empty: !part.features.length, mode: 'photo', earlier: false, part, own: true, pieces: new Set(part.features.filter((f) => !f.off).map((f) => f.group ?? '')).size, apart: false, out: false, inside: false, plays: workingJoints(part).length > 0, playing: false, ...now });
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
  assert.equal(answer('how do I take it apart', block), 'The model is only one piece now, so there is nothing to take apart.');
  assert.equal(answer('how do I show hidden pieces', box), 'Nothing is hidden now.');
});

const slide = { id: 'drawer_slide', group: 'drawer', type: 'slide', at: [0, 0, 0], axis: '-Y', min: 0, max: 40, now: 0 };
const chest = { ...partWith([body, { ...body, id: 'tray', group: 'drawer' }], {}, [slide]), name: 'Chest' };
const crank = { ...partWith([body, { ...body, id: 'grip', group: 'crank' }], {}, [{ ...hinge, id: 'turn', group: 'crank', max: 360 }]), name: 'Winch' };

test('how to move a piece is told by its real name, in words that work', () => {
  const drag = (name, say) => `Drag the ${name} or its slider under the model, or say "${say}".`;
  for (const [part, words, wanted] of [
    [box, 'how do I open it', drag('lid', 'open the lid')],
    [box, 'how do I close it', drag('lid', 'close the lid')],
    [box, 'how do I make the lid move', drag('lid', 'open the lid')],
    [box, 'how do I make the lid close', drag('lid', 'close the lid')],
    [box, 'how do I make it move', 'Press Play under the model, or say "play it", or drag the lid or its slider.'],
    [chest, 'how do I open it', drag('drawer', 'open the drawer')],
    [chest, 'how do I close the drawer', drag('drawer', 'close the drawer')],
    [chest, 'how do I pull the drawer out', drag('drawer', 'open the drawer')],
    [chest, 'how do I move the drawer', drag('drawer', 'open the drawer')],
    [arm, 'how do I rotate the swing arm', drag('swing arm', 'turn the swing arm 30 degrees')],
    [crank, 'how do I turn the crank', drag('crank', 'turn the crank 30 degrees')],
  ]) {
    assert.equal(answer(words, part), wanted, words);
    const app = appWith({ part, pieces: 2, round: {} });
    for (const [, quoted] of wanted.matchAll(/"(.+?)"/g)) assert.ok(app.runs(quoted), quoted);
  }
});

const LIMITS_IT = ['how do I set a limit', 'how do I change how far it opens', 'how do I stop it going too far', 'how can I keep it from opening so far', 'how do I change the joint limits', 'how do I limit it', 'how do I make it open less far'];
const LETS_IT = ['how do I let it open further', 'how do I make it go farther', 'how do I raise the limit', 'is there a way to let it open a bit more'];

test('how to limit a joint is told in words that the limit command reads', () => {
  const says = (words, part, wanted, joint, ends, now) => {
    assert.equal(answer(words, part, now), `Say "${wanted}".`, words);
    const found = limitSaid(plainWords(wanted), part);
    assert.equal(found.joint.id, joint.id, wanted);
    const [from, at] = [found.from ?? joint.min, found.at];
    assert.ok(Math.abs(from - ends[0]) < 0.1 && Math.abs(at - ends[1]) < 0.1, `${wanted}: ${from} to ${at}`);
    assert.notDeepEqual([from, at], [joint.min, joint.max], wanted);
    const app = appWith({ part, pieces: 2, round: {} });
    assert.equal(app.runs(wanted), 'limitJoint', wanted);
    assert.equal(app.runs(words), 'howToSaid,sayAloud', words);
  };
  const shoulder = arm.joints[0];
  for (const words of [...LIMITS_IT, 'how do I limit the lid', 'how do I change how far the lid opens', "how do I set the lid's limit", 'how do I set a limit on the lid', 'how do I stop the lid from opening too far']) says(words, box, 'the lid only opens 45 degrees', hinge, [0, 45]);
  for (const words of [...LETS_IT, 'how do I let the lid open wider']) says(words, box, 'the lid should be able to open to 120 degrees', hinge, [0, 120]);
  for (const words of [...LIMITS_IT, 'how do I limit the drawer']) says(words, chest, 'the drawer only slides out 20 mm', slide, [0, 20]);
  for (const words of [...LETS_IT, 'how do I let the drawer slide out more']) says(words, chest, 'let the drawer slide out 50 mm', slide, [0, 50]);
  for (const words of [...LIMITS_IT, 'how do I limit the swing arm']) says(words, arm, 'the swing arm only turns 45 degrees', shoulder, [-45, 45]);
  for (const words of LETS_IT) says(words, arm, 'the swing arm should go from -90 to 120 degrees', shoulder, [-90, 120]);
  const inches = answer('how do I let it open further', chest, { unit: 'in' });
  assert.match(inches, / in"\.$|inches"\.$/);
  assert.ok(limitSaid(plainWords(/"(.+)"/.exec(inches)[1]), chest).at > slide.max, inches);
});

test('a limit is for the piece that was named, and else for the first that moves', () => {
  const both = { ...box, features: [...box.features, ...chest.features.slice(1)], joints: [hinge, slide] };
  assert.equal(answer('how do I limit the drawer', both), 'Say "the drawer only slides out 20 mm".');
  assert.equal(answer('how do I let the drawer go further', both), 'Say "let the drawer slide out 50 mm".');
  for (const words of ['how do I set a limit', 'how do I limit the vent hole']) assert.equal(answer(words, both), 'Say "the lid only opens 45 degrees".', words);
  assert.equal(answer('how do I set a limit', box, { own: false }), 'On a part of your own, say for example "the lid only opens 45 degrees".');
});

test('without anything to limit it says so, and what may mean something else goes to Claude', () => {
  for (const words of [...LIMITS_IT, ...LETS_IT, 'how do I limit the elbow']) {
    assert.equal(answer(words, emptyPart()), 'There is no model yet, so there is nothing to limit.', words);
    if (!words.includes('elbow')) assert.match(answer(words, fixedBox), /^Nothing on this model can move yet: .+"put the lid on a hinge"\.$/, words);
  }
  for (const words of ['how do I limit the elbow', 'how do I limit the width', 'how do I make the lid wider', 'how do I stop the lid', 'can I limit the lid']) assert.equal(answer(words, box), null, words);
  const size = (label) => ({ ...box, params: { a: { value: 5, unit: 'mm', label, source: 'said' } } });
  assert.equal(answer('how do I set a limit', size('Limit')), null);
  assert.equal(answer('how do I limit the lid', size('Lid')), null);
  assert.equal(answer('how do I change the limit', { ...box, features: [...box.features, { ...body, id: 'limit', label: 'Limit' }] }), null);
  assert.equal(answer('how do I let it turn further', { ...crank, joints: [{ ...crank.joints[0], min: -360 }] }), null);
});

test('when nothing can move it says so, with words for Claude that change it', () => {
  const fixedChest = { ...chest, joints: [] };
  const still = (say) => `Nothing on this model can move yet: to change that, say for example "${say}".`;
  for (const [part, words, say] of [
    ...['how do I open it', 'how do I open the lid', 'how do I play it', 'how do I make it move', 'how do I make the lid move', 'how do I rotate the lid'].map((words) => [fixedBox, words, 'put the lid on a hinge']),
    [fixedChest, 'how do I close the drawer', 'let the drawer slide out'],
    [block, 'how do I make it move', 'add a lid on a hinge'],
  ]) {
    assert.equal(answer(words, part), still(say), words);
    assert.equal(appWith({ part, pieces: 2, round: null }).runs(say), false, say);
  }
  assert.equal(answer('how do I play it', fixedBox, { own: false }), 'Nothing on this model can move yet.');
  const hidden = { ...box, features: box.features.map((f) => (f.group ? { ...f, off: true } : f)) };
  assert.match(answer('how do I open it', hidden), /hidden now: say "show everything"/);
});

test('a name that fits several joints goes to Claude', () => {
  const doors = partWith([body, ...['left', 'right'].map((side) => ({ ...body, id: side, group: `${side}_door` }))], {}, ['left', 'right'].map((side) => ({ ...hinge, id: `${side}_hinge`, group: `${side}_door` })));
  for (const words of ['how do I open the doors', 'how do I move the doors', 'how do I turn the doors', 'how do I open the door']) assert.equal(answer(words, doors), null, words);
  assert.match(answer('how do I open the left door', doors), /"open the left door"/);
});

test('"how do I stop it" is about the movement only while it plays', () => {
  const app = (player) => appWith({ part: box, pieces: 2, round: {}, player });
  for (const words of ['how do I stop it', 'how do I stop the animation', 'how do I make it stop']) assert.equal(app(null).answers(words), null, words);
  for (const words of ['how do I stop it', 'how do I stop the animation', 'how do I make it stop']) assert.equal(app({ values: {} }).answers(words), 'It plays now: press Stop under the model, or say "stop", to end it.', words);
  assert.ok(app({ values: {} }).runs('stop'));
});

test('how to change the playing speed is told in words that work while it plays', () => {
  const slower = '"slower", or "half speed"';
  const faster = '"faster", or "double speed"';
  const app = (player, part = box) => appWith({ part, pieces: 2, round: {}, player });
  for (const [say, asked] of [
    [slower, ['how do I slow it down', 'how do I play it slower', 'how do I make it play slower', 'how can I slow down the animation', 'how do I slow it down a bit']],
    [faster, ['how do I speed it up', 'how do I play it faster', 'how do I make it play faster', 'how do I speed up the movement']],
    ['"slower" or "faster"', ['how do I change the speed', 'how do I change the playing speed']],
  ]) {
    for (const words of asked) {
      assert.equal(app({ values: {} }).answers(words), `Say ${say}.`, words);
      assert.equal(app(null).answers(words), `Press Play under the model, and then say ${say}.`, words);
      assert.equal(answer(words, fixedBox), 'Nothing on this model can move yet: to change that, say for example "put the lid on a hinge".', words);
      assert.equal(answer(words, emptyPart()), 'There is no model yet, so there is nothing to play.', words);
    }
    for (const [, quoted] of say.matchAll(/"(.+?)"/g)) assert.equal(app({ values: {} }).runs(quoted), 'changePace', quoted);
  }
});

test('the speed of something real goes to Claude', () => {
  for (const words of ['how do I slow the motor down', 'how do I speed up the gear', 'how do I make the motor play slower', 'how do I change the speed of the motor', 'how do I change the motor speed', 'how do I change the rpm', 'how do I slow it down to 20 rpm']) assert.equal(answer(words, box, { playing: true }), null, words);
  const size = (id, label) => ({ ...box, params: { [id]: { value: 20, unit: '', label, source: 'said' } } });
  const step = { ...box, features: [...box.features, { ...body, id: 'dial', label: 'Speed dial' }] };
  for (const part of [size('speed', 'Speed'), size('rate', 'Motor speed'), size('fan_speed'), step]) {
    for (const words of ['how do I change the speed', 'how do I slow it down']) assert.equal(answer(words, part, { playing: true }), null, words);
  }
});

test('opening a project and turning the view stay as they are', () => {
  for (const part of [box, chest, fixedBox]) assert.match(answer('how do I open a project', part), /“Open a project”/);
  assert.match(answer('how do I turn it', fixedBox), /^Drag the model/);
  assert.equal(answer('how do I turn it', box), null);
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
  for (const words of ['how do I hide the handle', 'how do I delete the picture on the lid', 'how do I open a part', 'how do I show a part', 'how do I show the lid', 'where is the lid', 'how do I move the hinge pin', 'how do I open the vent hole', 'how do I rotate the vent hole', 'how do I slide the lid', 'how do I hide the lid and the knob']) assert.equal(answer(words, box), null, words);
  for (const words of ['how do I move the camera', 'how do I show a part', 'how do I open it']) assert.equal(answer(words, emptyPart()), null, words);
});

test('the buttons and lists that these answers name are on the page', () => {
  const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
  for (const name of ['Steps', 'Inside', 'Take apart', 'Play', 'Put it back']) assert.match(read('../index.html'), new RegExp(`>${name}\\b`), name);
  for (const name of ['Hide', 'Show', 'Remove']) assert.ok(read('../src/panel.js').includes(`'${name}'`), name);
  for (const name of ['Put together', 'Stop']) assert.ok(read('../src/app.js').includes(`'${name}'`), name);
});

// ---------- printing or saving one piece ----------

const motor = { id: 'motor', type: 'bought', part: 'stepper nema17', group: 'motor', at: [0, 0, 30], axis: '+Z' };
const driven = { ...partWith([body, { ...body, id: 'cover', group: 'top_lid' }, motor]), name: 'Drive' };
const onMotor = partWith([body, motor]);
const ONE = ['how do I print one piece', 'how do I save one piece', 'how can I 3D print a single piece', 'how do I export just one of the pieces', 'can I print one piece', 'how do I print only part of it', 'how do I print one piece by itself'];
const EACH = ['how do I print the pieces separately', 'how do I print all the pieces', 'how do I save the pieces', 'how do I save the pieces as separate files', 'how do I print the pieces one by one'];

test('how to print or save one piece is told with a piece that can be made, in words for a file of just that', () => {
  const say = (piece) => `Say "print the ${piece}", or "save the ${piece} as an STL".`;
  for (const [part, words, piece] of [
    ...ONE.flatMap((words) => [[box, words, 'lid'], [arm, words, 'swing arm'], [driven, words, 'top lid'], [onMotor, words, 'body']]),
    ...['how do I print only the lid', 'how do I save just the lid', 'how do I print the lid', 'how do I save the lid on its own', 'how do I save only the lid as an STL'].flatMap((words) => [[box, words, 'lid'], [driven, words, 'lid']]),
    [arm, 'how do I print only the stand', 'stand'],
    [driven, 'how do I print just the motor', 'top lid'],
  ]) {
    assert.equal(answer(words, part), say(piece), words);
    assert.deepEqual(pieceFileAsked(`print the ${piece}`, part), { piece, format: 'stl', toPrint: true });
    assert.deepEqual(pieceFileAsked(`save the ${piece} as an stl`, part), { piece, format: 'stl' });
    assert.equal(appWith({ part, pieces: 2 }).runs(words), 'howToSaid,sayAloud', words);
  }
  assert.equal(answer('how do I save just the lid as a STEP', box), 'Say "save the lid as a STEP".');
  assert.deepEqual(pieceFileAsked('save the lid as a step', box), { piece: 'lid', format: 'step' });
});

test('all pieces apart, a part of one piece and an empty page have their own answer', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(page.includes('>STL, pieces apart<'));
  assert.equal(fileAsked('print all the pieces'), 'pieces');
  for (const words of EACH) for (const part of [box, driven]) assert.equal(answer(words, part), 'Press Save at the top and then “STL, pieces apart”, or say "print all the pieces".', words);
  for (const words of [...ONE, ...EACH]) assert.equal(answer(words, block), 'The model is only one piece now: press Save at the top and then STL, or say "save it as an STL".', words);
  for (const words of [...ONE, ...EACH, 'how do I print only the lid', 'how do I save just the lid']) assert.equal(answer(words, emptyPart()), 'There is nothing to print or save yet.', words);
});

test('the whole model, a name that fits no piece or several, and a command stay as they were', () => {
  for (const part of [box, driven, block, emptyPart()]) {
    for (const words of ['how do I print it', 'how do I print the model', 'can I print this']) assert.equal(topic(words, part), 'print', words);
    for (const words of ['how do I save it', 'how do I save the part', 'how do I save the project', 'how do I save the animation']) assert.equal(topic(words, part), 'save', words);
  }
  for (const words of ['how do I print only the handle', 'how do I print the name on the lid', 'how do I print the vent hole', 'can I save the lid', 'can I print the lid', 'how do I print the lid in red']) assert.equal(topic(words, box), null, words);
  const doors = partWith([body, ...['left', 'right'].map((side) => ({ ...body, id: side, group: `${side}_door` }))]);
  assert.equal(topic('how do I print only the door', doors), null);
  assert.match(answer('how do I print only the left door', doors), /"print the left door"/);
  assert.notEqual(topic('how do I print one piece', partWith([body, { ...body, id: 'other', group: 'piece' }])), 'onePiece');
});

// ---------- taking a picture out ----------

const HOW_PICTURE = ['how do I delete a photo', 'how do I remove a picture', 'how do I get rid of an image', 'can I delete a photo', 'how do I take a photo out again', 'how do I remove the last picture', 'how do I delete the photo I just added', 'is there a way to remove pictures from the project', 'where is the remove picture button'];
const SAY_PICTURE = ['remove this picture', 'delete the photo', 'remove the last picture', 'can you delete that image', 'take the photo out', 'get rid of the wrong picture', 'please remove the photos'];
const ROW = 'ress the one to remove in the row of small pictures, and then “Remove this picture” under it.';

test('how to take a picture out goes by what is on screen, with and without kept pictures', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const START = '“Start camera” or “Use a photo” to see your pictures again, then p';
  for (const words of HOW_PICTURE) {
    for (const [now, wanted] of [
      [{ mode: 'idle' }, `Press ${START}${ROW}`],
      [{ mode: 'idle', filed: true }, `Press “Carry on with this part” to see your pictures again, then p${ROW}`],
      [{ mode: 'talk', back: 'Stop' }, `Press “Stop”, then ${START}${ROW}`],
      [{ mode: 'playing' }, `Press “Stop the example”, then ${START}${ROW}`],
      [{ mode: 'photo' }, `P${ROW}`],
      [{ mode: 'live', live: true }, `P${ROW}`],
      [{ mode: 'measure', removable: true }, 'Press “Remove this picture” under the picture.'],
      [{ mode: 'measure', removable: false }, `Press Cancel, then p${ROW}`],
    ]) {
      for (const part of [box, emptyPart()]) {
        const said = answer(words, part, { ...now, kept: 2 });
        assert.equal(said, wanted, words);
        for (const [, button] of said.matchAll(/“(.+?)”/g)) assert.ok(page.includes(`>${button}<`), button);
        assert.equal(answer(words, part, { ...now, kept: 0 }), 'No picture is kept now, so there is none to remove.', words);
      }
    }
  }
});

test('asked to remove a picture, the page tells how and removes nothing', () => {
  for (const words of [...HOW_PICTURE, ...SAY_PICTURE]) {
    for (const part of [box, emptyPart()]) {
      const app = appWith({ part, mode: 'photo', views: [{}] });
      assert.equal(app.runs(words), 'howToSaid,sayAloud', words);
      assert.equal(app.answers(words), `P${ROW}`, words);
      assert.match(appWith({ part, mode: 'photo' }).answers(words), /^No picture is kept/, words);
    }
  }
});

test('a picture on the part, or one that Claude asks about, is not taken for a kept one', () => {
  for (const name of ['picture', 'photo', 'image']) {
    const sized = partWith([body], { [name]: { value: 2, unit: 'mm', label: 'Width', source: 'said' } });
    for (const part of [partWith([body, { ...body, id: 'other', group: name }]), partWith([body, { ...body, id: 'other', label: name }]), sized]) {
      const app = appWith({ part, mode: 'photo', views: [{}] });
      assert.equal(app.runs(`remove this ${name}`), part === sized ? false : 'removeNamed', name); // a step of that name goes at once, as any other
      assert.equal(app.runs(`remove the last ${name}`), false, name);
    }
    assert.equal(appWith({ part: sized, views: [{}] }).answers(`how do I delete a ${name}`), null, name);
  }
  assert.equal(appWith({ part: box, views: [{}], asks: 'Should the picture on the lid go?' }).runs('remove the picture'), false);
  for (const words of ['remove the picture on the lid', 'remove the picture frame', 'delete the photo and make it wider']) assert.equal(appWith({ part: box, views: [{}] }).runs(words), false, words);
});

// ---------- resizing all of it ----------

const BIGGER = ['How do I make it bigger?', 'how do I scale it', 'how do I scale it up', 'how do I scale up the model', 'how do I make the whole thing bigger', 'how can I make the model a bit larger', 'how do I enlarge it', 'how do I make everything bigger', 'is there a way to make it bigger'];
const SMALLER = ['how do I make it smaller', 'how do I scale it down', 'how do I make the whole model smaller', 'how do I shrink it'];
const long = (value, unit = 'mm') => ({ ...partWith([{ ...body, shape: { kind: 'rect', w: '=length', h: 20 } }], { length: { value, unit, label: 'Overall length', source: 'said' } }), name: 'Tray' });

test('how to resize all of it is told in words that do it, that way round and in the unit on screen', () => {
  const say = (way, length) => `Say "make it a bit ${way}"${length ? `, or "make it ${length} long and keep the proportions"` : ''}.`;
  for (const [part, units, up, down] of [
    [long(120), 'mm', '200 mm', '100 mm'],
    [long(200), 'mm', '500 mm', '100 mm'],
    [long(300), 'mm', '500 mm', '200 mm'],
    [long(5, 'in'), 'in', '8 inches', '4 inches'],
    [long(120), 'in', '8 inches', '4 inches'],
    [long(15), 'mm', '200 mm', null],
    [block, 'mm', null, null], // its length is not known
  ]) {
    const app = appWith({ part, units });
    for (const [asked, way, length] of [[BIGGER, 'bigger', up], [SMALLER, 'smaller', down]]) {
      for (const words of asked) {
        const said = app.answers(words);
        assert.equal(said, say(way, length), words);
        for (const [, quoted] of said.matchAll(/"(.+?)"/g)) {
          const factor = wholeFactor(quoted, part) ?? wholeToSize(quoted, part, units)?.factor;
          assert.ok(way === 'bigger' ? factor > 1 : factor < 1, quoted);
        }
      }
    }
  }
  assert.equal(appWith({ part: long(120) }).answers('how do I make the tray bigger'), say('bigger', '200 mm'));
});

test('a part that cannot be scaled is sent to its sizes, and an empty page has nothing to resize', () => {
  for (const words of [...BIGGER, ...SMALLER]) {
    assert.equal(appWith({ part: long(120), example: true }).answers(words), 'Type over the numbers under Sizes.', words); // saying it may leave the example
    assert.equal(appWith({ part: emptyPart() }).answers(words), 'There is no model yet, so there is nothing to resize.', words);
  }
});

test('a piece, a step they clicked on, one size and a wish are not about all of it', () => {
  for (const words of ['how do I make the lid bigger', 'how do I scale the lid', 'how do I make the vent hole smaller', 'how do I make it wider', 'how do I scale it to 200 mm', 'can I make it bigger', 'how do I make it bigger and add a lid']) assert.equal(answer(words, box), null, words);
  assert.equal(topic('how do I make the lid bigger', emptyPart()), null);
  assert.equal(topic('how do I make the model bigger', partWith([body, { ...body, id: 'other', group: 'model' }])), null);
  assert.equal(appWith({ part: box, clicked: 'vent' }).answers('how do I make it bigger'), null);
  assert.equal(answer('how do I resize it', box), 'Type over the number under Sizes, or say it, as in "make the wall 3 mm".');
});
