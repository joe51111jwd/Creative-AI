// A click on the model says which step made that spot, and marks its sizes. A drag does not.
// Pressing the name of a step in the Steps list does the same.
import assert from 'node:assert/strict';
import { bench, dimsAre, gate, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);
const size = (param, label, value) => ({ param, label, value, unit: 'mm', source: 'said' });
const block = (id, depth, more) => ({ feature: { id, label: id, type: 'extrude', depth, shape: { kind: 'rect', w: 'width', h: 'width' }, ...more } });
const well = (z, more) => ({ feature: { id: 'well', label: 'Holes', type: 'hole', axis: '-Z', at: [0, 0, z], d: 'hole_d', depth: 5, ...more } });
const SIZES = [size('width', 'Width', 60), size('hole_d', 'Hole diameter', 30)];
const SAID = 'Holes: hole diameter 30 mm, depth 5 mm';
const marked = () => bench.page.locator('#sizes .picked label').allInnerTexts();
const markedAre = (...want) => until((w) => [...document.querySelectorAll('#sizes .picked label')].map((l) => l.textContent).join() === w, want.join());
// Without the looks at a new side, which the page asks for by itself at any moment.
const worded = () => bench.asked.filter((a) => /^NEW words/m.test(a.prompt));
const said = () => bench.page.locator('#said').innerText();

// The middle of the view, where the bottom of the hole is seen, or a place beside the part.
async function spot(beside = false) {
  const { x, y, width, height } = await bench.page.locator('#view').boundingBox();
  return beside ? [x + 20, y + height - 20] : [x + width / 2, y + height / 2];
}
async function drag([x, y], dx, dy) {
  await bench.page.mouse.move(x, y);
  await bench.page.mouse.down();
  await bench.page.mouse.move(x + dx, y + dy, { steps: 5 });
  await bench.page.mouse.up();
}

test('a click on a hole in a part of one piece says its name and size, and marks the row', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[{ say: 'A plate.' }, ...SIZES, block('plate', 10), well(10)]];
  await speak('It is a plate with a hole.');
  await dimsAre('60 mm', '60 mm', '10 mm');
  await idle();
  await wait(600);
  await bench.page.mouse.click(...(await spot()));
  await markedAre('Holes depth', 'Hole diameter');
  assert.equal(await said(), SAID);
  await wait(500);
  assert.deepEqual(await marked(), ['Holes depth', 'Hole diameter'], 'lighting it up leaves the mark');
});

test('a click beside the model clears the mark, and a drag marks nothing', async () => {
  await bench.page.mouse.click(...(await spot(true)));
  await markedAre();
  assert.notEqual(await said(), SAID);
  await drag(await spot(), 40, 5);
  await wait(500);
  assert.deepEqual(await marked(), []);
  assert.notEqual(await said(), SAID);
});

test('it works on a piece that was lifted out, and a change of a size clears the mark', async () => {
  await bench.page.click('#new');
  bench.answers = [[{ say: 'A box.' }, ...SIZES, block('box', 10), block('lid', 10, { group: 'lid', at: [0, 0, 10] }), well(20, { group: 'lid' })]];
  await speak('It is a box with a lid.');
  await dimsAre('60 mm', '60 mm', '20 mm');
  await idle();
  await wait(600);
  const [x, y] = await spot();
  await drag([x, y - 40], 80, -40); // a little above the middle is well inside the hole
  await wait(300);
  assert.ok(await bench.page.locator('#put-back').isVisible(), 'the lid is out of its place');
  assert.deepEqual(await marked(), [], 'the drag marks nothing');
  await bench.page.mouse.click(x + 80, y - 80);
  await markedAre('Holes depth', 'Hole diameter');
  await bench.page.fill('#size-width', '62');
  await bench.page.press('#size-width', 'Enter');
  await markedAre();
});

const rib = { feature: { id: 'rib', label: 'Rib', type: 'extrude', at: [0, 0, 10], depth: 'rib_h', shape: { kind: 'rect', w: 30, h: 30 } } };

