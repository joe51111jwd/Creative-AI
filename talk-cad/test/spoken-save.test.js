// Saving a file in words, with the Save menu closed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, dimsAre, idle, openPage, roomFor, speak, steadyCamera, test, text, until, wait } from './page.js';
import { howToAsked, howToSaid } from '../src/how-to.js';
import { emptyPart, fileAsked, fileNamed, fileRefused, filesAsked, pieceFileAsked, plainWords, printAsked, withoutStart } from '../src/model.js';

openPage(steadyCamera);

const block = [{ say: 'A block.' }, { rename: 'Block' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 20 } } }];
const sizes = { long: ['Block length', 60], wide: ['Block width', 20], thick: ['Wall thickness', 10] };
const sized = (guessed) => Object.entries(sizes).map(([param, [label, value]]) => ({ param, label, value, unit: 'mm', source: guessed.includes(param) ? 'guess' : 'said' }));
const sizedBlock = (guessed) => [{ say: 'A block.' }, { rename: 'Block' }, ...sized(guessed), { feature: { id: 'body', type: 'extrude', depth: 'thick', shape: { kind: 'rect', w: 'long', h: 'wide' } } }];
const said = (want) => until((t) => document.querySelector('#said').textContent === t, want).catch(async () => assert.equal(await text('#said'), want));
// How saving went. Not from #said, where Claude's own look at the model may answer meanwhile.
const result = (want) => until((t) => document.querySelector('#save-result').textContent === t, want).catch(async () => assert.equal(await bench.page.locator('#save-result').textContent(), want));
const sentAsNew = (words) => bench.asked.some((a) => a.prompt.split('NEW words:\n')[1]?.split('\n').includes(words));
// Waits for these very words: 'Nothing new.' may be the answer to a look.
async function sent(words) {
  for (let i = 0; i < 90 && !sentAsNew(words); i++) await wait(100);
  assert.ok(sentAsNew(words), words);
  await idle();
}
// The rough shape is followed by a request for the details, and until then a saved file says so.
async function detailed() {
  await idle(); // the page shows the tag only once the rough shape is done
  await until(() => document.querySelector('#rough-tag').hidden);
}
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}

const plain = (words) => withoutStart(plainWords(words));

test('a 3MF is asked for by voice like any other kind of file, for all of it or one piece', () => {
  const part = { ...emptyPart(), features: [{ id: 'box', type: 'extrude' }, { id: 'top', type: 'extrude', group: 'lid' }] };
  const whole = ['save it as a 3MF', 'Save it as three mf.', 'export it as a 3 m f file', 'save a 3MF of it', 'I want a 3MF of the part', 'make a 3MF', 'save each piece as a 3MF', 'save the pieces side by side as a 3MF'];
  const toPrint = ['print it as a 3MF', 'print all the pieces as a 3MF'];
  for (const words of [...whole, ...toPrint]) {
    assert.equal(fileAsked(plain(words)), '3mf', words);
    assert.equal(printAsked(plain(words)), toPrint.includes(words), words);
    assert.equal(fileRefused(plain(words)), null, words);
  }
  assert.equal(fileNamed(plain('the 3MF')), '3mf');
  assert.deepEqual(filesAsked(plain('save it as 3MF and STEP')), ['3mf', 'step']);
  assert.deepEqual(filesAsked(plain('save it as STEP 3MF and GLB')), ['step', '3mf', 'glb']);
  const piece = (words) => pieceFileAsked(plain(words), part, words);
  assert.deepEqual(piece('Save the lid as a 3MF'), { piece: 'lid', format: '3mf' });
  assert.deepEqual(piece('Print the lid as a 3MF'), { piece: 'lid', format: '3mf', toPrint: true });
  assert.deepEqual(piece('Print the lid as an STL'), { piece: 'lid', format: 'stl', toPrint: true });
  assert.deepEqual(piece('Print the lid'), { piece: 'lid', format: 'stl', toPrint: true });
  assert.equal(fileAsked('print it'), 'stl');
  assert.equal(fileAsked('print it as an stl'), 'stl');
  assert.equal(fileAsked('print each piece'), 'pieces');
  for (const words of ['print it as a step', 'print the name on the lid as a 3MF', 'save it as a 3MF and make it wider']) {
    assert.equal(fileAsked(plain(words), part), null, words);
    assert.equal(piece(words), null, words);
  }
  assert.match(fileRefused('save it as an obj'), /^I cannot make an OBJ\..*3MF/);
  assert.match(fileRefused('save it as a pdf'), /STEP, STL, 3MF, GLB or a project/);
});

