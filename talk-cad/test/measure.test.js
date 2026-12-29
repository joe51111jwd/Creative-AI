// Measuring on a picture reads lengths only, so an angle or a count is never offered or changed.
// Typing a size does not change what kind of size it is either.
import assert from 'node:assert/strict';
import { bench, dragMark, openPage, size, speak, test, text, until, wait } from './page.js';

openPage();

const part = {
  name: 'Ramp',
  params: {
    tilt: { label: 'Tilt angle', value: 30, unit: 'deg', source: 'guess' },
    pegs: { label: 'Peg count', value: 3, unit: '', source: 'guess' },
    width: { label: 'Ramp width', value: 40, unit: 'mm', source: 'guess' },
  },
  features: [
    { id: 'base', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 'width', h: 20 }, rot: { axis: 'Z', deg: 'tilt' } },
    { id: 'pegs', type: 'cylinder', d: 3, h: 8, at: [6, 0, 0], axis: 'Z', repeat: { circle: { count: 'pegs', axis: 'Z', center: [0, 0, 0], angle: 360 } } },
  ],
};
const reopen = async () => {
  await bench.page.click('#freeze');
  await until(() => document.querySelector('#stage').dataset.mode === 'measure' && document.querySelector('#marks-todo').textContent);
};
const params = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.params);

test('Measure offers only lengths', async () => {
  const { page } = bench;
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await until(() => document.querySelector('#size-tilt'));
  await page.setInputFiles('#photo', 'example/2.jpg');
  await until(() => document.querySelector('#stage').dataset.mode === 'photo');
  await page.click('#freeze');
  await until(() => document.querySelector('#marks-todo').textContent);
  assert.equal(await page.inputValue('#measured-name'), 'Ramp width');
  assert.deepEqual(await page.locator('#size-names option').evaluateAll((all) => all.map((o) => o.value)), ['Ramp width']);
});

test('it says where the ruler must lie, with the buttons still in view', async () => {
  const { page } = bench;
  const full = page.viewportSize();
  for (const [width, height] of [[full.width, full.height], [1024, 600], [800, 600]]) {
    await page.setViewportSize({ width, height });
    assert.match(await text('#ruler-note'), /ruler lies right beside what you measure, at the same height/);
    // In view means that nothing lies over it either.
    const hidden = () => page.evaluate(() => ['#ruler-note', '#use-reading', '#measure-close'].filter((sel) => {
      const el = document.querySelector(sel);
      const { left, right, top, bottom } = el.getBoundingClientRect();
      const [x0, y0] = [(left + right) / 2, (top + bottom) / 2]; // the middle of each edge, as corners are round
      return ![[left + 1, y0], [right - 1, y0], [x0, top + 1], [x0, bottom - 1]].every(([x, y]) => el.contains(document.elementFromPoint(x, y)));
    }));
    assert.deepEqual(await hidden(), [], `${width} x ${height}`);
    const picture = await page.locator('#measure-canvas').boundingBox();
    assert.ok(picture.height > 120, `the picture is ${picture.height} px high at ${width} x ${height}`);
  }
  await page.setViewportSize(full);
});

test('the ruler distance starts in the unit the page shows', async () => {
  const { page } = bench;
  assert.equal(await page.inputValue('#known'), '10 mm');
  await page.click('#measure-close');
  await page.click('#units');
  assert.equal(await text('#units'), 'in');
  await reopen();
  assert.equal(await page.inputValue('#known'), '1 in');
  await dragMark([0.7, 0.42], [0.6, 0.42], [0.7, 0.42]);
  await dragMark([0.5, 0.68], [0.55, 0.68], [0.5, 0.68]);
  assert.match(await text('#reading'), /^(1\.99|2|2\.01) in$/);
  await page.click('#measure-close');
  await page.click('#units');
  await reopen();
  assert.equal(await page.inputValue('#known'), '10 mm');
});

test('nothing is measured until a mark of each pair was dragged', async () => {
  const { page } = bench;
  const waits = async (todo) => {
    assert.equal(await text('#marks-todo'), todo);
    assert.equal(await page.isVisible('#reading'), false);
    assert.equal(await text('#reading'), '');
    assert.equal(await page.isEnabled('#use-reading'), false);
  };
  const [white, orange] = ['Drag the white marks onto two ruler lines', 'Drag the orange marks to both ends of what you measure'];
  const before = await params();
  await waits(white);
  await page.fill('#known', '20 mm');
  await waits(white);
  await page.press('#measured-name', 'Enter');
  await page.fill('#known', '10 mm');
  await dragMark([0.7, 0.42], [0.6, 0.42]);
  await waits(white);

  // Every picture starts afresh.
  await page.click('#measure-close');
  await page.click('#freeze');
  await until(() => document.querySelector('#marks-todo').textContent);
  const { height } = await page.locator('#measure-canvas').boundingBox();
  await dragMark([0.5, 0.68], [0.55, 0.68], [0.5, 0.68]);
  await waits(orange);
  await page.fill('#known', '20 mm');
  await waits(orange);
  await page.fill('#known', '10 mm');
  await dragMark([0.7, 0.42], [0.6, 0.42], [0.7, 0.42]);
  assert.match(await text('#reading'), /^(19\.9|20|20\.1) mm$/);
  assert.equal(await page.isVisible('#marks-todo'), false);
  assert.equal(await page.isEnabled('#use-reading'), true);
  assert.equal((await page.locator('#measure-canvas').boundingBox()).height, height, 'the picture stays where it is');
  assert.deepEqual(await params(), before);
});

