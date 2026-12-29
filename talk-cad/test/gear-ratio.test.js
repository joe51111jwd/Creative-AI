// "What is the gear ratio" and "how fast does the output turn" are answered from the ties of the part.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLine, clone, emptyPart, gearingAsked, gearingSaid, plainWords } from '../src/model.js';

const linkage = (name) => JSON.parse(readFileSync(new URL(`./linkages/${name}.json`, import.meta.url), 'utf8'));
// What the page answers, or null when the words go to Claude. The part stays as it was.
const answers = (part, unit = 'mm') => (words) => {
  const before = clone(part);
  const asked = gearingAsked(plainWords(words), part);
  const said = asked && gearingSaid(asked, unit);
  assert.deepEqual(part, before, words);
  return said;
};
// A part with these joints, as [group, more], tied as [from, to, ratio or more].
function train(joints, ties) {
  const part = emptyPart();
  const lines = [
    ...joints.map(([group]) => ({ feature: { id: `${group}_wheel`, group, type: 'cylinder', d: 20, h: 5 } })),
    ...joints.map(([group, more]) => ({ joint: { id: `${group}_joint`, group, axis: '+Z', at: [0, 0, 0], min: -3600, max: 3600, ...more } })),
    ...ties.map(([from, to, how]) => ({ tie: { id: `${from}_${to}`, joints: [`${from}_joint`, `${to}_joint`], ...(typeof how === 'object' ? how : { ratio: how }) } })),
  ];
  for (const line of lines) assert.notEqual(applyLine(part, line).kind, 'error', JSON.stringify(line));
  return part;
}
const crankTrain = (...more) => train([['crank'], ['idler'], ['drum'], ...more], [['crank', 'idler', -0.5], ['idler', 'drum', '-1/3']]);

test('two gears', () => {
  const said = answers(linkage('gears'));
  const ratio = '2 to 1: the small gear turns 2 times for one turn of the big gear, the other way round.';
  for (const words of ['What is the gear ratio?', "what's the ratio", 'Okay, tell me the gear ratio please', 'what is the ratio of the gears', 'how fast does the output turn']) assert.equal(said(words), ratio, words);
  assert.equal(said('what is the ratio between the small gear and the big gear'), ratio);
  assert.equal(said('How many times does the small gear turn for one turn of the big one?'), 'The small gear turns 2 times for one turn of the big one, the other way round.');
  assert.equal(said('how many times does the small gear turn when the large gear turns once'), 'The small gear turns 2 times for one turn of the big gear, the other way round.');
  assert.equal(said('how many times does the big gear turn for each full turn of the small one'), 'The big gear turns 0.5 times for one turn of the small one, the other way round.');
  for (const words of ['how fast does the output turn at 100 rpm', 'how fast does the output spin at a hundred revolutions per minute']) assert.equal(said(words), 'When the small gear turns at 100 rpm, the big gear turns at 50 rpm, the other way round.', words);
  assert.equal(said('how fast does the small gear turn when the big gear turns at 30 rpm'), 'When the big gear turns at 30 rpm, the small gear turns at 60 rpm, the other way round.');
});

test('a chain of two ties is multiplied', () => {
  const said = answers(crankTrain());
  assert.equal(said('what is the gear ratio'), '6 to 1: the crank turns 6 times for one turn of the drum, the same way round.');
  assert.equal(said('what is the ratio between the idler and the drum'), '3 to 1: the idler turns 3 times for one turn of the drum, the other way round.');
  assert.equal(said('what is the ratio from the drum to the crank'), '1 to 6: the crank turns 6 times for one turn of the drum, the same way round.');
  assert.equal(said('how many times does the small gear turn for one turn of the big one'), 'The crank turns 6 times for one turn of the drum, the same way round.');
  assert.equal(said('how fast does the output turn at 100 rpm'), 'When the crank turns at 100 rpm, the drum turns at 16.67 rpm, the same way round.');
  assert.equal(said('how fast does the idler turn at 100 rpm'), 'When the crank turns at 100 rpm, the idler turns at 50 rpm, the other way round.');
  for (const words of ['how fast does the crank turn at 100 rpm', 'how fast does the output turn at 100 mm', 'how fast does the lid turn at 100 rpm', 'how many times does the crank turn for one turn of the lid', 'what is the gear ratio and make it 3 to 1']) assert.equal(said(words), null, words);
});

test('a gear that moves a rack gives a length for each turn, in the units on screen', () => {
  const part = linkage('rack-gear');
  const said = answers(part);
  const way = 'to the right when the gear turns clockwise seen from above.';
  for (const words of ['what is the gear ratio', 'how far does the rack move for one turn of the gear']) assert.equal(said(words), `The rack moves 125.7 mm for each full turn of the gear, ${way}`, words);
  assert.equal(answers(part, 'in')('what is the gear ratio'), `The rack moves 4.948 in for each full turn of the gear, ${way}`);
  assert.equal(said('how fast does the output move at 10 rpm'), `When the gear turns at 10 rpm, the rack moves 1256.8 mm a minute, ${way}`);
  assert.equal(said('how many times does the small gear turn for one turn of the big one'), null);
});

test('separate chains are each listed in short, and a name picks one', () => {
  const said = answers(train([['crank'], ['drum'], ['motor'], ['fan']], [['crank', 'drum', -0.5], ['motor', 'fan', 4]]));
  assert.equal(said('what is the gear ratio'), 'From the crank to the drum 2 to 1, the other way round. From the motor to the fan 1 to 4, the same way round.');
  assert.equal(said('how fast does the fan turn at 100 rpm'), 'When the motor turns at 100 rpm, the fan turns at 400 rpm, the same way round.');
  assert.equal(said('how fast does the output turn at 100 rpm'), null);
  assert.equal(said('what is the ratio between the crank and the fan'), null);
});

test('the direction is that in space, not the sign of the ratio', () => {
  const pair = (axis) => answers(train([['pinion'], ['wheel', { axis }]], [['pinion', 'wheel', 0.5]]))('what is the gear ratio');
  assert.match(pair('-Z'), /, the other way round\.$/);
  assert.match(pair('+X'), /one turn of the wheel\.$/, 'bevel gears have no same way round');
});

test('without a fixed ratio between turning pieces the words go to Claude', () => {
  const slide = { type: 'slide', min: 0, max: 50 };
  const planet = train([['sun'], ['carrier'], ['planet', { on: 'carrier' }]], [['sun', 'carrier', 0.25], ['carrier', 'planet', -3]]);
  for (const part of [
    emptyPart(), train([['lid']], []), linkage('engine'), planet,
    train([['cam'], ['pusher', slide]], [['cam', 'pusher', { follows: [[0, 0], [180, 10], [360, 0]] }]]),
    train([['left', slide], ['right', slide]], [['left', 'right', -1]]),
  ]) for (const words of ['what is the gear ratio', "what's the ratio", 'how many times does the small gear turn for one turn of the big one', 'how fast does the output turn at 100 rpm']) assert.equal(answers(part)(words), null, words);
});