test('"how do I save a 3MF" tells where to press', () => {
  const answer = (words) => howToSaid(howToAsked(plainWords(words), emptyPart()), { empty: false });
  assert.equal(answer('How do I save a 3MF?'), 'Press Save at the top, or say "save it as a 3MF".');
  assert.equal(answer('How do I print it as a 3MF?'), 'Press Save at the top and then 3MF, or say "print it as a 3MF".');
  assert.equal(answer('How do I print it?'), 'Press Save at the top and then STL, or say "print it".');
});

test('typing "save it as an STL" saves the model on screen and asks Claude nothing', async () => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  const saved = bench.page.waitForEvent('download');
  await type('save it as an STL');
  const file = await saved;
  assert.equal(file.suggestedFilename(), 'shelf-bracket.stl');
  const data = readFileSync(await file.path());
  assert.equal(data.length, 84 + 50 * data.readUInt32LE(80));
  await said(`Saved shelf-bracket.stl.${roomFor(60, 40, 35)} Bottom holes from front edge and back hole height are still guesses.`);
  assert.equal(await bench.page.locator('#save-result').textContent(), `Saved shelf-bracket.stl.${roomFor(60, 40, 35)} Bottom holes from front edge and back hole height are still guesses.`);
  await type('Save it.');
  await said('Say which: STEP, STL, 3MF, GLB or project.');
  let files = 0;
  const count = () => files++;
  bench.page.on('download', count);
  await type('save the pieces side by side');
  await said('It is one piece, so save it as an STL.');
  await wait(2700); // longer than the page waits before it sends words
  bench.page.off('download', count);
  assert.equal(files, 0);
  assert.equal(bench.asked.length, 0);
});

test('"save it as STL and STEP" saves both files and names them in one sentence', async () => {
  const files = [];
  const count = (file) => files.push(file.suggestedFilename());
  bench.page.on('download', count);
  const guesses = 'Bottom holes from front edge and back hole height are still guesses.';
  await type('save it as STL and STEP');
  await said(`Saved shelf-bracket.stl and shelf-bracket.step.${roomFor(60, 40, 35, 'shelf-bracket.stl')} ${guesses}`);
  await wait(500); // for one too many
  assert.deepEqual(files.splice(0), ['shelf-bracket.stl', 'shelf-bracket.step']);
  await type('save the pieces side by side, the project and the STL');
  await said(`Saved shelf-bracket.json and shelf-bracket.stl.${roomFor(60, 40, 35, 'shelf-bracket.stl')} It is one piece, so save it as an STL. ${guesses}`);
  await wait(2700); // longer than the page waits before it sends words
  assert.deepEqual(files, ['shelf-bracket.json', 'shelf-bracket.stl']);
  bench.page.off('download', count);
  assert.equal(bench.asked.length, 0);
});

test('when one of two files fails, the sentence names the one that was saved and the one that was not', async () => {
  await bench.page.evaluate(() => {
    const make = URL.createObjectURL;
    let made = 0;
    URL.createObjectURL = (data) => {
      if (made++) return make.call(URL, data);
      throw new Error('the disk is full');
    };
  });
  const saved = bench.page.waitForEvent('download');
  await type('save both the STEP and the project');
  assert.equal((await saved).suggestedFilename(), 'shelf-bracket.json');
  await said('Saved shelf-bracket.json, but could not save the STEP: the disk is full.');
  assert.equal(bench.asked.length, 0);
});

