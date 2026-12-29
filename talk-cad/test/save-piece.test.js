// Only one piece is saved when a sentence names it, and the part on screen stays as it is.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, dimsAre, openPage, roomFor, test, text, until, wait } from './page.js';

// Counts the checks of a built part that are done, as their warnings come after the model shows.
openPage(() => {
  window.checks = 0;
  const send = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (msg, ...rest) {
    if (msg.type === 'check') this.addEventListener('message', ({ data }) => (window.checks += data.type === 'reply' && data.id === msg.id && !data.out?.stopped));
    return send.call(this, msg, ...rest);
  };
});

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
const LID = 'with only the lid but without the rim, which could not be built.';
const GUESS = ' Knob width is still a guess.';

test('"save the lid as an STL" saves only the lid, and changes nothing on screen', async () => {
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await dimsAre('60 mm', '40 mm', '30 mm');
  const before = [await kept(), await bench.page.locator('#undo').isDisabled()];
  assert.deepEqual(heightsOf(await saves('save the lid as an STL', 'box-lid.stl')), [20, 30]);
  await said(`Saved box-lid.stl, ${LID}${roomFor(60, 40, 10)}${GUESS}`);
  await saves('export only the lid as STEP', 'box-lid.step');
  await said(`Saved box-lid.step, ${LID}${GUESS}`);
  await dimsAre('60 mm', '40 mm', '30 mm');
  assert.deepEqual([await kept(), await bench.page.locator('#undo').isDisabled()], before);
});

test('several named pieces go in one file, side by side to print and in place otherwise', async () => {
  const BOTH = 'with only the lid and the foot but without the rim, which could not be built.';
  assert.deepEqual(heightsOf(await saves('print the lid and the foot', 'box-lid-and-foot.stl')), [0, 10]);
  await said(`Saved box-lid-and-foot.stl, ${BOTH} The pieces are side by side in one file.${roomFor(60, 50, 10)} To print it, open this file in your printer's own program. Knob width is still a guess.`);
  await type('save the lid and the foot');
  await said('Say which: STEP, STL, 3MF or GLB.');
  assert.deepEqual(heightsOf(await saves('STL', 'box-lid-and-foot.stl')), [-5, 30]);
  await said(`Saved box-lid-and-foot.stl, ${BOTH}${roomFor(60, 40, 35)} Knob width is still a guess.`);
});

test('everything except a named piece is saved without what is hidden, and nothing changes on screen', async () => {
  const before = [await kept(), await bench.page.locator('#undo').isDisabled()];
  assert.deepEqual(heightsOf(await saves('print everything except the lid', 'box-without-lid.stl')), [0, 20]);
  await said("Saved box-without-lid.stl, without the lid and without the foot, which is hidden. To print it, open this file in your printer's own program. Box depth is still a guess.");
  await type('save everything except the body and the lid as an STL');
  await said('Without the body and the lid nothing is left to save.');
  assert.deepEqual([await kept(), await bench.page.locator('#undo').isDisabled()], before);
});

test('without a kind the page asks which, and the answer saves that piece', async () => {
  await type('save the lid');
  await said('Say which: STEP, STL, 3MF or GLB.');
  assert.deepEqual(heightsOf(await saves('STL', 'box-lid.stl')), [20, 30]);
  await said(`Saved box-lid.stl, ${LID}${roomFor(60, 40, 10)}${GUESS}`);
  assert.deepEqual(heightsOf(await saves('save it as an STL', 'box.stl')), [0, 30]);
});

test('a hidden piece is saved too, and stays hidden', async () => {
  const before = await kept();
  assert.deepEqual(heightsOf(await saves('save the foot for 3D printing', 'box-foot.stl')), [-5, 0]);
  await said(`Saved box-foot.stl, with only the foot.${roomFor(5, 5, 5)}`);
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

const OVERLAP = ' Some pieces run into each other, so check them before you print.';
const LOOSE = ' Part of it does not touch the rest, so check it before you print.';
const FLOATING = ' A piece hangs in the air, so check it before you print.';
const TIGHT = ' Two moving pieces have no room between them, so they may stick when printed.';
const openCrate = (...features) => openJointed([], ...features);
async function openJointed(joints, ...features) {
  await bench.page.evaluate(() => (window.checks = 0));
  const crate = { name: 'Crate', named: true, params: {}, features: [plate('body', 20), ...features], joints };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: crate })) });
  await until((n) => document.querySelectorAll('#steps li').length === n && window.checks > 0, crate.features.length);
}
async function savesFromMenu(format, want) {
  await bench.page.locator('#save').evaluate((d) => (d.open = true));
  const saved = bench.page.waitForEvent('download');
  await bench.page.click(`[data-save=${format}]`);
  await saved;
  await until((t) => document.querySelector('#save-result').textContent === t, want).catch(async () => assert.equal(await text('#save-result'), want));
  await bench.page.locator('#save').evaluate((d) => (d.open = false));
}

