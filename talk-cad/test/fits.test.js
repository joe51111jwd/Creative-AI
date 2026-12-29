// "Will it fit on my printer" and "does it fit in a 200 mm cube" are answered from the boxes around the pieces.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitsAsked, fitsSaid, toFit } from '../src/fits.js';
import { emptyPart, plainWords } from '../src/model.js';

const step = (group, more = {}) => ({ id: `${group || 'base'}_body`, type: 'extrude', depth: 5, shape: { kind: 'rect', w: 10, h: 10 }, ...(group && { group }), ...more });
const partOf = (...features) => ({ ...emptyPart(), name: 'Desk lamp', features });
const boxOf = (...sides) => [[0, 0, 0], sides];
const motor = { id: 'servo', type: 'bought', group: 'motor', part: 'servo micro', at: [0, 0, 0] };
const LAMP = partOf(step(''), step('arm'), step('top_lid'), motor);
const ask = (words, part = LAMP, unit = 'mm') => fitsAsked(plainWords(words), part, unit);
// What the page does with a question, with the box of each group and that of the whole model.
function answer(words, part, boxes, whole, unit = 'mm') {
  const asked = ask(words, part, unit);
  return asked && fitsSaid(asked, toFit(asked, part).map((piece) => ({ ...piece, box: piece.group === null ? whole : boxes[piece.group] })), unit);
}

const LONG = { '': boxOf(100, 100, 20), arm: boxOf(300, 40, 20), top_lid: boxOf(80, 80, 3) };
const bar = partOf(step(''));

test('an arm of 300 mm is 80 mm too long for a bed of 220 mm, and is named', () => {
  const said = 'No, the arm does not fit on a bed of 220 by 220 mm: it is 300 by 40 by 20 mm, 80 mm too long. I assumed that it prints 220 mm high.';
  for (const words of ['will it fit on a 220 by 220 bed', 'does the arm fit on a 220x220 bed', 'will it fit on a 220 mm bed', 'will all the pieces fit on a printer with a 220 by 220 bed']) assert.equal(answer(words, LAMP, LONG), said, words);
  assert.equal(answer('does the lid fit on a 220 by 220 bed', LAMP, LONG), 'Yes, the lid fits on a bed of 220 by 220 mm. I assumed that it prints 220 mm high.');
});

test('the same arm fits a box that it can only stand up in', () => {
  const whole = boxOf(300, 40, 20);
  assert.equal(answer('will it fit in a box of 100 by 100 by 310', bar, {}, whole), 'Yes, it fits in a box of 100 by 100 by 310 mm.');
  assert.equal(answer('does it fit in a 200 mm cube', bar, {}, whole), 'No, it does not fit in a cube of 200 mm: it is 300 by 40 by 20 mm, 100 mm too long.');
  assert.equal(answer('will it fit in a box of 290 by 30 by 30', bar, {}, whole), 'No, it does not fit in a box of 290 by 30 by 30 mm: it is 300 by 40 by 20 mm, 10 mm too long and 10 mm too wide.');
  assert.equal(answer('does the arm fit in a box of 100 by 100 by 310', LAMP, LONG), 'Yes, the arm fits in a box of 100 by 100 by 310 mm.');
  assert.equal(answer('does it fit on a 100 by 100 by 310 printer', bar, { '': whole }), 'Yes, it fits on a printer of 100 by 100 by 310 mm. Turn it another way up for that.');
});

test('pieces that each fit get a yes for a printer, although all in one is too big', () => {
  const boxes = { '': boxOf(200, 200, 20), arm: boxOf(200, 40, 20), top_lid: boxOf(80, 80, 3), motor: boxOf(900, 900, 900) };
  const whole = boxOf(400, 240, 200);
  const usual = 'on a usual printer of 220 by 220 by 250 mm';
  assert.equal(answer('will it fit on my printer', LAMP, boxes, whole), `Yes, each piece fits ${usual}. I assumed that size.`);
  assert.equal(answer('is it too big for my printer', LAMP, boxes, whole), `No, each piece fits ${usual}. I assumed that size.`);
  assert.match(answer('does it fit in a 200 mm cube', LAMP, boxes, whole), /^No, it does not fit .* 200 mm too long and 40 mm too wide\.$/);
  assert.equal(answer('is it too big for my printer', LAMP, { ...boxes, arm: boxOf(300, 40, 20), top_lid: boxOf(260, 240, 3) }),
    `Yes, 2 pieces do not fit ${usual}. The arm is 300 by 40 by 20 mm, 50 mm too long. The top lid is 260 by 240 by 3 mm, 10 mm too long and 20 mm too wide. I assumed that size.`);
  assert.equal(answer('will it fit on my printer', LAMP, { ...boxes, arm: null }), 'The arm could not be measured.');
  assert.equal(answer('will it fit on my printer', partOf(motor), boxes), 'Nothing in it is printed, so it needs no printer.');
});

test('a size that just fits counts, and lengths are in the units on screen', () => {
  assert.match(answer('does it fit in a 200 mm cube', bar, {}, boxOf(200.01, 200, 10)), /^Yes/);
  assert.equal(answer('does it fit in a 10 inch cube', bar, {}, boxOf(279.4, 50.8, 25.4), 'in'), 'No, it does not fit in a cube of 10 in: it is 11 by 2 by 1 in, 1 in too long.');
  assert.deepEqual(ask('does it fit in a box of 12 by 10 by 8', LAMP, 'in').room.sides.map(Math.round), [305, 254, 203]);
  assert.deepEqual(ask('does it fit in a box of 30 by 20 by 10 cm').room.sides, [300, 200, 100]);
  assert.deepEqual(ask('does it fit on a 220 by 200 bed', LAMP, 'in').room.sides, [220, 200, 200], 'no bed is 220 inches wide');
});

test('the ways to ask it', () => {
  for (const words of ['Will it fit on my printer?', 'does it fit on the printer', 'does it fit my 3D printer', 'is it going to fit on my print bed', 'is the model small enough for my printer', 'is it too large to print on my printer', "will everything fit on my printer's bed", 'do the pieces fit on my printer', 'will the desk lamp fit on my printer', 'will it still fit on my printer right now']) {
    const { group, room } = ask(words) ?? {};
    assert.deepEqual([group, room], [null, { kind: 'printer', sides: [220, 220, 250], given: 0 }], words);
  }
  for (const words of ['does it fit in a cube of 200 mm', 'does it fit inside a two hundred millimetre cube', 'does it fit within 200 by 200 by 200', 'is it too big for a 200 mm cube', 'will it fit into a 200×200×200 box']) assert.deepEqual(ask(words)?.room.sides, [200, 200, 200], words);
});

test('anything else is left to Claude', () => {
  for (const words of ['does the lid fit in the base', 'does the handle fit on my printer', 'does the motor fit on my printer', 'will this fit on my printer', 'does it fit in the box', 'does it fit in a box', 'does it fit in a 40 mm hole', 'does it fit on a 25 mm rail', 'does it fit on my desk', 'does it fit on my bed',
    'does it fit in a box of 300 by 200', 'does it fit on a 12 by 12 bed', 'does it fit on my printer and in a 200 mm cube', 'make it fit on my printer', 'will the pieces fit in a 200 mm cube', 'it is too big', 'is it too big', 'will a 300 mm arm fit on my printer', '']) assert.equal(ask(words), null, words);
  assert.equal(ask('will it fit on my printer', partOf(step('printer'))), null, 'the printer is a piece');
  assert.equal(ask('does the lid fit on my printer', partOf(step(''), step('lid', { off: true }))), null, 'it is hidden');
});