test('a kind of file alone answers which one to save, and leaves the example on screen', async () => {
  const saved = bench.page.waitForEvent('download');
  await type('Save it');
  await said('Say which: STEP, STL, 3MF, GLB or project.');
  await type('STL');
  assert.equal((await saved).suggestedFilename(), 'shelf-bracket.stl');
  await said(`Saved shelf-bracket.stl.${roomFor(60, 40, 35)} Bottom holes from front edge and back hole height are still guesses.`);
  await wait(2700);
  assert.equal(bench.asked.length, 0);
});

test('"save my work" saves the project file, and "save everything" asks which kind', async () => {
  const saves = async (words, name) => {
    const saved = bench.page.waitForEvent('download');
    await type(words);
    assert.equal((await saved).suggestedFilename(), name);
  };
  await saves('save my work', 'shelf-bracket.json');
  await said('Saved shelf-bracket.json.');
  for (const words of ['save the design', 'save my design', 'save this design', 'save all of it', 'save the whole thing', 'save everything']) {
    await type('zoom in'); // so that the question before is over
    await type(words);
    await said('Say which: STEP, STL, 3MF, GLB or project.');
  }
  await saves('STL', 'shelf-bracket.stl');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, 0);
});

test('a kind of file that cannot be made is answered at once, and then a kind alone saves it', async () => {
  await type('save a picture of it');
  await said('I cannot save a picture. I can save STEP, STL, 3MF, GLB or a project.');
  await type('save it as an OBJ');
  await said('I cannot make an OBJ. Say "save it as an STL" or "save it as a 3MF" for 3D printing.');
  const saved = bench.page.waitForEvent('download');
  await type('STL');
  assert.equal((await saved).suggestedFilename(), 'shelf-bracket.stl');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, 0);
});

test('"save the file as STEP" saves it, and "save it to my computer" asks which kind', async () => {
  const saved = bench.page.waitForEvent('download');
  await type('save the file as STEP');
  assert.equal((await saved).suggestedFilename(), 'shelf-bracket.step');
  await said('Saved shelf-bracket.step. Bottom holes from front edge and back hole height are still guesses.');
  await type('save it to my computer');
  await said('Say which: STEP, STL, 3MF, GLB or project.');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, 0);
});

test('what the file is for says which kind to save, at once or as the answer to which one', async () => {
  for (const [words, name, room] of [['save it for 3D printing', 'shelf-bracket.stl', roomFor(60, 40, 35)], ['for Fusion', 'shelf-bracket.step', '']]) {
    if (words.startsWith('for')) {
      await type('Save it');
      await said('Say which: STEP, STL, 3MF, GLB or project.');
    }
    const saved = bench.page.waitForEvent('download');
    await type(words);
    assert.equal((await saved).suggestedFilename(), name);
    await said(`Saved ${name}.${room} Bottom holes from front edge and back hole height are still guesses.`);
  }
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, 0);
});

test('"print it" saves the STL and says where to open it', async () => {
  const saved = bench.page.waitForEvent('download');
  await type('print it');
  assert.equal((await saved).suggestedFilename(), 'shelf-bracket.stl');
  await said(`Saved shelf-bracket.stl.${roomFor(60, 40, 35)} To print it, open this file in your printer's own program. Bottom holes from front edge and back hole height are still guesses.`);
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, 0);
});

test('"save the animation" makes no film of a part that cannot move', async () => {
  let files = 0;
  const count = () => files++;
  bench.page.on('download', count);
  await type('save the animation');
  await said('No piece of it can move, so there is no film to save.');
  assert.equal(await bench.page.locator('[data-save=film]').isDisabled(), false);
  assert.equal(files, 0);
  bench.page.off('download', count);
});

