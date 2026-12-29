// Measuring on a picture reads lengths only, so an angle or a count is never offered or changed.
// Typing a size does not change what kind of size it is either.
import assert from 'node:assert/strict';
import { bench, openPage, size, test, text, until } from './page.js';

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
const params = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.params);

test('Measure offers only lengths', async () => {
  const { page } = bench;
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await until(() => document.querySelector('#size-tilt'));
  await page.setInputFiles('#photo', 'example/2.jpg');
  await until(() => document.querySelector('#stage').dataset.mode === 'photo');
  await page.click('#freeze');
  await until(() => document.querySelector('#reading').textContent === '20 mm');
  assert.equal(await page.inputValue('#measured-name'), 'Ramp width');
  assert.deepEqual(await page.locator('#size-names option').evaluateAll((all) => all.map((o) => o.value)), ['Ramp width']);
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
  await page.click('#use-reading');
  await until(() => document.querySelector('#size-width').value === '20 mm');
  assert.equal(await page.isVisible('#measure'), false);
  const { tilt, width } = await params();
  assert.deepEqual([tilt.value, tilt.unit, tilt.source], [30, 'deg', 'guess']);
  assert.deepEqual([width.value, width.unit, width.source], [20, 'mm', 'tap']);
});

test('a typed unit of another kind changes nothing and says why', async () => {
  const { page } = bench;
  const undos = () => page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad-undo')).past.length);
  const type = async (label, value) => {
    await size(label).fill(value);
    await size(label).press('Enter');
  };
  const [before, steps] = [await params(), await undos()];
  for (const [label, typed, shown, sentence] of [
    ['Tilt angle', '30 mm', '30°', 'Tilt angle is an angle. Type it in degrees.'],
    ['Ramp width', '45 deg', '20 mm', 'Ramp width is a length. Type it in mm or inches.'],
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

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
