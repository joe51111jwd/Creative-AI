// Only one piece is saved when a sentence names it, and the part on screen stays as it is.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, dimsAre, openPage, test, text, until, wait } from './page.js';

openPage();

const plate = (id, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w: 60, h: 40 }, ...more });
const size = (label, value, source) => ({ label, value, unit: 'mm', source });
const part = {
  name: 'Box',
  named: true,
  params: { wall: size('Wall thickness', 6, 'said'), deep: size('Box depth', 20, 'guess'), knob_d: size('Knob width', 8, 'guess') },
  features: [
    plate('body', 'deep'),
    plate('cover', 'wall', { group: 'lid', at: [0, 0, 20] }),
    { id: 'knob', type: 'cylinder', group: 'lid', d: 'knob_d', h: 4, at: [0, 0, 26] },
    { id: 'rim', type: 'fillet', group: 'lid', r: 500, edges: 'all' },
    { id: 'foot', type: 'cylinder', group: 'foot', d: 5, h: 5, at: [0, 0, -5], off: true },
  ],
};
const said = (want) => until((t) => document.querySelector('#said').textContent === t, want).catch(async () => assert.equal(await text('#said'), want));
const kept = () => bench.page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('talk-cad')).part));
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}
async function saves(words, name) {
  const saved = bench.page.waitForEvent('download');
  await type(words);
  const file = await saved;
  assert.equal(file.suggestedFilename(), name);
  return readFileSync(await file.path());
}
function heightsOf(stl) {
  const heights = [];
  for (let at = 84; at < stl.length; at += 50) for (const corner of [12, 24, 36]) heights.push(stl.readFloatLE(at + corner + 8));
  return [Math.min(...heights), Math.max(...heights)].map((v) => +v.toFixed(2));
}
const LID = 'with only the lid but without the rim, which could not be built. Knob width is still a guess.';

test('"save the lid as an STL" saves only the lid, and changes nothing on screen', async () => {
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await dimsAre('60 mm', '40 mm', '30 mm');
  const before = [await kept(), await bench.page.locator('#undo').isDisabled()];
  assert.deepEqual(heightsOf(await saves('save the lid as an STL', 'box-lid.stl')), [20, 30]);
  await said(`Saved box-lid.stl, ${LID}`);
  await saves('export only the lid as STEP', 'box-lid.step');
  await said(`Saved box-lid.step, ${LID}`);
  await dimsAre('60 mm', '40 mm', '30 mm');
  assert.deepEqual([await kept(), await bench.page.locator('#undo').isDisabled()], before);
});

test('without a kind the page asks which, and the answer saves that piece', async () => {
  await type('save the lid');
  await said('Say which: STEP, STL or GLB.');
  assert.deepEqual(heightsOf(await saves('STL', 'box-lid.stl')), [20, 30]);
  await said(`Saved box-lid.stl, ${LID}`);
  assert.deepEqual(heightsOf(await saves('save it as an STL', 'box.stl')), [0, 30]);
});

test('a hidden piece is saved too, and stays hidden', async () => {
  const before = await kept();
  assert.deepEqual(heightsOf(await saves('save the foot for 3D printing', 'box-foot.stl')), [-5, 0]);
  await said('Saved box-foot.stl, with only the foot.');
  assert.equal(await kept(), before);
});

test('a change in the same sentence is in the file', async () => {
  assert.deepEqual(heightsOf(await saves('make the wall 12 mm and save the lid as an STL', 'box-lid.stl')), [20, 32]);
  await dimsAre('60 mm', '40 mm', '32 mm');
  const project = JSON.parse(await saves('make the wall 14 mm and save my work', 'box.json'));
  assert.equal(project.part.params.wall.value, 14);
  await wait(2700); // longer than the page waits before it sends words
  assert.ok(!bench.asked.some((a) => /save (the|my)/.test(a.prompt)));
});