test('"save the animation" makes one film, and says how far it is until something else is said', async () => {
  const { page } = bench;
  const plate = (id, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w: 60, h: 40 }, ...more });
  const part = {
    name: 'Pencil box',
    named: true,
    params: {},
    features: [plate('box', 20), plate('lid', 6, { group: 'lid', at: [0, 0, 20] })],
    joints: [{ id: 'hinge', group: 'lid', type: 'hinge', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 0 }],
  };
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await dimsAre('60 mm', '40 mm', '26 mm');
  const files = [];
  const count = (file) => files.push(file.suggestedFilename());
  page.on('download', count);
  await type('save the animation');
  await page.waitForFunction(() => /^Making the film: [1-9]\d*%$/.test(document.querySelector('#said').textContent), null, { timeout: 40000 });
  await type('save it as a video');
  await said('The film is already being made.');
  const share = await page.locator('#save-result').textContent();
  await until((t) => document.querySelector('#save-result').textContent !== t, share);
  assert.equal(await text('#said'), 'The film is already being made.', 'the progress covered a newer sentence');
  await page.waitForFunction(() => /^Saved pencil-box\.(mp4|webm)\./.test(document.querySelector('#said').textContent), null, { timeout: 60000 });
  assert.equal(files.length, 1);
  assert.match(files[0], /^pencil-box\.(mp4|webm)$/);
  assert.doesNotMatch(await page.locator('#log').textContent(), /%/);
  assert.equal(bench.asked.length, 0);
  page.off('download', count);
});

test('a bare kind of file answers "Say which", and without that question goes to Claude', async () => {
  const saves = async (words, name, room = '') => {
    const saved = bench.page.waitForEvent('download');
    await type(words);
    assert.equal((await saved).suggestedFilename(), name);
    await said(`Saved ${name}.${room}`);
  };
  await type('save it');
  await said('Say which: STEP, STL, 3MF, GLB or project.');
  await saves('STL', 'pencil-box.stl', roomFor(60, 40, 26));
  await type('save it');
  await said('Say which: STEP, STL, 3MF, GLB or project.');
  await saves('the project file', 'pencil-box.json');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, 0);
  let files = 0;
  const count = () => files++;
  bench.page.on('download', count);
  await type('save it');
  await said('Say which: STEP, STL, 3MF, GLB or project.');
  await type('zoom in'); // something else, so the question is over
  await type('Step');
  await sent('Step');
  bench.page.off('download', count);
  assert.equal(files, 0);
});

test('with an empty model there is nothing to save', async () => {
  await bench.page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  await type('save the project');
  await said('There is nothing to save yet.');
  await type('zoom in');
  await type('save it as an OBJ');
  await said('There is nothing to save yet.');
});

test('a file is saved during a recording, and "stop and save" still ends the recording', async () => {
  const { page } = bench;
  await page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  bench.answers = [block];
  await speak('It is a small flat block.');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await idle();
  const saved = page.waitForEvent('download');
  await speak('Save the project');
  assert.equal((await saved).suggestedFilename(), 'block.json');
  assert.equal(await page.locator('#stage').getAttribute('data-mode'), 'live');

  await detailed();
  const all = Object.keys(sizes);
  let look = 0;
  for (const [guessed, words, want] of [
    [all, 'Save it as an STL', `Saved block.stl.${roomFor(60, 20, 10)} Block length, block width and 1 other are still guesses.`],
    [all, 'Save it as a project', 'Saved block.json.'],
    [['thick'], 'Export the STEP file', 'Saved block.step. Wall thickness is still a guess.'],
    [[], 'Save the STL', `Saved block.stl.${roomFor(60, 20, 10)}`],
  ]) {
    bench.answers = [sizedBlock(guessed)];
    const again = `Here is look ${++look} at the block.`;
    await speak(again);
    await sent(again);
    await until((n) => document.querySelectorAll('#sizes label').length === 3 && (document.querySelector('#save-note').hidden ? 0 : document.querySelector('#save-note').textContent.split(',').length) === n, guessed.length);
    await idle();
    await speak(words);
    await result(want);
  }

  const answered = page.waitForEvent('download');
  await speak('Save it');
  await said('Say which: STEP, STL, 3MF, GLB or project.');
  await speak('um'); // still thinking
  await speak('the STL');
  assert.equal((await answered).suggestedFilename(), 'block.stl');
  await said(`Saved block.stl.${roomFor(60, 20, 10)}`);
  let files = 0;
  page.on('download', () => files++);
  await speak('step'); // nothing is asked any more, so it is about the part
  await sent('step');
  await speak('Save it');
  await said('Say which: STEP, STL, 3MF, GLB or project.');
  await speak('zoom in');
  await speak('the project');
  await sent('the project');
  assert.equal(files, 0);
  await speak('stop and save');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.equal(files, 0);
  assert.ok(sentAsNew('It is a small flat block.'));
  for (const words of ['Save the project', 'Save it', 'the STL', 'stop and save']) assert.ok(!sentAsNew(words), words);
});

