// A change that Claude has to make and a file in one sentence: Claude gets the change, and the file comes after it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, dimsAre, gate, idle, openPage, roomFor, test, text, until, wait } from './page.js';

openPage();

const box = (id, w, h, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more } });
const slot = (id, x) => box(id, 4, 10, 'thick', { op: 'cut', at: [x, 0, 0] });
const part = {
  name: 'Lid',
  named: true,
  params: { thick: { value: 3, unit: 'mm', label: 'Wall thickness', source: 'said' } },
  features: [box('body', 60, 20, 'thick').feature],
};
const files = [];
const news = (words) => bench.asked.filter((a) => a.prompt.split('NEW words:\n')[1]?.startsWith(`${words}\n`));
const said = (want) => until((t) => document.querySelector('#said').textContent === t, want).catch(async () => assert.equal(await text('#said'), want));
const stepsAre = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}
async function sent(words) {
  for (let i = 0; i < 90 && !news(words).length; i++) await wait(100);
  assert.equal(news(words).length, 1, words);
}
async function saved(count) {
  for (let i = 0; i < 90 && files.length < count; i++) await wait(100);
  await wait(500); // for one too many
  assert.equal(files.length, count);
  return files.at(-1);
}
async function heightOf(file) {
  const data = readFileSync(await file.path());
  const heights = [];
  for (let at = 84; at < data.length; at += 50) for (const corner of [12, 24, 36]) heights.push(data.readFloatLE(at + corner + 8));
  return Math.max(...heights) - Math.min(...heights);
}
const triangles = async (file) => readFileSync(await file.path()).readUInt32LE(80);

test('the file is saved once the slot is built, and Claude is sent only the change', async () => {
  bench.page.on('download', (file) => files.push(file));
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await dimsAre('60 mm', '20 mm', '3 mm');
  const answer = gate();
  bench.answers = [[{ wait: answer.opened }, { say: 'A slot.' }, slot('slot', 0)]];
  await type('add a slot in the lid and save it as an STL');
  await said('I will save it after this.');
  await sent('add a slot in the lid');
  assert.ok(!bench.asked.some((a) => /save it as/.test(a.prompt)));
  assert.equal(files.length, 0);
  answer.open();
  const file = await saved(1);
  assert.equal(file.suggestedFilename(), 'lid.stl');
  assert.ok((await triangles(file)) > 12, 'the slot is not in the file');
  await idle();
});

test('two kinds of file after a change are both saved once it is built, with one sentence', async () => {
  const before = files.length;
  bench.answers = [[box('body', 60, 20, 'thick')]];
  await type('give the lid a nicer shape and save it as STL and STEP');
  await sent('give the lid a nicer shape');
  await saved(before + 2);
  assert.deepEqual(files.splice(before).map((file) => file.suggestedFilename()), ['lid.stl', 'lid.step']);
  await said(`Saved lid.stl and lid.step.${roomFor(60, 20, 3, 'lid.stl')}`);
  await idle();
});

test('"never mind" before the answer cancels the file too', async () => {
  const answer = gate();
  bench.answers = [[{ wait: answer.opened }, slot('second', 15)]];
  await type('add a second slot and save it as an STL');
  await sent('add a second slot');
  await type('never mind');
  await said('Cancelled that.');
  answer.open();
  await wait(1500);
  assert.equal(files.length, 1);
  await stepsAre(2);
});

test('when the request fails, the page says that the file was not saved', async () => {
  bench.answers = [[new Error('broken')]];
  await type('add a third slot and save it as an STL');
  await sent('add a third slot');
  await said('The file was not saved.');
  bench.answers = [[slot('third', -15)]];
  await type('go on');
  await stepsAre(3);
  await idle();
  assert.equal(files.length, 1);
});

test('a kind of file that cannot be made is answered at once, while Claude gets the change', async () => {
  const answer = gate();
  bench.answers = [[{ wait: answer.opened }, slot('fourth', 22)]];
  await type('add a fourth slot and save it as an OBJ');
  await said('I cannot make an OBJ. Say "save it as an STL" or "save it as a 3MF" for 3D printing.');
  await sent('add a fourth slot');
  assert.ok(!bench.asked.some((a) => /save it as/.test(a.prompt)));
  answer.open();
  await stepsAre(4);
  await idle();
  assert.equal(files.length, 1);
});

test('for the first words of a new part, the file comes after the sketch was filled in', async () => {
  await bench.page.click('#new');
  await stepsAre(0);
  const full = gate();
  bench.answers = [[{ say: 'A tray.' }, { rename: 'Tray' }, box('tray', 40, 30, 5)], [{ wait: full.opened }, box('tray', 40, 30, 8)]];
  const asked = bench.asked.length;
  await type('Make a small tray, not too deep, and save it as an STL.');
  await dimsAre('40 mm', '30 mm', '5 mm');
  for (let i = 0; i < 90 && bench.asked.length < asked + 2; i++) await wait(100);
  assert.equal(bench.asked.length, asked + 2);
  assert.equal(news('Make a small tray, not too deep').length, 1);
  assert.equal(files.length, 1, 'the rough sketch was saved');
  full.open();
  const file = await saved(2);
  assert.equal(file.suggestedFilename(), 'tray.stl');
  assert.ok(Math.abs((await heightOf(file)) - 8) < 1e-3);
});

test('"save my work" after a change that Claude makes saves the project with that change', async () => {
  await idle();
  bench.answers = [[box('drain', 4, 10, 8, { op: 'cut' })]];
  await type('add a drain slot in the tray and save my work');
  const file = await saved(3);
  assert.equal(file.suggestedFilename(), 'tray.json');
  assert.ok(JSON.parse(readFileSync(await file.path())).part.features.some((f) => f.id === 'drain'));
  assert.equal(news('add a drain slot in the tray').length, 1);
  assert.ok(!bench.asked.some((a) => /save my work/.test(a.prompt)));
});

test('"print it" after a change that adds a second piece saves the pieces side by side', async () => {
  await idle();
  bench.answers = [[box('lid', 40, 30, 3, { group: 'lid', at: [0, 0, 20] })]];
  await type('add a loose lid above the tray and print it');
  const file = await saved(4);
  assert.equal(file.suggestedFilename(), 'tray-pieces.stl');
  assert.ok(Math.abs((await heightOf(file)) - 8) < 1e-3, 'the lid does not lie beside the tray');
  assert.deepEqual(bench.errors.filter((e) => !/502/.test(e)), []); // the request that failed on purpose
});
