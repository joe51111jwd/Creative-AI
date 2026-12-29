// The whole part gets another size by one of its overall sizes, without a request, and one Undo brings it back.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, until } from './page.js';

openPage();

const size = (param, label, value, unit = 'mm') => ({ param, label, value, unit, source: 'said' });
const PLATE = [
  { say: 'A tray.' },
  size('l', 'Overall length', 100), size('w', 'Overall width', 50), size('t', 'Wall thickness', 4), size('n', 'Hole count', 3, ''), size('a', 'Tilt angle', 30, 'deg'),
  { feature: { id: 'body', type: 'extrude', depth: 't', shape: { kind: 'rect', w: 'l', h: 'w' } } },
  { feature: { id: 'holes', type: 'hole', axis: '-Z', at: [-30, 0, 't'], d: 5, depth: 'through', repeat: { linear: { count: 'n', step: [30, 0, 0] } } } },
];
const part = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part);
const saidIs = (words) => until((want) => document.querySelector('#said').textContent === want, words);
const wordsSent = () => bench.asked.filter((a) => /^NEW words:/m.test(a.prompt)).length;

test('"make it 200 mm long and keep the proportions" scales all lengths at once, and one Undo takes it all back', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [PLATE];
  await speak('It is a tray with three holes.');
  await dimsAre('100 mm', '50 mm', '4 mm');
  await idle();
  const [before, sent] = [await part(), wordsSent()];
  await speak('Make it 200 mm long and keep the proportions.');
  await saidIs('The overall length is now 200 mm, and everything else grew with it.');
  await dimsAre('200 mm', '100 mm', '8 mm');
  const { params } = await part();
  assert.deepEqual(Object.values(params).map((p) => p.value), [200, 100, 8, 3, 30]);
  await bench.page.waitForTimeout(1500); // longer than it waits before asking about words
  assert.equal(wordsSent(), sent, 'none of it went to Claude');
  await speak('Undo.');
  await dimsAre('100 mm', '50 mm', '4 mm');
  assert.deepEqual(await part(), before);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
