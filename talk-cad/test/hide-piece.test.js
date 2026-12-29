// A whole piece is hidden and shown again by voice, without a request.
import assert from 'node:assert/strict';
import { appWith } from './commands.js';
import { bench, dimsAre, idle, openPage, speak, test, until, wait } from './page.js';

openPage();

const CASE = [
  { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 60, h: 40 } },
  { id: 'cover', type: 'extrude', group: 'top_lid', at: [0, 0, 30], depth: 4, shape: { kind: 'rect', w: 60, h: 40 } },
  { id: 'knob', type: 'cylinder', group: 'top_lid', at: [0, 0, 34], d: 10, h: 6 },
];
const wordsSent = () => bench.asked.filter((a) => /^NEW words:/m.test(a.prompt)).length;
const part = () => bench.page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('talk-cad')).part));
// Whether a sentence was shown since the last time, as a look at the camera picture may have replaced it already.
const said = (words) => until((want) => {
  const at = window.lines.findIndex((line) => line.startsWith(want));
  return at >= 0 && window.lines.splice(0, at + 1);
}, words);
const hiddenAre = (...ids) => until((want) => [...document.querySelectorAll('#steps li.off')].map((li) => li.dataset.step).join() === want, ids.join());
const WITH = ['60 mm', '40 mm', '40 mm'];
const WITHOUT = ['60 mm', '40 mm', '30 mm'];
let before;
let sent;