test('pieces that overlap or hang loose are told once with a file to print, and only when they are in it', async () => {
  const post = (id, x) => ({ id, type: 'cylinder', group: id, d: 5, h: 10, at: [x, 0, -5] });
  await openCrate(plate('cover', 6, { group: 'lid', at: [0, 0, 30] }), { id: 'knob', type: 'cylinder', group: 'lid', d: 8, h: 4, at: [0, 0, 60] }, post('peg', -20), post('foot', 20));
  await savesFromMenu('stl', `Saved crate.stl.${roomFor(60, 40, 69)}${OVERLAP}${LOOSE}`);
  await savesFromMenu('pieces', `Saved crate-pieces.stl.${roomFor(70, 95, 34)}${OVERLAP}${LOOSE}`);
  await savesFromMenu('json', 'Saved crate.json.');
  await savesFromMenu('glb', 'Saved crate.glb.');
  await saves('save it as a STEP file', 'crate.step');
  await said(`Saved crate.step.${OVERLAP}${LOOSE}`);
  await type('save it as STL and STEP');
  await said(`Saved crate.stl and crate.step.${roomFor(60, 40, 69, 'crate.stl')}${OVERLAP}${LOOSE}`);
  await saves('save the lid as an STL', 'crate-lid.stl');
  await said(`Saved crate-lid.stl, with only the lid.${roomFor(60, 40, 34)}${LOOSE}`);
  await saves('save the peg as an STL', 'crate-peg.stl');
  await said(`Saved crate-peg.stl, with only the peg.${roomFor(5, 5, 10)}`);
});

test('a piece that floats is told once with a file that holds the rest too', async () => {
  const wheel = (z) => ({ id: 'wheel', type: 'cylinder', group: 'wheel', d: 20, h: 5, at: [0, 0, z] });
  await wait(1100); // Chromium drops a download that comes after ten others within a second
  await openCrate(wheel(30));
  await savesFromMenu('stl', `Saved crate.stl.${roomFor(60, 40, 35)}${FLOATING}`);
  await savesFromMenu('pieces', `Saved crate-pieces.stl.${roomFor(60, 65, 20)}`);
  await type('save it as STL and STEP');
  await said(`Saved crate.stl and crate.step.${roomFor(60, 40, 35, 'crate.stl')}${FLOATING}`);
  await saves('save the wheel as an STL', 'crate-wheel.stl');
  await said(`Saved crate-wheel.stl, with only the wheel.${roomFor(20, 20, 5)}`);
  await openCrate(wheel(20));
  await savesFromMenu('stl', `Saved crate.stl.${roomFor(60, 40, 25)}`);
});

test('nothing is said to check for a sound part', async () => {
  await openCrate(plate('cover', 6, { group: 'lid', at: [0, 0, 20] }));
  await savesFromMenu('stl', `Saved crate.stl.${roomFor(60, 40, 26)}`);
});

test('moving pieces without room between them are told once, and only when both are in the file', async () => {
  const pin = (id, x) => ({ id, type: 'cylinder', d: 8, h: 12, at: [x, 0, 20] });
  const turning = (group, x, d) => [
    { id: `${group}_bar`, type: 'extrude', group, depth: 8, shape: { kind: 'rect', w: 16, h: 16 }, at: [x, 0, 20] },
    { id: `${group}_bore`, type: 'hole', group, axis: '-Z', d, depth: 'through', at: [x, 0, 28] },
  ];
  const hinge = (group, x) => ({ id: `${group}_turn`, group, type: 'hinge', axis: '+Z', at: [x, 0, 20], min: 0, max: 90, now: 0 });
  const joints = [hinge('arm', -20), hinge('wheel', 20)];
  const crate = (d) => [pin('left_pin', -20), pin('right_pin', 20), ...turning('arm', -20, d), ...turning('wheel', 20, d)];
  await wait(1100); // Chromium drops a download that comes after ten others within a second
  await openJointed(joints, ...crate(8));
  await savesFromMenu('stl', `Saved crate.stl.${roomFor(60, 40, 32)}${TIGHT}`);
  await savesFromMenu('pieces', `Saved crate-pieces.stl.${roomFor(60, 61, 32)}${TIGHT}`);
  await saves('print it', 'crate-pieces.stl');
  await said(`Saved crate-pieces.stl. The pieces are side by side in one file.${roomFor(60, 61, 32)} To print it, open this file in your printer's own program.${TIGHT}`);
  await saves('save the arm as an STL', 'crate-arm.stl');
  await said(`Saved crate-arm.stl, with only the arm.${roomFor(16, 16, 8)}`);
  await openJointed(joints, ...crate(8), { id: 'peg', type: 'cylinder', group: 'peg', d: 5, h: 10, at: [0, 0, 15] });
  await savesFromMenu('stl', `Saved crate.stl.${roomFor(60, 40, 32)}${OVERLAP}`);
  await openJointed(joints, ...crate(8.3));
  await savesFromMenu('stl', `Saved crate.stl.${roomFor(60, 40, 32)}`);
});
