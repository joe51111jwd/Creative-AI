// A question about a known size is answered by the page itself.
import assert from 'node:assert/strict';
import { bench, idle, openPage, size, test, text, until, wait } from './page.js';

openPage();

const said = (want) => until((t) => document.querySelector('#said').textContent === t, want).catch(async () => assert.equal(await text('#said'), want));
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}
const block = { id: 'block', type: 'extrude', depth: 'wall', shape: { kind: 'rect', w: 60, h: 40 } };

test('the answer appears in the unit of the page, with no request, change or undo step', async () => {
  const param = (label, value, unit, source) => ({ label, value, unit, source });
  const params = { wall: param('Wall thickness', 3, 'mm', 'guess'), slot: param('Slot width', 25.4, 'mm', 'said'), ribs: param('Rib count', 5, '', 'said'), peg: param('Peg height', 8, 'mm', 'ruler') };
  const part = { name: 'Block', named: true, params, features: [block], joints: [], notes: [] };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await size('Wall thickness').waitFor();
  const undo = () => bench.page.locator('#undo').evaluate((b) => b.outerHTML);
  const before = await undo();
  await type('How thick is the wall?');
  await said('The wall thickness is 3 mm, still a guess.');
  for (const [words, answer] of [
    ['Tell me the slot width.', 'The slot width is 25.4 mm.'],
    ['tell me the wall thickness', 'The wall thickness is 3 mm, still a guess.'],
    ['tell me how tall the peg is', 'The peg height is 8 mm, read from the ruler.'],
    ['how thick did you make the wall?', 'The wall thickness is 3 mm, still a guess.'],
  ]) {
    await type(words);
    await said(answer);
  }
  await type('how many ribs are there');
  await said('The rib count is 5.');
  await type('how high is the peg');
  await said('The peg height is 8 mm, read from the ruler.');
  await type('show it in inches');
  await type('how wide is the slot');
  await said('The slot width is 1 in.');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, 0);
  assert.equal(await undo(), before);
  assert.equal(await size('Slot width').inputValue(), '1 in');
});

test('a unit the page does not show gets an answer with no request, and "make it 5 cm" stays a size', async () => {
  const before = bench.asked.length + bench.quick.length;
  await type('use cm');
  await said('I can show sizes in millimetres or inches. You can say sizes in centimetres too.');
  await type('in millimetres please');
  await until(() => document.querySelector('#units').getAttribute('aria-label').startsWith('Sizes in millimetres'));
  await type('make the slot 5 cm wide');
  await until(() => [...document.querySelectorAll('input')].some((i) => i.value === '50 mm'));
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length + bench.quick.length, before);
});

test('a plain number of a step is told in the unit of the page, with no request', async () => {
  const feet = { id: 'feet', type: 'cylinder', at: [20, 10, -5], d: 12.7, h: 5 };
  const holes = { id: 'table_holes', type: 'hole', axis: '-Z', at: [-20, 0, 3], d: 4.5, depth: 'through' };
  const part = { name: 'Stand', named: true, params: { wall: { label: 'Wall thickness', value: 3, unit: 'mm', source: 'said' } }, features: [block, feet, holes], joints: [], notes: [] };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await until(() => document.querySelectorAll('#steps li').length === 3);
  const before = bench.asked.length + bench.quick.length;
  await type('show it in millimetres');
  for (const [words, answer] of [
    ['How tall are the feet?', 'The feet height is 5 mm.'],
    ['how big are the table holes', 'The table holes diameter is 4.5 mm.'],
    ['what is the diameter of the feet in inches', 'The feet diameter is 1/2 in.'],
  ]) {
    await type(words);
    await said(answer);
  }
  await type('show it in inches');
  await type('how wide are the feet');
  await said('The feet diameter is 1/2 in.');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length + bench.quick.length, before);
});

test('a size of a part made from words alone was chosen', async () => {
  await type('show it in millimetres');
  await type('new part');
  bench.answers = [[{ say: 'A plate.' }, { param: 'wall', value: 4, source: 'guess', label: 'Wall thickness' }, { feature: block }]];
  await type('Design a flat plate.');
  await until(() => document.querySelector('#said').textContent === 'A plate.');
  await idle();
  await type('what is the wall thickness');
  await said('The wall thickness is 4 mm, chosen for you.');
  await type('what did you guess');
  await said('I chose this size myself: wall thickness 4 mm.');
});