test('"make this thicker" tells Claude which step was clicked on, and only after a click', async () => {
  await bench.page.click('#new');
  bench.answers = [[{ say: 'A plate.' }, SIZES[0], size('rib_h', 'Rib height', 8), block('plate', 10), rib]];
  await speak('It is a plate with a rib.');
  await dimsAre('60 mm', '60 mm', '18 mm');
  await idle();
  await wait(600);
  const asks = async () => {
    const before = worded().length;
    await speak('Make this thicker.');
    for (let i = 0; i < 90 && worded().length === before; i++) await wait(100);
    await idle();
    return worded().at(-1).prompt;
  };
  assert.doesNotMatch(await asks(), /has just clicked/);
  await bench.page.mouse.click(...(await spot()));
  await markedAre('Rib width', 'Rib length', 'Rib height');
  assert.match(await asks(), /The person has just clicked on the step "rib" \("Rib"\) in the model, with the sizes rib_h = 8 mm "Rib height"\./);
  await bench.page.mouse.click(...(await spot(true)));
  await markedAre();
  assert.doesNotMatch(await asks(), /has just clicked/, 'the click was cleared');
});

test('"remove this" takes out the hole that was clicked on at once, and Undo brings it back', async () => {
  await bench.page.click('#new');
  bench.answers = [[{ say: 'A plate.' }, ...SIZES, block('plate', 10), well(10)]];
  await speak('It is a plate with a hole.');
  await dimsAre('60 mm', '60 mm', '10 mm');
  await idle();
  await wait(600);
  await bench.page.mouse.click(...(await spot()));
  await markedAre('Holes depth', 'Hole diameter');
  const before = worded().length;
  const holes = (n) => until((want) => [...document.querySelectorAll('#steps li')].filter((li) => li.textContent.includes('Holes')).length === want, n);
  await speak('Remove this.');
  await holes(0);
  await bench.page.click('#undo');
  await holes(1);
  await wait(1500);
  assert.equal(worded().length, before, 'Claude was not asked');
});

test('"hide this" hides all steps of the piece that was clicked on, and "show only this" all the others', async () => {
  await bench.page.click('#new');
  const lid = (id, z, w) => ({ feature: { id, type: 'extrude', group: 'top_lid', at: [0, 0, z], depth: 2, shape: { kind: 'rect', w, h: w } } });
  bench.answers = [[{ say: 'A box.' }, SIZES[0], block('box', 10), lid('cover', 10, 60), lid('rim', 12, 55), lid('knob', 14, 50)]];
  await speak('It is a box with a lid.');
  await dimsAre('60 mm', '60 mm', '16 mm');
  await idle();
  await wait(600);
  const hiddenAre = (...ids) => until((want) => [...document.querySelectorAll('#steps li.off')].map((li) => li.dataset.step).join() === want, ids.join());
  const says = (want) => until((w) => document.querySelector('#said').textContent.startsWith(w), want);
  const click = async () => {
    await bench.page.mouse.click(...(await spot()));
    await markedAre('Knob width', 'Knob length', 'Knob depth');
  };
  const before = worded().length;
  await click();
  await speak('Hide this.');
  await says('The top lid is hidden. Saved files leave it out');
  await hiddenAre('cover', 'rim', 'knob');
  await bench.page.click('#undo');
  await hiddenAre();
  await dimsAre('60 mm', '60 mm', '16 mm');
  await wait(600);
  await click();
  await speak('Show only this.');
  await says('Only the top lid is shown.');
  await hiddenAre('box');
  await speak('Show everything');
  await hiddenAre();
  await wait(1500);
  assert.equal(worded().length, before, 'Claude was not asked');

  await bench.page.mouse.click(...(await spot(true)));
  await markedAre();
  bench.answers = [[{ say: 'Which piece?' }]];
  await speak('Hide this.');
  await says('Which piece?');
  await idle();
  await hiddenAre();
  assert.equal(worded().length, before + 1);
  assert.match(worded().at(-1).prompt, /I hid the top lid myself|I hid everything except the top lid myself/);
});