test('a part made from words alone is saved without a word about guesses', async () => {
  await bench.page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  bench.answers = [sizedBlock(['thick'])];
  await type('there is a small flat block');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await detailed();
  await idle();
  await type('save it as an STL');
  await result(`Saved block.stl.${roomFor(60, 20, 10)}`);
});

test('a part with two pieces is saved with the pieces side by side, also to print it, and as a GLB or one STL', async () => {
  const { page } = bench;
  await page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  bench.answers = [[...block, { feature: { id: 'lid', type: 'extrude', depth: 4, shape: { kind: 'rect', w: 60, h: 20 }, at: [0, 0, 20], group: 'lid' } }]];
  const before = bench.asked.length;
  await type('A block with a loose lid above it.');
  await until(() => !document.querySelector('[data-save=pieces]').hidden);
  for (let i = 0; i < 90 && bench.asked.length < before + 2; i++) await wait(100); // the tag of the rough shape comes a moment after the shape
  await detailed();
  // The lid hangs in the air, so the design is checked by itself, once.
  const checks = () => bench.asked.slice(before).filter((a) => /They asked you to check the design/.test(a.prompt)).length;
  for (let i = 0; i < 90 && !checks(); i++) await wait(100);
  assert.equal(checks(), 1);
  assert.equal(bench.asked.length, before + 3);
  await idle();
  const asked = bench.asked.length;
  await type('Save the lid');
  await said('Say which: STEP, STL, 3MF or GLB.');
  const together = ` The pieces are side by side in one file.${roomFor(60, 45, 10)}`;
  for (const [words, name, more] of [
    ['Save the pieces side by side', 'block-pieces.stl', together],
    ['Save it as a GLB', 'block.glb', ''],
    ['Save it as a 3MF', 'block.3mf', ''],
    ['save each piece as an STL', 'block-pieces.stl', together],
    ['save each piece as a 3MF', 'block.3mf', ''],
    ['print it as a 3MF', 'block.3mf', " To print it, open this file in your printer's own program."],
    ['print the lid as a 3MF', 'block-lid.3mf', ", with only the lid. To print it, open this file in your printer's own program."],
    ['print all the pieces', 'block-pieces.stl', `${together} To print it, open this file in your printer's own program.`],
  ]) {
    const saved = page.waitForEvent('download');
    await type(words);
    assert.equal((await saved).suggestedFilename(), name);
    await result(more.startsWith(',') ? `Saved ${name}${more}` : `Saved ${name}.${more}`);
  }
  for (const [words, name, want] of [
    ['print it', 'block-pieces.stl', `Saved block-pieces.stl.${together} To print it, open this file in your printer's own program.`],
    ['Save it as an STL', 'block.stl', `Saved block.stl.${roomFor(60, 20, 24)} A piece hangs in the air, so check it before you print.`],
  ]) {
    const saved = page.waitForEvent('download');
    await type(words);
    assert.equal((await saved).suggestedFilename(), name);
    await result(want);
  }
  const saved = page.waitForEvent('download');
  await type('print the lid');
  const file = await saved;
  assert.equal(file.suggestedFilename(), 'block-lid.stl');
  await result(`Saved block-lid.stl, with only the lid.${roomFor(60, 20, 4)} To print it, open this file in your printer's own program.`);
  const data = readFileSync(await file.path());
  const heights = Array.from({ length: data.readUInt32LE(80) }, (_, i) => [20, 32, 44].map((at) => data.readFloatLE(84 + 50 * i + at))).flat();
  assert.ok(Math.abs(Math.max(...heights) - Math.min(...heights) - 4) < 0.01, 'only the lid, which is 4 mm thick');
  await wait(2700); // longer than the page waits before it sends words
  assert.ok(!bench.asked.slice(asked).some(({ prompt }) => prompt.includes('NEW words:\n'))); // the page may look over the design by itself meanwhile
});