test('the guesses are named with their values and no request, until they are confirmed', async () => {
  await type('new part');
  await type('which sizes are guesses');
  await said('There is no model yet. Say what you want made, or show a part.');
  const param = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const params = { wall: param('Wall thickness', 3), hole: param('Hole diameter', 6) };
  const part = { name: 'Plate', named: true, params, features: [block, { id: 'hole', type: 'cylinder', op: 'cut', d: 'hole', h: 20, at: [0, 0, -5] }], joints: [], notes: [] };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await size('Hole diameter').waitFor();
  const before = bench.asked.length + bench.quick.length;
  await type('Which sizes are still guesses?');
  await said('Still guesses: wall thickness 3 mm and hole diameter 6 mm. Say the right size, or that it is right.');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length + bench.quick.length, before);
  for (const label of ['Wall thickness', 'Hole diameter']) await bench.page.getByLabel(`That's right: ${label}`, { exact: true }).click();
  await type('what did you guess');
  await said('No size is a guess any more.');
  await wait(2700);
  assert.equal(bench.asked.length + bench.quick.length, before);
});

test('what the last change was is answered with no request and no undo step', async () => {
  await type('new part');
  await type('what did you change');
  await said('Nothing has changed yet.');
  const params = { wall: { label: 'Wall thickness', value: 3, unit: 'mm', source: 'said' } };
  const part = { name: 'Plate', named: true, params, features: [block], joints: [], notes: [] };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await size('Wall thickness').waitFor();
  await type('What did you change?');
  await said('Nothing has changed yet.');
  const before = bench.asked.length + bench.quick.length;
  await type('make the wall 4 mm');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.params.wall?.value === 4);
  const undos = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad-undo')).past.length);
  const steps = await undos();
  await type('what did you change');
  await said('Wall thickness went from 3 mm to 4 mm.');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(await undos(), steps);
  assert.equal(bench.asked.length + bench.quick.length, before);
});

test('the size of the whole model is answered with no request, also right after a change', async () => {
  const param = (label, value, source) => ({ label, value, unit: 'mm', source });
  const params = { len: param('Overall length', 160, 'said'), wide: param('Overall width', 80, 'said'), high: param('Overall height', 40, 'guess') };
  const part = { name: 'Tray', named: true, params, features: [{ id: 'body', type: 'extrude', depth: 'high', shape: { kind: 'rect', w: 'len', h: 'wide' } }], joints: [], notes: [] };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await size('Overall length').waitFor();
  const before = bench.asked.length + bench.quick.length;
  await type('How big is it?');
  await said('It is 160 mm long, 80 mm wide and 40 mm high. The height is still a guess.');
  await type('make it 10 mm longer');
  await type('how long is the tray');
  await said('It is 170 mm long.');
  await type('make it 50.8 mm high');
  await type('how tall is it in inches');
  await said('It is 2 in high.');
  await type('what is the overall height in centimetres');
  await said('The overall height is 5.08 cm.');
  assert.equal(await size('Overall height').inputValue(), '50.8 mm');
  await type('how tall is it right now');
  await said('It is 50.8 mm high.');
  await type('new part');
  await type('what are the measurements');
  await said('There is no model yet. Say what you want made, or show a part.');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length + bench.quick.length, before);
});

test('the size of one piece is that of the closed piece, with no request', async () => {
  const params = { lid: { label: 'Lid thickness', value: 3, unit: 'mm', source: 'said' } };
  const slab = (id, depth, z, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w: 160, h: 60 }, at: [0, 0, z], ...more });
  const joints = [{ id: 'lid_hinge', group: 'lid', axis: '+X', at: [0, 30, 40], min: 0, max: 110, now: 45 }];
  const part = { name: 'Case', named: true, params, features: [slab('shell', 40, 0), slab('plate', 'lid', 40, { group: 'lid' })], joints, notes: [] };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await size('Lid thickness').waitFor();
  const before = bench.asked.length + bench.quick.length;
  for (const [words, answer] of [
    ['How big is the lid?', 'The lid is 160 mm long, 60 mm wide and 3 mm high.'],
    ['how long is the lid', 'The lid is 160 mm long.'],
    ['how thick is the lid', 'The lid thickness is 3 mm.'],
    ['how wide is the body', 'The body is 60 mm wide.'],
  ]) {
    await type(words);
    await said(answer);
  }
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length + bench.quick.length, before);
});