test('a click on a step made with plain numbers says those, in mm and in inches', async () => {
  await bench.page.click('#new');
  const pin = { feature: { id: 'pin', label: 'Pin', type: 'cylinder', at: [0, 0, 10], d: 50.8, h: 12.7 } };
  bench.answers = [[{ say: 'A plate.' }, SIZES[0], block('plate', 10), pin]];
  await speak('It is a plate with a pin.');
  await dimsAre('60 mm', '60 mm', '22.7 mm');
  await idle();
  await wait(600);
  const says = (want) => until((w) => document.querySelector('#said').textContent === w, want);
  const steps = await bench.page.locator('#steps').innerText();
  await bench.page.mouse.click(...(await spot()));
  await says('Pin: diameter 50.8 mm, height 12.7 mm');
  await markedAre('Pin diameter', 'Pin height');
  await bench.page.click('#units');
  await bench.page.mouse.click(...(await spot()));
  await says('Pin: diameter 2 in, height 1/2 in');
  assert.equal(await bench.page.locator('#steps').innerText(), steps, 'the part is as it was');
  await bench.page.click('#units');
});

test('a plain number of the clicked step can be typed over, and is a size from then on', async () => {
  await bench.page.click('#new');
  const pin = { feature: { id: 'pin', label: 'Pin', type: 'cylinder', at: [0, 0, 10], d: 40, h: 12 } };
  bench.answers = [[{ say: 'A plate.' }, SIZES[0], block('plate', 10), pin]];
  await speak('It is a plate with a pin.');
  await dimsAre('60 mm', '60 mm', '22 mm');
  await idle();
  await wait(600);
  const listed = (...want) => until((w) => [...document.querySelectorAll('#sizes label')].map((l) => l.textContent).join() === w, want.join());
  const box = (label) => bench.page.getByLabel(label, { exact: true });

  await bench.page.mouse.click(...(await spot()));
  await listed('Pin diameter', 'Pin height', 'Width');
  await box('Pin diameter').fill('wide');
  await box('Pin diameter').press('Enter');
  assert.match(await bench.page.locator('#sizes .problem').innerText(), /Type a number/);
  await bench.page.mouse.click(...(await spot(true)));
  await listed('Width');
  await dimsAre('60 mm', '60 mm', '22 mm');

  // An answer that was on its way sends the step with its old numbers.
  const held = gate();
  bench.answers = [[{ wait: held.opened }, { feature: { ...pin.feature, d: 44, blend: 1 } }]];
  const before = worded().length;
  await speak('Give the pin a smooth foot please.');
  for (let i = 0; i < 90 && worded().length === before; i++) await wait(100);
  await bench.page.mouse.click(...(await spot()));
  await listed('Pin diameter', 'Pin height', 'Width');
  await box('Pin diameter').fill('80');
  await box('Pin diameter').press('Tab');
  await dimsAre('80 mm', '80 mm', '22 mm');
  await listed('Pin height', 'Width', 'Pin diameter');
  assert.equal(await bench.page.evaluate(() => document.activeElement.labels?.[0]?.textContent), 'Pin height', 'on to the next number');
  held.open();
  await idle();
  await wait(600);
  await dimsAre('80 mm', '80 mm', '22 mm');
  assert.equal(await box('Pin diameter').inputValue(), '80 mm');

  await bench.page.mouse.click(...(await spot(true)));
  await listed('Width', 'Pin diameter');
  await box('Pin diameter').fill('70');
  await box('Pin diameter').press('Enter');
  await dimsAre('70 mm', '70 mm', '22 mm');
});