test('"print the lid" lays an open lid flat, and "save the lid as an STL" keeps it as it is on screen', async () => {
  const { page } = bench;
  const plate = (id, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w: 60, h: 40 }, ...more });
  const part = {
    name: 'Box',
    named: true,
    params: {},
    features: [plate('body', 30), plate('lid', 4, { group: 'lid', at: [0, 0, 30] })],
    joints: [{ id: 'hinge', group: 'lid', type: 'hinge', axis: '-X', at: [0, 20, 30], min: 0, max: 110, now: 45 }],
  };
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await until(() => document.querySelector('#part-name').value === 'Box' && !document.querySelector('[data-save=pieces]').hidden);
  const boxAfter = async (words, want) => {
    const saved = page.waitForEvent('download');
    await type(words);
    const file = await saved;
    assert.equal(file.suggestedFilename(), 'box-lid.stl');
    await result(want);
    const data = readFileSync(await file.path());
    const along = (k) => Array.from({ length: data.readUInt32LE(80) }, (_, i) => [12, 24, 36].map((at) => data.readFloatLE(84 + 50 * i + at + 4 * k))).flat();
    return [0, 1, 2].map((k) => [Math.min(...along(k)), Math.max(...along(k))].map((v) => +v.toFixed(2) + 0));
  };
  const flat = await boxAfter('print the lid', `Saved box-lid.stl, with only the lid.${roomFor(60, 40, 4)} To print it, open this file in your printer's own program.`);
  assert.deepEqual(flat, [[-30, 30], [-20, 20], [0, 4]]);
  const [, , [low, high]] = await boxAfter('save the lid as an STL', `Saved box-lid.stl, with only the lid.${roomFor(60, 31.1, 31.1)}`);
  assert.ok(low > 29 && high - low > 30, `the lid stands open from ${low} to ${high}`);
});

test('"rename it to phone stand" names the part at once, so the file saved right after has that name', async () => {
  const { page } = bench;
  await page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  bench.answers = [block];
  await type('there is a small flat block');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await idle();
  await type('rename it to phone stand');
  assert.equal(await page.inputValue('#part-name'), 'Phone stand');
  await said('The part is called Phone stand.');
  const saved = page.waitForEvent('download');
  await type('save it as an STL');
  assert.equal((await saved).suggestedFilename(), 'phone-stand.stl');
  await page.click('#undo');
  assert.equal(await page.inputValue('#part-name'), 'Block');
  await wait(2700); // longer than the page waits before it sends words
  assert.ok(!sentAsNew('rename it to phone stand')); // the words are in every prompt, as an example of what the app does by itself
});

test('"save it as phone stand" names the part and asks which file, and the answer saves it under that name', async () => {
  const { page } = bench;
  assert.equal(await page.inputValue('#part-name'), 'Block');
  await type('save it as phone stand');
  assert.equal(await page.inputValue('#part-name'), 'Phone stand');
  await said('Named it Phone stand. Say which: STEP, STL, 3MF, GLB or project.');
  const saved = page.waitForEvent('download');
  await type('STL');
  assert.equal((await saved).suggestedFilename(), 'phone-stand.stl');
  await wait(2700); // longer than the page waits before it sends words
  assert.ok(!sentAsNew('save it as phone stand'));
});

test('without a part of their own, "save it as phone stand" names nothing', async () => {
  const { page } = bench;
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await until(() => document.querySelector('#part-name').value === 'Shelf bracket' && document.querySelectorAll('#steps li').length > 0);
  await type('save it as phone stand');
  await said('There is nothing to save yet.');
  assert.notEqual(await page.inputValue('#part-name'), 'Phone stand');
});