test('an empty name says what is missing', async () => {
  const { page } = bench;
  await page.fill('#measured-name', '');
  await page.click('#use-reading');
  assert.equal(await text('#name-problem'), 'Say what this is, such as slot width');
  assert.equal(await page.isVisible('#measure'), true);
  await page.fill('#measured-name', 'R');
  assert.equal(await page.isVisible('#name-problem'), false);
});

test('the name of an angle or a count changes nothing and says why', async () => {
  const { page } = bench;
  const before = await params();
  for (const [typed, label] of [['tilt angle', 'Tilt angle'], ['Peg count', 'Peg count']]) {
    await page.fill('#measured-name', typed);
    assert.equal(await page.isVisible('#name-problem'), false);
    await page.click('#use-reading');
    assert.equal(await text('#name-problem'), `${label} is not a length, so it can't be measured here. Type it in the list of sizes.`);
    assert.equal(await page.isVisible('#measure'), true);
  }
  assert.deepEqual(await params(), before);
  assert.equal(await size('Tilt angle').inputValue(), '30°');
});

test('a length is still measured', async () => {
  const { page } = bench;
  await page.fill('#measured-name', 'Ramp width');
  const read = await text('#reading');
  await page.click('#use-reading');
  await until((r) => document.querySelector('#size-width').value === r, read);
  assert.equal(await page.isVisible('#measure'), false);
  const { tilt, width } = await params();
  assert.deepEqual([tilt.value, tilt.unit, tilt.source], [30, 'deg', 'guess']);
  assert.deepEqual([width.value, width.unit, width.source], [parseFloat(read), 'mm', 'tap']);
});

test('a typed ruler distance stays for the next pictures, in either unit', async () => {
  const { page } = bench;
  await reopen();
  await page.fill('#known', '20 mm');
  for (const unit of ['in', 'mm']) {
    await page.click('#measure-close');
    await page.click('#units');
    assert.equal(await text('#units'), unit);
    await reopen();
    assert.equal(await page.inputValue('#known'), '20 mm');
  }
  await page.click('#measure-close');
});

test('a typed unit of another kind changes nothing and says why', async () => {
  const { page } = bench;
  const undos = () => page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad-undo')).past.length);
  const type = async (label, value) => {
    await size(label).fill(value);
    await size(label).press('Enter');
  };
  const [before, steps, width0] = [await params(), await undos(), await size('Ramp width').inputValue()];
  for (const [label, typed, shown, sentence] of [
    ['Tilt angle', '30 mm', '30°', 'Tilt angle is an angle. Type it in degrees.'],
    ['Ramp width', '45 deg', width0, 'Ramp width is a length. Type it in mm or inches.'],
    ['Peg count', '9 mm', '3', 'Peg count is a number. Type it without a unit.'],
  ]) {
    await type(label, typed);
    await until((w) => document.querySelector('#said').textContent === w, sentence);
    assert.equal(await size(label).inputValue(), shown);
    assert.deepEqual(await params(), before);
    assert.equal(await undos(), steps);
  }

  await type('Tilt angle', '35');
  await until(() => document.querySelector('#size-tilt').value === '35°');
  assert.equal(await text('#said'), '', 'the sentence goes once a size is taken');
  await type('Ramp width', '2 in');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.params.width.unit === 'in');
  const { tilt, width } = await params();
  assert.deepEqual([tilt.value, tilt.unit, tilt.source], [35, 'deg', 'typed']);
  assert.deepEqual([width.value, width.unit, width.source], [2, 'in', 'typed']);
  assert.equal(await undos(), steps + 2, 'the refused ones left no step');
});

test('"freeze the picture" opens the measuring view and asks Claude nothing', async () => {
  const { page } = bench;
  const mode = () => page.getAttribute('#stage', 'data-mode');
  const asked = (words) => bench.asked.some(({ prompt }) => prompt.includes(words));
  await page.click('#stop');
  await page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('the slot measures 8 mm');
  for (const end = Date.now() + 9000; !asked('the slot measures 8 mm') && Date.now() < end; ) await wait(50);
  assert.ok(asked('the slot measures 8 mm'));
  assert.equal(await mode(), 'live');
  await speak('freeze the picture');
  await page.waitForSelector('#measure', { state: 'visible' });
  assert.equal(await mode(), 'measure');
  await wait(500); // a request would go out after 100 ms
  assert.ok(!asked('freeze the picture'));
  await page.click('#measure-close');
  assert.equal(await mode(), 'live');
});

test('"cancel that" leaves measuring and keeps the model, and undoes again after that', async () => {
  const { page } = bench;
  const mode = () => page.getAttribute('#stage', 'data-mode');
  const undos = () => page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad-undo')).past.length);
  const [before, steps] = [await params(), await undos()];
  assert.ok(steps > 0);
  await speak('freeze the picture');
  await page.waitForSelector('#measure', { state: 'visible' });
  await speak('cancel that');
  await page.waitForSelector('#measure', { state: 'hidden' });
  assert.equal(await mode(), 'live');
  assert.deepEqual(await params(), before);
  assert.equal(await undos(), steps);

  await speak('cancel that');
  await until((n) => JSON.parse(localStorage.getItem('talk-cad-undo')).past.length === n, steps - 1);
  assert.notDeepEqual(await params(), before);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