test('the weight is answered with no request, for all of it and for one piece, without the motor', async () => {
  const slab = (id, w, z, more) => ({ id, type: 'extrude', depth: 10, shape: { kind: 'rect', w, h: 100 }, at: [0, 0, z], ...more });
  const plate = slab('plate', 100, 0);
  const open = async (features) => {
    const part = { name: 'Holder', named: true, params: {}, features, joints: [], notes: [] };
    await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
    await until((n) => document.querySelectorAll('#steps li').length === n, features.length);
  };
  const before = bench.asked.length + bench.quick.length;
  await type('show it in millimetres');
  await open([plate]);
  await type('How heavy is it?');
  await said('About 124 g, printed solid in PLA.');
  await open([plate, slab('fore', 50, 10, { group: 'forearm' }), { id: 'motor', type: 'bought', part: 'stepper nema17', group: 'motor', at: [0, 0, 100] }]);
  await type('how much does it weigh');
  await said('About 186 g, printed solid in PLA. The motors come on top.');
  await type('how much does the forearm weigh');
  await said('The forearm is about 62 g, printed solid in PLA.');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length + bench.quick.length, before);
});

test('how far a piece goes is answered with no request, and a name that fits two pieces goes to Claude', async () => {
  const groups = ['lid', 'drawer', 'crank', 'gear', 'left_door', 'right_door', 'piston'];
  const hinge = (group, max, now, min = 0) => ({ id: `${group}_hinge`, group, axis: '+X', at: [0, 0, 0], min, max, now });
  const joints = [
    hinge('lid', 110, 45), { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '-Y', min: 0, max: 101.6, now: 25.4 },
    hinge('crank', 360, 90, -360), hinge('gear', 360, 45, -360), hinge('left_door', 90, 0), hinge('right_door', 90, 0),
    { id: 'piston_slide', type: 'slide', group: 'piston', axis: '+Z', min: -200, max: 200, now: 25.4 },
  ];
  const features = [{ ...block, depth: 3 }, ...groups.map((group, i) => ({ id: `${group}_body`, group, type: 'cylinder', d: 5, h: 5, at: [100 * (i + 1), 0, 0] }))];
  const ties = [{ id: 'mesh', joints: ['crank_hinge', 'gear_hinge'], ratio: 0.5 }, { id: 'push', joints: ['crank_hinge', 'piston_slide'], follows: [[0, 0], [180, 50.8], [360, 0]] }];
  const part = { name: 'Case', named: true, params: {}, features, joints, ties, notes: [] };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await until(() => document.querySelectorAll('#joints [type=range]').length > 0);
  await type('show it in inches');
  const state = () => bench.page.evaluate(() => [document.querySelector('#undo').outerHTML, ...[...document.querySelectorAll('#joints [type=range]')].map((i) => i.value)]);
  const shown = await state();
  const before = bench.asked.length + bench.quick.length;
  for (const [words, answer] of [
    ['How far does the lid open?', 'The lid opens to 110 degrees. It is at 45 now.'],
    ['how far does the drawer slide out', 'The drawer slides out to 4 in. It is at 1 in now.'],
    ['how far does the crank turn', 'The crank goes all the way round. It is at 90 degrees now.'],
    ['how far does the gear turn', 'The gear moves along with another piece. It is at 45 degrees now.'],
    ['What is the stroke of the piston?', 'The piston moves 2 in back and forth when the crank turns.'],
  ]) {
    await type(words);
    await said(answer);
  }
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length + bench.quick.length, before);
  assert.deepEqual(await state(), shown);
  bench.answers = [[{ say: 'Both open to 90 degrees.' }]];
  await type('how far does the door open');
  await said('Both open to 90 degrees.');
  assert.ok(bench.asked.length + bench.quick.length > before);
  await idle();
});

test('on the example it leaves the example in place', async () => {
  await bench.page.evaluate(() => localStorage.clear());
  await bench.page.reload();
  const isExample = () => bench.page.locator('#sample-tag').isVisible();
  await until(() => document.querySelector('#part-name').value === 'Shelf bracket' && document.querySelectorAll('#steps li').length > 0);
  assert.equal(await isExample(), true);
  const before = bench.asked.length + bench.quick.length;
  await type('how big is it');
  await said('It is 60 mm wide, 40 mm deep and 35 mm high.');
  await wait(2700);
  assert.equal(await isExample(), true);
  assert.equal(await bench.page.inputValue('#part-name'), 'Shelf bracket');
  assert.equal(bench.asked.length + bench.quick.length, before);
});
