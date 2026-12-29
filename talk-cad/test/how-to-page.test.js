// Asking the page how to use it: the answer is there at once, Claude is not asked, and the example stays.
import assert from 'node:assert/strict';
import { bench, dimsAre, openPage, test, text, until } from './page.js';

openPage();

const LID = [
  { say: 'A box with a lid.' },
  { feature: { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 60, h: 40 } } },
  { feature: { id: 'cover', type: 'extrude', group: 'lid', at: [0, 0, 30], depth: 4, shape: { kind: 'rect', w: 60, h: 40 } } },
];
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
const says = (start) => until((want) => document.querySelector('#said').textContent.startsWith(want), start);

const ANSWERS = {
  'Press Save at the top, or say': ['How do I save this?', 'can I download it', 'where is the save button'],
  'Press Save at the top and then STL': ['how do I print it', 'can I 3D print this', 'where do I print the model'],
  'Press Undo at the top': ['how do I undo', 'can I undo that', 'where is the undo button'],
  'Press Redo at the top': ['how do I redo', 'where is the redo button'],
  'Type over the name at the top': ['how do I rename it', 'where do I change the name'],
  'Press New part at the top': ['how do I start a new part', 'can I start over', 'where is the new part button'],
  'Press “Open a project”': ['how do I open an earlier part', 'can I open a project', 'where are my old projects'],
  'Type over the number under Sizes': ['how do I change a size', 'can I change the size', 'where do I edit the dimensions'],
  'Drag the model': ['how do I turn the model', 'can I rotate it', 'how can I see it from the other side'],
  'Open Steps beside the model and press Hide': ['how do I hide a piece', 'how do I hide the back hole'],
  'Open Steps beside the model and press Remove': ['how do I delete something', 'where is the remove button'],
  'Press Inside under the model': ['how do I look inside'],
  'The model is only one piece now': ['how do I take it apart', 'how do I see the pieces'],
  'Say how far and which way': ['how do I move a piece'],
  'Nothing on this model moves': ['how do I play it'],
  'Press Mic beside the box': ['how do I turn the mic on', 'can I turn the mic off', 'where is the mic button'],
  'Press “Use a photo” in the box “Model from video”': ['how do I add a photo'],
  'Measuring needs a picture': ['how do I measure it'],
  'Press the mm button above the model': ['how do I change the units'],
};

test('each question gets its answer on the page, without Claude and with the example still there', async () => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  for (const [start, asked] of Object.entries(ANSWERS)) {
    for (const words of asked) {
      await bench.page.evaluate(() => (document.querySelector('#said').textContent = ''));
      await type(words);
      await says(start);
    }
  }
  await bench.page.waitForTimeout(300); // a request would go out after 100 ms
  assert.equal(bench.asked.length + bench.quick.length, 0);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), true);
});

test('"turn on the camera" and "add a photo" tell where to press, without Claude', async () => {
  for (const [words, start] of [['turn on the camera', 'Press “Start camera” in the box “Model from video”'], ['turn off the camera', 'The camera is off already.'], ['add a photo', 'Press “Use a photo” in the box “Model from video”']]) {
    await type(words);
    await says(start);
  }
  await bench.page.waitForTimeout(300); // a request would go out after 100 ms
  assert.equal(bench.asked.length + bench.quick.length, 0);
  assert.equal(await bench.page.locator('#stage').getAttribute('data-mode'), 'idle');
});

test('asking where the file is names the last one saved, without Claude', async () => {
  await type('where is my file');
  await says('No file has been saved yet');
  const saved = bench.page.waitForEvent('download');
  await type('save it as an STL');
  const name = (await saved).suggestedFilename();
  await says(`Saved ${name}`);
  await type('where did you save it');
  await says(`${name} is in your browser's downloads folder`);
  await bench.page.waitForTimeout(300); // a request would go out after 100 ms
  assert.equal(bench.asked.length + bench.quick.length, 0);
});

test('asking where the recordings are names their folder, without Claude', async () => {
  await type('where are my recordings');
  await says('They are listed on this page under Recordings');
  assert.ok((await text('#said')).endsWith(`The files are in ${process.env.TALK_CAD_RECORDINGS}.`));
  await type('how do I stop recording');
  await says('Nothing is being recorded now.');
  await bench.page.waitForTimeout(300); // a request would go out after 100 ms
  assert.equal(bench.asked.length + bench.quick.length, 0);
});

test('questions about the part still go to Claude', async () => {
  bench.answers.push(LID);
  await type('a box with a lid');
  await dimsAre('60 mm', '40 mm', '34 mm');
  bench.checks = [];
  await type('how do I take it apart');
  await says('Press Take apart under the model');
  for (const words of ['how do I make the lid thinner', 'how do I take the lid off', 'can I make it wider']) {
    bench.answers.push([{ say: `Answer to: ${words}` }]);
    await type(words);
    await says(`Answer to: ${words}`);
    assert.ok(bench.asked.some(({ prompt }) => prompt.includes(words)), words);
  }
});

test('without a model there is nothing to save yet', async () => {
  await type('new part');
  await until(() => !document.querySelector('#steps li'));
  await type('how do I save this');
  await says('There is nothing to save yet.');
  assert.equal(await text('#said'), 'There is nothing to save yet.');
});