test('"hide the lid" hides all its steps, and one Undo brings them back', async () => {
  await bench.page.evaluate(() => {
    window.lines = [];
    new MutationObserver((changes) => window.lines.push(...changes.flatMap((c) => [...c.addedNodes].map((n) => n.textContent)))).observe(document.querySelector('#said'), { childList: true });
  });
  bench.answers = [[{ say: 'A case with a lid.' }, ...CASE.map((feature) => ({ feature }))]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a case with a lid.');
  await dimsAre(...WITH);
  await idle();
  [before, sent] = [await part(), wordsSent()];
  await speak('Hide the lid.');
  await said('The lid is hidden. Saved files leave it out');
  await hiddenAre('cover', 'knob');
  await dimsAre(...WITHOUT);
  await speak('Hide the lid');
  await said('The lid is already hidden.');
  await bench.page.click('#undo');
  await hiddenAre();
  await dimsAre(...WITH);
  assert.equal(await part(), before);
});

test('each way to show it gives the same part as before', async () => {
  for (const [words, answer] of [['Show the lid', 'The lid is back.'], ['Show the lid again.', 'The lid is back.'], ['Unhide the lid', 'The lid is back.'], ['Bring back the lid', 'The lid is back.'], ['Bring the lid back.', 'The lid is back.'], ['Show everything', 'Everything is back.'], ['Bring everything back', 'Everything is back.'], ['Bring back everything', 'Everything is back.']]) {
    await speak('Hide the lid');
    await hiddenAre('cover', 'knob');
    await speak(words);
    await said(answer);
    await hiddenAre();
    assert.equal(await part(), before);
  }
});

test('each other way to ask for all that is hidden brings it back at once, and one Undo hides it again', async () => {
  for (const words of ['Show me everything', 'Show all', 'Show all the pieces.', 'Show all pieces', 'Show me all the pieces', 'Unhide all', 'Unhide all the pieces', 'Show the hidden pieces']) {
    await speak('Hide the lid');
    await hiddenAre('cover', 'knob');
    await speak(words);
    await said('Everything is back.');
    await hiddenAre();
    assert.equal(await part(), before);
    await bench.page.click('#undo');
    await hiddenAre('cover', 'knob');
    await speak('Show the lid');
    await hiddenAre();
  }
  await speak('Show me the pieces');
  await until(() => document.querySelector('#apart').getAttribute('aria-pressed') === 'true');
  await speak('Put it together');
  await until(() => document.querySelector('#apart').getAttribute('aria-pressed') === 'false');
  assert.equal(wordsSent(), sent, 'none of it went to Claude');
});

test('a step goes by its own name, and only what is named comes back', async () => {
  await speak('Hide the knob');
  await hiddenAre('knob');
  await speak('Hide the body');
  await hiddenAre('body', 'knob');
  await speak('Show the lid');
  await hiddenAre('body');
  await speak('Show everything');
  await hiddenAre();
  assert.equal(await part(), before);
});

test('"show the back" turns the view, also while something is hidden', async () => {
  await speak('Hide the lid');
  await hiddenAre('cover', 'knob');
  await dimsAre(...WITHOUT);
  await wait(800); // until the view has come to rest around what is left
  await bench.page.evaluate(() => {
    window.placed = () => [...document.querySelectorAll('.dim')].map((d) => d.style.transform).join();
    window.was = window.placed();
  });
  await speak('Show the back');
  await until(() => window.placed() !== window.was);
  await hiddenAre('cover', 'knob');
  assert.equal(wordsSent(), sent, 'none of it went to Claude');
});

test('two pieces are hidden in one sentence, and one Undo brings both back', async () => {
  await speak('Show everything');
  await hiddenAre();
  await speak('Hide the body and the knob.');
  await said('The body and the knob are hidden. Saved files leave them out until you show them again.');
  await hiddenAre('body', 'knob');
  await bench.page.click('#undo');
  await hiddenAre();
  assert.equal(await part(), before);
  await speak('Hide the body and the knob.');
  await hiddenAre('body', 'knob');
  await speak('Show the body and the knob.');
  await said('The body and the knob are back.');
  await hiddenAre();
  assert.equal(wordsSent(), sent, 'none of it went to Claude');
  for (const words of ['Bring back the body and the knob.', 'Bring the body and the knob back.']) {
    await speak('Hide the body and the knob.');
    await hiddenAre('body', 'knob');
    await speak(words);
    await said('The body and the knob are back.');
    await hiddenAre();
  }
  assert.equal(wordsSent(), sent, 'none of this went to Claude either');
  await speak('Hide the lid and show me the back');
  await hiddenAre('cover', 'knob');
  assert.equal(wordsSent(), sent, 'and neither did this');
});

test('a name that fits nothing and "hide it" go to Claude, who knows what is hidden', async () => {
  for (const words of ['Hide the handle', 'Hide it']) {
    const from = wordsSent();
    bench.answers = [[{ say: 'Which one?' }]];
    await speak(words);
    await said('Which one?');
    await idle();
    assert.equal(wordsSent(), from + 1);
  }
  assert.match(bench.asked.findLast((a) => /^NEW words:/m.test(a.prompt)).prompt, /I hid the lid myself, which is these steps: "cover", "knob"/);
});

test('"bring back the lid" is done at once in a longer sentence, and goes to Claude when nothing of it is hidden', async () => {
  await speak('Show everything');
  await hiddenAre();
  await speak('Hide the lid');
  await hiddenAre('cover', 'knob');
  const from = wordsSent();
  bench.answers = [[{ say: 'It has a grip now.' }], [{ say: 'It is there already.' }]];
  await speak('Bring back the lid and make it nicer to hold');
  await said('The lid is back.');
  await hiddenAre();
  await said('It has a grip now.');
  await idle();
  assert.equal(wordsSent(), from + 1);
  assert.match(bench.asked.findLast((a) => /^NEW words:/m.test(a.prompt)).prompt, /NEW words:\n.*make it nicer to hold/);
  await speak('Bring back the lid');
  await said('It is there already.');
  await idle();
  assert.equal(wordsSent(), from + 2);
});

test('"show only the lid" leaves one of three pieces, and one Undo or "show everything" brings the others back', async () => {
  await speak('Show everything');
  await hiddenAre();
  bench.answers = [[{ say: 'A foot under it.' }, { feature: { id: 'foot', type: 'cylinder', group: 'foot', at: [0, 0, -5], d: 20, h: 5 } }]];
  await speak('Add a foot under it');
  await said('A foot under it.');
  await idle();
  const [three, from] = [await part(), wordsSent()];
  const ONLY = 'Only the lid is shown. Say "show everything" to bring the rest back. Saved files leave';
  await speak('Show only the lid');
  await said(ONLY);
  await hiddenAre('body', 'foot');
  await bench.page.click('#undo');
  await hiddenAre();
  assert.equal(await part(), three);
  await speak('Hide the knob');
  await hiddenAre('knob');
  await speak('Hide everything except the lid');
  await said(ONLY);
  await hiddenAre('body', 'foot');
  await bench.page.click('#undo');
  await hiddenAre('knob');
  await speak('Show the lid');
  await hiddenAre();
  await speak('Hide everything else');
  await said(ONLY);
  await hiddenAre('body', 'foot');
  await speak('Show everything');
  await said('Everything is back.');
  await hiddenAre();
  assert.equal(await part(), three);
  for (const asked of [['Hide all but the lid'], ['Isolate the lid'], ['Zoom in on the lid', 'Hide the others']]) {
    for (const words of asked) await speak(words);
    await said(ONLY);
    await hiddenAre('body', 'foot');
    await speak('Show everything');
    await said('Everything is back.');
    await hiddenAre();
    assert.equal(await part(), three);
  }
  assert.equal(wordsSent(), from, 'none of it went to Claude');

  bench.answers = [[{ say: 'Which back?' }]];
  await speak('Show only the back');
  await said('Which back?');
  await idle();
  await hiddenAre();
  assert.equal(wordsSent(), from + 1);
  assert.match(bench.asked.findLast((a) => /^NEW words:/m.test(a.prompt)).prompt, /I hid everything except the lid myself, which is these steps: "body", "foot"/);
});

test('the ways to show one piece alone need a piece that is known, and "hide the rest" may be about a rest', () => {
  const [base, top] = [{ ...CASE[0], group: 'base' }, { ...CASE[1], group: 'lid' }];
  const having = (features, lastNamed) => appWith({ part: { name: 'Phone rest', params: [], joints: [], features }, pieces: features.length, lastNamed });
  const OTHERS = ['Hide everything else', 'Hide all the other pieces', 'Hide the other pieces.', 'Hide the others', 'Hide all the others', 'Okay, hide the rest please'];
  const { runs, splits } = having([base, top], 'lid');
  for (const words of ['Hide all but the lid.', 'hide all except the lid', 'hide all, except for the lid', 'Isolate the lid', 'yeah, isolate the lid', ...OTHERS]) assert.equal(runs(words), 'showAlone', words);
  assert.deepEqual(splits('Hide the others and zoom in'), ['hide the others', 'zoom in']);
  for (const words of ['hide all but the handle', 'isolate the handle', 'isolate the lid and the base', 'hide the rest of the lid']) assert.equal(runs(words), false, words);
  for (const [features, last] of [[[base, top]], [[base, { ...top, off: true }], 'lid']]) {
    for (const words of OTHERS) assert.equal(having(features, last).runs(words), false, `${words}, last named: ${last}`);
  }
  for (const group of ['rest', 'arm_rest']) assert.equal(having([base, top, { ...top, id: 'pad', group }], 'lid').runs('Hide the rest'), 'hideSteps', group);
  assert.equal(having([base, top, { ...top, id: 'arm_rest', group: undefined }], 'lid').runs('Hide the rest'), false, 'Claude knows the arm rest');
  assert.equal(having([base, top, { ...top, id: 'pad', group: 'other' }], 'lid').runs('Hide the other'), 'hideSteps');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
