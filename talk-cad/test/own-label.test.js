// A size they gave keeps its meaning: a look cannot give it another label, and their words can.
import assert from 'node:assert/strict';
import { bench, idle, openPage, size, speak, steadyCamera, test, until } from './page.js';

openPage(steadyCamera);
const height = (label, value = 25) => ({ param: 'h', value, unit: 'mm', source: 'said', label });
const box = { feature: { id: 'box', type: 'extrude', depth: 'h', shape: { kind: 'rect', w: 60, h: 40 } } };
const lid = { feature: { id: 'lid', type: 'extrude', at: [0, 0, 'h'], depth: 8, shape: { kind: 'rect', w: 60, h: 40 } } };

test('a look without new words leaves the label of a size they said', async () => {
  bench.answers = [[{ say: 'A box.' }, height('Box height'), box]];
  bench.looks = [[{ say: 'Adding the lid.' }, height('Box height, lid closed'), lid]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('The box is 25 mm tall.');
  await until(() => document.querySelectorAll('#steps li').length === 2);
  await idle();
  assert.equal(await size('Box height').inputValue(), '25 mm');
  assert.equal(await size('Box height, lid closed').count(), 0);
});

test('their words can change it', async () => {
  bench.answers = [[{ say: 'With the lid, then.' }, height('Box height, lid closed')]];
  await speak('I meant that with the lid closed.');
  await size('Box height, lid closed').waitFor();
  assert.equal(await size('Box height').count(), 0);
});