test('one Undo brings the plain number back and takes the size away', async () => {
  await bench.page.click('#new');
  const pin = { feature: { id: 'pin', label: 'Pin', type: 'cylinder', at: [0, 0, 10], d: 40, h: 12 } };
  bench.answers = [[{ say: 'A plate.' }, SIZES[0], block('plate', 10), pin]];
  await speak('It is a plate with a pin.');
  await dimsAre('60 mm', '60 mm', '22 mm');
  await idle();
  await wait(600);
  await bench.page.mouse.click(...(await spot()));
  await markedAre('Pin diameter', 'Pin height');
  await bench.page.getByLabel('Pin diameter', { exact: true }).fill('80');
  await bench.page.getByLabel('Pin diameter', { exact: true }).press('Enter');
  await dimsAre('80 mm', '80 mm', '22 mm');
  await bench.page.click('#undo');
  await dimsAre('60 mm', '60 mm', '22 mm');
  await until(() => [...document.querySelectorAll('#sizes label')].map((l) => l.textContent).join() === 'Width');
  await bench.page.mouse.click(...(await spot()));
  await markedAre('Pin diameter', 'Pin height');
  assert.equal(await bench.page.getByLabel('Pin diameter', { exact: true }).inputValue(), '40 mm');
});

test('a plain number of a step that they name changes at once, and one Undo brings it back', async () => {
  await bench.page.click('#new');
  const pin = { feature: { id: 'pin', label: 'Pin', type: 'cylinder', at: [0, 0, 10], d: 40, h: 12 } };
  bench.answers = [[{ say: 'A plate.' }, SIZES[0], block('plate', 10), pin]];
  await speak('It is a plate with a pin.');
  await dimsAre('60 mm', '60 mm', '22 mm');
  await idle();
  await wait(600);
  const before = worded().length;
  await speak('Make the pin 20 mm tall.');
  await dimsAre('60 mm', '60 mm', '30 mm');
  assert.equal(await said(), 'Pin height is 20 mm.');
  await speak('No, 25 mm.');
  await dimsAre('60 mm', '60 mm', '35 mm');
  await bench.page.click('#undo');
  await dimsAre('60 mm', '60 mm', '30 mm');
  await bench.page.click('#undo');
  await dimsAre('60 mm', '60 mm', '22 mm');
  assert.equal(worded().length, before, 'Claude was not asked');
});

test('pressing a step in the Steps list says its sizes, which can be typed over, and "remove this" means that step', async () => {
  await bench.page.click('#new');
  const pin = { feature: { id: 'pin', label: 'Pin', type: 'cylinder', at: [0, 0, 10], d: 40, h: 12 } };
  bench.answers = [[{ say: 'A plate.' }, SIZES[0], block('plate', 10), pin]];
  await speak('It is a plate with a pin.');
  await dimsAre('60 mm', '60 mm', '22 mm');
  await idle();
  await bench.page.locator('#steps-box').evaluate((d) => (d.open = true));
  const name = (id) => bench.page.locator(`#steps li[data-step="${id}"] span button`);
  const box = bench.page.getByLabel('Pin diameter', { exact: true });

  await name('plate').click();
  await markedAre('Plate depth', 'Width');
  await name('pin').focus();
  await bench.page.keyboard.press('Enter');
  await markedAre('Pin diameter', 'Pin height');
  assert.equal(await said(), 'Pin: diameter 40 mm, height 12 mm');
  await wait(500);
  assert.ok(await name('pin').evaluate((b) => b === document.activeElement), 'the focus stays on the name');

  await bench.page.click('#units');
  const before = await said();
  await box.focus();
  await wait(500);
  assert.equal(await said(), before, 'going into the box of a plain number says nothing');
  assert.deepEqual(await marked(), ['Pin diameter', 'Pin height']);
  await bench.page.click('#units');

  await box.fill('80');
  await box.press('Enter');
  await dimsAre('80 mm', '80 mm', '22 mm');
  await name('plate').click();
  await markedAre('Plate depth', 'Width');
  await name('pin').click();
  await markedAre('Pin height', 'Pin diameter');
  const asked = worded().length;
  await speak('Remove this.');
  await until(() => [...document.querySelectorAll('#steps li')].map((li) => li.dataset.step).join() === 'plate');
  await wait(1500);
  assert.equal(worded().length, asked, 'Claude was not asked');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
